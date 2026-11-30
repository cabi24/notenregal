import { useState } from 'react'

function Bookshelf({ files, shelves, activeShelf, onOpenPdf, onAddToShelf, onRemoveFromShelf, onRenameFile, onDeleteFiles, annotatedFiles = [], favorites = [], onToggleFavorite, viewMode = 'grid', onEditMetadata, onOrganizeFile }) {
  const [contextMenu, setContextMenu] = useState(null)
  const [renameModal, setRenameModal] = useState(null)
  const [renameValue, setRenameValue] = useState('')
  const [renameError, setRenameError] = useState('')
  const [deleteModal, setDeleteModal] = useState(null)

  const handleContextMenu = (e, file) => {
    e.preventDefault()
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      file
    })
  }

  const closeContextMenu = () => setContextMenu(null)

  const getDisplayName = (entry) => (entry.name || '').split('/').pop().replace(/\.(pdf|regal)$/i, '')

  const memberNames = (entry) => (entry && entry.memberNames) || [entry && entry.name].filter(Boolean)

  const entryAnnotations = (entry) => memberNames(entry).some(n => annotatedFiles.includes(n))
  const entryFavorite = (entry) => memberNames(entry).some(n => favorites.includes(n))
  const entryOnShelf = (shelf, entry) => memberNames(entry).some(n => (shelf.files || []).includes(n))

  const metadataLine = (file) => {
    const m = file && file.metadata
    if (!m) return null
    const parts = ['composer', 'year', 'instrument', 'genre']
      .map(k => m[k])
      .filter(v => v !== undefined && v !== null && String(v).trim() !== '')
      .map(String)
    return parts.length ? parts.join(' · ') : null
  }

  const handleEditMetadataClick = () => {
    if (onEditMetadata) onEditMetadata(contextMenu.file)
    closeContextMenu()
  }

  const isUserShelf = shelves.some(s => s.id === activeShelf)

  const handleAddToShelf = (shelfId) => {
    onAddToShelf(shelfId, contextMenu.file)
    closeContextMenu()
  }

  const handleRemoveFromShelf = () => {
    if (activeShelf && isUserShelf) {
      onRemoveFromShelf(activeShelf, contextMenu.file)
    }
    closeContextMenu()
  }

  const handleDownload = () => {
    const file = contextMenu.file
    const downloadName = file.pdfFile ? file.pdfFile.name : file.name
    const url = `/api/files/${encodeURIComponent(downloadName)}/download`
    const a = document.createElement('a')
    a.href = url
    a.download = downloadName
    document.body.appendChild(a)
    a.click()
    a.remove()
    closeContextMenu()
  }

  const handleRenameClick = () => {
    setRenameValue(getDisplayName(contextMenu.file))
    setRenameError('')
    setRenameModal(contextMenu.file)
    closeContextMenu()
  }

  const handleRenameSubmit = async (e) => {
    e.preventDefault()
    if (!renameValue.trim()) {
      setRenameError('Name cannot be empty')
      return
    }
    const result = await onRenameFile(renameModal, renameValue.trim())
    if (result && result.success) {
      setRenameModal(null)
      setRenameValue('')
      setRenameError('')
    } else {
      setRenameError((result && result.error) || 'Failed to rename')
    }
  }

  const closeRenameModal = () => {
    setRenameModal(null)
    setRenameValue('')
    setRenameError('')
  }

  const handleDeleteClick = () => {
    setDeleteModal(contextMenu.file)
    closeContextMenu()
  }

  const closeDeleteModal = () => setDeleteModal(null)

  const handleDeleteConfirm = (names) => {
    if (onDeleteFiles) onDeleteFiles(names)
    closeDeleteModal()
  }

  const renderEntry = (file) => {
    const hasAnnotations = entryAnnotations(file)
    const isRegalpaket = file.type === 'regal'
    const isFav = entryFavorite(file)
    return { hasAnnotations, isRegalpaket, isFav }
  }

  return (
    <div className={`bookshelf ${viewMode === 'list' ? 'bookshelf-list-view' : ''}`} onClick={closeContextMenu}>
      {viewMode === 'list' ? (
        <div className="list-container">
          {files.length === 0 ? (
            <div className="empty-shelf">
              <p>No sheet music here yet.</p>
              <p className="empty-hint">Add PDF files to the library folder.</p>
            </div>
          ) : (
            files.map(file => {
              const { hasAnnotations, isRegalpaket, isFav } = renderEntry(file)
              return (
                <div
                  key={file.name}
                  className={`list-item ${isRegalpaket ? 'list-item-regalpaket' : ''}`}
                  onClick={() => onOpenPdf(file)}
                  onContextMenu={(e) => handleContextMenu(e, file)}
                >
                  <div className="list-item-icon">🎼</div>
                  <span className="list-item-title">{getDisplayName(file)}</span>
                  {file.folder && <span className="book-folder-badge" title={file.folder}>📁 {file.folder}</span>}
                  {metadataLine(file) && <span className="list-item-metadata">{metadataLine(file)}</span>}
                  <div className="list-item-badges">
                    {isFav && <span className="list-badge list-badge-favorite" title="Favorite">★</span>}
                    {isRegalpaket && <span className="list-badge list-badge-regal" title="Regalpaket">R</span>}
                    {hasAnnotations && <span className="list-badge list-badge-annotation" title="Has annotations">✏</span>}
                  </div>
                </div>
              )
            })
          )}
        </div>
      ) : (
        <div className="shelf-row">
          <div className="books-container">
            {files.length === 0 ? (
              <div className="empty-shelf">
                <p>No sheet music here yet.</p>
                <p className="empty-hint">Add PDF files to the library folder.</p>
              </div>
            ) : (
              files.map(file => {
                const { hasAnnotations, isRegalpaket, isFav } = renderEntry(file)
                return (
                  <div
                    key={file.name}
                    className={`book ${isRegalpaket ? 'book-regalpaket' : ''}`}
                    onClick={() => onOpenPdf(file)}
                    onContextMenu={(e) => handleContextMenu(e, file)}
                  >
                    <div className="book-cover">
                      <div className="book-spine"></div>
                      <div className="book-icon">🎼</div>
                      {isRegalpaket && (
                        <div className="book-regal-badge" title="Regalpaket - optimized for fast page turns">
                          <span className="regal-badge-icon">R</span>
                        </div>
                      )}
                      {hasAnnotations && (
                        <div className="book-annotation-badge" title="Has annotations">
                          <span className="annotation-badge-icon">✏</span>
                        </div>
                      )}
                      {isFav && (
                        <div className="book-favorite-badge" title="Favorite">
                          <span className="favorite-badge-icon">★</span>
                        </div>
                      )}
                    </div>
                    <span className="book-title">{getDisplayName(file)}</span>
                    {file.folder && <span className="book-folder-badge" title={file.folder}>📁 {file.folder}</span>}
                    {metadataLine(file) && <span className="book-metadata-line">{metadataLine(file)}</span>}
                  </div>
                )
              })
            )}
          </div>
          <div className="shelf-wood"></div>
        </div>
      )}

      {contextMenu && (
        <div
          className="context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="context-menu-item"
            onClick={handleRenameClick}
          >
            Rename
          </button>
          <button
            className="context-menu-item"
            onClick={handleEditMetadataClick}
          >
            Edit Details…
          </button>
          {onOrganizeFile && contextMenu.file.metadata?.composer && (
            <button
              className="context-menu-item"
              onClick={() => {
                onOrganizeFile(contextMenu.file)
                closeContextMenu()
              }}
            >
              Move to Composer Folder
            </button>
          )}
          <button
            className="context-menu-item context-menu-favorite"
            onClick={() => {
              onToggleFavorite(contextMenu.file)
              closeContextMenu()
            }}
          >
            {entryFavorite(contextMenu.file) ? '★ Remove from Favorites' : '☆ Add to Favorites'}
          </button>
          {contextMenu.file.regalFile && contextMenu.file.pdfFile && (
            <button
              className="context-menu-item"
              onClick={() => {
                onOpenPdf(contextMenu.file.pdfFile)
                closeContextMenu()
              }}
            >
              Open Original PDF
            </button>
          )}
          <button
            className="context-menu-item"
            onClick={handleDownload}
          >
            Download PDF
          </button>
          <div className="context-menu-divider"></div>
          <div className="context-menu-header">Add to shelf:</div>
          {shelves.map(shelf => (
            <button
              key={shelf.id}
              className="context-menu-item"
              onClick={() => handleAddToShelf(shelf.id)}
            >
              {shelf.name}
              {entryOnShelf(shelf, contextMenu.file) && ' ✓'}
            </button>
          ))}
          {isUserShelf && (
            <>
              <div className="context-menu-divider"></div>
              <button
                className="context-menu-item context-menu-remove"
                onClick={handleRemoveFromShelf}
              >
                Remove from this shelf
              </button>
            </>
          )}
          <div className="context-menu-divider"></div>
          <button
            className="context-menu-item context-menu-delete"
            onClick={handleDeleteClick}
          >
            Delete...
          </button>
        </div>
      )}

      {renameModal && (
        <div className="rename-modal-overlay" onClick={closeRenameModal}>
          <div className="rename-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Rename</h3>
            <form onSubmit={handleRenameSubmit}>
              <input
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                autoFocus
                className="rename-input"
                placeholder="Enter new name"
              />
              {renameError && <div className="rename-error">{renameError}</div>}
              <div className="rename-buttons">
                <button type="button" className="rename-cancel" onClick={closeRenameModal}>
                  Cancel
                </button>
                <button type="submit" className="rename-submit">
                  Rename
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteModal && (
        <div className="confirm-modal-overlay" onClick={closeDeleteModal}>
          <div className="confirm-modal" onClick={(e) => e.stopPropagation()}>
            {deleteModal.regalFile && deleteModal.pdfFile ? (
              <>
                <h3>Delete Entry</h3>
                <p className="confirm-modal-message">
                  This entry contains both a Regalpaket and its original PDF.<br />
                  What would you like to delete?
                </p>
                <div className="confirm-buttons">
                  <button type="button" className="confirm-btn confirm-btn-cancel" onClick={closeDeleteModal}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="confirm-btn confirm-btn-danger"
                    onClick={() => handleDeleteConfirm([deleteModal.regalFile.name])}
                  >
                    Delete Regalpaket Only
                  </button>
                  <button
                    type="button"
                    className="confirm-btn confirm-btn-danger confirm-btn-danger-solid"
                    onClick={() => handleDeleteConfirm([deleteModal.regalFile.name, deleteModal.pdfFile.name])}
                  >
                    Delete Both Files
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3>Delete File</h3>
                <p className="confirm-modal-message">
                  Delete <strong>{memberNames(deleteModal)[0]}</strong>?<br />
                  This cannot be undone.
                </p>
                <div className="confirm-buttons">
                  <button type="button" className="confirm-btn confirm-btn-cancel" onClick={closeDeleteModal}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="confirm-btn confirm-btn-danger"
                    onClick={() => handleDeleteConfirm(memberNames(deleteModal))}
                  >
                    Delete
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default Bookshelf
