# CLAUDE.md — working notes for AI coding sessions

Loaded automatically at the start of every Claude Code session in this repo. Keep it short and current.
The full architecture guide is [README.md](README.md); the code is the final authority. **After every change
we make, update the "Change log" and any section below that the change affects.**

## Architecture in one screen

- WordPress (Astra child theme, MySQL) serves the page: `wp-content/themes/astra-child/front-page.php`
  (~13k lines: legacy PHP login, CSS, legacy UnionRadio JS calling `includes/*.php`). Production mounts
  `/root/private-includes` over `includes/`, so the live PHP endpoints are NOT necessarily the repo copies.
- uHub = React/Vite app in `includes/uhub` mounted into `#emojiLineForGitHubQuest34onFrontPage001`.
  Almost all UI lives in `src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx` (~6k lines).
  The MemeBox is a SEPARATE React root (`TheMemeBoxRenderer.tsx`); auth is a module-level store (`hooks/useAuth.tsx`).
- uHub API = Express 5 + Kysely + Socket.IO in `uhub-api` (port 4001). SQLite: `database.sqlite` (accounts/most data),
  `memebox.sqlite`, `usersAddedProfileAndCoverImages.sqlite`; media under `DATA_DIRECTORY/uploads`.
  Schema changes go in `scripts/init-data.cjs` (idempotent), not only `server/db-types.ts`.
- Pantry Finder: `includes/pantry-finder` (also imported directly into uHub) + `pantry-api` (port 4000, own SQLite).
- Apache proxies `/api`, `/socket.io`, `/data` → uhub-api and `/pantry-api` → pantry-api.

## Rules that bite

- **Frontend `dist/` is committed and is what ships.** After editing `includes/uhub/src` (or pantry components
  used by uHub) run `npm.cmd run build` in `includes/uhub` and commit `dist/`. Docker does not run Vite.
- **`node_modules` is tracked in git** (despite `.gitignore`). `npm ci` rewrites thousands of tracked files
  (mostly line endings). After installing, `git checkout -- <pkg>/node_modules` to drop that churn; the
  newly added ignored packages remain. Local `includes/uhub/node_modules` needed `npm ci` (leaflet was missing);
  local `uhub-api/node_modules` lacks `sanitize-html` (breaks `startup-api.test.mjs` locally).
- Edit `MainUhubFeatureV001…` files. `MainHubUpgradeV001ForMyProfileModal`, `…SisterUnionRoutes`, `MyStoreView`,
  `MyStoreAddProductForm`, `MyStoreProductSection` are unused.
- 10,000 buttons: page→slot map `hardCodedCustomButtonPages` + `additional-hard-coded-custom-button-pages.ts`;
  all clicks go through `activateCustomButton()`. Center view = `centerView` + `broadcastView`.
- Roles: `is_high_high_high_admin` (top: main store, Admin Hub, UnionNews#14 images) > `is_high_high_admin`
  (regional stores 1–30) > `is_high_admin`.
- Deploy: push/merge to `main` → `.github/workflows/deploy.yml` → `scripts/deploy-vps.sh` on the Hostinger VPS
  (Docker Compose rebuild, health checks, served-bundle byte check). Salem pushes; Claude does not.
- Tests: `node --experimental-vm-modules --test tests\<file>.test.mjs` from `uhub-api`.

## Work plan and Salem's decisions

- **All planned work lives in [Quests-To-Tackle-On-Before-3rd-Birthday.md](Quests-To-Tackle-On-Before-3rd-Birthday.md),
  in priority order (lag → stores/WooCommerce → reliability → security last).** Do one quest at a time, and only
  after Salem gives the go-ahead. Quest numbers are permanent IDs; file order = priority. First up: Quest 39
  (live lag-tracking session, preview-only tracker + `lag-trace.jsonl` Claude reads live), then Quest 1 (6 s reload).
- README 13.000 "Open warnings" (first in section 13) lists open dangers (no code-level preview/production guard → Quest 40;
  Million-Pixel free tickets → Quest 17). A quest that fixes a warning removes it in its section 13 entry.
- Canonical domain is **uminion.com** (page001.uminion.com doesn't exist). No `page001` anywhere: links, DB rows,
  AND internal identifiers like `emojiLineForGitHubQuest34onFrontPage001` get renamed (Quest 15).
  Cart links are `https://uminion.com/cart?add-to-cart=SKU`.
- MemeBox redesign (Quest 2): 10 posts + up to 10 user posts, load just in time, rotate entries, comments on demand.
  Salem rejected: sharing one copy of posts across MemeBoxes, and paginating posts.
- Million-Pixel must give NO free PixelTickets (currently `ensureInventory` grants 1000); tickets only via a verified
  payment webhook (Quest 17). There are no webhooks anywhere in the code yet.
- **VPS map: README sections 14 + 15 (Salem's, authoritative).** Stack `uminionclassicv001` serves uminion.com incl.
  WordPress+WooCommerce (`uminiondb` in shared `container_uminionmysql`). Never prune volumes / `down -v`; never touch
  `/root/private-includes`. Later contributors start at README section 16.
- **Prod WordPress `/var/www/html` is an ANONYMOUS volume** (holds WooCommerce + Astra parent + uploads). `up -d` keeps it;
  `compose down` then `up` loses it → README 13.000 warning #3, Quest 41. deploy-vps.sh only uses `up -d` (safe).
- Repo is PUBLIC on GitHub: never put secrets, and think twice about exploit detail, in committed docs.
- Hosting still partly unclear (Quest 4): Hostinger Business Web Hosting WordPress (LiteSpeed Cache, free CDN, maybe WooCommerce)
  vs the VPS Docker stack. Salem approved turning on free Hostinger/LiteSpeed cache features once recovery is done.
  Never run `docker prune`. Cloudflare is not approved yet.
- Every change: add the next numbered entry to README.md section 13 (13.001, 13.002, …; section 13 = Salem + Claude,
  sections 14–15 = Salem's VPS docs; later contributors use section 16, 17, …) with how to undo it, AND a line in the log below.
- Salem pushes to GitHub after checking the local preview. Before launching the preview, stop the old
  `F:\testing002` stack (`docker compose -p uminionswebsite stop`; it has `restart: always` and holds port 4002).
  The launcher rebuilds `includes/pantry-finder/dist` with line-ending noise: `git checkout -- includes/pantry-finder/dist`.

## Change log (newest first; full entries with undo steps in README.md section 13)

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
  awaiting production confirmation by Salem.
