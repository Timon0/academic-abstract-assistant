import {
  CRITERIA,
  CriterionDefinition,
  CriterionFeedback,
  CriterionId,
  ParsedFeedback,
  Rating,
} from './review.models';
import { countWords } from './word-count';

type DetailField = 'comment' | 'expected' | 'current' | 'nextStep';

interface Section {
  /** `null` while unknown (heading without readable rating and no summary entry). */
  rating: Rating | null;
  /** Text written on the header line itself, e.g. "Length: Met (44 words)". */
  headerNote: string;
  comment: string[];
  expected: string[];
  current: string[];
  nextStep: string[];
  /** Opened by a heading without a readable rating; a following "Rating: …" line may set it. */
  awaitingRating: boolean;
  /** Opened by such a loose heading; a proper "<name>: <rating>" header replaces it. */
  loose: boolean;
}

/** Unstructured replies up to this length are treated as a refusal ("not an abstract"). */
const MAX_REJECTION_WORDS = 80;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ALIASES = CRITERIA.flatMap((c) => c.aliases)
  .sort((a, b) => b.length - a.length)
  .map(escapeRegExp)
  .join('|');

const RATING = '(almost\\s+met|not\\s+met|met)';
const SEPARATOR = '\\s*[:\\-–—(]\\s*';

/** "Criteria met: …", also with a count such as "Criteria met (2/7): …". */
const SUMMARY_LINE = new RegExp(
  `^criteria\\s+${RATING}(?:\\s*\\([^)]*\\))?\\s*[:\\-–—]\\s*(.*)$`,
  'i',
);
/** "Overall: …", "Overall assessment: …" or a bare "Overall" heading. */
const OVERALL_LINE = /^overall\b[^:]{0,25}:|^overall\s*$/i;
/** "Expected: …", "Next step (guiding question): …", "Current - …" (dash must be spaced). */
const DETAIL_LINE =
  /^(expected|current|next\s+steps?)(?:\s*\([^)]{0,30}\))?\s*(?::|\s[-–—]\s)\s*(.*)$/i;
/** Checked on the raw line, before markdown stripping turns "***" into "*". */
const SEPARATOR_LINE = /^(?:`{3,}.*|-{3,}|\*{3,}|_{3,}|={3,})$/;
const RATING_ONLY_LINE = new RegExp(`^rating\\s*:\\s*${RATING}\\b`, 'i');

/** "<criterion>: <rating> <rest>", also "<criterion> (Met)" and "<criterion>: Rating: Met". */
const HEADER_LINE = new RegExp(
  `^(${ALIASES})${SEPARATOR}(?:rating\\s*:\\s*)?${RATING}\\b[\\s.,;:\\-–—)]*(.*)$`,
  'i',
);
/**
 * A short criterion heading whose rating could not be read ("Focus: Partially met", "Focus").
 * Sentences like "Results: not reported." are content, not headings.
 */
const LOOSE_HEADER_LINE = new RegExp(`^(${ALIASES})\\s*(?:[:\\-–—(][^.]{0,25})?$`, 'i');

function toRating(text: string): Rating {
  const t = text.toLowerCase().replace(/\s+/g, ' ');
  if (t === 'met') return 'met';
  if (t === 'almost met') return 'almost';
  return 'not';
}

function findCriterion(name: string): CriterionDefinition | undefined {
  const n = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return CRITERIA.find((c) => c.aliases.includes(n));
}

/** Removes markdown decoration (emphasis, headings, quotes, bullets, numbering). */
function normalizeLine(line: string): string {
  return line
    .replace(/\*\*|__/g, '')
    .replace(/(^|[\s(:])[*_]([^*_]+?)[*_](?=$|[\s.,:;)])/g, '$1$2')
    .replace(/^\s*(?:>\s*)+/, '')
    .replace(/^\s*#{1,6}\s*/, '')
    .replace(/^\s*(?:[-*+•]|\d+[.)])\s+/, '')
    .trim();
}

/** Unifies Unicode hyphen/dash variants so names like "Self‑contained" match. */
const unifyHyphens = (s: string) => s.replace(/[‐-‒−]/g, '-');

function parseSummaryList(list: string): CriterionId[] {
  const cleaned = list.replace(/[[\]"“”]/g, '').trim();
  if (cleaned === '' || /^none\.?$/i.test(cleaned)) return [];
  return cleaned
    .split(/\s*(?:,|;|\band\b(?!\s+(?:goal|precise)))\s*/i)
    .map((part) =>
      findCriterion(
        part
          .replace(/\s*\(.*?\)\s*/g, ' ')
          .replace(/^\d+[.)]\s*/, '')
          .replace(/\.$/, ''),
      ),
    )
    .filter((c): c is CriterionDefinition => c !== undefined)
    .map((c) => c.id);
}

function joinLines(lines: string[]): string | undefined {
  const text = lines.join(' ').replace(/\s+/g, ' ').trim();
  return text === '' ? undefined : text;
}

function newSection(rating: Rating | null, headerNote = '', loose = false): Section {
  return {
    rating,
    headerNote,
    comment: [],
    expected: [],
    current: [],
    nextStep: [],
    awaitingRating: loose,
    loose,
  };
}

/** Body lines contain everything the prompt asks for; a blank line after that ends the section. */
function isComplete(s: Section): boolean {
  return s.rating === 'met'
    ? s.comment.length > 0 || s.expected.length > 0
    : s.expected.length > 0 && s.current.length > 0 && s.nextStep.length > 0;
}

/** Short output that still looks like a (malformed) review, never like a refusal. */
const LOOKS_STRUCTURED = /^\s*\|.*\|\s*$|```/m;

/**
 * Percentage (0–100) of criteria rated Met. For parser output the list always holds all
 * seven criteria, so this equals metCount / 7.
 */
export function computeScore(criteria: readonly Pick<CriterionFeedback, 'rating'>[]): number {
  if (criteria.length === 0) return 0;
  const met = criteria.filter((c) => c.rating === 'met').length;
  return Math.round((100 * met) / criteria.length);
}

/**
 * Parses the model's plain-text answer (structure defined by the prompt) into a typed result.
 * Tolerates markdown decoration and common format drift. Never throws.
 */
export function parseFeedback(raw: string): ParsedFeedback {
  const text = raw.trim();
  const sections = new Map<CriterionId, Section>();
  const summary = new Map<CriterionId, Rating>();
  let sawStructure = false;
  let current: Section | null = null;
  let lastField: DetailField = 'comment';

  let lastLine = '';

  const openSection = (id: CriterionId, section: Section): Section => {
    sections.set(id, section);
    lastField = 'comment';
    lastLine = '';
    sawStructure = true;
    return section;
  };

  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    if (SEPARATOR_LINE.test(rawLine.trim())) {
      current = null;
      continue;
    }
    const line = normalizeLine(rawLine);
    if (line === '') {
      // A blank line ends a complete section, unless it introduces a list ("questions:").
      if (current && isComplete(current) && !lastLine.endsWith(':')) current = null;
      continue;
    }

    const probe = unifyHyphens(line);

    const summaryMatch = SUMMARY_LINE.exec(probe);
    if (summaryMatch) {
      sawStructure = true;
      current = null;
      const rating = toRating(summaryMatch[1]);
      for (const id of parseSummaryList(summaryMatch[2])) summary.set(id, rating);
      continue;
    }

    if (OVERALL_LINE.test(probe)) {
      sawStructure = true;
      current = null; // the overall text is intentionally not used
      continue;
    }

    const headerMatch = HEADER_LINE.exec(probe);
    const def = headerMatch && findCriterion(headerMatch[1]);
    if (headerMatch && def) {
      // A repeated full header starts a duplicate section, which is ignored entirely.
      const existing = sections.get(def.id);
      current =
        existing && !existing.loose
          ? null
          : openSection(def.id, newSection(toRating(headerMatch[2]), headerMatch[3].trim()));
      continue;
    }

    const looseMatch = LOOSE_HEADER_LINE.exec(probe);
    const looseDef = looseMatch && findCriterion(looseMatch[1]);
    if (looseDef && !sections.has(looseDef.id)) {
      // Unreadable rating: use the summary rating for now, never leak into the previous section.
      const rating = summary.get(looseDef.id) ?? null;
      current = openSection(looseDef.id, newSection(rating, '', true));
      continue;
    }

    if (!current) continue;

    const ratingOnly = current.awaitingRating ? RATING_ONLY_LINE.exec(probe) : null;
    current.awaitingRating = false;
    if (ratingOnly) {
      current.rating = toRating(ratingOnly[1]);
      continue;
    }

    const detailMatch = DETAIL_LINE.exec(line);
    if (detailMatch) {
      const key = detailMatch[1].toLowerCase();
      lastField = key === 'expected' ? 'expected' : key === 'current' ? 'current' : 'nextStep';
      const value = detailMatch[2].trim();
      if (value !== '') current[lastField].push(value);
    } else {
      current[lastField].push(line);
    }
    lastLine = line;
  }

  if (!sawStructure) {
    return text !== '' && countWords(text) <= MAX_REJECTION_WORDS && !LOOKS_STRUCTURED.test(text)
      ? { kind: 'rejected', message: text }
      : { kind: 'unparsed', raw: text };
  }

  const criteria: CriterionFeedback[] = [];
  for (const def of CRITERIA) {
    const section = sections.get(def.id);
    const rating = section?.rating ?? summary.get(def.id);
    if (!rating) return { kind: 'unparsed', raw: text };
    criteria.push({
      id: def.id,
      name: def.name,
      rating,
      comment: section && joinLines([section.headerNote, ...section.comment]),
      expected: section && joinLines(section.expected),
      current: section && joinLines(section.current),
      nextStep: section && joinLines(section.nextStep),
    });
  }

  return { kind: 'review', criteria, score: computeScore(criteria) };
}
