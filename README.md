# ThesisCheck — Academic Abstract Assistant

An Angular app that gives structured feedback on HCI paper abstracts. The abstract is checked by
Google Gemini (`gemini-3.5-flash-lite`) against seven criteria from a fixed prompt: Length,
Problem and goal, Approach, Results, Contribution, Focus, Self-contained and precise.

- Type or paste an abstract, click **Check my abstract** (or press Ctrl/Cmd+Enter).
- The right panel shows a score (share of criteria met), Met / Almost there / Needs work tiles
  that filter the list, and one card per criterion with a suggested next step.
- Title and abstract are saved in the browser (localStorage). **Export** downloads the latest
  review as Markdown.

See [PLAN.md](PLAN.md) for architecture, decisions and milestones.

## How the API key is handled

The browser never sees the Gemini API key. The app calls the same-origin path
`/api/gemini/v1beta/models/gemini-3.5-flash-lite:generateContent`; a proxy adds the
`x-goog-api-key` header from the environment variable `GEMINI_API_KEY` and forwards the request
to Google:

| Environment | Proxy | Config |
|---|---|---|
| Development | Angular dev server | [frontend/proxy.conf.mjs](frontend/proxy.conf.mjs) |
| Podman | nginx in the app image (behind Caddy) | [frontend/nginx/default.conf.template](frontend/nginx/default.conf.template) |

Both only forward same-origin JSON `POST`s to that one endpoint and strip cookies and other
browser headers. The key is never written to the repository or baked into the image.

## Development

Requirements: Node.js 24, npm.

```powershell
cd frontend
npm ci
$env:GEMINI_API_KEY = "<your key>"
npm start
```

Open http://localhost:4200. Without `GEMINI_API_KEY` the app runs, but every review fails with an
authentication error.

## Tests and checks

```powershell
cd frontend
npm test              # unit/component tests (Vitest) + proxy config tests (node:test)
npm run lint          # angular-eslint
npm run typecheck     # app, specs and e2e
npm run format:check  # Prettier
npm run test:coverage # unit tests with coverage report (frontend/coverage/)
```

End-to-end tests (Playwright; Gemini is mocked, so no key is needed):

```powershell
npx playwright install chromium   # once
npm run e2e                       # starts its own dev server on port 4321
```

- `$env:BASE_URL = "http://localhost:8080"; npm run e2e` runs the suite against the podman
  deployment instead (`Remove-Item Env:BASE_URL` afterwards to go back to the dev server).
- `$env:GEMINI_LIVE = "1"` additionally runs one test against the real Gemini API (the server
  must have `GEMINI_API_KEY`).

## Deployment with podman

[deployment/compose.yaml](deployment/compose.yaml) builds the app image
([frontend/Containerfile](frontend/Containerfile): Angular build → unprivileged nginx) and puts
Caddy in front of it. `podman compose` needs a compose provider (docker-compose or
podman-compose), and the image build needs network access (npm packages, Google Fonts CSS).

```powershell
cd deployment
$env:GEMINI_API_KEY = "<your key>"   # or: Copy-Item .env.example .env, then fill it in
podman compose up --build -d
```

The app is then available at http://localhost:8080 (change with `HOST_PORT`). The app container
refuses to start without `GEMINI_API_KEY`.

For HTTPS, replace `:80` in [deployment/Caddyfile](deployment/Caddyfile) with your domain,
publish ports 80 and 443 instead of `HOST_PORT` (commented out in `compose.yaml`) and enable the
HSTS header there.

```powershell
podman compose logs -f    # logs
podman compose down       # stop
```

Check a running deployment (app served, Gemini proxy rules, rate limit):

```powershell
node smoke-test.mjs http://localhost:8080
```

## Known limitations

- Feedback is not persisted; only title and abstract survive a reload.
- Only "HCI - Computer Science" is available; the other disciplines are placeholders.
- The parser tolerates common formatting drift of the model; if an answer cannot be structured,
  the raw answer is shown instead.
- The app has no login. On a public deployment anyone can trigger reviews and spend the key's
  Gemini quota; nginx limits this to 10 requests per minute per client IP (burst 5). Put
  authentication in front (e.g. `basic_auth` in Caddy) if the app is reachable from the internet.
- The key is an environment variable of the app container, so it is visible to anyone who can run
  `podman inspect` on the host (consider `podman secret` for shared hosts).
- Gemini's own quota errors (HTTP 429) are shown to the user as a "request limit" message.
