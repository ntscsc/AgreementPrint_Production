/* Populate the retained OOXML; no HTML layout or customer-only document rewrite. */
async function populateDocx(page, bytes, replacements) {
  await page.addScriptTag({ path: require.resolve('jszip/dist/jszip.min.js') });
  const result = await page.evaluate(
    async ({ base64, replacements }) => {
      const zip = await window.JSZip.loadAsync(
        Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      );
      const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
      const parse = (text) => {
        const xml = new DOMParser().parseFromString(text, 'application/xml');
        if (xml.querySelector('parsererror')) throw new Error('Invalid template XML');
        return xml;
      };
      const xml = parse(await zip.file('word/document.xml').async('string'));
      const paragraphs = [...xml.getElementsByTagNameNS(ns, 'p')];
      const textOf = (p) =>
        [...p.getElementsByTagNameNS(ns, 't')].map((n) => n.textContent).join('');
      const make = (name, attributes = {}) => {
        const node = xml.createElementNS(ns, 'w:' + name);
        for (const [key, value] of Object.entries(attributes))
          node.setAttributeNS(ns, 'w:' + key, value);
        return node;
      };
      const counts = new Map();
      for (const p of paragraphs) {
        const text = textOf(p);
        if (!/^[\s12.]+$/.test(text)) continue;
        const rules = replacements.filter(
          (r) => /^witness[12]$/.test(r.field) && text.includes(r.context)
        );
        if (!rules.length) continue;
        for (const rule of rules.sort((a, b) => a.field.localeCompare(b.field))) {
          counts.set(rule.field, (counts.get(rule.field) || 0) + 1);
          const block = make('p');
          const props = p.getElementsByTagNameNS(ns, 'pPr')[0]?.cloneNode(true) || make('pPr');
          for (const tag of ['numPr', 'ind', 'spacing', 'keepLines', 'keepNext', 'jc'])
            for (const n of [...props.getElementsByTagNameNS(ns, tag)]) n.remove();
          props.append(make('jc', { val: 'left' }));
          props.append(
            make('ind', { left: '360', hanging: '360' }),
            make('spacing', { before: '100', after: '160' }),
            make('keepLines')
          );
          if (rule.field === 'witness1') props.append(make('keepNext'));
          block.append(props);
          const originalProps = p.getElementsByTagNameNS(ns, 'rPr')[0];
          const value = rule.value.trim() || rule.field.slice(-1) + '.';
          value.split(/\r?\n/).forEach((line, index) => {
            const run = make('r');
            const rp = originalProps?.cloneNode(true) || make('rPr');
            for (const bold of [
              ...rp.getElementsByTagNameNS(ns, 'b'),
              ...rp.getElementsByTagNameNS(ns, 'bCs'),
            ])
              bold.remove();
            rp.append(
              make('b', { val: index ? '0' : '1' }),
              make('bCs', { val: index ? '0' : '1' })
            );
            run.append(rp);
            if (index) run.append(make('br'));
            const t = make('t');
            t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
            t.textContent = line;
            run.append(t);
            block.append(run);
          });
          p.parentNode.insertBefore(block, p);
        }
        p.remove();
      }
      for (const rule of replacements.filter((r) => /^witness[12]$/.test(r.field)))
        if (counts.get(rule.field) !== rule.occurrences)
          throw new Error('Template location mismatch: ' + rule.field);
      const plans = paragraphs
        .filter((p) => p.parentNode)
        .map((p) => ({
          nodes: [...p.getElementsByTagNameNS(ns, 't')],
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
      // Newlines in user input are real Word line breaks, not literal XML whitespace.
      for (const t of [...xml.getElementsByTagNameNS(ns, 't')])
        if (/\r?\n/.test(t.textContent)) {
          const lines = t.textContent.split(/\r?\n/);
          t.textContent = lines.shift();
          let previous = t;
          for (const line of lines) {
            const br = make('br'),
              next = t.cloneNode(false);
            next.textContent = line;
            previous.after(br, next);
            previous = next;
          }
        }
      const text = [...xml.getElementsByTagNameNS(ns, 't')].map((n) => n.textContent).join('\n');
      zip.file('word/document.xml', new XMLSerializer().serializeToString(xml));
      for (const entry of Object.values(zip.files)) {
        if (/vbaProject|activeX|embeddings\//i.test(entry.name))
          throw new Error('Active document content is not supported');
        if (entry.name.endsWith('.rels')) {
          const rels = parse(await entry.async('string'));
          for (const rel of [...rels.documentElement.children])
            if (rel.getAttribute('TargetMode') === 'External') rel.remove();
          zip.file(entry.name, new XMLSerializer().serializeToString(rels));
        }
        if (!/^word\/.*\.xml$/.test(entry.name) || entry.name.startsWith('word/theme/')) continue;
        const part = parse(await zip.file(entry.name).async('string'));
        for (const marker of [...part.getElementsByTagNameNS(ns, 'lastRenderedPageBreak')])
          marker.remove();
        for (const color of [...part.getElementsByTagNameNS(ns, 'color')]) {
          for (const a of [...color.attributes]) color.removeAttributeNode(a);
          color.setAttributeNS(ns, 'w:val', '000000');
        }
        for (const run of [...part.getElementsByTagNameNS(ns, 'r')]) {
          let props = [...run.children].find((n) => n.localName === 'rPr' && n.namespaceURI === ns);
          if (!props) {
            props = part.createElementNS(ns, 'w:rPr');
            run.prepend(props);
          }
          if (!props.getElementsByTagNameNS(ns, 'color').length) {
            const c = part.createElementNS(ns, 'w:color');
            c.setAttributeNS(ns, 'w:val', '000000');
            props.append(c);
          }
        }
        for (const run of [...part.getElementsByTagNameNS(ns, 'r')]) {
          if (!/[\u0B80-\u0BFF]/.test(run.textContent)) continue;
          const rp = run.getElementsByTagNameNS(ns, 'rPr')[0];
          let fonts = rp.getElementsByTagNameNS(ns, 'rFonts')[0];
          if (!fonts) {
            fonts = part.createElementNS(ns, 'w:rFonts');
            rp.prepend(fonts);
          }
          fonts.removeAttributeNS(ns, 'cstheme');
          fonts.removeAttributeNS(ns, 'csTheme');
          fonts.setAttributeNS(ns, 'w:cs', 'Latha');
        }
        if (entry.name === 'word/settings.xml') {
          let compatibility = part.getElementsByTagNameNS(ns, 'compat')[0];
          if (!compatibility) {
            compatibility = part.createElementNS(ns, 'w:compat');
            part.documentElement.append(compatibility);
          }
          if (!compatibility.getElementsByTagNameNS(ns, 'doNotExpandShiftReturn').length)
            compatibility.append(part.createElementNS(ns, 'w:doNotExpandShiftReturn'));
        }
        zip.file(entry.name, new XMLSerializer().serializeToString(part));
      }
      return {
        text,
        docxBase64: await zip.generateAsync({ type: 'base64', compression: 'DEFLATE' }),
      };
    },
    { base64: bytes.toString('base64'), replacements }
  );
  return { text: result.text, docx: Buffer.from(result.docxBase64, 'base64') };
}
module.exports = { populateDocx };
