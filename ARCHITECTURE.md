# Architecture note

## Shape

```
Browser (React + TipTap)  ──JSON/multipart──▶  Express (one Node process)  ──▶  SQLite (better-sqlite3)
        ▲  hash routes, autosave,                 zod validation, sanitizing,        users, documents,
        └─ polling, conflict UI                    access rules, import/export        document_shares
```

It is one deployable unit: Express serves both `/api` and the built client. That keeps hosting free and simple, and reviewers have one URL.

## What I prioritized, and why

The brief scores product judgment over feature count, so I went deep on the parts that make a document editor trustworthy and kept the rest minimal.

1. **Never lose or clobber work.** Autosave is debounced, saves run one at a time (never two in flight), the page warns before you leave with unsaved edits, and it saves when the tab is hidden. Every document has a `version`. A save that was based on an old version gets a 409, and the user picks *Load their version* or *Overwrite with mine*. Two people editing the same doc is the first thing that goes wrong in a shared editor, so I treated it as core rather than a stretch goal.
2. **Access control that can't be skipped.** Every rule (owner, editor, viewer, no access) lives in one module, `server/documents.js`, and every route goes through it. No access returns **404**, not 403, so document ids don't reveal that a document exists. Only owners can share, revoke or delete. Viewers are blocked on the server, not just hidden in the UI.
3. **Safe stored content.** Documents are HTML, so everything (editor saves, API calls, imported files) passes through an allowlist sanitizer before storage. A crafted request can't plant a script that runs in a collaborator's browser.
4. **Useful sharing roles.** Editor and viewer (the "role-based permissions" stretch goal) cost little on top of basic sharing and make the owned vs shared distinction meaningful.

## Key decisions

| Decision | Why | Tradeoff |
| --- | --- | --- |
| **TipTap (ProseMirror)** for the editor | Mature, schema-based rich text. Bold, italic, underline, headings and lists out of the box, with clean HTML output. | ~130 kB gzipped. The editor chunk is lazy-loaded, so the document list stays light. |
| **Store HTML**, not ProseMirror JSON | Readable, easy to sanitize, and the same format that imports (marked, mammoth) produce and export (turndown) consumes. | Weaker structure guarantees than JSON. Fine at this scope. |
| **SQLite** via better-sqlite3 | No external service, nothing for reviewers to pay for, and real SQL constraints (FKs, CHECK on role, cascade on delete). | Single node only. Free hosts have no persistent disk (see README). Moving to Postgres would touch only `db.js` and `documents.js`. |
| **Mocked auth**: pick a seeded user, signed httpOnly cookie | The brief allows it. It keeps the review path to one click and still exercises real per-user authorization on the server. | Not real authentication. The cookie is signed so it can't be forged, but there are no passwords. |
| **Optimistic locking plus 4 s polling** instead of CRDT/WebSockets | Gives correct multi-user behavior (no silent overwrites, remote edits show up) in a fraction of the time. | Not character-level co-editing. Simultaneous edits produce a conflict prompt, not a merge. |
| **Import creates a new document** | The clearest product behavior, and it covers the most common case: bringing an existing file in. | No import into an existing draft and no attachments. |
| **Hash routing, no state library** | Two screens don't justify more. | None at this size. |

## Deliberately out of scope

- Real-time co-editing (CRDT/Yjs), presence cursors, comments and suggestions.
- Real authentication, sign-up, and sharing with emails that aren't registered users.
- Version history, PDF export, images and tables, attachments.
- Pagination and search on the document list.

## What I'd build next with 2–4 more hours

1. **Yjs + WebSocket** collaboration (TipTap has first-class bindings). That replaces conflict prompts with true merging and adds presence.
2. **Version history:** store a snapshot on each save (or every N minutes) with a restore UI. The `version` column is already there.
3. **Persistent hosted DB** (Postgres or Turso) so the live demo keeps data across restarts.
4. **Browser tests** (Playwright) for the editor flows that the API tests don't cover: toolbar, autosave and the conflict banner.

## Testing

`server/app.test.js` (17 tests, vitest + supertest, in-memory SQLite) covers:

- the auth gate;
- create, rename and edit, then reopen with formatting intact;
- sanitizing of scripts and event handlers;
- validation;
- the 409 conflict path;
- the sharing matrix: no access gives 404, an editor can write, a viewer gets 403, only the owner can share, revoke or delete, and an unknown or self share is rejected;
- import of `.md`, `.txt` and `.docx`, including a corrupt `.docx` and unsupported types;
- Markdown export.

The UI flows were checked by hand in the browser: autosave and reload, rename, the toolbar, the viewer read-only mode, remote edits showing up, the conflict banner, share/revoke/error states, and import.
