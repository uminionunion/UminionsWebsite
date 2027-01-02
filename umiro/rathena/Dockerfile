# umiRO game world image (README "umiRO" in umiro/README.md).
# One image per world: MODE=prere builds Odin (classic, pre-renewal), MODE=renewal builds Loki.
# rAthena is downloaded from GitHub at a pinned commit; no Gravity game data is in this image.
ARG BASE_IMAGE=ubuntu:24.04
ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${BASE_IMAGE} AS build
ARG RATHENA_REPO=https://github.com/rathena/rathena.git
# rAthena master on Dec 3, 2026 ("DNSBL: Moved feature to common"). Change on purpose only, then rebuild and retest.
ARG RATHENA_COMMIT=1c3305835acb7387463b9e1395c2b58082bc8a1b
ARG MODE=prere
# Must match the PACKETVER in the browser client's config (umiro/client/worlds.js).
ARG PACKETVER=20220406
RUN apt-get update -qq \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
      ca-certificates git build-essential libmariadb-dev libmariadb-dev-compat zlib1g-dev libpcre3-dev \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git init -q rathena && cd rathena \
 && git remote add origin "${RATHENA_REPO}" \
 && git fetch -q --depth 1 origin "${RATHENA_COMMIT}" \
 && git checkout -q FETCH_HEAD \
 && rm -rf .git
WORKDIR /src/rathena
# Round 150 (load test): rAthena's default waits on its connections with select(), which stops at 1,024 (about 1,000 players
# per world, then "accept failed (error 24: Too many open files)" millions of times in the log). epoll and a 16,384 limit lift
# that; docker-compose.umiro.yml gives the worlds the matching open-file limit.
# umiRO's red skull for Salem's Server (tools/umiro_skull.hpp; off unless a world's script switches it on). Each sed is checked,
# so a newer rAthena that moved these lines stops the build here instead of building without the rule.
COPY tools/umiro_skull.hpp src/map/umiro_skull.hpp
RUN sed -i 's|^#include "pet.hpp"$|#include "pet.hpp"\n#include "umiro_skull.hpp"|' src/map/battle.cpp \
 && sed -i 's|^\(\t\t\t\tstate \|= BCT_ENEMY; // Characters with bad karma may fight amongst them\)$|\1\n\t\t\tif( s_bl->type == BL_PC \&\& umiro_skull_fight( static_cast<const map_session_data*>(s_bl), sd, mapdata ) )\n\t\t\t\tstate \|= BCT_ENEMY; // umiRO red skull|' src/map/battle.cpp \
 && sed -i 's|^#include "vending.hpp" // struct s_vending$|#include "vending.hpp" // struct s_vending\n#include "umiro_skull.hpp"|' src/map/pc.cpp \
 && sed -i '/^void pc_damage(map_session_data \*sd,block_list \*src,uint32 hp, uint32 sp, uint32 ap)$/{n;s|^{$|{\n\tif (hp) umiro_skull_note(sd, src); // umiRO red skull|}' src/map/pc.cpp \
 && grep -q "umiro_skull_fight( static_cast" src/map/battle.cpp && grep -q '#include "umiro_skull.hpp"' src/map/battle.cpp \
 && grep -q "umiro_skull_note(sd, src)" src/map/pc.cpp && grep -q '#include "umiro_skull.hpp"' src/map/pc.cpp
# umiRO's Teams for Salem's Server (tools/umiro_teams.hpp; off unless a world's script switches it on): the damage rules between
# teams at the start of battle_calc_damage, and the heal rules around skill_calc_heal. Each sed is checked, like the red skull's.
COPY tools/umiro_teams.hpp src/map/umiro_teams.hpp
RUN sed -i 's|^#include "umiro_skull.hpp"$|#include "umiro_skull.hpp"\n#include "umiro_teams.hpp"|' src/map/battle.cpp \
 && sed -i 's|^\(\tif( battle_config.ksprotection \&\& mob_ksprotected(src, bl) )\)$|\tdamage = umiro_team_damage(src, bl, flag, damage, skill_id, skill_lv); // umiRO teams\n\tif( !damage )\n\t\treturn 0;\n\1|' src/map/battle.cpp \
 && sed -i 's|^#include "pet.hpp"$|#include "pet.hpp"\n#include "umiro_teams.hpp"|' src/map/skill.cpp \
 && sed -i 's|^int32 skill_calc_heal(block_list \*src, block_list \*target, uint16 skill_id, uint16 skill_lv, bool heal) {$|static int32 skill_calc_heal_base(block_list *src, block_list *target, uint16 skill_id, uint16 skill_lv, bool heal);\nint32 skill_calc_heal(block_list *src, block_list *target, uint16 skill_id, uint16 skill_lv, bool heal) { return umiro_team_heal(src, target, skill_calc_heal_base(src, target, skill_id, skill_lv, heal), skill_id, heal); } // umiRO teams\nstatic int32 skill_calc_heal_base(block_list *src, block_list *target, uint16 skill_id, uint16 skill_lv, bool heal) {|' src/map/skill.cpp \
 && grep -q '#include "umiro_teams.hpp"' src/map/battle.cpp && grep -q "umiro_team_damage(src, bl, flag" src/map/battle.cpp \
 && grep -q '#include "umiro_teams.hpp"' src/map/skill.cpp && grep -q "umiro_team_heal(src, target, skill_calc_heal_base" src/map/skill.cpp
# umiRO's character slots per account and world (tools/umiro_slots.hpp; Salem, 2026-12-28): each world's own slots plus the ones bought
# with Union Tokens, at most 6, held by the character server itself.
COPY tools/umiro_slots.hpp src/char/umiro_slots.hpp
RUN sed -i 's|^#include "int_guild.hpp"$|#include "int_guild.hpp"\n#include "umiro_slots.hpp"|' src/char/char_logif.cpp \
 && sed -i 's|^\(\t\t\tsd->char_slots = MIN_CHARS;/\* cap to minimum \*/\)$|\1\n\t\tsd->char_slots = umiro_char_slots(sd->account_id, sd->char_slots); // umiRO slots|' src/char/char_logif.cpp \
 && grep -q '#include "umiro_slots.hpp"' src/char/char_logif.cpp && grep -q "sd->char_slots = umiro_char_slots(sd->account_id, sd->char_slots);" src/char/char_logif.cpp
# umiRO's races for Salem's and Loki's Servers (tools/umiro_races.hpp; Salem, 2026-12-28, MiniPatchOneMore; off unless a world's script
# sets $umi_race_rule): damage rules, status durations and immunities, race skills without items, cooldowns, cast times, the night heal,
# who may found a guild, three script commands, and monsters above level 10 made harder (UMIRO_MOB_HARDER). Each sed is checked.
COPY tools/umiro_races.hpp src/map/umiro_races.hpp
COPY tools/umiro_races_script.inc tools/umiro_races_script_def.inc /tmp/
RUN sed -i 's|^#include "umiro_teams.hpp"$|#include "umiro_teams.hpp"\n#include "umiro_races.hpp"|' src/map/battle.cpp src/map/skill.cpp \
 && sed -i 's|^\(\tdamage = umiro_team_damage(src, bl, flag, damage, skill_id, skill_lv); // umiRO teams\)$|\1\n\tif( damage ) damage = umiro_race_damage(src, bl, flag, damage, skill_id, skill_lv); // umiRO races|' src/map/battle.cpp \
 && sed -i 's|^#include "pet.hpp"$|#include "pet.hpp"\n#include "umiro_races.hpp"|' src/map/status.cpp src/map/mob.cpp src/map/script.cpp \
 && sed -i 's|^#include "umiro_skull.hpp"$|#include "umiro_skull.hpp"\n#include "umiro_races.hpp"|' src/map/pc.cpp \
 && sed -i 's|^#include "trade.hpp"$|#include "trade.hpp"\n#include "umiro_races.hpp"|' src/map/guild.cpp \
 && sed -i 's|^\(\tif (status_change_isDisabledOnMap(type, map_getmapdata(bl->m)))\)$|\tif (umiro_race_sc_block(bl, type)) // umiRO races\n\t\treturn false;\n\1|' src/map/status.cpp \
 && sed -i 's|^\(\t\tduration = status_get_sc_def(src, bl, type, rate, duration, flag);\)$|\1\n\t\tduration = umiro_race_duration(bl, type, duration); // umiRO races|' src/map/status.cpp \
 && sed -i 's|^\(\t\t\t\tif (sc->getSCE(type) \&\& it.second->flag\[SCF_REMOVEONDAMAGED\]\)) {$|\1 \&\& !(type == SC_SLEEP \&\& umiro_race_unwakeable(target))) { // umiRO races|' src/map/status.cpp \
 && sed -i 's|^\(int32 status_change_end( block_list\* bl, enum sc_type type, int32 tid ){\)$|\1\n\tumiro_race_sc_end(bl, type); // umiRO races (Ghost)|' src/map/status.cpp \
 && sed -i 's|^struct s_skill_condition skill_get_requirement(map_session_data\* sd, uint16 skill_id, uint16 skill_lv)$|static struct s_skill_condition skill_get_requirement_base(map_session_data* sd, uint16 skill_id, uint16 skill_lv);\nstruct s_skill_condition skill_get_requirement(map_session_data* sd, uint16 skill_id, uint16 skill_lv) { struct s_skill_condition r = skill_get_requirement_base(sd, skill_id, skill_lv); if (sd) umiro_race_requirement(sd, skill_id, r); return r; } // umiRO races\nstatic struct s_skill_condition skill_get_requirement_base(map_session_data* sd, uint16 skill_id, uint16 skill_lv)|' src/map/skill.cpp \
 && sed -i 's|^\(bool skill_check_condition_castbegin( map_session_data\& sd, uint16 skill_id, uint16 skill_lv ){\)$|\1\n\tif (!umiro_race_castbegin(sd, skill_id)) // umiRO races\n\t\treturn false;|' src/map/skill.cpp \
 && sed -i 's|^int32 skill_castfix(block_list \*bl, uint16 skill_id, uint16 skill_lv) {$|static int32 skill_castfix_base(block_list *bl, uint16 skill_id, uint16 skill_lv);\nint32 skill_castfix(block_list *bl, uint16 skill_id, uint16 skill_lv) { return umiro_race_castfix(bl, skill_id, skill_castfix_base(bl, skill_id, skill_lv)); } // umiRO races\nstatic int32 skill_castfix_base(block_list *bl, uint16 skill_id, uint16 skill_lv) {|' src/map/skill.cpp \
 && sed -i 's|^\(\t//Check for undead skills that convert a no-damage skill into a damage one. \[Skotlex\]\)$|\tif (skill_id == AL_HEAL \&\& umiro_race_night_heal(src, bl, skill_lv, tick)) // umiRO races\n\t\treturn 0;\n\1|' src/map/skill.cpp \
 && sed -i 's|^int32 pc_get_skillcooldown( const map_session_data\* sd, uint16 skill_id, uint16 skill_lv ) {$|static int32 pc_get_skillcooldown_base( const map_session_data* sd, uint16 skill_id, uint16 skill_lv );\nint32 pc_get_skillcooldown( const map_session_data* sd, uint16 skill_id, uint16 skill_lv ) { return umiro_race_cooldown(sd, skill_id, pc_get_skillcooldown_base(sd, skill_id, skill_lv)); } // umiRO races\nstatic int32 pc_get_skillcooldown_base( const map_session_data* sd, uint16 skill_id, uint16 skill_lv ) {|' src/map/pc.cpp \
 && sed -i '/^bool guild_create( map_session_data& sd, const char\* name ){$/,/^\tstruct guild_member m = {};$/ s|^\tstruct guild_member m = {};$|\tif( !umiro_race_may_found_guild( sd ) ) // umiRO races: only Earthlings\n\t\treturn false;\n\n\tstruct guild_member m = {};|' src/map/guild.cpp \
 && sed -i 's|^\(\t\tmob->status.max_hp = cap_value(static_cast<uint32>(maxhp), 1, UINT32_MAX);\)$|\t\tumiro_mob_harder(mob.get(), maxhp); // umiRO: monsters above level 10 harder\n\1|' src/map/mob.cpp \
 && cat /tmp/umiro_races_script.inc >> src/custom/script.inc && cat /tmp/umiro_races_script_def.inc >> src/custom/script_def.inc \
 && for f in battle skill status mob script pc guild; do grep -q '#include "umiro_races.hpp"' src/map/$f.cpp || { echo "no races include in $f"; exit 1; }; done \
 && grep -q "umiro_race_damage(src, bl, flag" src/map/battle.cpp && grep -q "umiro_race_sc_block(bl, type)" src/map/status.cpp \
 && grep -q "umiro_race_duration(bl, type, duration)" src/map/status.cpp && grep -q "umiro_race_unwakeable(target)" src/map/status.cpp \
 && grep -q "umiro_race_sc_end(bl, type)" src/map/status.cpp && grep -q "umiro_race_requirement(sd, skill_id, r)" src/map/skill.cpp \
 && grep -q "umiro_race_castbegin(sd, skill_id)" src/map/skill.cpp && grep -q "umiro_race_castfix(bl, skill_id" src/map/skill.cpp \
 && grep -q "umiro_race_night_heal(src, bl, skill_lv, tick)" src/map/skill.cpp && grep -q "umiro_race_cooldown(sd, skill_id" src/map/pc.cpp \
 && grep -q "umiro_race_may_found_guild( sd )" src/map/guild.cpp && grep -q "umiro_mob_harder(mob.get(), maxhp)" src/map/mob.cpp \
 && grep -q "BUILDIN_FUNC(umiro_groundskill)" src/custom/script.inc && grep -q "BUILDIN_DEF(umiro_groundskill" src/custom/script_def.inc
# MAX_SERVERS: rAthena's login server takes char-server accounts with ids 0 to 4 only. Every umiRO world shares one login table and
# has its own server account id (docker-compose.umiro.yml; entrypoint.sh allows 1 to 29), and aRO (5) and ScholahRO (6) came after
# the first five, so the limit is 30 (2026-12-31).
RUN if [ "${MODE}" = "prere" ]; then PRERE=yes; else PRERE=no; fi \
 && sed -i 's/^#define MAX_MAP_PER_SERVER 1500 /#define MAX_MAP_PER_SERVER 2000 /' src/common/mmo.hpp \
 && grep -q "MAX_MAP_PER_SERVER 2000" src/common/mmo.hpp \
 && sed -i 's/^#define MAX_SERVERS 5 /#define MAX_SERVERS 30 /' src/login/login.hpp \
 && grep -q "^#define MAX_SERVERS 30 " src/login/login.hpp \
 && ./configure --enable-prere=${PRERE} --enable-packetver=${PACKETVER} --enable-64bit=yes --enable-epoll=yes --with-maxconn=16384 >/tmp/configure.log \
 && grep -q "checking for Linux epoll(4)... yes" /tmp/configure.log \
 && make server -j"$(nproc)" >/tmp/make.log 2>&1 || (tail -60 /tmp/make.log; exit 1)
# umiRO's map-cache tool for custom maps (tools/umiro-mapclone.c; used by entrypoint.sh).
COPY tools/umiro-mapclone.c /src/umiro-mapclone.c
RUN gcc -O2 -Wall -o /src/umiro-mapclone /src/umiro-mapclone.c
# Keep only what the servers read at run time.
RUN rm -rf src 3rdparty/*/src tools/*.cpp obj* .github \
 && find . -name '*.o' -delete

# ScholahRO's own map layouts (scholah-maps.mjs, the same file as umiro/client/scholah-maps.mjs): its map cache is drawn here from
# worlds/scholah/map-plan.json, so the game server and the browser agree on every cell. Only the ScholahRO world uses it.
FROM ${NODE_IMAGE} AS scholahmaps
WORKDIR /maps
COPY scholah-maps.mjs scholah-map-cache.mjs ./
COPY worlds/scholah/map-plan.json ./
RUN node scholah-map-cache.mjs map-plan.json scholah-map-cache.dat

FROM ${BASE_IMAGE}
ARG MODE=prere
ARG PACKETVER=20220406
RUN apt-get update -qq \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
      ca-certificates libmariadb3 zlib1g libpcre3 mariadb-client tzdata netcat-openbsd \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --home /rathena --shell /usr/sbin/nologin rathena
COPY --from=build /src/rathena /rathena
COPY --from=build /src/umiro-mapclone /usr/local/bin/umiro-mapclone
COPY worlds /umiro/worlds
COPY npc /rathena/npc/custom/umiro
COPY entrypoint.sh /usr/local/bin/umiro-world
COPY scholah-npc-words.pl /usr/local/bin/umiro-scholah-npc-words
COPY scholah-npc-sentences.pl /usr/local/bin/umiro-scholah-npc-sentences
COPY --from=scholahmaps /maps/scholah-map-cache.dat /umiro/scholah-map-cache.dat
RUN sed -i 's/\r$//' /usr/local/bin/umiro-world && chmod +x /usr/local/bin/umiro-world \
 && mkdir -p /rathena/log && chown -R rathena:rathena /rathena
ENV UMIRO_MODE=${MODE} UMIRO_PACKETVER=${PACKETVER} TZ=America/New_York
WORKDIR /rathena
USER rathena
ENTRYPOINT ["umiro-world"]
