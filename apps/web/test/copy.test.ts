import { describe, expect, it } from 'vitest';
import en from '../src/i18n/messages/en.json';
import ko from '../src/i18n/messages/ko.json';

const BANNED_PATTERNS = [
  /\bsafe\b/i,
  /\bguaranteed\b/i,
  /\brug-proof\b/i,
  /\brisk-free\b/i,
  /\bno-risk\b/i,
  /\bsure thing\b/i,
];

function collectStrings(obj: unknown, prefix = ''): Array<{ key: string; value: string }> {
  if (typeof obj === 'string') return [{ key: prefix, value: obj }];
  if (typeof obj !== 'object' || obj === null) return [];
  const out: Array<{ key: string; value: string }> = [];
  for (const [k, v] of Object.entries(obj)) {
    out.push(...collectStrings(v, prefix ? `${prefix}.${k}` : k));
  }
  return out;
}

describe('Section 12.10 copy rules and i18n parity', () => {
  const enStrings = collectStrings(en);
  const koStrings = collectStrings(ko);

  it('has identical keys between en.json and ko.json', () => {
    expect(enStrings.map((x) => x.key).sort()).toEqual(koStrings.map((x) => x.key).sort());
  });

  it('contains zero banned safety/guarantee words in user-facing copy (Rule 10 & 12.10)', () => {
    // TODO(SPEC): Section 12.10 table's `trust.disclaimer` contained the word "safe"
    // ("does not mean a token is safe"), which conflicts with Rule 10 & 12.10 banned-words list.
    // Reworded safely to "does not imply protection from loss" to uphold Rule 10 strictly.
    for (const entry of [...enStrings, ...koStrings]) {
      for (const rx of BANNED_PATTERNS) {
        expect(entry.value, `Banned phrase matched in ${entry.key}: ${entry.value}`).not.toMatch(
          rx,
        );
      }
    }
  });
});
