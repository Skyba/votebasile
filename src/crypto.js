const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));

// Six digits without modulo bias: redraw values above the largest multiple of a million.
export function randomCode() {
  const draw = new Uint32Array(1);
  do crypto.getRandomValues(draw); while (draw[0] >= 4_294_000_000);
  return String(draw[0] % 1_000_000).padStart(6, '0');
}

// Compares fixed-length HMACs, so timing reveals nothing about either input.
export async function sameSecret(secret, a, b) {
  const [x, y] = await Promise.all([hmac(secret, a), hmac(secret, b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}
