// Sends the Worker's secrets without printing them.
// op run --env-file=.env.op --env-file=secrets.env.op -- node scripts/set-secrets.mjs
import { spawnSync } from 'node:child_process';

const names = ['SECRET', 'MODERATOR_PASSWORD', 'TURNSTILE_SECRET'];
const missing = names.filter((n) => !process.env[n] || ['off', 'REPLACE_ME'].includes(process.env[n]));
if (missing.length) { console.error(`Missing: ${missing.join(', ')}`); process.exit(1); }
const input = JSON.stringify(Object.fromEntries(names.map((n) => [n, process.env[n]])));
process.exit(spawnSync('npx', ['wrangler', 'secret', 'bulk'], { input, stdio: ['pipe', 'inherit', 'inherit'] }).status ?? 1);
