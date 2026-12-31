# Loki's Server (the `loki` world)

The newest Ragnarok Online with every chapter, episode and class open from the start, at rates 100x / 100x / 10x. 18+ only and not
moderated: Salem's words, "There's no one to report to but a rarely checked mailbox. Please only report illegal stuff/bugs/racism&other-isms".
Every character is anonymous. This README explains every part of Loki's Server, where its code is, and how to add, change or take out
each part. The master README is [umiro/README.md](README.md); its quests are in [quests/README-loki-quests.md](quests/README-loki-quests.md).

## At a glance

| What | Where it is decided | Today |
|---|---|---|
| Rules | `docker-compose.umiro.yml` (`MODE: renewal`) | renewal |
| Ports | `docker-compose.umiro.yml` | login 2620, characters 2621, maps 2622 |
| Database | `umiro_loki`; accounts in `umiro_login` | |
| Character slots per account | `UMIRO_CHARS_PER_ACCOUNT` (compose) and `UMIRO_CHAR_SLOTS` (client/robrowser/patch-umiro-ui.mjs) | 1 |
| Rates and level caps | `rathena/worlds/loki/conf/` and `db/` | 100x / 100x / 10x; base 255, job 70 |
| War of Emperium | rAthena's own castles and times | Tuesdays and Saturdays, 5:30 to 7:30 PM Eastern |
| PvP | `rathena/npc/umiro_pvp_loki.txt`, `portal/lib.mjs` `PVP_RULES` | every night 8 PM to 8 AM Eastern |
| Anonymous names | `portal/server.mjs` (the bridge) and `client/robrowser/patch-umiro-ui.mjs` | AnonymousN |
| Healer | `rathena/npc/umiro_healer.txt` | 3 free heals a day per character, main cities |
| Fourth classes | `rathena/npc/umiro_fourth_trial.txt` | open |
| Warper, instant job changer | none (Salem, round 149) | official job quests only |

## PvP: every night, every map but two

From 8 PM to 8 AM Eastern, PvP is on on every map: fields, dungeons and towns, except **Prontera** and the **first floor of the Clock
Tower in Al De Baran** (`c_tower1`, where Athena's Auctioneer stands; Salem keeps it calm on every world). Code:

- `npc/umiro_pvp_loki.txt` checks the clock at the start and at the top of every hour and calls `F_UmiPvpFields(on, 1, "|prontera|c_tower1|")`
  (`npc/umiro_pvp_common.txt`): the map lists come from `F_UmiWanderList` (fields and dungeons) and its town list; towns are added
  because of the `1`; the maps between the bars are always left off.
- The umiRO window's green PvP light comes from `pvpStatus('loki')` in `portal/lib.mjs`, which knows the same hours.
- To change the hours: `PVP_RULES.loki` in `lib.mjs` **and** the hours in `umiro_pvp_loki.txt` (keep them the same). To add a safe map:
  add `|mapname` inside the bars in `umiro_pvp_loki.txt`, and say so in the window's Loki PvP line (`WoePvpRow` in `UmiroGame.tsx`).

## Anonymous names (Salem's BB)

Players never pick a name on Loki's Server. Every new character is "Anonymous" plus a number that only goes up (Anonymous1,
Anonymous2 ...), the same number for every character of one member.

- **The number:** `umiro_login.umiro_anon` (an auto-increment number per Uminion member), made the first time the member creates a
  character on Loki (`anonymousName` in `portal/server.mjs`).
- **The name:** when the browser sends "make a character" to Loki's character port (2621), the portal's bridge replaces the name in
  that message with AnonymousN before rAthena sees it (`rewriteMakeCharName` in `portal/lib.mjs`, for the 2022 client's three
  creation messages 0x0a39, 0x0970 and 0x0067; the name is bytes 2 to 25). Whatever the player typed never reaches the server.
- **The screen:** on Loki the name box on the creation screen already says "Anonymous" and can't be typed in
  (`patch-umiro-ui.mjs`, the CharCreateCommon part).
- **One slot:** a member has one character on Loki, so their number is their name. With more slots later, the portal would need a
  second number or a letter for each extra character (the rewrite is the only place to change).
- **Who is who:** only account 1 sees it, in the Admin Hub → ⚔ umiRO → Players: each game account's Uminion user id, game account and
  Anonymous number, and who is on now.

## Bans, sign-ups and who is on (Admin Hub)

Admin Hub → ⚔ umiRO → Players (account 1): how many members signed up for umiRO, how many are on each world now, and every game
account. **Ban** (press twice) sets the game account's login state to 5 (rAthena: "blocked by the Game Master") in `umiro_login.login`,
so every world refuses it, and takes its characters out of the game within 5 seconds (`kickAccount` in `portal/server.mjs` leaves a
row in each world's `umiro_admin_requests`; `npc/umiro_admin.txt` reads it). **Unban** sets it back to 0. Account 1's own game account
can't be banned there. Code: `UmiroAdminPanel.tsx` (Players part), `GET /umiro/api/admin/accounts`, `POST /umiro/api/admin/ban`.

## Mail to Salem and the welcome message

On login: "Welcome! PvP is on every night from 8 PM to 8 AM Eastern, on every map but Prontera and the Clock Tower's first floor in Al De
Baran." and "To talk to the admin or report anything, send in-game mail to Salem (Admin and GameMaster reach Salem too)." Loki has its
own mailbox for Salem. See `umiro/README.md`, "Mail to Salem".

## Adding, changing or taking out a part

- **Back to chosen names:** take the Loki part out of the bridge in `portal/server.mjs` (search `ANON_PREFIX`) and the CharCreateCommon
  part of `patch-umiro-ui.mjs`; rebuild the portal and the client. Characters already made keep their AnonymousN names.
- **More slots:** `UMIRO_CHARS_PER_ACCOUNT` for `umiro-loki` and `UMIRO_CHAR_SLOTS.loki`, together; see "Anonymous names" for names.
- **Change rates:** `rathena/worlds/loki/conf/battle_conf.txt` (rebuild Loki), and the window's rates line `UMIRO_WORLD_RATES.loki`.
- **A Loki-only script:** put it in `rathena/npc/` and add `npc: npc/custom/umiro/<file>` to `rathena/worlds/loki/scripts.conf`.

## Character slots for Union Tokens (Salem, 2026-12-28)

Loki's Server starts each account with 1 character slot. A second character is named "AnonymousN 2", a third "AnonymousN 3". More slots are bought one at a time for **1 Union Token each** (MiiiiniPatch, Salem 2026-12-30; ~~100 for the first extra slot, then double each
time (200, 400, 800, 1,600)~~), up to 6 slots. Buy them from the Union Token Exchanger in Prontera ("Buy a character slot"), whether or not the unionDollar exchange is open. A slot is for this world only, for every character of the account here.
The character server holds each account to its slots. How it works: umiro/README.md, "Round 8". unionTokens bought on uminion.com count too (the bag's tokens are spent first); not enough opens the store's checkout with the next pack size up. How it works: umiro/README.md, "Round 11, MiiiiniPatch".

## Races and harder monsters on Loki's Server (Salem, 2026-12-28, MiniPatchOneMore)

- Loki's has every race and every race power (no teams). The race is picked on the creation screen; Ghost is bought for 1 Union Token
  at the Union Token Exchanger in Prontera. The full race list is in `README.md`, round 10 (`npc/umiro_races.txt`,
  `tools/umiro_races.hpp`).
- Monsters above level 10 are 10 times harder (HP and attack; `UMIRO_MOB_HARDER: "10"` in `docker-compose.umiro.yml`). The Emperium
  keeps its own HP on Loki's (Salem, 2026-12-30: "Keep loki the same").
