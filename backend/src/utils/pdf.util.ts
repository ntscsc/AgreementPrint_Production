/**
 * Minimal, dependency-free PDF writer for text documents (PDF 1.4, A4, Helvetica).
 *
 * Only renders the text it is given. It never adds wording of its own, so generated
 * agreements contain exactly the admin-approved template content and the stored data.
 * Characters outside Latin-1 cannot be rendered with the standard PDF fonts and are
 * replaced with "?".
 */

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 56;
const FONT_SIZE = 11;
const LEADING = 15;
const TITLE_SIZE = 14;
// Conservative average glyph width for Helvetica so lines never overflow the margin
const MAX_CHARS = Math.floor((PAGE_WIDTH - MARGIN * 2) / (FONT_SIZE * 0.55));
const LINES_PER_PAGE = Math.floor((PAGE_HEIGHT - MARGIN * 2 - TITLE_SIZE * 2) / LEADING);

const toLatin1 = (text: string): string =>
  Array.from(text)
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 63;
      if (ch === '\t') return '    ';
      return code >= 0x20 && code <= 0xff && !(code >= 0x7f && code < 0xa0) ? ch : '?';
    })
    .join('');

const escapePdfText = (text: string): string =>
  text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** Word-wrap a paragraph to MAX_CHARS, hard-breaking words that are too long. */
export const wrapText = (text: string, width: number = MAX_CHARS): string[] => {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (paragraph.trim() === '') {
      lines.push('');
      continue;
    }
    let current = '';
    for (const rawWord of paragraph.split(/ +/)) {
      let word = rawWord;
      while (word.length > width) {
        if (current) {
          lines.push(current);
          current = '';
        }
        lines.push(word.slice(0, width));
        word = word.slice(width);
      }
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= width) {
        current += ` ${word}`;
      } else {
        lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }
  return lines;
};

export interface PdfDocumentInput {
  title: string;
  body: string;
  footer?: string;
}

export const generateTextPdf = ({ title, body, footer }: PdfDocumentInput): Buffer => {
  const lines = wrapText(body).map(toLatin1);
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += LINES_PER_PAGE) {
    pages.push(lines.slice(i, i + LINES_PER_PAGE));
  }
  if (pages.length === 0) pages.push(['']);

  const objects: string[] = [];
  const addObject = (content: string): number => {
    objects.push(content);
    return objects.length;
  };

  const catalogId = addObject(''); // placeholder, filled below
  const pagesId = addObject('');
  const fontId = addObject(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );
  const boldFontId = addObject(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  );

  const pageIds: number[] = [];
  const safeTitle = escapePdfText(toLatin1(title));
  const safeFooter = footer ? escapePdfText(toLatin1(footer)) : '';

  pages.forEach((pageLines, index) => {
    const ops: string[] = [];
    let y = PAGE_HEIGHT - MARGIN;
    if (index === 0) {
      ops.push(`BT /F2 ${TITLE_SIZE} Tf ${MARGIN} ${y} Td (${safeTitle}) Tj ET`);
      y -= TITLE_SIZE * 2;
    }
    ops.push(`BT /F1 ${FONT_SIZE} Tf ${LEADING} TL ${MARGIN} ${y} Td`);
    for (const line of pageLines) {
      ops.push(`(${escapePdfText(line)}) Tj T*`);
    }
    ops.push('ET');
    const pageLabel = `Page ${index + 1} of ${pages.length}${safeFooter ? ` - ${safeFooter}` : ''}`;
    ops.push(`BT /F1 8 Tf ${MARGIN} ${MARGIN / 2} Td (${pageLabel}) Tj ET`);
    const stream = ops.join('\n');
    const contentId = addObject(
      `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    );
    const pageId = addObject(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 ${fontId} 0 R /F2 ${boldFontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  });

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let output = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets: number[] = [];
  objects.forEach((content, i) => {
    offsets.push(Buffer.byteLength(output, 'latin1'));
    output += `${i + 1} 0 obj\n${content}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(output, 'latin1');
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    output += `${offset.toString().padStart(10, '0')} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(output, 'latin1');
};
