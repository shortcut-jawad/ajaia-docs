# Submission: Ajaia Docs (Full Stack Product Engineer)

**Candidate:** Muhammad Jawad
**Live app:** https://ajaia-docs-zku1.onrender.com
**Walkthrough video:** see `VIDEO_URL.txt`
**Source:** this folder (also at https://github.com/shortcut-jawad/ajaia-docs)

## Test accounts

No passwords. Choose an account on the sign-in screen and switch any time from the top-right menu.

- `alice@ajaia.test`: owns the seeded "Welcome to Ajaia Docs" document
- `bob@ajaia.test`: has **editor** access to it
- `carol@ajaia.test`: has **viewer** access to it

## What's included

| Item | Location |
| --- | --- |
| Source code | `server/` (Express + SQLite API), `client/` (React + TipTap) |
| Setup and run instructions | `README.md` |
| Architecture note | `ARCHITECTURE.md` |
| AI workflow note | `AI_WORKFLOW.md` |
| This file | `SUBMISSION.md` |
| Walkthrough video link | `VIDEO_URL.txt` |
| Screenshots | `screenshots/` (sign-in, owner list, editor, share dialog, editor's "Shared with me", viewer read-only) |
| Automated tests | `server/app.test.js` (17 API tests, run with `npm test`) |
| Deployment config | `render.yaml` (Render free tier), `Dockerfile` |

## Status

**Working end to end**

- Create, rename, edit, autosave and reopen documents.
- Bold, italic, underline, strikethrough, H1–H3, bulleted and numbered lists, quotes, undo/redo.
- Import `.txt`, `.md` or `.docx` (2 MB max) as a new document.
- Sharing by email with editor or viewer roles. The owner can change roles and revoke access. My documents and Shared with me are separate lists with role badges.
- Persistence in SQLite with formatting preserved.
- Server-enforced permissions. No access returns 404, so document ids don't leak.
- Version-checked saves with a conflict prompt, and other users' saves picked up every 4 s.
- Markdown export (stretch).
- Validation and error states: empty or too-long title, unknown share email, bad or oversized file, network or save failure with Retry.

**Partial / known limits**

- Collaboration uses polling plus conflict detection, not real-time character merging.
- Auth is mocked with seeded users.
- On Render's free tier the database resets to seed data when the instance restarts or sleeps (about 15 min idle). Refresh and normal use persist fine. See README → Deployment.
- The Dockerfile was written but not built locally (Docker wasn't running on my machine). Render is the tested deploy path.

**Next 2–4 hours**

1. Yjs + WebSocket co-editing with presence.
2. Version history with restore.
3. A hosted persistent database for the demo (Postgres or Turso).
4. Playwright tests for the editor UI flows.
