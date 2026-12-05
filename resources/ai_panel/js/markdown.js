// Lume AI - tiny safe Markdown renderer.
// No dependency, no raw HTML: the source is escaped before any rule is applied,
// links are limited to http(s), and code blocks get a copy button.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const PLACEHOLDER = '\u0000';

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

function renderCodeBlock(language, code) {
  const label = (language || 'text').trim().slice(0, 24) || 'text';
  return (
    '<pre><div class="code-head"><span>' +
    escapeHtml(label) +
    '</span><button type="button" class="mini-btn code-copy">复制</button></div><code>' +
    escapeHtml(code.replace(/\n$/, '')) +
    '</code></pre>'
  );
}

function renderInline(raw) {
  const codes = [];
  let text = escapeHtml(raw);

  // Protect inline code first so ** and _ inside it stay literal.
  text = text.replace(/`([^`\n]+)`/g, (_, code) => {
    codes.push(code);
    return `${PLACEHOLDER}${codes.length - 1}${PLACEHOLDER}`;
  });

  text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, href) => {
    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  text = text.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  text = text.replace(/\n/g, '<br>');

  return text.replace(new RegExp(`${PLACEHOLDER}(\\d+)${PLACEHOLDER}`, 'g'), (_, index) => {
    return `<code>${codes[Number(index)] ?? ''}</code>`;
  });
}

function renderBlocks(markdown) {
  const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  let paragraph = [];
  let list = null;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    html.push(`<p>${renderInline(paragraph.join(' '))}</p>`);
    paragraph = [];
  };

  const closeList = () => {
    if (!list) return;
    html.push(`</${list}>`);
    list = null;
  };

  for (const line of lines) {
    if (!line.trim()) {
      flushParagraph();
      closeList();
      continue;
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      continue;
    }

    if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(line) || /^\s*---+\s*$/.test(line)) {
      flushParagraph();
      closeList();
      html.push('<hr>');
      continue;
    }

    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      flushParagraph();
      closeList();
      html.push(`<blockquote>${renderInline(quote[1])}</blockquote>`);
      continue;
    }

    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      flushParagraph();
      const kind = bullet ? 'ul' : 'ol';
      if (list !== kind) {
        closeList();
        html.push(`<${kind}>`);
        list = kind;
      }
      html.push(`<li>${renderInline((bullet || numbered)[1])}</li>`);
      continue;
    }

    paragraph.push(line.trim());
  }

  flushParagraph();
  closeList();
  return html.join('');
}

export function renderMarkdown(markdown) {
  const source = String(markdown ?? '');
  const parts = [];
  const fence = /```([^\n`]*)\n?([\s\S]*?)(?:```|$)/g;
  let cursor = 0;
  let match;

  while ((match = fence.exec(source)) !== null) {
    if (match.index > cursor) {
      parts.push(renderBlocks(source.slice(cursor, match.index)));
    }
    parts.push(renderCodeBlock(match[1], match[2]));
    cursor = fence.lastIndex;

    // An unclosed fence consumes the rest of the stream; stop here.
    if (!match[0].endsWith('```')) break;
  }

  if (cursor < source.length) parts.push(renderBlocks(source.slice(cursor)));
  return parts.join('');
}
