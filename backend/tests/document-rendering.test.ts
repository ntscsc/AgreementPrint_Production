import fs from 'fs/promises';
import path from 'path';
import JSZip from 'jszip';
import { Browser, Page } from 'playwright-core';
import { launchBrowser, rasterizePdf, protectPdf } from '../renderer/render-docx.cjs';
import { populateDocx } from '../renderer/populate-docx.cjs';
import {
  readClientTemplates,
  resolveClientTemplate,
} from '../src/services/client-template.service';

interface RasterImage {
  src: string;
  width: number;
  height: number;
  decode(): Promise<void>;
}
declare const Image: { new (): RasterImage };
declare const document: {
  createElement(name: 'canvas'): {
    width: number;
    height: number;
    getContext(name: '2d'): {
      drawImage(image: RasterImage, x: number, y: number): void;
      getImageData(
        x: number,
        y: number,
        width: number,
        height: number,
      ): { data: Uint8ClampedArray };
    } | null;
  };
};

describe('Native document preparation', () => {
  let browser: Browser;
  let page: Page;
  beforeAll(async () => {
    browser = await launchBrowser();
    const context = await browser.newContext();
    await context.route('**/*', (route) => route.abort());
    page = await context.newPage();
    await page.setContent('<!doctype html><body></body>');
  });
  afterAll(async () => {
    await browser?.close();
  });
  const template = async () => {
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:rPr><w:rFonts w:ascii="Times New Roman"/><w:b/><w:i/><w:sz w:val="26"/><w:color w:val="FF0000" w:themeColor="accent1"/></w:rPr><w:t>SAMP</w:t></w:r><w:r><w:t>LE</w:t></w:r></w:p></w:body></w:document>',
    );
    zip.file(
      'word/settings.xml',
      '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:compat/></w:settings>',
    );
    return zip;
  };
  it('replaces split runs, escapes input, preserves emphasis and creates real line breaks', async () => {
    const zip = await template();
    const result = await populateDocx(page, await zip.generateAsync({ type: 'nodebuffer' }), [
      {
        field: 'name',
        context: 'SAMPLE',
        sample: 'SAMPLE',
        value: 'A & B <Long>\nSecond line',
        occurrences: 1,
      },
    ]);
    const output = await JSZip.loadAsync(result.docx);
    const xml = await output.file('word/document.xml')!.async('string');
    expect(xml).toContain('A &amp; B &lt;Long&gt;');
    expect(xml).toContain('Second line');
    expect(await output.file('word/settings.xml')!.async('string')).toContain(
      'doNotExpandShiftReturn',
    );
    expect(xml).toContain('<w:br');
    expect(xml).toContain('Times New Roman');
    expect(xml).toContain('w:val="26"');
    expect(xml).toContain('<w:b');
    expect(xml).toContain('<w:i');
    expect(xml).not.toContain('FF0000');
    expect(xml).not.toContain('themeColor');
  });
  it('rejects active embedded content and removes external relationships', async () => {
    const zip = await template();
    zip.file(
      'word/_rels/document.xml.rels',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="https://example.com/private" TargetMode="External" Type="hyperlink"/></Relationships>',
    );
    const result = await populateDocx(page, await zip.generateAsync({ type: 'nodebuffer' }), []);
    const output = await JSZip.loadAsync(result.docx);
    expect(await output.file('word/_rels/document.xml.rels')!.async('string')).not.toContain(
      'https://',
    );
    zip.file('word/vbaProject.bin', 'active');
    await expect(
      populateDocx(page, await zip.generateAsync({ type: 'nodebuffer' }), []),
    ).rejects.toThrow('Active document');
  });
  it('keeps repeated embedded footer fonts visible on every raster page', async () => {
    const pdf = await fs.readFile(path.join(__dirname, 'fixtures/repeated-font.pdf'));
    const pages = await rasterizePdf(pdf);
    expect(pages).toHaveLength(4);
    for (const rendered of pages) {
      const ink = await page.evaluate(async (image) => {
        const img = new Image();
        img.src = image;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(img, 0, 0);
        const data = context.getImageData(80, img.height - 100, 220, 65).data;
        let dark = 0;
        for (let i = 0; i < data.length; i += 4)
          if (data[i] < 128 && data[i + 1] < 128 && data[i + 2] < 128) dark++;
        return dark;
      }, rendered.image);
      expect(ink).toBeGreaterThan(50);
    }
  });
  it('pins the twelve black-text sources and verifies black Word output for the Shop Lease drafts', async () => {
    const templates = await readClientTemplates();
    expect(templates.filter((t) => t.agreementType !== 'SHOP_LEASE')).toHaveLength(12);
    expect(templates.filter((t) => t.agreementType === 'SHOP_LEASE')).toHaveLength(4);
    for (const template of templates) {
      const { bytes } = await resolveClientTemplate(
        template.agreementType,
        template.language,
        template.stampValue,
      );
      // Shop Lease has signature paragraphs and Word's built-in theme styles.
      // Verify the actual final layout without changing the hash-pinned inputs.
      const shopLease = template.agreementType === 'SHOP_LEASE';
      const zip = await JSZip.loadAsync(
        shopLease ? (await populateDocx(page, bytes, [], { finalWordLayout: true })).docx : bytes,
      );
      for (const entry of Object.values(zip.files).filter(
        (entry) => /^word\/.*\.xml$/.test(entry.name) && !entry.name.startsWith('word/theme/'),
      )) {
        const xml = await entry.async('string');
        for (const tag of xml.match(/<w:color\b[^>]*>/g) || []) {
          expect(tag).toContain('w:val="000000"');
          expect(tag).not.toContain('themeColor');
        }
      }
      const xml = await zip.file('word/document.xml')!.async('string');
      expect(xml).not.toContain('lastRenderedPageBreak');
      if (shopLease) {
        expect(xml).toMatch(/<w:pgMar[^>]*w:top="1200"/);
        const text = xml.replace(/<[^>]+>/g, '');
        expect(text).toContain(template.language === 'TAMIL' ? '1-வது பார்ட்டி' : 'FIRST PARTY');
        expect(text).toContain(template.language === 'TAMIL' ? '2-வது பார்ட்டி' : 'SECOND PARTY');
        expect(text).toMatch(/_{20,}/);
        expect(xml).toContain('{{witness1}}');
        expect(xml).toContain('{{witness2}}');
        if (template.language === 'TAMIL') expect(xml).toContain('w:cs="Latha"');
        for (const run of xml.match(/<w:r[ >][\s\S]*?<\/w:r>/g) ?? []) {
          if (run.includes('<w:t')) expect(run).toContain('<w:color w:val="000000"');
        }
      } else {
        const footer = await zip.file('word/footer-corrected.xml')!.async('string');
        expect(footer).toContain(' PAGE ');
        expect(footer).toMatch(/<(?:[a-zA-Z0-9]+:)?tbl[ >]/);
        expect(xml).toContain('2.');
      }
    }
  });
  it('composes only the 200 customer preview and retains an entirely white third page', async () => {
    await page.setContent(
      '<!doctype html><body style="margin:0"><p style="padding-top:400px">Synthetic agreement beginning</p><p style="break-before:page">Synthetic agreement ending</p></body>',
    );
    const pdf = await page.pdf({ format: 'A4', printBackground: true });
    const clean = await rasterizePdf(pdf);
    const protectedLegal = await protectPdf(pdf, { stampValue: null });
    const original = await protectPdf(pdf, { stampValue: 100 });
    const paired = await protectPdf(pdf, { stampValue: 200 });
    expect(original).toHaveLength(clean.length);
    expect(original.slice(1)).toEqual(protectedLegal.slice(1));
    expect(paired).toHaveLength(clean.length + 3);
    expect(paired[0]).toEqual(paired[1]);
    expect(paired[0].image).not.toBe(paired[2].image);
    expect(paired.slice(3)).toEqual(protectedLegal);
    expect(paired.every((p) => p.width === clean[0].width && p.height === clean[0].height)).toBe(
      true,
    );
    const blank = await page.evaluate(async (image) => {
      const img = new Image();
      img.src = image;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(img, 0, 0);
      return context.getImageData(0, 0, img.width, img.height).data.every((v) => v === 255);
    }, paired[2].image);
    expect(blank).toBe(true);
    const restored = await protectPdf(pdf, { stampValue: 100 });
    expect(restored).toHaveLength(original.length);
    expect(restored.slice(1)).toEqual(original.slice(1));
    const repeated = await protectPdf(pdf, { stampValue: 200 });
    expect(repeated).toHaveLength(paired.length);
    expect(repeated[0]).toEqual(repeated[1]);
    expect(repeated.slice(3)).toEqual(protectedLegal);
  }, 180000);
});
