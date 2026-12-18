# claude.md

The public KahaNest status page. Read README.md first.

- This repository is public. Never commit a secret, a customer's data, a cause, a supplier's or a
  bank's name, or anything from the main repository that is not about this page.
- The page's words follow the main repository's docs/style-guide.md: NZ English, no em dashes,
  plain words. No screen names a supplier (GitHub, Supabase and the rest).
- The page has no script, no cookies and nothing from another host; keep the meta CSP.
- `readStatus()` mirrors public_service_status() (migrations 185 and 187 of kahanest/KahaNest).
  A change there changes this in the same piece of work.
- Run `node --test test/*.test.mjs` before pushing. No dependencies.
- Actions are pinned to a commit.
- A language is published only once it is reviewed: add it to `PUBLISHED_LANGUAGES` then, never
  before. A new fixed word goes into every language in `WORDS` (the test checks the keys).
- One shared workflow builds every environment's site (`.github/workflows/site.yml`): production
  from `publish.yml` here, test from kahanest/status-test (its copy is in `caller/`). A test site
  carries the TEST mark, its line and noindex (`environmentOf()`); never give it a draft language.
