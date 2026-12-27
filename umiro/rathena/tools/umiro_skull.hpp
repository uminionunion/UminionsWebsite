// umiRO: the red skull (Salem, 2026-12-27; umiro/README-salem.md "Red skull").
// Copied into rAthena's src/map by the Dockerfile and included by battle.cpp and pc.cpp. Off unless a world's script sets
// $umi_skull_rule (only Salem's Server does, npc/umiro_skull.txt), so Athena's and Loki's play by rAthena's own rules.
//   - Hurting another player on a PvP map gives the attacker a red skull for 48 hours (char variable umi_skull_until, a Unix time).
//   - Anywhere but War of Emperium and battlegrounds, any fight where one of the two players has a red skull is allowed, in towns
//     too and after PvP hours: skull holders can attack and be attacked; two players without skulls still can't fight there.
#pragma once
#include <ctime>
#include "battle.hpp"
#include "map.hpp"
#include "mapreg.hpp"
#include "pc.hpp"
#include "script.hpp"

static constexpr int64 UMIRO_SKULL_SECONDS = 48 * 60 * 60;

inline bool umiro_skull_rule() {
	static int64 uid = reference_uid(add_str("$umi_skull_rule"), 0);
	return mapreg_readreg(uid) != 0;
}
inline int64 umiro_skull_key() {
	static int64 uid = reference_uid(add_str("umi_skull_until"), 0);
	return uid;
}
inline bool umiro_has_skull(const map_session_data* sd) {
	return sd != nullptr && pc_readglobalreg(sd, umiro_skull_key()) > static_cast<int64>(time(nullptr));
}
// battle_check_target: one of the two players has a red skull, outside War of Emperium and battlegrounds.
inline bool umiro_skull_fight(const map_session_data* src, const map_session_data* dst, const map_data* mapdata) {
	if (src == nullptr || dst == nullptr || src == dst || mapdata == nullptr) return false;
	if (mapdata_flag_gvg(mapdata) || mapdata->getMapFlag(MF_BATTLEGROUND)) return false;
	if (!umiro_skull_rule()) return false;
	return umiro_has_skull(src) || umiro_has_skull(dst);
}
// pc_damage: a player hurt by another player on a PvP map (not War of Emperium) gives the attacker a red skull for 48 hours.
inline void umiro_skull_note(map_session_data* sd, block_list* src) {
	if (sd == nullptr || src == nullptr) return;
	block_list* master = battle_get_master(src);
	if (master == nullptr) master = src;
	if (master->type != BL_PC || master == sd) return;
	map_data* mapdata = map_getmapdata(sd->m);
	if (mapdata == nullptr || !mapdata->getMapFlag(MF_PVP) || mapdata_flag_gvg(mapdata)) return;
	if (!umiro_skull_rule()) return;
	map_session_data* attacker = reinterpret_cast<map_session_data*>(master);
	const int64 until = static_cast<int64>(time(nullptr)) + UMIRO_SKULL_SECONDS;
	if (pc_readglobalreg(attacker, umiro_skull_key()) < until - 60) pc_setglobalreg(attacker, umiro_skull_key(), until);
}
