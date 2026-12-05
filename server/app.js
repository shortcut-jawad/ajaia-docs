import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { z } from 'zod';
import {
  createDocumentStore,
  NotFoundError,
  ForbiddenError,
  ConflictError,
  ValidationError,
} from './documents.js';
import { sanitizeContent, fileToDocument, documentToMarkdown, UnsupportedFileError, IMPORT_TYPES } from './content.js';

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const MAX_CONTENT_CHARS = 1_000_000;

const titleSchema = z.string().trim().min(1, 'Title cannot be empty').max(200, 'Title is too long (max 200)');
const contentSchema = z.string().max(MAX_CONTENT_CHARS, 'Document is too large');

const schemas = {
  login: z.object({ email: z.string().email() }),
  create: z.object({ title: titleSchema.optional(), content: contentSchema.optional() }),
  update: z
    .object({ title: titleSchema.optional(), content: contentSchema.optional(), version: z.number().int().optional() })
    .refine((b) => b.title !== undefined || b.content !== undefined, 'Nothing to update'),
  share: z.object({ email: z.string().trim().email('Enter a valid email'), role: z.enum(['viewer', 'editor']) }),
};

function parse(schema, body) {
  const result = schema.safeParse(body ?? {});
  if (!result.success) throw new ValidationError(result.error.issues[0].message);
  return result.data;
}

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createApp({ db, cookieSecret = 'dev-only-secret', clientDist } = {}) {
  const app = express();
  const docs = createDocumentStore(db);
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } });
  const userById = db.prepare('SELECT id, email, name FROM users WHERE id = ?');
  const userByEmail = db.prepare('SELECT id, email, name FROM users WHERE email = ? COLLATE NOCASE');

  app.set('trust proxy', 1); // hosted behind an HTTPS proxy (Render, Fly, etc.)
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser(cookieSecret));

  // --- Session (mocked auth: pick one of the seeded users) -----------------
  app.use('/api', (req, _res, next) => {
    const uid = req.signedCookies?.uid;
    req.user = uid ? userById.get(uid) : undefined;
    next();
  });

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/users', (_req, res) => res.json(db.prepare('SELECT id, email, name FROM users ORDER BY name').all()));

  app.post('/api/session', (req, res) => {
    const { email } = parse(schemas.login, req.body);
    const user = userByEmail.get(email);
    if (!user) throw new ValidationError('Unknown user. Use one of the demo accounts.');
    res.cookie('uid', user.id, {
      signed: true,
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      maxAge: 30 * 24 * 3600 * 1000,
    });
    res.json(user);
  });
  // 200 with null when signed out, so the app's first load doesn't log a failed request.
  app.get('/api/session', (req, res) => res.json(req.user ?? null));
  app.delete('/api/session', (_req, res) => {
    res.clearCookie('uid');
    res.status(204).end();
  });

  // Everything below requires a signed-in user.
  app.use('/api/documents', (req, res, next) =>
    req.user ? next() : res.status(401).json({ error: 'Not signed in' }),
  );

  // --- Documents -------------------------------------------------------------
  app.get('/api/documents', (req, res) => res.json(docs.list(req.user.id)));

  app.post('/api/documents', (req, res) => {
    const body = parse(schemas.create, req.body);
    const doc = docs.create(req.user.id, {
      title: body.title ?? 'Untitled document',
      content: sanitizeContent(body.content ?? ''),
    });
    res.status(201).json(doc);
  });

  app.post(
    '/api/documents/import',
    upload.single('file'),
    asyncRoute(async (req, res) => {
      if (!req.file) throw new ValidationError(`Choose a file to import (${Object.keys(IMPORT_TYPES).join(', ')})`);
      const { title, content } = await fileToDocument(req.file.originalname, req.file.buffer);
      res.status(201).json(docs.create(req.user.id, { title, content }));
    }),
  );

  app.get('/api/documents/:id', (req, res) => res.json(docs.get(req.params.id, req.user.id)));

  app.patch('/api/documents/:id', (req, res) => {
    const body = parse(schemas.update, req.body);
    if (body.content !== undefined) body.content = sanitizeContent(body.content);
    res.json(docs.update(req.params.id, req.user.id, body));
  });

  app.delete('/api/documents/:id', (req, res) => {
    docs.remove(req.params.id, req.user.id);
    res.status(204).end();
  });

  app.get('/api/documents/:id/export.md', (req, res) => {
    const doc = docs.get(req.params.id, req.user.id);
    const filename = doc.title.replace(/[^\w\- ]+/g, '').trim() || 'document';
    res.type('text/markdown').attachment(`${filename}.md`).send(documentToMarkdown(doc));
  });

  app.post('/api/documents/:id/shares', (req, res) => {
    res.json(docs.share(req.params.id, req.user.id, parse(schemas.share, req.body)));
  });

  app.delete('/api/documents/:id/shares/:userId', (req, res) => {
    res.json(docs.unshare(req.params.id, req.user.id, req.params.userId));
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // --- Static client (production build) --------------------------------------
  if (clientDist && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  // --- Errors ----------------------------------------------------------------
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof ValidationError || err instanceof UnsupportedFileError) {
      return res.status(400).json({ error: err.message });
    }
    if (err instanceof multer.MulterError) {
      const message =
        err.code === 'LIMIT_FILE_SIZE' ? `File is too large (max ${MAX_UPLOAD_BYTES / 1024 / 1024} MB)` : err.message;
      return res.status(400).json({ error: message });
    }
    if (err instanceof NotFoundError) return res.status(404).json({ error: err.message });
    if (err instanceof ForbiddenError) return res.status(403).json({ error: err.message });
    if (err instanceof ConflictError) return res.status(409).json({ error: err.message, current: err.current });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON' });
    console.error(err);
    return res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}
