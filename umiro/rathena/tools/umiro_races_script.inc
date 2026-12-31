// umiRO races: script commands (appended to rAthena's src/custom/script.inc by the Dockerfile; tools/umiro_races.hpp has the rest).
// umiro_nearwarp(<cells>): 1 when a warp portal is within that many cells of the attached player, else 0.
BUILDIN_FUNC(umiro_nearwarp) {
	map_session_data* sd;
	if (!script_rid2sd(sd)) { script_pushint(st, 0); return SCRIPT_CMD_SUCCESS; }
	const int32 cells = script_getnum(st, 2);
	script_pushint(st, map_foreachinallrange(umiro_race_warp_sub, sd, cells, BL_NPC) > 0 ? 1 : 0);
	return SCRIPT_CMD_SUCCESS;
}
// umiro_groundskill("<skill>",<level>,<x>,<y>): lays the skill's ground effect there for the attached player (no cast, no cost).
BUILDIN_FUNC(umiro_groundskill) {
	map_session_data* sd;
	if (!script_rid2sd(sd)) { script_pushint(st, 0); return SCRIPT_CMD_SUCCESS; }
	struct script_data* data = script_getdata(st, 2);
	get_val(st, data);
	const uint16 skill_id = data_isstring(data) ? skill_name2id(conv_str(st, data)) : static_cast<uint16>(conv_num(st, data));
	const uint16 skill_lv = static_cast<uint16>(script_getnum(st, 3));
	const int16 x = static_cast<int16>(script_getnum(st, 4)), y = static_cast<int16>(script_getnum(st, 5));
	if (!skill_id || !skill_lv || pc_isdead(sd)) { script_pushint(st, 0); return SCRIPT_CMD_SUCCESS; }
	script_pushint(st, skill_unitsetting(sd, skill_id, skill_lv, x, y, 0) != nullptr ? 1 : 0);
	return SCRIPT_CMD_SUCCESS;
}
// umiro_clearunits("<skill>",<cells>): takes away that skill's ground effects within that many cells of the attached player.
BUILDIN_FUNC(umiro_clearunits) {
	map_session_data* sd;
	if (!script_rid2sd(sd)) { script_pushint(st, 0); return SCRIPT_CMD_SUCCESS; }
	struct script_data* data = script_getdata(st, 2);
	get_val(st, data);
	const int32 skill_id = data_isstring(data) ? skill_name2id(conv_str(st, data)) : conv_num(st, data);
	script_pushint(st, map_foreachinallrange(umiro_race_clear_sub, sd, script_getnum(st, 3), BL_SKILL, skill_id));
	return SCRIPT_CMD_SUCCESS;
}
// umiro_issit(): 1 when the attached player is sitting, else 0 (this rAthena has no issit command).
BUILDIN_FUNC(umiro_issit) {
	map_session_data* sd;
	script_pushint(st, script_rid2sd(sd) && pc_issit(sd) ? 1 : 0);
	return SCRIPT_CMD_SUCCESS;
}
