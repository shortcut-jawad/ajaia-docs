import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { navigate } from './nav.js';

const ACCEPT = '.txt,.md,.docx';

export function timeAgo(iso) {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

export default function DocList() {
  const [docs, setDocs] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);

  const load = () => api.listDocs().then(setDocs, (err) => setError(err.message));
  useEffect(() => {
    load();
  }, []);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const createDoc = () => run(async () => navigate(`/d/${(await api.createDoc()).id}`));

  const importFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    run(async () => navigate(`/d/${(await api.importFile(file)).id}`));
  };

  const deleteDoc = (doc) => {
    if (!window.confirm(`Delete "${doc.title}"? This can't be undone.`)) return;
    run(async () => {
      await api.deleteDoc(doc.id);
      await load();
    });
  };

  return (
    <div className="page">
      <div className="list-actions">
        <button className="btn primary" onClick={createDoc} disabled={busy}>
          + New document
        </button>
        <button className="btn" onClick={() => fileInput.current.click()} disabled={busy}>
          Import file…
        </button>
        <input ref={fileInput} type="file" accept={ACCEPT} hidden onChange={importFile} />
        <span className="muted small">Import supports .txt, .md and .docx (max 2 MB). It creates a new document.</span>
      </div>
      {error && <p className="error">{error}</p>}
      {!docs ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <Section title="My documents" empty="No documents yet. Create one or import a file.">
            {docs.owned.map((d) => (
              <Row
                key={d.id}
                doc={d}
                meta={d.share_count ? `Shared with ${d.share_count}` : 'Private'}
                onDelete={() => deleteDoc(d)}
              />
            ))}
          </Section>
          <Section title="Shared with me" empty="Nothing has been shared with you yet.">
            {docs.shared.map((d) => (
              <Row key={d.id} doc={d} meta={`Owner: ${d.owner_name}`} />
            ))}
          </Section>
        </>
      )}
    </div>
  );
}

function Section({ title, empty, children }) {
  const hasRows = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <section className="doc-section">
      <h2>{title}</h2>
      {hasRows ? <ul className="doc-list">{children}</ul> : <p className="muted empty">{empty}</p>}
    </section>
  );
}

function Row({ doc, meta, onDelete }) {
  return (
    <li className="doc-row">
      <a href={`#/d/${doc.id}`} className="doc-link">
        <span className="doc-icon" aria-hidden>
          ▤
        </span>
        <span className="doc-title">{doc.title}</span>
      </a>
      <span className={`badge ${doc.role}`}>{doc.role}</span>
      <span className="muted small doc-meta">{meta}</span>
      <span className="muted small doc-time">{timeAgo(doc.updated_at)}</span>
      {onDelete ? (
        <button className="btn ghost small danger" onClick={onDelete} aria-label={`Delete ${doc.title}`}>
          Delete
        </button>
      ) : (
        <span />
      )}
    </li>
  );
}
