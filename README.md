# KahaNest service status

The public page at [status.kahanest.com](https://status.kahanest.com): whether each part of
KahaNest is working normally, planned maintenance and the last 90 days.

Test has its own copy at [status.test.kahanest.com](https://status.test.kahanest.com), marked TEST
and not indexed, published from the public repository kahanest/status-test (Stuart, 18 Dec 2026).
Both are built by the same shared workflow, `.github/workflows/site.yml`, from this repository's
code: production calls it from `publish.yml`, test from its own `publish.yml` (a copy is kept in
`caller/`). So test always runs what production runs.

It is made every 5 minutes by `.github/workflows/publish.yml` from what the KahaNest database's
`public_service_status()` answers to anyone (migrations 185 and 187 in the main repository), read
with the production publishable key. That key is public by design: the app ships it too, and it
opens only what anyone may call. The page lives here, on GitHub Pages, so that it stays up when
the app's hosting or database does not (docs/service-status.md section 10 in the main repository).

## What it holds

Only the page's code and words, its fonts and styles. No app code, no secret and nothing about a
customer: the answer it reads has each part's level and fixed words, planned windows and 90 days
of history, never a cause, a supplier, a bank or a count of people.

## How it works

- `src/status.mjs` checks the answer field by field and draws `index.html`, `status.json` and
  `feed.xml` (Atom). Pure, no dependency.
- `src/read.mjs` does one run: reads the database once and the last published `status.json` back
  as the previous state, then writes the site and says whether to deploy.
- One failed read keeps the last status. Two in a row, or none ever, and the page says "We can't
  check right now" and shows every part as Slow (when unsure, Slow).
- It deploys only when something changed, a failed read needs recording, or the last deploy is
  30 minutes old, so the "Last updated" time stays fresh.
- A weekly commit of `keep-alive.txt` keeps the schedule running.

The page has no script, no cookies and nothing from another host. Light or dark follows the
device. Times are New Zealand time.

## Languages

English is at `/`. The page's fixed words are kept per language in `WORDS` (`src/status.mjs`), and
a line our team wrote is shown as written, in English, marked `lang="en-NZ"`. French (`WORDS.fr`,
France style, `1er déc.`, 24-hour times, a narrow space before `:`) is Claude's unreviewed draft
(journey J47 in the main repository): it is drawn and tested, but written to the site at `/fr/`
only once `PUBLISHED_LANGUAGES` names it, after the accredited translator's review. Neither
site, production or test, ever shows a draft language.

## Checks

```sh
node --test test/*.test.mjs
```

## Set-up (once, by the account owner)

1. Settings, Pages: Source **GitHub Actions**.
2. Settings, Pages: Custom domain `status.kahanest.com`, then Enforce HTTPS once the certificate
   is issued.
3. DNS at the registrar: a CNAME record `status` pointing to `kahanest.github.io`.
4. Account settings, Pages: verify `kahanest.com` (a TXT record), so no one else can use the
   domain on GitHub Pages.

## Fonts

Rubik and Nunito Sans, under the SIL Open Font License (`assets/fonts/OFL-*.txt`).

## Icon

`assets/favicon.svg` is the status page's icon: the standard Night tile with an open Kiwi ring for
the dot (14 Dec 2026, one standard icon everywhere). It is drawn
by `scripts/environment-icons.mjs` in kahanest/KahaNest (`faviconSvg('status', 'production')`);
change it there and copy it here, never by hand.
