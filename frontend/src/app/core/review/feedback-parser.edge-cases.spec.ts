import { parseFeedback } from './feedback-parser';
import { CriterionFeedback, ParsedFeedback } from './review.models';
import { SAMPLE_FEEDBACK } from './testing/sample-feedback';

function criteriaOf(result: ParsedFeedback): readonly CriterionFeedback[] {
  if (result.kind !== 'review') throw new Error(`expected review, got ${result.kind}`);
  return result.criteria;
}
const get = (text: string, id: string) => criteriaOf(parseFeedback(text)).find((c) => c.id === id)!;

const PRECISION_NEXT =
  'Describe the finding as an association, then frame implications cautiously.';
const LENGTH_BLOCK = 'Length: Met\nAt 44 words, the abstract is well within the limit.';
const PROBLEM_BLOCK = [
  'Problem and goal: Almost met',
  'Expected: A strong abstract names the gap the study addresses.',
  'Current: The opening sentence states a common belief but not what is unknown.',
  'Next step: What exactly does prior work leave open about green spaces and wellbeing?',
].join('\n');

describe('parseFeedback edge cases', () => {
  it('keeps header-line text and the comment after a blank line', () => {
    const text = SAMPLE_FEEDBACK.replace(
      LENGTH_BLOCK,
      'Length: Met (44 words)\n\nAt 44 words, the abstract is well within the limit.',
    );
    expect(get(text, 'length').comment).toBe(
      '(44 words) At 44 words, the abstract is well within the limit.',
    );
  });

  it('strips a comma after the rating', () => {
    const text = SAMPLE_FEEDBACK.replace(LENGTH_BLOCK, 'Length: Met, 44 words is fine.');
    expect(get(text, 'length').comment).toBe('44 words is fine.');
  });

  it('keeps a "### Length: Met" heading followed by a blank line and comment', () => {
    const text = SAMPLE_FEEDBACK.replace(
      LENGTH_BLOCK,
      '### Length: Met\n\nAt 44 words, the abstract is well within the limit.',
    );
    expect(get(text, 'length').comment).toBe('At 44 words, the abstract is well within the limit.');
  });

  it('treats sub-bullets named after criteria as content, not headers', () => {
    const text = SAMPLE_FEEDBACK.replace(
      PROBLEM_BLOCK,
      [
        'Problem and goal: Almost met',
        '- Problem: stated in sentence one.',
        '- Goal: missing.',
        'Expected: A strong abstract names the gap.',
        'Current: Results: not part of this sentence.',
        'Next step: Name the gap.',
      ].join('\n'),
    );
    const problem = get(text, 'problem');
    expect(problem.comment).toBe('Problem: stated in sentence one. Goal: missing.');
    expect(problem.expected).toBe('A strong abstract names the gap.');
    expect(problem.nextStep).toBe('Name the gap.');
    expect(get(text, 'results').rating).toBe('almost');
  });

  it('lets a real header replace a section opened by a short content line', () => {
    const text = SAMPLE_FEEDBACK.replace(
      '"We surveyed 412 residents of Zürich" names the method and sample.',
      '"We surveyed 412 residents of Zürich" names the method and sample.\nResults: 412',
    );
    const results = get(text, 'results');
    expect(results.rating).toBe('almost');
    expect(results.nextStep).toBe('Which measure and which difference support this statement?');
  });

  it('keeps a list that follows "…questions:" and a blank line', () => {
    const text = `${SAMPLE_FEEDBACK.replace(PRECISION_NEXT, 'Consider these questions:')}\n\n- Which measure?\n- Which difference?`;
    expect(get(text, 'precision').nextStep).toBe(
      'Consider these questions: Which measure? Which difference?',
    );
  });

  it.each(['Overall assessment: Solid work overall.', 'Overall feedback: Fine.', 'Overall'])(
    'does not leak a trailing "%s" into the last criterion',
    (overall) => {
      const text = `${SAMPLE_FEEDBACK}\n${overall}`;
      expect(get(text, 'precision').nextStep).toBe(PRECISION_NEXT);
    },
  );

  it.each(['***', '___', '* * *'.replace(/ /g, '')])(
    'treats a "%s" rule as a separator',
    (rule) => {
      const text = `${SAMPLE_FEEDBACK}\n${rule}\nThanks`;
      expect(get(text, 'precision').nextStep).toBe(PRECISION_NEXT);
    },
  );

  it('reads summary lines that include a count', () => {
    const text = [
      'Criteria met (7/7): Length, Problem and goal, Approach, Results, Contribution, Focus, Self-contained and precise',
      'Criteria almost met (0/7): none',
      'Criteria not met (0/7): none',
    ].join('\n');
    expect(criteriaOf(parseFeedback(text)).every((c) => c.rating === 'met')).toBe(true);
  });

  it('does not read hyphenated words as detail labels', () => {
    const text = SAMPLE_FEEDBACK.replace(
      'At 44 words, the abstract is well within the limit.',
      'Current self-reported length is fine.',
    );
    const length = get(text, 'length');
    expect(length.comment).toBe('Current self-reported length is fine.');
    expect(length.current).toBeUndefined();
  });

  it('reads a rating given on its own line after a bare heading', () => {
    const text = SAMPLE_FEEDBACK.replace('Focus: Almost met', '### Focus\nRating: Not met');
    const focus = get(text, 'focus');
    expect(focus.rating).toBe('not');
    expect(focus.comment).toBeUndefined();
    expect(focus.nextStep).toBe('Move the study aim into the second sentence.');
  });

  it('returns unparsed for a bare heading without any rating information', () => {
    const text = SAMPLE_FEEDBACK.replace('Focus: Almost met', 'Focus').replace(
      /Focus(?=, Self)|, Focus/,
      '',
    );
    expect(parseFeedback(text).kind).toBe('unparsed');
  });

  it.each([
    ['a markdown table', '| Criterion | Rating |\n|---|---|\n| Length | Met |'],
    ['a code block', '```\nsomething\n```'],
  ])('returns unparsed (not rejected) for short %s', (_label, text) => {
    expect(parseFeedback(text).kind).toBe('unparsed');
  });
});
