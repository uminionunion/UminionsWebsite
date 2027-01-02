#!/bin/sh
# umiRO world start-up (umiro/README.md). Runs inside one world container (Odin or Loki) and:
#   1. waits for MariaDB,
#   2. creates the world's tables on the first start (and the shared account tables, on Odin),
#   3. writes rAthena's conf/import files from the environment and from umiro/rathena/worlds/<world>/,
#   4. starts the login, char and map servers; if any of them stops, the container stops and Docker restarts it.
# Every secret comes from the environment (umiro/.env on the VPS), never from the repository.
set -eu

need() { eval "v=\${$1:-}"; if [ -z "$v" ]; then echo "[umiRO] $1 is not set (see umiro/.env.example)" >&2; exit 1; fi; }
for name in UMIRO_WORLD UMIRO_SERVER_NAME UMIRO_SERVER_ACCOUNT_ID UMIRO_SERVER_USER UMIRO_SERVER_PASSWORD \
            DB_HOST DB_USER DB_PASSWORD LOGIN_DB WORLD_DB LOGIN_PORT CHAR_PORT MAP_PORT; do need "$name"; done
DB_PORT="${DB_PORT:-2606}"
WORLD_DIR="/umiro/worlds/${UMIRO_WORLD}"
[ -d "$WORLD_DIR" ] || { echo "[umiRO] Unknown world '${UMIRO_WORLD}' (no ${WORLD_DIR})" >&2; exit 1; }
case "$UMIRO_SERVER_ACCOUNT_ID" in [1-9]|[12][0-9]) ;; *) echo "[umiRO] UMIRO_SERVER_ACCOUNT_ID must be 1-29" >&2; exit 1;; esac

# Passwords go to the MariaDB client through a private option file, never on the command line.
MYCNF="$(mktemp)"; chmod 600 "$MYCNF"
printf '[client]\nhost=%s\nport=%s\nuser=%s\npassword=%s\n' "$DB_HOST" "$DB_PORT" "$DB_USER" "$DB_PASSWORD" > "$MYCNF"
sql() { mariadb --defaults-extra-file="$MYCNF" --batch --skip-column-names "$@"; }
sqlq() { printf '%s' "$1" | sed "s/\\\\/\\\\\\\\/g; s/'/''/g"; } # quote a value for a SQL string

echo "[umiRO] ${UMIRO_SERVER_NAME}: waiting for the database at ${DB_HOST}:${DB_PORT}"
i=0; until sql -e 'SELECT 1' >/dev/null 2>&1; do i=$((i+1)); [ $i -lt 90 ] || { echo "[umiRO] database never answered" >&2; exit 1; }; sleep 2; done

has_table() { [ "$(sql -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$(sqlq "$1")' AND table_name='$(sqlq "$2")'")" = "1" ]; }

# Shared account tables (one Uminion member = one game account on both worlds). Only the world with
# UMIRO_INIT_LOGIN_DB=yes (Odin) creates them; the other waits, so the two never race.
if [ "${UMIRO_INIT_LOGIN_DB:-no}" = "yes" ]; then
  if ! has_table "$LOGIN_DB" login; then
    echo "[umiRO] first start: creating the account tables in ${LOGIN_DB}"
    sql "$LOGIN_DB" < sql-files/main.sql
    # rAthena's sample char-server login (s1/p1) is removed; each world gets its own below.
    sql "$LOGIN_DB" -e "DELETE FROM login WHERE account_id = 1 AND userid = 's1'"
  fi
else
  i=0; until has_table "$LOGIN_DB" login; do i=$((i+1)); [ $i -lt 120 ] || { echo "[umiRO] ${LOGIN_DB}.login never appeared (is the Odin world running?)" >&2; exit 1; }; sleep 3; done
fi

if ! has_table "$WORLD_DB" char; then
  echo "[umiRO] first start: creating the ${UMIRO_SERVER_NAME} tables in ${WORLD_DB}"
  sql "$WORLD_DB" < sql-files/main.sql
  sql "$WORLD_DB" < sql-files/logs.sql
  sql "$WORLD_DB" -e "DELETE FROM login" # accounts live in ${LOGIN_DB} only
fi

# This world's char-server account (sex S, id < 30), password stored as MD5 like every account (use_MD5_passwords).
sql "$LOGIN_DB" -e "INSERT INTO login (account_id, userid, user_pass, sex, email, group_id) VALUES ($UMIRO_SERVER_ACCOUNT_ID, '$(sqlq "$UMIRO_SERVER_USER")', MD5('$(sqlq "$UMIRO_SERVER_PASSWORD")'), 'S', 'a@a.com', 0) ON DUPLICATE KEY UPDATE userid = VALUES(userid), user_pass = VALUES(user_pass), sex = 'S', state = 0"
# The character name StorytellingSalem is kept for Salem's own Game Master account (Uminion account 1, group 99 in all three
# worlds): a database trigger refuses that name, in any letter case, to any account below group 99. The client then shows
# "character creation denied". Salem's choice, Dec 24.
# A few facts about this world for its scripts (npc/umiro_admin.txt, npc/umiro_athena.txt).
sql "$WORLD_DB" -e "CREATE TABLE IF NOT EXISTS umiro_world_info (k VARCHAR(32) NOT NULL PRIMARY KEY, v VARCHAR(64) NOT NULL) ENGINE=InnoDB; REPLACE INTO umiro_world_info (k, v) VALUES ('server_account', '$UMIRO_SERVER_ACCOUNT_ID'), ('char_slots', '${UMIRO_CHARS_PER_ACCOUNT:-2}'), ('athena_db', '$(sqlq "${UMIRO_ATHENA_DB:-$WORLD_DB}")'), ('world', '$(sqlq "$UMIRO_WORLD")')"
# Races (Salem, 2026-12-28, MiniPatchOneMore): the look went from 100 + team x 13 + tone (tone 12 = none) to 100 + team x 19 + race
# (race 18 = none), and White, Tan and Olive (0, 2, 5) are no longer offered: those characters become LeaveMeAlone (3), the default.
# Done once per world (look_version 2 in umiro_world_info), on Salem's and Loki's Servers only; Athena's characters keep their looks.
if [ "$UMIRO_WORLD" = salem ] || [ "$UMIRO_WORLD" = loki ] || [ "$UMIRO_WORLD" = aro ] || [ "$UMIRO_WORLD" = scholah ]; then # aRO, ScholahRO: copies of Salem
  if [ "$(sql "$WORLD_DB" -e "SELECT v FROM umiro_world_info WHERE k = 'look_version'")" != 2 ]; then
    echo "[umiRO] races: moving the saved looks to the 19-step numbering (once)"
    sql "$WORLD_DB" -e "UPDATE \`char\` SET clothes_color = 100 + FLOOR((clothes_color - 100) / 13) * 19 + CASE (clothes_color - 100) % 13 WHEN 12 THEN 18 WHEN 0 THEN 3 WHEN 2 THEN 3 WHEN 5 THEN 3 ELSE (clothes_color - 100) % 13 END WHERE clothes_color BETWEEN 100 AND 203; UPDATE char_reg_num SET value = 4 WHERE \`key\` = 'umi_skin' AND value IN (1, 3, 6); REPLACE INTO umiro_world_info (k, v) VALUES ('look_version', '2')"
  fi
fi
# Character slots bought with Union Tokens (npc/umiro_char_slots.txt; read by the character server, tools/umiro_slots.hpp), made here
# before the character server first asks for them. Athena's two servers share the classic server's table.
sql "${UMIRO_ATHENA_DB:-$WORLD_DB}" -e "CREATE TABLE IF NOT EXISTS umiro_char_slots (account_id INT UNSIGNED NOT NULL PRIMARY KEY, bought INT UNSIGNED NOT NULL DEFAULT 0, last_at DATETIME NULL) ENGINE=InnoDB"
UMIRO_MAIL_ALIASES="Salem uSalem Admin uAdmin GameMaster uGameMaster"
UMIRO_RESERVED_SQL="'storytellingsalem'"; for alias in $UMIRO_MAIL_ALIASES; do UMIRO_RESERVED_SQL="$UMIRO_RESERVED_SQL,'$(echo "$alias" | tr 'A-Z' 'a-z')'"; done
sql "$WORLD_DB" -e "DROP TRIGGER IF EXISTS umiro_reserved_name"
# The body has its own semicolons, so it goes through stdin with another delimiter (mariadb -e would split it at each ";").
# ~~LOWER(NEW.name) = 'storytellingsalem'~~ Salem (2026-12-27): the names players mail to reach the admin are kept too (below).
printf '%s\n' 'DELIMITER //' "CREATE TRIGGER umiro_reserved_name BEFORE INSERT ON \`char\` FOR EACH ROW BEGIN IF LOWER(NEW.name) IN ($UMIRO_RESERVED_SQL) AND NEW.account_id <> $UMIRO_SERVER_ACCOUNT_ID AND NOT EXISTS (SELECT 1 FROM \`$LOGIN_DB\`.login l WHERE l.account_id = NEW.account_id AND l.group_id >= 99) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'That name is reserved'; END IF; END//" | sql "$WORLD_DB"
# Mail to Salem (Salem, 2026-12-27): "anytime someone mails Salem they can". In-game mail needs a character with the name it is sent
# to, so each name below is a stand-in character on this world's server account (it never logs in). npc/umiro_admin.txt moves
# every mail sent to one of them to StorytellingSalem's mailbox on this world within a minute. A name a player already took before
# this update stays theirs; the log says which.
for alias in $UMIRO_MAIL_ALIASES; do
  sql "$WORLD_DB" -e "INSERT IGNORE INTO \`char\` (account_id, char_num, name, class, last_map, save_map) VALUES ($UMIRO_SERVER_ACCOUNT_ID, 0, '$alias', 0, 'prontera', 'prontera')"
  owner="$(sql "$WORLD_DB" -e "SELECT account_id FROM \`char\` WHERE name = '$alias'")"
  if [ -n "$owner" ] && [ "$owner" != "$UMIRO_SERVER_ACCOUNT_ID" ]; then echo "[umiRO] mail to Salem: a player already has the name $alias on ${UMIRO_SERVER_NAME}; mail to it stays theirs" >&2; fi
done

# ---- rAthena settings: static world files first, then the values that come from the environment ----
mkdir -p conf/import
# Start every import file afresh (a restarted container keeps its files), from the world's own copy when it has one.
for f in inter_conf login_conf char_conf map_conf packet_conf battle_conf log_conf script_conf; do
  if [ -f "$WORLD_DIR/conf/$f.txt" ]; then cp "$WORLD_DIR/conf/$f.txt" "conf/import/$f.txt"; else : > "conf/import/$f.txt"; fi
done
rm -f npc/custom/umiro/generated_episode_gate.txt
# ScholahRO (ScholahROv1.0.00): its own town, Porter, item and monster names in the talk of every NPC script it loads
# (scholah-npc-words.pl, list worlds/scholah/npc-words.txt). Once per container: the scripts in the image are rAthena's own.
# Its own NPC sentences go in first (scholah-npc-sentences.pl, table worlds/scholah/npc-sentences.json), then the names.
if [ -f "$WORLD_DIR/npc-words.txt" ] && [ ! -f npc/.umiro-npc-words ]; then
  if [ -f "$WORLD_DIR/npc-sentences.json" ]; then perl /usr/local/bin/umiro-scholah-npc-sentences "$WORLD_DIR/npc-sentences.json" npc; fi
  perl /usr/local/bin/umiro-scholah-npc-words "$WORLD_DIR/npc-words.txt" npc && touch npc/.umiro-npc-words
fi

# World-only database additions (custom items, monsters, quests...): rAthena reads db/import/*.yml after its own files.
# Every file a world brings starts from rAthena's empty template again first, so a removed entry really goes away.
for f in db/import-tmpl/*; do
  name="$(basename "$f")"
  case "$name" in map_cache.dat|map_index.txt) ;; *) [ -f "$WORLD_DIR/db/$name" ] || [ ! -f "db/import/$name.umiro" ] || { cp "$f" "db/import/$name"; rm -f "db/import/$name.umiro"; } ;; esac
done
if [ -d "$WORLD_DIR/db" ]; then
  for f in "$WORLD_DIR"/db/*; do
    [ -f "$f" ] || continue
    cp "$f" "db/import/$(basename "$f")"; touch "db/import/$(basename "$f").umiro"
  done
fi

# Custom maps (custom-maps.txt): copy an official map's cells under the new name, give it a map index and load it.
cp db/import-tmpl/map_cache.dat db/import/map_cache.dat
cp db/import-tmpl/map_index.txt db/import/map_index.txt
# Salem's wild houses add their copied indoor maps the same way (house-maps.txt, made by tools/gen-salem-properties.py).
if [ -f "$WORLD_DIR/custom-maps.txt" ] || [ -f "$WORLD_DIR/house-maps.txt" ]; then
  if [ "${UMIRO_MODE:-renewal}" = "prere" ]; then OFFICIAL="db/pre-re/map_cache.dat"; else OFFICIAL="db/re/map_cache.dat"; fi
  pairs="$(cat "$WORLD_DIR/custom-maps.txt" "$WORLD_DIR/house-maps.txt" 2>/dev/null | grep -v '^[[:space:]]*#' | awk 'NF>=2 {print $1"="$2}' | tr '\n' ' ')"
  if [ -n "$pairs" ]; then
    # shellcheck disable=SC2086
    umiro-mapclone -o db/import/map_cache.dat -i "$OFFICIAL" -i db/map_cache.dat $pairs
    for pair in $pairs; do
      m="${pair%%=*}"
      echo "$m" >> db/import/map_index.txt
      echo "map: $m" >> conf/import/map_conf.txt
    done
  fi
fi
# ScholahRO's own map layouts (Salem, 2027-01-01: "New layouts"): every map's walking cells are ScholahRO's, drawn by
# scholah-maps.mjs from worlds/scholah/map-plan.json when the image was built (scholah-map-cache.mjs). rAthena reads the import
# cache first, so these replace the official layouts; the custom maps are in it too, so it takes the copied cache's place.
if [ -f "$WORLD_DIR/map-plan.json" ] && [ -f /umiro/scholah-map-cache.dat ]; then
  cp /umiro/scholah-map-cache.dat db/import/map_cache.dat
  echo "[umiRO] ScholahRO: its own map layouts"
fi
# umiRO's script list is read at the END of rAthena's own lists (scripts_custom.conf imports it), so its delnpc lines can
# switch off rAthena scripts. (npc/delnpc lines in conf/import/map_conf.txt are read before rAthena's lists and can't.)
SCRIPTS="npc/custom/umiro/umiro_scripts.conf"
if [ -f "$WORLD_DIR/scripts.conf" ]; then cp "$WORLD_DIR/scripts.conf" "$SCRIPTS"; else : > "$SCRIPTS"; fi
grep -q "^import: ${SCRIPTS}" npc/scripts_custom.conf || printf '\n// umiRO (added at start-up by umiro-world)\nimport: %s\n' "$SCRIPTS" >> npc/scripts_custom.conf

cat >> conf/import/inter_conf.txt <<EOF

// ---- written by umiro-world at start-up (from the environment) ----
login_server_ip: ${DB_HOST}
login_server_port: ${DB_PORT}
login_server_id: ${DB_USER}
login_server_pw: ${DB_PASSWORD}
login_server_db: ${LOGIN_DB}
ipban_db_ip: ${DB_HOST}
ipban_db_port: ${DB_PORT}
ipban_db_id: ${DB_USER}
ipban_db_pw: ${DB_PASSWORD}
ipban_db_db: ${LOGIN_DB}
char_server_ip: ${DB_HOST}
char_server_port: ${DB_PORT}
char_server_id: ${DB_USER}
char_server_pw: ${DB_PASSWORD}
char_server_db: ${WORLD_DB}
map_server_ip: ${DB_HOST}
map_server_port: ${DB_PORT}
map_server_id: ${DB_USER}
map_server_pw: ${DB_PASSWORD}
map_server_db: ${WORLD_DB}
web_server_ip: ${DB_HOST}
web_server_port: ${DB_PORT}
web_server_id: ${DB_USER}
web_server_pw: ${DB_PASSWORD}
web_server_db: ${WORLD_DB}
log_db_ip: ${DB_HOST}
log_db_port: ${DB_PORT}
log_db_id: ${DB_USER}
log_db_pw: ${DB_PASSWORD}
log_db_db: ${WORLD_DB}
EOF

cat >> conf/import/login_conf.txt <<EOF

// ---- written by umiro-world at start-up ----
login_port: ${LOGIN_PORT}
// Salem (2026-12-27): characters per account, set per world in docker-compose.umiro.yml (Athena's 1, Loki's 1, Salem's 2; 2 if unset). A third (unlocked with unionTokens or unionDollars) is a
// quest: set this to 3 with UMIRO_CHAR_SLOTS in umiro/client/robrowser/patch-umiro-ui.mjs (README Part 9).
chars_per_account: ${UMIRO_CHARS_PER_ACCOUNT:-2}
vip_char_increase: 0
EOF

cat >> conf/import/char_conf.txt <<EOF

// ---- written by umiro-world at start-up ----
userid: ${UMIRO_SERVER_USER}
passwd: ${UMIRO_SERVER_PASSWORD}
server_name: ${UMIRO_SERVER_NAME}
login_ip: 127.0.0.1
login_port: ${LOGIN_PORT}
char_ip: 127.0.0.1
char_port: ${CHAR_PORT}
EOF

cat >> conf/import/map_conf.txt <<EOF

// ---- written by umiro-world at start-up ----
userid: ${UMIRO_SERVER_USER}
passwd: ${UMIRO_SERVER_PASSWORD}
char_ip: 127.0.0.1
char_port: ${CHAR_PORT}
map_ip: 127.0.0.1
map_port: ${MAP_PORT}
EOF

# Episode switch (any world with an episode-gate.txt; today Odin, true to the episodes; README Part 2, "Odin's episode switch").
# Every land and class in the file has its episode and chapter. Everything is loaded; what is not open yet is closed in game:
# later maps send players back (loadevent + umiro_episode_gate.txt), later job-change NPCs are hidden, and the War of Emperium
# waits for its episode. The current step lives in the database (mapreg $umi_episode / $umi_chapter), so a Game Master moves the
# world forward in game (Episode Keeper by the Prontera fountain, or @episode) with no rebuild.
# Athena's Server: the step each item first appears at (worlds/odin/item-steps.sql, made by tools/gen-athena-item-steps.py), for
# playing an earlier episode (npc/umiro_athena.txt takes off and blocks items from later episodes; Salem, 2026-12-27).
if [ -f "$WORLD_DIR/item-steps.sql" ]; then sql "$WORLD_DB" < "$WORLD_DIR/item-steps.sql"; fi
# Athena's two servers (OneeeMorePatchhh): the umiRO portal moves characters between the classic and the renewal server, and keeps an
# item the other server's rules don't have aside until the character comes back. This is the list of item ids this world knows.
if [ -f "$WORLD_DIR/item-steps.sql" ]; then
  if [ "${UMIRO_MODE:-renewal}" = "prere" ]; then IERA="pre-re"; else IERA="re"; fi
  {
    echo "CREATE TABLE IF NOT EXISTS umiro_item_known (nameid INT UNSIGNED NOT NULL PRIMARY KEY) ENGINE=InnoDB; DELETE FROM umiro_item_known;"
    cat "db/$IERA/item_db_equip.yml" "db/$IERA/item_db_usable.yml" "db/$IERA/item_db_etc.yml" db/import/item_db.yml 2>/dev/null \
      | sed -n 's/^[[:space:]]*- Id:[[:space:]]*\([0-9][0-9]*\).*/\1/p' | sort -un \
      | awk 'NR % 1000 == 1 { if (NR > 1) print ";"; printf "INSERT IGNORE INTO umiro_item_known (nameid) VALUES (%s)", $1; next } { printf ",(%s)", $1 } END { if (NR) print ";" }'
  } | sql "$WORLD_DB"
fi
if [ -f "$WORLD_DIR/episode-gate.txt" ]; then
  gate="npc/custom/umiro/generated_episode_gate.txt"
  if [ "${UMIRO_MODE:-renewal}" = "prere" ]; then ERA="pre-re"; else ERA="re"; fi
  # One line per entry: kind (M map prefix, J job script, W war of emperium), step (episode*10 + chapter), value.
  entries="$(awk '
    /^[[:space:]]*#/ || NF == 0 { next }
    $1 == "episode:" { n = split($2, a, "."); c = (n > 1 && a[2] != "") ? a[2] + 0 : 1; step = (a[1] + 0) * 10 + c; next }
    $1 == "map-prefix:" { print "M\t" step "\t" $2; next }
    $1 == "job-script:" { print "J\t" step "\t" $2; next }
    $1 == "war-of-emperium:" { print "W\t" step "\t-"; next }
  ' "$WORLD_DIR/episode-gate.txt")"
  {
    echo "//===== umiRO: generated at start-up from umiro/rathena/worlds/${UMIRO_WORLD}/episode-gate.txt ====="
    echo "// Do not edit: change episode-gate.txt and restart the world. Steps are episode*10 + chapter (Episode 10 Chapter 3 = 103)."
    echo "// Maps from later steps carry loadevent, so umiro_episode_gate.txt can send players back until the step opens."
    printf '%s\n' "$entries" | awk -F'\t' '$1 == "M" { print $3 }' | while read -r p; do
      sed -n 's/^map:[[:space:]]*//p' conf/maps_athena.conf | tr -d '\r' | grep "^${p}" || true
    done | sort -u | while read -r m; do printf '%s\tmapflag\tloadevent\n' "$m"; done
    echo
    echo "// The step a map opens at (0 = open from the start). A map from more than one prefix takes the first one listed."
    echo "function	script	F_UmiEpisodeStageOf	{"
    echo "	.@m\$ = getarg(0);"
    printf '%s\n' "$entries" | awk -F'\t' '
      $1 == "M" && $3 == "[0-9]@" { print "\tif (compare(.@m$, \"@\")) return " $2 ";"; next }
      $1 == "M" { print "\tif (getstrlen(.@m$) >= " length($3) " && substr(.@m$, 0, " length($3) - 1 ") == \"" $3 "\") return " $2 ";" }'
    echo "	return 0;"
    echo "}"
    echo
    echo "// Every step the world can be at, in order (Chapter 1 Episode 1 = 11 first), and the step the War of Emperium starts at."
    steps="$( { echo 11; printf '%s\n' "$entries" | awk -F'\t' '{ print $2 }'; } | sort -n -u | tr '\n' ',' | sed 's/,$//; s/,/, /g')"
    woe="$(printf '%s\n' "$entries" | awk -F'\t' '$1 == "W" { print $2; exit }')"
    echo "function	script	F_UmiEpisodeSteps	{"
    echo "	setarray .@s[0], ${steps};"
    echo "	if (getarg(0) == -1) return ${woe:-0};"
    echo "	return .@s[getarg(0)];"
    echo "}"
    echo "function	script	F_UmiEpisodeStepCount	{ return $(printf '%s' "$steps" | tr ',' '\n' | grep -c .); }"
    echo
    echo "// Job-change NPCs from later steps: loaded, but hidden until their step opens (F_UmiEpisodeJobs, called by umiro_episode_gate)."
    echo "function	script	F_UmiEpisodeJobs	{"
    echo "	.@now = getarg(0);"
    # A renewal world has hundreds of later job NPCs (third, expanded, Doram and fourth classes): without freeloop the loop below
    # passes rAthena's loop limit ("infinity loop"), and the switch script stops loading.
    echo "	freeloop(1);"
    jobnpcs="$(printf '%s\n' "$entries" | awk -F'\t' '$1 == "J" { print $2 "\t" $3 }' | while IFS="$(printf '\t')" read -r st j; do
      grep -h "^npc: npc/\(${ERA}/\)\{0,1\}jobs/${j}" npc/scripts_jobs.conf "npc/${ERA}/scripts_jobs.conf" 2>/dev/null \
        | sed 's/^npc: //' | tr -d '\r' | while read -r f; do
          [ -f "$f" ] || continue
          # NPC definitions: map,x,y,dir<TAB>script|warp|shop|duplicate(...)<TAB>Name<TAB>... (block comments skipped).
          awk -F'\t' -v st="$st" '
            /\/\*/ { inc = 1 } inc { if (/\*\//) inc = 0; next }
            /^[[:space:]]*\/\// { next }
            NF >= 3 && $1 != "function" && $1 != "-" && $2 ~ /^(script|warp|warp2|shop|cashshop|itemshop|pointshop|duplicate\(.*\))$/ {
              n = $3; k = index(n, "::"); if (k) n = substr(n, k + 2); gsub(/"/, "", n); print st "\t" n }' "$f"
        done
    done | sort -u)"
    printf '%s\n' "$jobnpcs" | awk -F'\t' 'NF == 2 { printf "\t.@t[%d] = %s; .@n$[%d] = \"%s\";\n", i, $1, i, $2; i++ }'
    echo "	for (.@i = 0; .@i < getarraysize(.@n\$); .@i++) {"
    echo "		if (!getnpcid(0, .@n\$[.@i])) continue;"
    echo "		if (.@t[.@i] <= .@now) enablenpc .@n\$[.@i]; else disablenpc .@n\$[.@i];"
    echo "	}"
    echo "	freeloop(0);"
    echo "	return getarraysize(.@n\$);"
    echo "}"
  } > "$gate"
  echo "npc: ${gate}" >> "$SCRIPTS"
  echo "npc: npc/custom/umiro/umiro_episode_gate.txt" >> "$SCRIPTS"
  echo "[umiRO] ${UMIRO_SERVER_NAME}: episode switch knows $(grep -c loadevent "$gate") later maps, $(printf '%s\n' "$jobnpcs" | grep -c .) later job NPCs, WoE from step ${woe:-none}"
fi

rm -f "$MYCNF"
echo "[umiRO] ${UMIRO_SERVER_NAME}: starting login (${LOGIN_PORT}), char (${CHAR_PORT}) and map (${MAP_PORT}), time zone ${TZ:-UTC}"

./login-server & LOGIN=$!
sleep 2
./char-server & CHAR=$!
sleep 2
./map-server & MAP=$!

trap 'kill -TERM $MAP $CHAR $LOGIN 2>/dev/null; wait; exit 0' TERM INT
# Stop the whole world if any one of the three servers stops, so Docker's restart brings back all three together.
while kill -0 $LOGIN 2>/dev/null && kill -0 $CHAR 2>/dev/null && kill -0 $MAP 2>/dev/null; do sleep 5; done
echo "[umiRO] ${UMIRO_SERVER_NAME}: a server stopped; stopping the world so Docker restarts it" >&2
kill -TERM $MAP $CHAR $LOGIN 2>/dev/null || true
wait || true
exit 1
