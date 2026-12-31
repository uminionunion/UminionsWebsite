# Salem's Server: quests still to do

Salem's Server is explained in [../README-salem.md](../README-salem.md) and, custom by custom, in [../README.md](../README.md) "Salem:
what's custom". Every quest's full text is in the site's main quest list, `README.md` at the repository's top ("Part 9: umiRO, make it
our own"). Quests for every world are in [README-all-worlds-quests.md](README-all-worlds-quests.md).

| Quest | What | State | Connects to |
|---|---|---|---|
| 179 | NPC shops pay 10% less for each repeat sale of an item (24 hours, down to 1 zeny), resell what they buy (up to 10,000), refill daily | open | Salem's shops, rAthena's market shops |
| 188 | Check the red skull with two real players (steps in README-salem.md "Checking it with two players") | open | `rathena/tools/umiro_skull.hpp`, `npc/umiro_skull.txt` |
| 182 | The red skull's own look | open | `client/robrowser/patch-umiro-ui.mjs` part 9, itemAndSprite_List |
| 158, 159 | Union Town, Union Market, Union Hall and the other custom maps get maps of their own | open | `rathena/worlds/salem/custom-maps.txt`, `client/map-aliases.txt` |
| 160 | Wild houses get buildings of their own | open | `client/house-art.mjs`, `client/house-maps.mjs` |
| 161, 162 | Custom items and monsters get looks of their own | open | `worlds/salem/db/item_db.yml`, `mob_db.yml` |
| 169 | A third character slot, unlocked with unionTokens or unionDollars (it shows "Locked" now) | open | `UMIRO_CHARS_PER_ACCOUNT`, `UMIRO_CHAR_SLOTS` |
| unionDollar swap | On when Salem says on | off | `umiro/README.md` "Switching the unionDollar exchange on or off" |
| 180 | The real fourth-class story | open | `rathena/npc/umiro_fourth_trial.txt` |

Done in V4.01.02: the red skull (PvP fields only; skull holders can fight and be fought anywhere but War of Emperium for 48 hours),
two character slots plus a locked third.
