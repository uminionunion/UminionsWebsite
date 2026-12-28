# Salem's Server (the `salem` world)

umiRO's own world, and the one Salem recommends starting on: renewal rules, rates 50x / 50x / 10x, every class up to the fourth
classes, and most of umiRO's customs (Union Town, houses and stores, the lottery, 5,000 quest givers, Union Tokens, extra castles,
seasons and weather). Semi-moderated: "We're all just trying to have fun". This README explains how Salem's Server works, where its
code is, and how to add, change or take out each part. The master README is [umiro/README.md](README.md), whose "Salem: what's custom"
section lists every custom in detail; the quests for this world are in [quests/README-salem-quests.md](quests/README-salem-quests.md).

## At a glance

| What | Where it is decided | Today |
|---|---|---|
| Rules | `docker-compose.umiro.yml` (`MODE: renewal`) | renewal |
| Ports | `docker-compose.umiro.yml` | login 2630, characters 2631, maps 2632 |
| Database | `umiro_salem`; accounts in `umiro_login` | |
| Character slots per account | `UMIRO_CHARS_PER_ACCOUNT` (compose) and `UMIRO_CHAR_SLOTS` (client/robrowser/patch-umiro-ui.mjs) | 2 |
| Rates and caps | `rathena/worlds/salem/conf/`, `db/` | 50x / 50x / 10x; base 255, job 70; one EXP gain gives at most +1 base / +1 job level |
| Start | Izlude Academy, then the Union Gate to Union Town | |
| War of Emperium | official castles every day 5:30 to 7:30 PM Eastern, plus 30 Union castles across North American time zones | |
| PvP | fields and dungeons on Sundays, Tuesdays, Wednesdays and Thursdays (`npc/salem/salem_wanderers.txt`, `F_UmiPvpDay`) | towns never |
| Red skull | `rathena/tools/umiro_skull.hpp` (game rule), `npc/umiro_skull.txt`, `client/robrowser/patch-umiro-ui.mjs` part 9 | on |
| Union Tokens | item 1500001 (`worlds/salem/db/item_db.yml`), only from NPC Salem outside Payon's weapon shop | |
| unionDollar → Union Tokens swap | `$umiro_ud_swap` | off until Salem says on (`umiro/README.md`, "Switching the unionDollar exchange on or off") |
| Healer | `npc/umiro_healer.txt` | 10 free heals a day per character |
| Fourth classes | `npc/umiro_fourth_trial.txt` | open |

## PvP and the red skull (Salem's FF)

Salem's words: PvP only in the fields, never in towns. A red skull over a player for 48 hours after attacking another player in the
PvP fields. Skull holders can attack and be attacked inside towns; players without skulls can attack skull holders in towns but not
each other. A skull keeps PvP live for that player even after PvP ends. The green PvP light ignores skulls.

How it works:

- **PvP days:** on Sundays, Tuesdays, Wednesdays and Thursdays, fields and dungeons are PvP maps (`F_UmiPvpFields`, the lists from
  `npc/salem/salem_wanderers_list.txt`). Towns never. The window's green light is `pvpStatus('salem')` in `portal/lib.mjs`; it ignores
  skulls. A Game Master can force a day on or off (`$umi_pvp_force_day`, `$umi_pvp_force`).
- **Getting a skull:** in rAthena's `pc_damage` (a player losing HP), the patch in `rathena/tools/umiro_skull.hpp` gives the attacker
  (or the owner of the pet, homunculus or summon that hit) a skull for 48 hours when the map is a PvP map and not War of Emperium. The
  skull is the character variable `umi_skull_until` (a Unix time), so it lasts through logouts and restarts, and it counts real time.
  Every new hit on a PvP map starts the 48 hours again.
- **Fighting with a skull:** in rAthena's `battle_check_target`, the patch lets two players fight on any map that isn't War of Emperium
  or a battleground when either of them has a skull, in towns too and on days without PvP. Party members still can't hit each other.
  Two players without skulls can't fight anywhere PvP is off.
- **Only on Salem's Server:** the patch is built into every world but does nothing unless the server variable `$umi_skull_rule` is set;
  only `npc/umiro_skull.txt` (loaded in `worlds/salem/scripts.conf`) sets it.
- **Seeing it:** every 5 seconds `npc/umiro_skull.txt` writes who has a skull into `umiro_salem.umiro_skulls` and tells a player when
  they get one (with the EF_REDBODY glow) and when it ends. The game page asks the portal every 10 seconds (`GET /umiro/api/skulls?world=salem`)
  and draws those players' names always, in red, with ☠ in front, and shows the attack cursor on a player when either has a skull.
  The look can be changed: see [itemAndSprite_List/README.md](itemAndSprite_List/README.md), "Red skull".
- **Game Masters:** `@skull <name> 0` takes a skull off.

### The red skull, step by step in the code

1. **Build:** `rathena/Dockerfile` copies `tools/umiro_skull.hpp` into rAthena's `src/map/` and adds three lines to rAthena's own code
   with `sed`: an `#include` in `battle.cpp` and `pc.cpp`, the skull check in `battle_check_target` (right after rAthena's bad-karma
   line, "Characters with bad karma may fight amongst them"), and `umiro_skull_note(sd, src)` at the start of `pc_damage`. Each `sed`
   is followed by a `grep`, so if a newer rAthena moved those lines, the build stops with an error instead of building without the
   skull. Every world gets the patch; it is the same file for all three.
2. **Switch:** the patch asks `umiro_skull_rule()`, which reads the server variable `$umi_skull_rule`. `npc/umiro_skull.txt` sets it
   to 1 when Salem's Server starts. Athena's and Loki's never load that script, so their `$umi_skull_rule` stays 0 and the patch does
   nothing there.
3. **A hit:** when a player loses HP (`pc_damage`), `umiro_skull_note` finds who hit (a pet's, homunculus's or summon's owner counts),
   and if it was another player, on a map with PvP on (`MF_PVP`) and not War of Emperium, it writes `umi_skull_until` = now + 48 hours
   on the attacker's character. A miss or a heal writes nothing.
4. **Who may hit whom:** rAthena's `battle_check_target` decides every attack and harmful skill. After its own rules, the patch adds:
   if either player has `umi_skull_until` later than now, and the map is not War of Emperium or a battleground, they are enemies. Party
   and guild rules that come after it in rAthena still apply.
5. **The list and the look:** `npc/umiro_skull.txt` runs every 5 seconds: it tells a player when a skull starts and ends, puts the
   red glow (`EF_REDBODY`) on skull holders, and writes the names of those online into `umiro_salem.umiro_skulls`. The portal reads
   that table (`skullNames` in `portal/server.mjs`, `GET /umiro/api/skulls?world=salem`, kept 5 seconds). The game page asks every
   10 seconds and `client/robrowser/patch-umiro-ui.mjs` part 9 draws ☠ and the red name, and the attack cursor.

### Checking it with two players (Quest 188)

Built and compiled, and the list, the login message and the portal's list were tested; two real players hitting each other was not.
To check it on the live game (about ten minutes, two accounts, two browser windows or a computer and a phone):

1. Make a character on Salem's Server on each account, A and B, not in the same party.
2. On a PvP day (Sunday, Tuesday, Wednesday or Thursday, Eastern; or a Game Master forces it with the Field Watch), take both to a
   field next to a town, for example `prt_fild08` outside Prontera.
3. A hits B once. A should see the skull message, glow red, and both should see A's name in red with ☠ within about 10 seconds.
4. Both walk into Prontera. B attacks A: it should hit (A has a skull). A attacks B: it should hit too. A third character C without a
   skull attacks B in town: it should not be allowed.
5. On a day without PvP (or with the Field Watch forcing PvP off), A and B still fight anywhere but War of Emperium.
6. A Game Master types `@skull <A's name> 0`: within 10 seconds A's name is normal again and A and B can't fight in town.
7. Write down anything that went another way and give it to the coder with the row from the table below.

### If you want to change ... change this

| Change | Code to change | Then rebuild |
|---|---|---|
| How long a skull lasts (48 hours) | `UMIRO_SKULL_SECONDS` in `rathena/tools/umiro_skull.hpp`, and the hours in the messages in `npc/umiro_skull.txt` | all worlds (`$C build umiro-odin`, loki, salem), then `$C up -d` |
| Where a skull can be earned (PvP maps only) | `umiro_skull_note` in `umiro_skull.hpp` (the `MF_PVP` and War of Emperium check) | all worlds |
| Where skull holders can fight (everywhere but WoE and battlegrounds) | `umiro_skull_fight` in `umiro_skull.hpp` | all worlds |
| Whether a summon's or pet's hit counts | the `battle_get_master` line in `umiro_skull_note` | all worlds |
| Which world has it | the `umiro_skull.txt` line in `worlds/<world>/scripts.conf` (and set `$umi_skull_rule` to 0 on a world that drops it) | that world |
| The messages and the red glow | `npc/umiro_skull.txt` | Salem's Server |
| The ☠ mark, red name and attack cursor | `client/robrowser/patch-umiro-ui.mjs` part 9 | the client (`$C build umiro-client`) |
| How fast the mark appears (5 and 10 seconds) | the timer in `npc/umiro_skull.txt`, the cache in `skullNames` (`portal/server.mjs`), the poll in part 9 | Salem's Server, portal, client |
| A newer rAthena breaks the build at the skull lines | the `sed` lines in `rathena/Dockerfile` (find where rAthena moved `battle_check_target`'s karma line and `pc_damage`) | all worlds |

If the check in Quest 188 goes as written, nothing needs changing.

## Mail to Salem and the welcome message

On login: "Welcome! PvP is on in the fields and dungeons on Sundays, Tuesdays, Wednesdays and Thursdays; towns never, except for
players with a red skull." and "To talk to the admin or report anything, send in-game mail to Salem (Admin and GameMaster reach Salem
too)." Salem's Server has its own mailbox for Salem. See `umiro/README.md`, "Mail to Salem".

## Reviving Athena's characters with Union Tokens

When a character dies on Athena's last episode, its member can revive it in the umiRO window for Union Tokens (100, then 10 more each
time). The tokens are taken from that member's characters and storage **on Salem's Server**, only while none of their Salem's
characters is in the game. See [README-athena.md](README-athena.md).

## Adding, changing or taking out a part

- **A new custom:** a script in `rathena/npc/salem/` (or `rathena/npc/`), a line `npc: npc/custom/umiro/...` in
  `worlds/salem/scripts.conf`; custom items in `worlds/salem/db/item_db.yml` (ids 1500001 and up), monsters in `db/mob_db.yml`
  (31001 to 31999), maps in `custom-maps.txt` (and `client/map-aliases.txt`). Add it to "Salem: what's custom" in `umiro/README.md` and
  to the itemAndSprite_List (`python3 rathena/tools/gen-item-sprite-list.py ...`).
- **Take out the red skull:** remove `npc: npc/custom/umiro/umiro_skull.txt` from `worlds/salem/scripts.conf` and set `$umi_skull_rule`
  to 0 once (`@set $umi_skull_rule 0` as a Game Master, or delete its `mapreg` row while the world is stopped). The game patch then does
  nothing; to remove it fully, delete the `umiro_skull.hpp` block in `rathena/Dockerfile` and rebuild all worlds. Take part 9 out of
  `patch-umiro-ui.mjs` and rebuild the client.
- **Change the 48 hours:** `UMIRO_SKULL_SECONDS` in `umiro_skull.hpp` (rebuild the worlds) and the texts in `umiro_skull.txt`.
- **Change PvP days:** `F_UmiPvpDay` (`npc/salem/salem_wanderers.txt`) **and** `PVP_RULES.salem` in `portal/lib.mjs`.
