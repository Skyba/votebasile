# votebasile

Public repo: anything committed here is readable by journalists and opponents, history included. The README explains the voting design.

- **Edit content in `content/`**, then `npm run build`. `site.json`: links, Volt line, launch switch. `answers.json`: `{question, name, city, stream, length, still}` per answered question, where `stream` is the Cloudflare Stream video id and `still` the second used as the still image. `programme.md`: one `## Title` and a paragraph per measure; the section stays hidden while empty. `articles.json`: latest Substack titles, refreshed with `npm run articles` after publishing one. Page text is in `page.html`.
- **Never commit** drafts, strategy, voter data, emails or unapproved questions, on any branch: a pushed branch or pull request is public even if it is never merged. Drafts live in the private repo `Skyba/votebasile-brouillons`, usually open in the same session.
- **Publishing:** only text Basile asked to publish. Branch, edit `content/`, run `npm test` and `npm run build`, open a pull request showing the exact text. Basile merges, and the site redeploys from `main`.
- French on the site, English in code and README. Never invent questions, names or vote counts on the live site.
- `npm test` must pass before any change to `src/` is pushed.
- Secrets: `SECRET` (changing it disconnects everyone and lets people vote again), `TURNSTILE_SECRET`, `MODERATOR_PASSWORD`. They live in 1Password and are sent with `scripts/set-secrets.mjs`; the reference files `.env.op` and `secrets.env.op` are not committed. Without the first two the API answers 503 on purpose.
- `launched: false` in `site.json` keeps search engines out.

## Deployment

Merging to `main` deploys: Cloudflare Workers Builds runs `npm test && npm run build`, then `wrangler deploy`. Other branches are not built, because a preview would use the real database. Database migrations are not automatic: `wrangler d1 migrations apply votebasile --remote`, from the Mac. The database is restricted to the EU.

## Before launch

1. votebasile.fr active on Cloudflare (name servers changed on 27 December 2026).
2. Email Sending enabled for votebasile.fr. The account's daily quota is 200 emails: request more before any public announcement.
3. Turnstile: site key in `content/site.json`, secret in 1Password, then `scripts/set-secrets.mjs`. Until the secrets are set the API stays closed.
4. `public/mentions-legales.html` and `public/donnees.html` completed and reviewed.
5. Real emails, Turnstile and one Stream video tested on the live hostname, then `launched: true`.
