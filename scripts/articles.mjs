// Copies the latest Substack titles into content/articles.json: `npm run articles`, from the Mac.
// Substack refuses requests from Cloudflare, so the live site cannot read the feed itself.
import { writeFileSync } from 'node:fs';

const FEED = 'https://basilev.substack.com/feed';

export function parseFeed(xml, max = 3) {
  const field = (item, tag) => (item.match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`)) ?? [])[1]?.trim() ?? '';
  return (xml.match(/<item>[\s\S]*?<\/item>/g) ?? []).slice(0, max)
    .map((item) => ({ title: field(item, 'title'), url: field(item, 'link'), date: new Date(field(item, 'pubDate')).toISOString().slice(0, 10) }))
    .filter((a) => a.title && a.url.startsWith('https://'));
}

if (import.meta.main) {
  const res = await fetch(FEED), list = res.ok ? parseFeed(await res.text()) : [];
  if (!list.length) throw new Error(`Feed unreadable (${res.status}), content/articles.json left as it was`);
  writeFileSync(new URL('../content/articles.json', import.meta.url), `${JSON.stringify(list, null, 2)}\n`);
  console.log(list.map((a) => a.title).join('\n'));
}
