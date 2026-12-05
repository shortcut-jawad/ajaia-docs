import path from 'node:path';
import mammoth from 'mammoth';
import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import TurndownService from 'turndown';

/**
 * Documents are stored as HTML produced by the editor. Everything that enters
 * storage goes through this allowlist, so a crafted API call or imported file
 * cannot smuggle scripts or styles into another user's browser.
 */
const SANITIZE_OPTIONS = {
  allowedTags: [
    'p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's',
    'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'hr', 'a',
  ],
  allowedAttributes: { a: ['href', 'target', 'rel'], ol: ['start'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  transformTags: {
    b: 'strong',
    i: 'em',
    h4: 'h3',
    h5: 'h3',
    h6: 'h3',
  },
};

export function sanitizeContent(html) {
  return sanitizeHtml(html ?? '', SANITIZE_OPTIONS);
}

export const IMPORT_TYPES = {
  '.txt': 'Plain text',
  '.md': 'Markdown',
  '.docx': 'Word document',
};

export class UnsupportedFileError extends Error {}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function textToHtml(text) {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/** Turn an uploaded file into { title, content } ready to store as a document. */
export async function fileToDocument(originalName, buffer) {
  const ext = path.extname(originalName).toLowerCase();
  const title = path.basename(originalName, path.extname(originalName)).trim() || 'Imported document';

  let html;
  if (ext === '.txt') {
    html = textToHtml(buffer.toString('utf8'));
  } else if (ext === '.md') {
    html = await marked.parse(buffer.toString('utf8'));
  } else if (ext === '.docx') {
    try {
      ({ value: html } = await mammoth.convertToHtml({ buffer }));
    } catch {
      throw new UnsupportedFileError('That .docx file could not be read. Is it a valid Word document?');
    }
  } else {
    throw new UnsupportedFileError(
      `Unsupported file type "${ext || 'none'}". Supported: ${Object.keys(IMPORT_TYPES).join(', ')}`,
    );
  }

  return { title: title.slice(0, 200), content: sanitizeContent(html) };
}

const turndown = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-' });
turndown.addRule('underline', { filter: ['u'], replacement: (text) => `<u>${text}</u>` });

export function documentToMarkdown({ title, content }) {
  return `# ${title}\n\n${turndown.turndown(content || '')}\n`;
}
