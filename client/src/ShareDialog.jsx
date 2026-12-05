import { useEffect, useState } from 'react';
import { api } from './api.js';

export default function ShareDialog({ doc, users, onClose, onChange }) {
  const shares = doc.shares ?? [];
  const candidates = users.filter((u) => !shares.some((s) => s.user_id === u.id));
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      onChange(await fn());
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e) => {
    e.preventDefault();
    if (await run(() => api.share(doc.id, email.trim(), role))) setEmail('');
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal card" role="dialog" aria-modal="true" aria-labelledby="share-title">
        <h2 id="share-title">Share “{doc.title}”</h2>
        <form className="share-form" onSubmit={add}>
          <input
            list="share-candidates"
            type="email"
            placeholder="Email, e.g. bob@ajaia.test"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
            aria-label="Email to share with"
          />
          <datalist id="share-candidates">
            {candidates.map((u) => (
              <option key={u.id} value={u.email}>
                {u.name}
              </option>
            ))}
          </datalist>
          <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Access level">
            <option value="editor">Can edit</option>
            <option value="viewer">Can view</option>
          </select>
          <button className="btn primary" disabled={busy || !email.trim()}>
            Share
          </button>
        </form>
        {error && <p className="error">{error}</p>}

        <h3 className="small muted">People with access</h3>
        <ul className="share-list">
          <li>
            <span className="avatar">★</span>
            <span className="grow">You</span>
            <span className="muted small">Owner</span>
          </li>
          {shares.map((s) => (
            <li key={s.user_id}>
              <span className="avatar">{s.name[0]}</span>
              <span className="grow">
                {s.name}
                <br />
                <span className="muted small">{s.email}</span>
              </span>
              <select
                value={s.role}
                disabled={busy}
                onChange={(e) => run(() => api.share(doc.id, s.email, e.target.value))}
                aria-label={`Access for ${s.name}`}
              >
                <option value="editor">Can edit</option>
                <option value="viewer">Can view</option>
              </select>
              <button
                className="btn ghost small danger"
                disabled={busy}
                onClick={() => run(() => api.unshare(doc.id, s.user_id))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
