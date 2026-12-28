// umiRO: Teams on Salem's Server (Salem, 2026-12-28; umiro/README-salem.md "Teams").
// Copied into rAthena's src/map by the Dockerfile and included by battle.cpp and skill.cpp. Off unless a world's script sets
// $umi_team_rule (only Salem's Server does, npc/salem/salem_teams.txt), so Athena's and Loki's play by rAthena's own rules.
// A player's team is the permanent character variable umi_team: 0 No Team, 1 Onyx (Black), 2 Fire (Red), 3 Water (Blue),
// 4 Lightning (Gold), 5 Earth (Green), 6 Power (Pink), 7 Ghost (Purple). The umiRO portal writes it when the character is made.
// Here: the damage rules between teams and each team's damage boosts (battle_calc_damage), the heal rules (skill_calc_heal), and
// the last hit's kind for /TeamRankings. The other boosts (HP, SP, recovery, speed, item heals, magic defense) are plain stat
// bonuses given by salem_teams.txt at log-in.
#pragma once
#include <ctime>
#include "battle.hpp"
#include "map.hpp"
#include "mapreg.hpp"
#include "pc.hpp"
#include "script.hpp"
#include "skill.hpp"
#include "status.hpp"

enum e_umiro_team : int32 { UT_NONE = 0, UT_ONYX, UT_FIRE, UT_WATER, UT_GOLD, UT_EARTH, UT_PINK, UT_GHOST };

inline bool umiro_team_rule() {
	static int64 uid = reference_uid(add_str("$umi_team_rule"), 0);
	return mapreg_readreg(uid) != 0;
}
inline int32 umiro_team_of(const map_session_data* sd) {
	static int64 uid = reference_uid(add_str("umi_team"), 0);
	if (sd == nullptr) return UT_NONE;
	const int64 t = pc_readglobalreg(sd, uid);
	return (t >= UT_ONYX && t <= UT_GHOST) ? static_cast<int32>(t) : UT_NONE;
}
// The player behind an attack: the player itself, or the owner of its homunculus, mercenary, summon or trap.
inline map_session_data* umiro_team_player(block_list* bl) {
	if (bl == nullptr) return nullptr;
	block_list* master = battle_get_master(bl);
	if (master == nullptr) master = bl;
	return master->type == BL_PC ? reinterpret_cast<map_session_data*>(master) : nullptr;
}
// Salem's weather is on the attacker's field (salem_weather.txt gives everyone there @umi_weather_until every 30 seconds).
inline bool umiro_team_weather(const map_session_data* sd) {
	static int64 uid = reference_uid(add_str("@umi_weather_until"), 0);
	return sd != nullptr && pc_readreg(sd, uid) > static_cast<int64>(time(nullptr));
}
inline bool umiro_team_bare(const map_session_data* sd) {
	for (int32 i = 0; i < EQI_MAX; i++) if (i != EQI_AMMO && sd->equip_index[i] >= 0) return false;
	return true;
}

// battle_calc_damage: the damage after the team rules (0 = no damage).
inline int64 umiro_team_damage(block_list* src, block_list* bl, int32 flag, int64 damage, uint16 skill_id, uint16 skill_lv) {
	if (damage <= 0 || !umiro_team_rule()) return damage;
	map_session_data* a = umiro_team_player(src);
	if (a == nullptr) return damage;
	map_session_data* b = (bl != nullptr && bl->type == BL_PC) ? reinterpret_cast<map_session_data*>(bl) : nullptr;
	const int32 ta = umiro_team_of(a), tb = umiro_team_of(b);
	if (ta == UT_NONE && (b == nullptr || tb == UT_NONE)) return damage;
	const bool magic = (flag & BF_MAGIC) != 0;
	const bool range = !magic && (flag & BF_LONG) != 0;
	const bool phys = !magic && !range;
	int32 ele = skill_id ? skill_get_ele(skill_id, skill_lv) : -1;
	if (ele < 0) ele = a->battle_status.rhw.ele; // the weapon's element
	double m = 1.0;

	// Each team's own boosts, against anyone (players and monsters).
	switch (ta) {
		case UT_FIRE:  if (phys) m *= 1.20; if (ele == ELE_FIRE) m *= 1.10; break;
		case UT_WATER: if (magic) m *= 1.10; if (ele == ELE_WATER) m *= 1.05; break;
		case UT_GOLD:  if (phys) m *= 1.05; if (ele == ELE_WIND) m *= 1.05; break; // lightning is the wind element
		case UT_EARTH:
			if (range) { m *= 1.30; if (ele == ELE_EARTH) m *= 1.20; }
			if (magic && ele == ELE_EARTH && umiro_team_bare(a)) m *= 10.0; // no gear and no weapon at all
			break;
	}

	if (b != nullptr && b != a) {
		const map_data* mapdata = map_getmapdata(bl->m);
		const bool woe = mapdata != nullptr && mapdata_flag_gvg(mapdata);
		// The same team can't hurt each other, anywhere but the War of Emperium.
		if (ta != UT_NONE && ta == tb && !woe) return 0;
		// The attacker's team against the target's team.
		switch (ta) {
			// No Team doubles on Pink. ~~and on Ghost~~: Salem's Ghost rule says it "takes regular physical range and magical
			// damage from NoTeams", so that wins (Salem confirmed 2026-12-28: "ghost takes regular dmg from noteams").
			case UT_NONE: if (tb == UT_PINK) m *= 2.0; break;
			case UT_ONYX: if (tb == UT_PINK && range) m *= 2.0; if (tb == UT_GHOST && phys) m *= 2.0; break;
			case UT_FIRE:  if (tb == UT_EARTH) m *= 2.0; break;
			case UT_WATER: if (tb == UT_FIRE) m *= 2.0; break;
			case UT_GOLD:  if (tb == UT_WATER) m *= 2.0; break;
			case UT_EARTH: if (tb == UT_GOLD) m *= 2.0; break;
			case UT_PINK:
				if (tb == UT_NONE) { if (!magic) return 0; }
				else if (tb == UT_GHOST) { if (magic) m *= 0.5; }
				else if (!magic) m *= umiro_team_weather(a) ? 4.0 : 2.0;
				break;
			case UT_GHOST:
				if (magic) {
					if (tb == UT_WATER) return 0;
					if (tb == UT_PINK) m *= 5.0;
					else if (tb != UT_NONE) m *= 3.0;
				}
				if (phys && tb == UT_FIRE) return 0;
				if (range && tb == UT_GOLD) return 0;
				break;
		}
		// The target's team against the attacker's team.
		if (tb == UT_ONYX && ta != UT_NONE) {
			if (range && ta != UT_PINK) return 0;     // Onyx: immune to ranged attacks but from Pink and No Team
			if (!range) m *= 0.25;                     // four times the defense and magic defense against the other teams
		}
		// Pink: immune to Earth's and Ghost's magic (this wins over Ghost's "5x the magical dmg on pinkTeam"; Salem confirmed 2026-12-28: "Pink immune to ghost").
		if (tb == UT_PINK && magic && (ta == UT_EARTH || ta == UT_GHOST)) return 0;
		// The kind of the last hit, for /TeamRankings (salem_teams.txt, OnPCKillEvent): 1 physical, 2 ranged, 3 magic.
		static int64 kind_uid = reference_uid(add_str("@umi_hit"), 0);
		pc_setreg(b, kind_uid, magic ? 3 : (range ? 2 : 1));
	}
	const int64 out = static_cast<int64>(static_cast<double>(damage) * m);
	return (m > 0 && out < 1) ? 1 : out;
}

// skill_calc_heal: Gold casts heals twice as strong; Pink can't be healed by anyone else, and is hurt by it instead.
inline int32 umiro_team_heal(block_list* src, block_list* target, int32 hp, uint16 skill_id, bool heal) {
	if (!heal || hp <= 0 || !umiro_team_rule()) return hp; // heal false: Heal used as damage on the undead
	map_session_data* a = umiro_team_player(src);
	map_session_data* b = (target != nullptr && target->type == BL_PC) ? reinterpret_cast<map_session_data*>(target) : nullptr;
	if (a != nullptr && umiro_team_of(a) == UT_GOLD) hp *= 2;
	if (b != nullptr && umiro_team_of(b) == UT_PINK && a != b) {
		status_damage(src, target, hp, 0, 0, 0, 0, skill_id);
		return 0;
	}
	return hp;
}
