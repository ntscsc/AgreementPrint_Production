export interface PreviewPage {
  image: string;
  width: number;
  height: number;
}
export function render(
  source: string,
  replacements: {
    context: string;
    sample: string;
    value: string;
    occurrences: number;
  }[],
  customerPreview?: { stampValue: number | null },
  options?: { customRules?: string[]; splitClauseAfter?: string; finalWordLayout?: boolean }
): Promise<{ pages: PreviewPage[]; pdf: Buffer; text: string; docx: Buffer }>;
export function rasterizePdf(
  pdf: Buffer,
  customerPreview?: { stampValue: number | null }
): Promise<PreviewPage[]>;
export function previewDocx(docx: Buffer): Promise<PreviewPage[]>;

export function launchBrowser(): Promise<import('playwright-core').Browser>;

export function protectPdf(
  pdf: Buffer,
  customerPreview: { stampValue: number | null }
): Promise<PreviewPage[]>;
export function rendererFingerprint(): Promise<string>;
export function converterBinary(): Promise<string>;
export function tamilFontPolicy(): Promise<{ family: string; revision: string }>;
