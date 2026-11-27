# ThesisCheck — Academic Abstract Assistant: Implementation Plan

## 1. Requirements (restated)

A single-page Angular app ("ThesisCheck") where a student pastes an HCI paper abstract and gets
structured AI feedback.

**Core flow**
1. The student types/pastes an abstract into the large text area on the left.
2. They click **"Check my abstract"**.
3. The app counts the words in code, fills `{word_count}` and `{abstract}` into the fixed prompt
   from `Requirements.pdf`, and calls Google Gemini from the browser.
4. The plain-text answer is parsed into a structured result and shown in the right-hand
   **Feedback** panel.

**Technical constraints**
- Angular only, following current Angular best practices (standalone components, signals,
  `OnPush`, new control flow, `inject()`, typed APIs).
- Model and parameters from `requirements/prompt_call.py`: model `gemini-3.5-flash-lite`,
  default temperature (none sent), one independent request per check (no chat history).
- The Gemini API key comes from the **environment variable** `GEMINI_API_KEY` and is never
  committed. `requirements/` (contains the key in the PDF) is git-ignored.
- `deployment/` contains a **podman compose** file: a **Caddy** container in front, reverse-proxying
  to an **app** container (nginx) that serves the built Angular app.
- A **Playwright** test checks that the app works end to end.

**Design (from `Design.mp4`)**
- Header: logo + "ThesisCheck"; editable document title ("Untitled abstract" + pencil, green dot);
  discipline dropdown (only "HCI - Computer Science" enabled; AI, Data Science, Software Engineering,
  Information Systems shown as "(In progress)" and disabled); **Export** button.
- Left panel ("YOUR WORK / Abstract"): word counter pill "44 / 250 words", large borderless
  textarea, info strip "Your writing is being evaluated by Google Gemini", footer with "Saved" check
  + "Last checked …", primary green button "✦ Check my abstract →" (shows "Reviewing abstract…"
  while loading).
- Right panel ("AI REVIEW / Feedback"): circular score ring; three summary tiles
  **Met / Almost there / Needs work** with counts that act as **toggle filters** for the list;
  numbered accordion of criteria, each with a rating badge; an expanded item shows explanatory text
  and a "SUGGESTED NEXT STEP" call-out.
- Title and abstract persist in **localStorage**.
- Decisions: the "?" help button is **not** built; the model's "Overall" text is **not** shown;
  the **7 criteria from the prompt** are used (not the 5 example names in the video).

## 2. Architecture

Frontend only. The browser calls a **same-origin path** `/api/gemini/...`; a proxy in front of the
app forwards it to `https://generativelanguage.googleapis.com/...` and **adds the
`x-goog-api-key` header from `GEMINI_API_KEY`**. The key therefore never reaches the browser,
the bundle or the repo, and the Angular code is identical in dev and production.

- **Local dev:** Angular dev-server proxy (`frontend/proxy.conf.mjs`, wired in `angular.json`
  `serve.options.proxyConfig`) reads `process.env.GEMINI_API_KEY` and sets the header.
- **Podman:** the app image is **nginx** serving `dist/` with SPA fallback and a
  `location /api/gemini/` block doing the same rewrite + header injection; the key is injected at
  container start via the official nginx image's `envsubst` templates
  (`/etc/nginx/templates/default.conf.template`). **Caddy** is the public entry point and
  reverse-proxies everything to `app:8080`.

```
academic-abstract-assistant/
├── PLAN.md
├── README.md                     # how to run dev, tests, deployment
├── deployment/
│   ├── compose.yaml              # caddy + app; GEMINI_API_KEY passed from host env
│   ├── Caddyfile                 # :80 { reverse_proxy app:8080 }
│   ├── smoke-test.mjs            # HTTP checks against a running deployment
│   └── .env.example              # GEMINI_API_KEY= (no real value)
└── frontend/
    ├── Containerfile             # multi-stage: node build -> nginx
    ├── nginx/default.conf.template   # app + Gemini proxy (key injected at start)
    ├── nginx/05-require-api-key.sh   # refuses to start without a valid key
    ├── proxy.conf.mjs (+ .test.mjs)  # dev proxy for /api/gemini
    ├── playwright.config.ts
    ├── e2e/abstract-check.spec.ts
    └── src/app/
        ├── app.ts / app.html / app.scss / app.config.ts
        ├── core/
        │   ├── gemini/gemini.service.ts        # HTTP call + error mapping
        │   ├── review/prompt.ts                # PROMPT_TEMPLATE (verbatim) + buildPrompt()
        │   ├── review/word-count.ts
        │   ├── review/feedback-parser.ts       # text -> ParsedFeedback
        │   ├── review/review.models.ts         # types, CRITERIA, RATING_LABELS
        │   ├── review/testing/sample-feedback.ts   # fixture (unit + e2e tests)
        │   ├── export/export-markdown.ts       # Markdown report builder
        │   ├── export/file-download.service.ts
        │   ├── state/abstract.store.ts         # signal store: draft, request, result, filter
        │   ├── state/draft-storage.ts          # localStorage load/save
        │   └── testing/test-providers.ts       # shared test helpers (not in the app build)
        ├── shared/                             # icon, relative-time
        └── features/
            ├── header/                         # app-header, title-editor, export-button
            ├── editor/                         # word counter, textarea, status footer, button
            └── feedback/                       # feedback-panel, score-ring, criterion-item
```

`core/review/*` and `core/export/*` are pure function modules (no Angular), easy to unit-test.
Components read/write state through `AbstractStore`.

## 3. Data model / key types

```ts
type Rating = 'met' | 'almost' | 'not';          // UI labels: Met / Almost there / Needs work

type CriterionId = 'length' | 'problem' | 'approach' | 'results'
                 | 'contribution' | 'focus' | 'precision';

interface CriterionFeedback {
  id: CriterionId;
  name: string;           // "Problem and goal", ... (names from the prompt)
  rating: Rating;
  comment?: string;       // Met: the one-line comment
  expected?: string;      // Almost/Not met
  current?: string;
  nextStep?: string;      // shown in the "Suggested next step" call-out
}

type ParsedFeedback =
  | { kind: 'review'; criteria: CriterionFeedback[]; score: number } // score 0-100
  | { kind: 'rejected'; message: string }   // "I can only give feedback on an abstract"
  | { kind: 'unparsed'; raw: string };      // fallback: show raw text, never crash

// The request state and the last successful result are kept apart, so a re-check or an
// error never throws away the feedback that is on screen.
type RequestState =
  | { status: 'idle' } | { status: 'loading' } | { status: 'done' }
  | { status: 'error'; kind: GeminiErrorKind; message: string };

interface ReviewResult { feedback: ParsedFeedback; checkedAt: Date; checkedText: string; }
// isOutdated = checkedText !== current abstract (shown as a hint in the UI)

type GeminiErrorKind = 'auth' | 'rate-limit' | 'network' | 'timeout' | 'server'
                     | 'blocked' | 'empty' | 'unknown';

interface Draft { title: string; abstract: string; }   // persisted in localStorage
```

**Score** (ring): `round(100 × metCount / 7)` — only fully met criteria count.

**Parsing rules** (tolerant): strip markdown (`**`, `#`, leading `- `/`* `), match criterion headers
`<Name>: <Met|Almost met|Not met>` case-insensitively against the 7 known names, collect
`Expected:/Current:/Next step:` lines (or the single comment line for Met) under the current
criterion; the "Overall" section is skipped. The three "Criteria met/almost met/not met" summary
lines fill in ratings for criteria whose section is missing. Short answers without any structure →
`rejected`; structured-but-broken answers → `unparsed`.

## 4. Milestones

Each milestone ends with: tests + lint + type-check green → independent review subagent →
fixes → tick here → commit.

- [x] **M0 — Tooling & clean scaffold.** Remove Angular placeholder template; add `angular-eslint`
  (`npm run lint`), `typecheck` script, `format:check`; global design tokens (colors, font,
  spacing) in `styles.scss`.
  *Tests:* `app.spec.ts` smoke test (app renders).
- [x] **M1 — Review domain core (pure TS).** `PROMPT_TEMPLATE` (verbatim from the PDF),
  `countWords`, `buildPrompt`, `parseFeedback`, `computeScore`, models.
  *Tests:* word counting edge cases; placeholders replaced exactly once and an abstract containing
  `{word_count}` not re-substituted; parser on well-formed, markdown-decorated, missing-section,
  "none" lines, rejection reply, garbage; score math.
- [x] **M2 — Dev proxy & Gemini client.** `proxy.conf.mjs` (header injection, warns when
  `GEMINI_API_KEY` unset); `GeminiService` with `HttpClient` (`withFetch()`) posting to
  `/api/gemini/v1beta/models/gemini-3.5-flash-lite:generateContent`, text extraction from
  `candidates[0].content.parts[].text`, error mapping (400/401/403, 429, network, safety block,
  empty).
  *Tests:* `HttpTestingController` for URL/body and each error path; proxy config unit test
  (header set from env, path rewrite).
- [x] **M3 — State store & persistence.** `AbstractStore` (signals + `computed`): title, abstract,
  word count, request state + last result (with outdated flag), active rating filter, `lastCheckedAt`; save of title +
  abstract to localStorage with "Saved" indicator; guard against double submit and empty abstract;
  only one request in flight (so no stale responses); feedback remembers the text it reviewed.
  *Tests:* store transitions with a fake `GeminiService`; persistence round-trip; corrupted /
  unavailable localStorage handled.
- [x] **M4 — Shell, header and editor panel UI.** Two-column layout; header (logo, inline-editable
  title, discipline `<select>` with disabled options, Export button wired in M6); editor (word
  counter pill turning amber/red above 250/270, textarea, Gemini info strip, saved/last-checked
  footer, primary button with loading state, disabled when empty).
  *Tests:* component tests (typing updates counter, button disabled/loading, title edit commits on
  Enter/blur, Esc cancels, disabled options).
- [x] **M5 — Feedback panel UI.** Empty state, loading state, error state (with retry),
  rejected/unparsed message, score ring (SVG), three filter tiles (toggle, active outline),
  accordion with numbered criteria, rating badges, expanded content (comment, or Expected/Current
  + "Suggested next step"); ARIA (`aria-expanded`, `aria-pressed`).
  *Tests:* component tests per state; filter toggling and renumbering; accordion expand/collapse.
- [x] **M6 — Export.** Export downloads a Markdown report (title, abstract, word count, score,
  criteria) — disabled until there is a review.
  *Tests:* markdown builder unit tests; component test that export triggers a download.
- [x] **M7 — Playwright end-to-end.** `@playwright/test`, dev server via `webServer`, Gemini
  intercepted with `page.route('**/api/gemini/**')` returning a sample answer → asserts tiles,
  filter, accordion, persistence after reload, error path. Optional live test runs only when
  `GEMINI_LIVE=1`.
- [x] **M8 — Deployment.** `frontend/Containerfile` (node build → nginx), nginx template (SPA
  fallback, `/api/gemini/` proxy with key header, `resolver`/SNI for TLS upstream),
  `deployment/compose.yaml`, `Caddyfile`, `.env.example`, README.
  *Tests:* `podman compose up --build`, curl through Caddy, Playwright suite against
  `http://localhost:8080` (`BASE_URL`).

- [x] **M9 — Netlify deployment (continuous).** `netlify.toml` (base `frontend`, build, SPA
  fallback, security headers), Gemini proxy as an edge function (`netlify/edge-functions`, logic
  in `netlify/lib/gemini-proxy.mjs`, same rules as dev proxy/nginx, rate limit 10 per IP and domain per fixed 60 s window,
  35 s upstream timeout);
  auto-deploy on push via Netlify's GitHub integration (one-time UI setup, see README).
  *Tests:* node:test for the proxy logic; `netlify build --offline` and `netlify serve` with the
  Playwright suite (`BASE_URL=http://localhost:8888`).

## 5. Testing strategy (summary)

| Layer | Tool | What |
|---|---|---|
| Pure logic | Vitest (`ng test`) | prompt, word count, parser, score, export builder |
| Services/store | Vitest + TestBed + `HttpTestingController` | HTTP contract, error mapping, state machine, storage |
| Components | Vitest + TestBed (jsdom) | rendering per state, interactions, a11y attributes |
| End to end | Playwright | user flow with mocked Gemini; optional live smoke test |
| Static | angular-eslint, `tsc --noEmit`, Prettier | every milestone |

## 6. Decisions & assumptions

**Decided with the user:**
- Key handling: Angular dev proxy locally, nginx proxy in the image; both add the key header.
- `requirements/` is git-ignored.
- Score = share of criteria rated Met. No "?" button. "Overall" text not displayed.
  Criteria names from the prompt.

**Assumptions:**
- `run_test.py` in the requirements refers to `requirements/prompt_call.py`.
- Word count = whitespace-separated tokens, identical to Python's `str.split()`; the abstract is trimmed before it is put into the prompt.
- The Length rating is taken from the model as the prompt instructs (not overridden in code).
- UI labels: Met → "Met", Almost met → "Almost there", Not met → "Needs work".
- Expanded non-Met item: "Current" as body, "Expected" as secondary text, "Next step" in the
  call-out. Met item: the one-line comment only.
- Export = Markdown file download (behaviour unspecified in the requirements).
- Only title + abstract are persisted (not feedback); "Last checked" is per session.
- No automatic retries; HTTP 429 shows a clear message.
- Font "DM Sans" (Google Fonts); green accent `#1f6f45`; panels stack below ~900 px.
