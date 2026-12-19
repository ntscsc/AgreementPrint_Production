type Replacement = {
  field: string;
  context: string;
  sample: string;
  value: string;
  occurrences: number;
};
type Paragraph = { text: string; number: number | null; heading: boolean };
type Options = { customRules?: string[]; splitClauseAfter?: string; finalWordLayout?: boolean };
export function populateAgreement(
  bytes: Buffer, replacements: Replacement[], options: Options & { textOnly: true },
): Promise<{ paragraphs: Paragraph[] }>;
export function populateAgreement(
  bytes: Buffer, replacements: Replacement[], options?: Options,
): Promise<{ text: string; docx: Buffer; paragraphs: Paragraph[] }>;
export function populateDocx(
  page: import('playwright-core').Page, bytes: Buffer, replacements: Replacement[], options?: Options,
): Promise<{ text: string; docx: Buffer }>;
