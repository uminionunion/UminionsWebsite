# aRO: its own list of sprites and code

Salem (2026-12-31): "It should also count all the stuff in aRO and ScholahRO each in its own readme list of sprites and code so we can
grow those two seperately than the other 3". aRO ("AfricanRO") started as an exact copy of Salem's Server, for Uminion user ids 1 and 3 only
(umiro/README.md Round 14). This folder is where it grows into its own server. The main folder (`../README.md`) is the list for
Loki's, Salem's and Athena's servers.

## How to use this list

1. Look through the files below. When something on aRO should look, sound or work differently, write it in **"Salem's changes for
   aRO"** at the end of this README: what it is (its name and id from a list here), and what it should become.
2. Then tell Claude: "I updated aRO's list". Claude makes each change for aRO only and moves it to "Done".
3. A change for aRO only goes in aRO's own files: its folder `umiro/rathena/worlds/aro/` (settings, items, monsters, maps), and its own
   scripts in `umiro/rathena/npc/aro/` (a script of Salem's is copied there first and `worlds/aro/scripts.conf` is pointed at the copy,
   so Salem's Server stays as it is). Code that every server shares checks the world instead (code.md, part 3).

## The files

| File | What it lists |
|---|---|
| [items.md](items.md) | aRO's own items (today the same 771 as Salem's Server), with links to every official item in the main folder |
| [monsters.md](monsters.md) | aRO's own monsters (today the same 558 as Salem's) |
| [maps.md](maps.md) | aRO's own maps (today the same 273 as Salem's) |
| [npc-looks.md](npc-looks.md) | the looks the NPCs in aRO's scripts wear |
| [code.md](code.md) | every file of code aRO runs, with line counts: its own files, the scripts it loads (its own or shared with Salem's Server), and the code every umiRO server shares |

Pictures, tiles, trees, music and sounds come from the game's client data, which every umiRO server shares today
(`../client-files.md` and `../music-and-sounds.md`, made on the VPS). When aRO gets art of its own, it is listed here.

Remake the lists after a change (from the repository root, with rAthena's source at the commit `umiro/rathena/Dockerfile` pins):

```
python3 umiro/itemAndSprite_List/tools/server-lists.py /path/to/rathena aro
```

## Salem's changes for aRO

(Write here: the name and id from a list above, and what it should become on aRO. Claude moves each to "Done" once it's made.)

- 

## Done

