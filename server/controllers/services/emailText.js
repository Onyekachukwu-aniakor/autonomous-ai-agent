const MAX_TEXT = 20_000;
const MAX_HTML = 500_000;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

// Good enough to read. The result is only ever shown as text, never as HTML.
function htmlToText(html) {
  return html
    .slice(0, MAX_HTML)
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/gi, (_, name) => ENTITIES[name.toLowerCase()])
    .replace(/&#(\d{1,6});/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}

// Most mail programs add a copy of our own email at the end. Only that is removed:
// anything the customer wrote below or between quoted lines stays.
function withoutQuote(text) {
  const lines = text.replaceAll('\r\n', '\n').trimEnd().split('\n');
  let end = lines.length;
  while (end && /^\s*(>.*)?$/.test(lines[end - 1])) end -= 1;
  if (end === lines.length) return text;
  // "On Monday, Shop wrote:" can be split over two lines.
  const size = [1, 2].find((n) => /^(On|Le)\b.*(wrote|a écrit)\s?:$/.test(lines.slice(Math.max(0, end - n), end).join(' ').trim()));
  return lines.slice(0, end - (size ?? 0)).join('\n').trim() || text;
}

export function emailText({ text, html }) {
  const found = text?.trim() || (html && htmlToText(html).trim());
  if (!found) return '(This email has no text.)';
  const body = withoutQuote(found);
  return body.length > MAX_TEXT ? `${body.slice(0, MAX_TEXT)}\n\n(Shortened)` : body;
}
