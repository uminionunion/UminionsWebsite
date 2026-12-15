#!/usr/bin/env node
// Quest 78 (README 13.053): load Salem's old UnionRadio test files ("URTesting") into the LOCAL PREVIEW ONLY, as
// throwaway rows marked legacy = 1 in one broadcast called "legacyUnionRadioEntriesBeforeV3.4..5+".
// The audio and logo files are NEVER put in git and NEVER go to production. The rows only exist inside the preview's
// Docker volume. Inside the container this refuses to run unless UMINION_SITE_COPY=preview (set only in
// docker-compose.preview.yml).
//
// From the repo root, on the computer that runs the preview:
//   node local-preview/seed-legacy-unionradio.cjs "<your copy of Folders4Claude\URTesting001\uploads>"
//        → copies the files in, adds the legacy archive (aired dates taken from the file names), done once
//   node local-preview/seed-legacy-unionradio.cjs --demo   → also puts some of them ON AIR now (several channels at once,
//        talks on the talk channel, more later today/tomorrow for the calendar); run again for a fresh demo
//   node local-preview/seed-legacy-unionradio.cjs --remove → deletes every legacy row and the copied files
// Undo: --remove. (Restoring the preview from its backup volumes also removes everything.)
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const CONTAINER = process.env.UHUB_API_CONTAINER || 'uminion-preview-uhub-api-1';
const LEGACY_FOLDER = 'legacy-unionradio';
const BROADCAST_NAME = 'legacyUnionRadioEntriesBeforeV3.4..5+';

if (!process.argv.includes('--inside')) {
  // ---------------- on the host: copy files + this script into the preview container, then run it there
  const args = process.argv.slice(2);
  const source = args.find(a => !a.startsWith('--'));
  const docker = (...a) => execFileSync('docker', a, { stdio: 'inherit' });
  const env = execFileSync('docker', ['exec', CONTAINER, 'printenv', 'UMINION_SITE_COPY'], { encoding: 'utf8' }).trim();
  if (env !== 'preview') {
    console.error(`[legacy radio] ${CONTAINER} is not the preview (UMINION_SITE_COPY=${env || 'unset'}). Stopped; nothing changed.`);
    process.exit(1);
  }
  if (source) {
    if (!fs.existsSync(source)) { console.error(`[legacy radio] Folder not found: ${source}`); process.exit(1); }
    docker('exec', CONTAINER, 'mkdir', '-p', `/app/data/uploads/${LEGACY_FOLDER}`);
    docker('cp', `${path.resolve(source)}${path.sep}.`, `${CONTAINER}:/app/data/uploads/${LEGACY_FOLDER}/`);
  }
  docker('cp', __filename, `${CONTAINER}:/tmp/seed-legacy-unionradio.cjs`);
  docker('exec', '-w', '/app', CONTAINER, 'node', '/tmp/seed-legacy-unionradio.cjs', '--inside', ...args.filter(a => a.startsWith('--')));
  process.exit(0);
}

// ---------------- inside the preview container
if (process.env.UMINION_SITE_COPY !== 'preview') {
  console.error('[legacy radio] Not the preview (UMINION_SITE_COPY is not "preview"). Stopped; nothing changed.');
  process.exit(1);
}
const Database = require('/app/node_modules/better-sqlite3');
const dataDir = process.env.DATA_DIRECTORY || '/app/data';
const folder = path.join(dataDir, 'uploads', LEGACY_FOLDER);
const db = new Database(process.env.DATABASE_PATH || path.join(dataDir, 'database.sqlite'));
db.pragma('busy_timeout = 5000');

const probe = file => {
  try {
    const out = execFileSync(process.env.FFPROBE_PATH || 'ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
    const seconds = Number.parseFloat(out.trim());
    return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 100) / 100 : null;
  } catch { return null; }
};

if (process.argv.includes('--remove')) {
  const ids = db.prepare('SELECT id FROM UserBroadcastEpisodes WHERE legacy = 1').all().map(r => r.id);
  const del = db.transaction(() => {
    for (const table of ['UserBroadcastEpisodeMedia', 'UserBroadcastEpisodePlays', 'UserBroadcastEpisodeVotes', 'UserBroadcastEpisodeFavorites', 'UserBroadcastEpisodeComments', 'UnionRadioReminders']) {
      const stmt = db.prepare(`DELETE FROM ${table} WHERE episode_id = ?`);
      ids.forEach(id => stmt.run(id));
    }
    db.prepare('DELETE FROM UserBroadcastEpisodes WHERE legacy = 1').run();
    const bIds = db.prepare('SELECT id FROM UserBroadcasts WHERE legacy = 1').all().map(r => r.id);
    bIds.forEach(id => db.prepare('DELETE FROM UserBroadcastFavorites WHERE broadcast_id = ?').run(id));
    db.prepare('DELETE FROM UserBroadcasts WHERE legacy = 1').run();
  });
  del();
  fs.rmSync(folder, { recursive: true, force: true });
  console.log(`[legacy radio] Removed ${ids.length} legacy episodes, their broadcast and the copied files.`);
  process.exit(0);
}

if (!fs.existsSync(folder)) { console.error(`[legacy radio] ${folder} is empty: run it once with the URTesting folder path.`); process.exit(1); }
const owner = db.prepare('SELECT id FROM users WHERE id = 1').get();
if (!owner) { console.error('[legacy radio] There is no user 1 in this preview to own the legacy broadcast.'); process.exit(1); }

let broadcast = db.prepare('SELECT id FROM UserBroadcasts WHERE legacy = 1 AND name = ?').get(BROADCAST_NAME);
if (!broadcast) {
  const r = db.prepare('INSERT INTO UserBroadcasts (user_id, name, legacy) VALUES (?, ?, 1)').run(owner.id, BROADCAST_NAME);
  broadcast = { id: Number(r.lastInsertRowid) };
}

// The old PHP uploads were named with PHP uniqid(): its first 8 hex digits are the upload time in seconds.
const uploadedAt = name => {
  const m = /-([0-9a-f]{8})[0-9a-f]{5,6}\./i.exec(name);
  return m ? Number.parseInt(m[1], 16) * 1000 : NaN;
};
const files = fs.readdirSync(folder);
const logos = files.filter(f => /^logo-/i.test(f));
const audios = files.filter(f => /^audio-.*\.(mp3|m4a|wav|ogg|webm)$/i.test(f)).sort((a, b) => uploadedAt(a) - uploadedAt(b));
const logoFor = audio => {
  const seconds = audio.slice(6, 14);
  const logo = logos.find(l => l.slice(5, 13) === seconds);
  return logo ? `/api/uploads/${LEGACY_FOLDER}/${logo}` : null;
};
const insertEpisode = db.prepare(`INSERT INTO UserBroadcastEpisodes
  (broadcast_id, user_id, kind, name, description, media_url, media_type, cover_image_url, scheduled_at, duration_seconds, tags, legacy, last_played_at, play_count)
  VALUES (@broadcast_id, @user_id, @kind, @name, @description, @media_url, 'audio', @cover, @scheduled_at, @duration, @tags, 1, @last_played_at, @play_count)`);
const insertMedia = db.prepare(`INSERT INTO UserBroadcastEpisodeMedia (episode_id, media_url, media_type, display_order) VALUES (?, ?, 'audio', 0)`);
const insertPlay = db.prepare('INSERT INTO UserBroadcastEpisodePlays (episode_id, completed_at) VALUES (?, ?)');

// 13.054: many old "audio-….wav" recordings are really WebM (the old browser recorder saved WebM under a .wav name)
// with no length inside, so ffprobe gives N/A. Copy those once into "<name>.fixed.webm" (same sound, no re-encoding;
// the copy gets a length + seek index) and use the copy. Only inside the preview's throwaway folder.
const isWebm = file => { try { const b = Buffer.alloc(4); const fd = fs.openSync(file, 'r'); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd); return b.toString('hex') === '1a45dfa3'; } catch { return false; } };
const playable = file => {
  const full = path.join(folder, file);
  const duration = probe(full);
  if (duration || !isWebm(full)) return { file, duration };
  const fixed = file.replace(/\.[^.]+$/, '.fixed.webm');
  try {
    if (!fs.existsSync(path.join(folder, fixed))) execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-v', 'error', '-y', '-i', full, '-c', 'copy', path.join(folder, fixed)]);
    return { file: fixed, duration: probe(path.join(folder, fixed)) };
  } catch { return { file, duration: null }; }
};
const library = audios.filter(file => !/\.fixed\.webm$/i.test(file)).map((original, index) => {
  const { file, duration } = playable(original);
  return { file, index, url: `/api/uploads/${LEGACY_FOLDER}/${file}`, duration, at: uploadedAt(original), cover: logoFor(original) };
}).filter(a => a.duration);

const known = new Set(db.prepare("SELECT media_url FROM UserBroadcastEpisodes WHERE legacy = 1 AND kind = 'episode' AND last_played_at IS NOT NULL AND tags LIKE 'legacy%'").all().map(r => r.media_url));
let archived = 0;
db.transaction(() => {
  for (const a of library) {
    if (known.has(a.url)) continue;
    const airedAt = new Date(Number.isFinite(a.at) ? a.at : Date.now() - 400 * 86400_000);
    const ended = new Date(airedAt.getTime() + a.duration * 1000).toISOString();
    const r = insertEpisode.run({
      broadcast_id: broadcast.id, user_id: owner.id, kind: 'episode', name: `Legacy UnionRadio #${a.index + 1} (${airedAt.toISOString().slice(0, 10)})`,
      description: `Old UnionRadio upload ${a.file} (preview-only test copy).`, media_url: a.url, cover: a.cover,
      scheduled_at: airedAt.toISOString(), duration: a.duration, tags: `legacy, ${airedAt.getUTCFullYear()}`, last_played_at: ended, play_count: 1,
    });
    insertMedia.run(r.lastInsertRowid, a.url);
    insertPlay.run(r.lastInsertRowid, ended);
    archived += 1;
  }
})();
console.log(`[legacy radio] ${library.length} playable legacy files; ${archived} added to the archive now (aired on their old upload dates).`);

if (process.argv.includes('--demo')) {
  // Several things on air at once (= several channels), talks queued on the talk channel, and more later for the calendar.
  const now = Date.now();
  const short = library.filter(a => a.duration <= 600).sort((a, b) => a.duration - b.duration);
  const long = library.filter(a => a.duration > 120 && a.duration <= 3600).sort((a, b) => b.duration - a.duration);
  // FIFO like real talks: after the last talk already waiting (+3 s gap).
  const lastTalk = db.prepare("SELECT scheduled_at, duration_seconds FROM UserBroadcastEpisodes WHERE kind = 'talk' ORDER BY scheduled_at DESC LIMIT 1").get();
  const lastEnd = lastTalk ? Date.parse(lastTalk.scheduled_at) + (lastTalk.duration_seconds || 0) * 1000 + 3_000 : 0;
  let talkAt = Math.max(now + 5_000, lastEnd);
  let added = 0;
  db.transaction(() => {
    const add = (a, kind, startMs, label) => {
      const r = insertEpisode.run({
        broadcast_id: kind === 'talk' ? 0 : broadcast.id, user_id: owner.id, kind, name: `${label} · legacy #${a.index + 1}`,
        description: 'Preview demo of the new channels (legacy test audio).', media_url: a.url, cover: kind === 'talk' ? null : a.cover,
        scheduled_at: new Date(startMs).toISOString(), duration: a.duration, tags: kind === 'talk' ? null : 'legacy, demo', last_played_at: null, play_count: 0,
      });
      insertMedia.run(r.lastInsertRowid, a.url);
      added += 1;
    };
    long.slice(0, 3).forEach((a, i) => add(a, 'episode', now - 20_000 + i * 15_000, `Demo channel show ${i + 1}`));
    short.slice(0, 3).forEach((a, i) => { add(a, 'talk', talkAt, `Demo talk ${i + 1}`); talkAt += a.duration * 1000 + 3_000; });
    long.slice(3, 6).forEach((a, i) => add(a, 'episode', now + (i + 1) * 3 * 3600_000, `Demo scheduled show ${i + 1}`));
  })();
  console.log(`[legacy radio] Demo: ${added} rows (3 on air now, 3 talks queued, 3 later on the calendar).`);
}
db.close();
