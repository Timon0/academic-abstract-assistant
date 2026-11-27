import { expect, Page, Route, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
// Shared fixture: some text assertions below depend on its wording.
import { SAMPLE_FEEDBACK, SAMPLE_REJECTION } from '../src/app/core/review/testing/sample-feedback';

const GEMINI_ROUTE = '**/api/gemini/**';
const ABSTRACT =
  'Urban green spaces are widely believed to improve mental health. In this study, we examined ' +
  'this using survey data. We surveyed 412 residents of Zürich and found that people living near ' +
  'parks reported better wellbeing. These results show that cities should build more parks.';

/** generateContent response body carrying the given model text. */
const geminiAnswer = (text: string) => ({
  candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }],
});

/**
 * Answers the Gemini call with a fixed model text. If `gate` is given, the answer is held
 * back until the promise resolves, so loading states can be asserted deterministically.
 */
async function mockGemini(page: Page, text: string, gate?: Promise<void>) {
  const requests: { body: unknown; headers: Record<string, string> }[] = [];
  await page.route(GEMINI_ROUTE, async (route: Route) => {
    requests.push({ body: route.request().postDataJSON(), headers: route.request().headers() });
    await gate;
    await route.fulfill({ json: geminiAnswer(text) });
  });
  return requests;
}

function createGate() {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  return { gate, release };
}

async function enterAbstract(page: Page, text = ABSTRACT) {
  await page.getByLabel('Abstract text').fill(text);
}

async function setTitle(page: Page, title: string) {
  await page.getByRole('button', { name: /Edit title/ }).click();
  await page.getByLabel('Abstract title').fill(title);
  await page.keyboard.press('Enter');
}

const checkButton = (page: Page) => page.getByRole('button', { name: /check my abstract/i });
const exportButton = (page: Page) => page.getByRole('button', { name: 'Export' });
const feedbackPanel = (page: Page) => page.getByRole('complementary', { name: 'AI review' });
const criteriaItems = (page: Page) =>
  feedbackPanel(page).getByRole('list', { name: 'Criteria' }).getByRole('listitem');

// Every test runs in a fresh browser context, so localStorage starts empty.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('reviews an abstract and shows structured feedback', async ({ page }) => {
  const { gate, release } = createGate();
  const requests = await mockGemini(page, SAMPLE_FEEDBACK, gate);

  await expect(feedbackPanel(page)).toContainText('Paste your abstract on the left');
  await expect(checkButton(page)).toBeDisabled();

  await enterAbstract(page);
  await expect(page.getByTestId('word-count')).toContainText('44 / 250 words');

  await checkButton(page).click();
  const busy = page.getByRole('button', { name: /reviewing abstract/i });
  await expect(busy).toBeVisible();
  await expect(busy).toBeDisabled();
  await expect(feedbackPanel(page)).toContainText('Reviewing your abstract');
  release();
  await expect(criteriaItems(page)).toHaveCount(7);

  // The prompt is filled in and the key never comes from the browser.
  expect(requests).toHaveLength(1);
  const body = requests[0].body as { contents: { parts: { text: string }[] }[] };
  const prompt = body.contents[0].parts[0].text;
  expect(prompt).toContain('the abstract has 44 words (counted automatically');
  expect(prompt.endsWith(`Abstract:\n${ABSTRACT}`)).toBe(true);
  expect(requests[0].headers['x-goog-api-key']).toBeUndefined();

  // Score ring and tiles
  await expect(feedbackPanel(page).getByRole('img', { name: /2 of 7 criteria met/ })).toBeVisible();
  const tiles = feedbackPanel(page).getByRole('group', { name: 'Filter criteria by rating' });
  await expect(tiles.getByRole('button')).toHaveText([
    /2\s*Met/,
    /4\s*Almost there/,
    /1\s*Needs work/,
  ]);

  // The first "Needs work" criterion is open with its suggested next step
  const precision = page.getByRole('button', { name: /Self-contained and precise/ });
  await expect(precision).toHaveAttribute('aria-expanded', 'true');
  await expect(feedbackPanel(page)).toContainText('Suggested next step');
  await expect(feedbackPanel(page)).toContainText('Describe the finding as an association');
  await expect(feedbackPanel(page)).not.toContainText('The abstract states its setting'); // Overall

  // Accordion
  const length = page.getByRole('button', { name: /Length/ });
  await length.click();
  await expect(length).toHaveAttribute('aria-expanded', 'true');
  await expect(feedbackPanel(page)).toContainText(
    'At 44 words, the abstract is well within the limit.',
  );

  // Filter by rating
  await tiles.getByRole('button', { name: /Needs work/ }).click();
  await expect(criteriaItems(page)).toHaveCount(1);
  await expect(criteriaItems(page).first()).toContainText('Self-contained and precise');
  await tiles.getByRole('button', { name: /Needs work/ }).click();
  await expect(criteriaItems(page)).toHaveCount(7);

  await expect(page.getByText('Last checked Just now')).toBeVisible();
});

test('persists title and abstract, but not the feedback, across reloads', async ({ page }) => {
  await mockGemini(page, SAMPLE_FEEDBACK);
  await setTitle(page, 'Green spaces study');
  await enterAbstract(page);
  await checkButton(page).click();
  await expect(criteriaItems(page)).toHaveCount(7);

  await page.reload();

  await expect(page.getByRole('button', { name: 'Edit title: Green spaces study' })).toBeVisible();
  await expect(page.getByLabel('Abstract text')).toHaveValue(ABSTRACT);
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect(criteriaItems(page)).toHaveCount(0);
  await expect(feedbackPanel(page)).toContainText('Paste your abstract on the left');
  await expect(exportButton(page)).toBeDisabled();
});

test('only HCI is selectable in the discipline dropdown', async ({ page }) => {
  const select = page.getByLabel('Discipline');
  await expect(select).toHaveValue('hci-cs');
  await expect(select.locator('option:not([disabled])')).toHaveText(['HCI - Computer Science']);
  await expect(select.locator('option[disabled]')).toHaveCount(4);
});

test('exports the review as Markdown', async ({ page }) => {
  await mockGemini(page, SAMPLE_FEEDBACK);
  await expect(exportButton(page)).toBeDisabled();
  await setTitle(page, 'Green spaces study');
  await enterAbstract(page);
  await checkButton(page).click();
  await expect(criteriaItems(page)).toHaveCount(7);

  const [download] = await Promise.all([page.waitForEvent('download'), exportButton(page).click()]);
  expect(download.suggestedFilename()).toBe('green-spaces-study-feedback.md');
  const content = await readFile((await download.path())!, 'utf8');
  expect(content).toContain('# Green spaces study');
  expect(content).toContain(`> ${ABSTRACT}`);
  expect(content).toContain('### 7. Self-contained and precise: Needs work');
});

test('shows the refusal for text that is not an abstract', async ({ page }) => {
  await mockGemini(page, SAMPLE_REJECTION);
  await enterAbstract(page, 'Dear Professor Meier, I cannot attend the lecture on Thursday.');
  await checkButton(page).click();
  await expect(feedbackPanel(page)).toContainText('No feedback possible');
  await expect(feedbackPanel(page)).toContainText(SAMPLE_REJECTION);
});

test('shows the raw answer when the feedback cannot be structured', async ({ page }) => {
  await mockGemini(page, 'Criteria met: Length\n\nLength: Met\nThe rest is missing.');
  await enterAbstract(page);
  await checkButton(page).click();
  await expect(feedbackPanel(page)).toContainText('The feedback could not be structured');
  await expect(feedbackPanel(page)).toContainText('The rest is missing.');
});

test('shows a rate-limit error and recovers with "Try again"', async ({ page }) => {
  let calls = 0;
  await page.route(GEMINI_ROUTE, async (route) => {
    calls++;
    await (calls === 1
      ? route.fulfill({ status: 429, json: { error: { message: 'Resource exhausted' } } })
      : route.fulfill({ json: geminiAnswer(SAMPLE_FEEDBACK) }));
  });
  await enterAbstract(page);
  await checkButton(page).click();

  await expect(feedbackPanel(page)).toContainText('request limit was reached');
  await feedbackPanel(page).getByRole('button', { name: 'Try again' }).click();
  await expect(criteriaItems(page)).toHaveCount(7);
  await expect(feedbackPanel(page)).not.toContainText('request limit was reached');
});

test('shows a network error', async ({ page }) => {
  await page.route(GEMINI_ROUTE, (route) => route.abort('failed'));
  await enterAbstract(page);
  await checkButton(page).click();
  await expect(feedbackPanel(page)).toContainText('Could not reach the server');
  await expect(feedbackPanel(page).getByRole('button', { name: 'Try again' })).toBeVisible();
});

test.describe('live Gemini', () => {
  test.skip(process.env['GEMINI_LIVE'] !== '1', 'Set GEMINI_LIVE=1 (and GEMINI_API_KEY) to run');

  test('gets real feedback from Gemini', async ({ page }) => {
    test.setTimeout(90_000);
    await enterAbstract(page);
    await checkButton(page).click();

    const tiles = feedbackPanel(page).getByRole('group', { name: 'Filter criteria by rating' });
    const error = feedbackPanel(page).getByTestId('error');
    await expect(tiles.or(error)).toBeVisible({ timeout: 75_000 });
    await expect(
      error,
      'Gemini request failed (is GEMINI_API_KEY set for the server?)',
    ).toHaveCount(0);
    await expect(criteriaItems(page)).toHaveCount(7);
  });
});
