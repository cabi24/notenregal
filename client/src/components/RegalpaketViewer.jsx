import { useState, useCallback, useRef, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import AnnotationCanvas from './AnnotationCanvas'
import AnnotationToolbar from './AnnotationToolbar'
import StaticAnnotationLayer from './StaticAnnotationLayer'

// Stable empty array — keeps `initialStrokes` referentially stable across renders
const EMPTY_STROKES = []

function RegalpaketViewer({ file, onClose, onAnnotationsChange }) {
  const { authFetch } = useAuth()
  const [manifest, setManifest] = useState(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [scale, setScale] = useState(null) // null = fit mode
  const [imageSize, setImageSize] = useState(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [twoPageSpread, setTwoPageSpread] = useState(false)

  // Page turn animation state
  const [isAnimating, setIsAnimating] = useState(false)
  const [animationDirection, setAnimationDirection] = useState(null) // 'next' or 'prev'
  const [displayPage, setDisplayPage] = useState(1) // The page currently shown during animation

  // Preloaded images
  const imageCache = useRef({})
  const [currentImageLoaded, setCurrentImageLoaded] = useState(false)
  // Tracks pages whose images finished loading (triggers re-render so the
  // right page in two-page spread mode doesn't stay on "Loading page...")
  const [loadedPages, setLoadedPages] = useState(() => new Set())
  const markImageLoaded = useCallback((pageNum) => {
    setLoadedPages(prev => {
      if (prev.has(pageNum)) return prev
      const next = new Set(prev)
      next.add(pageNum)
      return next
    })
  }, [])

  // Per-side annotation canvas refs (two-page spread) + last side drawn on
  const leftCanvasRef = useRef(null)
  const rightCanvasRef = useRef(null)
  const lastAnnotatedSideRef = useRef(null)

  const containerRef = useRef(null)
  const scrollRef = useRef(null)
  const imageRef = useRef(null)
  // Track the page-turn animation timeout so it can be cleared on unmount
  const animationTimeoutRef = useRef(null)
  useEffect(() => () => {
    if (animationTimeoutRef.current) clearTimeout(animationTimeoutRef.current)
  }, [])

  // Annotation state
  const [annotationMode, setAnnotationMode] = useState(false)
  const [annotationTool, setAnnotationTool] = useState('pen')
  const [annotationColor, setAnnotationColor] = useState('#1a1a1a')
  const [annotationLineWidth, setAnnotationLineWidth] = useState(4)
  const [annotationStamp, setAnnotationStamp] = useState('fermata')
  const [annotations, setAnnotations] = useState({})
  const [showAnnotations, setShowAnnotations] = useState(true)
  const canvasRef = useRef(null)

  // Touch handling
  const touchStartRef = useRef(null)
  const touchStartTimeRef = useRef(null)

  // Load manifest on mount
  useEffect(() => {
    const loadManifest = async () => {
      try {
        setLoading(true)
        const res = await authFetch(`/api/regalpaket/${encodeURIComponent(file.name)}/manifest`)
        if (!res.ok) throw new Error('Failed to load manifest')
        const data = await res.json()
        setManifest(data)

        // Load all annotations
        const annotRes = await authFetch(`/api/regalpaket/${encodeURIComponent(file.name)}/annotations`)
        const annotData = await annotRes.json()
        setAnnotations(annotData)

        setLoading(false)
      } catch (err) {
        setError(err.message)
        setLoading(false)
      }
    }
    loadManifest()
  }, [file.name, authFetch])

  // Immediate load of nearby pages (current, previous, next, and +2 for two-page spread). No timers.
  useEffect(() => {
    if (!manifest) return

    const loadNow = (pageNum) => {
      if (imageCache.current[pageNum]) return

      const img = new Image()
      // The manifest's creation time changes on re-conversion, so cached pages from an older version aren't reused
      img.src = `/api/regalpaket/${encodeURIComponent(file.name)}/page/${pageNum}?v=${encodeURIComponent(manifest.created)}`
      img.onload = () => {
        imageCache.current[pageNum] = img
        markImageLoaded(pageNum)
      }
    }

    loadNow(currentPage)
    if (currentPage > 1) loadNow(currentPage - 1)
    if (currentPage < manifest.pageCount) loadNow(currentPage + 1)
    if (twoPageSpread && currentPage + 2 <= manifest.pageCount) loadNow(currentPage + 2)
  }, [manifest, currentPage, file.name, twoPageSpread, markImageLoaded])

  // Background preload of the remaining pages. Depends only on the manifest/file
  // so pagination does not re-trigger it; timers are tracked and cleared on cleanup.
  useEffect(() => {
    if (!manifest) return

    const timeoutIds = []
    for (let i = 1; i <= manifest.pageCount; i++) {
      if (imageCache.current[i]) continue
      const id = setTimeout(() => {
        if (imageCache.current[i]) return
        const img = new Image()
        img.src = `/api/regalpaket/${encodeURIComponent(file.name)}/page/${i}?v=${encodeURIComponent(manifest.created)}`
        img.onload = () => {
          imageCache.current[i] = img
          markImageLoaded(i)
        }
      }, i * 100)
      timeoutIds.push(id)
    }
    return () => timeoutIds.forEach(clearTimeout)
  }, [manifest, file.name, markImageLoaded])

  // Update image size when current page changes (or its image finishes loading)
  useEffect(() => {
    const cached = imageCache.current[currentPage]
    if (cached) {
      const naturalWidth = cached.naturalWidth
      const naturalHeight = cached.naturalHeight
      setImageSize(prev => (prev && prev.width === naturalWidth && prev.height === naturalHeight)
        ? prev
        : { width: naturalWidth, height: naturalHeight })
      setCurrentImageLoaded(true)
    } else {
      setCurrentImageLoaded(false)
    }
    // Keep displayPage in sync when not animating
    if (!isAnimating) {
      setDisplayPage(currentPage)
    }
  }, [currentPage, loadedPages, isAnimating])

  const calculateFitScale = useCallback(() => {
    if (!scrollRef.current || !imageSize) return 1
    const container = scrollRef.current
    const padding = 60
    const availableWidth = container.clientWidth - padding
    const availableHeight = container.clientHeight - padding

    // In two-page mode, each page gets half the width (minus gap)
    const effectiveWidth = twoPageSpread ? (availableWidth - 20) / 2 : availableWidth
    const scaleX = effectiveWidth / imageSize.width
    const scaleY = availableHeight / imageSize.height

    return Math.min(scaleX, scaleY, 1) // Cap at 100% for images (they're already high res)
  }, [imageSize, twoPageSpread])

  const getEffectiveScale = useCallback(() => {
    if (scale === null) {
      return calculateFitScale()
    }
    return scale
  }, [scale, calculateFitScale])

  const pageCount = manifest?.pageCount || 0

  // Calculate the second page for two-page spread (right side)
  const secondPage = twoPageSpread && currentPage < pageCount ? currentPage + 1 : null
  const secondPageStrokes = secondPage ? (annotations[secondPage] || EMPTY_STROKES) : EMPTY_STROKES

  // Save annotations
  const saveAnnotations = useCallback(async (pageNumber, strokes) => {
    try {
      await authFetch(`/api/regalpaket/${encodeURIComponent(file.name)}/annotations/${pageNumber}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strokes })
      })
      onAnnotationsChange?.()
    } catch (err) {
      console.error('Failed to save annotations:', err)
    }
  }, [file.name, onAnnotationsChange, authFetch])

  const handleStrokesChange = useCallback((strokes) => {
    setAnnotations(prev => ({
      ...prev,
      [currentPage]: strokes
    }))
    saveAnnotations(currentPage, strokes)
  }, [currentPage, saveAnnotations])

  const handlePageStrokesChange = useCallback((pageNum, strokes) => {
    setAnnotations(prev => ({
      ...prev,
      [pageNum]: strokes
    }))
    saveAnnotations(pageNum, strokes)
    if (twoPageSpread && secondPage) {
      lastAnnotatedSideRef.current = pageNum === secondPage ? 'right' : 'left'
    }
  }, [twoPageSpread, secondPage, saveAnnotations])

  const handleUndo = useCallback(() => {
    if (twoPageSpread && secondPage) {
      const side = lastAnnotatedSideRef.current
      const order = side === 'right' ? ['right', 'left'] : ['left', 'right']
      for (const s of order) {
        const ref = s === 'right' ? rightCanvasRef.current : leftCanvasRef.current
        if (ref && ref.hasStrokes?.()) {
          ref.undo()
          return
        }
      }
      return
    }
    canvasRef.current?.undo()
  }, [twoPageSpread, secondPage])

  const zoomIn = () => setScale(s => Math.min((s ?? getEffectiveScale()) + 0.1, 2))
  const zoomOut = () => setScale(s => Math.max((s ?? getEffectiveScale()) - 0.1, 0.2))
  const fitToPage = () => setScale(null)

  const prevPage = useCallback(() => {
    if (isAnimating || currentPage <= 1) return
    const step = twoPageSpread ? 2 : 1
    const newPage = Math.max(1, currentPage - step)

    // For prev: show current page underneath, new page flips in from left
    setDisplayPage(currentPage) // Current stays underneath initially
    setAnimationDirection('prev')
    setIsAnimating(true)

    // After animation completes, update to new page
    animationTimeoutRef.current = setTimeout(() => {
      setCurrentPage(newPage)
      setDisplayPage(newPage)
      setIsAnimating(false)
      setAnimationDirection(null)
    }, 500)
  }, [currentPage, isAnimating, twoPageSpread])

  const nextPage = useCallback(() => {
    if (!manifest || isAnimating || currentPage >= manifest.pageCount) return
    const step = twoPageSpread ? 2 : 1
    const newPage = Math.min(manifest.pageCount, currentPage + step)

    // For next: show new page underneath, current page flips away
    setDisplayPage(newPage) // New page shows underneath immediately
    setAnimationDirection('next')
    setIsAnimating(true)

    // After animation completes, finalize the page change
    animationTimeoutRef.current = setTimeout(() => {
      setCurrentPage(newPage)
      setIsAnimating(false)
      setAnimationDirection(null)
    }, 500)
  }, [manifest, currentPage, isAnimating, twoPageSpread])

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await containerRef.current?.requestFullscreen()
    } else {
      await document.exitFullscreen()
    }
  }

  // Touch handlers
  const handleTouchStart = useCallback((e) => {
    if (annotationMode) return
    if (e.touches.length === 1) {
      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY
      }
      touchStartTimeRef.current = Date.now()
    }
  }, [annotationMode])

  const handleTouchEnd = useCallback((e) => {
    if (annotationMode) return
    if (!touchStartRef.current) return

    const touchEnd = e.changedTouches[0]
    const deltaX = touchEnd.clientX - touchStartRef.current.x
    const deltaY = touchEnd.clientY - touchStartRef.current.y
    const deltaTime = Date.now() - touchStartTimeRef.current

    const minSwipeDistance = 50
    const maxSwipeTime = 300

    if (Math.abs(deltaX) > Math.abs(deltaY) &&
        Math.abs(deltaX) > minSwipeDistance &&
        deltaTime < maxSwipeTime) {
      if (deltaX > 0) {
        prevPage()
      } else {
        nextPage()
      }
    }

    touchStartRef.current = null
    touchStartTimeRef.current = null
  }, [annotationMode, prevPage, nextPage])

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        prevPage()
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ') {
        e.preventDefault()
        nextPage()
      } else if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [prevPage, nextPage, onClose])

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement)
      setScale(null)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  // Recalculate fit on resize
  useEffect(() => {
    const handleResize = () => {
      if (scale === null) {
        setImageSize(s => s ? { ...s } : null)
      }
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [scale])

  const effectiveScale = getEffectiveScale()
  const isFitMode = scale === null

  const renderedWidth = imageSize ? Math.round(imageSize.width * effectiveScale) : 0
  const renderedHeight = imageSize ? Math.round(imageSize.height * effectiveScale) : 0

  const currentPageStrokes = annotations[currentPage] || EMPTY_STROKES
  const hasStrokes = currentPageStrokes.length > 0
  const hasSpreadStrokes = twoPageSpread && secondPage
    ? (currentPageStrokes.length > 0) || (secondPageStrokes.length > 0)
    : hasStrokes

  if (loading) {
    return (
      <div className="pdf-overlay">
        <div className="pdf-container">
          <div className="pdf-loading">Loading Regalpaket...</div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="pdf-overlay" onClick={onClose}>
        <div className="pdf-container" onClick={e => e.stopPropagation()}>
          <div className="pdf-error">{error}</div>
        </div>
      </div>
    )
  }

  return (
    <div className="pdf-overlay" onClick={onClose}>
      <div
        ref={containerRef}
        className={`pdf-container ${isFullscreen ? 'pdf-fullscreen' : ''} ${annotationMode ? 'annotation-active' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pdf-header">
          <h2 className="pdf-title">
            <span className="regal-badge">R</span>
            {manifest?.name || file.name.split('/').pop().replace(/\.regal$/i, '')}
          </h2>
          <div className="pdf-controls">
            <button className="pdf-control-btn" onClick={zoomOut} title="Zoom out">-</button>
            <button
              className={`pdf-zoom-level ${isFitMode ? 'pdf-fit-active' : ''}`}
              onClick={fitToPage}
              title="Fit to page"
            >
              {isFitMode ? 'Fit' : `${Math.round(effectiveScale * 100)}%`}
            </button>
            <button className="pdf-control-btn" onClick={zoomIn} title="Zoom in">+</button>
            <span className="pdf-divider">|</span>
            <button className="pdf-control-btn" onClick={prevPage} disabled={currentPage <= 1}>&#8249;</button>
            <span className="pdf-page-info">
              {twoPageSpread && secondPage ? `${currentPage}-${secondPage}` : currentPage} / {pageCount}
            </span>
            <button className="pdf-control-btn" onClick={nextPage} disabled={twoPageSpread ? currentPage >= pageCount - 1 : currentPage >= pageCount}>&#8250;</button>
            <span className="pdf-divider">|</span>
            <button
              className={`pdf-control-btn ${annotationMode ? 'pdf-control-active' : ''}`}
              onClick={() => setAnnotationMode(m => !m)}
              title={annotationMode ? 'Exit annotation mode' : 'Annotate'}
            >
              ✏
            </button>
            <button
              className={`pdf-control-btn ${showAnnotations ? 'pdf-control-active' : ''}`}
              onClick={() => setShowAnnotations(s => !s)}
              title={showAnnotations ? 'Hide annotations' : 'Show annotations'}
            >
              {showAnnotations ? '👁' : '👁‍🗨'}
            </button>
            <button
              className={`pdf-control-btn ${twoPageSpread ? 'pdf-control-active' : ''}`}
              onClick={() => { setTwoPageSpread(s => !s); setScale(null); }}
              title={twoPageSpread ? 'Single page view' : 'Two-page spread'}
            >
              {twoPageSpread ? '📖' : '📄'}
            </button>
            <button className="pdf-control-btn" onClick={toggleFullscreen} title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
              {isFullscreen ? '⤓' : '⤢'}
            </button>
            <span className="pdf-divider">|</span>
            <a
              className="pdf-control-btn"
              href={`/api/files/${encodeURIComponent(file.name)}/download`}
              download
              title="Download original PDF"
            >
              ⬇
            </a>
          </div>
          <button className="pdf-close" onClick={onClose}>×</button>
        </div>

        <AnnotationToolbar
          enabled={annotationMode}
          onToggle={() => setAnnotationMode(m => !m)}
          tool={annotationTool}
          onToolChange={setAnnotationTool}
          color={annotationColor}
          onColorChange={setAnnotationColor}
          lineWidth={annotationLineWidth}
          onLineWidthChange={setAnnotationLineWidth}
          stamp={annotationStamp}
          onStampChange={setAnnotationStamp}
          onUndo={handleUndo}
          canUndo={hasSpreadStrokes}
        />

        <div
          className="pdf-scroll-container regal-scroll-container"
          ref={scrollRef}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className={`regal-book-wrapper ${twoPageSpread ? 'two-page-spread' : ''}`} style={{ perspective: '2000px' }}>
            {/* Two-page spread layout */}
            {twoPageSpread ? (
              <div className="two-page-container" style={{ display: 'flex', gap: '20px' }}>
                {/* Left page (current) */}
                <div className="regal-page-container" style={{ width: renderedWidth || 400, height: renderedHeight || 600 }}>
                  <div className="regal-page regal-page-underneath">
                    {imageCache.current[currentPage] ? (
                      <img
                        src={imageCache.current[currentPage].src}
                        alt={`Page ${currentPage}`}
                        style={{ width: renderedWidth, height: renderedHeight, display: 'block' }}
                        className="regal-page-image"
                      />
                    ) : (
                      <div className="pdf-loading regal-page-loading" style={{ width: renderedWidth || 400, height: renderedHeight || 600 }}>
                        Loading page...
                      </div>
                    )}
                    {showAnnotations && renderedWidth > 0 && renderedHeight > 0 && (
                      <AnnotationCanvas
                        key={`${file.name}-${currentPage}`}
                        ref={leftCanvasRef}
                        width={renderedWidth}
                        height={renderedHeight}
                        tool={annotationTool}
                        color={annotationColor}
                        lineWidth={annotationLineWidth}
                        stamp={annotationStamp}
                        enabled={annotationMode}
                        initialStrokes={currentPageStrokes}
                        onStrokesChange={(strokes) => handlePageStrokesChange(currentPage, strokes)}
                      />
                    )}
                  </div>
                </div>
                {/* Right page (second) */}
                {secondPage && (
                  <div className="regal-page-container" style={{ width: renderedWidth || 400, height: renderedHeight || 600 }}>
                    <div className="regal-page regal-page-underneath">
                      {imageCache.current[secondPage] ? (
                        <img
                          src={imageCache.current[secondPage].src}
                          alt={`Page ${secondPage}`}
                          style={{ width: renderedWidth, height: renderedHeight, display: 'block' }}
                          className="regal-page-image"
                        />
                      ) : (
                        <div className="pdf-loading regal-page-loading" style={{ width: renderedWidth || 400, height: renderedHeight || 600 }}>
                          Loading page...
                        </div>
                      )}
                      {showAnnotations && renderedWidth > 0 && renderedHeight > 0 && (
                        <AnnotationCanvas
                          key={`${file.name}-${secondPage}`}
                          ref={rightCanvasRef}
                          width={renderedWidth}
                          height={renderedHeight}
                          tool={annotationTool}
                          color={annotationColor}
                          lineWidth={annotationLineWidth}
                          stamp={annotationStamp}
                          enabled={annotationMode}
                          initialStrokes={secondPageStrokes}
                          onStrokesChange={(strokes) => handlePageStrokesChange(secondPage, strokes)}
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Single page with animation */
              <div
                className={`regal-page-container ${isAnimating ? `regal-animating regal-turn-${animationDirection}` : ''}`}
                style={{
                  width: renderedWidth || 400,
                  height: renderedHeight || 600
                }}
              >
                {/* Destination page (shown underneath during animation) */}
                <div className="regal-page regal-page-underneath">
                  {imageCache.current[displayPage] ? (
                    <img
                      src={imageCache.current[displayPage].src}
                      alt={`Page ${displayPage}`}
                      style={{
                        width: renderedWidth,
                        height: renderedHeight,
                        display: 'block'
                      }}
                      className="regal-page-image"
                    />
                  ) : (
                    <div
                      className="pdf-loading regal-page-loading"
                      style={{ width: renderedWidth || 400, height: renderedHeight || 600 }}
                    >
                      Loading page...
                    </div>
                  )}
                  {/* Static annotations for the underneath page during animation */}
                  {isAnimating && showAnnotations && renderedWidth > 0 && renderedHeight > 0 && (
                    <StaticAnnotationLayer
                      width={renderedWidth}
                      height={renderedHeight}
                      strokes={annotations[displayPage] || []}
                    />
                  )}
                </div>

                {/* Flipping page overlay (the old page flipping away) */}
                {isAnimating && animationDirection === 'next' && imageCache.current[currentPage] && (
                  <div className="regal-page regal-page-flip regal-flip-next">
                    <img
                      src={imageCache.current[currentPage].src}
                      alt={`Page ${currentPage} turning`}
                      style={{
                        width: renderedWidth,
                        height: renderedHeight,
                        display: 'block'
                      }}
                      className="regal-page-image"
                    />
                    {/* Static annotations on the flipping page */}
                    {showAnnotations && (
                      <StaticAnnotationLayer
                        width={renderedWidth}
                        height={renderedHeight}
                        strokes={annotations[currentPage] || []}
                      />
                    )}
                    <div className="regal-page-shadow"></div>
                  </div>
                )}

                {isAnimating && animationDirection === 'prev' && imageCache.current[currentPage - 1] && (
                  <div className="regal-page regal-page-flip regal-flip-prev">
                    <img
                      src={imageCache.current[currentPage - 1].src}
                      alt={`Page ${currentPage - 1} turning back`}
                      style={{
                        width: renderedWidth,
                        height: renderedHeight,
                        display: 'block'
                      }}
                      className="regal-page-image"
                    />
                    {/* Static annotations on the flipping page */}
                    {showAnnotations && (
                      <StaticAnnotationLayer
                        width={renderedWidth}
                        height={renderedHeight}
                        strokes={annotations[currentPage - 1] || []}
                      />
                    )}
                    <div className="regal-page-shadow regal-page-shadow-prev"></div>
                  </div>
                )}

                {/* Interactive annotation canvas (only when not animating) */}
                {!isAnimating && showAnnotations && renderedWidth > 0 && renderedHeight > 0 && (
                  <AnnotationCanvas
                    key={`${file.name}-${currentPage}`}
                    ref={canvasRef}
                    width={renderedWidth}
                    height={renderedHeight}
                    tool={annotationTool}
                    color={annotationColor}
                    lineWidth={annotationLineWidth}
                    stamp={annotationStamp}
                    enabled={annotationMode}
                    initialStrokes={currentPageStrokes}
                    onStrokesChange={handleStrokesChange}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default RegalpaketViewer
