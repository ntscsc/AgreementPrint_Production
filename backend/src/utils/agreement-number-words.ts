import { createRequire } from 'module';

// Typed CommonJS boundary for the package's conditional exports, also usable by ts-node.
const { ToWords } = createRequire(__filename)('to-words') as {
  ToWords: new (options: { localeCode: string }) => { convert: (value: number) => string };
};

// Spell variable numeric particulars only. Legal prose always comes from the source.
const english = new ToWords({ localeCode: 'en-IN' });
const tamil = new ToWords({ localeCode: 'ta-IN' });
export function integerWords(value: number, useTamil = false): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid integer');
  return (useTamil ? tamil : english).convert(value);
}
export function amountWords(value: string, useTamil: boolean): string {
  const [whole, decimals = ''] = value.split('.');
  const fraction = Number(decimals.padEnd(2, '0'));
  return (
    integerWords(Number(whole), useTamil) +
    (fraction
      ? ` ${useTamil ? 'மற்றும்' : 'and'} ${integerWords(fraction, useTamil)} ${useTamil ? 'பைசா' : 'Paise'}`
      : '')
  );
}
