/** Rating as defined by the prompt. UI labels: Met / Almost there / Needs work. */
export type Rating = 'met' | 'almost' | 'not';

export type CriterionId =
  'length' | 'problem' | 'approach' | 'results' | 'contribution' | 'focus' | 'precision';

export interface CriterionDefinition {
  readonly id: CriterionId;
  /** Display name, exactly as used in the prompt. */
  readonly name: string;
  /** Lower-case spellings the model may use for this criterion (first entry = canonical). */
  readonly aliases: readonly string[];
}

/** The seven criteria from the prompt, in prompt order. */
export const CRITERIA: readonly CriterionDefinition[] = [
  { id: 'length', name: 'Length', aliases: ['length'] },
  {
    id: 'problem',
    name: 'Problem and goal',
    aliases: ['problem and goal', 'problem & goal', 'problem and goals', 'problem', 'goal'],
  },
  { id: 'approach', name: 'Approach', aliases: ['approach'] },
  { id: 'results', name: 'Results', aliases: ['results'] },
  { id: 'contribution', name: 'Contribution', aliases: ['contribution'] },
  { id: 'focus', name: 'Focus', aliases: ['focus'] },
  {
    id: 'precision',
    name: 'Self-contained and precise',
    aliases: [
      'self-contained and precise',
      'self contained and precise',
      'self-contained & precise',
      'self-contained',
      'precision',
    ],
  },
];

export interface CriterionFeedback {
  readonly id: CriterionId;
  readonly name: string;
  readonly rating: Rating;
  /** Free text, typically the single line written for a Met criterion. */
  readonly comment?: string;
  readonly expected?: string;
  readonly current?: string;
  readonly nextStep?: string;
}

export type ParsedFeedback =
  | {
      readonly kind: 'review';
      readonly criteria: readonly CriterionFeedback[];
      /** 0–100, share of criteria rated Met. */
      readonly score: number;
    }
  /** The model declined (e.g. input was not an abstract). */
  | { readonly kind: 'rejected'; readonly message: string }
  /** The answer had some structure but could not be parsed completely. */
  | { readonly kind: 'unparsed'; readonly raw: string };

/** UI labels for ratings, as in the design. */
export const RATING_LABELS: Readonly<Record<Rating, string>> = {
  met: 'Met',
  almost: 'Almost there',
  not: 'Needs work',
};
