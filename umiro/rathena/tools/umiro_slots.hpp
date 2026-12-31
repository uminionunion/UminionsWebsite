// umiRO: each world's character slots per account (Salem, 2026-12-28: "they should be able to purchase up to as many character slots
// as theyd like (up to a max of 6. can only have 6 max character slots in Loki, Salem, and Athena. Each Character Slot costs double than
// the last)").
// A world's own slots (UMIRO_CHARS_PER_ACCOUNT, written to umiro_world_info as 'char_slots' by entrypoint.sh: Athena's 1, Loki's 1,
// Salem's 2) plus the slots this account bought with Union Tokens on this world (table umiro_char_slots, in the database umiro_world_info
// names as 'athena_db': the world's own, or for both of Athena's servers the classic one's, so a slot bought on either counts on both).
// Never more than UMIRO_MAX_SLOTS. The character server then holds the account to it: a character can't be made past it, in any slot
// (rAthena checks sd->char_slots when a character is made), so the limit no longer rests on the game page alone.
// Called by chlogif_parse_reqaccdata (char_logif.cpp, patched by rathena/Dockerfile). With no 'char_slots' row it changes nothing.
#pragma once

#include <cstdlib>
#include <cstring>

#include <common/sql.hpp>
#include <common/strlib.hpp>

#include "char.hpp"
#include "inter.hpp" // sql_handle

#define UMIRO_MAX_SLOTS 6

static int32 umiro_slots_value(const char* query) {
	int32 v = -1;
	if (SQL_SUCCESS == Sql_QueryStr(sql_handle, query) && SQL_SUCCESS == Sql_NextRow(sql_handle)) {
		char* data = nullptr;
		Sql_GetData(sql_handle, 0, &data, nullptr);
		if (data) v = atoi(data);
	}
	Sql_FreeResult(sql_handle);
	return v;
}

static int32 umiro_char_slots(uint32 account_id, int32 fallback) {
	int32 base = umiro_slots_value("SELECT `v` FROM `umiro_world_info` WHERE `k` = 'char_slots'");
	if (base <= 0)
		return fallback;
	char db[64] = "";
	if (SQL_SUCCESS == Sql_QueryStr(sql_handle, "SELECT `v` FROM `umiro_world_info` WHERE `k` = 'athena_db'") && SQL_SUCCESS == Sql_NextRow(sql_handle)) {
		char* data = nullptr;
		Sql_GetData(sql_handle, 0, &data, nullptr);
		if (data) safestrncpy(db, data, sizeof(db));
	}
	Sql_FreeResult(sql_handle);
	for (char* c = db; *c; c++) // a database name: letters, digits and underscores only
		if (!((*c >= 'a' && *c <= 'z') || (*c >= 'A' && *c <= 'Z') || (*c >= '0' && *c <= '9') || *c == '_')) { db[0] = '\0'; break; }
	char query[256];
	if (db[0])
		snprintf(query, sizeof(query), "SELECT `bought` FROM `%s`.`umiro_char_slots` WHERE `account_id` = '%u'", db, account_id);
	else
		snprintf(query, sizeof(query), "SELECT `bought` FROM `umiro_char_slots` WHERE `account_id` = '%u'", account_id);
	int32 bought = umiro_slots_value(query);
	int32 slots = base + (bought > 0 ? bought : 0);
	if (slots > UMIRO_MAX_SLOTS)
		slots = UMIRO_MAX_SLOTS;
	if (slots > MAX_CHARS)
		slots = MAX_CHARS;
	return slots;
}
