<!-- Made by umiro/itemAndSprite_List/tools/server-lists.py on 2026-12-31. Remade each run; notes go in README.md. -->

# ScholahRO: its code

Every file of code ScholahRO runs, with its line count, in three groups. A file in the first group changes ScholahRO only. A script in the second group that says "shared with Salem's Server" changes Salem's Server too, until it is copied into `umiro/rathena/npc/scholah/` and `umiro/rathena/worlds/scholah/scripts.conf` points at the copy (README.md in this folder says how). The third group is code every umiRO server runs.

**The short version:** 14 files of its own (85,202 lines, settings and databases in `umiro/rathena/worlds/scholah/`); 100 scripts loaded (0 lines of its own, 29,092 shared with Salem's Server, 685 shared by every server); 5,802 lines of code shared by every umiRO server.

Today ScholahRO is an exact copy of Salem's Server: its own folder is a copy of `worlds/salem` (only the server name differs), and it loads Salem's scripts.

## 1. Its own files

| File | Lines |
|---|---:|
| `umiro/rathena/worlds/scholah/conf/battle_conf.txt` | 46 |
| `umiro/rathena/worlds/scholah/conf/char_conf.txt` | 7 |
| `umiro/rathena/worlds/scholah/conf/login_conf.txt` | 8 |
| `umiro/rathena/worlds/scholah/conf/packet_conf.txt` | 8 |
| `umiro/rathena/worlds/scholah/custom-maps.txt` | 169 |
| `umiro/rathena/worlds/scholah/db/castle_db.yml` | 186 |
| `umiro/rathena/worlds/scholah/db/item_combos.yml` | 323 |
| `umiro/rathena/worlds/scholah/db/item_db.yml` | 8,803 |
| `umiro/rathena/worlds/scholah/db/job_stats.yml` | 49,984 |
| `umiro/rathena/worlds/scholah/db/mob_avail.yml` | 1,123 |
| `umiro/rathena/worlds/scholah/db/mob_db.yml` | 24,003 |
| `umiro/rathena/worlds/scholah/db/quest_db.yml` | 311 |
| `umiro/rathena/worlds/scholah/house-maps.txt` | 114 |
| `umiro/rathena/worlds/scholah/scripts.conf` | 117 |
| **All** | **85,202** |

## 2. The scripts it loads (from its scripts.conf, in order)

| Script | Lines | Whose |
|---|---:|---|
| `umiro/rathena/npc/salem/salem_woe.txt` | 114 | shared with Salem's Server |
| `umiro/rathena/npc/umiro_healer.txt` | 35 | shared by every umiRO server |
| `umiro/rathena/npc/salem/salem_maps.txt` | 39 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_payon_salem.txt` | 302 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_town.txt` | 183 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_hall.txt` | 175 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_quests.txt` | 108 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_field.txt` | 10 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_arena.txt` | 85 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_events.txt` | 272 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_dungeon.txt` | 81 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_rewards.txt` | 148 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_deep.txt` | 43 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_orchard.txt` | 74 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_guide.txt` | 81 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_post.txt` | 51 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_bounty.txt` | 41 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_shore.txt` | 68 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_honors.txt` | 39 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_tailor.txt` | 27 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_trial.txt` | 81 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_property.txt` | 563 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_property_list.txt` | 13,640 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_lottery.txt` | 136 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_fishing.txt` | 169 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_peak.txt` | 113 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_skills.txt` | 29 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_kitten.txt` | 49 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_album.txt` | 69 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_challenge.txt` | 62 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_market.txt` | 75 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_stable.txt` | 29 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_lucky.txt` | 34 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_supply.txt` | 27 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_pets.txt` | 27 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_grove.txt` | 88 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_isle.txt` | 106 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_crypt.txt` | 99 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_frost.txt` | 107 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_sands.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_forge.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_marsh.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_canyon.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_riddle.txt` | 138 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_tomb.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_high.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_partyboard.txt` | 50 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_clock.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_almanac.txt` | 53 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_abyss.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_ruins.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_calendar.txt` | 57 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_glacier.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_raid.txt` | 79 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_garden.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_keep.txt` | 105 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_fortune.txt` | 47 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_fame.txt` | 38 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_atlas.txt` | 49 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_bosshunt.txt` | 61 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_workshop.txt` | 103 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_crier.txt` | 66 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_stylist.txt` | 24 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_winter.txt` | 60 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_vault.txt` | 97 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_expedition.txt` | 49 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_yard.txt` | 15 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_race.txt` | 54 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_recycler.txt` | 25 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_codex.txt` | 71 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_weekend.txt` | 33 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_treasure.txt` | 64 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_passport.txt` | 85 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_quest_givers.txt` | 114 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_quest_givers_list.txt` | 3,370 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_wilds.txt` | 103 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_wilds_list.txt` | 2,962 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_wilds_trade.txt` | 148 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_wilds_explore.txt` | 123 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_wilds_camp.txt` | 54 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_wilds_mentor.txt` | 59 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_wilds_rift.txt` | 59 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_castles.txt` | 253 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_castles_list.txt` | 350 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_weather.txt` | 429 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_classes.txt` | 190 | shared with Salem's Server |
| `umiro/rathena/npc/umiro_races.txt` | 227 | shared by every umiRO server |
| `umiro/rathena/npc/salem/salem_teams.txt` | 122 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_skin.txt` | 68 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_wanderers_list.txt` | 39 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_wanderers.txt` | 222 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_hunters.txt` | 79 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_festival.txt` | 154 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_chests.txt` | 138 | shared with Salem's Server |
| `umiro/rathena/npc/salem/salem_today.txt` | 34 | shared with Salem's Server |
| `umiro/rathena/npc/umiro_admin.txt` | 49 | shared by every umiRO server |
| `umiro/rathena/npc/umiro_skull.txt` | 64 | shared by every umiRO server |
| `umiro/rathena/npc/umiro_fourth_trial.txt` | 88 | shared by every umiRO server |
| `umiro/rathena/npc/umiro_tokens.txt` | 132 | shared by every umiRO server |
| `umiro/rathena/npc/umiro_char_slots.txt` | 90 | shared by every umiRO server |

## 3. Code every umiRO server shares

A change in one of these files changes every server. To give ScholahRO a different rule here, the code checks the world (as the portal's `salemLike` and `worldOpenTo` do today).

### Game server changes (C++ patched into rAthena by the Dockerfile)

| File | Lines |
|---|---:|
| `umiro/rathena/tools/umiro_races.hpp` | 250 |
| `umiro/rathena/tools/umiro_skull.hpp` | 47 |
| `umiro/rathena/tools/umiro_slots.hpp` | 59 |
| `umiro/rathena/tools/umiro_teams.hpp` | 130 |
| `umiro/rathena/tools/umiro_races_script.inc` | 38 |
| `umiro/rathena/tools/umiro_races_script_def.inc` | 4 |
| `umiro/rathena/tools/umiro-mapclone.c` | 67 |
| `umiro/rathena/Dockerfile` | 117 |
| `umiro/rathena/entrypoint.sh` | 300 |

### The umiRO portal (logins, the game bridge, Union Tokens, the window's answers)

| File | Lines |
|---|---:|
| `umiro/portal/lib.mjs` | 429 |
| `umiro/portal/server.mjs` | 1,517 |

### The game page and browser client changes

| File | Lines |
|---|---:|
| `umiro/client/play/umiro.html` | 155 |
| `umiro/client/play/umiro-worlds.js` | 81 |
| `umiro/client/robrowser/patch-skin-tone.mjs` | 744 |
| `umiro/client/robrowser/patch-uminion-login.mjs` | 119 |
| `umiro/client/robrowser/patch-umiro-ui.mjs` | 298 |
| `umiro/client/umiro-client.mjs` | 207 |
| `umiro/client/map-aliases.txt` | 166 |

### The umiRO window on uminion.com

| File | Lines |
|---|---:|
| `includes/uhub/src/features/umiro/UmiroGame.tsx` | 768 |
| `includes/uhub/src/features/umiro/umiro-names.ts` | 12 |

### Servers, databases and ports

| File | Lines |
|---|---:|
| `umiro/docker-compose.umiro.yml` | 275 |
| `umiro/db/01-umiro-databases.sql` | 19 |

The engines themselves (rAthena and roBrowser, open source) are the same for every server; ../code-origins.md compares them with umiRO's changes.
