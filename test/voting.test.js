import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { identity } from '../src/voting.js';
import { rank } from '../src/rank.js';
import { parseFeed } from '../scripts/articles.mjs';
import worker from '../src/worker.js';

test('a vote needs a confirmed email', async () => {
  const s = setup(), id = s.question();
  assert.equal((await s.call('POST', '/api/votes', { body: { question: id, value: 1 } })).status, 401);
  assert.equal((await s.call('POST', '/api/votes', { body: { question: id, value: 1 }, cookie: '__Host-session=guess' })).status, 401);
  const cookie = await s.signIn('a@b.co');
  assert.equal((await s.call('POST', '/api/votes', { body: { question: id, value: 1 }, cookie })).status, 200);
  assert.equal(s.count('votes'), 1);
});

test('one person has one vote per question, and can change or withdraw it', async () => {
  const s = setup(), id = s.question(), cookie = await s.signIn('jean.dupont@gmail.com');
  const send = (value, c = cookie) => s.call('POST', '/api/votes', { body: { question: id, value }, cookie: c });
  await Promise.all([send(1), send(1), send(1)]);
  assert.equal(s.count('votes'), 1);
  const alias = await s.signIn('JeanDupont+2@googlemail.com');
  await send(-1, alias);
  assert.equal(s.count('votes'), 1);
  assert.equal((await s.call('GET', '/api/questions', { cookie })).data.questions[0].mine, -1);
  await send(0);
  assert.equal(s.count('votes'), 0);
});

test('aliases are merged only where they share an inbox', () => {
  assert.equal(identity('a.b+x@gmail.com'), 'ab@gmail.com');
  assert.equal(identity('a.b+x@orange.fr'), 'a.b@orange.fr');
});

test('a code dies after five wrong guesses, after use, and after ten minutes', async () => {
  const s = setup(), open = (code) => s.call('POST', '/api/session', { body: { email: 'a@b.co', code } });
  await s.call('POST', '/api/code', { body: { email: 'a@b.co' } });
  const code = s.lastCode(), wrong = code === '000000' ? '111111' : '000000';
  await Promise.all(Array.from({ length: 5 }, () => open(wrong)));
  assert.equal((await open(code)).status, 400);

  await s.call('POST', '/api/code', { body: { email: 'a@b.co' } });
  const both = await Promise.all([open(s.lastCode()), open(s.lastCode())]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);

  await s.call('POST', '/api/code', { body: { email: 'a@b.co' } });
  s.env.DB.raw.exec('UPDATE codes SET expires_at = 1');
  assert.equal((await open(s.lastCode())).status, 400);
});

test('codes are limited per address and per connection', async () => {
  const s = setup();
  const byEmail = await Promise.all([1, 2, 3, 4].map((n) => s.call('POST', '/api/code', { body: { email: 'a@b.co' }, ip: `9.9.9.${n}` })));
  assert.equal(byEmail.filter((r) => r.status === 429).length, 1);
  const byIp = [];
  for (let n = 0; n < 11; n++) byIp.push((await s.call('POST', '/api/code', { body: { email: `p${n}@b.co` }, ip: '8.8.8.8' })).status);
  assert.deepEqual([byIp[9], byIp[10]], [200, 429]);
});

test('no address is stored unless the newsletter was accepted', async () => {
  const s = setup();
  await s.signIn('quiet@b.co');
  const dump = () => JSON.stringify(['voters', 'codes', 'sessions', 'hits', 'subscribers'].map((t) => s.env.DB.raw.prepare(`SELECT * FROM ${t}`).all()));
  assert.ok(!dump().includes('quiet'));
  await s.signIn('news@b.co', { news: true, postcode: 'H2X 1Y4', country: 'Canada' });
  assert.ok(!dump().includes('quiet') && dump().includes('news@b.co') && dump().includes('H2X 1Y4'));
});

test('a visitor can delete everything about them', async () => {
  const s = setup(), id = s.question(), cookie = await s.signIn('a@b.co', { news: true });
  await s.call('POST', '/api/votes', { body: { question: id, value: 1 }, cookie });
  await s.call('POST', '/api/questions', { body: { text: 'Une question en attente', name: 'Zoé', city: 'Lyon' }, cookie });
  assert.equal((await s.call('DELETE', '/api/me', { cookie })).status, 200);
  assert.deepEqual(['voters', 'votes', 'sessions', 'subscribers'].map(s.count), [0, 0, 0, 0]);
  assert.equal(s.count('questions'), 1);
});

test('other sites cannot write, and the site stays closed until it is configured', async () => {
  const s = setup(), cookie = await s.signIn('a@b.co');
  assert.equal((await s.call('POST', '/api/votes', { body: { question: s.question(), value: 1 }, cookie, origin: 'https://evil.test' })).status, 403);
  for (const missing of ['SECRET', 'TURNSTILE_SECRET']) assert.equal((await setup({ [missing]: undefined }).call('POST', '/api/code', { body: { email: 'a@b.co' } })).status, 503);
});

test('questions wait for a moderator, and only three a day', async () => {
  const s = setup(), cookie = await s.signIn('a@b.co'), body = { text: 'Pourquoi <b>ce délai</b> ?', name: 'Zoé', city: 'Lyon' };
  const sent = [];
  for (let n = 0; n < 4; n++) sent.push((await s.call('POST', '/api/questions', { body, cookie })).status);
  assert.deepEqual(sent, [201, 201, 201, 429]);
  assert.equal((await s.call('GET', '/api/questions')).data.questions.length, 0);
  assert.equal((await s.call('POST', '/api/votes', { body: { question: 1, value: 1 }, cookie })).status, 404);

  const headers = { Authorization: `Basic ${btoa('m:right')}` };
  const page = await s.call('GET', '/moderation', { headers });
  assert.ok(page.text.includes('&#60;b&#62;') && !page.text.includes('<b>'));
  const form = new FormData(); form.set('id', '1'); form.set('action', 'publier');
  assert.equal((await s.call('POST', '/moderation', { body: form, headers, origin: 'https://evil.test' })).status, 403);
  await s.call('POST', '/moderation', { body: form, headers });
  assert.equal((await s.call('GET', '/api/questions')).data.questions.length, 1);
});

test('guessing the moderator password locks even the right one out', async () => {
  const s = setup(), go = (p) => s.call('GET', '/moderation', { headers: { Authorization: `Basic ${btoa(`m:${p}`)}` } });
  for (let n = 0; n < 10; n++) assert.equal((await go('wrong')).status, 401);
  assert.equal((await go('right')).status, 429);
});

test('small scores are hidden, and a fresh question can pass an old popular one', async () => {
  const s = setup(), id = s.question(), db = s.env.DB.raw, DAY = 86_400_000;
  const add = (n) => { for (let i = 0; i < n; i++) { const v = db.prepare('INSERT INTO voters (email_hash, created_at) VALUES (?, 0)').run(crypto.randomUUID()).lastInsertRowid; db.prepare('INSERT INTO votes VALUES (?, ?, 1)').run(v, id); } };
  add(19); assert.equal((await s.call('GET', '/api/questions')).data.questions[0].score, null);
  add(1); assert.equal((await s.call('GET', '/api/questions')).data.questions[0].score, 20);
  const at = (score, days) => rank({ score, opened_at: -days * DAY }, 0);
  assert.ok(at(15, 0) > at(40, 30));
  assert.equal(at(-50, 3), at(0, 3));
});

test('the nightly job removes what has expired', async () => {
  const s = setup(); await s.signIn('a@b.co');
  s.env.DB.raw.exec('UPDATE sessions SET expires_at = 1; UPDATE hits SET at = 1');
  await worker.scheduled(null, s.env);
  assert.deepEqual(['sessions', 'hits'].map(s.count), [0, 0]);
});

test('the article feed is read safely', () => {
  const item = (t, l) => `<item><title><![CDATA[${t}]]></title><link>${l}</link><pubDate>Sun, 29 Nov 2026 20:12:48 GMT</pubDate></item>`;
  assert.deepEqual(parseFeed(item('Titre', 'https://x.test/p') + item('Mauvais', 'javascript:alert(1)')), [{ title: 'Titre', url: 'https://x.test/p', date: '2026-11-29' }]);
});

test('www and http lead to the one secure address', async () => {
  const { env } = setup();
  for (const from of ['http://votebasile.fr/donnees?a=1', 'https://www.votebasile.fr/donnees?a=1', 'http://www.votebasile.fr/donnees?a=1']) {
    const res = await worker.fetch(new Request(from), env);
    assert.deepEqual([res.status, res.headers.get('Location')], [301, 'https://votebasile.fr/donnees?a=1']);
  }
  assert.equal((await worker.fetch(new Request('http://localhost:8791/'), env)).status, 200);
});
