# CLAUDE.md — working notes for AI coding sessions

Loaded automatically at the start of every Claude Code session in this repo. Keep it short and current.
The full architecture guide is [README.md](README.md); the code is the final authority. **After every change
we make, update the "Change log" and any section below that the change affects.**

## Architecture in one screen

- WordPress (Astra child theme, MySQL) serves the page: `wp-content/themes/astra-child/front-page.php`
  (~13k lines: legacy PHP login, CSS, legacy UnionRadio JS calling `includes/*.php`). Production mounts
  `/root/private-includes` over `includes/`, so the live PHP endpoints are NOT necessarily the repo copies.
- uHub = React/Vite app in `includes/uhub` mounted into `#emojiLineForGitHubQuest34onFrontPage001`.
  The hub is `src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx` (~2.3k lines since 13.041; pieces in `features/hub/`, `features/custom-buttons/`, `features/unionradio/`, map in README section 4); the stores window is
  `QuadrantsModal.tsx` (13.031). Pantry + UmiMatch maps load from `dist/chunks/` only when opened (13.032); Million-Pixel,
  Snake (13.036), the Admin Hub (`AdminHub.tsx`, 13.038) and UmiMatch (own folder `src/features/umimatch/`, README section 17, 13.040) too. **`dist/uhub.js` is only a loader for `chunks/main-<hash>.js`;
  nothing may import `uhub.js`** (WordPress adds `?ver=`, so importing it ran the uHub twice and broke Log In, 13.038).
  Site-picture addresses get `?v=<fingerprint>` automatically (vite.config.js plugin, `sitePicture()`, front-page.php `ob_start`, 13.038).
  The MemeBox is a SEPARATE React root (`TheMemeBoxRenderer.tsx`); auth is a module-level store (`hooks/useAuth.tsx`).
- uHub API = Express 5 + Kysely + Socket.IO in `uhub-api` (port 4001). SQLite: `database.sqlite` (accounts/most data),
  `memebox.sqlite`, `usersAddedProfileAndCoverImages.sqlite`; media under `DATA_DIRECTORY/uploads`.
  Schema changes go in `scripts/init-data.cjs` (idempotent), not only `server/db-types.ts`.
  Logs + site health (13.044): `server/monitor.ts` + `monitor-db.ts` → own `logs.sqlite` (raw 7 d, errors 90 d, monthly totals kept);
  shown in the Traffic window's ~~11~~ 14 pages (`features/hub/TrafficModal.tsx` + `HealthPages.tsx`); browser side `lib/site-monitor.ts`.
  13.045: `server/monitor-extras.ts` (members/funnel, alerts after 2 failed checks → WP emails admin, backups age, per-container numbers);
  WP routes in `astra-child/inc/uminion-traffic.php` (`store-health`, inside-Docker-only `container` + `alert-mail`).
  13.046: `db-health.ts` (databases + ports page; **schema guard**: `scripts/schema-list.cjs` turns `db-types.ts` into `schema-expected.ts`
  at `prebuild`, compared with the real DBs on start + every 5 min; **after changing db-types.ts run `node scripts/schema-list.cjs`** and add the
  column in init-data.cjs), `memebox-stats.ts`, `umimatch-stats.ts`. User 3's MemeBox uploads over 20 files → `MemeBoxPostQueue` (memes.ts).
- Inventory (22.038): `uhub-api/server/inventory.ts` `addInventoryItem()` is the ONE way to add anything a member owns (server-side, after a
  confirmed purchase/reward, once per `ref`); PixelTickets are its first kind. Browser `lib/inventory.ts`; Home → My Inventory; README 22.038. 22.040: tickets
  shown as colours; `creditPixelTickets` adds only for a PAID order line (exact amount, its buyer); ledger `source` + `balance_after`.
- TheGardenBux (22.041): `uhub-api/server/gardenbux.ts` + `gardenbux-stats.ts`, browser `features/gardenbux/`; button 14 = the bee (22.042: lit for everyone by the
  Million-Pixel switch, which opens both; wrench/GitHub = button 24; open state = `lib/features-open.ts` + `GET /api/features-open`). Its Black tickets enter the ledger as `source = 'gardenbux'`, never as bought. 22.044: its admin tools live in Admin Hub → 🐝 TheGardenBux (`GardenBuxAdminPanel.tsx`), not in the bee window; comments = `GardenBuxComments`.
- Bans (13.047): `server/site-bans.ts` (`users.is_permabanned` / `is_banned_from_umimatch` 0/1, 30 s cache, `/api/ban-status`, refuses
  PermaBanned requests + sockets); browser `lib/ban-status.ts` + `components/BanNotice.tsx` (black/orange notice). User 1 is never banned.
- Chatrooms (22.082): a room shows only its own today (local midnight per page, `server/chat-days.ts`); older rows live in `ChatArchiveMessages`. Green dots never write per message (`chat-dots.ts`, memory + `ChatPageReads`). One-time init jobs use `ChatInitMarkers` (never re-run: Salem's deleted seed pictures stay deleted).
- Chatrooms batch 3 (22.083, README section 32 = the chat guide, read it first): `server/chat-extras.ts` (guests 1 msg/5 min + 1,000 chars + no links/pictures, copy-paste guard,
  /roll /flip as `system_kind`, @mentions, follows, pictures, reply keys, `CHAT_ARCHIVE_KEEP_DAYS` = 7 + nightly copy to `backups/`), `chat-previews.ts` (safe previews: public
  addresses only), `chat-safety.ts` (raid lock, hold words, passed-motions wall: `PASSED_WALL_PUBLIC` false = user id 1 only), `ban-appeals.ts` (one appeal per ban; Keep PermaBan →
  `users.ban_appeal_blocked` = no login, no umiMail), `chat-stats.ts` (Traffic page 23). Every umiMail is sanitized in `queueUmiMail`.
- Friends/DMs/blocks/community reports (13.044): `server/friends.ts` + `community.ts` (talking ban), `features/friends/` (`PersonActions.tsx` =
  the buttons behind every clicked name). Chat room allow-list: `server/chat-rooms.ts` (sockets may only join the 30 pages' rooms 1–7).
- UnionRadio (13.053): `uhub-api/server/unionradio.ts` (+ pure rules `unionradio-rules.ts`: channels, talk queue, caps), browser
  `lib/radio-engine.ts` (always loaded: the one `<audio data-union-radio-player="engine">`, live sync, reminders, Media Session, U pulse) and
  `features/unionradio/` (`UnionRadioView.tsx` lazy, `radio-ui.tsx`; ~~`RadioMiniBar.tsx`~~ deleted 22.010). README 13.053. ~~Legacy test rows~~ (out of date,
  22.011: legacy rows, columns and the seed script are gone; a start-up step removes any left). ~~front-page.php's Quest 50 play-guard~~ (out of date:
  the old front-page radio is deleted.) Uploads: first bytes must match the ending (`server/media-signature.ts`, 22.012). 13.054: Traffic page 15 (`unionradio-stats.ts`,
  log `unionradio-log.ts` → `logs.sqlite` `radio_events`), reports/delete by ID, profile Top 3 (`RadioShowcase`), body-level radio pieces go in
  `radioPortalRoot()` (Tailwind only works inside `.uhub-root`; `preflight: false`), icons `GreenEmoji014–037Radio*.svg`.
  13.055: likes/dislikes rules `server/community-votes.ts` (browser `components/GreenThumbs.tsx`), member rooms `server/user-chatrooms.ts`
  (`userroom-<id>`), body-level popups `lib/uhub-portal.ts` (outside `.uhub-root` = no styles), airing audience `server/unionradio-audience.ts` (+ `POST /api/unionradio/presence`); reports all in `reports` (groups in friends.ts).
  13.056: takeover/unmute/live bar `features/unionradio/radio-takeover.tsx`, share links `radio-share.ts`, tiles in `radio-ui.tsx`; Admin Hub
  **Site settings** (user id 1 only) `server/site-settings.ts` + `lib/site-settings.ts` + `SiteSettingsPanel.tsx`; **deletions are moved into
  `DeletedContent`** (`server/soft-delete.ts`; flip `is_deleted` to 0 = restored within ~30 s; never query `db` inside a `trx` there: one SQLite
  connection = deadlock). README section 20 = "where things live".
  13.057: README section 21 = WooCommerce game plan (next batch). **Lag goal (Salem): 0.33–0.50 s per click; measure it in every browser test.**
  13.058: **umiMail** (`server/umimail.ts`, table `UmiMail`, `notifyFollowers()` from every new post/episode/item; browser `features/umimail/`,
  `lib/umimail.ts`, red dot on the Settings gear); Broadcast editor `features/unionradio/BroadcastEditor.tsx` (+ `/details` routes, broadcast
  soft-delete kind); purple `RadioControlGroup` (NowPlayingBar.tsx) + `radio-header-ticker.tsx`; Site settings page 2 store titles + phone banners.
  **Radio engine: no hidden preload `<audio>` (it broke channel 2); warm-up = fetch into cache; one retry; ignore errors from a stale src.**
  13.059: **Go-Live! / unionTV#15** = kinds `golive` / `tv` in the same engine + tables (shows: `UserBroadcasts.medium = 'tv'`; videos →
  MP4 by a worker in `unionradio.ts`, `uploads/uniontv`); the engine's player is a `<video>`; picture boxes `features/unionradio/radio-video.tsx`
  (`watchVideoMuted()` = airing video starts muted in the takeover spots). Recordings are stored as AAC `.m4a`. **Logs: own volume `/app/logs`
  (`LOGS_DIRECTORY`)**, media diagnostics table `media_debug` (Traffic page 16). My stuff + account delete `server/my-stuff.ts`.
  **Quest 40 guard: `UMINION_ENVIRONMENT` (production / preview) must match the data volume's `.uminion-environment` mark or the API won't start.**
- UnionWaterfall#11 / TheWaterfallButton (the job board, desktop button 20 on page 2 + phones' bottom rotation): everything, including its own change log,
  lives in [README-UnionWaterfall11.md](README-UnionWaterfall11.md) (Salem: it has its own README; leave README.md and this change log alone for it).
- Phone notifications (22.058): `uhub-api/server/push.ts` (`notifyPhonesLater(userIds, kind, message)` for any new kind; add a switch to
  `PushPreferences` + `PUSH_KINDS`); app side `lib/native-push.ts`; app plugins reached through `window.Capacitor.Plugins` (`nativePlugin`).
- Pantry Finder: `includes/pantry-finder` (also imported directly into uHub) + `pantry-api` (port 4000, own SQLite).
- Apache proxies `/api`, `/socket.io`, `/data` → uhub-api and `/pantry-api` → pantry-api.

## Rules that bite

- **Deploy-survival rule (V3.06, README 21.001):** the VPS keeps local edits on `docker-compose.yml` lines 13–15 (`WORDPRESS_DB_USER/_PASSWORD/_NAME`)
  and line 63 (`JWT_SECRET`), and deploys with `down` → `git stash` → `git pull` → `git stash pop` → `build --no-cache` → `up -d`. Never change those
  lines or the lines directly next to them, or `stash pop` conflicts. `tests/v306-infrastructure.test.mjs` checks them.
- **Astra rule (Salem F, V3.06):** `functions.php` and `front-page.php` hook the child theme onto Astra. Put new WordPress code in its own
  `inc/*.php` file that `functions.php` only `require_once`s; never touch the enqueue code or the template header.
- **Store (V3.06, README 21.007–21.011; editor 22.021–22.023; pictures 22.031; side panel 22.043; guests 22.062):** WooCommerce is the source of truth (products, prices, cart, Stripe). Anyone can check out without logging in except for PixelTickets; a guest cart lives only in the browser (negative ids), never on the server. Checkout panel = `CheckoutPanel.tsx` (inside `uhubPortalRoot()`, never `document.body`); one-product buys = `openQuickBuy` (22.043). **Only Through-the-Union items go to WooCommerce (Salem, 22.061): `goesThroughUnion()`; cash / website / Venmo = seller's own sale, no SKU needed, no 3%.** Admin Hub's
  WooCommerce items editor (user id 1) writes to WooCommerce first, then copies onto the linked uHub product. A SKU starting `2026_` = made by
  "Send the rest", for Salem to recheck. SKUs may hold commas (22.031). Twins made by Send the rest: the ORIGINAL WooCommerce product is kept, the 2026_ copy goes to the Trash, never deleted for good (22.035). WordPress never fetches from the uHub with `download_url` (it refuses
  `http://uhub-api:4001`): use `uminion_store_fetch_uhub_picture` (wp_remote_get). "Fix WooCommerce pictures" = `server/store/picture-sync.ts`. uhub-api `server/store/` mirrors it by
  SKU (one SKU = one product, any case), keeps seller escrow (97/3, payouts by user id 1 only) and logs every action FIRST in `StoreActionLog`
  (unique key, never pay twice, never retry a payment). Never trust a nudge/webhook body about money: re-read the order from WordPress.
- **Seller money (V3.06, README 21.026, Salem C/H/I):** seller ticks "I shipped it" with a required photo in Home → My Store → Sales Section;
  user id 1 releases the EXACT 97% (`seller_cents` must match) or denies and refunds the buyer in full. Every cent moves through
  `WalletLedger` (`server/store/wallet.ts`, settle from state, rows never edited). Never store the buyer's address (read it from WooCommerce).
- **Seller withdrawals (22.047):** no approval step (Salem: approving the shipping photos is the check). Money leaves only from the seller's own
  ledger `seller` account, checked inside one transaction (lower of sales and ledger), logged first, one `request_key` = one withdrawal, never resent
  by itself. $100.00 smallest, once a week (`MIN_WITHDRAW_CENTS` / `WITHDRAWALS_PER_WEEK` in withdrawals.ts, README 23.4). Ways: bank account or
  debit card through Stripe Connect ONLY; OFF until it is set up (`WITHDRAW_READY.stripeConnect`, "make withdrawl button undisabled when this part
  is ready"). **Nothing is ever sent by hand (Salem).** Crypto (Tether) is ready but commented out (`CRYPTO` marks; `crypto-options.ts`; never a
  wallet key or seed phrase). No Venmo or Cash App (Salem). **Fees come out of the seller's withdrawal; the Union never pays anything without
  Salem's permission** (README 23.5 lists what today's code has the Union absorb). Never store bank or card numbers. Payment keys (later `STRIPE_CONNECT_*`) live only in the VPS's compose environment, as local edits right below `PORT: 4001` (never change that spot in the repo).
- **unionDollars + seller pays all costs (22.047 round 4, README 23.5–23.6, Salem):** split = gross − sales tax − card-fee share, seller 97% of
  that, Union's 3% LAST (`server/store/seller-split.ts`); "Union doesnt pay. Its just a middle man." unionDollars = the ledger `seller` account
  (`server/store/union-dollars.ts`); every `seller` row goes through `moveTo` / `ledgerRow` in `wallet.ts` so it writes `UnionDollarLog`
  (append-only, must match the ledger in `moneyCheck()`). A refund's card fee = seller's `seller_debt`; while owing: no new items, restores, cart
  adds or withdrawals; payoff only by hand (unionDollars or $2 PixelTicket packs), ~~rounded down, rest written off~~ rounded UP, the extra =
  `roundingUpPenaltyFee` to `union` (22.048); payoff tickets go into the inventory. Bridge sends `stripe_fee`. **Store umiMails: import
  `sendSystemNotice` from `store/store-mail.ts`, never `../umimail.js`** (it keeps the copy in `StoreMailRecords`; a test checks it).
- **No-overspend guards (21.030, Salem round 4 B):** never move money (release, refund, payout) without `checkCanRelease` / `checkCanRefund` /
  `checkCanPayout` in `wallet.ts`; a failed check moves nothing, logs `money-blocked` and umiMails user 1 once. Each sale's ledger rows must add up
  to its `gross_cents` (`moneyCheck()`). user id 1 is called "The unionHouse" to sellers and buyers. Shipping photos: 1–5 JPG/PNG, 15 MB each.
- **Error tracing (21.031):** errors go to `error_traces` in logs.sqlite through `recordTrace()` (`server/error-trace.ts`), always through `redact()`;
  never store tokens, passwords, emails, phones, card numbers, IPs or field VALUES. Traffic pages 18–19 (~~user id 1 only~~ 22.039: every Traffic viewer, watch only).
- **Deleted accounts (21.027):** `account-purge.ts` erases leftovers 30 days after delete; keep the username and purchase/wallet records.
- **Secrets:** `tests/v306-secret-scan.test.mjs` fails on live keys in tracked files; `node uhub-api/scripts/secret-scan.mjs [--history]` (also on
  GitHub for every push, 22.008). The preview's JWT secret lives in the git-ignored `.env` (`launch.ps1` writes it). The repo is public.
- **Section 22 pieces (2026-12-16):** start-up DB steps in `scripts/init-sweep-batches.cjs`; private names never served (`server/private-paths.ts`
  + Apache); JSON answers of 1 KB+ squeezed (`compress-answers.ts`, never auth/account/webhook/cookie answers) with ETags; public lists 60 s
  `private` (`public-read-cache.ts`); uploads a year immutable (`UPLOAD_CACHE` in `static-serve.ts`); alerts (`alert-settings.ts`, Site settings
  page 4, list mail route in `inc/uminion-security.php`); chat room passwords per store page (`chatroom-lock.ts`, keys `chatroom3_password_hash:NN`).
- **Protected PHP (Salem, 13.055): never change without Salem's explicit OK:** `wp-content/themes/astra-child/front-page.php`, `functions.php`,
  `inc/uminion-traffic.php`, `local-preview/db.Conn.Ver01.php`, `local-preview/mu-plugins/uminion-lag-trace.php`. If a fix needs one, report + ask.
- **Picture uploads (13.059):** every picture goes through `uhub-api/server/safe-picture.ts` (15 MB, JPG/PNG/GIF/WebP, re-saved by sharp).
  A new route that takes files must be added to `tests/upload-inventory.test.mjs` (it fails otherwise). Request bodies are 1 MB by default.
- **Streamed uploads (13.054):** a route that reads its own upload as a stream (`createMediaUpload`/busboy) must be in `STREAMED_UPLOAD_PATHS`
  (`uhub-api/server/streamed-uploads.ts`), or the general reader in `index.ts` eats the body and the upload hangs; `streamed-uploads.test.mjs` checks it.
- **Frontend `dist/` is committed and is what ships.** After editing `includes/uhub/src` (or pantry components
  used by uHub) run `npm.cmd run build` in `includes/uhub` and commit `dist/`. Docker does not run Vite.
- **`node_modules` is no longer tracked** (13.033, Quest 21; it used to be, and `npm ci` rewrote thousands of files).
  `dist/chunks/` IS committed with `dist/`. Local `includes/uhub/node_modules` needed `npm ci` (leaflet was missing);
  ~~local `uhub-api/node_modules` lacks `sanitize-html`~~ (out of date, 13.047: `npm ci` there fixed it; sharp too).
- Edit `MainUhubFeatureV001…` files. The five unused components were deleted (13.029); the six old `MainHubUpgradeV001For…` files too (13.039).
- Preview vs production: README section 16 "Preview vs production: how they are kept apart" (13.040; was in section 8). Only separate computers + Compose files keep them apart until Quest 40.
- **The "u" in front of every username is core to the site (Salem, 2026-12-14): never remove it.** Sign-up stores `'u' + username`
  (`uhub-api/server/auth.ts`, `prefixedUsername`); keep it in every refactor, migration and test.
- One login check: `uhub-api/server/auth-middleware.ts` (`authenticate`, `readTokenUser`, `JWT_SECRET`) (13.029).
- umiRO (22.064, "v4.0.0 umiRO"): the front page's "Play umiRO?" button (front-page.php, umiRO block) sends `umiro:open`; the uHub draws
  `features/umiro/UmiroGame.tsx`. The game lives in `umiro/` (own Compose project `umiro`, never in docker-compose.yml; Gravity's GRF data
  only on the VPS, never in git); one guide, [umiro/README.md](umiro/README.md). Three worlds: Odin, Loki and the custom **Salem**
  (`umiro/rathena/worlds/salem/`, `npc/salem/`). The game logs in with the Uminion username and password (the portal checks them with
  `/api/auth/login`); Union Tokens come only from the NPC Salem in Payon, which also swaps unionDollars (`/api/uniondollars/umiro-tokens`).
  To take umiRO out completely (site and uHub keep working): README 22.065 "takeOut" (instructions only).
  A custom map needs a line in both `worlds/salem/custom-maps.txt` and `umiro/client/map-aliases.txt`; every custom item/quest/map needs
  its text in `umiro/client/umiro-text.mjs` (tests check); scripts give items by number and pay tokens with `callfunc "F_UmiOwe"`.
- 10,000 buttons: each has its own file `features/custom-buttons/10,000buttons/…/ButtonNNNNN.tsx` (22.060; change ONE button there, see its
  folder README); 10,000 buttons: `features/custom-buttons/` (pages = `custom-button-pages.ts` + `additional-hard-coded-custom-button-pages.ts`, actions =
  `runCustomButton`, look = `CustomButtonGrid.tsx`); all clicks go through the hub's `activateCustomButton()` (README section 3). Center view = `centerView` + `broadcastView`.
- Roles: `is_high_high_high_admin` (top: main store, Admin Hub, UnionNews#14 images) > `is_high_high_admin`
  (regional stores 1–30) > `is_high_admin`. 22.034: `is_limited_admin` = no high-high powers; `is_traffic_viewer` / `is_radio_moderator`
  open Traffic (watch only, 22.036) / UnionRadio#15 moderation + read-only Reports (user id 10 "uA"); all worked out in `uhub-api/server/admin-roles.ts`. **New admin button →
  add its adminHelp page** (`features/admin-help/admin-help-pages.ts`).
- Deploy: push/merge to `main` → `.github/workflows/deploy.yml` → `scripts/deploy-vps.sh` on the Hostinger VPS
  (Docker Compose rebuild, health checks, served-bundle byte check). Salem pushes; Claude does not.
- Tests: `node --experimental-vm-modules --test tests\<file>.test.mjs` from `uhub-api`.

## Work plan and Salem's decisions

- **All planned work lives in [README section 27, the quests](README.md#27-quests-to-tackle-on-before-3rd-birthday-the-work-plan-in-priority-order),
  in priority order (lag → stores/WooCommerce → reliability → security last).** Do one quest at a time, and only
  after Salem gives the go-ahead. Quest numbers are permanent IDs; file order = priority. Done in preview: 39, 44, 1, 50 (code),
  2, 8, 45, 46, 6, 7, 9; partly 3, 10, 13, 14, 42 (13.011–13.024; final lag batch = 13.024). Pictures: no queues, skeletons while loading
  (README section 7). Lag work called done for the birthday (13.027). Batch 1 pushed by Salem. 13.038 pushed (V3.4.04); Quest 42 done (Salem, production).
  Quest 3 done (Salem, production). Quests 12 + 25 ticked (13.040). **UmiMatch done before UnionRadio (Quest 62, 13.040; also did 31–33):** ~~next is UnionRadio (48)~~ (13.053: built in the preview, awaiting Salem's check + push), then WooCommerce, then security. Caching quests 5 + 11 are in Part 2 (WooCommerce); 47, 50, 10 in Optional Extras; 21 in Security. **Pictures architecture: README section 5 "Uploads and pictures"** (files not base64; WebP on screen,
  original on click; originals in `DATA_DIRECTORY/originals`; `/data` serves picture folders only). ~~UnionRadio is PAUSED until
  Quest 48~~ (out of date, 13.053: the new UnionRadio works in the preview; only the legacy front-page radio stays paused, `UNIONRADIO_PAUSED`; 13.054 commented out; 22.010: deleted). `db.Conn.Ver01.php` stays in the private folder until Quest 49. ~~Security starts with Quest 51 (/data follow-up); firewall (36) is last.~~ (out of date, 22.028: 51, 134, 86, 49, 27, 36, 88, 118, 73, 11, 43 moved to Part 8 "Secondary Optional Quests" = need Salem on the server or in an account; security now runs 121 → 150.)
- README 13.000 "Open warnings" (first in section 13) lists open dangers (no code-level preview/production guard → Quest 40;
  Million-Pixel free tickets → Quest 17). A quest that fixes a warning removes it in its section 13 entry.
- Canonical domain is **uminion.com** (page001.uminion.com doesn't exist). No `page001` anywhere: links, DB rows,
  AND internal identifiers like `emojiLineForGitHubQuest34onFrontPage001` get renamed (Quest 15).
  Cart links are `https://uminion.com/cart?add-to-cart=SKU`.
- MemeBox redesign (Quest 2): 10 posts + up to 10 user posts, load just in time, rotate entries, comments on demand.
  Salem rejected: sharing one copy of posts across MemeBoxes, and paginating posts.
- ~~Million-Pixel must give NO free PixelTickets (currently `ensureInventory` grants 1000)~~ (out of date, V3.06 21.010: new accounts start at 0,
  ~~the first 300 got 1~~ (22.037: taken back, everyone 0 until Salem tests; Quest 153), tickets are WooCommerce products `PIXELTICKETS-<N>` or named "… = N PixelTickets" (22.037), the board opens only by user 1's switch; the `userId !== 1` line stays).
- **VPS map: README sections 14 + 15 (Salem's, authoritative).** Stack `uminionclassicv001` serves uminion.com incl.
  WordPress+WooCommerce (`uminiondb` in shared `container_uminionmysql`). Never prune volumes / `down -v`; never touch
  `/root/private-includes`. Later contributors start at README section 18 (16 = preview vs production, 17 = UmiMatch,
  19 = production logs review, 13.047; 20 = where things live; 21 = V3.06 store, security and apps, entries 21.001+; ~~later patches continue 21.0NN~~ (22.031: every later update is in section 22, 22.001+)).
- **Prod WordPress `/var/www/html`** ~~is an ANONYMOUS volume~~ (V3.06 21.015: named volume `uminion_wordpress_site`, after the one-time copy in README 21.023 step 2) (holds WooCommerce + Astra parent + uploads). `up -d` keeps it;
  `compose down` then `up` loses it → README 13.000 warning #3, Quest 41. deploy-vps.sh only uses `up -d` (safe).
- **Preview currently holds a PRODUCTION DATA COPY** (README 13.010) for lag work. Never copy it into the repo; restore the
  preview from the `uminion-preview-backup_*_before_proddata` volumes when the lag batches are done.
- Repo is PUBLIC on GitHub: never put secrets, and think twice about exploit detail, in committed docs.
- Hosting settled (Quest 4, 13.009): uminion.com + www → VPS 72.61.7.100 (nginx → Apache WP → Express). uminion.com 301s to www.
  The Business Web Hosting/LiteSpeed plan only serves the old page001 subdomain (expired SSL), so its cache settings
  don't affect the live site. Never run `docker prune`. Cloudflare is not approved yet.
- **Lag tracker (preview only, Quest 39):** open `http://localhost:4002/?lagtrace=1`; read with
  `node local-preview/lag-watch.mjs` (live) or `--report` / `--report --last` / `--clear`. Server side is
  `uhub-api/server/lag-trace.ts`, active only with `UMINION_LAGTRACE=1` (preview compose). Measure before/after every lag fix.
- Every change: add the next numbered entry to README.md section 13 (13.001, 13.002, …; section 13 = Salem + Claude,
  sections 14–15 = Salem's VPS docs; sections 16–17 = preview-vs-production and UmiMatch guides; later contributors use section 18, 19, …) with how to undo it, AND a line in the log below.
- **No commits until Salem says push with a commit title (Salem, 2026-12-17).** Leave work uncommitted so Salem can keep adding; then
  commit and push together, with Salem's title.
- Salem pushes to GitHub after checking the local preview. Before launching the preview, stop the old
  `F:\testing002` stack (`docker compose -p uminionswebsite stop`; it has `restart: always` and holds port 4002).
  The launcher rebuilds `includes/pantry-finder/dist` with line-ending noise: `git checkout -- includes/pantry-finder/dist`.

## Change log (newest first; full entries with undo steps in README.md section 13)

- 22.082 2026-12-30 — **Chatrooms #01–#30 round 2** (Salem A–I; uncommitted): today-only rooms (newest 10, View More 50) + working midnight sweep (`chat.ts` `sweepChatDays`, every 60 s; `chat_reset_schedule` was never filled) into `ChatArchiveMessages` with names; room clocks `server/chat-days.ts` (1–4 ET, 5–6 CT, 7 MT, 8 PT, 9–30 ET); light green dots `server/chat-dots.ts` (`ChatPageReads` ≤30 rows/member, `watchChatDots` room, guests in localStorage; `chatroom_unread_status` emptied at start, unused); chatroom 7 motions `server/chat-motions.ts` + `ChatMotionsPanel.tsx` (made 25th–30th, closed once voting starts on the 31st, 31-day months, from 301, 3 per member per month per page, two checks, maker votes once, user-1 log Admin Hub → 🗳 Motions); sending limit 3 messages a minute then a one-minute wait (`makeChatSendLimiter`, Salem; was 5/10 s + 30/min); looks `chat-look.ts` (A tools, metallic gradients) + `☰ < CH N >` except page 10; Admin Hub → 💬 Chatrooms `server/chat-looks.ts` (`ChatroomLooks`, one-time store-picture seed `chatroom-backgrounds-v1`, never re-run). Init `scripts/init-chatrooms.cjs`. Test `chatrooms-22082.test.mjs`; suite 297/297.
- 22.085 2026-12-31 — **chaaaangeMini** (Salem; uncommitted, next version after SmallPatchVeryVerySmall): every orange button = orange version of the UnionRadio gold with its shine, one class `.uhub-orange-shine` (`--uhub-orange-shine`, 22.085 block at the end of index.css; `.uhub-orange-gradient` looks the same); front-page.php header buttons too. Test `orange-shine-22085.test.mjs`.
- 22.084 2026-12-31 — **SmallPatchVeryVerySmall** (Salem; uncommitted, for the jobsearchboard channel after MiiiiniPatchUpdate): Easy font = OpenDyslexic (self-hosted, OFL, `open-dyslexic.ts` chunk loaded on first use). Followed rooms: note (≤1 an hour per room) goes as phone notification AND umiMail, no daily cap; Settings → Followed chat rooms (`FollowedRoomsPanel.tsx`, `/api/chat/follows/settings`): phone switch = `PushPreferences.chat_follows`, umiMail switch = `ChatFollowSettings.mail_on`; the follow umiMail never buzzes (`UmiMailQueue.no_phone`, Salem: one buzz). Privacy page + sign-up terms + front-page.php terms tooltip (Salem's OK) + Terms page button 9999 (one-time start-up append, `addChatRoomsToTermsPage`, marker `terms-chat-rooms-v1`) cover the chat rooms.
- 22.083 2026-12-31 — **MiiiiniPatchUpdate (chatrooms batch 3)** (Salem's 26-point list; uncommitted, for the jobsearchboard channel to commit on the job-board branch):
  room names + purposes (210), @mentions + follows (phone or umiMail), pictures, side threads, safe link previews, guests' slow mode + nudge, /roll /flip, report reasons +
  member history (user 1), personal-info warning, raid lock, hold words, copy-paste guard, pile-on limit, one appeal per ban, A options (translate, easy font, contrast, keys,
  big buttons, low data), phone pieces (swipe, notification Reply on iPhone, buzz, drafts, sending later, share target, pull, tablet split), 7-day archive + nightly copy, load
  test, invite links, Traffic page 23. Second list = Quests 200–227 (Part 7, continued). README 22.083 + section 32. Test `chatrooms-22083.test.mjs`.
- 22.073 2026-12-27 — **V4.01.02 MinorUpgrade (umiRO round 3)** (Salem's 22:32, 22:49, 23:19, 23:22 and 23:25 lists): Athena's steps go on through renewal to Chapter 1, Episode 20 (31 steps, all named "Chapter X, Episode Y"), PvP from Chapter 2, Episode 16, one life from Episode 20; renewal rules switchable with `UMIRO_ATHENA_MODE` (README-athena.md); Admin Hub: a switch per step (Episodes 2 and 3 built and tested) and a Players list (sign-ups, online, Loki's Anonymous numbers, bans); auto-open built, off (`UMIRO_ATHENA_AUTO_OPEN`). Athena's earlier-episode dropdown and rules (lands, classes, items via `worlds/odin/item-steps.sql`, buffs), one life with the revive (100 Union Tokens, +10 each time, from Salem's characters), 100-hour window or delete → Auctioneer in c_tower1 (DB triggers, 24h lots, mail), free-slot rule (`npc/umiro_athena.txt`). Loki: AnonymousN names (portal rewrites the creation message), PvP every map but Prontera and c_tower1. Salem: red skull (rAthena patch `tools/umiro_skull.hpp` + `npc/umiro_skull.txt` + client ☠). All worlds: slots 1/1/2 plus one Locked; mail to Salem/uSalem/Admin/uAdmin/GameMaster/uGameMaster → StorytellingSalem per world; welcome message with PvP; Fourth Class Trial; skin tones under the name box on every world, female first, job names; staying logged in (stall_time 21600, 6-hour no-input logout in the portal); no music requests (`umiroNoMusic`). Window: live WoE gold, WoE dot, mobile pick card and World 1–3, Salem's computer fold. READMEs: master map + add/remove guide, README-athena/loki/salem, quests/ (4), itemAndSprite_List (generator + VPS lister for tiles, sprites, music, sounds); Quests 175–177 updated, 178–187 added. Tests: site 287/287 + umiRO 19/19, portal 10/10, e2e all worlds, in-game checks (switches, earlier episode, items, class gate, auction, revive, ban, mail, skull list).
- 22.074 2026-12-28 — **V4.01.03 MinatureUpgrade (umiRO round 4)** (Salem's 00:03–00:35 UTC messages): creation screen: Caramel skin tone first for everyone (~~"Class's own colours"~~), tones now show (roBrowser's `getBodyPalPath` skipped Novice, patched), Onyx hair (palette 100 from the style's dye palettes, `max_hair_color: 100`), humans only, Doram text "???"; Athena's Chapter 1, Episode 4 built and tested (`ATHENA_READY_STEPS` [21, 31, 41]; `umiro/tests/e2e-athena-switches.mjs` turns every ready step On in order with the Admin Hub's switch and Off one at a time); logout 6 hours after logging in (`sessionLogoutMs`, ~~6 hours with no input~~); "TaeKwon" (~~TaeKwon Kid~~); window: text 2.5x on computers (~~3x~~), Athena's lines in three groups, WoE dot green while live (~~gold~~), one circle on the "i", Salem's Play button black→white left to right; READMEs: Athena's Server is umiRO's own (no tie to athenaRO/eAthena), red skull step by step + two-player check + what code to change; Quest 178 settled (characters' skin tone), Quest 175's list renamed with classic/renewal, Quests 188–190 added.
- 22.075 2026-12-28 — **umiRO round 5** (Salem's 01:07 UTC message, not committed yet): skin tones by the face's colours (head dyes 1 and 2: same colour = face; `faceColours`/`faceReference`), then the palette's skin row (entries 128–135), on body and face (`skinEntries`/`recolourSkin`, face palettes `..._<hair>_s<tone>.pal`, EntityView patch; ~~colour test~~ that dyed clothes), `tools/check-skin-palette.py` for the VPS; every Athena's step ready (`ATHENA_READY_STEPS` = all; `e2e-athena-switches.mjs` reads each step from the world, `UMIRO_SWITCH_FROM` for renewal); third/expanded classes at 14.1, Doram 16.2 (`episode-gate.txt` job-scripts), fourth 17.2, one life 20; window text 2x (~~2.5x~~); Quest 191 (optional) adding dyes to clothes; `freeloop` in generated `F_UmiEpisodeJobs` (renewal Athena's had 669 job NPCs: "infinity loop", switch didn't load); classic walk 23 steps and renewal walk 8 steps (181 checks) pass. Window (Salem 03:26 UTC): WoE/PvP groups no gaps, PvP platinum (`PLATINUM_TEXT`), rule words bright gray (`RatesLine`), "Recommended to start here:" over Salem's Play (`StartHere`), top row umiRO over swords + title beside them; Quests 192 (title backgrounds, 480x132 / 356x138), 193 (fonts), 194 (backgrounds for all, at the end).
- 22.076 2026-12-28 — **V4.01.05 tinierPatch (umiRO round 6)** (Salem's 03:56 UTC "Letsupgrade" list): Athena's steps renamed to umiRO's own Chapters 1–7 with new counts (100 … 25,000 classic, 30,000 … 50,000 renewal); step numbers stay Gravity's (episode*10+chapter) so gates/items/classes/WoE 41/PvP 162/one life 201 unchanged; names from `ATHENA_STEP_NAMES` (portal/lib.mjs) = `F_UmiEpisodeNames` (umiro_episode_gate.txt; test keeps equal; rAthena `&&` doesn't short-circuit, hence `getarg(2, 0)`); `@episode <chapter> [episode]`, `@episode step <n>`; Keeper asks chapter then episode; Quest 175 list replaced.
- 22.077 2026-12-28 — **V4.01.06 AnotherTinyOne (umiRO round 6b)** (Salem's 05:14 UTC list): README-athena "Classes: when each one opens, and how" (job-script per step, F_UmiEpisodeJobs hide/show, F_UmiJobStep, Fourth Class Mentor at 172, move/remove/test); skin from shared first-class colours (`sharedSkinColours`/`sprUsage`/`firstClassBodies`; VPS showed entries 128–135 = ff00ff filler), checker `client/check-skin.mjs` run via `docker exec $(docker ps -qf name=umiro-client) node /app/check-skin.mjs` (old python tool removed); window: 18+ notes (`UMIRO_AGE_NOTES`/`AgeNote`), Athena two rows, start-here point left, short WoE/PvP lines, title -0.09em; renewal Athena verified (walk, episode test, play).
- 22.078 2026-12-28 — **V4.01.07 OneeeMorePatchhh (umiRO round 7)** (Salem 06:36–07:35 UTC): Teams on Salem's Server (`tools/umiro_teams.hpp` patched into battle/skill by the Dockerfile, `npc/salem/salem_teams.txt`, look = 100 + team×13 + tone, max_cloth_color 203 on Salem, creation picker in `patch-skin-tone.mjs`, `/TeamRankings`, team change at StorytellingSalem); face skin from the head's skin row 128–135 (`HEAD_SKIN_ROW`, from Salem's real check output); window A.1–A.10; Salem's 4th-class trial 1,000 monsters; Union Tokens on every world (`npc/umiro_tokens.txt` F_UmiTokensOn, auto at step 141 or the Admin Hub switch, per-world exchanger and item 1500001, `umiro_token_log` 7/90 days); **Athena's two servers**: `umiro-odin` (prere, steps < 141) + `umiro-odinre` (renewal, UMIRO_WORLD odin, ports 2640–2642, db `umiro_odinre`, made by the `umiro-db-setup` service), every episode its own switch in `umiro_odin.umiro_athena_open` (read every 10 s, `F_UmiEpisodeServes/IsOpen/Switch`, `@episode on|off|upto|all|none`), portal `setAthenaStep`/`readAthenaOpen`/`moveAthenaChars` (items a server lacks wait in `umiro_athena_stash`, `umiro_item_known` from entrypoint), dropdown lists all 32 episodes; tests `e2e-athena-dropdown.mjs` (96 + 13 checks), `e2e-tokens.mjs`.
- 22.079 2026-12-28 — **umiRO round 8, character slots for Union Tokens** (Salem 13:52 UTC; uncommitted until Salem gives a title): up to 6 slots on Loki, Salem and Athena, 100 tokens then double (`npc/umiro_char_slots.txt` F_UmiBuySlot; sold by Salem in Payon's S_Goods and the Union Token Exchanger); count per account in `<athena_db>.umiro_char_slots` (Athena's two servers share the classic db); `tools/umiro_slots.hpp` patched into `char_logif.cpp` sets `sd->char_slots` = world base + bought (cap 6), so the char server enforces it (before, only the client did: this rAthena ignores chars_per_account); client reads 0x082d producible (`dummy1_beginbilling`) into `window.__umiroServerSlots`; Loki's second char named "AnonymousN 2" (names allow letters/digits/space only); Quest 169 done, Quest 197 (Athena's rates line) added; test `e2e-slots.mjs`.
- 22.080 2026-12-28 — **V4.01.08 minatureModifications (umiRO rounds 8 + 9)**: slots (22.079) plus window text (Loki "8PM-8AM", "(An Easy-Medium Server)", Salem "Su Tu We Th", Athena "PVP: Ch 2, Ep 16" one line, `nameLines` unlock lines, episode dropdown on the count row, maxWidth 14em), loading "OPENING: umiRO", skin tones (White/Tan/Olive hidden via 3rd item in `UMIRO_SKIN_TONES`, Fair→"Ukrainian", Caramel = Tan's colours in `TONES[3]`, numbers unchanged), palette cache bust (`UMIRO_LOOKS_VERSION` in patch-skin-tone.mjs patches FileManager.getHTTP: `?umiro-looks=N` + namespace suffix; umiro-client.mjs sends no-cache) — the "clothes dyed" report was stale cached palettes, check-skin showed only entries 33–39 change; custom team list (native select closed because CharCreate refocuses the name input).
- 22.081 2026-12-28 — **V4.01.09 MiniPatchOneMore (umiRO round 10)** (Salem 18:38–19:51 UTC): races replace skin tones ("Race:"; 18 indices, stride 19: look = 100 + team*19 + race, 18 = none, max 251; one-time migration in entrypoint.sh `look_version` 2; `npc/umiro_races.txt` sets `umi_race`/`umi_races_live` at login, bonus_script stats/skills, 3 s OnRaceTick walls/auras via new buildins `umiro_groundskill`/`umiro_clearunits`/`umiro_nearwarp`/`umiro_issit` in `tools/umiro_races_script.inc`; C++ rules `tools/umiro_races.hpp` sed-patched into battle/skill/status/mob/script/pc/guild — note map_session_data has no `.bl`, use `sd` as block_list*), Ghost for 1 Union Token (`F_UmiBuyGhost`), Earthling-only guilds + born Emperium; Athena: 3 races as colours until step 201 (portal `racesForWorld`, `GET /umiro/api/races`; client fetches it); monsters above lvl 10 x10 HP/atk on Salem+Loki (`UMIRO_MOB_HARDER`); creation rotation wrap fix; Doram team palettes (summoner sprite); team text gradients; window count to footer, Salem WoE two lines; uHub phone top-left = umiRO swords, Home rotates with Front Page bottom-left, big desktop swords; `itemAndSprite_List/code-origins.md` + naming plan; Quests 198–199.
- 22.087 2026-12-31 — **umiRO round 15, pushed as V4.01.15 NewPatch (branch V4.1.X-umiROversion001.01.Y)** (Salem 15:31 UTC, Loki/Salem/Athena only): start_point `new_1-1..new_5-1` (Novice Training Grounds) on loki/salem/odin char_conf + entrypoint loads `npc/re/jobs/novice/novice.txt` on renewal worlds; patch-umiro-ui parts 12-14 (name bar `.umiro-name` under Game Start, ChatBox.onAppend opens chat, TipBox showAtStartup false v1.1); umiro.html `enableMapName: false`; free rewards: `F_UmiOwe` pays nothing unless `$umiro_free_tokens` or paid (arg 3 = 1); only bosses and bounties call `F_UmiDropPotions` (stacks of 25 of item 502 around the dead monster: zone bosses 200, crypt/grove 300, raid 100/300, festival 100, wanderer bounty 50, wilds/daily bounty 100); token-only trades closed; reward words changed in salem scripts (prices kept); deep test part `drops` (test-only script via @loadnpc); `umiro/WhatWasDone.md`; Quests 201 (open) and 202 (done). ScholahROv1.0.00 work is paused on its own branch (backup tar in .task-notes).
- 22.090 2027-01-01 — **umiRO round 18, V4.01.18 CHANGEEEPATCH**: Salem goods menu = Emperium/slot/Ghost(100) only (no empty options); Ghost 100 except creation; umi_race_paid (F_UmiRaceSet arg 1) keeps race skills every class + umiro_race_kept in races.hpp; Emperium/team change/Athena revive logged via umiro_token_spend; 558 Umi_Union_Token mob drops removed (salem mob_db + gen-salem-wilds.py); Fallen WoE Wanderer 31601 (salem_fallen_wanderers.txt, 6 guild maps, 1000 potions, $umiro_fallen_wait test knob); Training Grounds double unloaded; fast-delete for ids 1/3 (portal route + client part 16 + CharEngine onUmiroDeleteNow). Deep parts fallen, fastdelete.
- 22.089 2026-12-31 — **umiRO round 17, V4.01.17 MiniChangeAgain**: wanted wanderer limited to Lv<=99 and MOB_MAXHP<=100000 (map+kind picked together, fallback Poring prt_fild08; Field Watch shows Lv and health); Town Defender test wording fixed; umiro_training_grounds_double.txt (loki+salem scripts.conf; aro-scholah test strips it); e2e-training counts field monsters; 1 unionDollar = 1 Union Token (UMIRO_TOKENS_PER_DOLLAR 1, dist rebuilt; S_Exchange + exchanger INSERT tokens = dollars, words; portal fallback row.dollars; exchanger cap 30000); Union Tailor points to Salem; tests e2e-tokens, e2e-salem-deep, union-dollars-22047 updated.
- 22.088 2026-12-31 — **umiRO round 16, V4.01.16 MiniPatchesAgain**: S_Goods Union goods = Emperium 3 only (hidden options; Quest 203); portal tokenSettings adminOn defaults true (exchange on); union-dollars.ts 1..1000000 dollars (dist rebuilt), exchanger NPC 1..3000; salem_skills.txt commented out in worlds/salem/scripts.conf (Quest 204); Mirror offers Ghost (race 1) at 100; npc/umiro_training_grounds.txt (unloadnpc Training Instructor#1a + #to_ac01-2, Porings new_4-3/new_5-3) loaded by entrypoint with novice.txt; patch-umiro-ui part 15 (name bar top 537 normal #000; click cancels deletion during countdown); list-client-files.py counts; tests e2e-training.mjs (renewal full flow incl. guides + job change; classic Shion/Receptionist), talk() counts hidden menu options and takes close after next, map regex allows '-'.
- 22.086 2026-12-31 — **V4.01.14 ReadmePatchUpdate: umiRO lists for aRO and ScholahRO** (Salem 12:04 UTC): `itemAndSprite_List/aro/` and `scholah/` (README + items/monsters/maps/npc-looks own-only + code.md) by `itemAndSprite_List/tools/server-lists.py`; `gen-item-sprite-list.py` takes `WORLDS` + `--own-only` (main list skips aro/scholah); `compare-code.py` leaves aro/scholah out of own code; code-origins.md remade 2026-12-31.
- 22.085 2026-12-31 — **V4.01.13 minatureChange: umiRO aRO + ScholahRO (round 14)** (Salem 05:10 UTC part D): copies of Salem's Server for Uminion ids 1 and 3 only. `lib.mjs` WORLDS `{ id: 'aro'|'scholah', like: 'salem', onlyFor: [1, 3] }`, `salemLike()`, `worldOpenTo()`; status list filtered per member (`onlyFew`), bridge 403 for others (401 signed out). Compose `umiro-aro` (2650-2652, acct 5, db umiro_aro) and `umiro-scholah` (2660-2662, acct 6, db umiro_scholah) on image `umiro-world:salem`; Dockerfile `MAX_SERVERS 30` (rAthena allowed char-server accounts 0-4 only). Window: `CopyPlay` at the bottom of Loki's (aRO) and Salem's (ScholahRO) cards. Test-only `UMIRO_TESTS_OPEN_COPIES=yes-tests-only` (never on the VPS).
- 22.084 2026-12-31 — **V4.01.12 BigPatch (umiRO round 13)** (Salem 05:10–05:24 UTC): race skills first classes only (`F_UmiRaceBonus` wraps skills in `if (!(eaclass() & (EAJL_2|EAJL_UPPER|EAJL_THIRD|EAJL_FOURTH)))`, `.@first` on the Fire Wall / Ice Wall trails, `umiro_race_first_class` on Ghost's Cloak rules); MerFolk (Deluge, Water Ball) and HolyUndeadFolk (Heal, Enchant Poison) keep theirs in every class. GlacialFolk Storm Gust = castable skill 89 lv2 (no auto). Dragons `bNoRegen` 1+2 (recover only sitting via tick). Minotaur↔Ghost no damage outside WoE (`umiro_race_damage`). Creation race words = Salem's E.1–E.15 text (`white-space:pre-line`); Create button text restored after Ghost question (E.16). Deep part `raceclasses`; `uhub-api/tests/big-patch.test.mjs`. Next: aRO + ScholahRO (copies of Salem, ids 1 and 3 only).
- 22.083 2026-12-31 — **V4.01.11 MinorPatchUpdate (umiRO round 12)** (Salem 02:03 UTC): `AthenaEpisodeBox` only while ≥2 Athena episodes are open (or the pick is closed), newest default; rate lines "(Base EXP / Job EXP / drops)"; signed-in note moved under `data-umiro-devices` (small print). Creation (`patch-skin-tone.mjs`): hair styles 3 rows/page + ▶ (`umiroAddHairPages`), races under them 12/page + ▶, Ghost last, race words `#umiro_race_about` under the name box; Ghost no longer opens the store on click: Create reads "costs 1-unionToken." until a token is on uminion.com (`/api/uniontokens`, polled 5 s), `create()` calls `window.__umiroGhostGate` → question "Ghost Race costs 1 unionToken to unlock (for its lvl 10 Cloak)…" with "Let's Go Ghost!" (buyTokens(1)) / "Let's Check Out Something Else". HumanDruids renamed Dryads everywhere (race 10). Test `uhub-api/tests/minor-patch-update.test.mjs`.
- 22.082 2026-12-30 — **V4.01.10 MiiiiniPatch (umiRO round 11)** (Salem 15:22 UTC): unionTokens. Site: WooCommerce "N -UnionToken" packs by name (`UNIONTOKEN_NAME` catalog.ts + PHP bridge; `WooProducts.uniontokens`, `StoreOrderLines.uniontokens_each`), shown first in UnionArena#25 (`QuadrantsModal.tsx`, `lib/union-tokens.ts`, openQuickBuy), members only; paid line → `inventory.ts` kind `uniontokens` (new `addInventoryItemIn(trx,…)`, positive only for a paid uniontokens line), `server/union-tokens.ts` (`/api/uniontokens`, `/packs`, `/umiro-spend` as the member, `/admin/wallet` user id 1; `UnionTokenLog`, `UminionUnionTokenWallet`; umiMail player + id 1; short → next pack up), Admin Hub → Store → unionTokens tab; checkout panel fires `uhub-checkout-closed` (umiRO window steps behind it). Game: `F_UmiPayTokens`/`F_UmiTokens`/`F_UmiWebTokens` in `npc/umiro_tokens.txt` (bag first, rest via world table `umiro_token_spend` → portal `processTokenSpends`; balances in `umiro_web_tokens` via `syncWebTokensFor` on connect/20 s/after spend), NPC line `[umiRO buy N]` hidden by client patch part 11 → `umiroBridge.buyTokens` → UmiroGame offers the pack; slots 1 token each everywhere (`F_UmiSlotPrice`), sold with the exchange off; Union Mirror 100 tokens; Ghost on the creation screen (portal `setCreationSkin` pays 1 token, 402 + short when none; `racesForWorld().ghost`). "Athena's episode:" moved under Chapter 1, Episode 1 (`AthenaEpisodeBox`). Emperium 10x on Salem only (`UMIRO_MOB_HARDER_EMPERIUM`). umiro/README.md: exact VPS update steps (Part 1 site, Part 2 umiRO) + Round 11; Quest 200. Local fake uhub (`umiro-test/fake-uhub.mjs`) has `/api/fake/ut/<id>`.
- 22.072 2026-12-27 — **umiRO window, second round + Athena's unlocks** (Salem; uncommitted): umiRO never UMIRO (window label, terms heading); "Athena's Server"; window text 3x on computers / 1.5x on phones (`UMIRO_TEXT_SCALE`); Salem's new about/rates/notes texts with "..." / "<<<" folding (`More`); clear "i" buttons; WoE (left) + PvP light (right) per card in the viewer's time; new Play button colours; Salem's 90% PvP line moved into its "i" box. PvP: Loki every night 8 PM–8 AM ET (`rathena/npc/umiro_pvp_loki.txt`), Athena's none until step 113 then weekends (`umiro_pvp_odin.txt`), shared `umiro_pvp_common.txt` (Salem's field/dungeon list); portal `lib.mjs` `pvpStatus`/`PVP_RULES` mirror them. Athena's unlocks: `ATHENA_UNLOCKS` (100 → Episode 2 … 50,000 → Episode 13 Chapter 3), card shows next two steps with gray/green dots and the "*²=100ppl online at once" count; first time reached kept in `umiro_login.umiro_milestones`; Admin Hub green light + press-twice "Open" → `POST /umiro/api/admin/athena-open` → `umiro_odin.umiro_requests` → episode switch opens it within a minute. README quests 174–177. Undo: revert; rebuild umiRO on the VPS.
- 22.071 2026-12-27 — **V4.01.01 TheCustomizationBegins (umiRO)**: Salem's list after the first VPS browser test. umiRO window: heading "umiRO · uminion.com's Private RagnarokOnline Server*" + fan-server note, worlds ordered Loki, Salem, Odin and shown as "Loki's Server", "Salem's Server", "Athena's" (only display names; ids stay odin/loki/salem, `includes/uhub/src/features/umiro/umiro-names.ts`), player counts commented out, white info button per world for its WoE hours, Salem's note under each Play button, Log In / Sign Up buttons when signed out (reopens umiRO after the auth modal), clear X, no `window.confirm` (old lines left as ~~comments~~), game messages arrive as site toasts (`umiroBridge` postMessage, same origin + frame only). roBrowser patch `umiro/client/robrowser/patch-umiro-ui.mjs`: one click on an empty slot opens character creation, two slots shown (`UMIRO_CHAR_SLOTS`, rAthena `chars_per_account: 2` in entrypoint.sh; third slot commented for unionTokens/unionDollars, Quest 169), English login panel with a World box, signed-in members press Login only (`POST /umiro/api/session-login`), password no longer cleared on click, the game's X/Exit leave to the world list, OK message boxes become toasts, `/userconfig/load` skipped. English text: llchrisll's community translation copied to the VPS client data (never in git; umiro/README.md), umiRO's items/quests generated into itemInfo_C.lua / OngoingQuests.lub by umiro-client.mjs. Salem-world skin-tone bar fixed for the shadow-root window (patch-skin-tone.mjs). Button025 (yellow double sword) closes the uHub and opens umiRO (`closeHub` in CustomButtonContext). Admin Hub → ⚔ umiRO (user 1): worlds, players, uptime, log, from `GET /umiro/api/admin` (portal tables umiro_health/umiro_events, 30 days) + adminHelp page. Privacy policy + terms (AuthModal, front-page.php tooltip paragraph): umiRO run by Salem personally, downloads/cache. Dev server: `local-preview/launch-umiro.ps1` + `umiro/docker-compose.umiro.preview.yml`. README Quests 165–173. Undo: revert the commit; on the VPS rebuild umiRO (`up -d --build`); the translation files in /root/umiro-client-data/data can stay or be deleted.
- 22.070 2026-12-27 — **umiRO ports moved into 2000–2999** (Salem; uncommitted): portal 4100→2600 (127.0.0.1 on the VPS), client 3338→2601, game DB 3306→2606 (`--port=2606`), Odin 6900/6121/5121→2610–2612, Loki→2620–2622, Salem→2630–2632. Changed in docker-compose.umiro.yml, portal/client Dockerfiles and defaults, portal/lib.mjs, client/play/umiro-worlds.js, rathena/entrypoint.sh default, apache-uhub-proxy.conf, the e2e/portal tests and umiro/README (new "umiRO's ports" section; nginx block now 127.0.0.1:2600). New test "every umiRO port sits between 2000 and 2999".
- 22.069 2026-12-27 — **umiRO quests 155–164** (uncommitted): README section 27, new Part 9 "umiRO, make it our own": replace Gravity's music,
  names, login/loading art, Salem's maps, wild-house buildings, item pictures, monster looks, official maps, then characters, one at a
  time once umiRO runs on the VPS (Salem: avoid copyright infringement as much as possible).

- 22.068 2026-12-27 — **umiRO unionDollar exchange switch** (uncommitted): Salem in Payon offers the unionDollar → Union Token exchange
  only while the saved variable `$umiro_ud_swap` is 1; it starts 0 (off; Salem: "Switch off until i say switch on"). A GM flips it at
  Salem, or on the VPS with the world stopped. Steps: umiro/README.md "Switching the unionDollar exchange on or off".

- 22.067 2026-12-26 — **v4.0.03 WeBegin** (branch `V4.1.X-umiROversion001.01.Y`, the working branch from now on; made from `main`): umiRO
  setup step 3 made 48-character server passwords, rAthena keeps 23 → worlds never connected; server passwords now `openssl rand -hex 10`
  (`umiro/README.md` step 3 + `.env.example` note). First preview launch of umiRO: worlds online, game screens need the GRF files.

- 22.066 2026-12-26 — **V4.0.2 umiRO-Implemented** (branch `V.3.09.Y-umiROversion001`): the readmes from before umiRO (quests,
  umimatch-goal, umimatch-ui-upgrade, MIGRATION, README-ARCHIVE) are now README sections 27–31 (text unchanged, headings one level down, links
  repointed; old files removed). `umiro/README.md`, CLAUDE.md and the in-folder READMEs stay separate. New quests go in README section 27.

- 22.065 2026-12-26 — **takeOut v4.0.01**: README 22.065, instructions only: how to take umiRO out completely (back up, stop the game,
  the exact code edits, rebuild and test, VPS clean-up, checks, putting it back). Nothing taken out; tried on a scratch copy (264 site tests pass).

- 22.064 2026-12-26 — **v4.0.0 umiRO**: Ragnarok Online behind the front page's "Play umiRO?" button (first on button 24, moved off the
  uHub on Dec 25). Own Compose project `umiro/`: rAthena Odin (pre-renewal, episodes, 1/1/1), Loki (renewal 100/100/10) and Salem (renewal
  50/50/10, the custom world), MariaDB, Node portal (Uminion login check, allow-listed WebSocket bridge, unionDollar swap), roBrowser client
  with touch controls. Site: `/api/uniondollars/umiro-tokens`. Guide [umiro/README.md](umiro/README.md); test `umiro-button024.test.mjs`.

- 22.063 2026-12-23 — **v3.07.04 TitleUpdate**: User id 1's new product goes to the store picked (00–30; others unchanged: top admins 00, high-high
  01–30; PATCH sets store_type from the number); Add Product list has Store #00 for user id 1. Logout forgets this browser's WooCommerce
  checkout details (`lib/forget-checkout.ts` → bridge `/uminion/v1/forget-checkout`, same-site only). Test `store-pick-and-forget-22063.test.mjs`.

- 22.062 2026-12-23 — **v3.07.03 minarureeePatch**: guest checkout (Salem: anyone buys anything but PixelTickets without logging in).
  Logged-out cart only in the browser (`lib/guest-cart.ts`, negative line ids); `POST /api/products/cart/preview` reads, stores nothing;
  member carts unchanged; bridge keeps WooCommerce guest checkout on + refuses guest PixelTickets at add; log-in/out closes cart + panel;
  after login a button moves the guest cart in (never automatic). Guest orders: escrow/97-3/umiMails as before, receipt by WooCommerce email.
  Test `guest-checkout-22062.test.mjs`. v3.07.02 miniPatch = 12a98704 (22.060 + 22.061).

- 22.061 2026-12-23 — **v3.07.02 miniPatch** (with 22.060): only "Through the Union" sends an item to WooCommerce and the Union path (3%)
  (`goesThroughUnion` in `store/catalog.ts`, browser `sellsThroughUnion` in `lib/internal-cart.ts`); cash / website / Venmo items stay in the
  uHub, no cart buttons, close-up says how to pay the seller; SKU required only for Through the Union (server too); old items in WooCommerce
  kept as is; Through the Union radio enabled; Textarea text white. Test `minipatch-22061.test.mjs`.
- 22.060 2026-12-22 — The 10,000 buttons, one React file each (Salem): `custom-buttons/10,000buttons/<1-1000 … 10001-11000>/ButtonNNNNN.tsx`
  (10,012 files, 11 folders; the 11th = 10,001–10,012), each returns `defaultButton` (unchanged look/job) and may export `press`; glue
  `own-button.tsx` (11 lazy folder bundles), maker `includes/uhub/scripts/make-10000-buttons.cjs` (never overwrites). Test `ten-thousand-buttons-22060.test.mjs`.
- 22.059 2026-12-22 — **v3.07.01 LIVE**: desktop mute button back on the big U avatar's top-left corner (opposite the X); it had drifted left on
  wide screens (was `left-2` of the whole top-right section). Wrapper `data-avatar-corner-anchor` in the hub file; phones unchanged.

- 22.058 2026-12-20 — **v3.7 UpgradingMiniFeature** ("an app app"): phone notifications `server/push.ts` (FCM v1 + APNs, no new dependency;
  `PushDevices`, `PushPreferences`; umiMail / friend messages / chat replies; keys = files in `DATA_DIRECTORY/push-keys/` or env, README 24.7),
  browser `lib/native-push.ts` + Settings `PhoneNotificationsPanel.tsx`, native share (`nativeShare`), camera buttons (`CameraButtons.tsx`),
  app shell plugins + entitlements. Test `push-22058.test.mjs`. v3.6.19 = b7cf9f44 (22.057).
- 22.057 2026-12-20 — App-store readiness (uncommitted): privacy page matches the code (TheGardenBux, 2 GB uploads, UmiMatch rounded spot
  + 7-day voice notes, paint record, share links, usage counts, reports, blocking); MemeBox close-up Report flag (`context: 'meme'` in
  `/api/friends/report`), blocked posters' MemeBox posts hidden for the blocker (`hideBlockedAuthors`); app checkout no longer points to the website;
  **README 24.5 = store review**, **24.6 = every step from zero to live in both stores**; whole site 18+ (Salem); Community rules in the
  sign-up `termsText`; app says PixelTickets "aren't sold inside the app yet"; store pictures `apps/uminion-app/resources/store/`. Test `app-review-22057.test.mjs`.
- 22.056 2026-12-20 — **v3.6.18 minisculeeeePatch** (with 22.054–22.055): Traffic page 6 "Room left" (user id 1 only, `GET /api/monitor/room-left`:
  free disk, days left, each database, each uploads folder); **README section 26 = growing past one server** (load balancer, object storage,
  PostgreSQL, replicas, sharding; read before scaling). Separate DB for user id 3: dropped by Salem. Test `room-left-22056.test.mjs`.
- 22.055 2026-12-20 — Million-Pixel Option 2 = one paragraph (bold heading up to the semicolon only, bright green bee in the line, the sentence
  flows on after it, no stray quotes); Share under layer 10 is icon only (the word made it spill off the left). Test `million-pixel-option2-22055.test.mjs`.
- 22.054 2026-12-20 — MemeBox close-up (`renderZoomModal`): ✕ alone at the top right (no "Close"), Prev Post · 🎲 Random · Next Post, Share emoji
  (no word) at the far right; Share is emoji-only on the card and favourites close-up too; a shared link opens the close-up (shared bar gone).
  Test `memebox-closeup-22054.test.mjs`.
- 22.053 2026-12-20 — **v3.6.16 yesYesYesOneMorePatch** (with 22.051–22.052): Share at the bottom right of every uHome-Hub chatroom
  (`?uhubchat=<page>-<room>` / `u<member room id>`, `GET /api/chatrooms/:id`); green X on a shared MemeBox post; **README section 25 = every Share
  button, its link and edge cases** (add new ones there). Test `chat-share-22053.test.mjs`.
- 22.052 2026-12-20 — Share at the very bottom right of every MemeBox + TheGardenBux post (`lib/post-share.ts`); links `?uhubmeme=<id>` /
  `?uhubgarden=<id>` open that exact post (MemeBox: `GET /api/memes/posts/shared/:id`, first MemeBox on UnionNews#14; TheGardenBux:
  `GET /api/gardenbux/posts?first=<id>`, login first), which stays until the viewer moves on; removed posts say so. Test `post-share-22052.test.mjs`.
- 22.051 2026-12-20 — Upload sizes (Salem): members 2 GB per file on MemeBox + TheGardenBux, uSalem (user id 3) no size cap on MemeBox
  (`MAX_MEME_FILE_SIZE = Infinity`; was 50 GB); pictures stay 15 MB for all; Apache now lets `/api/gardenbux/posts` through (was 64 MB, so 2 GB
  could never arrive); browser refuses too-big files at once. VPS nginx `client_max_body_size` / timeouts not in the repo (README 22.051).
- 22.050 2026-12-20 — **miniSharePatch** (Salem): Share under the product close-up's X (`?uhubproduct=<id>` / `c<id>`, never `?product=`
  = WooCommerce's; `GET /api/products/shared/:key`, `lib/product-share.ts`) and under Million-Pixel's layer 10 (`?uhubopen=millionpixel`); first
  1,000 accounts (sign-up order, existing ones included) get 3 Black PixelTickets once (`server/welcome-gift.ts`, `WelcomeGifts`, ref
  `welcome:first1000:<id>`, source `welcome`) + Salem's welcome umiMail with a "Go to the MillionPixelBoard" button. Quest 153 marked done this way.
- 22.049 2026-12-19 — unionDollars buy **PixelTickets only** (Salem; v3.6.15 ONEMOREEEE): clicking a Million-Pixel pack asks "use unionDollars?"
  only when they cover it, else the side-panel checkout (switch removed); README 23.6 "Connecting unionDollars to anything else later" (payment
  method steps + the protected `functions.php` line as a comment only, not added).
- 22.048 2026-12-19 — **v3.6.14 okayOkayOkayOneeeeMoreeee** (Salem, with all of 22.047): copy of every store umiMail (`store/store-mail.ts` →
  `StoreMailRecords`, append-only, 27 y, `/api/store/admin/mail-records`); money words show tax + card fee + 97% + 3% + unionDollars (Seller
  payouts, Release box, umiMails); debts round UP, extra = `roundingUpPenaltyFee` to `union`; payoff PixelTickets go into the inventory.
- 22.047 round 4 2026-12-19 — **unionDollars** (Salem; committed in v3.6.14): approved money = "$X unionDollars" (inventory + SellerAccount),
  `UnionDollarLog` paper copy, spend on PixelTickets (Million-Pixel "Pay with: unionDollars"), seller pays tax + Stripe fee before the 3%
  (bridge `stripe_fee`, estimate until known), refund fee → seller debt, selling paused, payoff by hand rounded down; Withdraw from unionDollars
  ("CONNECT TO unionDollars"); members' items with unionDollars = later, not built (22.049, README 23.6). Privacy page updated. Test `union-dollars-22047.test.mjs`.
- 22.047 2026-12-19 — **SellerAccount + Withdraw** (Salem; committed in v3.6.14): `SellerAccountPanel.tsx` (Bought&NotYetShipped + waiting for approval
  counted from the ledger's `union_held` rows, Approved to cash out, on its way, paid out) + Withdraw with NO approval step (`server/store/withdrawals.ts`:
  $100.00 smallest, once a week, held at once, oldest sale first via `SellerEscrow.paid_out_cents` + `SellerWithdrawalAllocations`, ledger `seller` →
  `paid_to_seller`, `fee_cents` paid by the seller); bank / debit card through Stripe Connect only, OFF until set up (`WITHDRAW_READY`, disabled button);
  no hand-send (Mark sent / Return routes off); crypto ready but commented out (`CRYPTO`); Venmo / Cash App / PayPal Payouts removed. Also: close-up
  description beside the picture; Million-Pixel Option 1 / Option 2 with the bee (`press-button-event.ts` → `activateCustomButton`); Log Out → Broadcasts
  as a visitor; README 23.4 (limits, Stripe steps, crypto ready), 23.5 (whole money path + what the Union absorbs), 24 (apps). Test `seller-withdraw-22047.test.mjs`.

- 22.046 2026-12-19 — **v3.6.13 teeeeenyTiiiinyLastOneProbablyPatch** (Salem): close-up picture + buy row share one column (Add to cart at the
  picture's bottom-left, Checkout next to it, price at its bottom-right, never wraps; description under it); close-up Checkout = whole Main Cart (as
  before, now said); TheGardenBux comments carry one picture (JPG/PNG/WebP/HEIC/HEIF, `safe-picture.ts` `PHONE_PICTURE_EXTENSIONS`, HEIC → JPG by
  new dependency heic-convert, then sharp; `GardenBuxComments.picture_url`); **README section 23 = step-by-step store guides** (side-panel checkout,
  payment → inventory, money path; seller self-withdrawal NOT BUILT YET). Test `teeny-tiny-22046.test.mjs`.

- 22.045 2026-12-18 — **v3.6.12 laaaaastPotentialPatch** (Salem A–B): close-up names its seller right-aligned under the title ("-<username>" or
  "-UnionStore"; `useSellerName`, public `GET /api/products/<id>/seller` when a list lacks the name); white +cart (`features/store/QuickAddToCartButton.tsx`,
  same 28 px as the eye) left of the eye on every far-right Union Store row and Users' Stores tile → `addToMainCart`. Test `last-potential-22045.test.mjs`.

- 22.044 2026-12-18 — **v3.6.11 ittybittylittlePatchhh** (Salem A–G): black "you claimed pixel (x, y) on layer N, colour" toast (`showUhubToast`
  tone black) + append-only `MillionPixelPaintLog` (triggers refuse UPDATE/DELETE; user-1 route `/api/million-pixel/admin/paint-log`); close-up row
  under the picture = description (Read more) · Add to cart · Checkout (`checkoutNow`, cart add `ensure: true`) · price; TheGardenBux window in
  `uhubPortalRoot()` with a big X, owner Edit (500-char description below, reorder media, delete), "Edited" (`edited_at`), comments
  (`GardenBuxComments`, soft-delete kind `gardenbuxcomment`); admin tools → Admin Hub → 🐝 TheGardenBux (`GardenBuxAdminPanel.tsx`, all posts
  newest first); carousel items for sale check out in the panel (SKU from the product page, `skuForCarouselWebsite`); panel in calm blues
  (`.uhub-checkout-blue`); green Choose files; centred "Thank-YOU, for supporting our Union!". Test `ittybitty-22044.test.mjs`.

- 22.043 2026-12-18 — **v3.6.10 reeeeealllytiiinyfix**: Main Cart Checkout looked blocked (old grey `not-allowed` CSS) and the side panel was
  portaled into `<body>` outside `.uhub-root` = unstyled and out of sight → `uhubPortalRoot()`, orange button; trashed/draft items say so,
  `wooInfoFor` also finds by `wc_product_id`; Million-Pixel cash stacks → `openQuickBuy` (only that pack in the Woo cart, panel at the pay step,
  Main Cart untouched, tickets still only after payment); product close-up = title top, picture middle, description right (none = nothing),
  Add to cart · payment · price row; Union products always "Through the Union". Test `checkout-panel-22043.test.mjs`.

- 22.042 2026-12-18 — **v3.6.9 soooooTINYYYYYYPatch** (Salem's marked-up picture): palm tree didn't light for everyone after "Open" → public
  `GET /api/features-open` + `lib/features-open.ts`; the Million-Pixel switch writes `million_pixel_open` + `gardenbux_open` (`gardenBuxOpen()`
  reads either) so one press gives everyone the palm tree (4) and the bee (14); wrench/GitHub → button 24 (page 2); palm tree yellow gradient
  `.uhub-millionpixel-button`; MillionPixelView: layers column left, pixel box right with Find a pixel (x, y) + `PixelColourPicker.tsx`, packs as
  coloured cash stacks below (`MillionPixelCashStack.tsx`); GardenBuxModal centred title/caption, green X, 14px (`.uhub-gardenbux-text14`).
  Quest 154 done. Test `million-pixel-22042.test.mjs`.

- 22.041 2026-12-17 — **TheGardenBux** (Salem): button 14 = yellow 🐝 on green for user id 1 only (`.uhub-gardenbux-button`; others keep the
  wrench) → `features/gardenbux/GardenBuxModal.tsx`; server `server/gardenbux.ts` (posts of 1–30 pictures/videos, start at +1, own votes ok;
  1 Black ticket the first time a post reaches each +10, once, ≤100 per member, umiMail; −5 only hide (tap to show, Next post, moves on like MemeBox, one post at a time) / −10 report to user id 1 / −30 remove;
  +10, remove, event ban, PermaBan, all logged with Undo in `GardenBuxAdminLog`); ledger `source = 'gardenbux'` only via a matching
  `GardenBuxRewards` row (`creditPixelTicketsIn`); Site settings p3 `gardenBuxGivingTickets` pauses; 50,000 sign-ups a day from midnight Eastern (`auth.ts` `easternDayStart`);
  Traffic page 21 (`GardenBuxTrafficPage.tsx`, `gardenbux-stats.ts`) + page 20 "From TheGardenBux". Open to all + wrench → button 24 = Quest 154
  (SecretSettings `gardenbux_open`). Test `gardenbux-22041.test.mjs`. Commit "MinininininininiUpgrade" (with 22.037–22.040), on Salem's word.

- 22.037 2026-12-17 — Million-Pixel: first-300 gift taken back once (`init-sweep-batches.cjs` `takeBackFirst300Gift`, ledger ref
  `gift-removed:first300:<id>`, bought tickets kept); gift never runs again (bring back = Quest 153). Ticket products count by NAME ending
  "= N PixelTicket(s)" (after SKU + meta; never a variation, uHub-made or seller product) in `catalog.ts` + `orders.ts` + the bridge PHP. Board still
  closed. Test `million-pixel-22037.test.mjs`. ~~Commit "v3.6.9 TITLE-PENDING"~~ (undone: no commit until Salem says push with a title).

- 22.040 2026-12-17 — Coloured PixelTickets: ONE number in the DB, shown greedily as colours (Double Diamond 1,000 … Black 1;
  `lib/pixel-ticket-colours.ts` + `TicketColourChips.tsx`, server copy `server/pixel-ticket-colours.ts`) in My Inventory, the board header,
  pack buttons and the pixel popup (cost + left after). User id 1 gives user id 3 (uSalem/Salem only) 1,941 REAL tickets once, one of each colour
  (`grantSalemTickets`, source `admin-grant`; Salem: "these are real", counted in every total). `PixelTicketLedger.source` + `balance_after`; `creditPixelTickets` adds ONLY for a paid
  order line, its exact amount, its buyer; refunds record what was really taken. Traffic page 20: tickets per colour, top 10 holders,
  top 10 per colour, sources, Ticket check (money check). Test `million-pixel-colours-22040.test.mjs`. Goes in commit "MinininininininiUpgrade".

- 22.039 2026-12-17 — Members' items already go to WooCommerce on save (no Sync now needed); NEW: each catalog sync (hourly + Sync now)
  re-sends items whose send failed (`resendFailedPushes`, catalog.ts; ≤25/run; never Trash or deleted-in-Woo). uA (user id 10, limited
  admin) has no UmiMatch (`lib/umimatch-access.ts` + server `admin-roles.ts hasNoUmiMatch`: heart greyed, never opens, no banners, phone
  button = Coming Soon, `/api/umimatch` refused, profile un-enrolled at start-up). Traffic: every Traffic viewer sees all pages (17–20 via
  `trafficWatchers`, watch only), uA all but 12 UmiMatch (Salem: don't ask about uA again). Test `store-member-wares-22039.test.mjs`. Goes in commit "MinininininininiUpgrade".

- 22.038 2026-12-17 — Home → My Inventory is real (`features/inventory/InventoryPanel.tsx`, `lib/inventory.ts`, `GET /api/inventory`); the one
  door in is `server/inventory.ts` `addInventoryItem` (once per ref; new kinds: `INVENTORY_KINDS` + `ITEM_LOOK`; tables `UserInventoryItems` +
  `UserInventoryLedger`), "Inventory needs easy way to add items, so other 10,000 buttons can add items to inventory". Pixel popup: Empty / Taken
  (by you) / Full, cost, layer, layers under it, tickets left. Traffic page 20 Million-Pixel (user id 1, `million-pixel-stats.ts`). Board still
  closed. Test `million-pixel-inventory-22038.test.mjs`. Goes in commit "MinininininininiUpgrade" (with 22.037).

- 22.036 2026-12-17 — uA follow-ups (Salem): UnionRadio#15 ban also covers anonymous posts by logged-in members (name stays hidden; lifted
  by log line, `/api/radio-mod/bans/by-log/:logId/lift`); uA reads Reports on Traffic page 15 (read-only, anonymous posters masked,
  `maskAnonymousReport` in friends.ts); uA only WATCHES Traffic (every non-GET monitor route needs a top admin, `monitor.ts` `topAdminOnly`);
  Chatroom 3 room picker readable; 14px text in Admin Hub + Traffic only (`.uhub-admin-text14` in index.css). Test `admin-text-22036.test.mjs`. Commit "v3.6.8 Miiiiniiiiipatch".

- 22.035 2026-12-17 — Same "Fix WooCommerce pictures" button now also does WooCommerce products NOT linked to the uHub (careful name match,
  `server/store/picture-match.ts`; only a clear match gets a picture, unclear ones are listed), TWINS (2026_ copy made by Send the rest → the
  ORIGINAL is kept and linked, the copy goes to WooCommerce's Trash, bridge route `duplicate-merge`; never with orders/reviews), lone matches are
  linked, and pictures with missing small copies are remade. Test `store-pictures-22035.test.mjs`. Commit "v3.6.7 miniminiminiPatch".

- 22.034 v3.6.6 2026-12-17 — Admin Hub → **adminHelp** (`features/admin-help/admin-help-pages.ts`: a page per button/Store tab/Traffic page;
  `admin-help-22034.test.mjs` fails if one is missing) and **uA (user id 10)** = high-high admin LIMITED to Traffic (pages 1–16) + Admin Hub →
  UnionRadio#15 moderation (`server/radio-moderation.ts`, `/api/radio-mod/*`; list starts at −5; delete anyone's entry, ban only logged-in
  members, anonymous posters never shown; `RadioModerationLog`). Powers: `server/admin-roles.ts`; ban `users.is_banned_from_unionradio`.
  WordPress Traffic numbers for uA via new `/uminion/v1/traffic-viewer` in `inc/uminion-security.php` (protected traffic PHP untouched).

- 22.032 2026-12-17 — Optional Quest 152 (end of Part 7): in the apps, one press of the volume buttons votes on what is playing
  (up = upvote, down = downvote; Salem confirms). Text only, no code.

- 22.033 v3.6.5 lilFix 2026-12-17 — Phones: ON AIR stacks above the mute button; the site starts UNMUTED (`media-sound.ts`); airing videos
  that start by themselves keep the engine's own mute (`setMutedWatch`, `soundOn()` in `radio-engine.ts`).

- 22.030 2026-12-17 — Front-page mic: everyone by default + Admin Hub switch `frontPageMicNeedsLogin` (Site settings → Posting, user id 1);
  its posts are "AnonymousRecording N" (counter in SiteSettings key `frontPageRecordingCounter`), card/tile show time + votes (`FrontPageStamp`).

- 22.031 2026-12-17 — Admin Hub → Store → "Fix WooCommerce pictures" (Check only / Fix; `server/store/picture-sync.ts`, bridge routes `picture-sync`
  + `picture-placeholder`): missing or broken (file gone) WooCommerce pictures get the uHub picture for every linked product; working ones never
  replaced, removed ones left alone. Bridge: picture names with spaces/commas/#, downloads via `wp_remote_get` (not `download_url`), WebP copy
  fallback, SKUs with commas everywhere. README section 21 now points to section 22 for every later update. Test `store-pictures-22031.test.mjs`
  (+ PHP harness `tests/fixtures/store-bridge-pictures-harness.php`). 181/181 ×2. Commit "v3.06.04 lilPatch".

- 22.029 2026-12-17 — Phones: big platinum Share-A-Thought record button in the account row (Salem's white circle; `FrontPageThoughtButton.tsx`):
  tap = mic + record, tap again = stop (10:00 max), then "Repeat?" or "Put it LIVE ON AIR!!" → talk queue, always anonymous + 18+ + untitled
  (server-enforced by `postedFrom=frontpage`), marked `UserBroadcastEpisodes.posted_from = 'frontpage'`. Test `front-page-thought.test.mjs`.

- 22.028 2026-12-16 — Quests file: new Part 8 "Secondary Optional Quests" (Salem): 73, 11, 88, 51, 134, 86, 49, 27, 36, 118, 43 moved there
  whole (they need Salem on the VPS or in an account); old places keep a "was here" line. Text only, no code.

- v3.6.01 miniPatch 2026-12-16 — README 22.021–22.027 (same section 22): Admin Hub → Store (user id 1) "Send the rest to WooCommerce" (new SKUs
  `2026_<NameInCamelCase>`, exact-name joins, missing pictures copied) + WooCommerce items editor (name, SKU, slug, prices, shipping, descriptions,
  pictures; saved in WooCommerce and on the linked uHub product; `server/store/woo-editor.ts`, PHP routes product-get/-edit/-set-sku/-picture);
  Admin Hub Alerts button; chat "Anonymous Ppl: N" (Quest 149 done); emojis cached 24 h; Quest 150 before the firewall; Quest 26 calmed (Salem holds
  every admin name: never raise it as a flaw). Tests 174/174 ×2.

- 22 2026-12-16 — branch named by Salem at the end, README section 22 (22.001–22.020): batch 1 security sweep (anonymous chat bans/shows/episodes,
  owner fixes, private paths refused, JSON squeezed, secret scan on GitHub, preview secret in `.env`; Quests 30, 52, 55, 70, 71, 121 code), Quest 26
  moved to optional; batch 2 (commented-out code + 24 `includes/*.php` deleted, legacy radio removed, phone/computer recordings with first-bytes
  check; Quests 79, 82, 114, 135); batch 3 (email or phone at sign-up + nudge, Alerts page 4, privacy page browser list, accessibility, a password
  per chat room; Quests 63, 75, 87, 120); batch 4 (year-long upload cache, 60 s public lists + 304s; Quest 5 code side, Quest 88 written options).
  New Quests 149–151. Tests 173/173 ×2.

- V3.06 2026-12-15 — branch `V3.06-TeenyTinyUpgrade`, README section 21 (21.001–21.031): WooCommerce source of truth + SKU sync, right-side
  checkout panel (Stripe), seller escrow 97/3, log-first store actions (7 d / 90 d / 27 y), PixelTickets bought (first 300 got 1), UmiMail queue with
  hidden weekly immediates, security (no fallback JWT, 7-day cookie, token_version, CSRF origin guard, Chatroom 3 on server, Apache headers/limits,
  port 4002 on 127.0.0.1, sqlite-web passwords), named WordPress volume, page001 removed, front-page.php cleaned, PWA + Android/iPhone apps.
  Second round (21.025–21.028, Salem's answers): Sales Section + photo + release exact 97% or deny/full refund + WalletLedger; 30-day erase
  of deleted accounts; privacy page (under 13, contact); Traffic → Store sales (user 1). Quest 53 moved to optional; Quests 137–145 added.
  Round 4 (21.029–21.031): priority sale/receipt/failed/approved umiMails, 7-day ship rule + reminders, up to 5 photos at 15 MB, money trail
  (paid_to_seller, refunded_to_buyer) + no-overspend guards + money check, error tracing pages + `v306-everything.test.mjs`. Quest 139 done; 146–148 added.

- 13.060 2026-12-15 — Salem A–J after 13.059: Admin Hub switch "Logged-out visitors can read the World Feed" (user 1); +18 badge only on the
  front page while the uHub is closed (engine checks `/now` every 60 s there); Quests 134 (fake visitor address), 135 (recordings from other
  devices), 136 (5 GB videos, optional); preview restored again, Salem's host kept as user 1 (never write its name/password anywhere). Tests 145/145.

- 13.059 2026-12-15 — Salem round 6 (A–II): recorded talks → `.m4a` + heavy media logs (play now verified); Go-Live! (camera, channel 1 alone /
  else 3, muted takeover on phones) + unionTV#15 shows/episodes, follows, 18+ toggle + "+18" badge, Post Anonymously, visitor posting switches
  (Admin Hub page 3), Admin Hub split into 3 pages, Draft uminionMail, projector button 15; net dislikes on Go-Live!/TV/MemeBox + Undelete/visitor
  bans; My stuff + account delete (username kept taken); limits 60 / 5,000 / 15 MB via `safe-picture.ts`; 1 MB bodies, headers + report-only
  CSP, login lock 5 tries / 3 h, sign-ups 10 per 30 days / 20 per connection; Quests 113, 34, 74, 35, 37, 40, 115, part 120/61/64/72; logs
  volume. Tests 144/144; preview restored from the backup volumes (all throwaways gone).

- 13.058 2026-12-15 — Salem round 5 (A–U, AA–GG): channel 2 "could not start" fixed (hidden preload player removed, fetch warm-up, one retry);
  small live tiles grid; purple controls + vertical header ticker; unmute → far right #15 with LIVE NOW bar; umiMail (3 days / saved 3 years,
  follower notices, block); Edit Br. & Ep. Imagery window (3 renames, delete → DeletedContent); Play All (> / <); Coming up tiles; store titles
  (Site settings page 2); phone up-top banners; phone Traffic button; red heart; politics filter commented out. Quests: "Code it touches" on
  every quest, 120 Accessibility (security top 10), 121 security audit, Part 6 UnionPolitic#19 (122), 123 welcome umiMail, 124–133 radio extras;
  Optional = Part 7, very last = Part 8. Tests 137/137. Preview restored from the backup volumes (throwaways gone).

- 13.057 2026-12-14 — Salem A–M after 13.056: uploads ≥ 7 s ("Min Upload Time: 7-Seconds Please" grey+orange toast, `lib/uhub-toast.ts`);
  admin-restored items never auto-deleted again (`keptByAdmin`); "I'm here"/browser-health notes in totals only (`QUIET_ROUTES`), hidden idle
  tabs quiet; My Broadcasts tab = mic + orange plus, tab row wraps; phone gold/platinum UnionRadio + Admin button (right of More) + Traffic in
  Admin Hub; 5 skipped tests deleted; shared-link race + phone Traffic-behind-Admin-Hub fixed; Quests Part 5 = Apps (118), Optional = Part 6;
  README section 21 WooCommerce game plan. Lag measured in every browser test (goal 0.33–0.50 s, fail > 0.75 s). Host for Salem `uur56hostx1gpm`.

- 13.056 2026-12-14 — Salem A–G + AA–RR: unmute button (avatar corner / phone ON AIR chip) + UnionRadio takes the UnionNews top while live
  (Broadcast button = UnionNews + 1 h rest; member switch `users.unionradio_takeover`); header layout; mini bar gone; one tab row + List/Tile
  tiles + share links + My Broadcasts inside UnionRadio; thumbs after listening; Admin Hub Site settings (`SiteSettings`); gold/platinum radio
  button; uploads cleaned (FF); deletions undoable (`DeletedContent`); no read receipts; ghost/link buttons; account numbers hidden; front-page
  Logout link commented out (Salem's OK). Big-test fixes: soft-delete deadlock, old episode route, takeover tabs, squeezed compact top.
  Quests 118 (app), 119 (tile colours), 117 done. Throwaways `uur56…` ids 844–974 (host for Salem: `uur56hostxim8c`).

- 13.055 2026-12-14 — Salem A–P: green thumbs (net dislikes 5 hide / 10 auto-report / 30 delete; `server/community-votes.ts`) on chat, World Feed,
  episodes + talks (hidden audio: "Play anyway"); message menu Reply/thumbs/Block/Report; member-made chat rooms + room bans (`user-chatrooms.ts`);
  report groups + ban from chats / World Feed / PermaBan; World Feed "Log-in to: View & Use"; who heard each airing (`unionradio-audience.ts`,
  logs `radio_audience`); talk queue cap 500 + peaks; U pulses while see-through; middle scrollbar TRIAL (`BOOK_SCROLLBAR`); 24 `includes/*.php`
  COMMENTED OUT; Quests 113–117. Protected PHP files rule (below). Fixes from the big test: popovers/selects/tooltips go into the `.uhub-root`
  box (`lib/uhub-portal.ts`; they were unstyled), book scrollbar snaps by itself (mandatory snap pinned it). 104 throwaways `uur55…` (740–843) kept.

- 13.054 2026-12-14 — UnionRadio round 2 (Salem A–S): old front-page radio + pause guard + old `UnionRadioPlayer.tsx` + 4 old routes COMMENTED OUT
  (delete before the push); streamed-upload list + test; Traffic page 15 UnionRadio (7 d / 90 d logs); U pulses only with the hub closed; <Rewind,
  <<Rewind, Go live, own-time listening; 10 talks per member; reports carry IDs, admin delete by ID; profile favorites + Top 3 + preview window;
  24 own radio emojis; 44 WAVs in the preview legacy archive; owner delete of someone else's episode now 404; Quest 112 (GIF rotation).

- 13.053 2026-12-14 — UnionRadio rebuilt (Quests 48/78/80/81, most of 79): channels (most favorites = Ch 1, talks = Ch 2), talks FIFO ≤10 min,
  episodes ≤60 min (air now / schedule), favorites of broadcasts, follows, reminders, archive search + tag stations, covers, Media Session, U pulse;
  legacy URTesting rows in the preview only; optional Quests 90–111. Fixes: upload handler swallowed radio uploads; front-page play-guard blocked it.

- 13.052 2026-12-14 — front-page.php loads `db.Conn.Ver01.php` softly (missing/refused/broken → page still loads; old PHP forms paused).

- 13.051 2026-12-14 — Optional Quest 89: front-page `label { opacity: .4 … }` leaks into the uHub (where seen + files it can reach + fix).

- 13.050 2026-12-14 — UmiMatch "Undiscoverable" switch (off by default; out of Discover/map/new swipes, matches + chats keep working);
  UmiMatch switches readable (front-page `label` opacity leak); **all 600 preview throwaway accounts (ids 23–622) and their data/files removed**.

- 13.049 2026-12-14 — Front-page big U centred in the visible window (`#uhub-body-avatar` max-width); page min-width 1275 px unchanged.

- 13.048 2026-12-14 — UmiMatch map fog: grey mist → heat colours (hot red core, orange swirls, amber edge); "u" username prefix is core (rule).

- 13.047 2026-12-14 — Bans as 0/1 switches on `users` (flip by hand in uhub-sqlite-web; PermaBan = whole site + black/orange notice, UmiMatch ban =
  notice on the UmiMatch button); UmiMatch match list reads only the newest message per match + live list updates; heavy load test (API ~10 ms/request;
  Apache prefork workers are the limit → Quest 88); `scripts/logs-review.cjs` + README section 19 (**when production logs are brought over, review
  them and report what needs addressing**); local `npm ci` (sharp works, 101/0 tests); UnionRadio findings + Quests 78–82 (not built), 83–87;
  Quest 73 → Part 2 "WooCommerce email". More preview throwaways `q47…`.

- 13.046 2026-12-13 — Traffic pages 12 UmiMatch, 13 MemeBox (clicks, votes, views per post, 24 h–1 year; `MemeBoxPostViews`), 14 Databases + ports
  (up/down, every port + where to change it); schema guard (68 tables / 468 columns checked on start + every 5 min, alert on a gap; init-data now
  adds `users.phone_number` + 3 episode tables for old DBs); user 3 uploads >20 files → "." posts of 20, 5 min apart (`MemeBoxPostQueue`);
  PermaBan never saves the admin's own address. Quests 73 (mail plugin), 74 (MemeBox upload cleaning), 75 (more alerts), 76 (>10 per post), 77 (sharp).

- 13.045 2026-12-13 — MemeBox: new members could not post (stale `users` foreign key inside memebox.sqlite; repaired once on start after a backup,
  `dropStaleUserReferences`); MOV accepted (stored as MP4); user 3 has no per-meme file limit; JPG/PNG/GIF/MOV + WebP-on-screen/original-on-click
  checked, test posts deleted. Traffic pages 10 (members, funnel, come-backs) + 11 (WooCommerce, email), alerts (2 failures → email + red dot),
  backup age, per-container numbers; `users.signed_up_at`. PermaBan stays ON. Optional Quest 72 (z-index ladder). More throwaways `t45…`.

- 13.044 2026-12-13 — Big pre-prod test (API 154/154, browser 31/31, preview only); Friends rebuilt (requests, friends-only DMs, block, report,
  Admin Hub → Reports with talking ban); chat sockets limited to real rooms (could join private rooms), anonymous names no longer show the account
  number; popovers on top layer; PermaBan ON + Lift ban; reactionEmojisButton → Admin Hub; Traffic window 9 health pages + `logs.sqlite`;
  Quests 70 (exposed keys) + 71 (row-level security). More preview throwaways `t44…`/`ut44u…`.

- 13.043 2026-12-13 — UmiMatch round 4: night-lights map + fog (misty until swiped through; newcomers re-fog), photo likes (+note), voice notes
  (1/day = a like; heard after matching; Keep/Delete/Report; 7 days), Make Art Together (random games only; once per match; `UmiMatchArt.tsx`),
  admin-uploaded reaction emojis (reactionEmojisButton). No swipe sounds; no game picking (Salem). More preview throwaways `umi4…`.

- 13.042 2026-12-13 — TrafficButton (uHub top-left quadrant, old "Admin Coming Soon" slot → `hub/TrafficModal.tsx`; WordPress counts in `astra-child/inc/uminion-traffic.php` and answers `/?rest_route=/uminion/v1/traffic` only after uhub-api confirms a high-high-high admin; counts only); UmiMatch round 3
  (prompts + answer likes, voice, photo backs, interests, intention, game invites/matches + tic-tac-toe, reactions (README 17.1), scam shield +
  scamMessagesButton, heat map/pulse/drawn area/hide town+marker, arrows, Supah 3/day, PermaBan OFF until Quest 66); MemeBox re-open fix; Quests 63/66–69.

- 13.041 2026-12-13 — Hub split (custom-buttons/, hub/, unionradio/; Home + About/Terms windows lazy); carousel lists fetched once + 60 s server cache;
  UmiMatch round 2 (never-signed-up rows deleted on start, one-step undo, Supah-Interested, swipe-only match screen, profile view, no read receipts,
  notifications, user-1 Reports with archive/delete/removeUser/PermaBan + weekly packing); Quests 16/20/28/29/62/63 notes, new 64 (CSS) + 65 (push).
  Throwaway accounts UmiTester01–20 exist in the LOCAL preview only — remind Salem to delete them (preview restore does it).

- 13.040 2026-12-12 — Quest 62 UmiMatch overhaul (Settings save bug: missing columns; own lazy folder `features/umimatch/`; rounded location; Discover filters/undo;
  match-only live messages; block/report; 18+ gate; photo checks); Quests 12/25/31–33 ticked; README section 16 (preview vs production) + 17 (UmiMatch); Quest 63 (privacy).

- 13.039 2026-12-12 — Six old `MainHubUpgradeV001For…` files deleted (nothing connected); Quest 42 done, warning #5 removed; README preview-vs-production section; Quests 60 (security) + 61 (extras).

- 13.038 2026-12-12 — uHub ran twice in prod (chunks imported `uhub.js` w/o `?ver`) → loader entry `boot.ts` + boot guard; site pictures get `?v=`;
  Admin Hub → `AdminHub.tsx` (lazy); six old files rechecked + commented; quest moves (3 done; 5/11 → Part 2; 50/47/10 → Extras; 21 → Security; 54 → Extras top 10).

- 13.037 2026-12-12 — Quest 18 moved to Optional Extras (Salem).
- 13.036 2026-12-12 — Quest 25 step 2: Million-Pixel → `MillionPixelView.tsx`, Snake (+ its state) → `SnakeGame.tsx`, both lazy-loaded.
- 13.035 2026-12-12 — Read-only production checks: HTTP/2 on, nginx gzips uhub.js, WebSocket handshake 101 (Quest 42 nginx step not needed).
- 13.034 2026-12-12 — Quests file: 13 + 14 called done; 20/41/19 → top of Optional Extras, 11 → its end; Quest 54 tracking ideas.
- 13.033 2026-12-12 — Quest 21 (part): 42,038 `node_modules` files untracked (`git rm --cached`); tracked DBs left for a VPS check.
- 13.032 2026-12-12 — Quest 12 (part): Pantry/UmiMatch maps lazy-loaded into `dist/chunks/`; `uhub.js` 1.29 → 0.91 MB.
- 13.031 2026-12-12 — Quest 25 step 1: stores window → `QuadrantsModal.tsx`; `ALL_STORES`/`Product` → `stores-data.ts`.
- 13.030 2026-12-12 — Quest 5 code side (year-long cache for WebP copies, versioned bundle, chunks; 7 days broadcast pictures); Quest 10 favicons.
- 13.029 2026-12-12 — Quests 22/23/24: five unused files deleted, debug patches removed, one login check + secret reader.
- 13.028 2026-12-12 — Quest 59: chat shows newest 10 of today fast (one connection, remembered rooms, empty room no longer spins).
- 13.027 2026-12-12 — Lag work called done for the birthday (Salem); new Quest 59 (chat shows newest messages fast) is NEXT after the push.
- 13.026 2026-12-12 — Lag session 5: stores window 654 ms → 79–109 ms (batched 31-store load, page-change transitions, Everything list in steps).
- 13.025 2026-12-12 — Standalone pantry bundle rebuilt; Quests Part 5 "Optional Extras" (56–58, after security); emoji cache note in Quest 5.
- 13.024 2026-12-12 — Final lag batch: no picture queues (stores load all at once), skeletons instead of loading text, pantry fetched
  once + gzip + canvas pins (all at once), 1.5 s countdown, chat WebSocket verified, per-carousel timers (no `flushSync`), more WebP; Quest 55 added.
- 13.023 2026-12-12 — Security reordered: 51 (/data follow-up) on top, new 52 (close all openings), 53 (DBs in own folder), then 49; firewall 36 last; new 54 (logs, 7 days, before security).
- 13.022 2026-12-12 — Quests file: Quest 47 moved to Part 2 (after Quest 16) with picture-handling notes; new security Quest 51 (lock down /data).
- 13.021 2026-12-12 — `/data` serves only picture folders (it served the whole data folder); README 13.000 warning #4 until pushed.
- 13.020 2026-12-12 — Quests 6/7/9: error-only query log, WAL on both SQLite connections, chat index, uploads to temp files.
- 13.019 2026-12-12 — Quests 14/42: 7-day cache headers for site pictures (Apache `headers`); chat polling → WebSocket upgrade.
- 13.018 2026-12-12 — Quest 46: 10,000-button grid redraws alone while scrolling (CustomButtonGridHost + tiny store).
- 13.017 2026-12-12 — Quests 3/10/45: `picture-assets.ts` WebP copies of uploads; product thumbnails load near screen, 90 s timeout.
- 13.016 2026-12-12 — Quests 2/8: MemeBox feed 10+10 batched (26.2 MB → 3.9 KB); base64 pictures moved to files (backup first).
- 13.015 2026-12-12 — Quest 50: /includes pictures → WebP; lossless originals store (`make-original-pictures.cjs`, VPS step in
  README); tapestry retired (T-shirt); UnionRadio paused; Quests 48–50 added.
- 13.014 2026-12-12 — Lag session 3 after L1: 312 MB (236 MB = MemeBox feed × 9), worst freeze 4.6 s. Added Quest 46 (10,000-button
  scroll redraws hub) and Quest 47 (preview data copy lacks uHub `uploads/` → 440 product images 404 in preview only).
- 13.013 2026-12-12 — Quest 1: removed the forced reload 6 s after first visit (`main.tsx`); old test kept struck out as
  "out of date". Rebuilt `dist/`.
- 13.012 2026-12-12 — Quest 44: store pictures shown as small WebP copies from `/includesUserPictures/` (in git, copied by both
  Dockerfiles; made by `scripts/make-web-pictures.cjs`); clicking a zoomable image opens the original (`data-original`).
  init-data migration `web-pictures-v1` rewrites saved carousel/broadcast links. Added Quest 45.
- 13.011 2026-12-12 — Quest 39 DONE: prod-data baseline (780 MB, 400 s freezes, API 57.7 s). #1 culprit = 378 MB/40 MB PNGs in
  /StoreProductsAndImagery → new Quest 44; recommended lag order is at the top of Quests Part 1.
- 2026-12-12 — Added Quest 43 (very last, after security): move content out of /root/private-includes. Idle sample:
  page froze 69 s in 6 min (worst 29.5 s) with prod data.
- 13.010 2026-12-11 — Prod data copy loaded into LOCAL preview volumes only (never in repo/git); restore steps in README.
  Found: /api/memes/posts/viral = 26.8 MB / ~10 s per request.
- 13.009 2026-12-11 — Quest 4 done: DNS/headers show the VPS serves uminion.com; page001 has an expired SSL cert.
- 13.008 2026-12-11 — Quest 39 part 1: preview-only lag tracker (browser meter + server tracker + lag-watch.mjs).
- 13.007 2026-12-11 — Added README section 15 (Salem's VPS architecture) + cross-check; warning #3 (anonymous WP
  volume); Quest 41; section-15 notes in Quests 4, 5, 15, 19, 20, 21, 27, 36.
- 13.006 2026-12-10 — Added README section 14: Salem's Hostinger VPS explanation (authoritative server map).
- 13.005 2026-12-10 — Moved the warnings block into README section 13 as 13.000 Open warnings.
- 13.004 2026-12-10 — README open warnings block; Quests 39 (lag tracking, top) and 40 (preview guard); Quest 17
  marked dangerous (keep the user-1 gate until done).
- 13.003 2026-12-10 — Quests upgraded to 38 (cache plan, UnionNews#14/store loading, Million-Pixel, Astra); README
  section 13 renumbered to 13.00N.
- 13.002 2026-12-10 — Added README section 13 (Change log), this file and the Quests file.
- 13.001 2026-12-10 — Re-enabled uHub Log In / Sign Up (reverted the `AUTH_FLOW_DISABLED` / disabled-button change from
  commits b988c095 + 8a1facb9 in `App.tsx` and the main hub file; rebuilt `dist/`). Verified in local preview;
  Salem pushed and confirmed it working in production on 2026-12-11.
