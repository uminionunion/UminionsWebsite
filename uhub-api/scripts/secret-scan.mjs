// README 22.008 (Quest 70, 2026-12-16): looks for keys, passwords and tokens in this PUBLIC repository.
//   node scripts/secret-scan.mjs            every tracked file, built bundles (dist/) included: anything in the browser's code is public
//   node scripts/secret-scan.mjs --history  every change ever committed, on every branch (deleted files stay readable in the history)
// It prints WHERE something was found (commit, file, kind) and NEVER the value itself, so its output is safe to paste or keep.
// Exit code 1 when a "sure" finding exists. "Check by hand" lines are shapes that are often harmless (a test password, a
// placeholder) and are listed for a person to look at.
// Used by tests/v306-secret-scan.test.mjs (files) and .github/workflows/secret-scan.yml (files + history, on every push).
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const repoRoot = path.resolve(new URL('../../', import.meta.url).pathname);

export const SURE = [
  ['Stripe live secret key', /\b(sk|rk)_live_[0-9a-zA-Z]{20,}/],
  ['Stripe webhook secret', /\bwhsec_[0-9a-zA-Z]{24,}/],
  ['private key block', /-----BEGIN (RSA |EC |OPENSSH |DSA |ENCRYPTED |PGP )?PRIVATE KEY( BLOCK)?-----/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{36}\b|\bgithub_pat_[0-9A-Za-z_]{60,}/],
  ['Slack token', /\bxox[abpr]-[0-9A-Za-z-]{20,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['OpenAI or Anthropic key', /\bsk-(ant-)?[A-Za-z0-9_-]{40,}/],
  ['SendGrid / Mailgun key', /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b|\bkey-[0-9a-f]{32}\b/],
  ['Twilio key', /\bSK[0-9a-fA-F]{32}\b/],
  ['WooCommerce REST key', /\b(ck|cs)_[0-9a-f]{40}\b/],
];
// Shapes worth a look by a person: a value written right after a secret-sounding name.
export const CHECK = [
  ['secret-looking setting', /\b(JWT_SECRET|SECRET_KEY|API_KEY|AUTH_KEY|ACCESS_TOKEN|DB_PASSWORD|MYSQL_ROOT_PASSWORD|MYSQL_PASSWORD|WORDPRESS_DB_PASSWORD|WOOCOMMERCE_[A-Z_]*SECRET|STRIPE_[A-Z_]*KEY)\s*[:=]\s*['"]?(?!\$\{|process\.env|local-preview|[A-Za-z_$][\w$.]*\(|<|your|change|placeholder|example|xxx|secret00\d|''|""|\s*$)[^\s'"#]{8,}/i],
  ['password written in code', /\b(password|passwd|pwd)\b\s*[:=]\s*['"][^'"\s]{6,}['"]/i],
];
const HARMLESS = /X{6,}|x{6,}|0{12,}|example|placeholder|fixture|not-a-real|test-secret|dummy|your-|change-?me|<[^>]+>/i;
const SKIP = /\.(png|jpe?g|gif|webp|ico|mp3|mp4|m4a|wav|ogg|webm|mov|woff2?|ttf|eot|zip|gz|sqlite3?|db|jar|pdf|psd|svg)$/i;
const KEY_FILE = /\.(jks|keystore|p12|pfx|pem|key)$/i;

function scanText(text, onFind) {
  for (const [kind, pattern] of SURE) {
    const match = text.match(pattern);
    if (match && !HARMLESS.test(match[0])) onFind('sure', kind);
  }
  for (const [kind, pattern] of CHECK) {
    const match = text.match(pattern);
    if (match && !HARMLESS.test(match[0])) onFind('check', kind);
  }
}

export function scanFiles({ includeChecks = true } = {}) {
  let files;
  try {
    files = execFileSync('git', ['-C', repoRoot, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
  } catch { return null; }
  const findings = [];
  for (const file of files) {
    if (KEY_FILE.test(file)) { findings.push({ level: 'sure', kind: 'signing / private key file', where: file }); continue; }
    if (SKIP.test(file) || /(^|\/)node_modules\//.test(file)) continue;
    const full = path.join(repoRoot, file);
    let text;
    try {
      if (statSync(full).size > 12 * 1024 * 1024) continue;
      text = readFileSync(full, 'utf8');
    } catch { continue; }
    if (text.includes('\0')) continue;
    // Test files and these docs explain the patterns; their "check by hand" shapes are made-up values.
    const quiet = /(^|\/)tests?\//.test(file) || /secret-scan/.test(file);
    scanText(text, (level, kind) => { if (level === 'sure' || (includeChecks && !quiet)) findings.push({ level, kind, where: file }); });
  }
  return findings;
}

export async function scanHistory() {
  const findings = new Map();
  const child = spawn('git', ['-C', repoRoot, 'log', '--all', '-p', '--no-color', '--no-ext-diff', '--unified=0', '--format=@@COMMIT %h'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const lines = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  let commit = '';
  let file = '';
  for await (const line of lines) {
    if (line.startsWith('@@COMMIT ')) { commit = line.slice(9); continue; }
    if (line.startsWith('+++ b/')) { file = line.slice(6); continue; }
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    if (SKIP.test(file) || /(^|\/)node_modules\//.test(file) || line.length > 20000) continue;
    const quiet = /(^|\/)tests?\//.test(file) || /secret-scan/.test(file);
    scanText(line, (level, kind) => {
      if (level === 'check' && quiet) return;
      const key = `${level}|${kind}|${file}`;
      const seen = findings.get(key) || { level, kind, where: file, commits: new Set() };
      seen.commits.add(commit);
      findings.set(key, seen);
    });
  }
  return [...findings.values()].map(f => ({ ...f, commits: [...f.commits] }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const history = process.argv.includes('--history');
  const findings = history ? await scanHistory() : scanFiles();
  if (findings === null) { console.log('Not a git checkout: nothing to scan.'); process.exit(0); }
  const sure = findings.filter(f => f.level === 'sure');
  const check = findings.filter(f => f.level === 'check');
  console.log(`${history ? 'History' : 'Tracked files'}: ${sure.length} sure finding(s), ${check.length} to check by hand. Values are never printed.`);
  for (const f of [...sure, ...check]) {
    console.log(`${f.level === 'sure' ? 'SURE ' : 'check'}  ${f.kind}  ${f.where}${f.commits ? `  (commits: ${f.commits.slice(0, 6).join(', ')}${f.commits.length > 6 ? ` +${f.commits.length - 6} more` : ''})` : ''}`);
  }
  process.exit(sure.length ? 1 : 0);
}
