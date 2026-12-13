export function populateDocx(
  page: import('playwright-core').Page,
  bytes: Buffer,
  replacements: {
    field: string;
    context: string;
    sample: string;
    value: string;
    occurrences: number;
  }[]
): Promise<{ text: string; docx: Buffer }>;
