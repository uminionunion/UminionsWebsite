# Athena's Server (the `odin` world)

The classic world that grows with its players. It starts at Chapter 1, Episode 1 with classic rules, rates 1x / 1x / 1x, and opens
each later Chapter and Episode as more people play at once, all the way through renewal to the newest lands. This README explains
every part of Athena's Server, where its code is, and how to add, change or take out each part. The master README is
[umiro/README.md](README.md); the quests still to do for this world are in [quests/README-athena-quests.md](quests/README-athena-quests.md).

Names: players see **Athena's Server**. It was called Odin until Salem renamed it on 2026-12-27; inside the code, the database and the
Docker files it is still called `odin` (`umiro-odin`, `umiro_odin`, `worlds/odin/`), because renaming those would mean moving a live
database. Renaming them too is an optional quest near the very end of the list (root README, Quest 189).

**Athena's Server is umiRO's own.** It has no tie to athenaRO or to any earlier "Athena" server or package (eAthena, jAthena and the
like). The game itself runs on rAthena, an open-source server program whose name comes from the older eAthena, but the name "Athena's
Server" is umiRO's own and does not come from it or point to it. `umiro/includes/uhub/src/features/umiro/umiro-names.ts`
(and `client/play/umiro-worlds.js` for the game page) turn `odin` into "Athena's Server" wherever players read it.

## At a glance

| What | Where it is decided | Today |
|---|---|---|
| Rules (classic or renewal) | `UMIRO_ATHENA_MODE` in `umiro/.env` (read by `docker-compose.umiro.yml`) | `prere` (classic) |
| Ports | `docker-compose.umiro.yml` | login 2610, characters 2611, maps 2612 |
| Database | `umiro_odin` (characters, maps, logs); accounts in `umiro_login` (shared by all worlds) | |
| Character slots per account | `UMIRO_CHARS_PER_ACCOUNT` (compose) and `UMIRO_CHAR_SLOTS` (client/robrowser/patch-umiro-ui.mjs) | 1 |
| Rates | `rathena/worlds/odin/conf/` | 1x / 1x / 1x |
| Current step | the database (`mapreg` rows `$umi_episode`, `$umi_chapter`) | Chapter 1, Episode 1 |
| Steps and their lands, classes and castles | `rathena/worlds/odin/episode-gate.txt` | 31 steps |
| People needed for each step | `umiro/portal/lib.mjs` `ATHENA_UNLOCKS` | 100 ... 67,000 |
| Steps that are built and tested (their switch can be turned on) | `umiro/portal/lib.mjs` `ATHENA_READY_STEPS` | every step, Chapter 1, Episode 2 to Chapter 7, Episode 1 (2026-12-28) |
| Opening steps by itself | `UMIRO_ATHENA_AUTO_OPEN=1` in the portal's environment | off |
| PvP | `rathena/npc/umiro_pvp_odin.txt` and `umiro/portal/lib.mjs` `PVP_RULES` | from Chapter 5, Episode 4 |
| Earlier episodes, one life, the Auctioneer | `rathena/npc/umiro_athena.txt` | built |
| Fourth classes | `rathena/npc/umiro_fourth_trial.txt` | from Chapter 6, Episode 1 |

## The steps (Chapters and Episodes)

A step has a number and a name. The **number** is Gravity's: `Gravity's episode × 10 + Gravity's chapter` (Thanatos Tower, Gravity's
Episode 10, Chapter 3, is 103). The code keeps these numbers (`episode-gate.txt`, the item list, the class steps, the switches), so
nothing in the game's rules changed when the names did. The **name** is umiRO's own (Salem, 2026-12-28, "Letsupgrade"): seven
chapters, each with its own episodes, "Chapter X, Episode Y", chapter first. ~~Gravity's numbers turned round, "Chapter 3, Episode
10"~~. The names come from one table in two places that a test keeps equal: `ATHENA_STEP_NAMES` in `umiro/portal/lib.mjs` (the window
and the Admin Hub) and `F_UmiEpisodeNames` in `rathena/npc/umiro_episode_gate.txt` (the game). To rename a step, change both. A Game
Master moves the world with `@episode <chapter> [episode]` (umiRO's names: `@episode 2 1` = Chapter 2, Episode 1) or `@episode step
<number>` (`@episode step 103`), and the Episode Keeper asks for the chapter, then the episode.

| Step | Name | Opens at (people online at once) | What opens |
|---|---|---|---|
| 11 | Chapter 1, Episode 1 | the start | everything `episode-gate.txt` doesn't list: the first towns (Prontera, Geffen, Payon, Morroc, Alberta, Izlude, Al De Baran ...), the first classes and the 2-1 classes |
| 21 | Chapter 1, Episode 2 | 100 | Lutie and the Toy Factory |
| 31 | Chapter 1, Episode 3 | 250 | Comodo and the 2-2 classes |
| 41 | Chapter 2, Episode 1 | 500 | War of Emperium (the first castles) and Super Novice |
| 51 | Chapter 2, Episode 2 | 750 | Juno and Magma Dungeon |
| 61 | Chapter 2, Episode 3 | 1,000 | Amatsu |
| 62 | Chapter 2, Episode 4 | 1,250 | Gonryun |
| 63 | Chapter 2, Episode 5 | 1,500 | Louyang |
| 71 | Chapter 2, Episode 6 | 1,750 | Umbala |
| 81 | Chapter 2, Episode 7 | 2,000 | Niflheim |
| 91 | Chapter 2, Episode 8 | 2,250 | Rebirth: the transcendent classes |
| 92 | Chapter 3, Episode 1 | 2,500 | Ayothaya |
| 101 | Chapter 3, Episode 2 | 5,000 | Einbroch and the airship |
| 102 | Chapter 3, Episode 3 | 7,500 | Lighthalzen |
| 103 | Chapter 3, Episode 4 | 10,000 | Thanatos Tower, TaeKwon, Star Gladiator, Soul Linker |
| 104 | Chapter 4, Episode 1 | 12,500 | Hugel, Ninja, Gunslinger |
| 111 | Chapter 4, Episode 2 | 15,000 | Rachel and the Schwarzwald castles |
| 112 | Chapter 4, Episode 3 | 17,500 | Veins and the Arunafeltz castles |
| 113 | Chapter 4, Episode 4 | 20,000 | Nameless Island |
| 121 | Chapter 4, Episode 5 | 21,000 | Moscovia |
| 122 | Chapter 4, Episode 6 | 22,000 | the first memorial dungeons |
| 131 | Chapter 4, Episode 7 | 23,000 | Manuk and Splendide |
| 132 | Chapter 4, Episode 8 | 24,000 | Nidhoggur's Nest and the battlegrounds |
| 133 | Chapter 4, Episode 9 | 25,000 | Brasilis and El Dicastes: the last classic step |
| 141 | Chapter 5, Episode 1 | 30,000 | **Renewal begins**: Mora, Bifrost, Dewata and the third classes |
| 142 | Chapter 5, Episode 2 | 32,500 | Eclage, Malaya and Malangdo |
| 151 | Chapter 5, Episode 3 | 35,000 | the Training Edition castles (the last castles) |
| 162 | Chapter 5, Episode 4 | 37,500 | Verus, Lasagna (Summoner) and Rock Ridge; **PvP starts** (weekends) |
| 172 | Chapter 6, Episode 1 | 42,000 | Harboro and the **fourth classes** |
| 181 | Chapter 6, Episode 2 | 45,000 | Wolfvill and the Oz lands |
| 191 | Chapter 6, Episode 3 | 47,500 | the Ice Castle |
| 201 | Chapter 7, Episode 1 | 50,000 | Herosria, the newest lands umiRO has; **one life** starts |

"People online at once" counts everyone playing Athena's at the same moment, in every episode. The umiRO portal looks every minute
(`worldStatus` and `noteAthenaMilestone` in `portal/server.mjs`); the first time a count is reached it is written to
`umiro_login.umiro_milestones` and stays reached even if fewer people are on later. The Admin Hub shows a green light for each
reached step.

### How a step opens (the Admin Hub switches)

Admin Hub → Site + traffic → ⚔ umiRO shows one On/Off switch for every step (account 1 only; the portal checks again).

- A step's switch can be turned **On** when the step is **built and tested** (`ATHENA_READY_STEPS` in `lib.mjs`) and the step before
  it is On. The count of people does not have to be reached: Salem decides. Press once, then "Yes, open" (no pop-up).
- Only the **newest** step that is On can be turned **Off**. That moves Athena's back one step; players standing in the closed lands
  are sent to Prontera.
- The portal writes the request into `umiro_odin.umiro_requests`; `npc/umiro_episode_gate.txt` reads that table every minute
  (`OnTimer60000`) and calls `F_UmiEpisodeSet`, which writes `$umi_episode` and `$umi_chapter`, shows or hides the job-change NPCs of
  the step, opens or closes castles, and announces it to everyone.
- In the game a Game Master can do the same with `@episode`, `@episode next`, `@episode back`, `@episode <chapter> [episode]` (umiRO's names) or `@episode step <number>`, or the
  Episode Keeper by the Prontera fountain.
- Renewal steps (141 on) only open when Athena's runs renewal rules (below). The portal and the game both refuse otherwise
  (`checkre(0)` in `F_UmiEpisodeSet`).

### Every step is built and tested; adding a new one

Salem (2026-12-27): "After each commit, the next episode gets built and tested with its toggle"; then (2026-12-28) "go all the way
till ... Chapter 1, Episode 20". Every step from Chapter 1, Episode 2 to Chapter 7, Episode 1 is now built and tested
(`ATHENA_READY_STEPS` in `portal/lib.mjs` is every step in `ATHENA_UNLOCKS`). The test `umiro/tests/e2e-athena-switches.mjs` walks
them: it turns every ready step On with the Admin Hub's switch, in order, and in the game checks one of the step's lands (a player may
stay), one of its job-change NPCs (it shows) and the War of Emperium (open from Chapter 2, Episode 1); then it turns them Off one at a
time, newest first, and checks that each land closes again, a player standing in it goes to Prontera and its job NPC hides. It also
checks that a step can't open before the one before it, that only the newest step can be turned Off, and that a renewal step can't
open on classic rules. What each step opens is read from the world itself, so the test needs no change for a new step. Run the
classic steps on a classic test world, and the renewal steps (`UMIRO_SWITCH_FROM=133`) on a renewal one.

When Gravity releases a newer episode (Salem's next counts: 69,000, 73,000, 75,000, 78,000, 80,000, then every 1,000 to 100,000):

1. Add its block to `rathena/worlds/odin/episode-gate.txt`: `episode: E.C`, then a `map-prefix:` line for each of its lands and a
   `job-script:` line for each class it brings (rAthena's `npc/re/jobs/...`).
2. Add `[step, count, 'its lands']` to `ATHENA_UNLOCKS` in `portal/lib.mjs`, move `ATHENA_LAST_STEP` (where one life starts) to it, and
   give its classes their step in `F_UmiJobStep` (`npc/umiro_athena.txt`) if it brings classes.
3. Run `e2e-athena-switches.mjs` on a renewal test world from the step before it, and the site's tests (`uhub-api/tests/umiro-button024.test.mjs`).

**Classes and their steps:** the full guide is the next part, "Classes: when each one opens, and how".

### Opening steps by itself (automatic opening)

Off today. When Salem wants it:

1. On the VPS, in `umiro/.env`, add the line `UMIRO_ATHENA_AUTO_OPEN=1`.
2. In `docker-compose.umiro.yml`, the portal service passes it on: add `UMIRO_ATHENA_AUTO_OPEN: ${UMIRO_ATHENA_AUTO_OPEN:-0}` under
   `umiro-portal: environment:` if it isn't there.
3. Restart the portal: `$C up -d umiro-portal` (where `$C` is the compose command in `umiro/README.md`, "Everyday commands").

What it does: when a step's count is reached for the first time, and the step is built and tested and is the next one, the portal
asks Athena's to open it exactly like the Admin Hub switch (`askAthenaStep` in `noteAthenaMilestone`). Only one step at a time; a step
that isn't built and tested never opens by itself. The Admin Hub still shows the switches, and Salem can still close a step by hand.
To turn it off again, remove the line (or set `0`) and restart the portal.

## Classic and renewal rules

rAthena is built either with classic (pre-renewal) rules or with renewal rules: damage, stats, item effects, monsters and skills
differ, and renewal adds the third and fourth classes. It is a build setting (`MODE` in `rathena/Dockerfile`), not a switch inside a
running world. Athena's is built classic today. Everything a character owns is kept in the database, which is the same for both.

### Switching Athena's Server to renewal (when Chapter 5, Episode 1 is near)

1. Back up the database first (`umiro/README.md`, "Everyday commands": the `mariadb-dump` line).
2. On the VPS, in `umiro/.env`, add `UMIRO_ATHENA_MODE=renewal`.
3. Rebuild and restart Athena's and the portal (the portal reads the same setting to allow renewal steps):
   `$C build umiro-odin && $C up -d umiro-odin umiro-portal`.
4. Check: the Admin Hub's Athena box says "Rules: renewal", the step 141 switch is no longer marked "needs renewal rules first", and a
   character logs in fine. Athena's log (`$C logs umiro-odin | grep "episode switch"`) should show "669 later job NPCs" and
   "job NPCs checked", and no "infinity loop" (fixed 2026-12-28 with `freeloop` in `rathena/entrypoint.sh`).
5. Then open Chapter 5, Episode 1 with its switch.

To go back to classic: set `UMIRO_ATHENA_MODE=prere` and repeat step 3 (only before step 141 is opened: renewal lands and classes
can't run on classic rules).

The step list, the earlier-episode dropdown, the item list (`worlds/odin/item-steps.sql`, made from both eras' data) and the class
gates already cover classic and renewal steps, so nothing else changes at the switch.

## Playing an earlier episode (the dropdown)

Once Chapter 1, Episode 2 is open, Athena's card in the umiRO window shows "Play an earlier episode:" with every opened step, newest first. A
member picks one; the game plays it from their next login. Code:

- **Window:** `AthenaPicker` in `includes/uhub/src/features/umiro/UmiroGame.tsx`, reading `athena` from `GET /umiro/api/account`.
- **Portal:** `POST /umiro/api/athena/episode { step }` (`setAthenaChoice` in `portal/server.mjs`) writes
  `umiro_odin.umiro_athena_choice` (account id, step). Step 0 (or the newest) deletes the row.
- **Game:** `npc/umiro_athena.txt` reads the choice at login into `@umi_choice`; `F_UmiPlayStep` (in `umiro_episode_gate.txt`) is the
  step the player plays at. Then:
  - **Lands:** `OnPCLoadMapEvent` in the gate sends the player back from any land after their step.
  - **Classes:** `F_UmiJobStep` gives the step each class opens at (2-2 classes 31, Super Novice 41, transcendent 91, TaeKwon / Star
    Gladiator / Soul Linker 103, Ninja / Gunslinger 104, third and expanded classes 141, Summoner 162, fourth classes 172). A
    character whose class opens later is told "Unavailable" and goes back to the character screen.
  - **Items:** `F_UmiEpisodeItems` takes off every equipped item that first appears after the step (checked at login and every 10
    seconds). Which step an item first appears at is in the table `umi_item_step`, loaded at every start from
    `worlds/odin/item-steps.sql`, made by `tools/gen-athena-item-steps.py` from rAthena's monster drops and shops on each step's
    maps. Items with no drop or shop (quest rewards, crafted) count as open from the start.
  - **Buffs:** moving to another episode takes every buff off (`sc_end SC_ALL`), tracked by the character variable `umi_last_step`.
- **Everyone in one copy:** all episodes share one running Athena's. Players in different episodes can still meet in the lands both
  episodes have. A separate copy for each episode is Quest 176's second half (below and in the quests README).

### Remaking the item list

After a new rAthena commit, or a change to `episode-gate.txt`:
`cd umiro/rathena && python3 tools/gen-athena-item-steps.py /path/to/rathena-source > worlds/odin/item-steps.sql`,
then rebuild Athena's. The script says how many items were listed.

### Separate copies of Athena's for each episode (how a future coder builds it)

Salem: "Each earlier episode needs its own copy of Athena's running. They stay hidden until Episode 2." Everything the copies need
connects to pieces that already exist, so the dropdown, the rules and the database stay the same:

1. **One more map server per episode, same character server.** rAthena lets several map servers join one character server. Each copy
   is a map server only (`map-server` with its own `map_port`, for example 2613, 2614 ...; keep within 2000 to 2999) that loads only
   its episode's maps. Add a compose service per copy, from the same `umiro-world:odin` image, with an environment variable such as
   `UMIRO_ATHENA_COPY_STEP=21`, and have `entrypoint.sh` start only `map-server` for it (no login or character server) and write a
   `map_conf` that lists only the maps whose step (from `episode-gate.txt`) is at or below that step.
2. **Same database, same characters.** All copies use `umiro_odin`, so a character is the same everywhere. rAthena keeps a character
   on one map server at a time, which is what we want.
3. **Sending the player to their copy.** The character server sends each character to the map server that holds their saved map.
   Two ways, pick one: (a) give each copy its own copy of every shared map under a new name (rAthena's map aliases; umiRO already
   clones maps with `tools/umiro-mapclone.c` for Salem's maps), and when a member picks an episode, the portal moves their saved
   map to that copy's name; or (b) a small change in the character server: when a character's account has a row in
   `umiro_athena_choice`, send it to that copy's map server. (a) needs no rAthena code change.
4. **The bridge.** `portal/server.mjs` allows WebSocket targets from `buildTargetMap` in `lib.mjs`; add each copy's map port there,
   and in `client/play/umiro-worlds.js` nothing changes (the map server address comes from the character server).
5. **Rules.** `F_UmiPlayStep` already returns the chosen step, so lands, classes, items and buffs keep working unchanged inside a
   copy. In a copy, `F_UmiEpisodeNow` could return the copy's step instead (read `UMIRO_ATHENA_COPY_STEP` into a server variable at
   start), so the copy feels like the real episode, announcements included.
6. **Counting people.** The portal's count for unlocks adds up characters online in `umiro_odin.char`, which already covers all
   copies.
7. **Hidden until Episode 2.** Start a copy's service only when its step is older than the current step; the Admin Hub could get a
   "copies" box with their status (from `worldStatus`, by checking each copy's map port).
8. **Tests.** Extend `umiro/tests/e2e-play.mjs` to log in, pick Episode 2 in the dropdown (POST `/umiro/api/athena/episode`), and check
   the character lands on the Episode 2 copy's map port; and `e2e-salem-deep.mjs`-style checks for a later land sending the player back.

## PvP on Athena's

None until Chapter 5, Episode 4 (step 162, `ATHENA_PVP_STEP` in `lib.mjs`), the step after the last castles open; then on weekends,
on fields and dungeons (never in towns, never next to the Auctioneer in the Clock Tower). `npc/umiro_pvp_odin.txt` turns the maps' PvP
on and off; the window's green light comes from `pvpStatus` in `lib.mjs`.

## One life on the last episode, the revive and the Auctioneer

From the last step (step 201, `ATHENA_LAST_STEP`), a character that dies is gone until its member revives it. A Game Master can
test it any time with `@onelife on` (and `@onelife off`).

- **At death** (`OnPCDieEvent` in `npc/umiro_athena.txt`): a row in `umiro_odin.umiro_athena_dead`; the player is told what happens
  and taken out of the game. Logging in with that character says "Unavailable: dead. Revive?" and takes it out again.
- **Revive** (umiRO window, Athena's card): "Revive? =100uniTokens", press twice. 100 Union Tokens the first time, then 10 more each
  time that member revives (110, 120 ...; table `umiro_athena_revives`). The portal (`reviveAthena` in `portal/server.mjs`) takes the
  tokens (item 1500001) from the member's Salem's Server characters and storage in one database transaction, only while none of their
  Salem's characters is in the game, and brings the character back with full HP and SP.
- **One character slot (today):** a 100-hour window starts. After 100 hours, or as soon as the member deletes the dead character to make
  a new one, everything it had (inventory, cart and storage) goes to the Auctioneer. The character can still be revived after that,
  without its things.
- **More than one slot:** nothing goes to auction; the dead character just can't be played until it is revived, and the member plays
  another character meanwhile. The number of slots comes from `UMIRO_CHARS_PER_ACCOUNT`, written to `umiro_odin.umiro_world_info` at
  start.
- **How items become lots:** database triggers on Athena's database (`umiro_dead_inventory`, `umiro_dead_cart`, `umiro_dead_storage`,
  `umiro_dead_char`, made by `npc/umiro_athena.txt` at start) copy each item the game deletes from a dead character into
  `umiro_athena_lots`. That covers the 100-hour auction (the script deletes the items) and a member deleting the character (rAthena
  deletes them), so nothing is lost either way.
- **The Auctioneer** (`c_tower1`, first floor of the Clock Tower in Al De Baran, by the way in from town): each item is its own lot for
  24 hours, starting at the item's sell price. A bid takes the zeny at once; the next bid must be 5% higher. When someone bids more,
  the zeny comes back by in-game mail. When a lot ends, the winner gets it by mail; the zeny spent leaves the game; a lot nobody bid on
  goes by mail to StorytellingSalem. PvP is never on in `c_tower1`.

## Classes: when each one opens, and how

Salem (2026-12-28): "classes are the goal. and shouldnt really be part of any last steps ... quests all the way to fourth classes gotta
be implemented into these episodes when its toggleable on and tested and toggleable off." So every class opens with its own step,
through its job-change quest, and closes again when that step is turned off. The last step, Chapter 7, Episode 1, opens no class: it
only switches on one life, after every class (fourth classes included) is already open.

| Classes | Opens at (umiRO's name) | Step | What opens them | Where |
|---|---|---|---|---|
| First classes (Swordman, Magician, Archer, Acolyte, Merchant, Thief), the 2-1 classes (Knight, Wizard, Hunter, Priest, Blacksmith, Assassin) | Chapter 1, Episode 1 (from the start) | 11 | rAthena's official job-change quests, never hidden | `npc/jobs/1-1/`, `npc/jobs/2-1/` (rAthena) |
| 2-2 classes (Crusader, Sage, Bard, Dancer, Monk, Alchemist, Rogue) | Chapter 1, Episode 3 | 31 | their job quests' NPCs show | `job-script: 2-2/` |
| Super Novice | Chapter 2, Episode 1 | 41 | its job quest's NPCs show | `job-script: novice/supernovice` |
| Transcendent classes (Lord Knight and the rest) and baby classes | Chapter 2, Episode 8 | 91 | Valkyrie Hall's rebirth quest and the transcendent job NPCs show | `job-script: valkyrie`, `2-1a/`, `2-2a/` |
| TaeKwon, Star Gladiator, Soul Linker | Chapter 3, Episode 4 | 103 | their job quests' NPCs show | `job-script: 1-1e/taekwon`, `2-1e/`, `2-2e/` |
| Ninja, Gunslinger | Chapter 4, Episode 1 | 104 | their job quests' NPCs show | `job-script: 1-1e/ninja`, `1-1e/gunslinger` |
| Third classes (Rune Knight and the rest) and the expanded classes (Kagerou, Oboro, Rebellion, Super Novice Expanded, Star Emperor, Soul Reaper) | Chapter 5, Episode 1 (renewal rules) | 141 | their job quests' NPCs show | `job-script: 3-1/`, `3-2/`, `2e/`, `novice/supernovice_ex` |
| Doram (Summoner) | Chapter 5, Episode 4 (renewal rules) | 162 | the Doram's job NPCs show | `job-script: doram/` |
| Fourth classes, for every third and expanded class | Chapter 6, Episode 1 (renewal rules) | 172 | the Fourth Class Mentor in Prontera starts guiding players | `npc/umiro_fourth_trial.txt` |
| (One life, no class) | Chapter 7, Episode 1 | 201 | a character that dies on Athena's is gone unless revived | `F_UmiOneLife` in `npc/umiro_athena.txt` |

### How a class opens and closes

1. **The quest is the official one.** Every class but the fourth classes changes job through rAthena's own job-change quest, the same
   as on Loki's and Salem's: the NPCs, the tests and the items are rAthena's scripts in `npc/jobs/` (classic) or `npc/re/jobs/`
   (renewal). umiRO doesn't rewrite them.
2. **The step decides whether its NPCs are there.** `worlds/odin/episode-gate.txt` lists each class's scripts with a `job-script:`
   line under its step (`episode: E.C` there is Gravity's numbering, the step's number). When Athena's world starts,
   `rathena/entrypoint.sh` reads those lines, finds every NPC defined in those scripts, and writes them into
   `F_UmiEpisodeJobs` (`npc/custom/umiro/generated_episode_gate.txt` inside the world). The world loads every job script, then hides
   the NPCs of steps that aren't open yet (`disablenpc`). The log line "episode switch knows ... later job NPCs" counts them (193 on
   classic rules, 669 on renewal rules).
3. **Turning a step on shows them; turning it off hides them again.** `F_UmiEpisodeSet` (`npc/umiro_episode_gate.txt`) calls
   `F_UmiEpisodeJobs` with the new step every time the step moves, forward or back, from the Admin Hub's switch, the Episode Keeper
   or `@episode`. Nothing needs a restart.
4. **A class can't be played in an episode before it.** A player who picks an earlier episode in the umiRO window, with a character
   of a class that opens later, is told the class opens at that step and sent back to the character screen (`F_UmiJobStep` and
   `OnPCLoginEvent` in `npc/umiro_athena.txt`). Those numbers have to match the table above.
5. **Fourth classes are umiRO's own trial.** rAthena at the commit umiRO uses (1c33058) has no fourth-class job quest, so the Fourth
   Class Mentor (`npc/umiro_fourth_trial.txt`, Prontera 155,193, the same NPC on all three worlds) stands in: a third or expanded class
   at base 200 / job 70 defeats 300 monsters of level 150 or more and becomes its fourth class. On Athena's it turns everyone away
   before step 172 ("Fourth classes come to this world at Chapter 6, Episode 1"). When rAthena adds Gravity's fourth-class quest, it
   can replace the Mentor: add its folder as a `job-script:` line under `episode: 17.2` and take the Mentor's line out of
   `worlds/*/scripts.conf`.
6. **Renewal classes need renewal rules.** Third, expanded, Doram and fourth classes only exist on renewal rules, so Athena's world
   has to be switched to renewal before Chapter 5, Episode 1 ("Switching Athena's Server to renewal" above). The switch refuses steps
   141 and up on classic rules.

### Changing when a class opens, or taking one out

- **Open a class at another step:** move its `job-script:` line in `worlds/odin/episode-gate.txt` under that step's `episode:` line,
  and change its number in `F_UmiJobStep` (`npc/umiro_athena.txt`) to the same step; for the fourth classes, also the `172` in
  `npc/umiro_fourth_trial.txt`. Then rebuild and restart Athena's (`$C build umiro-odin && $C up -d umiro-odin`) and run the switch
  test below.
- **Take a class out of Athena's for now:** move its `job-script:` line under a step that hasn't opened yet (its NPCs stay hidden), or
  under the last step. To take it out for good, also take its scripts out of the world: in `rathena/entrypoint.sh` the job scripts are
  loaded from rAthena's `npc/scripts_jobs.conf`; put the class's lines in the world's own `scripts.conf` as `delnpc:` entries
  (rAthena's way to unload a script).
- **Put one back:** undo the line you moved, rebuild and restart.
- **Loki's and Salem's** have no switch: every class is open from the start there (Loki's newest classes, Salem's with umiRO's own class
  upgrades). Nothing here changes them.

### Testing it

`node umiro/tests/e2e-athena-switches.mjs` (umiro/README.md, "Tests") turns every step on in order and off one at a time in a running
world. At each step it checks one of the step's job NPCs is there (Summoner at Chapter 1, Episode 3; Esseray at Chapter 2, Episode 1;
Assassin Cross in Valkyrie Hall at Chapter 2, Episode 8; the Alchemist Spirit at Chapter 3, Episode 4; Akagi at Chapter 4, Episode 1;
a third-class guild NPC at Chapter 5, Episode 1; the Doram's at Chapter 5, Episode 4), that the Fourth Class Mentor turns players away
at Chapter 5, Episode 4 and guides them at Chapter 6, Episode 1, that one life is off at Chapter 6, Episode 3 and on at Chapter 7,
Episode 1, and, turning each step off, that its job NPC is hidden again. For the renewal steps, run it on renewal rules with
`UMIRO_SWITCH_FROM=133`. Last run 2026-12-28: every classic step (241 checks) and every renewal step (189 checks) passed.

## Fourth classes

`npc/umiro_fourth_trial.txt`, the Fourth Class Mentor by the Prontera fountain: a third class at base 200 / job 70 defeats 300
monsters of level 150 or more, then becomes its fourth class. On Athena's it opens at Chapter 6, Episode 1 (renewal rules). It stands
in for Gravity's long fourth-class story, which is a quest.

## Mail to Salem and the welcome message

Same on all three worlds: see `umiro/README.md`, "Mail to Salem". On login, Athena's welcome says there's no PvP yet (it opens at
Chapter 5, Episode 4) and that mail to Salem reaches the admin.

## Adding, changing or taking out a part

- **A new step:** add its block to `episode-gate.txt` (in order), its count and lands to `ATHENA_UNLOCKS` in `lib.mjs` (same step
  number), regenerate `item-steps.sql`, test it, then add it to `ATHENA_READY_STEPS`.
- **Change a count:** `ATHENA_UNLOCKS` in `lib.mjs`; rebuild the portal. Reached marks already in `umiro_milestones` stay.
- **Take out the earlier-episode rules:** remove `npc: npc/custom/umiro/umiro_athena.txt` from `worlds/odin/scripts.conf` and the
  `item-steps.sql` line in `entrypoint.sh`; hide `AthenaPicker` in the window.
- **Take out one life:** in `umiro_athena.txt`, make `F_UmiOneLife` return 0. The tables stay.
- **Change the revive price:** `REVIVE_TOKENS` and `REVIVE_STEP` in `portal/server.mjs`, `F_UmiRevivePrice` in `umiro_athena.txt` and
  `UMIRO_REVIVE_TOKENS` in `UmiroGame.tsx` (keep the three the same).
- **Change the 100 hours:** `REVIVE_HOURS` in `portal/server.mjs` and `INTERVAL 100 HOUR` in `umiro_athena.txt`.
