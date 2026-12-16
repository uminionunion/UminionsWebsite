// README 21.027 (V3.06, Salem J): what's left of a deleted account is erased 30 days after the delete (Google Play and App Store
// account-deletion rules). Build first: `npm run build` in uhub-api, then `node --test tests/v306-account-purge.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('deleted accounts: leftovers erased after 30 days, once; username and purchase records kept', { timeout: 60000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-v306-purge-'));
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    fixture.close();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });

    const day = 86400_000;
    const ago = days => new Date(Date.now() - days * day).toISOString();
    const db = new Database(path.join(directory, 'database.sqlite'));
    const addUser = (id, name, deletedAt) => db.prepare('INSERT INTO users(id,username,password,email,account_deleted_at) VALUES (?,?,?,?,?)')
      .run(id, name, 'x', `${name}@example.test`, deletedAt);
    addUser(1, 'uadmin', null);
    addUser(7, 'uoldgone', ago(31)); // deleted 31 days ago: erased now
    addUser(8, 'unewgone', ago(5));  // deleted 5 days ago: kept for now
    addUser(9, 'ustays', null);      // not deleted
    for (const owner of [7, 8]) {
      db.prepare("INSERT INTO DeletedContent(kind,item_id,owner_id,saved_rows) VALUES ('meme',?,?,?)")
        .run(owner, owner, JSON.stringify({ image_url: `/api/uploads/memes/m${owner}.png`, shared: '/api/uploads/carousel/c.png' }));
      db.prepare('INSERT INTO DeletedUserAccounts(user_id,user_json) VALUES (?,?)').run(owner, JSON.stringify({ profile_image_url: `/api/uploads/user-photos/p${owner}.png` }));
      db.prepare("INSERT INTO UmiMail(owner_id,subject,expires_at) VALUES (?,'hi',?)").run(owner, ago(-30));
      db.prepare("INSERT INTO UmiMailQueue(from_user_id,to_user_id,subject,body,deliver_by) VALUES (?,9,'q','b',?)").run(owner, ago(-1));
    }
    db.prepare("INSERT INTO UmiMail(owner_id,from_user_id,subject,expires_at) VALUES (9,7,'mail they sent to someone else',?)").run(ago(-30));
    db.prepare("INSERT INTO WalletLedger(account,user_id,delta_cents,currency,reason,ref,retain_until) VALUES ('seller',7,100,'USD','sale','escrow:1:seller:1',?)").run(ago(-9000));
    for (const file of ['memes/m7.png', 'memes/m8.png', 'user-photos/p7.png', 'carousel/c.png']) {
      await mkdir(path.dirname(path.join(directory, 'uploads', file)), { recursive: true });
      await writeFile(path.join(directory, 'uploads', file), 'x');
    }

    process.env.DATA_DIRECTORY = directory;
    process.env.LOGS_DIRECTORY = directory;
    const purge = await import('../dist/server/account-purge.js');
    assert.equal(purge.PURGE_AFTER_DAYS, 30);
    assert.deepEqual(purge.ownUploadsIn('{"a":"/api/uploads/memes/a.png","b":"/api/uploads/carousel/b.png","c":"/api/uploads/memes/../x"}'), ['/api/uploads/memes/a.png'],
      'only the member\'s own folders, never shared pictures or ../ paths');

    assert.equal(await purge.purgeDeletedAccounts(), 1, 'one account was due');
    const count = (table, column, id) => db.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${column} = ?`).get(id).n;
    assert.deepEqual([count('DeletedContent', 'owner_id', 7), count('DeletedUserAccounts', 'user_id', 7), count('UmiMail', 'owner_id', 7), count('UmiMailQueue', 'from_user_id', 7)],
      [0, 0, 0, 0], 'the 31-day-old leftovers are gone');
    assert.deepEqual([count('DeletedContent', 'owner_id', 8), count('DeletedUserAccounts', 'user_id', 8), count('UmiMail', 'owner_id', 8)], [1, 1, 1], 'a 5-day-old delete is kept for now');
    const gone = db.prepare('SELECT username, email, personal_data_purged_at FROM users WHERE id = 7').get();
    assert.equal(gone.username, 'uoldgone', 'the username stays reserved');
    assert.equal(gone.email, null);
    assert.ok(gone.personal_data_purged_at);
    assert.equal(db.prepare("SELECT count(*) AS n FROM UmiMail WHERE owner_id = 9").get().n, 1, 'mail in someone else\'s inbox is theirs, and stays');
    assert.equal(count('WalletLedger', 'user_id', 7), 1, 'purchase and payout records are kept (tax rules)');
    assert.equal(existsSync(path.join(directory, 'uploads', 'memes', 'm7.png')), false, 'their uploaded files are erased');
    assert.equal(existsSync(path.join(directory, 'uploads', 'user-photos', 'p7.png')), false);
    assert.equal(existsSync(path.join(directory, 'uploads', 'memes', 'm8.png')), true);
    assert.equal(existsSync(path.join(directory, 'uploads', 'carousel', 'c.png')), true, 'shared pictures are never touched');

    assert.equal(await purge.purgeDeletedAccounts(), 0, 'erased once');
    assert.equal(await purge.purgeDeletedAccounts(new Date(Date.now() + 26 * day)), 1, 'the other one is erased when its 30 days are up');
    db.close();
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
