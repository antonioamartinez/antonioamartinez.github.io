# antonioamartinez.github.io

Source for my resume site at https://antonioamartinez.github.io/.

The site is one hand-written `index.html` with its CSS and JavaScript inline, plus `resume.pdf` and `link-preview.png` (the Open Graph image). There is no build step. GitHub Pages publishes whatever is on `main`.

Other files served with the site:

- `404.html`, which Pages shows for any unknown path
- `robots.txt` and `sitemap.xml`
- `_config.yml`, which keeps the files below off the live site (Pages still runs Jekyll on this repo)

## Checks

Everything else in the repo is test tooling. CI (`.github/workflows/ci.yml`) runs it on every pull request and every push to `main`.

```
npm ci
npm run lint                          # html-validate on index.html and 404.html
npx playwright install chromium       # once
npm test                              # Playwright, desktop and Pixel 7 viewports
npm run test:links                    # live check that the GitHub links resolve
npm run test:tally-count              # live check that the tally card's test count matches tally's README
npm run serve                         # the same static server the tests use, on port 4173
```

The Playwright tests in `tests/site.spec.mjs` cover:

- smoke: the page loads with no script errors or failed requests, the PDF and preview image are served, the page still works with Google Fonts blocked and on a throttled slow connection, and there is no sideways scroll on a phone
- the MVVM demo: command enabling, receive, an over-issue error, validation and the low-stock badge
- `robots.txt`, `sitemap.xml`, the canonical URL and the JSON-LD block, including that every school, skill and the job title in it also appear on the page
- axe (WCAG 2.1 A and AA) on the home page in light and dark mode, the 404 page, and the demo's error state

The GitHub link check makes live requests to github.com, so it is left out of `npm test` and the PR checks. `.github/workflows/links.yml` runs it every Monday and from the Actions tab on demand. LinkedIn blocks automated requests, so it is skipped.

The tally card quotes tally's integration test count, and that number changes in the tally repo. `tests/tally-count.mjs` compares it with tally's README on `main`. `.github/workflows/tally-count.yml` runs it on every pull request and push to `main`, and every day, so a failed daily run usually means the card needs updating. It also fails if tally's README can't be fetched or no longer has exactly one "<n> integration tests" figure.

`tests/serve.mjs` answers unknown paths with `404.html` and a 404 status, the way Pages does.

## Rolling back a bad deploy

Pages redeploys from `main` on every push, so a rollback is a revert:

```
git revert <bad commit>
git push origin main
```

For a merged pull request, the Revert button on the PR does the same thing. The "pages build and deployment" run under Actions shows when the old version is live again, usually within a couple of minutes.
