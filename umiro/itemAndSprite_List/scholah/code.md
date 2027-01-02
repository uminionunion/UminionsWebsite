<!-- Made by umiro/itemAndSprite_List/tools/server-lists.py on 2026-12-31. Remade each run; notes go in README.md. -->

# ScholahRO: its code

Every file of code ScholahRO runs, with its line count, in three groups. A file in the first group changes ScholahRO only. A script in the second group that says "shared with Salem's Server" changes Salem's Server too, until it is copied into `umiro/rathena/npc/scholah/` and `umiro/rathena/worlds/scholah/scripts.conf` points at the copy (README.md in this folder says how). The third group is code every umiRO server runs.

**The short version:** 117 files of its own (115,549 lines, settings and databases in `umiro/rathena/worlds/scholah/` and `umiro/rathena/npc/scholah/`); 100 scripts loaded (29,777 lines of its own, 0 shared with Salem's Server, 0 shared by every server); 5,848 lines of code shared by every umiRO server.

ScholahRO plays like Salem's Server, from its own copies of every script it loads (`umiro/rathena/npc/scholah/`); README.md in this folder lists what is changed.

## 1. Its own files

| File | Lines |
|---|---:|
| `umiro/client/art/scholah/make-art.py` | 64 |
| `umiro/client/scholah-look.mjs` | 364 |
| `umiro/client/scholah-sound.mjs` | 100 |
| `umiro/rathena/npc/scholah/salem_abyss.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_album.txt` | 69 |
| `umiro/rathena/npc/scholah/salem_almanac.txt` | 53 |
| `umiro/rathena/npc/scholah/salem_arena.txt` | 85 |
| `umiro/rathena/npc/scholah/salem_atlas.txt` | 49 |
| `umiro/rathena/npc/scholah/salem_bosshunt.txt` | 61 |
| `umiro/rathena/npc/scholah/salem_bounty.txt` | 41 |
| `umiro/rathena/npc/scholah/salem_calendar.txt` | 57 |
| `umiro/rathena/npc/scholah/salem_canyon.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_castles.txt` | 253 |
| `umiro/rathena/npc/scholah/salem_castles_list.txt` | 350 |
| `umiro/rathena/npc/scholah/salem_challenge.txt` | 62 |
| `umiro/rathena/npc/scholah/salem_chests.txt` | 138 |
| `umiro/rathena/npc/scholah/salem_classes.txt` | 190 |
| `umiro/rathena/npc/scholah/salem_clock.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_codex.txt` | 71 |
| `umiro/rathena/npc/scholah/salem_crier.txt` | 66 |
| `umiro/rathena/npc/scholah/salem_crypt.txt` | 99 |
| `umiro/rathena/npc/scholah/salem_deep.txt` | 43 |
| `umiro/rathena/npc/scholah/salem_dungeon.txt` | 81 |
| `umiro/rathena/npc/scholah/salem_events.txt` | 272 |
| `umiro/rathena/npc/scholah/salem_expedition.txt` | 49 |
| `umiro/rathena/npc/scholah/salem_fame.txt` | 38 |
| `umiro/rathena/npc/scholah/salem_festival.txt` | 154 |
| `umiro/rathena/npc/scholah/salem_field.txt` | 10 |
| `umiro/rathena/npc/scholah/salem_fishing.txt` | 169 |
| `umiro/rathena/npc/scholah/salem_forge.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_fortune.txt` | 47 |
| `umiro/rathena/npc/scholah/salem_frost.txt` | 107 |
| `umiro/rathena/npc/scholah/salem_garden.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_glacier.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_grove.txt` | 88 |
| `umiro/rathena/npc/scholah/salem_guide.txt` | 81 |
| `umiro/rathena/npc/scholah/salem_hall.txt` | 175 |
| `umiro/rathena/npc/scholah/salem_high.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_honors.txt` | 39 |
| `umiro/rathena/npc/scholah/salem_hunters.txt` | 79 |
| `umiro/rathena/npc/scholah/salem_isle.txt` | 106 |
| `umiro/rathena/npc/scholah/salem_keep.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_kitten.txt` | 49 |
| `umiro/rathena/npc/scholah/salem_lottery.txt` | 136 |
| `umiro/rathena/npc/scholah/salem_lucky.txt` | 34 |
| `umiro/rathena/npc/scholah/salem_maps.txt` | 39 |
| `umiro/rathena/npc/scholah/salem_market.txt` | 75 |
| `umiro/rathena/npc/scholah/salem_marsh.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_orchard.txt` | 74 |
| `umiro/rathena/npc/scholah/salem_partyboard.txt` | 50 |
| `umiro/rathena/npc/scholah/salem_passport.txt` | 85 |
| `umiro/rathena/npc/scholah/salem_payon_salem.txt` | 302 |
| `umiro/rathena/npc/scholah/salem_peak.txt` | 113 |
| `umiro/rathena/npc/scholah/salem_pets.txt` | 27 |
| `umiro/rathena/npc/scholah/salem_post.txt` | 51 |
| `umiro/rathena/npc/scholah/salem_property.txt` | 563 |
| `umiro/rathena/npc/scholah/salem_property_list.txt` | 13,640 |
| `umiro/rathena/npc/scholah/salem_quest_givers.txt` | 114 |
| `umiro/rathena/npc/scholah/salem_quest_givers_list.txt` | 3,370 |
| `umiro/rathena/npc/scholah/salem_quests.txt` | 108 |
| `umiro/rathena/npc/scholah/salem_race.txt` | 54 |
| `umiro/rathena/npc/scholah/salem_raid.txt` | 79 |
| `umiro/rathena/npc/scholah/salem_recycler.txt` | 25 |
| `umiro/rathena/npc/scholah/salem_rewards.txt` | 148 |
| `umiro/rathena/npc/scholah/salem_riddle.txt` | 138 |
| `umiro/rathena/npc/scholah/salem_ruins.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_sands.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_shore.txt` | 68 |
| `umiro/rathena/npc/scholah/salem_skills.txt` | 29 |
| `umiro/rathena/npc/scholah/salem_skin.txt` | 68 |
| `umiro/rathena/npc/scholah/salem_stable.txt` | 29 |
| `umiro/rathena/npc/scholah/salem_stylist.txt` | 24 |
| `umiro/rathena/npc/scholah/salem_supply.txt` | 27 |
| `umiro/rathena/npc/scholah/salem_tailor.txt` | 27 |
| `umiro/rathena/npc/scholah/salem_teams.txt` | 122 |
| `umiro/rathena/npc/scholah/salem_today.txt` | 34 |
| `umiro/rathena/npc/scholah/salem_tomb.txt` | 105 |
| `umiro/rathena/npc/scholah/salem_town.txt` | 183 |
| `umiro/rathena/npc/scholah/salem_treasure.txt` | 64 |
| `umiro/rathena/npc/scholah/salem_trial.txt` | 81 |
| `umiro/rathena/npc/scholah/salem_vault.txt` | 97 |
| `umiro/rathena/npc/scholah/salem_wanderers.txt` | 222 |
| `umiro/rathena/npc/scholah/salem_wanderers_list.txt` | 39 |
| `umiro/rathena/npc/scholah/salem_weather.txt` | 429 |
| `umiro/rathena/npc/scholah/salem_weekend.txt` | 33 |
| `umiro/rathena/npc/scholah/salem_wilds.txt` | 103 |
| `umiro/rathena/npc/scholah/salem_wilds_camp.txt` | 54 |
| `umiro/rathena/npc/scholah/salem_wilds_explore.txt` | 123 |
| `umiro/rathena/npc/scholah/salem_wilds_list.txt` | 2,962 |
| `umiro/rathena/npc/scholah/salem_wilds_mentor.txt` | 59 |
| `umiro/rathena/npc/scholah/salem_wilds_rift.txt` | 59 |
| `umiro/rathena/npc/scholah/salem_wilds_trade.txt` | 148 |
| `umiro/rathena/npc/scholah/salem_winter.txt` | 60 |
| `umiro/rathena/npc/scholah/salem_woe.txt` | 114 |
| `umiro/rathena/npc/scholah/salem_workshop.txt` | 103 |
| `umiro/rathena/npc/scholah/salem_yard.txt` | 15 |
| `umiro/rathena/npc/scholah/umiro_admin.txt` | 49 |
| `umiro/rathena/npc/scholah/umiro_char_slots.txt` | 90 |
| `umiro/rathena/npc/scholah/umiro_fourth_trial.txt` | 88 |
| `umiro/rathena/npc/scholah/umiro_healer.txt` | 35 |
| `umiro/rathena/npc/scholah/umiro_races.txt` | 227 |
| `umiro/rathena/npc/scholah/umiro_skull.txt` | 64 |
| `umiro/rathena/npc/scholah/umiro_tokens.txt` | 132 |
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
| `umiro/tests/scholah-look.test.mjs` | 142 |
| **All** | **115,549** |

## 2. The scripts it loads (from its scripts.conf, in order)

| Script | Lines | Whose |
|---|---:|---|
| `umiro/rathena/npc/scholah/salem_woe.txt` | 114 | its own |
| `umiro/rathena/npc/scholah/umiro_healer.txt` | 35 | its own |
| `umiro/rathena/npc/scholah/salem_maps.txt` | 39 | its own |
| `umiro/rathena/npc/scholah/salem_payon_salem.txt` | 302 | its own |
| `umiro/rathena/npc/scholah/salem_town.txt` | 183 | its own |
| `umiro/rathena/npc/scholah/salem_hall.txt` | 175 | its own |
| `umiro/rathena/npc/scholah/salem_quests.txt` | 108 | its own |
| `umiro/rathena/npc/scholah/salem_field.txt` | 10 | its own |
| `umiro/rathena/npc/scholah/salem_arena.txt` | 85 | its own |
| `umiro/rathena/npc/scholah/salem_events.txt` | 272 | its own |
| `umiro/rathena/npc/scholah/salem_dungeon.txt` | 81 | its own |
| `umiro/rathena/npc/scholah/salem_rewards.txt` | 148 | its own |
| `umiro/rathena/npc/scholah/salem_deep.txt` | 43 | its own |
| `umiro/rathena/npc/scholah/salem_orchard.txt` | 74 | its own |
| `umiro/rathena/npc/scholah/salem_guide.txt` | 81 | its own |
| `umiro/rathena/npc/scholah/salem_post.txt` | 51 | its own |
| `umiro/rathena/npc/scholah/salem_bounty.txt` | 41 | its own |
| `umiro/rathena/npc/scholah/salem_shore.txt` | 68 | its own |
| `umiro/rathena/npc/scholah/salem_honors.txt` | 39 | its own |
| `umiro/rathena/npc/scholah/salem_tailor.txt` | 27 | its own |
| `umiro/rathena/npc/scholah/salem_trial.txt` | 81 | its own |
| `umiro/rathena/npc/scholah/salem_property.txt` | 563 | its own |
| `umiro/rathena/npc/scholah/salem_property_list.txt` | 13,640 | its own |
| `umiro/rathena/npc/scholah/salem_lottery.txt` | 136 | its own |
| `umiro/rathena/npc/scholah/salem_fishing.txt` | 169 | its own |
| `umiro/rathena/npc/scholah/salem_peak.txt` | 113 | its own |
| `umiro/rathena/npc/scholah/salem_skills.txt` | 29 | its own |
| `umiro/rathena/npc/scholah/salem_kitten.txt` | 49 | its own |
| `umiro/rathena/npc/scholah/salem_album.txt` | 69 | its own |
| `umiro/rathena/npc/scholah/salem_challenge.txt` | 62 | its own |
| `umiro/rathena/npc/scholah/salem_market.txt` | 75 | its own |
| `umiro/rathena/npc/scholah/salem_stable.txt` | 29 | its own |
| `umiro/rathena/npc/scholah/salem_lucky.txt` | 34 | its own |
| `umiro/rathena/npc/scholah/salem_supply.txt` | 27 | its own |
| `umiro/rathena/npc/scholah/salem_pets.txt` | 27 | its own |
| `umiro/rathena/npc/scholah/salem_grove.txt` | 88 | its own |
| `umiro/rathena/npc/scholah/salem_isle.txt` | 106 | its own |
| `umiro/rathena/npc/scholah/salem_crypt.txt` | 99 | its own |
| `umiro/rathena/npc/scholah/salem_frost.txt` | 107 | its own |
| `umiro/rathena/npc/scholah/salem_sands.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_forge.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_marsh.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_canyon.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_riddle.txt` | 138 | its own |
| `umiro/rathena/npc/scholah/salem_tomb.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_high.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_partyboard.txt` | 50 | its own |
| `umiro/rathena/npc/scholah/salem_clock.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_almanac.txt` | 53 | its own |
| `umiro/rathena/npc/scholah/salem_abyss.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_ruins.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_calendar.txt` | 57 | its own |
| `umiro/rathena/npc/scholah/salem_glacier.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_raid.txt` | 79 | its own |
| `umiro/rathena/npc/scholah/salem_garden.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_keep.txt` | 105 | its own |
| `umiro/rathena/npc/scholah/salem_fortune.txt` | 47 | its own |
| `umiro/rathena/npc/scholah/salem_fame.txt` | 38 | its own |
| `umiro/rathena/npc/scholah/salem_atlas.txt` | 49 | its own |
| `umiro/rathena/npc/scholah/salem_bosshunt.txt` | 61 | its own |
| `umiro/rathena/npc/scholah/salem_workshop.txt` | 103 | its own |
| `umiro/rathena/npc/scholah/salem_crier.txt` | 66 | its own |
| `umiro/rathena/npc/scholah/salem_stylist.txt` | 24 | its own |
| `umiro/rathena/npc/scholah/salem_winter.txt` | 60 | its own |
| `umiro/rathena/npc/scholah/salem_vault.txt` | 97 | its own |
| `umiro/rathena/npc/scholah/salem_expedition.txt` | 49 | its own |
| `umiro/rathena/npc/scholah/salem_yard.txt` | 15 | its own |
| `umiro/rathena/npc/scholah/salem_race.txt` | 54 | its own |
| `umiro/rathena/npc/scholah/salem_recycler.txt` | 25 | its own |
| `umiro/rathena/npc/scholah/salem_codex.txt` | 71 | its own |
| `umiro/rathena/npc/scholah/salem_weekend.txt` | 33 | its own |
| `umiro/rathena/npc/scholah/salem_treasure.txt` | 64 | its own |
| `umiro/rathena/npc/scholah/salem_passport.txt` | 85 | its own |
| `umiro/rathena/npc/scholah/salem_quest_givers.txt` | 114 | its own |
| `umiro/rathena/npc/scholah/salem_quest_givers_list.txt` | 3,370 | its own |
| `umiro/rathena/npc/scholah/salem_wilds.txt` | 103 | its own |
| `umiro/rathena/npc/scholah/salem_wilds_list.txt` | 2,962 | its own |
| `umiro/rathena/npc/scholah/salem_wilds_trade.txt` | 148 | its own |
| `umiro/rathena/npc/scholah/salem_wilds_explore.txt` | 123 | its own |
| `umiro/rathena/npc/scholah/salem_wilds_camp.txt` | 54 | its own |
| `umiro/rathena/npc/scholah/salem_wilds_mentor.txt` | 59 | its own |
| `umiro/rathena/npc/scholah/salem_wilds_rift.txt` | 59 | its own |
| `umiro/rathena/npc/scholah/salem_castles.txt` | 253 | its own |
| `umiro/rathena/npc/scholah/salem_castles_list.txt` | 350 | its own |
| `umiro/rathena/npc/scholah/salem_weather.txt` | 429 | its own |
| `umiro/rathena/npc/scholah/salem_classes.txt` | 190 | its own |
| `umiro/rathena/npc/scholah/umiro_races.txt` | 227 | its own |
| `umiro/rathena/npc/scholah/salem_teams.txt` | 122 | its own |
| `umiro/rathena/npc/scholah/salem_skin.txt` | 68 | its own |
| `umiro/rathena/npc/scholah/salem_wanderers_list.txt` | 39 | its own |
| `umiro/rathena/npc/scholah/salem_wanderers.txt` | 222 | its own |
| `umiro/rathena/npc/scholah/salem_hunters.txt` | 79 | its own |
| `umiro/rathena/npc/scholah/salem_festival.txt` | 154 | its own |
| `umiro/rathena/npc/scholah/salem_chests.txt` | 138 | its own |
| `umiro/rathena/npc/scholah/salem_today.txt` | 34 | its own |
| `umiro/rathena/npc/scholah/umiro_admin.txt` | 49 | its own |
| `umiro/rathena/npc/scholah/umiro_skull.txt` | 64 | its own |
| `umiro/rathena/npc/scholah/umiro_fourth_trial.txt` | 88 | its own |
| `umiro/rathena/npc/scholah/umiro_tokens.txt` | 132 | its own |
| `umiro/rathena/npc/scholah/umiro_char_slots.txt` | 90 | its own |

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
| `umiro/client/play/umiro.html` | 157 |
| `umiro/client/play/umiro-worlds.js` | 81 |
| `umiro/client/robrowser/patch-skin-tone.mjs` | 744 |
| `umiro/client/robrowser/patch-uminion-login.mjs` | 119 |
| `umiro/client/robrowser/patch-umiro-ui.mjs` | 298 |
| `umiro/client/umiro-client.mjs` | 251 |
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
