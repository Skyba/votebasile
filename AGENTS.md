# votebasile

Public repo: anything committed here is readable by journalists and opponents, history included. The README explains the voting design.

- **Edit content in `content/`**, then `npm run build`. `site.json`: links, Volt line, launch switch. `answers.json`: `{question, name, city, stream, length, still}` per answered question, where `stream` is the Cloudflare Stream video id and `still` the second used as the still image. `programme.md`: one `## Title` and a paragraph per measure; the section stays hidden while empty. Page text is in `page.html`.
- **Never commit** drafts, strategy, voter data, emails or unapproved questions. Drafts live outside this repo. `drafts/` is ignored as a safety net.
- French on the site, English in code and README. Never invent questions, names or vote counts on the live site.
- `npm test` must pass before any change to `src/` is pushed.
- Secrets, set with `wrangler secret put`: `SECRET` (changing it disconnects everyone and lets people vote again), `TURNSTILE_SECRET`, `MODERATOR_PASSWORD`. Without the first two the API answers 503 on purpose.
- `launched: false` in `site.json` keeps search engines out.

## Before the first deploy

1. votebasile.fr bought and its DNS on Cloudflare; uncomment `routes`.
2. `wrangler d1 create votebasile`, put the id in `wrangler.jsonc`, apply migrations with `--remote`.
3. Turnstile site key in `site.json`; secrets set; Email Service enabled for the domain.
4. `public/mentions-legales.html` and `public/donnees.html` completed and reviewed.
5. Decision on the `launched` switch.
