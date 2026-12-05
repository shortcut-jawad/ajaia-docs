# Ajaia Docs

A lightweight collaborative document editor: create, rename and edit rich-text documents, import files, share them with other users as editor or viewer, and export to Markdown.

**Live demo:** https://ajaia-docs-zku1.onrender.com (see [Deployment](#deployment); the free tier sleeps when idle, so the first load can take ~30 s)

## Demo accounts

Sign-in is mocked: pick an account on the sign-in screen. There are no passwords. You can switch users at any time from the menu in the top right.

| Account            | Role in the seeded "Welcome" doc |
| ------------------ | -------------------------------- |
| `alice@ajaia.test` | Owner                            |
| `bob@ajaia.test`   | Editor (can edit)                |
| `carol@ajaia.test` | Viewer (read only)               |

**Two-minute review path**

1. Sign in as **Alice**. Open "Welcome to Ajaia Docs", edit it, rename it, and use the toolbar. The status next to the title shows *Saving… → All changes saved*. Refresh: everything is still there.
2. Click **Share**. Add or remove people, or change someone between *Can edit* and *Can view*.
3. Switch to **Bob** (top right). The document is listed under **Shared with me** with an `editor` badge, and Bob can edit it.
4. Switch to **Carol**. She sees a `viewer` badge, no toolbar and a read-only page.
5. Back on the list, use **Import file…** with a `.txt`, `.md` or `.docx` file. It becomes a new editable document.
6. To see live updates, open the same document as Alice in one browser and Bob in another (or a private window). Edits from one show up in the other within about 4 seconds. If both edit at the same moment, the second save gets a conflict banner instead of silently overwriting.

## Features

- **Documents:** create, rename, edit, delete (owner only), and autosave (debounced 800 ms, plus a save when the tab is hidden and a warning before leaving with unsaved edits).
- **Rich text:** bold, italic, underline, strikethrough, headings H1–H3, bulleted and numbered lists, quotes, undo/redo, and the usual keyboard shortcuts.
- **File import:** `.txt`, `.md` and `.docx`, up to 2 MB. Each import creates a new document. Formatting is kept where the source has it (Markdown structure; bold, italic, headings and lists from Word).
- **Sharing:** every document has an owner, who can grant access by email as **editor** or **viewer**, change roles and revoke access. The list keeps **My documents** and **Shared with me** apart, with role badges.
- **Persistence:** SQLite. Documents are stored as sanitized HTML, so formatting survives reloads.
- **Concurrent edits:** each save carries a version number. A stale save is rejected (HTTP 409), and the user chooses *Load their version* or *Overwrite with mine*. Other people's saves are picked up by polling.
- **Export:** download any document you can open as Markdown.

## Run locally

Requires Node 20 or newer (22 recommended; see `.nvmrc`).

```bash
npm install
npm run dev        # API on :3001, Vite dev server on http://localhost:5173 (proxies /api)
```

Production-style, single process:

```bash
npm run build      # builds the React client into client/dist
npm start          # serves API + client on http://localhost:3001
```

Tests:

```bash
npm test
```

The database is created at `data/ajaia-docs.db` on first start, along with the demo users and the shared "Welcome" document. Delete the file to reset.

| Env var         | Default                | Purpose                         |
| --------------- | ---------------------- | ------------------------------- |
| `PORT`          | `3001`                 | HTTP port                       |
| `DATABASE_FILE` | `./data/ajaia-docs.db` | SQLite file location            |
| `COOKIE_SECRET` | dev-only value         | Signs the session cookie. Set it in production. |

## Deployment

The app is a single Node process (Express serves the API and the built client), so it runs on any Node host.

- **Render (what the live demo uses):** `render.yaml` is a free-tier blueprint. Dashboard → New → Blueprint → choose the repo. It builds with `npm ci --include=dev && npm run build`, starts with `npm start`, and generates `COOKIE_SECRET`.
  - Caveat: Render's free tier has no persistent disk. Data persists across refreshes and while the instance is up, but resets to the seed data when the instance restarts or sleeps after about 15 minutes idle. A paid persistent disk (`DATABASE_FILE=/var/data/ajaia-docs.db`) or the Docker route below fixes this.
- **Docker / any VM:** `docker build -t ajaia-docs . && docker run -p 3001:3001 -v ajaia-data:/data -e COOKIE_SECRET=change-me ajaia-docs`

## Project layout

```
server/
  app.js          Express routes, validation (zod), error mapping
  documents.js    Document + sharing store; every access rule lives here
  content.js      HTML sanitizing, file import (.txt/.md/.docx), Markdown export
  db.js           SQLite schema + seeded users
  seed.js         Seeds the shared "Welcome" document on an empty database
  app.test.js     API tests (supertest + vitest)
client/src/
  App.jsx         Session, user switcher, hash routing
  DocList.jsx     Owned / shared lists, new document, import
  DocEditor.jsx   TipTap editor, autosave pipeline, conflicts, polling
  Toolbar.jsx     Formatting toolbar
  ShareDialog.jsx Share / change role / revoke
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for decisions and tradeoffs, and [AI_WORKFLOW.md](AI_WORKFLOW.md) for how AI tools were used.
