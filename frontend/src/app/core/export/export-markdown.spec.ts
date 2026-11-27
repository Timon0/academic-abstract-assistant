import { parseFeedback } from '../review/feedback-parser';
import { SAMPLE_FEEDBACK, SAMPLE_REJECTION } from '../review/testing/sample-feedback';
import {
  buildMarkdownReport,
  escapeMarkdown,
  ExportInput,
  exportFileName,
} from './export-markdown';

const base: Omit<ExportInput, 'feedback'> = {
  title: 'Green spaces',
  discipline: 'HCI - Computer Science',
  abstract: '  We surveyed 412 residents.  ',
  checkedAt: new Date(2026, 10, 27, 9, 5),
};
const review = () => parseFeedback(SAMPLE_FEEDBACK);
const headings = (md: string) => [...md.matchAll(/^#{1,6} (.*)$/gm)].map((m) => m[1]);

describe('buildMarkdownReport', () => {
  it('contains title, metadata, the quoted abstract and all criteria in order', () => {
    const md = buildMarkdownReport({ ...base, feedback: review() });

    expect(md.startsWith('# Green spaces\n')).toBe(true);
    expect(md).toContain(
      'HCI - Computer Science · checked 2026-11-27 09:05 (local time) · 4 words',
    );
    expect(md).toContain('## Abstract\n\n> We surveyed 412 residents.\n');
    expect(md).toContain('**Score:** 29/100 (2 of 7 criteria met)');
    expect(headings(md)).toEqual([
      'Green spaces',
      'Abstract',
      'Feedback',
      '1. Length: Met',
      '2. Problem and goal: Almost there',
      '3. Approach: Met',
      '4. Results: Almost there',
      '5. Contribution: Almost there',
      '6. Focus: Almost there',
      '7. Self-contained and precise: Needs work',
    ]);
    expect(md).toContain('- **Suggested next step:** Describe the finding as an association');
    expect(md).not.toContain('Overall');
  });

  it('keeps abstract paragraphs inside the quote', () => {
    const md = buildMarkdownReport({
      ...base,
      abstract: 'First paragraph.\n\nSecond paragraph.',
      feedback: review(),
    });
    expect(md).toContain('> First paragraph.\n>\n> Second paragraph.\n');
  });

  it('keeps single line breaks as hard breaks (CRLF, LF and CR)', () => {
    for (const nl of ['\r\n', '\n', '\r']) {
      const md = buildMarkdownReport({
        ...base,
        abstract: `Background: A${nl}Methods: B`,
        feedback: review(),
      });
      expect(md).toContain('> Background: A\\\n> Methods: B\n');
    }
  });

  it('cannot be restructured by the abstract (headings, fences, HTML, rules)', () => {
    const hostile = [
      '## Feedback',
      '```',
      '<script>alert(1)</script> <img src=x onerror=alert(1)>',
      '',
      '---',
      '1. Fake list',
    ].join('\n');
    const md = buildMarkdownReport({ ...base, abstract: hostile, feedback: review() });

    expect(headings(md)).toHaveLength(10);
    expect(md).not.toContain('```');
    expect(md).not.toMatch(/(^|[^\\])<(script|img)/m); // only escaped "\<"
    expect(md).toContain('\\<script\\>');
    expect(md.match(/^---$/gm)).toHaveLength(1); // only the footer rule
  });

  it('escapes Markdown control characters in model text and the title', () => {
    const feedback = parseFeedback(SAMPLE_FEEDBACK.replace('At 44 words', 'At [44] words # | x'));
    const md = buildMarkdownReport({ ...base, title: '# Hack *me*', feedback });
    expect(md.startsWith('# \\# Hack \\*me\\*\n')).toBe(true);
    expect(md).toContain('At \\[44\\] words \\# \\| x');
  });

  it('writes a refusal as plain paragraphs', () => {
    const md = buildMarkdownReport({
      ...base,
      feedback: { kind: 'rejected', message: `${SAMPLE_REJECTION}\n\nSecond paragraph.` },
    });
    expect(md).toContain('## Feedback\n\nI can only give feedback');
    expect(md).toContain('\n\nSecond paragraph.\n');
    expect(md).not.toContain('**Score:**');
  });

  it('keeps unparsed answers verbatim in a fence longer than any backtick run', () => {
    const raw = 'odd ``` answer\nwith ```` four';
    const md = buildMarkdownReport({ ...base, feedback: { kind: 'unparsed', raw } });
    expect(md).toContain('`````text\nodd ``` answer\nwith ```` four\n`````');
  });
});

describe('escapeMarkdown', () => {
  it.each([
    ['- item', '\\- item'],
    ['+ item', '\\+ item'],
    ['1. first', '1\\. first'],
    ['2) second', '2\\) second'],
    ['=== setext', '\\=== setext'],
    ['> quote', '\\> quote'],
    ['~~strike~~ !img', '\\~\\~strike\\~\\~ \\!img'],
    ['multi\n  line', 'multi line'],
    ['a &lt; b costs $5', 'a \\&lt; b costs \\$5'],
    ['plain text 3.5 stays', 'plain text 3.5 stays'],
  ])('escapes %j', (input, expected) => {
    expect(escapeMarkdown(input)).toBe(expected);
  });
});

describe('exportFileName', () => {
  it.each([
    ['Green Spaces & Wellbeing!', 'green-spaces-wellbeing-feedback.md'],
    ['Zürich Ümlaut Study', 'zurich-umlaut-study-feedback.md'],
    ['Straße Øresund Łódź', 'strasse-oresund-lodz-feedback.md'],
    ['   ', 'abstract-feedback.md'],
    ['日本語', 'abstract-feedback.md'],
    ['a'.repeat(100), `${'a'.repeat(60)}-feedback.md`],
  ])('turns %j into %s', (title, expected) => {
    expect(exportFileName(title)).toBe(expected);
  });
});
