import { computeScore, parseFeedback } from './feedback-parser';
import { CRITERIA, CriterionFeedback, ParsedFeedback } from './review.models';
import { SAMPLE_FEEDBACK, SAMPLE_REJECTION } from './testing/sample-feedback';

function expectReview(result: ParsedFeedback) {
  if (result.kind !== 'review') throw new Error(`expected review, got ${result.kind}`);
  return result;
}

const byId = (criteria: readonly CriterionFeedback[], id: string) =>
  criteria.find((c) => c.id === id)!;

describe('parseFeedback', () => {
  it('parses a well-formed answer into seven criteria in prompt order', () => {
    const result = expectReview(parseFeedback(SAMPLE_FEEDBACK));

    expect(result.criteria.map((c) => c.id)).toEqual(CRITERIA.map((c) => c.id));
    expect(result.criteria.map((c) => c.rating)).toEqual([
      'met',
      'almost',
      'met',
      'almost',
      'almost',
      'almost',
      'not',
    ]);
    expect(result.score).toBe(29); // 2 of 7 met
  });

  it('extracts comment for Met and expected/current/next step otherwise', () => {
    const { criteria } = expectReview(parseFeedback(SAMPLE_FEEDBACK));

    expect(byId(criteria, 'length')).toEqual({
      id: 'length',
      name: 'Length',
      rating: 'met',
      comment: 'At 44 words, the abstract is well within the limit.',
      expected: undefined,
      current: undefined,
      nextStep: undefined,
    });
    const precision = byId(criteria, 'precision');
    expect(precision.name).toBe('Self-contained and precise');
    expect(precision.expected).toBe('Claims that match what a survey can show.');
    expect(precision.current).toContain('causal policy claim');
    expect(precision.nextStep).toBe(
      'Describe the finding as an association, then frame implications cautiously.',
    );
    expect(precision.comment).toBeUndefined();
  });

  it('does not leak the Overall text into any criterion', () => {
    const { criteria } = expectReview(parseFeedback(SAMPLE_FEEDBACK));
    const allText = criteria.map((c) => JSON.stringify(c)).join(' ');
    expect(allText).not.toContain('The abstract states its setting');
  });

  it('tolerates markdown decoration (bold, headings, bullets, numbering)', () => {
    const markdown = SAMPLE_FEEDBACK.replace('Length: Met', '### 1. **Length: Met**')
      .replace('Problem and goal: Almost met', '**Problem and goal:** Almost met')
      .replace(/^Expected:/gm, '- **Expected:**')
      .replace(/^Current:/gm, '* Current:')
      .replace(/^Next step:/gm, '- Next step:');

    const { criteria } = expectReview(parseFeedback(markdown));

    expect(byId(criteria, 'length').rating).toBe('met');
    expect(byId(criteria, 'problem').rating).toBe('almost');
    expect(byId(criteria, 'problem').expected).toBe(
      'A strong abstract names the gap the study addresses.',
    );
    expect(byId(criteria, 'results').current).toContain('no effect size');
  });

  it('handles CRLF line endings and case differences', () => {
    const crlf = SAMPLE_FEEDBACK.replace(/\n/g, '\r\n').replace(
      'Focus: Almost met',
      'FOCUS: almost MET',
    );
    const { criteria } = expectReview(parseFeedback(crlf));
    expect(byId(criteria, 'focus').rating).toBe('almost');
  });

  it('keeps text written on the header line as the comment', () => {
    const inline = SAMPLE_FEEDBACK.replace(
      'Length: Met\nAt 44 words, the abstract is well within the limit.',
      'Length: Met - 44 words is within the limit.',
    );
    const { criteria } = expectReview(parseFeedback(inline));
    expect(byId(criteria, 'length').comment).toBe('44 words is within the limit.');
  });

  it('joins continuation lines into the preceding field', () => {
    const wrapped = SAMPLE_FEEDBACK.replace(
      'Next step: Which measure and which difference support this statement?',
      'Next step: Which measure\nand which difference support this statement?',
    );
    const { criteria } = expectReview(parseFeedback(wrapped));
    expect(byId(criteria, 'results').nextStep).toBe(
      'Which measure and which difference support this statement?',
    );
  });

  it('falls back to the summary lines for ratings of missing sections', () => {
    const withoutFocusSection = SAMPLE_FEEDBACK.replace(
      /Focus: Almost met[\s\S]*?(?=\n\nSelf)/,
      '',
    );
    const { criteria } = expectReview(parseFeedback(withoutFocusSection));

    const focus = byId(criteria, 'focus');
    expect(focus.rating).toBe('almost');
    expect(focus.expected).toBeUndefined();
  });

  it('lets the section header win over a conflicting summary line', () => {
    const conflicting = SAMPLE_FEEDBACK.replace(
      'Criteria met: Length, Approach',
      'Criteria met: Length, Approach, Results',
    );
    const { criteria } = expectReview(parseFeedback(conflicting));
    expect(byId(criteria, 'results').rating).toBe('almost');
  });

  it('accepts "none" in summary lines', () => {
    const text = [
      'Criteria met: Length, Problem and goal, Approach, Results, Contribution, Focus, Self-contained and precise',
      'Criteria almost met: none',
      'Criteria not met: "none"',
    ].join('\n');
    const result = expectReview(parseFeedback(text));
    expect(result.criteria.every((c) => c.rating === 'met')).toBe(true);
    expect(result.score).toBe(100);
  });

  it('returns rejected for an unstructured short reply', () => {
    expect(parseFeedback(`  ${SAMPLE_REJECTION}\n`)).toEqual({
      kind: 'rejected',
      message: SAMPLE_REJECTION,
    });
  });

  it('returns unparsed when the structure is incomplete', () => {
    const partial = 'Criteria met: Length\n\nLength: Met\nFine.';
    expect(parseFeedback(partial)).toEqual({ kind: 'unparsed', raw: partial });
  });

  it('returns unparsed for empty input', () => {
    expect(parseFeedback('   ').kind).toBe('unparsed');
  });

  it('does not treat words starting with "met" as a rating', () => {
    const tricky = 'Results: Metrics are mentioned but not reported.';
    expect(parseFeedback(tricky).kind).toBe('rejected');
  });

  it('ignores a duplicated criterion header (first one wins)', () => {
    const dup = `${SAMPLE_FEEDBACK}\n\nLength: Not met\nToo long.`;
    const { criteria } = expectReview(parseFeedback(dup));
    expect(byId(criteria, 'length').rating).toBe('met');
    expect(byId(criteria, 'precision').nextStep).toBe(
      'Describe the finding as an association, then frame implications cautiously.',
    );
  });
});

describe('parseFeedback format drift', () => {
  const FOCUS_NEXT = 'Move the study aim into the second sentence.';
  const CONTRIBUTION_NEXT = 'State what this study adds beyond existing evidence.';
  const PRECISION_NEXT =
    'Describe the finding as an association, then frame implications cautiously.';

  it('reads italic ratings', () => {
    const { criteria } = expectReview(
      parseFeedback(SAMPLE_FEEDBACK.replace('Focus: Almost met', 'Focus: *Almost met*')),
    );
    expect(byId(criteria, 'focus').nextStep).toBe(FOCUS_NEXT);
    expect(byId(criteria, 'contribution').nextStep).toBe(CONTRIBUTION_NEXT);
  });

  it('uses the summary rating when a header rating is unreadable, without leaking', () => {
    const { criteria } = expectReview(
      parseFeedback(SAMPLE_FEEDBACK.replace('Focus: Almost met', 'Focus: Partially met')),
    );
    expect(byId(criteria, 'focus').rating).toBe('almost');
    expect(byId(criteria, 'focus').nextStep).toBe(FOCUS_NEXT);
    expect(byId(criteria, 'contribution').nextStep).toBe(CONTRIBUTION_NEXT);
  });

  it.each([
    ['a sign-off', 'I hope this helps!'],
    ['a code fence', '```'],
    ['a rule and word count', '---\nWord count: 44'],
  ])('does not append trailing text (%s) to the last criterion', (_label, trailer) => {
    const { criteria } = expectReview(parseFeedback(`${SAMPLE_FEEDBACK}\n\n${trailer}`));
    expect(byId(criteria, 'precision').nextStep).toBe(PRECISION_NEXT);
  });

  it('parses an answer wrapped in a code fence', () => {
    const result = parseFeedback('```text\n' + SAMPLE_FEEDBACK + '\n```');
    expect(expectReview(result).criteria).toHaveLength(7);
  });

  it('accepts "(Met)" and "Rating:" header variants and double spaces', () => {
    const variant = SAMPLE_FEEDBACK.replace('Length: Met', 'Length (Met)')
      .replace('Approach: Met', 'Approach: Rating: Met')
      .replace('Results: Almost met', 'Results: Almost  met');
    const { criteria } = expectReview(parseFeedback(variant));
    expect(byId(criteria, 'length').rating).toBe('met');
    expect(byId(criteria, 'approach').rating).toBe('met');
    expect(byId(criteria, 'results').rating).toBe('almost');
  });

  it('matches names written with a non-breaking hyphen', () => {
    const { criteria } = expectReview(
      parseFeedback(
        SAMPLE_FEEDBACK.replace(
          'Self-contained and precise: Not met',
          'Self‑contained and precise: Not met',
        ),
      ),
    );
    expect(byId(criteria, 'precision').rating).toBe('not');
  });

  it('recognises detail labels with qualifiers', () => {
    const { criteria } = expectReview(
      parseFeedback(
        SAMPLE_FEEDBACK.replace(
          'Next step: Which measure',
          'Next step (guiding question): Which measure',
        ),
      ),
    );
    expect(byId(criteria, 'results').nextStep).toBe(
      'Which measure and which difference support this statement?',
    );
  });

  it('reads summary lists with parentheticals, numbering and short names', () => {
    const text = [
      'Criteria met: Length (44 words), 3. Approach, Precision',
      'Criteria almost met: Problem, Results and Contribution',
      'Criteria not met: Focus.',
    ].join('\n');
    const { criteria } = expectReview(parseFeedback(text));
    expect(criteria.map((c) => c.rating)).toEqual([
      'met',
      'almost',
      'met',
      'almost',
      'almost',
      'not',
      'met',
    ]);
  });

  it('handles lone carriage-return line endings', () => {
    expect(parseFeedback(SAMPLE_FEEDBACK.replace(/\n/g, '\r')).kind).toBe('review');
  });

  it('returns unparsed (not rejected) for a long answer in an unknown format', () => {
    const long = SAMPLE_FEEDBACK.replace(/: (Met|Almost met|Not met)$/gm, ' ✅ $1')
      .replace(/^Criteria /gm, 'Ratings ')
      .replace('Overall:', 'Summary:');
    expect(parseFeedback(long).kind).toBe('unparsed');
  });
});

describe('computeScore', () => {
  it.each([
    [[], 0],
    [['met'], 100],
    [['met', 'almost', 'not'], 33],
    [['met', 'met', 'met', 'met', 'met', 'almost', 'not'], 71],
    [['almost', 'almost'], 0],
  ] as const)('scores %j as %i', (ratings, expected) => {
    expect(computeScore(ratings.map((rating) => ({ rating })))).toBe(expected);
  });
});
