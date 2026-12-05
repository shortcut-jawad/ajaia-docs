import { randomUUID } from 'node:crypto';

/**
 * All access rules live here so the HTTP layer can't forget one.
 * Roles: 'owner' (can do everything), 'editor' (read + write content/title),
 * 'viewer' (read only). No access is reported as "not found" so document ids
 * don't leak to people who weren't given them.
 */
export class NotFoundError extends Error {}
export class ForbiddenError extends Error {}
export class ConflictError extends Error {
  constructor(message, current) {
    super(message);
    this.current = current;
  }
}
export class ValidationError extends Error {}

const now = () => new Date().toISOString();

export function createDocumentStore(db) {
  const q = {
    roleFor: db.prepare(`
      SELECT d.*, CASE WHEN d.owner_id = @userId THEN 'owner' ELSE s.role END AS role
      FROM documents d
      LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = @userId
      WHERE d.id = @id AND (d.owner_id = @userId OR s.user_id IS NOT NULL)`),
    owned: db.prepare(`
      SELECT d.id, d.title, d.updated_at, d.owner_id, 'owner' AS role,
             (SELECT COUNT(*) FROM document_shares s WHERE s.document_id = d.id) AS share_count
      FROM documents d WHERE d.owner_id = ? ORDER BY d.updated_at DESC`),
    shared: db.prepare(`
      SELECT d.id, d.title, d.updated_at, d.owner_id, s.role, u.name AS owner_name, u.email AS owner_email
      FROM document_shares s
      JOIN documents d ON d.id = s.document_id
      JOIN users u ON u.id = d.owner_id
      WHERE s.user_id = ? ORDER BY d.updated_at DESC`),
    insert: db.prepare(`
      INSERT INTO documents (id, owner_id, title, content, version, created_at, updated_at)
      VALUES (@id, @owner_id, @title, @content, 1, @ts, @ts)`),
    update: db.prepare(`
      UPDATE documents SET title = @title, content = @content, version = version + 1, updated_at = @ts
      WHERE id = @id`),
    remove: db.prepare('DELETE FROM documents WHERE id = ?'),
    shares: db.prepare(`
      SELECT u.id AS user_id, u.email, u.name, s.role, s.created_at
      FROM document_shares s JOIN users u ON u.id = s.user_id
      WHERE s.document_id = ? ORDER BY s.created_at`),
    upsertShare: db.prepare(`
      INSERT INTO document_shares (document_id, user_id, role, created_at) VALUES (@documentId, @userId, @role, @ts)
      ON CONFLICT (document_id, user_id) DO UPDATE SET role = excluded.role`),
    removeShare: db.prepare('DELETE FROM document_shares WHERE document_id = ? AND user_id = ?'),
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE'),
  };

  function load(id, userId) {
    const doc = q.roleFor.get({ id, userId });
    if (!doc) throw new NotFoundError('Document not found');
    return doc;
  }

  function requireOwner(id, userId) {
    const doc = load(id, userId);
    if (doc.role !== 'owner') throw new ForbiddenError('Only the owner can do that');
    return doc;
  }

  return {
    list(userId) {
      return { owned: q.owned.all(userId), shared: q.shared.all(userId) };
    },

    get(id, userId) {
      const doc = load(id, userId);
      return { ...doc, shares: doc.role === 'owner' ? q.shares.all(id) : undefined };
    },

    create(userId, { title, content }) {
      const id = randomUUID();
      q.insert.run({ id, owner_id: userId, title, content, ts: now() });
      return this.get(id, userId);
    },

    /** Optimistic concurrency: callers send the version they edited; stale writes get a 409. */
    update(id, userId, { title, content, version }) {
      const doc = load(id, userId);
      if (doc.role === 'viewer') throw new ForbiddenError('You have view-only access to this document');
      if (version !== undefined && version !== doc.version) {
        throw new ConflictError('This document changed since you opened it', this.get(id, userId));
      }
      q.update.run({ id, title: title ?? doc.title, content: content ?? doc.content, ts: now() });
      return this.get(id, userId);
    },

    remove(id, userId) {
      requireOwner(id, userId);
      q.remove.run(id);
    },

    share(id, userId, { email, role }) {
      requireOwner(id, userId);
      const target = q.userByEmail.get(email);
      if (!target) throw new ValidationError(`No user with email ${email}`);
      if (target.id === userId) throw new ValidationError('You already own this document');
      q.upsertShare.run({ documentId: id, userId: target.id, role, ts: now() });
      return q.shares.all(id);
    },

    unshare(id, userId, targetUserId) {
      requireOwner(id, userId);
      q.removeShare.run(id, targetUserId);
      return q.shares.all(id);
    },
  };
}
