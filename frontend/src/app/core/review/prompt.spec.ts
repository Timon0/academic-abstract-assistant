import { buildPrompt, PROMPT_TEMPLATE, WORD_LIMIT, WORD_LIMIT_HARD } from './prompt';

describe('buildPrompt', () => {
  it('contains both placeholders exactly once in the template', () => {
    expect(PROMPT_TEMPLATE.match(/\{word_count\}/g)).toHaveLength(1);
    expect(PROMPT_TEMPLATE.match(/\{abstract\}/g)).toHaveLength(1);
  });

  it('fills in the word count and the trimmed abstract', () => {
    const prompt = buildPrompt('  We surveyed 412 residents.  ');

    expect(prompt).toContain('the abstract has 4 words (counted automatically');
    expect(prompt.endsWith('Abstract:\nWe surveyed 412 residents.')).toBe(true);
    expect(prompt).not.toContain('{word_count}');
    expect(prompt).not.toContain('{abstract}');
  });

  it('does not substitute placeholder-like text inside the abstract', () => {
    const prompt = buildPrompt('Text with {word_count} and {abstract} inside.');

    expect(prompt.endsWith('Abstract:\nText with {word_count} and {abstract} inside.')).toBe(true);
    expect(prompt).toContain('the abstract has 6 words');
  });

  it('keeps dollar sequences literal', () => {
    const prompt = buildPrompt("Costs $& and $' and $1 dollars.");
    expect(prompt.endsWith("Costs $& and $' and $1 dollars.")).toBe(true);
  });

  it('keeps the prompt otherwise unchanged', () => {
    const prompt = buildPrompt('x');
    const expected = PROMPT_TEMPLATE.replace('{word_count}', '1').replace('{abstract}', 'x');
    expect(prompt).toBe(expected);
  });
});

describe('word limits', () => {
  it('match the thresholds written in the prompt', () => {
    expect(PROMPT_TEMPLATE).toContain(`${WORD_LIMIT} words or fewer: Met`);
    expect(PROMPT_TEMPLATE).toContain(`More than ${WORD_LIMIT_HARD} words: Not met`);
  });
});
