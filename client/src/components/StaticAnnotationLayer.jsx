import { useRef, useEffect } from 'react'
import { drawStrokes } from '../utils/annotations'

// A read-only canvas that renders strokes without any interaction
function StaticAnnotationLayer({ width, height, strokes = [] }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || width === 0 || height === 0) return

    const dpr = window.devicePixelRatio || 1
    canvas.width = width * dpr
    canvas.height = height * dpr
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`

    const ctx = canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // Clear and redraw (drawStrokes handles clearing + legacy/normalized strokes)
    drawStrokes(ctx, strokes, width, height)
  }, [width, height, strokes])

  if (strokes.length === 0) return null

  return (
    <canvas
      ref={canvasRef}
      className="static-annotation-layer"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        pointerEvents: 'none',
        zIndex: 2
      }}
    />
  )
}

export default StaticAnnotationLayer
