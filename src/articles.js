const FEED = 'https://basilev.substack.com/feed';

export function parseFeed(xml, max = 3) {
  const field = (item, tag) => (item.match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`)) ?? [])[1]?.trim() ?? '';
  return (xml.match(/<item>[\s\S]*?<\/item>/g) ?? []).slice(0, max)
    .map((item) => ({ title: field(item, 'title'), url: field(item, 'link'), date: new Date(field(item, 'pubDate')).toISOString().slice(0, 10) }))
    .filter((a) => a.title && a.url.startsWith('https://'));
}

export async function articles() {
  const res = await fetch(FEED, { signal: AbortSignal.timeout(5000), cf: { cacheTtl: 3600, cacheEverything: true } }).catch(() => ({ ok: false }));
  // A failed read is never cached, or one bad minute would hide the articles for an hour.
  if (!res.ok) return Response.json([], { headers: { 'Cache-Control': 'no-store' } });
  return Response.json(parseFeed(await res.text()), { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
