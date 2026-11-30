import { useState, useEffect, useCallback } from "react";
import "../styles/metadata.css";

const FIELDS = [
  { key: "composer", label: "Composer", placeholder: "e.g. Ludwig van Beethoven" },
  { key: "year", label: "Year / Release Date", placeholder: "e.g. 1801" },
  { key: "genre", label: "Genre", placeholder: "e.g. Classical, Jazz, Soundtrack" },
  { key: "instrument", label: "Instrument", placeholder: "e.g. Piano, Violin" },
  { key: "players", label: "Players", placeholder: "e.g. Solo, Four Hands, Quartet" },
  { key: "origin", label: "Origin (Movie / Game / Album)", placeholder: "e.g. Studio Ghibli, Final Fantasy" },
];

export default function MetadataModal({ file, initialMetadata = {}, onSave, onClose }) {
  const [form, setForm] = useState({
    composer: initialMetadata.composer || "",
    year: initialMetadata.year || "",
    genre: initialMetadata.genre || "",
    instrument: initialMetadata.instrument || "",
    players: initialMetadata.players || "",
    origin: initialMetadata.origin || "",
    comments: initialMetadata.comments || "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleBackdrop = useCallback((e) => {
    if (e.target === e.currentTarget) onClose();
  }, [onClose]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const title = file && file.name ? file.name.split("/").pop().replace(/\.(pdf|regal)$/i, "") : "";

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await onSave(file.name, form);
      if (result && result.success) {
        onClose();
      } else {
        setError((result && result.error) || "Failed to save metadata.");
      }
    } catch (err) {
      setError(err && err.message ? err.message : "Failed to save metadata.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="metadata-modal-overlay" onClick={handleBackdrop} role="dialog" aria-modal="true" aria-label="Sheet Details">
      <div className="metadata-modal" onClick={(e) => e.stopPropagation()}>
        <h3 className="metadata-modal-title">Sheet Details</h3>
        <p className="metadata-modal-subtitle">{title}</p>
        <form className="metadata-form-grid" onSubmit={handleSubmit}>
          {FIELDS.map((f) => (
            <label key={f.key} className={`metadata-field${f.key === "origin" ? " metadata-field-full" : ""}`}>
              <span className="metadata-label">{f.label}</span>
              <input type="text" className="metadata-input" value={form[f.key]} onChange={update(f.key)} placeholder={f.placeholder} />
            </label>
          ))}
          <label className="metadata-field metadata-field-full">
            <span className="metadata-label">Personal Comments</span>
            <textarea className="metadata-textarea" rows={3} value={form.comments} onChange={update("comments")} placeholder="Notes on tempo, edition, fingering..." />
          </label>
          {error && <div className="metadata-error" role="alert">{error}</div>}
          <div className="metadata-modal-footer">
            <button type="button" className="metadata-btn metadata-btn-cancel" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="metadata-btn metadata-btn-save" disabled={saving}>{saving ? "Saving..." : "Save Details"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
