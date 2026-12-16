// README 21.018 (V3.06): the repository is PUBLIC. This test reads every tracked text file and fails if it finds
// something shaped like a live key, a private key or an access token. It runs with every `npm test`, so a secret
// that slips into a commit is caught before the push. Placeholders such as sk_live_XXXX or "your-key-here" are fine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(new URL('../../', import.meta.url).pathname);

const listTrackedFiles = () => {
  try {
    return execFileSync('git', ['-C', repoRoot, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
      .split('\0').filter(Boolean);
  } catch {
    return null; // not a git checkout (for example inside a Docker build): nothing to scan
  }
};

const SKIP = /\.(png|jpe?g|gif|webp|ico|mp3|mp4|wav|ogg|woff2?|ttf|eot|zip|gz|sqlite3?|db|jar|pdf|psd)$/i;
const SKIP_DIRS = /(^|\/)(node_modules|dist|vendor)\//;

const PATTERNS = [
  ['Stripe live secret key', /\b(sk|rk)_live_[0-9a-zA-Z]{20,}/],
  ['Stripe webhook secret', /\bwhsec_[0-9a-zA-Z]{24,}/],
  ['private key block', /-----BEGIN (RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{36}\b|\bgithub_pat_[0-9A-Za-z_]{60,}/],
  ['Slack token', /\bxox[abpr]-[0-9A-Za-z-]{20,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['OpenAI or Anthropic key', /\bsk-(ant-)?[A-Za-z0-9_-]{40,}/],
  ['Android signing key file', null],
];

test('no live keys, private keys or tokens in tracked files', { skip: listTrackedFiles() === null }, () => {
  const findings = [];
  for (const file of listTrackedFiles()) {
    if (/\.(jks|keystore|p12|pfx|pem|key)$/i.test(file)) {
      findings.push(`${file}: Android signing key file`);
      continue;
    }
    if (SKIP.test(file) || SKIP_DIRS.test(file)) continue;
    const full = path.join(repoRoot, file);
    let text;
    try {
      if (statSync(full).size > 5 * 1024 * 1024) continue;
      text = readFileSync(full, 'utf8');
    } catch { continue; }
    if (text.includes('\0')) continue; // binary
    for (const [name, pattern] of PATTERNS) {
      if (!pattern) continue;
      const match = text.match(pattern);
      if (match && !/X{6,}|x{6,}|0{12,}|example|placeholder/i.test(match[0])) findings.push(`${file}: ${name}`);
    }
  }
  assert.deepEqual(findings, [], `possible secrets found (never commit them; rotate any that were real):\n${findings.join('\n')}`);
});
