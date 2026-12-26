import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../src/worker.js';

const schema = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');

// The part of the D1 interface this project uses, on Node's own SQLite.
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  const prepare = (sql) => {
    const st = db.prepare(sql);
    const bound = (args) => ({ first: async () => st.get(...args) ?? null, all: async () => ({ results: st.all(...args) }), run: async () => st.run(...args) });
    return { bind: (...args) => bound(args), ...bound([]) };
  };
  return { prepare, batch: async (list) => { for (const s of list) await s.run(); }, raw: db };
}

export const ORIGIN = 'https://votebasile.test';
export function setup(extra = {}) {
  const mails = [];
  const env = { SECRET: 'test-secret', TURNSTILE_SECRET: 'off', MODERATOR_PASSWORD: 'right', MAIL_FROM: 'a@votebasile.test', DB: d1(), EMAIL: { send: async (m) => mails.push(m) }, ASSETS: { fetch: async () => new Response('page') }, ...extra };
  const call = async (method, path, { body, cookie, ip = '1.1.1.1', origin = ORIGIN, headers = {} } = {}) => {
    const res = await worker.fetch(new Request(ORIGIN + path, { method, headers: { Origin: origin, 'CF-Connecting-IP': ip, ...(cookie && { Cookie: cookie }), ...headers }, body: body instanceof FormData ? body : body && JSON.stringify(body) }), env);
    return { status: res.status, headers: res.headers, data: await res.clone().json().catch(() => null), text: await res.text() };
  };
  const lastCode = () => mails.at(-1).text.match(/\d{6}/)[0];
  const signIn = async (email, more = {}, ip = email) => {
    await call('POST', '/api/code', { body: { email }, ip });
    const res = await call('POST', '/api/session', { body: { email, code: lastCode(), ...more }, ip });
    return res.headers.get('Set-Cookie').split(';')[0];
  };
  const question = (text = 'Une question', status = 'open', opened = Date.now()) => Number(env.DB.raw.prepare("INSERT INTO questions (text, name, city, status, created_at, opened_at) VALUES (?, 'A', 'B', ?, 0, ?)").run(text, status, opened).lastInsertRowid);
  const count = (table) => env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  return { env, mails, call, lastCode, signIn, question, count };
}
