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
| Fourth classes | `npc/umiro_fourth_trial.txt` (the count: `$@umi_fourth_need` in `npc/salem/salem_classes.txt`) | open; the trial asks for 1,000 monsters of level 150 or more here (300 on the other worlds) |
| Teams | `npc/salem/salem_teams.txt`, `rathena/tools/umiro_teams.hpp` (game rule), `client/robrowser/patch-skin-tone.mjs` (picker), `client/skin-palettes.mjs` (dye) | on, Salem's Server only |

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

## Teams (Salem's BB, OneeeMorePatchhh, 2026-12-28)

Salem's words: a "Team:" choice on the creation screen, above the character. "No Team" is the default and dyes nothing. Black (Onyx),
Red (Fire), Blue (Water), Gold (Lightning), Green (Earth), Pink (Power) and Purple (Ghost) dye the clothes only (never the skin) and
give the team's boosts. Clicking the word "Team" shows Salem's full explanation in yellow, like the job names, until a click anywhere
else. Doram have no skin tone but can choose a team. People on the same team can't hurt each other in PvP or on fields, only in the War
of Emperium. /TeamRankings shows who has destroyed the most players of the other teams. Only on Salem's Server.

| Team | Its own boosts | Against the other teams |
|---|---|---|
| No Team | none | normal damage on Onyx, double on Pink; regular on Purple (Purple's rule "takes regular damage from No Team" wins over No Team's "double on Purple") |
| Onyx (Black) | none | takes a quarter of the damage from the other teams (four times the defense and magic defense), but full damage from No Team; immune to ranged attacks except Pink's and No Team's, and takes full ranged damage from Pink; double ranged damage on Pink, double physical on Purple |
| Fire (Red) | +20% physical, +10% fire (attacks, weapons, spells) | double on Earth |
| Water (Blue) | +10% magic, +5% water; HP and SP recovery doubled | double on Fire; Purple's magic does nothing to Water |
| Lightning (Gold) | +5% physical, +5% lightning (the game's wind element); attack speed +15%; walking speed doubled; healing items heal twice as much (HP and SP); its healing spells heal twice as much | double on Water |
| Earth (Green) | ranged attacks +30%, ranged earth attacks another +20%; twice the HP, half the SP; HP recovery four times, SP recovery half; earth magic ten times as strong with no gear and no weapon at all | double on Lightning |
| Power (Pink) | | double physical and ranged damage on every team but Purple and No Team, four times while weather is on their field; on Purple, normal physical and ranged and half magic; no physical or ranged damage on No Team (magic normal); immune to Earth's and Ghost's magic; can't be healed by anyone else (potions and their own heals work), and is hurt instead |
| Ghost (Purple) | twice the max SP; equipment magic defense 0 | three times the magic on every team but No Team (on Pink it does nothing, because Pink's immunity to Ghost's magic wins over the five times); its magic does nothing to Water, its physical attacks nothing to Fire, its ranged attacks nothing to Lightning |

How it works:

- **The look:** the team and the skin tone share the character's body palette (the "clothes colour" look): `100 + team x 13 + tone`,
  where tone is 0 to 11 and 12 means no tone (a Doram). So the No Team tones stay 100 to 111 and the last number is 203
  (`max_cloth_color: 203` in `worlds/salem/conf/battle_conf.txt`). The creation screen sends the team with the tone to the portal
  (`POST /umiro/api/skin`, `setCreationSkin` in `portal/server.mjs`; teams are refused on the other worlds). umiRO's client server makes
  the palette (`client/skin-palettes.mjs`: `skinPalette` tones the skin, `teamDye` gives every other drawn shade the team's colour,
  keeping its light and shade; outlines and grey metal stay). The Union Mirror keeps the team when the tone changes.
- **The team in the game:** at log-in `salem_teams.txt` reads the team from the look into the character variable `umi_team` and gives the
  stat boosts (`bonus_script`, kept while logged in). `$umi_team_rule = 1` (set by the same script, so only this world) switches on the
  game rules in `rathena/tools/umiro_teams.hpp`: `umiro_team_damage` at the start of rAthena's `battle_calc_damage` (the damage between
  teams, the boosts by kind and element, the same team doing nothing outside War of Emperium maps), and `umiro_team_heal` around
  `skill_calc_heal`. An attack is magic if rAthena marks it magic, ranged if it's a long-range weapon attack or skill, and physical
  otherwise. A homunculus, summon or trap counts as its owner's.
- **Weather (Pink):** `salem_weather.txt` gives everyone on a field with weather `@umi_weather_until` every 30 seconds; Pink's
  attacks are four times while that is in the future.
- **/TeamRankings** (or `@teamrankings`): the table `umiro_team_kills` (made by the script). A kill of another team's player is +1. A
  ranged or magic killing blow on a No Team player outside the War of Emperium is -1, never below 0; a physical one changes nothing.
  The game remembers the kind of each player's last hit (`@umi_hit`) for this.

Changing or taking out:

| To change | Where | Rebuild |
|---|---|---|
| A team's damage rules or boosts by kind | `umiro_team_damage` in `rathena/tools/umiro_teams.hpp` | Salem's world (all worlds build it, but only Salem switches it on) |
| HP, SP, recovery, speed, item heals, magic defense | `$@umi_team_bonus$` in `npc/salem/salem_teams.txt` | none (`@reloadscript`) |
| The heal rules | `umiro_team_heal` in `umiro_teams.hpp` | Salem's world |
| A team's colour | `TEAM_COLOURS` in `client/skin-palettes.mjs` and `UMIRO_TEAMS` in `client/robrowser/patch-skin-tone.mjs` | the client |
| The explanation text | `UMIRO_TEAM_HELP` in `patch-skin-tone.mjs` | the client |
| The rankings' points | `OnPCKillEvent` in `salem_teams.txt` | none |
| Take Teams out | remove `npc: npc/custom/umiro/salem/salem_teams.txt` from `worlds/salem/scripts.conf` and set `$umi_team_rule` to 0 once (`@set $umi_team_rule 0`); take `umiroAddTeamPicker` out of `patch-skin-tone.mjs`. To remove the game rule fully, delete the `umiro_teams.hpp` block in `rathena/Dockerfile` | the client and the worlds |

Tests: `tests/skin-palettes.test.mjs` (the look numbers, the dye), the browser test of the creation screen (the picker, the yellow
explanation, the palettes asked for, the saved look 142 for Water with Caramel), and `UMIRO_DEEP_ONLY=teams node umiro/tests/e2e-salem-deep.mjs` (the rules in the game: same team, Pink on No Team, Ghost on Fire, the rankings, healing Pink).

## Mail to Salem and the welcome message

On login: "Welcome! PvP is on in the fields and dungeons on Sundays, Tuesdays, Wednesdays and Thursdays; towns never, except for
players with a red skull." and "To talk to the admin or report anything, send in-game mail to Salem (Admin and GameMaster reach Salem
too)." Salem's Server has its own mailbox for Salem. See `umiro/README.md`, "Mail to Salem".

## Union Tokens on every world (OneeeMorePatchhh, Salem 2026-12-28)

Salem's words: Union Tokens turn on by themselves when Athena's Server opens the third classes, and the admin can switch them on earlier
in the Admin Hub. "Loki unionTokens can only be used in Loki ..., Salem's unionTokens can only be used in Salem's Server ...; Athena's
unionTokens can only be used in Athena's Server." Purchases with unionDollars hand over the tokens only once the payment went through,
and every purchase is logged for the admin (7 days, 90 days with an error). Union Tokens count as donations made with unionDollars, as
the terms of use and privacy policy will say (root README, Quest 196).

| Part | Where |
|---|---|
| On or off | `tokensOn` in `portal/lib.mjs` (on from step 141, Chapter 5, Episode 1, or the Admin Hub switch `umiro_settings.tokens_on`); the portal writes it to each world's `umiro_world_info` every minute; the game reads it in `npc/umiro_tokens.txt` (`F_UmiTokensOn`, each time it asks). A Game Master's switch at Salem in Payon (`$umiro_ud_swap`) still turns Salem's exchange on early. |
| The exchange | Salem's: Salem outside Payon's weapon shop (`salem_payon_salem.txt`). Loki's and Athena's: the Union Token Exchanger in Prontera (162,190, `npc/umiro_token_exchange.txt`). Each world's own `umiro_ud_exchange` table; the item 1500001 is in each world's `db/item_db.yml`. |
| Payment, then tokens | `processExchanges` in `portal/server.mjs` asks uminion.com with the member's own login (`/api/uniondollars/umiro-tokens`, with the world); the game hands the tokens over only for rows marked `paid`. |
| The log | `umiro_token_log` (login database): asked, paid, refused, waiting, tokens handed over, with who, which world, how much, when and why. Admin Hub → umiRO → Union Tokens shows it, with All, Paid, Failed or errors, and Waiting. |
| Paying with tokens | StorytellingSalem's team change (24 tokens), once tokens are on; Athena's revive takes Athena's own tokens. |

## Character slots for Union Tokens (Salem, 2026-12-28)

Salem's Server starts each account with 2 character slots. More slots are bought one at a time for **1 Union Token each** (MiiiiniPatch, Salem 2026-12-30; ~~100 for the first extra slot, then double each
time (200, 400, 800, 1,600)~~), up to 6 slots. Buy them from Salem outside Payon's weapon shop: "Buy with Union Tokens", then "A character slot". A slot is for this world only, for every character of the account here.
The character server holds each account to its slots. How it works: umiro/README.md, "Round 8". unionTokens bought on uminion.com count too (the bag's tokens are spent first); not enough opens the store's checkout with the next pack size up. How it works: umiro/README.md, "Round 11, MiiiiniPatch".

## Reviving Athena's characters with Union Tokens

When a character dies on Athena's last episode, its member can revive it in the umiRO window for Union Tokens (100, then 10 more each
time). The tokens are taken from that member's characters and storage **on Athena's Server** (~~on Salem's Server~~: each world's tokens
stay on that world), only while none of their Athena's characters is in the game. See [README-athena.md](README-athena.md).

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

## Races and harder monsters on Salem's Server (Salem, 2026-12-28, MiniPatchOneMore)

- Salem's has every race and every race power, and teams. The race is picked on the creation screen, or at the Union Mirror in
  Union Town for **100 Union Tokens** a change (MiiiiniPatch, Salem 2026-12-30: "It costs, with the mirror, 100unionTokens, to change a
  race."; `npc/salem/salem_skin.txt`; a Doram has no race); Ghost is bought for 1 Union Token from Salem outside the Payon weapon
  shop ("The Ghost race (1 token)" in Salem's goods), or on the creation screen with a unionToken bought on uminion.com. The look is 100 + team x 19 + race. The full race list is in `README.md`, round 10.
- Monsters above level 10 are 10 times harder (HP and attack; `UMIRO_MOB_HARDER: "10"` in `docker-compose.umiro.yml`), and so is the
  Emperium (Salem, 2026-12-30: "Make emps in Salem 10x harder"; `UMIRO_MOB_HARDER_EMPERIUM: "1"`).
- A changed class upgrade now gives the team's and the race's bonuses back at once (`salem_classes.txt`; before, the team's waited for
  the next log-in).
