# AI workflow note

## Tools

- **Claude Code (Claude Opus)** in the terminal and desktop app was the main pair programmer. It scaffolded the project, wrote first drafts of the server, client and tests, and drove a browser to click through the UI.
- **Claude's browser automation** ran the end-to-end checks against the running app (sign in, edit, reload, switch users, share, import).

## Where AI materially sped things up

- **Boilerplate and wiring:** Express routes, zod schemas, the SQLite schema, Vite config, and the share dialog and list UI took minutes instead of an hour.
- **Library glue I'd otherwise read docs for:** the TipTap v3 setup, mammoth (`.docx` → HTML), marked, turndown, and the sanitize-html allowlist.
- **Test breadth:** once I described the access matrix (owner, editor, viewer, none), it drafted the supertest cases quickly, and I trimmed and adjusted them.
- **Manual QA:** scripted browser passes over every flow after each change, including the hard-to-reproduce ones (forcing a 409 by saving from a second session mid-edit).

## What I changed or rejected

- **A spurious save on open.** In the first editor draft, opening a document called `editor.setEditable(...)`. TipTap emits an `update` event by default, which triggered an autosave of unchanged content. That would have bumped the version for every viewer and, for viewers, failed with a 403. I changed it to `setEditable(x, false)`.
- **Secure cookie flag.** The draft set `secure` from `NODE_ENV === 'production'`, which breaks sign-in when the production build runs over plain HTTP locally. I switched to `trust proxy` + `req.secure`, so it's correct both behind Render's HTTPS proxy and on localhost.
- **401 noise.** `GET /api/session` returned 401 when signed out, so every first visit logged a red console error. It now returns `200 null`, and the 401 is kept for protected routes.
- **Leaking document existence.** The draft returned 403 for documents you can't access. I changed it to 404 and kept 403 only for "you can see it but can't do that" (a viewer editing, a non-owner sharing).
- **Circular import** between `App.jsx` and `DocList.jsx` for the `navigate` helper. I moved it into its own module.
- **Scope pushback.** The obvious AI suggestion for "collaborative" was Yjs + WebSockets. I rejected it for this timebox in favor of optimistic locking with a conflict prompt plus polling: correct behavior (no silent overwrites) at a fraction of the risk. It's first on the next-steps list.
- **Duplicate extension.** The first install added `@tiptap/extension-underline`, but StarterKit v3 already includes Underline (registering it twice logs a warning). I removed it.
- **Bundle size.** I lazy-loaded the editor chunk after the first build reported a 640 kB bundle. The list page now loads about 72 kB gzipped.

## How I verified correctness, UX and reliability

- **Automated:** 17 API tests on an in-memory database, covering the sharing and permission matrix, sanitizing, validation, conflicts, all three import types (including a real `.docx` fixture and a corrupt one) and export. I wrote the access matrix down before the tests and checked each case against it, not against whatever the code did.
- **End to end in a real browser,** against the production build (`npm run build && npm start`):
  - typing and toolbar formatting, then reloading and confirming the stored HTML through the API;
  - rename;
  - the viewer read-only mode;
  - remote edits appearing within one poll;
  - a forced edit conflict, resolved both ways;
  - share, role change, revoke, and the unknown-email error;
  - importing through the real file input;
  - the console checked for unexpected errors.
- **Reading the diff:** I read every generated file before keeping it, with extra attention on the access checks in `documents.js` and the save pipeline in `DocEditor.jsx`, since those are where a plausible-looking bug costs the most.
