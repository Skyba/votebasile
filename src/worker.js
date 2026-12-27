import { Refused, ask, forget, listOpen, openSession, prune, sendCode, vote, voterFor } from './voting.js';
import { moderation } from './moderation.js';

const COOKIE = '__Host-session';
const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const cookie = (value, maxAge) => ({ 'Set-Cookie': `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax` });
const sessionToken = (req) => (req.headers.get('Cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

async function human(env, token, ip) {
  if (env.TURNSTILE_SECRET === 'off') return; // local development and tests only, see .dev.vars
  if (!env.TURNSTILE_SECRET) throw new Refused(503, 'Le vote n’est pas encore ouvert.');
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
  });
  if (!(await res.json()).success) throw new Refused(403, 'La vérification anti-robot a échoué. Rechargez la page.');
}

async function handle(req, env, now) {
  const url = new URL(req.url), route = `${req.method} ${url.pathname}`;
  const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
  if (url.hostname.startsWith('www.') || (url.protocol === 'http:' && url.hostname !== 'localhost')) {
    url.hostname = url.hostname.replace(/^www\./, '');
    url.protocol = 'https:';
    return Response.redirect(url, 301);
  }
  if (!url.pathname.startsWith('/api/') && url.pathname !== '/moderation') return env.ASSETS.fetch(req);
  if (!env.SECRET) throw new Refused(503, 'Le vote n’est pas encore ouvert.');
  // Other sites cannot make a visitor's browser write here.
  if (req.method !== 'GET' && req.headers.get('Origin') !== url.origin) throw new Refused(403, 'Origine refusée.');
  if (url.pathname === '/moderation') return moderation(req, env, ip, now);

  const voterId = await voterFor(env, sessionToken(req), now);
  if (route === 'GET /api/questions') return json({ signedIn: voterId !== null, questions: await listOpen(env, voterId, now) });

  const body = req.method === 'POST' ? await req.json().catch(() => null) : {};
  if (!body || typeof body !== 'object') throw new Refused(400, 'Demande incorrecte.');
  if (route === 'POST /api/code') {
    await human(env, body.turnstile, ip);
    await sendCode(env, { email: body.email, ip }, now);
    return json({ ok: true });
  }
  if (route === 'POST /api/session') {
    const { token, maxAge } = await openSession(env, body, now);
    return json({ ok: true }, 200, cookie(token, maxAge));
  }
  if (!['POST /api/votes', 'POST /api/questions', 'DELETE /api/me'].includes(route)) throw new Refused(404, 'Page introuvable.');
  if (voterId === null) throw new Refused(401, 'Confirmez d’abord votre e-mail.');
  if (route === 'POST /api/votes') return json(await vote(env, voterId, body, now));
  if (route === 'POST /api/questions') { await ask(env, voterId, body, now); return json({ ok: true }, 201); }
  await forget(env, voterId);
  return json({ ok: true }, 200, cookie('', 0));
}

export default {
  async fetch(req, env) {
    try {
      return await handle(req, env, Date.now());
    } catch (e) {
      if (e instanceof Refused) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Un problème est survenu. Réessayez dans un instant.' }, 500);
    }
  },
  scheduled: (_event, env) => prune(env, Date.now()),
};
