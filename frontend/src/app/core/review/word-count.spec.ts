import { countWords } from './word-count';

describe('countWords', () => {
  it.each([
    ['', 0],
    ['   \n\t ', 0],
    ['one', 1],
    ['two words', 2],
    ['  leading and trailing  ', 3],
    ['multiple   spaces\n\nand\tnewlines', 4],
    ['Zürich, 412 residents — results.', 5],
    ['non breaking space', 3],
    ['state-of-the-art VR', 2],
    ['zero﻿width bom', 2], // Python does not split on U+FEFF
    ['unit\x1fseparator', 2], // ...but does split on \x1f
    ['ideographic　space', 2],
  ])('counts %j as %i words', (text, expected) => {
    expect(countWords(text)).toBe(expected);
  });
});
