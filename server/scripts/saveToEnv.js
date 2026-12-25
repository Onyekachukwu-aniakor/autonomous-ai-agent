import { readFileSync, writeFileSync } from 'node:fs';

const ENV_FILE = new URL('../.env', import.meta.url);

// Replaces one line of server/.env, or adds it.
export function saveToEnv(name, value) {
  const line = `${name}=${value}`;
  const text = readFileSync(ENV_FILE, 'utf8');
  const pattern = new RegExp(`^${name}=.*$`, 'm');
  writeFileSync(ENV_FILE, pattern.test(text) ? text.replace(pattern, () => line) : `${text.trimEnd()}\n${line}\n`);
}
