import { useState, useEffect, useMemo } from 'react'
import { useAuth } from './context/AuthContext'
import Login from './components/Login'
import Sidebar from './components/Sidebar'
import Bookshelf from './components/Bookshelf'
import PdfViewer from './components/PdfViewer'
import RegalpaketViewer from './components/RegalpaketViewer'
import UploadButton from './components/UploadButton'
import './styles/ui-additions.css'

async function readErrorMessage(res, fallback) {
  try {
    const data = await res.json()
    if (data && typeof data.error === 'string' && data.error) return data.error
  } catch (_) { /* non-JSON error body */ }
  return fallback
}

function stemOf(name) {
  return name.replace(/\.(pdf|regal)$/i, '').toLowerCase()
}

function groupFiles(files) {
  const groups = new Map()
  for (const f of files) {
    if (!f || !f.name) continue
    const key = stemOf(f.name)
    if (!groups.has(key)) groups.set(key, { regal: null, pdf: null })
    const g = groups.get(key)
    if (f.type === 'regal' || /\.regal$/i.test(f.name)) g.regal = f
    else g.pdf = f
  }
  const entries = []
  for (const { regal, pdf } of groups.values()) {
    if (regal && pdf) {
      entries.push({
        name: regal.name,
        path: regal.path,
        type: 'regal',
        mtime: Math.max(regal.mtime || 0, pdf.mtime || 0),
        regalFile: regal,
        pdfFile: pdf,
        hasPair: true,
        memberNames: [regal.name, pdf.name]
      })
    } else if (regal) {
      entries.push({
        ...regal,
        hasPair: false,
        regalFile: regal,
        pdfFile: null,
        memberNames: [regal.name]
      })
    } else if (pdf) {
      entries.push({
        ...pdf,
        hasPair: false,
        regalFile: null,
        pdfFile: pdf,
        memberNames: [pdf.name]
      })
    }
  }
  return entries
}

function App() {
  const { isAuthenticated, isLoading, authFetch } = useAuth()
  const [files, setFiles] = useState([])
  const [shelves, setShelves] = useState([])
  const [activeShelf, setActiveShelf] = useState(null) // null = "All Music"
  const [viewingPdf, setViewingPdf] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [annotatedFiles, setAnnotatedFiles] = useState([])
  const [favorites, setFavorites] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState('name') // 'name', 'date', 'type'
  const [viewMode, setViewMode] = useState('grid') // 'grid' or 'list'
  const [errorMessage, setErrorMessage] = useState(null)

  useEffect(() => {
    if (isAuthenticated) {
      fetchFiles()
      fetchShelves()
      fetchAnnotatedFiles()
      fetchFavorites()
    }
  }, [isAuthenticated])

  // Auto-dismiss the error banner after a few seconds
  useEffect(() => {
    if (!errorMessage) return
    const t = setTimeout(() => setErrorMessage(null), 6000)
    return () => clearTimeout(t)
  }, [errorMessage])

  const fetchAnnotatedFiles = async () => {
    try {
      const res = await authFetch('/api/annotations')
      if (!res.ok) {
        setErrorMessage(await readErrorMessage(res, 'Failed to load annotations'))
        return
      }
      const data = await res.json()
      setAnnotatedFiles(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('Failed to fetch annotated files:', err)
    }
  }

  const fetchFavorites = async () => {
    try {
      const res = await authFetch('/api/favorites')
      if (!res.ok) {
        setErrorMessage(await readErrorMessage(res, 'Failed to load favorites'))
        return
      }
      const data = await res.json()
      setFavorites(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error('Failed to fetch favorites:', err)
    }
  }

  const toggleFavorite = async (entry) => {
    const names = (entry && entry.memberNames) || [entry && entry.name].filter(Boolean)
    if (!names.length) return
    const isFavorite = names.some(n => favorites.includes(n))
    try {
      if (isFavorite) {
        // Remove the primary entry name and, if removing, the sibling too
        for (const n of names) {
          if (favorites.includes(n)) {
            const res = await authFetch(`/api/favorites/${encodeURIComponent(n)}`, { method: 'DELETE' })
            if (!res.ok) {
              setErrorMessage(await readErrorMessage(res, 'Failed to remove from favorites'))
              return
            }
          }
        }
        setFavorites(favorites.filter(f => !names.includes(f)))
      } else {
        const res = await authFetch('/api/favorites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: entry.name })
        })
        if (!res.ok) {
          setErrorMessage(await readErrorMessage(res, 'Failed to add to favorites'))
          return
        }
        setFavorites([...favorites, entry.name])
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update favorites')
    }
  }

  const fetchFiles = async () => {
    try {
      const res = await authFetch('/api/files')
      if (!res.ok) {
        setErrorMessage(await readErrorMessage(res, 'Failed to load files'))
        return
      }
      const data = await res.json()
      setFiles(Array.isArray(data) ? data : [])
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load files')
    }
  }

  const fetchShelves = async () => {
    try {
      const res = await authFetch('/api/shelves')
      if (!res.ok) {
        setErrorMessage(await readErrorMessage(res, 'Failed to load shelves'))
        return
      }
      const data = await res.json()
      setShelves(Array.isArray(data) ? data : [])
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load shelves')
    }
  }

  const createShelf = async (name) => {
    try {
      const res = await authFetch('/api/shelves', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      })
      if (!res.ok) {
        setErrorMessage(await readErrorMessage(res, 'Failed to create shelf'))
        return
      }
      const newShelf = await res.json()
      setShelves([...shelves, newShelf])
    } catch (err) {
      setErrorMessage(err.message || 'Failed to create shelf')
    }
  }

  const renameShelf = async (id, name) => {
    try {
      const res = await authFetch(`/api/shelves/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      })
      if (!res.ok) {
        setErrorMessage(await readErrorMessage(res, 'Failed to rename shelf'))
        return
      }
      setShelves(shelves.map(s => s.id === id ? { ...s, name } : s))
    } catch (err) {
      setErrorMessage(err.message || 'Failed to rename shelf')
    }
  }

  const deleteShelf = async (id) => {
    try {
      const res = await authFetch(`/api/shelves/${id}`, { method: 'DELETE' })
      if (!res.ok) {
        setErrorMessage(await readErrorMessage(res, 'Failed to delete shelf'))
        return
      }
      setShelves(shelves.filter(s => s.id !== id))
      if (activeShelf === id) setActiveShelf(null)
    } catch (err) {
      setErrorMessage(err.message || 'Failed to delete shelf')
    }
  }

  const addToShelf = async (shelfId, entry) => {
    const names = (entry && entry.memberNames) || [entry && entry.name].filter(Boolean)
    if (!names.length) return
    try {
      for (const name of names) {
        const res = await authFetch(`/api/shelves/${shelfId}/files`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: name })
        })
        if (!res.ok) {
          setErrorMessage(await readErrorMessage(res, 'Failed to add to shelf'))
          return
        }
      }
      await fetchShelves()
    } catch (err) {
      setErrorMessage(err.message || 'Failed to add to shelf')
    }
  }

  const removeFromShelf = async (shelfId, entry) => {
    const names = (entry && entry.memberNames) || [entry && entry.name].filter(Boolean)
    if (!names.length) return
    try {
      for (const name of names) {
        const res = await authFetch(`/api/shelves/${shelfId}/files/${encodeURIComponent(name)}`, {
          method: 'DELETE'
        })
        if (!res.ok && res.status !== 404) {
          setErrorMessage(await readErrorMessage(res, 'Failed to remove from shelf'))
          return
        }
      }
      await fetchShelves()
    } catch (err) {
      setErrorMessage(err.message || 'Failed to remove from shelf')
    }
  }

  const uploadFile = async (file) => {
    setUploading(true)
    setErrorMessage(null)
    const formData = new FormData()
    formData.append('pdf', file)
    try {
      const res = await authFetch('/api/upload', {
        method: 'POST',
        body: formData
      })
      if (res.ok) {
        await fetchFiles()
      } else {
        setErrorMessage(await readErrorMessage(res, 'Upload failed'))
      }
    } catch (err) {
      setErrorMessage(err.message || 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  const renameFile = async (entry, newName) => {
    try {
      const oldName = typeof entry === 'string' ? entry : entry.name
      const isPair = entry && typeof entry === 'object' && !!(entry.regalFile && entry.pdfFile)
      const body = isPair ? { newName, renamePair: true } : { newName }
      const res = await authFetch(`/api/files/${encodeURIComponent(oldName)}/rename`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        const err = (data && data.error) || 'Failed to rename'
        setErrorMessage(err)
        return { success: false, error: err }
      }
      await fetchFiles()
      await fetchShelves()
      await fetchFavorites()
      await fetchAnnotatedFiles()
      return { success: true }
    } catch (err) {
      const message = err.message || 'Failed to rename'
      setErrorMessage(message)
      return { success: false, error: message }
    }
  }

  const deleteFiles = async (names) => {
    if (!Array.isArray(names) || !names.length) return
    for (const name of names) {
      try {
        const res = await authFetch(`/api/files/${encodeURIComponent(name)}`, { method: 'DELETE' })
        if (!res.ok) {
          setErrorMessage(await readErrorMessage(res, `Failed to delete ${name}`))
        }
      } catch (err) {
        setErrorMessage(err.message || `Failed to delete ${name}`)
      }
    }
    await fetchFiles()
    await fetchShelves()
    await fetchFavorites()
    await fetchAnnotatedFiles()
  }

  const onConvertToRegal = async () => {
    try {
      const res = await authFetch(`/api/regalpaket/convert/${encodeURIComponent(viewingPdf.name)}`, {
        method: 'POST'
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        const err = (data && data.error) || 'Failed to convert to Regalpaket'
        setErrorMessage(err)
        return { success: false, error: err }
      }
      await fetchFiles()
      await fetchShelves()
      await fetchFavorites()
      await fetchAnnotatedFiles()
      setViewingPdf({
        name: data.name,
        path: data.path,
        type: 'regal'
      })
      return { success: true }
    } catch (err) {
      const message = err.message || 'Failed to convert to Regalpaket'
      setErrorMessage(message)
      return { success: false, error: message }
    }
  }

  const groupedFiles = useMemo(() => groupFiles(files), [files])

  const getDisplayedFiles = () => {
    let filtered = groupedFiles

    // Apply shelf filter
    if (activeShelf === 'favorites') {
      filtered = filtered.filter(e => e.memberNames.some(n => favorites.includes(n)))
    } else if (activeShelf === 'regalpakets') {
      filtered = filtered.filter(e => e.type === 'regal')
    } else if (activeShelf) {
      const shelf = shelves.find(s => s.id === activeShelf)
      if (shelf) {
        filtered = filtered.filter(e => e.memberNames.some(n => (shelf.files || []).includes(n)))
      } else {
        filtered = []
      }
    }

    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim()
      filtered = filtered.filter(e =>
        e.memberNames.some(n => n.toLowerCase().includes(query))
      )
    }

    // Apply sorting
    filtered = [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.name.localeCompare(b.name)
        case 'date':
          return (b.mtime || 0) - (a.mtime || 0) // Newest first
        case 'type':
          // Regalpakets first, then PDFs, alphabetically within each group
          if (a.type !== b.type) {
            return a.type === 'regal' ? -1 : 1
          }
          return a.name.localeCompare(b.name)
        default:
          return 0
      }
    })

    return filtered
  }

  // Show loading spinner while checking auth
  if (isLoading) {
    return (
      <div className="app-loading">
        <div className="app-loading-spinner"></div>
      </div>
    )
  }

  // Show login page if not authenticated
  if (!isAuthenticated) {
    return <Login />
  }

  return (
    <div className="app">
      <Sidebar
        shelves={shelves}
        activeShelf={activeShelf}
        onSelectShelf={setActiveShelf}
        onCreateShelf={createShelf}
        onRenameShelf={renameShelf}
        onDeleteShelf={deleteShelf}
      />
      <main className="main-content">
        {errorMessage && (
          <div className="error-banner" role="alert">
            <span className="error-banner-icon">⚠</span>
            <span className="error-banner-text">{errorMessage}</span>
            <button className="error-banner-close" onClick={() => setErrorMessage(null)} aria-label="Dismiss">×</button>
          </div>
        )}
        <div className="main-toolbar">
          <div className="search-bar">
            <input
              type="text"
              placeholder="Search music..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-input"
            />
            {searchQuery && (
              <button className="search-clear" onClick={() => setSearchQuery('')}>×</button>
            )}
          </div>
          <div className="view-toggle">
            <button
              className={`view-toggle-btn ${viewMode === 'grid' ? 'active' : ''}`}
              onClick={() => setViewMode('grid')}
              title="Grid view"
            >
              ▦
            </button>
            <button
              className={`view-toggle-btn ${viewMode === 'list' ? 'active' : ''}`}
              onClick={() => setViewMode('list')}
              title="List view"
            >
              ☰
            </button>
          </div>
          <div className="sort-select-wrapper">
            <select
              className="sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="name">Sort by Name</option>
              <option value="date">Sort by Date</option>
              <option value="type">Sort by Type</option>
            </select>
          </div>
          <UploadButton onUpload={uploadFile} uploading={uploading} />
        </div>
        <Bookshelf
          files={getDisplayedFiles()}
          shelves={shelves}
          activeShelf={activeShelf}
          onOpenPdf={setViewingPdf}
          onAddToShelf={addToShelf}
          onRemoveFromShelf={removeFromShelf}
          onRenameFile={renameFile}
          onDeleteFiles={deleteFiles}
          annotatedFiles={annotatedFiles}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          viewMode={viewMode}
        />
      </main>
      {viewingPdf && (
        viewingPdf.type === 'regal' ? (
          <RegalpaketViewer
            file={viewingPdf}
            onClose={() => setViewingPdf(null)}
            onAnnotationsChange={fetchAnnotatedFiles}
          />
        ) : (
          <PdfViewer
            file={viewingPdf}
            onClose={() => setViewingPdf(null)}
            onAnnotationsChange={fetchAnnotatedFiles}
            onConvertToRegal={onConvertToRegal}
          />
        )
      )}
    </div>
  )
}

export default App
