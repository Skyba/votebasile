# votebasile

Public repo: anything committed here is readable by journalists and opponents, history included. The README explains the voting design.

- **Edit content in `content/`**, then `npm run build`. `site.json`: links, Volt line, launch switch. `answers.json`: `{question, name, city, stream, length, still}` per answered question, where `stream` is the Cloudflare Stream video id and `still` the second used as the still image. `programme.md`: one `## Title` and a paragraph per measure; the section stays hidden while empty. Page text is in `page.html`.
- **Never commit** drafts, strategy, voter data, emails or unapproved questions, on any branch: a pushed branch or pull request is public even if it is never merged. Drafts live in the private repo `Skyba/votebasile-brouillons`, usually open in the same session.
- **Publishing:** only text Basile asked to publish. Branch, edit `content/`, run `npm test` and `npm run build`, open a pull request showing the exact text. Basile merges, and the site redeploys from `main`.
- French on the site, English in code and README. Never invent questions, names or vote counts on the live site.
- `npm test` must pass before any change to `src/` is pushed.
- Secrets: `SECRET` (changing it disconnects everyone and lets people vote again), `TURNSTILE_SECRET`, `MODERATOR_PASSWORD`. They live in 1Password and are sent with `scripts/set-secrets.mjs`; the reference files `.env.op` and `secrets.env.op` are not committed. Without the first two the API answers 503 on purpose.
- `launched: false` in `site.json` keeps search engines out.

## Before the first deploy

Done: the D1 database exists, restricted to the EU, with its schema.

1. votebasile.fr bought and its DNS on Cloudflare; the deploy token given access to that zone; uncomment `routes`.
2. Email Service enabled for the domain; Turnstile widget created, its site key in `content/site.json`.
3. `npm run deploy`, then `scripts/set-secrets.mjs`. Until the secrets are set the API stays closed.
4. `public/mentions-legales.html` and `public/donnees.html` completed and reviewed.
5. Real emails, Turnstile and one Stream video tested on the live hostname, then `launched: true`.
