import { hmac, sameSecret } from './crypto.js';
import { limit, Refused } from './voting.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const HOUR = 3_600_000;
const NEXT = { publier: 'open', refuser: 'refused', repondu: 'answered' };

export async function moderation(req, env, ip, now) {
  const [, given = ''] = (req.headers.get('Authorization') ?? '').split('Basic ');
  let password = '';
  try { password = atob(given).split(':').slice(1).join(':'); } catch { /* treated as a wrong password */ }
  const locked = async () => (await env.DB.prepare('SELECT COUNT(*) AS n FROM hits WHERE key = ? AND at > ?').bind(await hmac(env.SECRET, `hit:moderation:${ip}`), now - HOUR).first()).n >= 10;
  // The lock comes before the comparison, or guessing would still reveal the right password.
  if (given && await locked()) throw new Refused(429, 'Trop d’essais. Réessayez dans une heure.');
  if (!env.MODERATOR_PASSWORD || !await sameSecret(env.SECRET, password, env.MODERATOR_PASSWORD)) {
    if (given) await limit(env, `moderation:${ip}`, 10, HOUR, now);
    return new Response('Accès réservé.', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="moderation", charset="UTF-8"' } });
  }
  if (req.method === 'POST') {
    const form = await req.formData(), status = NEXT[form.get('action')];
    if (!status) throw new Refused(400, 'Action inconnue.');
    await env.DB.prepare('UPDATE questions SET status = ?, opened_at = CASE WHEN ? = \'open\' THEN COALESCE(opened_at, ?) ELSE opened_at END WHERE id = ?')
      .bind(status, status, now, Number(form.get('id'))).run();
    return new Response(null, { status: 303, headers: { Location: '/moderation' } });
  }
  const { results } = await env.DB.prepare(`SELECT q.id, q.text, q.name, q.city, q.status,
      (SELECT COUNT(*) FROM votes WHERE question_id = q.id AND value = 1) AS up, (SELECT COUNT(*) FROM votes WHERE question_id = q.id AND value = -1) AS down
    FROM questions q WHERE q.status IN ('pending', 'open') ORDER BY q.status DESC, up - down DESC, q.id`).all();
  const button = (action, label) => `<button name="action" value="${action}">${label}</button>`;
  const row = (q) => `<li><p>${esc(q.text)}</p><small>${esc(q.name)}, ${esc(q.city)}${q.status === 'open' ? ` · ${q.up} pour, ${q.down} contre` : ''}</small>
    <form method="post"><input type="hidden" name="id" value="${q.id}">${q.status === 'pending' ? button('publier', 'Publier') + button('refuser', 'Refuser') : button('repondu', 'Répondu') + button('refuser', 'Retirer')}</form></li>`;
  const list = (status, empty) => results.filter((q) => q.status === status).map(row).join('') || `<li>${empty}</li>`;
  return new Response(`<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Modération</title>
<style>body{font:17px/1.5 system-ui;max-width:680px;margin:0 auto;padding:24px;color:#16294a}ul{list-style:none;padding:0}li{border-top:1px solid #cbd8e8;padding:16px 0}p{margin:0;font-weight:600}form{display:flex;gap:10px;margin-top:10px}button{font:inherit;min-height:44px;padding:8px 18px;border:1px solid #cbd8e8;border-radius:10px;background:#fff}</style>
<h1>À relire</h1><ul>${list('pending', 'Rien à relire.')}</ul><h1>En ligne</h1><ul>${list('open', 'Aucune question en ligne.')}</ul></html>`,
  { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" } });
}
