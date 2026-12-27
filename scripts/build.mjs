// Turns content/ into public/index.html. Everything a campaign session edits lives in content/.
import { readFileSync, writeFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const site = JSON.parse(read('content/site.json')), answers = JSON.parse(read('content/answers.json')), articles = JSON.parse(read('content/articles.json'));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

for (const a of answers) {
  for (const key of ['question', 'name', 'city', 'stream', 'length']) if (!a[key]) throw new Error(`content/answers.json: « ${key} » manque`);
  if (!site.streamCustomer) throw new Error('content/site.json: streamCustomer manque');
}
const video = (a) => `https://customer-${site.streamCustomer}.cloudflarestream.com/${a.stream}`;
const chip = '<span class="chip"><span>Question</span><i>›</i><span>Réponse</span></span>';
const cards = answers.map((a) => `<button class="card" data-video="${esc(video(a))}" data-question="${esc(a.question)}">${chip}<span class="txt">${esc(a.question)}<small>${esc(a.name)}, ${esc(a.city)}</small></span><span class="face"><img src="${esc(video(a))}/thumbnails/thumbnail.jpg?time=${Number(a.still ?? 12)}s&height=600" alt="" loading="lazy"><span class="play">▶ ${esc(a.length)}</span></span></button>`).join('\n');

const programme = read('content/programme.md').replace(/<!--[\s\S]*?-->/g, '').trim().split(/^## /m).filter(Boolean)
  .map((part) => { const [title, ...text] = part.trim().split('\n'); return `<article><h3>${esc(title)}</h3><p>${esc(text.join(' ').trim())}</p></article>`; }).join('\n');

const month = (d) => new Date(d).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const arts = articles.map((a) => `<li><a lang="en" href="${esc(a.url)}">${esc(a.title)}</a><span>${month(a.date)}</span></li>`).join('');

const social = Object.entries(site.social).filter(([, url]) => url).map(([name, url]) => `<a href="${esc(url)}">${esc(name)}</a>`).join('');
const slots = {
  ROBOTS: site.launched ? '' : '<meta name="robots" content="noindex">',
  CARDS: cards && `<div class="cards">${cards}</div>`,
  PROGRAMME: programme && `<section><h2>Ce que je défends</h2><div class="programme">${programme}</div></section>`,
  ARTICLES: arts && `<section><h2>Pour aller plus loin</h2><p class="intro">Mes articles sur l’industrie et le numérique en Europe, en anglais.</p><ul class="arts">${arts}</ul></section>`,
  VOLT: site.voltLine && `<span>${esc(site.voltLine)}</span>`,
  SOCIAL: social, TURNSTILE: esc(site.turnstileSiteKey),
};
writeFileSync(new URL('../public/index.html', import.meta.url), read('content/page.html').replace(/\{\{(\w+)\}\}/g, (_, k) => slots[k] ?? ''));
