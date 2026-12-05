import { createDocumentStore } from './documents.js';

const WELCOME = `
<h1>Welcome to Ajaia Docs</h1>
<p>This is a <strong>seeded</strong> document owned by <em>Alice</em> and shared with Bob (editor) and Carol (viewer).</p>
<h2>Try this</h2>
<ol>
  <li>Edit this text. It saves on its own.</li>
  <li>Switch user (top right) to <u>Bob</u> and see the same document under <em>Shared with me</em>.</li>
  <li>Switch to <u>Carol</u>: she can read it but not edit it.</li>
</ol>
<ul><li>Bold, italic, underline</li><li>Headings</li><li>Bulleted and numbered lists</li></ul>
`.trim();

/** Give a fresh database one shared document so reviewers can see sharing right away. */
export function seedDemoContent(db) {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM documents').get();
  if (count > 0) return;
  const store = createDocumentStore(db);
  const doc = store.create('u_alice', { title: 'Welcome to Ajaia Docs', content: WELCOME });
  store.share(doc.id, 'u_alice', { email: 'bob@ajaia.test', role: 'editor' });
  store.share(doc.id, 'u_alice', { email: 'carol@ajaia.test', role: 'viewer' });
}
