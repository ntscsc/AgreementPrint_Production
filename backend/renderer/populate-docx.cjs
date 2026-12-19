/* One OOXML population path for the customer reading view and clean documents. */
const JSZip = require('jszip');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');

async function populateAgreement(bytes, replacements, { customRules = [], splitClauseAfter, textOnly = false, finalWordLayout = false } = {}) {
  for (const value of [...replacements.map((rule) => rule.value), ...customRules]) {
    if (/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(value))
      throw new Error('Invalid characters in agreement text');
  }
  const zip = await JSZip.loadAsync(bytes);
  const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const parse = (text) => {
    if (/<!DOCTYPE/i.test(text)) throw new Error('Document type declarations are not supported');
    const xml = new DOMParser({ onError: (_level, message) => { throw new Error(message); } }).parseFromString(text, 'application/xml');
    return xml;
  };
  const xml = parse(await zip.file('word/document.xml').async('string'));
  const paragraphs = Array.from(xml.getElementsByTagNameNS(ns, 'p'));
  const textOf = (p) =>
    Array.from(p.getElementsByTagNameNS(ns, 't')).map((n) => n.textContent).join('');
  const make = (name, attributes = {}) => {
    const node = xml.createElementNS(ns, 'w:' + name);
    for (const [key, value] of Object.entries(attributes))
      node.setAttributeNS(ns, 'w:' + key, value);
    return node;
  };
  const append = (parent, ...children) => children.forEach((child) => parent.appendChild(child));
  const remove = (node) => node.parentNode?.removeChild(node);
  const counts = new Map();
  for (const p of paragraphs) {
    const text = textOf(p);
    if (!/^(?:[\s12.]+|\{\{witness[12]\}\})$/.test(text)) continue;
    const rules = replacements.filter(
      (r) => /^witness[12]$/.test(r.field) && text.includes(r.context)
    );
    if (!rules.length) continue;
    for (const rule of rules.sort((a, b) => a.field.localeCompare(b.field))) {
      counts.set(rule.field, (counts.get(rule.field) || 0) + 1);
      const block = make('p');
      const props = p.getElementsByTagNameNS(ns, 'pPr')[0]?.cloneNode(true) || make('pPr');
      for (const tag of ['numPr', 'ind', 'spacing', 'keepLines', 'keepNext', 'jc'])
        for (const n of Array.from(props.getElementsByTagNameNS(ns, tag))) remove(n);
      if (text.startsWith('{{')) {
        append(props, make('keepNext'), make('keepLines'),
          make('spacing', { before: '100', after: '160' }),
          make('ind', { left: '360', hanging: '360' }), make('jc', { val: 'left' }));
      } else {
        append(props, make('jc', { val: 'left' }), make('ind', { left: '360', hanging: '360' }),
          make('spacing', { before: '100', after: '160' }), make('keepLines'));
        if (rule.field === 'witness1') append(props, make('keepNext'));
      }
      append(block, props);
      const originalProps = p.getElementsByTagNameNS(ns, 'rPr')[0];
      const value = rule.value.trim() || rule.field.slice(-1) + '.';
      value.split(/\r\n|\n|\r/).forEach((line, index) => {
        const run = make('r');
        const rp = originalProps?.cloneNode(true) || make('rPr');
        for (const bold of [
          ...rp.getElementsByTagNameNS(ns, 'b'),
          ...rp.getElementsByTagNameNS(ns, 'bCs'),
        ])
          remove(bold);
        append(rp,
          make('b', { val: index ? '0' : '1' }),
          make('bCs', { val: index ? '0' : '1' })
        );
        append(run, rp);
        if (index) append(run, make('br'));
        const t = make('t');
        t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
        t.textContent = line;
        append(run, t);
        append(block, run);
      });
      p.parentNode.insertBefore(block, p);
    }
    remove(p);
  }
  for (const rule of replacements.filter((r) => /^witness[12]$/.test(r.field)))
    if (counts.get(rule.field) !== rule.occurrences)
      throw new Error('Template location mismatch: ' + rule.field);
  const plans = paragraphs
    .filter((p) => p.parentNode)
    .map((p) => ({
      nodes: Array.from(p.getElementsByTagNameNS(ns, 't')),
      text: textOf(p),
      edits: [],
    }));
  for (const rule of replacements.filter((r) => !/^witness[12]$/.test(r.field))) {
    let count = 0;
    for (const plan of plans) {
      if (!plan.text.includes(rule.context)) continue;
      let from = 0,
        index;
      while ((index = plan.text.indexOf(rule.sample, from)) !== -1) {
        plan.edits.push({ start: index, end: index + rule.sample.length, value: rule.value });
        count++;
        from = index + rule.sample.length;
      }
    }
    if (count !== rule.occurrences)
      throw new Error('Template location mismatch: ' + rule.field);
  }
  for (const { nodes, edits } of plans) {
    edits.sort((a, b) => b.start - a.start);
    for (let i = 1; i < edits.length; i++)
      if (edits[i].end > edits[i - 1].start) throw new Error('Overlapping template locations');
    for (const edit of edits) {
      let offset = 0,
        first = true;
      for (const node of nodes) {
        const text = node.textContent,
          start = offset,
          end = start + text.length;
        offset = end;
        if (end <= edit.start || start >= edit.end) continue;
        const left = Math.max(0, edit.start - start),
          right = Math.min(text.length, edit.end - start);
        node.textContent = text.slice(0, left) + (first ? edit.value : '') + text.slice(right);
        node.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
        first = false;
      }
    }
  }
  if (splitClauseAfter) {
    const matches = paragraphs.filter((p) => p.parentNode && textOf(p).startsWith(splitClauseAfter + ' '));
    if (matches.length !== 1) throw new Error('Template clause split location mismatch');
    const original = matches[0];
    const latter = original.cloneNode(true);
    const firstRuns = Array.from(original.getElementsByTagNameNS(ns, 't'));
    const latterRuns = Array.from(latter.getElementsByTagNameNS(ns, 't'));
    const boundary = splitClauseAfter.length;
    let remaining = boundary;
    let leadingSpace = true;
    for (const [index, run] of firstRuns.entries()) {
      const content = run.textContent;
      const firstLength = Math.min(Math.max(0, remaining), content.length);
      run.textContent = content.slice(0, firstLength);
      const rest = content.slice(firstLength);
      latterRuns[index].textContent = leadingSpace ? rest.trimStart() : rest;
      if (latterRuns[index].textContent) leadingSpace = false;
      remaining -= content.length;
    }
    original.parentNode.insertBefore(latter, original.nextSibling);
  }
  if (customRules.length) {
    const numbered = Array.from(xml.getElementsByTagNameNS(ns, 'p')).filter((p) => p.getElementsByTagNameNS(ns, 'numPr').length);
    const anchor = numbered.at(-1);
    if (!anchor) throw new Error('Custom rule location is unavailable');
    const next = anchor.nextSibling;
    for (const value of customRules) {
      const paragraph = make('p');
      const props = anchor.getElementsByTagNameNS(ns, 'pPr')[0].cloneNode(true);
      for (const tag of ['keepNext', 'keepLines', 'pageBreakBefore', 'sectPr'])
        for (const element of Array.from(props.getElementsByTagNameNS(ns, tag))) remove(element);
      append(paragraph, props);
      const run = make('r');
      const style = anchor.getElementsByTagNameNS(ns, 'rPr')[0];
      if (style) append(run, style.cloneNode(true));
      const t = make('t');
      t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
      t.textContent = value;
      append(run, t);
      append(paragraph, run);
      anchor.parentNode.insertBefore(paragraph, next);
    }
  }

  const preview = [];
  let clause = 0;
  const paragraphText = (paragraph) =>
    Array.from(paragraph.getElementsByTagNameNS(ns, 'r'))
      .filter((run) => !run.getElementsByTagNameNS(ns, 'fldChar').length)
      .map((run) => Array.from(run.childNodes).map((node) => {
        if (node.namespaceURI !== ns) return '';
        if (node.localName === 't') return node.textContent;
        if (node.localName === 'tab' || node.localName === 'br') return '\n';
        return '';
      }).join('')).join('').trim();
  for (const p of Array.from(xml.getElementsByTagNameNS(ns, 'p'))) {
    const value = paragraphText(p);
    const numbered = p.getElementsByTagNameNS(ns, 'numPr').length > 0;
    if (!value || (!numbered && /^[12]\.$/.test(value))) continue;
    const number = numbered ? ++clause : null;
    const heading = !preview.length || /^(?:WITNESSES[.:]?|சாட்சிகள்[.:]?|குத்தகை விவரம்[.:]?|PROPERTY SCHEDULE[.:]?|நிபந்தனைகள்[.:]?|CONDITIONS[.:]?)$/iu.test(value);
    preview.push({ text: value, number, heading });
  }
  // The retained footer carries signature labels and automatic page fields.
  const footerLabels = new Set();
  for (const entry of Object.values(zip.files).filter((item) => /^word\/footer\d+\.xml$/.test(item.name))) {
    for (const p of Array.from(parse(await entry.async('string')).getElementsByTagNameNS(ns, 'p'))) {
      if (p.getElementsByTagNameNS(ns, 'instrText').length || p.getElementsByTagNameNS(ns, 'fldSimple').length) continue;
      const value = paragraphText(p);
      if (value) footerLabels.add(value);
    }
  }
  for (const text of footerLabels) preview.push({ text, number: null, heading: false });
  if (textOnly) return { paragraphs: preview };
  if (finalWordLayout) {
    const body = xml.getElementsByTagNameNS(ns, 'body')[0];
    const bodyParagraphs = Array.from(body.childNodes).filter((node) => node.namespaceURI === ns && node.localName === 'p');
    const isBlank = (p) => !textOf(p).trim() &&
      !['drawing', 'pict', 'object', 'fldSimple', 'instrText'].some((tag) => p.getElementsByTagNameNS(ns, tag).length);
    // The source templates use leading blank lines and fixed section breaks for the stamp layout.
    // Use one A4 section with the existing continuation-page footer and side/bottom margins.
    for (const p of bodyParagraphs) {
      const section = p.getElementsByTagNameNS(ns, 'sectPr')[0];
      if (section) {
        remove(section);
        if (isBlank(p)) remove(p);
      }
    }
    const content = bodyParagraphs.filter((p) => p.parentNode);
    while (content.length && isBlank(content[0])) remove(content.shift());
    while (content.length && isBlank(content.at(-1))) remove(content.pop());
    const titleSpacing = content[0]?.getElementsByTagNameNS(ns, 'spacing')[0];
    titleSpacing?.setAttributeNS(ns, 'w:before', '0');
    const margin = body.getElementsByTagNameNS(ns, 'pgMar')[0];
    if (!margin) throw new Error('Agreement page margins are unavailable');
    margin.setAttributeNS(ns, 'w:top', '1200'); // 60 pt, equivalent to 80 CSS px
  }
  // Newlines in user input are real Word line breaks, not literal XML whitespace.
  for (const t of Array.from(xml.getElementsByTagNameNS(ns, 't')))
    if (/\r\n|\n|\r/.test(t.textContent)) {
      const lines = t.textContent.split(/\r\n|\n|\r/);
      t.textContent = lines.shift();
      let previous = t;
      for (const line of lines) {
        const br = make('br'),
          next = t.cloneNode(false);
        next.textContent = line;
        previous.parentNode.insertBefore(br, previous.nextSibling);
        br.parentNode.insertBefore(next, br.nextSibling);
        previous = next;
      }
    }
  const text = Array.from(xml.getElementsByTagNameNS(ns, 't')).map((n) => n.textContent).join('\n');
  zip.file('word/document.xml', new XMLSerializer().serializeToString(xml));
  for (const entry of Object.values(zip.files)) {
    if (/vbaProject|activeX|embeddings\//i.test(entry.name))
      throw new Error('Active document content is not supported');
    if (entry.name.endsWith('.rels')) {
      const rels = parse(await entry.async('string'));
      for (const rel of Array.from(rels.documentElement.childNodes))
        if (rel.nodeType === 1 && rel.getAttribute('TargetMode') === 'External') remove(rel);
      zip.file(entry.name, new XMLSerializer().serializeToString(rels));
    }
    if (!/^word\/.*\.xml$/.test(entry.name) || entry.name.startsWith('word/theme/')) continue;
    const part = parse(await zip.file(entry.name).async('string'));
    for (const marker of Array.from(part.getElementsByTagNameNS(ns, 'lastRenderedPageBreak')))
      remove(marker);
    for (const color of Array.from(part.getElementsByTagNameNS(ns, 'color'))) {
      for (const a of Array.from(color.attributes)) color.removeAttributeNode(a);
      color.setAttributeNS(ns, 'w:val', '000000');
    }
    for (const run of Array.from(part.getElementsByTagNameNS(ns, 'r'))) {
      let props = Array.from(run.childNodes).find((n) => n.localName === 'rPr' && n.namespaceURI === ns);
      if (!props) {
        props = part.createElementNS(ns, 'w:rPr');
        run.insertBefore(props, run.firstChild);
      }
      if (!props.getElementsByTagNameNS(ns, 'color').length) {
        const c = part.createElementNS(ns, 'w:color');
        c.setAttributeNS(ns, 'w:val', '000000');
        append(props, c);
      }
    }
    for (const run of Array.from(part.getElementsByTagNameNS(ns, 'r'))) {
      if (!/[\u0B80-\u0BFF]/.test(run.textContent)) continue;
      const rp = run.getElementsByTagNameNS(ns, 'rPr')[0];
      let fonts = rp.getElementsByTagNameNS(ns, 'rFonts')[0];
      if (!fonts) {
        fonts = part.createElementNS(ns, 'w:rFonts');
        rp.insertBefore(fonts, rp.firstChild);
      }
      fonts.removeAttributeNS(ns, 'cstheme');
      fonts.removeAttributeNS(ns, 'csTheme');
      fonts.setAttributeNS(ns, 'w:cs', 'Latha');
    }
    if (entry.name === 'word/settings.xml') {
      let compatibility = part.getElementsByTagNameNS(ns, 'compat')[0];
      if (!compatibility) {
        compatibility = part.createElementNS(ns, 'w:compat');
        append(part.documentElement, compatibility);
      }
      if (!compatibility.getElementsByTagNameNS(ns, 'doNotExpandShiftReturn').length)
        append(compatibility, part.createElementNS(ns, 'w:doNotExpandShiftReturn'));
    }
    zip.file(entry.name, new XMLSerializer().serializeToString(part));
  }
  return { text, paragraphs: preview, docx: await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }) };
}

// Keep the existing native renderer entry point and its callers compatible.
async function populateDocx(_page, bytes, replacements, options) {
  return populateAgreement(bytes, replacements, options);
}
module.exports = { populateDocx, populateAgreement };
