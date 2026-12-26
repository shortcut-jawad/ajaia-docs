import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { api } from './api.js';
import Toolbar from './Toolbar.jsx';
import ShareDialog from './ShareDialog.jsx';

const SAVE_DELAY_MS = 800;
const POLL_MS = 4000;

const STATUS_TEXT = {
  saved: 'All changes saved',
  dirty: 'Unsaved changes…',
  saving: 'Saving…',
  error: 'Save failed',
  conflict: 'Edit conflict',
};

export default function DocEditor({ id, user, users }) {
  const [doc, setDoc] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState('saved');
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState(null);
  const [sharing, setSharing] = useState(false);

  // Save pipeline state lives in refs so the editor callbacks always see the latest values.
  const version = useRef(0);
  const pending = useRef({});
  const saving = useRef(false);
  const timer = useRef(null);
  const statusRef = useRef('saved');

  const setSaveStatus = (next, msg = '') => {
    statusRef.current = next;
    setStatus(next);
    setMessage(msg);
  };

  const canEdit = doc && doc.role !== 'viewer';

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false }, heading: { levels: [1, 2, 3] } }),
      Placeholder.configure({ placeholder: 'Start writing…' }),
    ],
    content: '',
    editable: false,
    shouldRerenderOnTransaction: true,
    onUpdate: ({ editor: ed }) => schedule({ content: ed.getHTML() }),
  });

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (saving.current || statusRef.current === 'conflict') return;
    const patch = pending.current;
    if (Object.keys(patch).length === 0) return;
    pending.current = {};
    saving.current = true;
    setSaveStatus('saving');
    try {
      const saved = await api.updateDoc(id, { ...patch, version: version.current });
      version.current = saved.version;
      setDoc(saved);
      setSaveStatus(Object.keys(pending.current).length ? 'dirty' : 'saved');
    } catch (err) {
      pending.current = { ...patch, ...pending.current };
      if (err.status === 409) {
        setConflict(err.body.current);
        setSaveStatus('conflict', 'Someone else saved this document while you were editing.');
      } else {
        setSaveStatus('error', err.message);
      }
    } finally {
      saving.current = false;
    }
    if (Object.keys(pending.current).length && statusRef.current === 'dirty') flush();
  }, [id]);

  const schedule = useCallback(
    (patch) => {
      Object.assign(pending.current, patch);
      if (statusRef.current !== 'conflict') setSaveStatus('dirty');
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY_MS);
    },
    [flush],
  );

  const applyServerCopy = useCallback(
    (fresh) => {
      version.current = fresh.version;
      setDoc(fresh);
      setTitle(fresh.title);
      if (editor && editor.getHTML() !== fresh.content) {
        const { from, to } = editor.state.selection;
        editor.commands.setContent(fresh.content, { emitUpdate: false });
        const max = editor.state.doc.content.size;
        editor.commands.setTextSelection({ from: Math.min(from, max), to: Math.min(to, max) });
      }
      editor?.setEditable(fresh.role !== 'viewer', false);
    },
    [editor],
  );

  // Initial load.
  useEffect(() => {
    if (!editor) return;
    api.getDoc(id).then(
      (fresh) => applyServerCopy(fresh),
      (err) => setLoadError(err.status === 404 ? 'This document does not exist or has not been shared with you.' : err.message),
    );
  }, [id, editor, applyServerCopy]);

  // Pick up other people's saves while we have no unsaved edits of our own.
  useEffect(() => {
    if (!doc) return undefined;
    const busy = () => saving.current || Object.keys(pending.current).length > 0 || statusRef.current === 'conflict';
    const poll = setInterval(async () => {
      if (busy()) return;
      const startVersion = version.current;
      try {
        const fresh = await api.getDoc(id);
        // We may have typed or saved while this was in flight. Applying it now would
        // hide a conflict or restore older text, so drop it and let a later poll catch up.
        if (busy() || version.current !== startVersion) return;
        if (fresh.version !== version.current || fresh.role !== doc.role) applyServerCopy(fresh);
      } catch (err) {
        if (err.status === 404) setLoadError('You no longer have access to this document.');
      }
    }, POLL_MS);
    return () => clearInterval(poll);
  }, [doc, id, applyServerCopy]);

  // Warn before leaving with unsaved edits, and save when the tab is hidden.
  useEffect(() => {
    const beforeUnload = (e) => {
      if (saving.current || Object.keys(pending.current).length) e.preventDefault();
    };
    const hidden = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('visibilitychange', hidden);
      flush();
    };
  }, [flush]);

  const commitTitle = () => {
    const next = title.trim();
    if (!next) {
      setTitle(doc.title);
      setSaveStatus(statusRef.current, 'Title cannot be empty.');
      return;
    }
    if (next !== doc.title || pending.current.title) {
      schedule({ title: next.slice(0, 200) });
      flush();
    }
  };

  const resolveConflict = (keepMine) => {
    const latest = conflict;
    setConflict(null);
    if (keepMine) {
      version.current = latest.version;
      setSaveStatus('dirty');
      flush();
    } else {
      pending.current = {};
      setSaveStatus('saved');
      applyServerCopy(latest);
    }
  };

  if (loadError) {
    return (
      <div className="page">
        <p className="error">{loadError}</p>
        <a href="#/">← Back to documents</a>
      </div>
    );
  }

  return (
    <div className="editor-page">
      <div className="editor-header">
        <a href="#/" className="back" aria-label="Back to documents">
          ←
        </a>
        <input
          className="title-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          readOnly={!canEdit}
          maxLength={200}
          aria-label="Document title"
          placeholder="Untitled document"
        />
        {doc && <span className={`badge ${doc.role}`}>{doc.role}</span>}
        <span className={`save-status ${status}`} role="status">
          {doc ? (canEdit ? STATUS_TEXT[status] : 'View only') : 'Loading…'}
        </span>
        {status === 'error' && (
          <button className="btn small" onClick={flush}>
            Retry
          </button>
        )}
        <div className="spacer" />
        {doc && (
          <a className="btn" href={api.exportUrl(id)} download>
            Export .md
          </a>
        )}
        {doc?.role === 'owner' && (
          <button className="btn primary" onClick={() => setSharing(true)}>
            Share
          </button>
        )}
      </div>

      {message && status !== 'conflict' && <p className="error inline">{message}</p>}
      {conflict && (
        <div className="banner warn">
          <span>{message}</span>
          <button className="btn small" onClick={() => resolveConflict(false)}>
            Load their version
          </button>
          <button className="btn small" onClick={() => resolveConflict(true)}>
            Overwrite with mine
          </button>
        </div>
      )}
      {doc && !canEdit && (
        <div className="banner info">You have view-only access. {doc.owner_id !== user.id && 'Ask the owner for edit access.'}</div>
      )}

      {canEdit && <Toolbar editor={editor} />}
      <div className="paper">
        <EditorContent editor={editor} />
      </div>

      {sharing && (
        <ShareDialog
          doc={doc}
          users={users.filter((u) => u.id !== user.id)}
          onClose={() => setSharing(false)}
          onChange={(shares) => setDoc((d) => ({ ...d, shares }))}
        />
      )}
    </div>
  );
}
