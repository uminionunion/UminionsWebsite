# WhatWasDone: everything built for Loki's, Salem's and Athena's Servers, and how

Salem (2026-12-31): "Create a new readme called: "WhatWasDone" to reference everything we did for Loki's Salem's and Athena's Servers.
This way, when its time to move over certain things from Loki Salem and Athena to aRO and ScholahRO; we will have a list of
"WhatWasDone" (and how it was done within it) to make sure aRO and ScholahRO can get the proper transfers when i inform it of which
transfers from loki/salem/and athena go to aRO and ScholahRO. but until specifically told; we are only working on loki/salem/and athena."

**How to use this list.** Each line says what the thing is, how it was done (the files), and how to move it to aRO or ScholahRO. Nothing
here moves to aRO or ScholahRO until Salem names it. aRO and ScholahRO were made on Dec 31 (V4.01.13) as copies of Salem's Server as it
stood then, so everything in Salem's column up to round 14 is already in them; only later rounds need moving. When a line moves, write
the date and "moved to aRO" / "moved to ScholahRO" after it here.

The longer story of each change is in `umiro/README.md` (the rounds, Part 6's guide to every Salem script, section 12 "Salem's systems
explained"). This file is the short map.

**The three servers' files.** Each world has a folder `umiro/rathena/worlds/<world>/`: `conf/` (rAthena settings), `db/` (its own items,
monsters, jobs), `scripts.conf` (the scripts it loads). Athena's Server is `worlds/odin` (two game servers: classic `umiro-odin` and
renewal `umiro-odinre`); Loki is `worlds/loki`; Salem's Server is `worlds/salem`. aRO is `worlds/aro`, ScholahRO `worlds/scholah`.
Scripts live in `umiro/rathena/npc/` (shared, `umiro_*.txt`) and `umiro/rathena/npc/salem/` (Salem's Server). The browser game's changes
are in `umiro/client/` (patches in `client/robrowser/`), the account and bridge service in `umiro/portal/`, the umiRO window on the site in
`includes/uhub/src/features/umiro/`.

**How a transfer is usually done.**
- A script: add its `npc:` line to `worlds/aro/scripts.conf` or `worlds/scholah/scripts.conf` (ScholahRO since ScholahROv1.0.00 keeps its
  own copies in `npc/scholah/`, so copy the file there too).
- A setting: copy the line into the copy's `conf/` file.
- A rule in `entrypoint.sh` or the portal that names worlds: add `aro` / `scholah` to its list (`salemLike()` in `portal/lib.mjs` already
  covers both for Salem-type rules; `window.umiroBridge.salemLike` in the game page).
- Then add the copy to the matching test (`UMIRO_DEEP_WORLD=aro` or `scholah` for `tests/e2e-salem-deep.mjs`).

---

## 1. All three servers

| What | How it was done | Moving it |
|---|---|---|
| **Button and window:** "Play umiRO?" at the top left of uminion.com's front page opens the umiRO window: world cards (rates, WoE, PvP, people online), Play buttons, the game in the window, full screen. | `includes/uhub/src/features/umiro/UmiroGame.tsx`, `umiro-names.ts`; `wp-content/themes/astra-child/front-page.php`; the game page `umiro/client/play/umiro.html` and `umiro-worlds.js`. | aRO/ScholahRO already have their own Play buttons (round 14, only ids 1 and 3). |
| **One login:** the game takes the Uminion username and password; no game password, no PIN; 5 tries then a lock; banned members refused. | `umiro/portal/server.mjs` and `lib.mjs` (checked with the uHub's own login); `client/robrowser/patch-uminion-login.mjs`; `pincode_enabled: no` in each `conf/char_conf.txt`. | Already in both copies. |
| **GM:** Uminion account 1 is a Game Master (group 99) on every world; its GM name is StorytellingSalem (nobody else can take it). | `GM_UMINION_USER_IDS` (default 1) in `docker-compose.umiro.yml` → `portal/server.mjs`; the reserved-name trigger in `rathena/entrypoint.sh`. | Already in both. |
| **Mail to Salem:** mail sent in-game to Salem, uSalem, Admin, uAdmin, GameMaster or uGameMaster reaches StorytellingSalem's mailbox on that world. Those names are stand-in characters, so players can't take them. | `UMIRO_MAIL_ALIASES` in `rathena/entrypoint.sh`; the mover in `npc/umiro_admin.txt`. | Already in both. |
| **Admin Hub → umiRO (account 1):** people online, logs, Union Token switches and logs, Traffic logs (7 days, 90 on errors). | `portal/server.mjs` (`/umiro/api/admin`); `npc/umiro_admin.txt`. | Already covers every world. |
| **Ports 2000 to 2999:** portal 2600, game page 2601, DB 2606, Athena 2610-2612 and 2640-2642, Loki 2620-2622, Salem 2630-2632 (aRO 2650-2652, ScholahRO 2660-2662). | `umiro/docker-compose.umiro.yml`, `umiro/.env`. | Done. |
| **English:** the community translation (llchrisll's) lies over the Korean client on the VPS; umiRO's own English login box, world picker and toasts. Map names come from the English list (round 15). The tip box no longer opens by itself (round 15). | `umiro/README.md` "English game text" (the VPS box); `client/umiro-client.mjs`, `client/umiro-text.mjs`; `patch-umiro-ui.mjs` parts 4, 5, 14; `enableMapName: false` in `play/umiro.html`. | The game page is shared, so round 15's English changes already reach aRO and ScholahRO. |
| **Start in the Novice Training Grounds** (round 15): new characters start at `new_1-1` to `new_5-1` (the castle courtyard; tutors inside, the Poring field, Hanson's job test that sends the player to the job's town). Doram start in Lasagna. | `start_point` in `worlds/{loki,salem,odin}/conf/char_conf.txt`; `rathena/entrypoint.sh` loads `npc/re/jobs/novice/novice.txt` on renewal worlds (its world list: loki, salem, odin). | **Not moved. aRO and ScholahRO must start here too** (Salem, 2026-12-31: "lets make sure we have a note in the readme for aRO and ScholahRO to also start here"): they still start in the Izlude Academy (`iz_int`). To move: copy the `start_point` line into `worlds/aro|scholah/conf/char_conf.txt` and add `aro` and `scholah` to the world list in `entrypoint.sh` (it loads the novice script and `npc/umiro_training_grounds.txt` with it). |
| **The Training Grounds without the Academy's leftovers** (MiniPatchesAgain): rAthena's renewal Academy script stood a "Training Instructor" on top of Sprakki at the start (new_1-1 53,114, and 35 copies beside the other tutors) who sent players to the Izlude Academy, and left a warp into the Academy on the Combat Training Field (new_1-3 96,176); both are taken away. Grounds 4 and 5 had no Porings for Brade's first hunt, so they get 10 each. Tested from start to job change by `tests/e2e-training.mjs`. | `npc/umiro_training_grounds.txt` (unloadnpc, two monster lines), loaded by `rathena/entrypoint.sh` with the novice script. | **Not moved:** comes with the start above. |
| **Character screen:** one click on an empty slot opens creation; each world's own number of slots plus one greyed "Locked"; the X goes back to the world list; the character's name in the box under Game Start (round 15). | `client/robrowser/patch-umiro-ui.mjs` parts 1, 2, 3, 7, 12; `UMIRO_CHAR_SLOTS` there. | Shared game page; slots per world are in `UMIRO_CHAR_SLOTS` (aRO and ScholahRO: 2). |
| **Character screen, MiniPatchesAgain:** the name under Game Start sits in the middle of its bar, in the Delete button's font (the client font, black); a click on a character sitting out its deletion countdown cancels the deletion (Delete starts it again; after the countdown a click only picks it). | `patch-umiro-ui.mjs` parts 12 and 15. | Shared game page: already reaches both. |
| **Chat open at the start** (round 15): the chat line shows when the game starts (roBrowser hid it behind "..."). | `patch-umiro-ui.mjs` part 13. | Shared game page: already reaches both. |
| **Character slots for Union Tokens:** up to 6 per world; 1 token each for now (was 100, doubling). | `npc/umiro_char_slots.txt`; the char server reads them (`rathena/tools/umiro_slots.hpp`); the table is made in `entrypoint.sh`. | Already in both. |
| **Union Tokens (paid):** bought on uminion.com as WooCommerce packs (1/5/10/25/100), kept in the member's uminion inventory, spent in-game (slots, Mirror, Ghost race); a shortfall opens the store's checkout with the next pack up; every spend logged and umiMailed; spent tokens go to the uminionUnionTokenWallet. | `npc/umiro_tokens.txt` (`F_UmiPayTokens`); `uhub-api/server/union-tokens.ts`, `includes/uhub/src/lib/union-tokens.ts`; `UmiroGame.tsx`; `patch-umiro-ui.mjs` part 11. | Already in both. |
| **unionDollars → Union Tokens** (one way; **on** since MiniPatchesAgain, 1 unionDollar = 1 Union Token since 2026-12-31, any number of dollars at Salem, up to 30,000 at a time at the Union Token Exchanger). | `npc/umiro_token_exchange.txt` (Loki, Athena); `npc/salem/salem_payon_salem.txt` (Salem); `$umiro_ud_swap`; README "Switching the unionDollar exchange on or off". | Already in both. |
| **Races** ("Race:" on the creation screen): 15 races with powers and colours; Ghost costs 1 unionToken; race skills only for first classes (MerFolk and HolyUndeadFolk keep theirs); race descriptions in Salem's words. | `npc/umiro_races.txt`; `rathena/tools/umiro_races.hpp` (+ `umiro_races_script*.inc`); `client/robrowser/patch-skin-tone.mjs`, `client/skin-palettes.mjs`. Athena: only three races, no powers, until Chapter 7 Episode 1. Loki: all races, no Teams. | Already in both (copies of Salem's). |
| **Creation screen layout:** hair 3 rows × 4, races below in pages, description under Name, default female, Onyx hair, job names on hover, Doram blurb "???". | `client/robrowser/patch-skin-tone.mjs`. | Shared game page. |
| **Monsters above level 10 are 10x harder** (HP and attack; Loki and Salem, not Athena); castle guardians 10x on both; the Emperium 10x on Salem's Server only. | `UMIRO_MOB_HARDER: "10"` and `UMIRO_MOB_HARDER_EMPERIUM: "1"` (Salem only) in `docker-compose.umiro.yml`; `umiro_mob_harder` in `rathena/tools/umiro_races.hpp`. | Already in both copies (same compose settings). |
| **Logout after 6 hours; no idle kick.** | Battle/char settings in each world's `conf/`. | Already in both. |
| **Healer** in the main cities only (Salem 10 a day, Loki 3 a day); no warper, no instant job changer on Loki or Salem. | `npc/umiro_healer.txt`. | Already in both. |
| **4th class trial** (Salem's Server: 1,000 monsters level 150+). | `npc/umiro_fourth_trial.txt`, `npc/umiro_fourth.txt`. | Already in both. |

## 2. Loki's Server ("An Easy-Medium Server", latest episode, 100x/100x/10x)

| What | How it was done | Moving it |
|---|---|---|
| Rates 100/100/10, caps 255/70/99, Novice job cap 10. | `worlds/loki/conf/battle_conf.txt`; `rathena/tools/gen-level-caps.py`. | aRO is a copy of Salem's, not Loki's: move by copying the lines. |
| **Everyone anonymous:** names are given as "AnonymousN" (account 1 sees real usernames); the name box can't be typed in. | `portal/server.mjs` (`anonymousName`); `patch-umiro-ui.mjs` part 8. | Only on Loki. |
| **PvP 8 PM to 8 AM Eastern** in every town except Prontera and the auctioneer's room. | `npc/umiro_pvp_loki.txt`, `npc/umiro_pvp_common.txt`. | Only on Loki. |
| **War of Emperium** Tuesdays and Saturdays, 5:30 to 7:30 PM Eastern; Emperium at normal strength. | `npc/umiro_woe_fe.txt`, `npc/umiro_woe_se.txt`; the welcome in `npc/umiro_welcome.txt`. | Only on Loki and Athena. |
| 1 character slot to start. | `UMIRO_CHAR_SLOTS` (client) and `UMIRO_CHARS_PER_ACCOUNT` (compose). | |

## 3. Salem's Server (renewal, 50/50/10, umiRO's custom world)

Everything in `npc/salem/` (93 scripts), `worlds/salem/` (its maps, items, monsters, quests, castles), and the Salem parts of the shared
scripts. Part 6 of `umiro/README.md` explains every script. aRO and ScholahRO were copied from this world on Dec 31 (round 14).

| What | How it was done | Moving it |
|---|---|---|
| Rates 50/50/10, caps 255/70/99; one EXP gain gives at most +1 base and +1 job level. | `worlds/salem/conf/battle_conf.txt`; `gen-level-caps.py`. | In both copies. |
| **War of Emperium every day** 5:30 to 7:30 PM Eastern; 30 extra castles on day pairs over North American time zones; Emperium 10x HP; Guild of the Week; castle pay. | `npc/salem/salem_woe.txt`, `salem_castles.txt`, `salem_castles_list.txt`; `worlds/salem/db/castle_db.yml`; `rathena/tools/gen-salem-castles.py`. | In both copies. |
| **Teams** (Salem's Server only): No Team, Black, Red, Blue, Gold, Green, Pink, Purple; clothes dye; team stat rules; /TeamRankings; same team can't hurt each other outside WoE; team change for 100 rankings. | `rathena/tools/umiro_teams.hpp`; `npc/salem/` team scripts; `patch-skin-tone.mjs` ("Team:" on the creation screen). | In both copies. |
| **PvP:** fields and dungeons only, Sunday, Tuesday, Wednesday, Thursday; cities never PvP; the red skull (48 hours). | `npc/salem/salem_wanderers.txt` (PvP days), `npc/umiro_skull.txt`, `rathena/tools/umiro_skull.hpp`; `patch-umiro-ui.mjs` part 9. | In both copies. |
| **Custom maps:** Union Town, Union Hall, the Wilds and 71+ more (monsters 100 to 1,000); Union Gate in Prontera and Izlude. | `worlds/salem/custom-maps.txt`, `npc/salem/salem_town.txt`, `salem_wilds.txt` and the other `salem_wilds_` scripts; `rathena/tools/umiro-mapclone.c`, `gen-salem-wilds.py`; `client/map-aliases.txt`, `wilds.mjs`. | In both copies. |
| **Houses and stores** (about 1,000): bought for zeny (1,000,000z, doubling each sale), door signs, public/private, owner's 1% of sales, the Prontera Lottery (one 10,000z ticket a day, 1 in 100 million), the Lottery Salesman StorytellingSalem. | `npc/salem/salem_property.txt`, `salem_property_list.txt`, `salem_lottery.txt`; `worlds/salem/house-maps.txt`; `rathena/tools/gen-salem-properties.py`, `gen-house-art.py`; `client/house-maps.mjs`, `house-art*.mjs`. | In both copies. |
| **5,000 quest givers** and the Quest Ranking board in Payon. | `npc/salem/salem_quest_givers.txt`, `salem_quests.txt`; `rathena/tools/gen-salem-quests.py`; `worlds/salem/db/quest_db.yml`. | In both copies. |
| Seasons, weather 3 to 7 times a day, class upgrades +2 to +6, visitor monsters, festivals, raids (10 AM and 10 PM), the festival boss in Prontera at 8 PM, the Lost Union Kitten, Treasure Porings and other events. | `salem_weather.txt`, `salem_classes.txt`, `salem_wanderers.txt`, `salem_festival.txt`, `salem_raid.txt`, `salem_kitten.txt`, `salem_events.txt` and the others in `npc/salem/`. | In both copies. |
| **Welcome message** (its own): "Welcome to umiRO Salem, ..." | `npc/salem/salem_events.txt` (`salem_welcome`). Loki's and Athena's is `npc/umiro_welcome.txt`. | ScholahRO has its own words since ScholahROv1.0.00. |
| **Union Tokens kept by Salem in Payon** (NPC Salem outside the Payon weapon shop, payon 141,158): collecting, buying goods with tokens, the unionDollar exchange. | `npc/salem/salem_payon_salem.txt`. | In both copies. |
| **Salem's shop, MiniPatchesAgain:** Union goods are only the Emperium, for 3 tokens (scroll, gift box, crown and costumes removed; README Quest 203 for what to add); the Union Skill Trainer is switched off (Quest 204); Ghost costs 100 at the Union Mirror like every race. | `S_Goods` in `npc/salem/salem_payon_salem.txt`; `salem_hall.txt`, `salem_tailor.txt`, `salem_guide.txt`, `salem_skin.txt`; `worlds/salem/scripts.conf`. | aRO gets the shop, Mirror and words when its image is rebuilt (shared scripts), but still loads the Skill Trainer (its own `scripts.conf`); ScholahRO: no (own copies). |
| **No free Union Tokens; bosses and bounties drop Orange Potions** (round 15): only bosses and bounties reward, dropping Orange Potions where they fall in stacks of 25 (zone bosses 200, Crypt Archivist and Grove Elder 300, raid 100 or 300, festival 100, wanted wanderer 50, Wilds and daily bounties 100). The other free rewards give nothing and token-only trades are closed. Prices and the shop still say Union Tokens; bought tokens always arrive. `$umiro_free_tokens` (0) brings the old token rewards back. | `F_UmiDropPotions` and `F_UmiOwe` in `npc/salem/salem_payon_salem.txt`; the death events in the boss and bounty scripts; the words in the `npc/salem/` scripts; README "Switching free Union Token rewards on or off". | **Not moved.** aRO loads the same `npc/salem/` scripts, so it gets this when its world image is rebuilt; ScholahRO's own copies (`npc/scholah/` on the ScholahROv1.0.00 branch) need the same changes. |
| 2 character slots to start. | `UMIRO_CHAR_SLOTS`, compose. | In both copies (2). |

## 4. Athena's Server (true to the episodes, 1x/1x/1x)

| What | How it was done | Moving it |
|---|---|---|
| **Two servers:** classic (Chapters 1 to 4, `umiro-odin`) and renewal (Chapters 5 to 7, `umiro-odinre`, db `umiro_odinre`). The window's episode dropdown shows only when 2 or more Athena servers are live; Play goes to the newest live one. | `docker-compose.umiro.yml`; `UmiroGame.tsx`; `portal/lib.mjs`. | Only on Athena. |
| **Chapters and episodes** (7 chapters, thresholds by people online at once): each episode switchable on or off by id 1, in any order; lands, jobs and WoE follow the episode; wrong class can't enter older episodes; later gear unequipped there. | `npc/umiro_episode_gate.txt` (+ the generated gate), `npc/umiro_athena.txt`; README Part "How Ragnarok Online's episodes work". | Only on Athena. |
| **One life on the last episode:** a dead character can be revived for 100 tokens (+10 each time) within 100 hours, or its belongings go to the Auctioneer. | `npc/umiro_athena.txt`. | Only on Athena. |
| **PvP weekends** (Saturday 12:01 AM to Monday 12:01 AM) after the last renewal castles. | `npc/umiro_pvp_odin.txt`. | Only on Athena. |
| WoE Tuesdays and Saturdays from Episode 4. | `npc/umiro_woe_fe.txt`; `umiro_welcome.txt`. | |
| Races: only LeaveMeAlone, ChocolateBears and OnyxShadows (colours only) until Chapter 7 Episode 1; anyone founds guilds until then. No Teams. | `npc/umiro_races.txt` (Athena branch). | |
| 1 character slot to start; starts in the Novice Training Grounds (classic server always did; the renewal server since round 15). | `UMIRO_CHAR_SLOTS`; `worlds/odin/conf/char_conf.txt`. | |

---

## Rounds after aRO and ScholahRO were copied (what may need moving)

| Round | Date | What | Moved to aRO? | Moved to ScholahRO? |
|---|---|---|---|---|
| 15 | 2026-12-31 | Training Grounds start | no | no |
| 15 | 2026-12-31 | Bosses and bounties drop Orange Potions; no free tokens | when aRO's image is rebuilt (shared scripts) | no (own copies) |
| 15 | 2026-12-31 | Name under Game Start, chat open, no tip box at the start, English map names | yes (shared game page) | yes (shared game page) |
| 16 | 2026-12-31 | Training Grounds without the Academy's Training Instructors; Porings on grounds 4 and 5 | no | no |
| 16 | 2026-12-31 | Salem's shop (Emperium 3 only), Skill Trainer off, Ghost 100 at the Mirror, exchange on | partly (shared scripts; its Skill Trainer still on) | no (own copies) |
| 16 | 2026-12-31 | Name under Game Start centred in the Delete font; a click cancels a deletion | yes (shared game page) | yes (shared game page) |
| 17 | 2026-12-31 | 1 unionDollar = 1 Union Token everywhere; the Exchanger takes up to 30,000 dollars | yes when aRO's image is rebuilt (shared scripts and website) | yes on this branch (shared scripts); not yet in the ScholahROv1.0.00 copies |
| 17 | 2026-12-31 | Union Tailor points to Salem; wanted wanderer only level 99 or lower with at most 100,000 health; Town Defender's leftover "paid" line gone | yes (shared scripts) | yes on this branch (shared scripts); not yet in the ScholahROv1.0.00 copies |
| 17 | 2026-12-31 | Twice the monsters on Loki's and Salem's Training Grounds (`npc/umiro_training_grounds_double.txt`) | no (not in aRO's scripts.conf) | no |
| 18 | 2027-01-01 | CHANGEEEPATCH: Salem's shop menu (Emperium, slot, Ghost 100 only); Ghost 100 except creation; bought races keep skills in every class; every token charge logged; Union Token drops out of Salem's monsters; Fallen WoE Wanderer (Salem only); Training Grounds double off; ids 1 and 3 fast forward a deletion | shared scripts yes when aRO's image is rebuilt; its own mob_db still drops tokens (to move); no Fallen WoE Wanderer (Salem only) | same as aRO; the ScholahROv1.0.00 copies predate all of it |
