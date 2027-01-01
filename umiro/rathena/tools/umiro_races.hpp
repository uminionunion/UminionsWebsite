// umiRO: races on Salem's and Loki's Servers (Salem, 2026-12-28, MiniPatchOneMore; umiro/README-races.md).
// Copied into rAthena's src/map by the Dockerfile and included by battle.cpp, status.cpp, skill.cpp, pc.cpp, guild.cpp and mob.cpp.
// Off unless a world's script sets $umi_race_rule (npc/umiro_races.txt, loaded on Salem's and Loki's Servers only), so Athena's
// Server plays by rAthena's own rules. A character's race is the permanent character variable umi_race: the race's number + 1
// (0 = none), written by umiro_races.txt from the body palette (100 + team x 19 + race) every time the character logs in.
// Here: what plain stat bonuses can't do (those are in umiro_races.txt, OnPCStatCalcEvent): damage rules, how long some status
// changes last, sleep that nothing wakes, skills without their items or prerequisites, cooldowns and cast times of the race skills,
// where race skills may be used, the HolyUndeadFolk's night heal, who may found a guild, three script commands for the walking
// walls and auras (in custom/script.inc), and monsters above level 10 made harder (UMIRO_MOB_HARDER, mob.cpp).
#pragma once
#include <cstdlib>
#include <ctime>
#include <unordered_map>
#include "battle.hpp"
#include "clif.hpp"
#include "map.hpp"
#include "mapreg.hpp"
#include "mob.hpp"
#include "npc.hpp"
#include "pc.hpp"
#include "script.hpp"
#include "skill.hpp"
#include "status.hpp"
#include "unit.hpp"

enum e_umiro_race : int32 {
	UR_NONE = -1, UR_WHITE = 0, UR_GHOST = 1, UR_TAN = 2, UR_LEAVEMEALONE = 3, UR_LIGHTNING = 4, UR_OLIVE = 5, UR_CHOCOLATE = 6,
	UR_ONYX = 7, UR_DRAGON = 8, UR_MINOTAUR = 9, UR_DRUID = 10, UR_MERFOLK = 11, UR_FIREHORSE = 12, UR_ALIEN = 13, UR_GLACIAL = 14,
	UR_EARTHLING = 15, UR_HOLYUNDEAD = 16, UR_AQUA = 17,
};

inline bool umiro_race_rule() {
	static int64 uid = reference_uid(add_str("$umi_race_rule"), 0);
	return mapreg_readreg(uid) != 0;
}
inline int32 umiro_race_of(const map_session_data* sd) {
	static int64 uid = reference_uid(add_str("umi_race"), 0);
	if (sd == nullptr || !umiro_race_rule()) return UR_NONE;
	const int64 r = pc_readglobalreg(sd, uid) - 1;
	return (r >= 0 && r <= UR_AQUA) ? static_cast<int32>(r) : UR_NONE;
}
inline int32 umiro_race_bl(const block_list* bl) {
	return (bl != nullptr && bl->type == BL_PC) ? umiro_race_of(reinterpret_cast<const map_session_data*>(bl)) : UR_NONE;
}
// The player behind an attack: the player itself, or the owner of its homunculus, mercenary, summon or trap.
inline map_session_data* umiro_race_player(block_list* bl) {
	if (bl == nullptr) return nullptr;
	block_list* master = battle_get_master(bl);
	if (master == nullptr) master = bl;
	return master->type == BL_PC ? reinterpret_cast<map_session_data*>(master) : nullptr;
}
// Does the character know the skill from its class (not only from its race, which gives it for the moment)?
inline bool umiro_race_class_knows(const map_session_data* sd, uint16 skill_id) {
	const uint16 idx = skill_get_index(skill_id);
	return sd != nullptr && idx > 0 && sd->status.skill[idx].id == skill_id && sd->status.skill[idx].lv > 0 && sd->status.skill[idx].flag == SKILL_FLAG_PERMANENT;
}
// BigPatch (Salem, 2026-12-31, A): race skills are for first classes only (Baby first classes count; second, transcendent, third
// and fourth classes, rebirthed first classes and Super Novices don't). MerFolk and The Kind HolyUndeadFolk keep theirs in every class
// (npc/umiro_races.txt).
inline bool umiro_race_first_class(const map_session_data* sd) {
	return sd != nullptr && (sd->class_ & (JOBL_2 | JOBL_UPPER | JOBL_THIRD | JOBL_FOURTH)) == 0;
}
// Salem (2027-01-01): a race bought for 100 Union Tokens keeps its race skills in every class. npc/umiro_races.txt marks it in
// umi_race_paid (race + 1); the Ghost's double damage below counts while that mark matches the character's race.
inline bool umiro_race_kept(const map_session_data* sd) {
	static int64 uid = reference_uid(add_str("umi_race_paid"), 0);
	if (umiro_race_first_class(sd)) return true;
	const int32 r = umiro_race_of(sd);
	return r != UR_NONE && pc_readglobalreg(sd, uid) - 1 == r;
}
inline bool umiro_race_town(int16 m) { return map_getmapflag(m, MF_TOWN) != 0; }
inline bool umiro_race_woe(int16 m) { const map_data* md = map_getmapdata(m); return md != nullptr && mapdata_flag_gvg(md); }
inline bool umiro_race_pvp(int16 m) { return map_getmapflag(m, MF_PVP) != 0; }

// The last moment each Ghost left Cloak (an attack ends Cloak just before its damage is worked out).
inline std::unordered_map<int32, t_tick>& umiro_race_cloak_left() { static std::unordered_map<int32, t_tick> m; return m; }
inline void umiro_race_sc_end(block_list* bl, sc_type type) {
	if (type == SC_CLOAKING && bl != nullptr && bl->type == BL_PC && umiro_race_bl(bl) == UR_GHOST) umiro_race_cloak_left()[bl->id] = gettick();
}
inline bool umiro_race_cloaked(block_list* bl, bool or_just_left) {
	const status_change* sc = status_get_sc(bl);
	if (sc != nullptr && sc->getSCE(SC_CLOAKING)) return true;
	if (!or_just_left || bl == nullptr) return false;
	auto it = umiro_race_cloak_left().find(bl->id);
	return it != umiro_race_cloak_left().end() && DIFF_TICK(gettick(), it->second) <= 1000;
}

// battle_calc_damage, after the team rules: the damage after the race rules (0 = no damage).
inline int64 umiro_race_damage(block_list* src, block_list* bl, int32 flag, int64 damage, uint16 skill_id, uint16 skill_lv) {
	if (damage <= 0 || !umiro_race_rule()) return damage;
	map_session_data* a = umiro_race_player(src);
	const int32 ra = umiro_race_of(a), rb = umiro_race_bl(bl);
	if (ra == UR_NONE && rb == UR_NONE) return damage;
	const bool magic = (flag & BF_MAGIC) != 0;
	const bool range = !magic && (flag & BF_LONG) != 0;
	const bool phys = !magic && !range;
	double m = 1.0;
	// AlienFolk: physical attacks from people do nothing during PvP (not in the War of Emperium); range and magic still hurt.
	if (rb == UR_ALIEN && a != nullptr && phys && bl != nullptr && umiro_race_pvp(bl->m) && !umiro_race_woe(bl->m)) return 0;
	// Minotaurs and Ghosts are allies (Salem, 2026-12-31, BigPatch E.6, E.15): neither hurts the other with physical, ranged or magic
	// attacks, except in the War of Emperium.
	if (a != nullptr && bl != nullptr && !umiro_race_woe(bl->m) && ((ra == UR_MINOTAUR && rb == UR_GHOST) || (ra == UR_GHOST && rb == UR_MINOTAUR))) return 0;
	// Ghost: double magic damage taken while cloaked; double damage dealt attacking out of Cloak.
	// BigPatch: the Cloak is a first-class race skill, so both Cloak rules go with it (an Assassin's own Cloaking gets neither).
	if (rb == UR_GHOST && magic && umiro_race_kept(reinterpret_cast<map_session_data*>(bl)) && umiro_race_cloaked(bl, false)) m *= 2.0;
	if (ra == UR_GHOST && a != nullptr && umiro_race_kept(a) && umiro_race_cloaked(a, true)) m *= 2.0;
	// Earthlings: everything hurts twice as much.
	if (rb == UR_EARTHLING) m *= 2.0;
	// AquaFolk: a Frost Diver of a class that knows it does twice the damage.
	if (ra == UR_AQUA && skill_id == MG_FROSTDIVER && umiro_race_class_knows(a, MG_FROSTDIVER)) m *= 2.0;
	(void)skill_lv;
	const int64 out = static_cast<int64>(static_cast<double>(damage) * m);
	return (m > 0 && out < 1) ? 1 : out;
}

// status_change_start: a status change a race can't get (true = refused).
inline bool umiro_race_sc_block(block_list* bl, sc_type type) {
	const int32 r = umiro_race_bl(bl);
	return r == UR_FIREHORSE && type == SC_SPIDERWEB; // the Red race is immune to Spider Web
}
// status_change_start: how long a status change lasts on a race.
inline t_tick umiro_race_duration(block_list* bl, sc_type type, t_tick duration) {
	if (duration <= 0) return duration;
	switch (umiro_race_bl(bl)) {
		case UR_CHOCOLATE: if (type == SC_SLEEP) return duration * 3; break;
		case UR_FIREHORSE: if (type == SC_FREEZE) return duration * 2; break;
		case UR_EARTHLING: if (type == SC_POISON || type == SC_DPOISON || type == SC_STUN || type == SC_FREEZE || type == SC_STONE) return duration * 2; break;
	}
	return duration;
}
// status_damage: ChocolateBears sleep through any damage.
inline bool umiro_race_unwakeable(block_list* bl) { return umiro_race_bl(bl) == UR_CHOCOLATE; }

// skill_get_requirement: the race skills need none of their items, gemstones or other conditions.
inline void umiro_race_requirement(map_session_data* sd, uint16 skill_id, s_skill_condition& req) {
	const int32 r = umiro_race_of(sd);
	bool free_items = false;
	switch (r) {
		case UR_CHOCOLATE: free_items = skill_id == SA_LANDPROTECTOR && !umiro_race_class_knows(sd, SA_LANDPROTECTOR); break;
		case UR_DRAGON:    free_items = skill_id == HT_TALKIEBOX && !umiro_race_class_knows(sd, HT_TALKIEBOX); break;
		case UR_DRUID:     free_items = skill_id == PF_SPIDERWEB && !umiro_race_class_knows(sd, PF_SPIDERWEB); break;
		case UR_ONYX:
			if (skill_id == MO_EXTREMITYFIST && !umiro_race_class_knows(sd, MO_EXTREMITYFIST)) { req.spiritball = 0; req.state = ST_NONE; }
			break;
	}
	if (free_items) for (int32 i = 0; i < MAX_SKILL_ITEM_REQUIRE; i++) { req.itemid[i] = 0; req.amount[i] = 0; }
}
inline int32 umiro_race_count_groups(map_session_data* sd, uint16 skill_id) {
	unit_data* ud = unit_bl2ud(sd);
	int32 n = 0;
	if (ud != nullptr) for (auto& g : ud->skillunits) if (g && g->skill_id == skill_id) n++;
	return n;
}
inline void umiro_race_clear_groups(map_session_data* sd, uint16 skill_id) {
	unit_data* ud = unit_bl2ud(sd);
	if (ud == nullptr) return;
	std::vector<std::shared_ptr<s_skill_unit_group>> old;
	for (auto& g : ud->skillunits) if (g && g->skill_id == skill_id) old.push_back(g);
	for (auto& g : old) skill_delunitgroup(g);
}
// skill_check_condition_castbegin: where and how often the race skills may be used (false = refused).
inline bool umiro_race_castbegin(map_session_data& sd, uint16 skill_id) {
	const int32 r = umiro_race_of(&sd);
	if (r == UR_NONE) return true;
	const int16 m = sd.m;
	switch (r) {
		case UR_DRUID:
			if (skill_id == PF_SPIDERWEB) {
				const bool scholar = umiro_race_class_knows(&sd, PF_SPIDERWEB);
				if (!scholar && umiro_race_town(m)) { clif_displaymessage(sd.fd, "Dryads can't spin a Spider Web in town."); return false; }
				if (umiro_race_count_groups(&sd, PF_SPIDERWEB) >= (scholar ? 6 : 1)) { clif_displaymessage(sd.fd, scholar ? "You have 6 Spider Webs out already." : "A Dryad has one Spider Web out at a time."); return false; }
			}
			break;
		case UR_DRAGON:
			if (skill_id == HT_TALKIEBOX && !umiro_race_class_knows(&sd, HT_TALKIEBOX)) umiro_race_clear_groups(&sd, HT_TALKIEBOX); // one at a time
			break;
		case UR_AQUA:
			if (skill_id == MG_FROSTDIVER && !umiro_race_class_knows(&sd, MG_FROSTDIVER) && umiro_race_woe(m)) { clif_displaymessage(sd.fd, "The AquaFolk's Frost Diver doesn't work in the War of Emperium."); return false; }
			break;
	}
	return true;
}
// pc_get_skillcooldown: the Dryad's Spider Web cools down 4x as long (not for a Professor who knows it); the AquaFolk's Frost
// Diver waits 10 seconds (when only the race gives it).
inline int32 umiro_race_cooldown(const map_session_data* sd, uint16 skill_id, int32 cooldown) {
	const int32 r = umiro_race_of(sd);
	if (r == UR_DRUID && skill_id == PF_SPIDERWEB && !umiro_race_class_knows(sd, PF_SPIDERWEB)) return (cooldown > 0 ? cooldown : 1000) * 4;
	if (r == UR_AQUA && skill_id == MG_FROSTDIVER && !umiro_race_class_knows(sd, MG_FROSTDIVER)) return 10000;
	return cooldown;
}
// skill_castfix: the AquaFolk's own Frost Diver always takes 1 second to cast.
inline int32 umiro_race_castfix(block_list* bl, uint16 skill_id, int32 time) {
	if (bl == nullptr || bl->type != BL_PC) return time;
	const map_session_data* sd = reinterpret_cast<map_session_data*>(bl);
	if (umiro_race_of(sd) == UR_AQUA && skill_id == MG_FROSTDIVER && !umiro_race_class_knows(sd, MG_FROSTDIVER)) return 1000;
	return time;
}
// skill_castend_nodamage_id: the HolyUndeadFolk's level 3 Heal hurts from 8 PM to 8 AM (Eastern time), the caster included.
// true = done here (it hurt instead of healing).
inline bool umiro_race_night_heal(block_list* src, block_list* bl, uint16 skill_lv, t_tick tick) {
	if (src == nullptr || src->type != BL_PC || bl == nullptr) return false;
	map_session_data* sd = reinterpret_cast<map_session_data*>(src);
	if (umiro_race_of(sd) != UR_HOLYUNDEAD || umiro_race_class_knows(sd, AL_HEAL)) return false;
	const time_t now = time(nullptr);
	const struct tm* lt = localtime(&now);
	if (lt == nullptr || (lt->tm_hour >= 8 && lt->tm_hour < 20)) return false;
	const int32 hp = skill_calc_heal(src, bl, AL_HEAL, skill_lv, true);
	clif_skill_nodamage(src, *bl, AL_HEAL, 0);
	clif_damage(*src, *bl, tick, 0, 0, hp, 1, DMG_NORMAL, 0, false);
	status_damage(src, bl, hp, 0, 0, 0, 0, AL_HEAL);
	return true;
}
// guild_create: only Earthlings found guilds out of an Emperium.
// umi_races_live (a character variable, set at log-in by npc/umiro_races.txt): 1 where the races' powers count for this character:
// always on Salem's and Loki's Servers; on Athena's only while it plays Chapter 7, Episode 1 (Salem, 2026-12-28: "anyone, can create
// guilds with empperiums, until Chapter 7 Episode 1. when Earthlings are the only ones who can").
inline bool umiro_race_live(const map_session_data& sd) {
	static int64 uid = reference_uid(add_str("umi_races_live"), 0);
	return pc_readglobalreg(&sd, uid) > 0;
}
inline bool umiro_race_may_found_guild(map_session_data& sd) {
	if (!umiro_race_rule() || !umiro_race_live(sd) || umiro_race_of(&sd) == UR_EARTHLING) return true;
	clif_displaymessage(sd.fd, "Only Earthlings can found a guild with an Emperium. Give your Emperium to an Earthling, or find one to found it.");
	return false;
}

// mob.cpp, MobDatabase::loadingFinished: monsters above level 10 made harder (Salem, 2026-12-28: "lets make alllll monsters above lvl
// 10, 10x harder"). UMIRO_MOB_HARDER is the factor (10 on Salem's and Loki's Servers; unset on Athena's): HP and attack.
inline void umiro_mob_harder(s_mob_db* mob, double& maxhp) {
	static const int32 k = [] { const char* v = getenv("UMIRO_MOB_HARDER"); return v ? atoi(v) : 0; }();
	// The Emperium (1288) is 10x only where UMIRO_MOB_HARDER_EMPERIUM is 1: Salem's Server (Salem, 2026-12-30: "Keep loki the same.
	// Make emps in Salem 10x harder."). On Loki's it keeps its own HP (~~kept as it is everywhere~~, V4.01.09). Castle guardians are
	// monsters, so they are 10x like the rest on both.
	static const bool emperium = [] { const char* v = getenv("UMIRO_MOB_HARDER_EMPERIUM"); return v != nullptr && atoi(v) == 1; }();
	if (k <= 1 || mob == nullptr || mob->lv <= 10 || (mob->id == 1288 && !emperium)) return;
	maxhp *= k;
	mob->status.rhw.atk = static_cast<uint16>(std::min<int64>(65535, static_cast<int64>(mob->status.rhw.atk) * k));
	mob->status.rhw.atk2 = static_cast<uint16>(std::min<int64>(65535, static_cast<int64>(mob->status.rhw.atk2) * k));
#ifdef RENEWAL
	mob->status.rhw.matk = static_cast<uint16>(std::min<int64>(65535, static_cast<int64>(mob->status.rhw.matk) * k));
#endif
}

// ---- Script commands (custom/script.inc) for the walls and auras that the races leave as they walk (npc/umiro_races.txt) ----
// umiro_nearwarp(<cells>): 1 when a warp portal is within that many cells of the attached player.
inline int32 umiro_race_warp_sub(block_list* bl, va_list) {
	const npc_data* nd = reinterpret_cast<npc_data*>(bl);
	return (nd != nullptr && nd->subtype == NPCTYPE_WARP) ? 1 : 0;
}
// umiro_groundskill(<skill>,<level>,<x>,<y>): lays the skill's ground effect there for the attached player, with no cast and no cost.
// umiro_clearunits(<skill>,<cells>): takes away that skill's ground effects within that many cells of the attached player.
inline int32 umiro_race_clear_sub(block_list* bl, va_list ap) {
	const int32 skill_id = va_arg(ap, int32);
	skill_unit* su = reinterpret_cast<skill_unit*>(bl);
	if (su == nullptr || !su->alive || su->group == nullptr || su->group->skill_id != skill_id) return 0;
	skill_delunit(su);
	return 1;
}
