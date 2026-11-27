/** The characters Python's `str.split()` treats as whitespace (JS `\s` differs slightly). */
const PYTHON_WHITESPACE =
  // eslint-disable-next-line no-control-regex -- \x1c-\x1f are whitespace for Python's split()
  /[\t\n\v\f\r \x1c-\x1f\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/u;

/**
 * Counts whitespace-separated tokens exactly like Python's `str.split()` in the original
 * prompt test script (LLMs count words unreliably, so we count in code).
 */
export function countWords(text: string): number {
  return text.split(PYTHON_WHITESPACE).filter((token) => token !== '').length;
}
