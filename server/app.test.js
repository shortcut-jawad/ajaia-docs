import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { openDb } from './db.js';
import { createApp } from './app.js';

let app;

async function signIn(email) {
  const agent = request.agent(app);
  await agent.post('/api/session').send({ email }).expect(200);
  return agent;
}

beforeEach(() => {
  app = createApp({ db: openDb(':memory:'), cookieSecret: 'test' });
});

describe('auth', () => {
  it('rejects document access without a session', async () => {
    await request(app).get('/api/documents').expect(401);
  });

  it('rejects unknown users', async () => {
    const res = await request(app).post('/api/session').send({ email: 'mallory@evil.test' }).expect(400);
    expect(res.body.error).toMatch(/Unknown user/);
  });
});

describe('documents', () => {
  it('creates, renames, edits and reopens a document with formatting preserved', async () => {
    const alice = await signIn('alice@ajaia.test');
    const { body: created } = await alice.post('/api/documents').send({}).expect(201);
    expect(created.title).toBe('Untitled document');
    expect(created.role).toBe('owner');

    const html = '<h2>Plan</h2><p><strong>Bold</strong> <em>it</em> <u>u</u></p><ul><li>one</li></ul>';
    await alice
      .patch(`/api/documents/${created.id}`)
      .send({ title: 'Q3 plan', content: html, version: created.version })
      .expect(200);

    const { body: reopened } = await alice.get(`/api/documents/${created.id}`).expect(200);
    expect(reopened.title).toBe('Q3 plan');
    expect(reopened.content).toBe(html);
    expect(reopened.version).toBe(created.version + 1);
  });

  it('strips scripts and event handlers from saved content', async () => {
    const alice = await signIn('alice@ajaia.test');
    const { body } = await alice
      .post('/api/documents')
      .send({ content: '<p onclick="steal()">hi</p><script>alert(1)</script><img src=x onerror=alert(1)>' })
      .expect(201);
    expect(body.content).toBe('<p>hi</p>');
  });

  it('validates titles', async () => {
    const alice = await signIn('alice@ajaia.test');
    const { body: doc } = await alice.post('/api/documents').send({}).expect(201);
    const res = await alice.patch(`/api/documents/${doc.id}`).send({ title: '   ' }).expect(400);
    expect(res.body.error).toBe('Title cannot be empty');
  });

  it('rejects a stale save with 409 and returns the latest copy', async () => {
    const alice = await signIn('alice@ajaia.test');
    const { body: doc } = await alice.post('/api/documents').send({}).expect(201);
    await alice.patch(`/api/documents/${doc.id}`).send({ content: '<p>first</p>', version: doc.version }).expect(200);
    const res = await alice
      .patch(`/api/documents/${doc.id}`)
      .send({ content: '<p>stale</p>', version: doc.version })
      .expect(409);
    expect(res.body.current.content).toBe('<p>first</p>');
  });
});

describe('sharing', () => {
  let alice;
  let bob;
  let carol;
  let docId;

  beforeEach(async () => {
    alice = await signIn('alice@ajaia.test');
    bob = await signIn('bob@ajaia.test');
    carol = await signIn('carol@ajaia.test');
    ({
      body: { id: docId },
    } = await alice.post('/api/documents').send({ title: 'Secret', content: '<p>v1</p>' }));
  });

  it('hides a document from users it was not shared with', async () => {
    await bob.get(`/api/documents/${docId}`).expect(404);
    const { body } = await bob.get('/api/documents').expect(200);
    expect(body.shared).toHaveLength(0);
  });

  it('lets the owner grant editor and viewer access, shown as owned vs shared', async () => {
    await alice.post(`/api/documents/${docId}/shares`).send({ email: 'bob@ajaia.test', role: 'editor' }).expect(200);
    await alice.post(`/api/documents/${docId}/shares`).send({ email: 'carol@ajaia.test', role: 'viewer' }).expect(200);

    const { body: aliceList } = await alice.get('/api/documents');
    expect(aliceList.owned.map((d) => d.id)).toContain(docId);
    expect(aliceList.owned[0].share_count).toBe(2);

    const { body: bobList } = await bob.get('/api/documents');
    expect(bobList.owned).toHaveLength(0);
    expect(bobList.shared[0]).toMatchObject({ id: docId, role: 'editor', owner_email: 'alice@ajaia.test' });

    // Editor can write, viewer cannot.
    await bob.patch(`/api/documents/${docId}`).send({ content: '<p>bob was here</p>' }).expect(200);
    const denied = await carol.patch(`/api/documents/${docId}`).send({ content: '<p>nope</p>' }).expect(403);
    expect(denied.body.error).toMatch(/view-only/);
    const { body: carolView } = await carol.get(`/api/documents/${docId}`).expect(200);
    expect(carolView.content).toBe('<p>bob was here</p>');
    expect(carolView.shares).toBeUndefined();
  });

  it('only the owner can share, delete, or revoke', async () => {
    await alice.post(`/api/documents/${docId}/shares`).send({ email: 'bob@ajaia.test', role: 'editor' }).expect(200);
    await bob.post(`/api/documents/${docId}/shares`).send({ email: 'carol@ajaia.test', role: 'editor' }).expect(403);
    await bob.delete(`/api/documents/${docId}`).expect(403);

    await alice.delete(`/api/documents/${docId}/shares/u_bob`).expect(200);
    await bob.get(`/api/documents/${docId}`).expect(404);
  });

  it('rejects sharing with unknown users or yourself', async () => {
    const unknown = await alice
      .post(`/api/documents/${docId}/shares`)
      .send({ email: 'nobody@ajaia.test', role: 'viewer' })
      .expect(400);
    expect(unknown.body.error).toMatch(/No user/);
    await alice.post(`/api/documents/${docId}/shares`).send({ email: 'alice@ajaia.test', role: 'viewer' }).expect(400);
  });
});

describe('file import', () => {
  it('turns a markdown file into an editable document', async () => {
    const alice = await signIn('alice@ajaia.test');
    const { body } = await alice
      .post('/api/documents/import')
      .attach('file', Buffer.from('# Notes\n\n- **one**\n- two\n'), 'meeting-notes.md')
      .expect(201);
    expect(body.title).toBe('meeting-notes');
    expect(body.content).toContain('<h1>Notes</h1>');
    expect(body.content).toContain('<li><strong>one</strong></li>');
  });

  it('keeps paragraphs from a text file and escapes markup', async () => {
    const alice = await signIn('alice@ajaia.test');
    const { body } = await alice
      .post('/api/documents/import')
      .attach('file', Buffer.from('Hello <b>world</b>\nline 2\n\nSecond para'), 'plain.txt')
      .expect(201);
    expect(body.content).toBe('<p>Hello &lt;b&gt;world&lt;/b&gt;<br />line 2</p><p>Second para</p>');
  });

  it('converts a .docx file, keeping inline formatting', async () => {
    const alice = await signIn('alice@ajaia.test');
    const { body } = await alice
      .post('/api/documents/import')
      .attach('file', new URL('./fixtures/launch-checklist.docx', import.meta.url).pathname)
      .expect(201);
    expect(body.title).toBe('launch-checklist');
    expect(body.content).toContain('<strong>bold</strong>');
    expect(body.content).toContain('<em>italic</em>');
  });

  it('reports a corrupt .docx as a 400, not a crash', async () => {
    const alice = await signIn('alice@ajaia.test');
    const res = await alice
      .post('/api/documents/import')
      .attach('file', Buffer.from('not a zip'), 'broken.docx')
      .expect(400);
    expect(res.body.error).toMatch(/could not be read/);
  });

  it('rejects unsupported types and missing files', async () => {
    const alice = await signIn('alice@ajaia.test');
    const res = await alice.post('/api/documents/import').attach('file', Buffer.from('x'), 'evil.exe').expect(400);
    expect(res.body.error).toMatch(/Unsupported file type/);
    await alice.post('/api/documents/import').expect(400);
  });

  it('exports a document as markdown', async () => {
    const alice = await signIn('alice@ajaia.test');
    const { body: doc } = await alice
      .post('/api/documents')
      .send({ title: 'Export me', content: '<h2>Hi</h2><ul><li><strong>a</strong></li></ul>' });
    const res = await alice.get(`/api/documents/${doc.id}/export.md`).expect(200);
    expect(res.headers['content-disposition']).toContain('Export me.md');
    expect(res.text).toContain('# Export me');
    expect(res.text).toContain('## Hi');
    expect(res.text).toMatch(/-\s+\*\*a\*\*/);
  });
});

describe('session', () => {
  it('reports null when signed out and the user when signed in', async () => {
    expect((await request(app).get('/api/session').expect(200)).body).toBeNull();
    const alice = await signIn('alice@ajaia.test');
    expect((await alice.get('/api/session').expect(200)).body.email).toBe('alice@ajaia.test');
  });
});
