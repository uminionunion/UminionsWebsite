# Code origins: what is original, what is ours

<!-- Made by umiro/itemAndSprite_List/tools/compare-code.py on 2026-12-31. Remade each run; notes go in README.md. -->

umiRO runs on free open-source code that the builds download and then change. The repository never stores that original code. It only stores our patches and our own files. This page compares each original with the copy umiRO really runs, file by file. "Common" lines are blank lines, lines of only brackets and commas, and tiny words like `}` or `end;`. Nobody owns those, so they are counted on their own. Gravity's art, maps and sounds are not code and are not here (see the other lists in this folder).

**The short version:**

- **rAthena (game server):** 4,926 files unchanged, 12 changed, 0 removed, 4 new of ours. 2,779,333 original lines: 2,779,326 still the same (388,913 of them common), 575 changed or added by us (101 common), 7 removed.
- **roBrowserLegacy (browser client):** 1,643 files unchanged, 18 changed, 0 removed, 0 new of ours. 705,726 original lines: 705,706 still the same (170,795 of them common), 838 changed or added by us (99 common), 20 removed.
- **roBrowserLegacy-RemoteClient-JS (file server):** 39 files unchanged, 0 changed, 24 removed, 0 new of ours. 10,199 original lines: 7,918 still the same (2,397 of them common), 0 changed or added by us (0 common), 2,281 removed.
- **Our own code (repository):** 237 files, 221,668 lines (10,344 common). 38,458 of those lines are documents (.md).

So almost all engine code is still the original. Not counting common lines, 2,925,324 original lines are still theirs. In rAthena that is 1,364,128 lines of database tables (`db/`), 616,760 of stock NPC scripts (`npc/`), 253,306 of C++ source (`src/`) and the rest in libraries, settings and documents. In roBrowser, 508,174 lines of its `src/`. Our edits inside the engines' own files are small: 927 lines. We also add 4 new files of ours to rAthena's source (486 lines, copied from `umiro/rathena/tools/`). Most of umiRO lives in our own files instead (last table).

## Where each original came from

- rAthena (game server, C++ and scripts): commit 1c33058 (2026-12-03), as pinned in `umiro/rathena/Dockerfile`. Changed by 5 patch steps in that Dockerfile. Licence: GNU GPL version 3.
- roBrowserLegacy (browser game client, JavaScript): commit 88981ff (2026-12-22), as pinned in `umiro/client/Dockerfile`. Changed by `umiro/client/robrowser/patch-skin-tone.mjs`, `patch-uminion-login.mjs` and `patch-umiro-ui.mjs`. Licence: GNU GPL version 3.
- roBrowserLegacy-RemoteClient-JS (hands the game files to the browser, JavaScript): commit 0dd3a3f (2026-09-29), as pinned in `umiro/client/Dockerfile`. Used as it is; our launcher `umiro/client/umiro-client.mjs` sits next to it. Licence: GNU GPL version 3.

All three are GNU GPL version 3: we may use and change them, and our changed copies stay under that licence. Only code we write fresh is fully ours. That is why the plan in umiro-naming-plan.md rewrites, not just renames.

How to read the tables: **Same** = original lines we kept. **Changed by us** = lines we wrote or rewrote inside that copy (a changed line counts once as changed and once as removed). The number in brackets is how many are common.

## rAthena, by folder

Compared: the clean checkout against the copy in the `umiro-world:loki` image, with its source rebuilt by the Dockerfile's own patch lines. Left out: build output (programs, `obj` folders, logs, `Makefile`, the `import` folders made at start-up) and `npc/custom/umiro` (our scripts, counted under our own code). At start-up umiRO also adds one `import:` line to `npc/scripts_custom.conf` and writes the `import` files from `umiro/rathena/worlds/` (rAthena's own way to change settings without touching its files).

| Folder | Files unchanged | Files changed | Files removed | Files ours | Original lines | Same (common) | Changed by us (common) | Removed lines |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| .github | 15 | 0 | 0 | 0 | 1,017 | 1,017 (154) | 0 (0) | 0 |
| 3rdparty | 442 | 0 | 0 | 0 | 136,766 | 136,766 (40,743) | 0 (0) | 0 |
| conf | 73 | 0 | 0 | 0 | 21,955 | 21,955 (2,757) | 0 (0) | 0 |
| db | 205 | 0 | 0 | 0 | 1,382,228 | 1,382,228 (18,100) | 0 (0) | 0 |
| doc | 114 | 0 | 0 | 0 | 30,413 | 30,413 (7,048) | 0 (0) | 0 |
| npc | 1,178 | 0 | 0 | 0 | 819,886 | 819,886 (203,126) | 0 (0) | 0 |
| sql-files | 107 | 0 | 0 | 0 | 6,164 | 6,164 (679) | 0 (0) | 0 |
| src | 2,739 | 12 | 0 | 4 | 365,638 | 365,631 (112,325) | 575 (101) | 7 |
| tools | 34 | 0 | 0 | 0 | 2,613 | 2,613 (577) | 0 (0) | 0 |
| (top files) | 19 | 0 | 0 | 0 | 12,653 | 12,653 (3,404) | 0 (0) | 0 |
| **All** | **4,926** | **12** | **0** | **4** | **2,779,333** | **2,779,326 (388,913)** | **575 (101)** | **7** |

22 binary files (not compared line by line): .dll 6, .lib 6, .dat 5, .png 2, .mwb 1, .vpp 1, .scpt 1.

### Every changed, new or removed file (rAthena)

| File | Original lines | Same | Changed by us (common) | Removed |
|---|---:|---:|---:|---:|
| `src/custom/script.inc` | 19 | 19 | 38 (4) | 0 |
| `src/map/skill.cpp` | 16,344 | 16,341 | 15 (2) | 3 |
| `src/map/battle.cpp` | 9,230 | 9,230 | 9 (1) | 0 |
| `src/map/pc.cpp` | 16,173 | 16,172 | 6 (0) | 1 |
| `src/map/status.cpp` | 16,511 | 16,510 | 6 (1) | 1 |
| `src/custom/script_def.inc` | 11 | 11 | 4 (0) | 0 |
| `src/map/guild.cpp` | 2,763 | 2,763 | 4 (2) | 0 |
| `src/char/char_logif.cpp` | 891 | 891 | 2 (0) | 0 |
| `src/common/mmo.hpp` | 1,219 | 1,218 | 1 (0) | 1 |
| `src/login/login.hpp` | 241 | 240 | 1 (0) | 1 |
| `src/map/mob.cpp` | 7,380 | 7,380 | 2 (0) | 0 |
| `src/map/script.cpp` | 28,660 | 28,660 | 1 (0) | 0 |
| `src/map/umiro_races.hpp` (new, ours: copied from umiro/rathena/tools/umiro_races.hpp) | 0 | 0 | 250 (46) | 0 |
| `src/map/umiro_teams.hpp` (new, ours: copied from umiro/rathena/tools/umiro_teams.hpp) | 0 | 0 | 130 (25) | 0 |
| `src/char/umiro_slots.hpp` (new, ours: copied from umiro/rathena/tools/umiro_slots.hpp) | 0 | 0 | 59 (12) | 0 |
| `src/map/umiro_skull.hpp` (new, ours: copied from umiro/rathena/tools/umiro_skull.hpp) | 0 | 0 | 47 (8) | 0 |

## roBrowserLegacy, by folder

Compared: the clean checkout against the patched source the client image is built from. Left out: `node_modules` (downloaded libraries), `dist` (build output) and `package-lock.json` (a generated list).

| Folder | Files unchanged | Files changed | Files removed | Files ours | Original lines | Same (common) | Changed by us (common) | Removed lines |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| .github | 18 | 0 | 0 | 0 | 1,146 | 1,146 (241) | 0 (0) | 0 |
| .vscode | 2 | 0 | 0 | 0 | 41 | 41 (15) | 0 (0) | 0 |
| applications | 40 | 0 | 0 | 0 | 16,317 | 16,317 (4,170) | 0 (0) | 0 |
| custom | 1 | 0 | 0 | 0 | 59 | 59 (15) | 0 (0) | 0 |
| docs | 37 | 0 | 0 | 0 | 6,882 | 6,882 (1,798) | 0 (0) | 0 |
| rathena | 4 | 0 | 0 | 0 | 51 | 51 (8) | 0 (0) | 0 |
| roBrowserLegacy-RemoteClient-PHP | 1 | 0 | 0 | 0 | 0 | 0 (0) | 0 (0) | 0 |
| src | 1,413 | 18 | 0 | 0 | 669,755 | 669,735 (161,561) | 838 (99) | 20 |
| tests | 101 | 0 | 0 | 0 | 8,685 | 8,685 (2,386) | 0 (0) | 0 |
| vite | 2 | 0 | 0 | 0 | 59 | 59 (21) | 0 (0) | 0 |
| (top files) | 24 | 0 | 0 | 0 | 2,731 | 2,731 (580) | 0 (0) | 0 |
| **All** | **1,643** | **18** | **0** | **0** | **705,726** | **705,706 (170,795)** | **838 (99)** | **20** |

25 binary files (not compared line by line): .png 21, .ico 1, .gif 1, .jpg 1, .wasm 1.

### Every changed, new or removed file (roBrowserLegacy)

| File | Original lines | Same | Changed by us (common) | Removed |
|---|---:|---:|---:|---:|
| `src/UI/Components/CharCreate/CharCreateCommon.js` | 1,122 | 1,116 | 601 (56) | 6 |
| `src/UI/Components/WinLogin/WinLoginCommon.js` | 210 | 208 | 38 (9) | 2 |
| `src/Engine/CharEngine.js` | 860 | 857 | 36 (7) | 3 |
| `src/Engine/LoginEngine.js` | 1,120 | 1,120 | 39 (10) | 0 |
| `src/UI/Components/CharSelect/CharSelectCommon.js` | 1,551 | 1,551 | 36 (7) | 0 |
| `src/UI/Components/WinLogin/WinLoginV2/WinLoginV2.css` | 85 | 85 | 17 (1) | 0 |
| `src/Controls/EntityControl.js` | 610 | 610 | 16 (3) | 0 |
| `src/UI/Components/CharSelect/CharSelectV4/CharSelectV4.css` | 264 | 264 | 13 (1) | 0 |
| `src/Renderer/Entity/EntityView.js` | 1,243 | 1,241 | 9 (1) | 2 |
| `src/Renderer/Entity/EntityRender.js` | 1,883 | 1,882 | 8 (1) | 1 |
| `src/Engine/MapEngine/NPC.js` | 443 | 443 | 6 (2) | 0 |
| `src/Core/FileManager.js` | 770 | 769 | 4 (0) | 1 |
| `src/UI/Components/WinLogin/WinLoginV2/WinLoginV2.html` | 46 | 45 | 4 (0) | 1 |
| `src/UI/UIManager.js` | 318 | 318 | 5 (1) | 0 |
| `src/UI/Components/ShortCut/ShortCut.js` | 1,334 | 1,332 | 2 (0) | 2 |
| `src/Renderer/Entity/EntityDisplay.js` | 612 | 611 | 2 (0) | 1 |
| `src/DB/Jobs/ActorResourcePaths.js` | 296 | 295 | 1 (0) | 1 |
| `src/Audio/BGM.js` | 187 | 187 | 1 (0) | 0 |

## roBrowserLegacy-RemoteClient-JS, by folder

Compared: the clean checkout against `/app` in the `umiro-client:latest` image. Left out: `node_modules`, the game data folder `resources`, `package-lock.json`, and our own files copied next to it (from `umiro/client/`).

| Folder | Files unchanged | Files changed | Files removed | Files ours | Original lines | Same (common) | Changed by us (common) | Removed lines |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| .github | 1 | 0 | 0 | 0 | 40 | 40 (9) | 0 (0) | 0 |
| src | 20 | 0 | 0 | 0 | 3,246 | 3,246 (1,023) | 0 (0) | 0 |
| tests | 0 | 0 | 24 | 0 | 2,281 | 0 (0) | 0 (0) | 2,281 |
| tools | 5 | 0 | 0 | 0 | 1,380 | 1,380 (416) | 0 (0) | 0 |
| (top files) | 13 | 0 | 0 | 0 | 3,252 | 3,252 (949) | 0 (0) | 0 |
| **All** | **39** | **0** | **24** | **0** | **10,199** | **7,918 (2,397)** | **0 (0)** | **2,281** |

6 binary files (not compared line by line): .grf 5, .ico 1.

### Every changed, new or removed file (roBrowserLegacy-RemoteClient-JS)

| File | Original lines | Same | Changed by us (common) | Removed |
|---|---:|---:|---:|---:|
| `tests/http.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 306 | 0 | 0 (0) | 306 |
| `tests/wsproxy.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 232 | 0 | 0 (0) | 232 |
| `tests/search.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 191 | 0 | 0 (0) | 191 |
| `tests/grf-header.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 107 | 0 | 0 (0) | 107 |
| `tests/helpers/roBrowser.js` (original removed: the client Dockerfile leaves tests out of the image) | 103 | 0 | 0 (0) | 103 |
| `tests/range.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 102 | 0 | 0 (0) | 102 |
| `tests/rawimport.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 102 | 0 | 0 (0) | 102 |
| `tests/shutdown.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 101 | 0 | 0 (0) | 101 |
| `tests/helpers/server.js` (original removed: the client Dockerfile leaves tests out of the image) | 100 | 0 | 0 (0) | 100 |
| `tests/asset-dirs.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 99 | 0 | 0 (0) | 99 |
| `tests/grf-archive.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 98 | 0 | 0 (0) | 98 |
| `tests/autoextract.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 89 | 0 | 0 (0) | 89 |
| `tests/search-redos.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 85 | 0 | 0 (0) | 85 |
| `tests/validator-paths.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 78 | 0 | 0 (0) | 78 |
| `tests/helpers/grfBuilder.js` (original removed: the client Dockerfile leaves tests out of the image) | 75 | 0 | 0 (0) | 75 |
| `tests/data-ini.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 73 | 0 | 0 (0) | 73 |
| `tests/containment.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 72 | 0 | 0 (0) | 72 |
| `tests/env.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 51 | 0 | 0 (0) | 51 |
| `tests/raw-names.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 47 | 0 | 0 (0) | 47 |
| `tests/node-version.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 39 | 0 | 0 (0) | 39 |
| `tests/grf-loader.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 37 | 0 | 0 (0) | 37 |
| `tests/mojibake.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 37 | 0 | 0 (0) | 37 |
| `tests/search-scale.test.js` (original removed: the client Dockerfile leaves tests out of the image) | 29 | 0 | 0 (0) | 29 |
| `tests/fixtures/README.md` (original removed: the client Dockerfile leaves tests out of the image) | 28 | 0 | 0 (0) | 28 |
| `tests/fixtures/corrupted.grf` (original removed: the client Dockerfile leaves tests out of the image) | binary | | | |
| `tests/fixtures/incorrect-version.grf` (original removed: the client Dockerfile leaves tests out of the image) | binary | | | |
| `tests/fixtures/not-grf.grf` (original removed: the client Dockerfile leaves tests out of the image) | binary | | | |
| `tests/fixtures/with-files-v300.grf` (original removed: the client Dockerfile leaves tests out of the image) | binary | | | |
| `tests/fixtures/with-files.grf` (original removed: the client Dockerfile leaves tests out of the image) | binary | | | |

## Our own code (in the repository)

All of this is written by us. Counted from the working copy (committed and new files). aRO's and ScholahRO's own files are counted in their own lists: [aro/code.md](aro/code.md) and [scholah/code.md](scholah/code.md).

| Folder | Files | Lines | Common | Of which documents (.md) |
|---|---:|---:|---:|---:|
| includes/uhub/src/features/umiro | 3 | 1,094 | 217 | 0 files, 0 lines |
| umiro (top files) | 8 | 5,262 | 793 | 4 files, 4,935 lines |
| umiro/client (top files) | 12 | 2,325 | 161 | 0 files, 0 lines |
| umiro/client/play | 2 | 236 | 24 | 0 files, 0 lines |
| umiro/client/robrowser | 3 | 1,161 | 150 | 0 files, 0 lines |
| umiro/db | 1 | 19 | 0 | 0 files, 0 lines |
| umiro/itemAndSprite_List | 23 | 34,274 | 200 | 21 files, 33,435 lines |
| umiro/portal | 7 | 2,414 | 387 | 0 files, 0 lines |
| umiro/quests | 4 | 88 | 13 | 4 files, 88 lines |
| umiro/rathena (top files) | 2 | 417 | 43 | 0 files, 0 lines |
| umiro/rathena/npc | 110 | 30,737 | 7,602 | 0 files, 0 lines |
| umiro/rathena/tools | 18 | 2,382 | 200 | 0 files, 0 lines |
| umiro/rathena/worlds | 29 | 135,574 | 39 | 0 files, 0 lines |
| umiro/tests | 15 | 5,685 | 515 | 0 files, 0 lines |
| **All** | **237** | **221,668** | **10,344** | **38,458 lines** |

## Run it again

See `tools/compare-code.py` (its first lines say how) and README.md in this folder. The plan for umiRO's own names is in [umiro-naming-plan.md](umiro-naming-plan.md).
