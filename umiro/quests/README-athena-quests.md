# Athena's Server: quests still to do

Athena's Server is explained in [../README-athena.md](../README-athena.md). Every quest's full text (what, where, done when) is in the
site's main quest list, `README.md` at the repository's top, under "Part 9: umiRO, make it our own" (and Part 7 for optional ones).
This page lists the ones about Athena's Server, in the order to do them, with what each connects to. Quests for every world are in
[README-all-worlds-quests.md](README-all-worlds-quests.md).

| Quest | What | State | Connects to |
|---|---|---|---|
| Next step each update | Make the next Chapter and Episode "built and tested" (today Chapter 1, Episode 5; Episode 4 done 2026-12-28) and add it to `ATHENA_READY_STEPS` | one per update | `rathena/worlds/odin/episode-gate.txt`, `portal/lib.mjs`, README-athena.md "Making the next step built and tested" |
| 189 (optional, near the end) | Rename `odin` to `athena` inside the code and database (Athena's Server is umiRO's own: no tie to athenaRO or eAthena) | open | README-athena.md, root README Quest 189 |
| 175 | Athena's opens its next step by itself at its count | built, off (Salem keeps it a toggle) | `UMIRO_ATHENA_AUTO_OPEN`, `noteAthenaMilestone` in `portal/server.mjs` |
| 176 | A separate running copy of Athena's for each earlier episode | the dropdown and rules are built in one shared copy; the copies are left | README-athena.md "Separate copies of Athena's for each episode" (eight steps) |
| 173 | Athena's own classic item and skill text | open | the translation's Pre-Renewal set, `client/umiro-text.mjs` |
| Switch to renewal | At Chapter 1, Episode 14 | set up (one setting) | README-athena.md "Switching Athena's Server to renewal" |
| 180 | The real fourth-class story (Athena's from Chapter 2, Episode 17) | open | `rathena/npc/umiro_fourth_trial.txt` |

Done in V4.01.02: Quest 177 (one life, the revive at 100 tokens and 10 more each time, the 100-hour window, the Auctioneer).
