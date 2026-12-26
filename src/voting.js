import { hmac, randomCode, randomToken } from './crypto.js';
import { rank, publicScore } from './rank.js';

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const CODE_TTL = 10 * MINUTE, SESSION_TTL = 180 * DAY, MAX_ATTEMPTS = 5;
export const CONSENT = 'J’accepte de recevoir les nouvelles de la campagne de Basile Verhulst. Je peux me désinscrire à tout moment.';

export class Refused extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const cleanEmail = (raw) => {
  const email = String(raw ?? '').trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Refused(400, 'Cette adresse e-mail semble incorrecte.');
  return email;
};

// name+1@ and name+2@ reach one inbox, and Gmail ignores dots: count them as one person.
export const identity = (email) => {
  let [local, domain] = email.split('@');
  local = local.split('+')[0];
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replaceAll('.', '');
  return `${local}@${domain}`;
};
const emailHash = (env, email) => hmac(env.SECRET, `email:${identity(email)}`);

const cleanText = (raw, min, max, message) => {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (text.length < min || text.length > max) throw new Refused(400, message);
  return text;
};

// Records the attempt first, then counts, so parallel requests cannot slip under the limit.
export async function limit(env, key, max, windowMs, now) {
  const hashed = await hmac(env.SECRET, `hit:${key}`);
  await env.DB.prepare('INSERT INTO hits (key, at) VALUES (?, ?)').bind(hashed, now).run();
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM hits WHERE key = ? AND at > ?').bind(hashed, now - windowMs).first();
  if (n > max) throw new Refused(429, 'Trop d’essais. Réessayez plus tard.');
}

export async function sendCode(env, { email: raw, ip }, now) {
  const email = cleanEmail(raw);
  await limit(env, `code-ip:${ip}`, 10, HOUR, now);
  await limit(env, `code-email:${identity(email)}`, 3, HOUR, now);
  const hash = await emailHash(env, email), code = randomCode();
  await env.DB.prepare(`INSERT INTO codes (email_hash, code_hash, attempts, expires_at) VALUES (?, ?, 0, ?)
    ON CONFLICT(email_hash) DO UPDATE SET code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at`)
    .bind(hash, await hmac(env.SECRET, `code:${hash}:${code}`), now + CODE_TTL).run();
  await env.EMAIL.send({
    to: email,
    from: { email: env.MAIL_FROM, name: 'Basile à l’Assemblée' },
    subject: `${code} est votre code`,
    text: `Votre code : ${code}\n\nIl est valable 10 minutes. Si vous n’avez rien demandé, ignorez ce message.`,
  });
}

export async function openSession(env, { email: raw, code, news, postcode, country }, now) {
  const email = cleanEmail(raw), hash = await emailHash(env, email);
  const wrong = new Refused(400, 'Ce code est faux ou expiré.');
  // One statement both checks and spends an attempt, so guesses cannot race each other.
  const row = await env.DB.prepare('UPDATE codes SET attempts = attempts + 1 WHERE email_hash = ? AND attempts < ? AND expires_at > ? RETURNING code_hash')
    .bind(hash, MAX_ATTEMPTS, now).first();
  const given = await hmac(env.SECRET, `code:${hash}:${String(code ?? '').trim()}`);
  if (!row || row.code_hash !== given) throw wrong;
  // Deleting returns a row once only: a code opens one session.
  if (!await env.DB.prepare('DELETE FROM codes WHERE email_hash = ? AND code_hash = ? RETURNING email_hash').bind(hash, given).first()) throw wrong;

  const voter = await env.DB.prepare('INSERT INTO voters (email_hash, created_at) VALUES (?, ?) ON CONFLICT(email_hash) DO UPDATE SET email_hash = excluded.email_hash RETURNING id')
    .bind(hash, now).first();
  const token = randomToken();
  await env.DB.prepare('INSERT INTO sessions (token_hash, voter_id, expires_at) VALUES (?, ?, ?)').bind(await hmac(env.SECRET, `session:${token}`), voter.id, now + SESSION_TTL).run();
  if (news === true) {
    await env.DB.prepare(`INSERT INTO subscribers (voter_id, email, postcode, country, consent_text, consented_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(voter_id) DO UPDATE SET email = excluded.email, consent_text = excluded.consent_text, consented_at = excluded.consented_at,
        postcode = CASE excluded.postcode WHEN '' THEN postcode ELSE excluded.postcode END,
        country = CASE excluded.country WHEN '' THEN country ELSE excluded.country END`)
      .bind(voter.id, email, String(postcode ?? '').trim().slice(0, 12), String(country ?? '').slice(0, 20), CONSENT, now).run();
  }
  return { token, maxAge: SESSION_TTL / 1000 };
}

export async function voterFor(env, token, now) {
  if (!token) return null;
  const row = await env.DB.prepare('SELECT voter_id FROM sessions WHERE token_hash = ? AND expires_at > ?').bind(await hmac(env.SECRET, `session:${token}`), now).first();
  return row?.voter_id ?? null;
}

export async function listOpen(env, voterId, now) {
  const { results } = await env.DB.prepare(`SELECT q.id, q.text, q.name, q.city, q.opened_at,
      COALESCE((SELECT SUM(value) FROM votes WHERE question_id = q.id), 0) AS score,
      COALESCE((SELECT value FROM votes WHERE question_id = q.id AND voter_id = ?), 0) AS mine
    FROM questions q WHERE q.status = 'open'`).bind(voterId ?? 0).all();
  return results.sort((a, b) => rank(b, now) - rank(a, now) || b.id - a.id)
    .map(({ id, text, name, city, score, mine }) => ({ id, text, name, city, mine, score: publicScore(score) }));
}

export async function vote(env, voterId, { question, value }, now) {
  if (!Number.isInteger(question) || ![-1, 0, 1].includes(value)) throw new Refused(400, 'Vote incorrect.');
  await limit(env, `vote:${voterId}`, 120, HOUR, now);
  if (!await env.DB.prepare("SELECT id FROM questions WHERE id = ? AND status = 'open'").bind(question).first()) throw new Refused(404, 'Cette question n’est plus ouverte au vote.');
  if (value === 0) await env.DB.prepare('DELETE FROM votes WHERE voter_id = ? AND question_id = ?').bind(voterId, question).run();
  else await env.DB.prepare('INSERT INTO votes (voter_id, question_id, value) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET value = excluded.value').bind(voterId, question, value).run();
  const { score } = await env.DB.prepare('SELECT COALESCE(SUM(value), 0) AS score FROM votes WHERE question_id = ?').bind(question).first();
  return { mine: value, score: publicScore(score) };
}

export async function ask(env, voterId, body, now) {
  const text = cleanText(body.text, 10, 280, 'Votre question doit faire entre 10 et 280 caractères.');
  const name = cleanText(body.name, 2, 40, 'Indiquez un prénom ou un pseudo.');
  const city = cleanText(body.city, 2, 60, 'Indiquez votre ville.');
  await limit(env, `ask:${voterId}`, 3, DAY, now);
  await env.DB.prepare('INSERT INTO questions (voter_id, text, name, city, created_at) VALUES (?, ?, ?, ?, ?)').bind(voterId, text, name, city, now).run();
}

// Votes, sessions and the newsletter entry go with the voter. Published questions stay, unlinked.
export const forget = (env, voterId) => env.DB.batch([
  env.DB.prepare("DELETE FROM questions WHERE voter_id = ? AND status = 'pending'").bind(voterId),
  env.DB.prepare('DELETE FROM voters WHERE id = ?').bind(voterId),
]);

export const prune = (env, now) => env.DB.batch([
  env.DB.prepare('DELETE FROM codes WHERE expires_at < ?').bind(now),
  env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
  env.DB.prepare('DELETE FROM hits WHERE at < ?').bind(now - DAY),
]);
