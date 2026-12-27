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
