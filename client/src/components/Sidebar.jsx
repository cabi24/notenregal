import { useState } from 'react'
import { useAuth } from '../context/AuthContext'

function Sidebar({ shelves, activeShelf, onSelectShelf, onCreateShelf, onRenameShelf, onDeleteShelf }) {
  const { logout, changePassword } = useAuth()
  const [editingId, setEditingId] = useState(null)
  const [editName, setEditName] = useState('')
  const [showPasswordModal, setShowPasswordModal] = useState(false)
  const [currentPw, setCurrentPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [pwError, setPwError] = useState('')
  const [pwSuccess, setPwSuccess] = useState('')
  const [pwBusy, setPwBusy] = useState(false)

  const handleStartEdit = (shelf) => {
    setEditingId(shelf.id)
    setEditName(shelf.name)
  }

  const handleSaveEdit = (id) => {
    if (editName.trim()) {
      onRenameShelf(id, editName.trim())
    }
    setEditingId(null)
  }

  const handleKeyDown = (e, id) => {
    if (e.key === 'Enter') handleSaveEdit(id)
    if (e.key === 'Escape') setEditingId(null)
  }

  const openPasswordModal = () => {
    setCurrentPw('')
    setNewPw('')
    setConfirmPw('')
    setPwError('')
    setPwSuccess('')
    setShowPasswordModal(true)
  }

  const closePasswordModal = () => {
    setShowPasswordModal(false)
    setPwError('')
    setPwSuccess('')
  }

  const handleChangePassword = async (e) => {
    e.preventDefault()
    setPwError('')
    setPwSuccess('')
    if (!currentPw) {
      setPwError('Enter your current password')
      return
    }
    if (newPw.length < 8) {
      setPwError('New password must be at least 8 characters')
      return
    }
    if (newPw !== confirmPw) {
      setPwError('New passwords do not match')
      return
    }
    setPwBusy(true)
    try {
      const result = await changePassword(currentPw, newPw)
      if (result.success) {
        setPwSuccess('Password updated.')
        setCurrentPw('')
        setNewPw('')
        setConfirmPw('')
        setTimeout(() => setShowPasswordModal(false), 1200)
      } else {
        setPwError(result.error || 'Failed to change password')
      }
    } catch (err) {
      setPwError(err.message || 'Failed to change password')
    } finally {
      setPwBusy(false)
    }
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <img src="/logo.png" alt="Notenregal" className="sidebar-logo" />
      </div>

      <nav className="shelf-list">
        <button
          className={`shelf-item ${activeShelf === null ? 'active' : ''}`}
          onClick={() => onSelectShelf(null)}
        >
          <span className="shelf-icon">&#9835;</span>
          All Music
        </button>

        <button
          className={`shelf-item shelf-item-favorites ${activeShelf === 'favorites' ? 'active' : ''}`}
          onClick={() => onSelectShelf('favorites')}
        >
          <span className="shelf-icon">★</span>
          Favorites
        </button>

        <button
          className={`shelf-item shelf-item-regal ${activeShelf === 'regalpakets' ? 'active' : ''}`}
          onClick={() => onSelectShelf('regalpakets')}
        >
          <span className="shelf-icon regal-icon">R</span>
          All Regalpakets
        </button>

        <div className="shelf-divider"></div>
        <h2 className="shelf-heading">Shelves</h2>

        {shelves.map(shelf => (
          <div key={shelf.id} className={`shelf-item ${activeShelf === shelf.id ? 'active' : ''}`}>
            {editingId === shelf.id ? (
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onBlur={() => handleSaveEdit(shelf.id)}
                onKeyDown={(e) => handleKeyDown(e, shelf.id)}
                autoFocus
                className="shelf-edit-input"
              />
            ) : (
              <>
                <button
                  className="shelf-button"
                  onClick={() => onSelectShelf(shelf.id)}
                >
                  <span className="shelf-icon">&#9834;</span>
                  {shelf.name}
                </button>
                <div className="shelf-actions">
                  <button
                    className="shelf-action-btn"
                    onClick={() => handleStartEdit(shelf)}
                    title="Rename"
                  >
                    ✏️
                  </button>
                  <button
                    className="shelf-action-btn"
                    onClick={() => onDeleteShelf(shelf.id)}
                    title="Delete"
                  >
                    🗑️
                  </button>
                </div>
              </>
            )}
          </div>
        ))}

        <button
          className="add-shelf-btn"
          onClick={() => onCreateShelf('New Shelf')}
        >
          + Add Shelf
        </button>
      </nav>

      <div className="sidebar-footer">
        <button className="sidebar-footer-btn" onClick={openPasswordModal}>
          Change Password
        </button>
        <button className="sidebar-footer-btn sidebar-footer-logout" onClick={logout}>
          Log Out
        </button>
      </div>

      {showPasswordModal && (
        <div className="sidebar-modal-overlay" onClick={closePasswordModal}>
          <div className="sidebar-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Change Password</h3>
            <form onSubmit={handleChangePassword}>
              <input
                type="password"
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                placeholder="Current password"
                className="sidebar-modal-input"
                autoFocus
                autoComplete="current-password"
              />
              <input
                type="password"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="New password (min 8 characters)"
                className="sidebar-modal-input"
                autoComplete="new-password"
              />
              <input
                type="password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                placeholder="Confirm new password"
                className="sidebar-modal-input"
                autoComplete="new-password"
              />
              {pwError && <div className="sidebar-modal-error">{pwError}</div>}
              {pwSuccess && <div className="sidebar-modal-success">{pwSuccess}</div>}
              <div className="sidebar-modal-buttons">
                <button type="button" className="sidebar-modal-cancel" onClick={closePasswordModal}>
                  Cancel
                </button>
                <button type="submit" className="sidebar-modal-submit" disabled={pwBusy}>
                  {pwBusy ? 'Saving...' : 'Change'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </aside>
  )
}

export default Sidebar
