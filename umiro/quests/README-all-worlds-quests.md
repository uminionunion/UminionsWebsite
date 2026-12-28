# Quests for all three worlds

The quests that change Athena's, Loki's and Salem's Servers together, or the game page and the umiRO window they share. Every quest's
full text is in the site's main quest list, `README.md` at the repository's top ("Part 9: umiRO, make it our own", and Part 7 for
optional ones). Each world's own quests: [Athena's](README-athena-quests.md), [Loki's](README-loki-quests.md), [Salem's](README-salem-quests.md).
How everything fits together: [../README.md](../README.md).

| Quest | What | State | Connects to |
|---|---|---|---|
| 178 | A black default skin, with other skins unlocked by unionTokens and unionDollars (top of the optional quests) | open; which "skin" to settle with Salem | the umiRO window and game screens, or character skin tones |
| 185 | The default female character starts on a black skin tone | open (skin tones and female-first are in) | `client/robrowser/patch-skin-tone.mjs` |
| 186 | Black people as the default everywhere in umiRO | open | itemAndSprite_List, umiRO's own client data |
| 184 | Replace images with umiRO's own colour palettes and containers (the parts Salem circled on the character and creation screens) | open | `client/robrowser/patch-umiro-ui.mjs`, umiRO's client data |
| 183 | Everything players see and hear becomes changeable (tiles, trees, sprites, sounds, the code) | the list is started; the VPS part is left | `itemAndSprite_List/`, `rathena/tools/list-client-files.py` |
| 187 | Music and sounds in the itemAndSprite_List, then umiRO's own | the list's VPS part is left | music-and-sounds.md, Quests 155 and 165 |
| 155 | umiRO's own music (the game asks for no music until then) | open | `window.umiroNoMusic` in `client/play/umiro.html` |
| 156, 157, 163 to 168 | No Gravity names or logos; umiRO's own login and loading screens, towns, characters, sounds, pictures and message boxes | open | README Part 9 |
| 169 | More character slots (each world shows one "Locked" slot now) | open | `UMIRO_CHARS_PER_ACCOUNT`, `UMIRO_CHAR_SLOTS` |
| 170 to 172 | Game clips (Replay), more languages, umiRO's own English words | open | README Part 9 |
| 174 | Check every "Ragnarok Online" wording | open | README Part 9 |
| 181 | A development copy the same as the live one, for VS Code | open | a second compose project on the VPS |
| 178 | Every new character starts with a black skin tone; the other tones unlock with unionTokens or unionDollars (settled: the characters' skin tone) | open | `client/robrowser/patch-skin-tone.mjs`, `setCreationSkin` in `portal/server.mjs` |
| 189 (optional, near the end) | Rename `odin` to `athena` inside the code and database | open | every `odin` in `umiro/` and the `umiro_odin` database |
| 190 (at the end) | Read every welcome message players get when they log in, on all three worlds | open | the `OnPCLoginEvent` parts of the npc scripts (root README, Quest 190) |
| 192 | A background picture behind each server's title (each title row is 480 x 132 on a 1,600-wide computer screen, 356 x 138 on a phone) | open | `UmiroGame.tsx`, each card's title row (root README, Quest 192) |
| 193 | Update the fonts of everything (the window and the game's windows) | open | `UmiroGame.tsx`, `patch-umiro-ui.mjs`, `patch-skin-tone.mjs` (root README, Quest 193) |
| 194 (at the end) | Background pictures for everything in the umiRO window | open | `UmiroGame.tsx` (root README, Quest 194) |

Done in V4.01.02 for every world: skin tones on the creation screen under the name box, the window opens on female, job names when
pointing at the job pictures, one locked slot shown, staying logged in with the tab in the background (out 6 hours after logging in, then they log back in),
mail to Salem (Salem, uSalem, Admin, uAdmin, GameMaster, uGameMaster), the welcome message with each world's PvP, live War of Emperium
in gold.

Round 4 (V4.01.03, Salem, 2026-12-28): Caramel skin tone first on the creation screen and the tones now change the character, Onyx hair
(humans only), the Doram's description "???", logged out 6 hours after logging in (~~6 hours with no input~~), "TaeKwon" (~~TaeKwon Kid~~), the
window's text one size smaller on computers, Athena's lines closer together, the WoE dot green while WoE is live (~~gold~~).
