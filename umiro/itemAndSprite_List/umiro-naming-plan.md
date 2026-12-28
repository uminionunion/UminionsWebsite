# umiRO's own names: the plan (nothing renamed yet)

Salem (2026-12-28, MiniPatchOneMore): rename files and folders "from stuff like data.xyz and abc.jpgs to umiRO_data001.xyz
umiRO_data002.jpg", so all our coders' folders become umiRO's own, and over time change all animations, code, skills and art.

**Status: plan only. No file has been renamed.** The numbers come from [code-origins.md](code-origins.md).

## Why we don't just rename the engines' files

- rAthena's C++ files load each other by name (`#include "battle.hpp"`). Its build lists every file by name too.
- Its scripts are loaded by path (`npc: npc/...` lines). Its databases are read by fixed names (`db/re/item_db.yml`).
- roBrowser's JavaScript loads its parts by path (`UI/Components/CharCreate/...`).
- The game client asks for art and sounds by Gravity's file names (`data/sprite/...`).
- So renaming one file in place breaks the build or the game. And a new name doesn't make code ours. Only rewriting does.
- rAthena and roBrowser are GNU GPL version 3. We may use and change them, but changed copies stay under that licence.
  Code we write fresh is ours. Before calling the whole game "ours", ask a lawyer.

So we go in three steps.

## Step 1: our own code first (already ours)

Everything below is written by us. It already lives in umiRO's own folders.

| Folder | What it is |
|---|---|
| `umiro/portal/` | the umiRO portal (sign-in to the game) |
| `umiro/client/` | the game page, our launcher, map aliases, houses, skin palettes |
| `umiro/client/robrowser/` | our patches to roBrowser (`patch-*.mjs`) |
| `umiro/client/play/` | `umiro.html`, `umiro-worlds.js` |
| `umiro/rathena/npc/` | our NPC scripts (`umiro_*.txt`, `salem/salem_*.txt`) |
| `umiro/rathena/tools/` | our server code (`umiro_*.hpp`, `umiro-mapclone.c`) and list makers (`gen-*.py`) |
| `umiro/rathena/worlds/` | each world's settings, databases and script lists |
| `umiro/rathena/` | `Dockerfile`, `entrypoint.sh` |
| `umiro/tests/` | our tests |
| `umiro/quests/`, `umiro/README*.md` | our guides |
| `umiro/itemAndSprite_List/` | these lists |
| `includes/uhub/src/features/umiro/` | the umiRO window on uminion.com |

Most file names already say umiRO (`umiro_*.txt`, `umiro-client.mjs`, `umiro.html`, `UmiroGame.tsx`). Names that don't say it yet,
and a proposed name (readable, with the `umiRO_` mark):

| Today | Proposed |
|---|---|
| `umiro/client/castles.mjs` | `umiRO_castles.mjs` |
| `umiro/client/wilds.mjs` | `umiRO_wilds.mjs` |
| `umiro/client/house-art.mjs`, `house-art-list.mjs`, `house-maps.mjs` | `umiRO_house-art.mjs`, `umiRO_house-art-list.mjs`, `umiRO_house-maps.mjs` |
| `umiro/client/map-aliases.mjs`, `map-aliases.txt` | `umiRO_map-aliases.mjs`, `umiRO_map-aliases.txt` |
| `umiro/client/skin-palettes.mjs`, `check-skin.mjs` | `umiRO_skin-palettes.mjs`, `umiRO_check-skin.mjs` |
| `umiro/portal/lib.mjs`, `server.mjs` | `umiRO_portal-lib.mjs`, `umiRO_portal-server.mjs` |
| `umiro/rathena/tools/gen-*.py`, `list-client-files.py` | `umiRO_gen-*.py`, `umiRO_list-client-files.py` |
| `umiro/tests/e2e-*.mjs`, `phone-*.mjs`, `skin-palettes.test.mjs` | `umiRO_e2e-*.mjs`, `umiRO_phone-*.mjs`, `umiRO_skin-palettes.test.mjs` |

Keep as they are (other tools need these exact names): `Dockerfile`, `entrypoint.sh`, `package.json`, `package-lock.json`,
`.gitignore`, `.env.example`, `docker-compose.umiro*.yml`, and the files in `worlds/*/conf/` and `worlds/*/db/` (rAthena reads them by
those names through its `import` folders). Each rename also changes every line that points at the file (Dockerfiles, imports,
tests), so it's done in one patch, tested, when Salem says go.

## Step 2: our own art and sounds, as they're made (quests 155 to 164)

- Each new picture, model, sound or music track gets the next number: `umiRO_data001.png`, `umiRO_data002.wav`, and so on.
- It's kept in `umiro/client/art/` (art Salem makes) or umiRO's client data on the VPS.
- A mapping table (to start in `umiro/client/art/README.md`) says what each file replaces:

| umiRO file | Replaces (Gravity's name, from client-files.md or music-and-sounds.md) | Made by | Date | Licence |
|---|---|---|---|---|
| `umiRO_data001.png` | (example) a tile in `data/texture/...` | Salem | | ours |

- The game client still asks for Gravity's names for now. So the build copies each `umiRO_dataNNN` file to the name the client asks
  for, in umiRO's own client data (listed first in `DATA.INI`). Once the client code is ours (step 3), it can ask for umiRO names directly.
- When every row of a list (tiles, sprites, sounds) has an umiRO file, Gravity's files for it can go.

## Step 3: the engine code, rewritten piece by piece

- Rewrite in our own words, from what the code does, not by copying its text. Start with the files we already change most.
- A rewritten file gets its umiRO name and a row in the mapping table below. The build list then points at the new name.
- One file at a time, and only when every test still passes.
- The engines' own updates stop applying to a file once it's rewritten, so pin the commit (as today) and keep notes.

### Proposed mapping table: rAthena (proposed, nothing renamed yet)

The first rows are the files our patches change, most lines first. Then the files umiRO leans on most: scripts our worlds switch off
or load as they are, settings our worlds set, databases our worlds add to, files the start-up script adds to, and the headers next to
the changed files. That is every rAthena file umiRO touches today: 48 rows (there aren't 50 yet). Made by
`tools/compare-code.py --mapping-sample 50`.

| # | Original path (rAthena) | Why it is first | Proposed umiRO name |
|---:|---|---|---|
| 1 | `src/custom/script.inc` | we change it (38 lines) | `umiRO_data001.inc` |
| 2 | `src/map/skill.cpp` | we change it (18 lines) | `umiRO_data002.cpp` |
| 3 | `src/map/battle.cpp` | we change it (9 lines) | `umiRO_data003.cpp` |
| 4 | `src/map/pc.cpp` | we change it (7 lines) | `umiRO_data004.cpp` |
| 5 | `src/map/status.cpp` | we change it (7 lines) | `umiRO_data005.cpp` |
| 6 | `src/custom/script_def.inc` | we change it (4 lines) | `umiRO_data006.inc` |
| 7 | `src/map/guild.cpp` | we change it (4 lines) | `umiRO_data007.cpp` |
| 8 | `src/char/char_logif.cpp` | we change it (2 lines) | `umiRO_data008.cpp` |
| 9 | `src/common/mmo.hpp` | we change it (2 lines) | `umiRO_data009.hpp` |
| 10 | `src/map/mob.cpp` | we change it (2 lines) | `umiRO_data010.cpp` |
| 11 | `src/map/script.cpp` | we change it (1 line) | `umiRO_data011.cpp` |
| 12 | `npc/guild/agit_controller.txt` | switched off in 3 worlds | `umiRO_data012.txt` |
| 13 | `npc/guild2/agit_start_se.txt` | switched off in 3 worlds | `umiRO_data013.txt` |
| 14 | `npc/re/guild3/agit_start_te.txt` | switched off in 2 worlds | `umiRO_data014.txt` |
| 15 | `npc/custom/resetnpc.txt` | loaded as it is in 1 world | `umiRO_data015.txt` |
| 16 | `npc/custom/stylist.txt` | loaded as it is in 1 world | `umiRO_data016.txt` |
| 17 | `conf/battle/drops.conf` | 18 settings set by our worlds | `umiRO_data017.conf` |
| 18 | `conf/battle/player.conf` | 9 settings set by our worlds | `umiRO_data018.conf` |
| 19 | `conf/battle/exp.conf` | 5 settings set by our worlds | `umiRO_data019.conf` |
| 20 | `conf/login_athena.conf` | 3 settings set by our worlds | `umiRO_data020.conf` |
| 21 | `conf/packet_athena.conf` | 3 settings set by our worlds | `umiRO_data021.conf` |
| 22 | `conf/battle/client.conf` | 2 settings set by our worlds | `umiRO_data022.conf` |
| 23 | `conf/char_athena.conf` | 1 setting set by our worlds | `umiRO_data023.conf` |
| 24 | `db/pre-re/item_db.yml` | our worlds add to it (3 worlds) | `umiRO_data024.yml` |
| 25 | `db/re/item_db.yml` | our worlds add to it (3 worlds) | `umiRO_data025.yml` |
| 26 | `db/pre-re/job_stats.yml` | our worlds add to it (2 worlds) | `umiRO_data026.yml` |
| 27 | `db/re/job_stats.yml` | our worlds add to it (2 worlds) | `umiRO_data027.yml` |
| 28 | `db/pre-re/castle_db.yml` | our worlds add to it (1 world) | `umiRO_data028.yml` |
| 29 | `db/pre-re/item_combos.yml` | our worlds add to it (1 world) | `umiRO_data029.yml` |
| 30 | `db/pre-re/mob_db.yml` | our worlds add to it (1 world) | `umiRO_data030.yml` |
| 31 | `db/pre-re/quest_db.yml` | our worlds add to it (1 world) | `umiRO_data031.yml` |
| 32 | `db/re/castle_db.yml` | our worlds add to it (1 world) | `umiRO_data032.yml` |
| 33 | `db/re/item_combos.yml` | our worlds add to it (1 world) | `umiRO_data033.yml` |
| 34 | `db/re/mob_db.yml` | our worlds add to it (1 world) | `umiRO_data034.yml` |
| 35 | `db/re/quest_db.yml` | our worlds add to it (1 world) | `umiRO_data035.yml` |
| 36 | `npc/scripts_custom.conf` | start-up adds one line to it | `umiRO_data036.conf` |
| 37 | `conf/inter_athena.conf` | start-up writes its settings (conf/import) | `umiRO_data037.conf` |
| 38 | `conf/map_athena.conf` | start-up writes its settings (conf/import) | `umiRO_data038.conf` |
| 39 | `db/map_cache.dat` | start-up adds our custom maps to it | `umiRO_data039.dat` |
| 40 | `db/map_index.txt` | start-up adds our custom maps to it | `umiRO_data040.txt` |
| 41 | `src/map/skill.hpp` | goes with skill.cpp | `umiRO_data041.hpp` |
| 42 | `src/map/battle.hpp` | goes with battle.cpp | `umiRO_data042.hpp` |
| 43 | `src/map/pc.hpp` | goes with pc.cpp | `umiRO_data043.hpp` |
| 44 | `src/map/status.hpp` | goes with status.cpp | `umiRO_data044.hpp` |
| 45 | `src/map/guild.hpp` | goes with guild.cpp | `umiRO_data045.hpp` |
| 46 | `src/char/char_logif.hpp` | goes with char_logif.cpp | `umiRO_data046.hpp` |
| 47 | `src/map/mob.hpp` | goes with mob.cpp | `umiRO_data047.hpp` |
| 48 | `src/map/script.hpp` | goes with script.cpp | `umiRO_data048.hpp` |

### Proposed mapping table: roBrowser (proposed, nothing renamed yet)

The files our three roBrowser patches change, most lines first (numbers go on from the rAthena table).

| # | Original path (roBrowserLegacy) | Lines we change | Proposed umiRO name |
|---:|---|---:|---|
| 49 | `src/UI/Components/CharCreate/CharCreateCommon.js` | 396 | `umiRO_data049.js` |
| 50 | `src/UI/Components/WinLogin/WinLoginCommon.js` | 40 | `umiRO_data050.js` |
| 51 | `src/Engine/LoginEngine.js` | 39 | `umiRO_data051.js` |
| 52 | `src/UI/Components/CharSelect/CharSelectCommon.js` | 36 | `umiRO_data052.js` |
| 53 | `src/Engine/CharEngine.js` | 30 | `umiRO_data053.js` |
| 54 | `src/UI/Components/WinLogin/WinLoginV2/WinLoginV2.css` | 17 | `umiRO_data054.css` |
| 55 | `src/Controls/EntityControl.js` | 16 | `umiRO_data055.js` |
| 56 | `src/UI/Components/CharSelect/CharSelectV4/CharSelectV4.css` | 13 | `umiRO_data056.css` |
| 57 | `src/Renderer/Entity/EntityView.js` | 11 | `umiRO_data057.js` |
| 58 | `src/Renderer/Entity/EntityRender.js` | 9 | `umiRO_data058.js` |
| 59 | `src/Core/FileManager.js` | 5 | `umiRO_data059.js` |
| 60 | `src/UI/Components/WinLogin/WinLoginV2/WinLoginV2.html` | 5 | `umiRO_data060.html` |
| 61 | `src/UI/UIManager.js` | 5 | `umiRO_data061.js` |
| 62 | `src/UI/Components/ShortCut/ShortCut.js` | 4 | `umiRO_data062.js` |
| 63 | `src/Renderer/Entity/EntityDisplay.js` | 3 | `umiRO_data063.js` |
| 64 | `src/DB/Jobs/ActorResourcePaths.js` | 2 | `umiRO_data064.js` |
| 65 | `src/Audio/BGM.js` | 1 | `umiRO_data065.js` |

## Question for Salem

Numbered names hide what a file is. Keep a word too, like `umiRO_data002_skill.cpp`? Or numbers only, as in your example?
