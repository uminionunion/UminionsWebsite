// ScholahRO's own words in the browser (ScholahROv1.0.00, milestone 4). Salem (2026-12-31): "everything now must look different and
// change and still work exactly as is but with our own languages". The game server already sends ScholahRO's monster names
// (umiro/rathena/tools/gen-scholah-names.py writes them into worlds/scholah/db/mob_db.yml); item names, though, come from the
// client's own text: the translation's SystemEN/itemInfo.lua (and umiRO's itemInfo_C.lua) and the .txt name tables. For ScholahRO's
// requests (under /scholah-look/, scholah-look.mjs) umiro-client.mjs passes those files through here, which puts in each item's
// ScholahRO name from scholah-item-names.json (made by the same tool, so the browser and the server's own words agree). An item the
// list doesn't have (and every "unidentified" name, such as "Sword" before an item is appraised) gets a name in Scholan made the
// same way the tool makes one, from the words themselves. Skill names (the translation's skillinfolist.lub) and the names maps show
// (mapnametable.txt) are turned into Scholan the same way. Every other server's files pass through unchanged.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// ScholahRO's own item descriptions (umiro/rathena/tools/gen-scholah-descriptions.py): made from what each item does on the server.
const DESCRIPTIONS = (() => {
  try { return JSON.parse(readFileSync(new URL('./scholah-item-descriptions.json', import.meta.url), 'utf8')); } catch { return {}; }
})();

// ScholahRO's own skill descriptions (gen-scholah-descriptions.py), by the skill's code name (SM_BASH); line 1 is its Scholan name.
const SKILLS = (() => {
  try { return JSON.parse(readFileSync(new URL('./scholah-skill-descriptions.json', import.meta.url), 'utf8')); } catch { return {}; }
})();

// ScholahRO's own quest text (gen-scholah-descriptions.py): a Scholan title and what the quest asks, from rAthena's quest database.
const QUEST_TEXT = (() => {
  try { return JSON.parse(readFileSync(new URL('./scholah-quests.json', import.meta.url), 'utf8')); } catch { return {}; }
})();
// umiRO's own quests (umiro-text.mjs QUESTS) keep the words umiRO wrote for them.
const { QUESTS: UMIRO_QUESTS } = await import('./umiro-text.mjs');
const OWN_QUESTS = new Set(UMIRO_QUESTS.map((q) => String(q.id)));

const NAMES = (() => {
  try { return JSON.parse(readFileSync(new URL('./scholah-item-names.json', import.meta.url), 'utf8')); } catch { return {}; }
})();

// The same syllables and rule as gen-scholah-names.py (scholan / scholan_name): the same old word always gives the same new one.
const ONSETS = ['b', 'd', 'f', 'g', 'h', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'z', 'br', 'dr', 'gl', 'kr', 'pl', 'sh', 'th', 'tr', 'vh'];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'ae', 'ia', 'ou', 'y'];
const CODAS = ['', '', '', 'n', 'l', 'r', 's', 'th', 'm', 'x'];
const KEEP = { union: 'Union', uminion: 'Uminion', token: 'Token', tokens: 'Tokens' };

/** One Scholan word for one old word. */
export function scholanWord(word) {
  const key = word.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(KEEP, key)) return KEEP[key];
  if (/^([0-9]+|[ivx]+)$/.test(key)) return word;
  const h = createHash('sha256').update('scholan:' + key).digest();
  const n = 2 + (key.length > 4 ? h[0] % 2 : 0);
  let out = '';
  for (let i = 0; i < n; i++) out += ONSETS[h[1 + i * 3] % ONSETS.length] + VOWELS[h[2 + i * 3] % VOWELS.length];
  out += CODAS[h[10] % CODAS.length];
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** A whole name in Scholan, word by word (up to `limit` letters). */
export function scholanName(old, limit = 50) {
  const words = String(old).match(/[A-Za-z0-9']+/g) || [];
  const out = words.map((w) => scholanWord(w.replace(/'/g, ''))).join(' ') || scholanWord(String(old));
  return out.slice(0, limit).trimEnd();
}

/** ScholahRO's name for item `id`, or one made from `old` when the list doesn't have it. */
export function itemName(id, old) {
  return NAMES[String(id)] || scholanName(old);
}

const luaQuote = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

/** The index just past the "}" that closes the "{" at `open`, skipping quoted strings (or -1). */
function closeBrace(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i + 1;
  }
  return -1;
}

/** An item's description list ({ "line", ... }) in the entry `seg` put in place of the old one. */
function withDescription(seg, key, lines) {
  const m = new RegExp(`\\b${key}\\s*=\\s*\\{`).exec(seg);
  if (!m) return seg;
  const open = m.index + m[0].length - 1;
  const end = closeBrace(seg, open);
  if (end < 0) return seg;
  const body = lines.map((l) => `\t\t\t"${luaQuote(l)}"`).join(',\n');
  return `${seg.slice(0, open)}{\n${body}\n\t\t}${seg.slice(end)}`;
}

/** SystemEN/itemInfo.lua or itemInfo_C.lua (latin1 bytes) with every item's display names in ScholahRO's words. */
export function scholahItemInfo(body) {
  if (!body || !body.length) return body;
  const text = Buffer.from(body).toString('latin1');
  const starts = [...text.matchAll(/\[(\d+)\]\s*=\s*\{/g)];
  if (!starts.length) return body;
  let out = text.slice(0, starts[0].index);
  for (let i = 0; i < starts.length; i++) {
    const id = starts[i][1];
    const seg = text.slice(starts[i].index, i + 1 < starts.length ? starts[i + 1].index : text.length);
    let next = seg
      .replace(/(\bidentifiedDisplayName\s*=\s*)"((?:[^"\\]|\\.)*)"/, (m, q, old) => `${q}"${luaQuote(itemName(id, old))}"`)
      .replace(/(\bunidentifiedDisplayName\s*=\s*)"((?:[^"\\]|\\.)*)"/, (m, q, old) => `${q}"${luaQuote(scholanName(old))}"`);
    // ScholahRO's own description, from what the item does (the official wording goes); before appraisal, a line of its own.
    if (DESCRIPTIONS[id]) {
      next = withDescription(next, 'identifiedDescriptionName', DESCRIPTIONS[id]);
      next = withDescription(next, 'unidentifiedDescriptionName', ['Not appraised yet: a magnifier shows what it is.']);
    }
    out += next;
  }
  return Buffer.from(out, 'latin1');
}

/** A .txt name table ("501#Red_Potion#" per line) with ScholahRO's names (spaces written as "_", as the tables do). */
export function scholahNameTable(body) {
  if (!body || !body.length) return body;
  const text = Buffer.from(body).toString('latin1');
  return Buffer.from(text.replace(/^(\d+)#([^#\r\n]*)#/gm, (m, id, old) => `${id}#${itemName(id, old.replace(/_/g, ' ')).replace(/ /g, '_')}#`), 'latin1');
}

/** The translation's skill list (luafiles514/lua files/skillinfoz/skillinfolist.lub, text) with every skill's name in Scholan: the
 *  same name ScholahRO's skill descriptions give it (by its code name, SKID.SM_BASH), or one made from the old name. */
export function scholahSkillList(body) {
  if (!body || !body.length) return body;
  const text = Buffer.from(body).toString('latin1');
  const starts = [...text.matchAll(/\[SKID\.(\w+)\]\s*=\s*\{/g)];
  let out = starts.length ? text.slice(0, starts[0].index) : '';
  const parts = starts.length ? starts.map((m, i) => [m[1], text.slice(m.index, i + 1 < starts.length ? starts[i + 1].index : text.length)]) : [[null, text]];
  for (const [skid, seg] of parts) {
    out += seg.replace(/(\bSkillName\s*=\s*)"((?:[^"\\]|\\.)*)"/g, (m, q, old) => `${q}"${luaQuote((skid && SKILLS[skid] && SKILLS[skid][0]) || scholanName(old))}"`);
  }
  return Buffer.from(out, 'latin1');
}

/** The translation's skill descriptions (skilldescript.lub) with ScholahRO's own, made from what each skill does on the server. */
export function scholahSkillDescriptions(body) {
  if (!body || !body.length) return body;
  let text = Buffer.from(body).toString('latin1');
  let out = '', at = 0;
  for (const m of text.matchAll(/\[SKID\.(\w+)\]\s*=\s*\{/g)) {
    if (m.index < at) continue;
    const open = m.index + m[0].length - 1;
    const end = closeBrace(text, open);
    if (end < 0) break;
    const lines = SKILLS[m[1]];
    out += text.slice(at, open);
    out += lines ? `{\n${lines.map((l) => `\t\t"${luaQuote(l)}"`).join(',\n')}\n\t}` : text.slice(open, end);
    at = end;
  }
  return Buffer.from(out + text.slice(at), 'latin1');
}

/** The translation's quest list (SystemEN/OngoingQuests.lub) with ScholahRO's own quest text: every official quest gets its Scholan
 *  title and what it asks (from rAthena's quest database, or a plain line when the database says nothing); umiRO's own quests stay. */
export function scholahQuests(body) {
  if (!body || !body.length) return body;
  const text = Buffer.from(body).toString('latin1');
  let out = '', at = 0;
  for (const m of text.matchAll(/QuestInfoList\[(\d+)\]\s*=\s*\{|\[(\d+)\]\s*=\s*\{/g)) {
    if (m.index < at) continue;
    const id = m[1] || m[2];
    const open = m.index + m[0].length - 1;
    const end = closeBrace(text, open);
    if (end < 0) break;
    out += text.slice(at, open);
    let seg = text.slice(open, end);
    if (!OWN_QUESTS.has(id) && /\bTitle\s*=/.test(seg)) {
      const q = QUEST_TEXT[id];
      seg = seg.replace(/(\bTitle\s*=\s*)"((?:[^"\\]|\\.)*)"/, (x, a, old) => `${a}"${luaQuote(q ? q.title : scholanName(old, 60))}"`)
        .replace(/(\bSummary\s*=\s*)"((?:[^"\\]|\\.)*)"/, (x, a) => `${a}""`);
      seg = withDescription(seg, 'Description', q ? q.lines : ['Do what the one who gave you this asks, then go back to them.']);
    }
    out += seg;
    at = end;
  }
  return Buffer.from(out + text.slice(at), 'latin1');
}

/** mapnametable.txt ("prontera.rsw#Prontera#" per line) with every map's shown name in Scholan (the map files keep their names). */
export function scholahMapNames(body) {
  if (!body || !body.length) return body;
  const text = Buffer.from(body).toString('latin1');
  return Buffer.from(text.replace(/^([^#\r\n/]+\.rsw)#([^#\r\n]*)#/gim, (m, file, old) => `${file}#${scholanName(old)}#`), 'latin1');
}

/** The game's window and message text (data/msgstringtable.txt: one line per message, each ending in #, found by its line number) in
 *  ScholahRO's own words where scholah-messages.json has them (the rest stays as the translation has it, for now). */
let scholahMessageWords = null;
export function scholahMessages(body) {
  if (!body || !body.length) return body;
  if (!scholahMessageWords) scholahMessageWords = JSON.parse(readFileSync(new URL('./scholah-messages.json', import.meta.url), 'utf8'));
  const text = Buffer.from(body).toString('latin1');
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const own = scholahMessageWords[String(i)];
    if (own === undefined || !/#\r?$/.test(lines[i])) continue;
    lines[i] = own.replace(/#/g, '') + '#' + (lines[i].endsWith('\r') ? '\r' : '');
  }
  return Buffer.from(lines.join('\n'), 'latin1');
}

/** The ScholahRO pass for a lua file (by its lower-case key from umiro-text.mjs luaOverlayKey), or null to leave it as it is. */
export function scholahLuaPass(key) {
  // itemInfo.lua is the translation's loader; the names are in LuaFiles514/itemInfo.lua, and umiRO's own items in itemInfo_C.lua.
  if (['systemen/iteminfo.lua', 'systemen/iteminfo_c.lua', 'systemen/luafiles514/iteminfo.lua'].includes(key)) return scholahItemInfo;
  if (key === 'systemen/ongoingquests.lub') return scholahQuests;
  if (key === 'msgstringtable.txt') return scholahMessages; // the loose translation file data/msgstringtable.txt
  if (key === 'luafiles514/lua files/skillinfoz/skillinfolist.lub') return scholahSkillList;
  if (key === 'luafiles514/lua files/skillinfoz/skilldescript.lub') return scholahSkillDescriptions;
  return null;
}

/** The ScholahRO pass for a .txt table (umiro-text.mjs overlayKey), or null. */
export function scholahTablePass(key) {
  if (key === 'data/idnum2itemdisplaynametable.txt' || key === 'data/num2itemdisplaynametable.txt') return scholahNameTable;
  if (key === 'data/mapnametable.txt') return scholahMapNames;
  return null;
}
