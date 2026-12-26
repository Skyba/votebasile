# votebasile.fr

The campaign site of Basile Verhulst, candidate for the French National Assembly in the constituency of French citizens living in the United States and Canada. People ask questions, vote on them, and the candidate answers on video.

One Cloudflare Worker, one D1 (SQLite) database, no framework and no runtime dependency. The interesting part is the voting, in [`src/voting.js`](src/voting.js).

## How a vote works

1. Anyone can read. The first vote or question asks for an email address.
2. A six-digit code is sent. It lasts 10 minutes, allows 5 guesses and works once.
3. The browser gets a session cookie (`HttpOnly`, `Secure`, `SameSite=Lax`) for 180 days.
4. Each person has one vote per question, for or against, and can change or withdraw it.

"One person, one vote" is the primary key of the `votes` table, not a check in the code, so parallel requests cannot break it. Checking a code and spending an attempt is a single `UPDATE … RETURNING`, for the same reason.

## What is stored

| Data | Stored as |
|---|---|
| Voter's email | HMAC-SHA-256 with a server secret, never the address |
| Codes, session tokens, IP addresses (for limits) | HMAC-SHA-256, deleted once expired |
| Newsletter email, postcode, country | Plain text, only with explicit consent |

A copy of the database without the secret does not reveal who voted. The operator, who holds the secret, can still check whether a known address voted. This is pseudonymous, not anonymous.

## How questions are ordered

`rank = (max(for − against, 0) + 1) / √(age in days + 2)`

- **Votes fade with age.** On Decide Madrid, early petitions filled the first page and later ones [were hardly seen](https://arxiv.org/pdf/1807.04448).
- **Scores under 20 are hidden**, because early votes [sway later ones](https://pubmed.ncbi.nlm.nih.gov/23929980/).
- **A negative total counts as zero.** Votes against can hold a question back but cannot bury it.

## What it does not protect against

- Someone with many real email addresses can vote many times. Limits (3 codes an hour per address, 10 per connection) and Cloudflare Turnstile make this slower, not impossible.
- It does not check nationality, residence or voter registration. The result shows priorities among visitors. It is not a poll.
- The candidate moderates the questions. Refusals are not published.

Found a hole? Please open a private security advisory on GitHub rather than an issue.

## Run it

```bash
npm install
npm test
```

For the full site, create `.dev.vars` with `SECRET=anything`, `TURNSTILE_SECRET=off` and `MODERATOR_PASSWORD=local`, then `npm run dev`. Emails are not sent locally: wrangler prints them. Example questions: `npx wrangler d1 execute votebasile --local --file scripts/seed-local.sql`. Moderation is at `/moderation`.
