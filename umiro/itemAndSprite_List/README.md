# itemAndSprite_List: everything players see and hear in umiRO, so every piece can become umiRO's own

Salem (2026-12-27): "Create a new readme, that lists every item and sprite in game. so that way i can go over it; and make any
modifications ... every item in the game should be in here. this way it allows us to customize almost everything to not worry about
gravity. from tiles to trees to characters to everything." And: "i want to capture everything. including tiles so i can change those
overtime too. everything should be modifiable till even the code itself overtime should be part of this quest."

**aRO and ScholahRO have their own lists** (Salem, 2026-12-31: "each in its own readme list of sprites and code so we can grow those
two seperately than the other 3"): [aro/README.md](aro/README.md) and [scholah/README.md](scholah/README.md), each with its own items,
monsters, maps, NPC looks and code, made by `tools/server-lists.py`. This folder's lists and code-origins.md cover Loki's, Salem's and
Athena's servers.

## How to use this list

1. Look through the files below. When something should look or sound different, write it in **"Salem's changes"** at the end of this
   README: what it is (its name and id from the list), and what it should become (words, a sketch, a picture you made, a colour).
2. Then tell Claude: "I updated the itemAndSprite_List". Claude reads "Salem's changes", makes each one, and moves it to "Done".
3. Every replacement picture, model or sound is umiRO's own file, kept on the VPS in umiRO's own client data (listed first in
   `DATA.INI`, so the game uses ours wherever we have one and Gravity's everywhere else; README Part 9). Art Salem makes is also kept in
   the repository under `umiro/client/art/`, with who made it and when. Gravity's own files never go into git.

## The files

| File | What it lists | Made by |
|---|---|---|
| [items.md](items.md) | umiRO's own items (771), then a page for each kind of item | `rathena/tools/gen-item-sprite-list.py` |
| items-weapon.md, items-armor.md, items-card.md, items-usable.md, items-healing.md, items-etc.md, items-ammo.md, items-cash.md, items-delayconsume.md, items-shadowgear.md, items-petegg.md, items-petarmor.md | all 29,356 official items (classic and renewal), with their look numbers | same |
| [monsters.md](monsters.md) | umiRO's own monsters (558) and all 2,676 official ones; a monster's sprite is named after its AegisName | same |
| [npc-looks.md](npc-looks.md) | the looks umiRO's own NPCs wear, and every NPC look (1,312) | same |
| [classes.md](classes.md) | every class (each has a body sprite for each sex) | same |
| [effects.md](effects.md) | every special effect (1,128) | same |
| [maps.md](maps.md) | umiRO's own maps (273) and every official map (1,295) | same |
| client-files.md | **every file in the game's client data, by folder: map tiles and textures (`data/texture`), trees, buildings and rocks (`data/model`), sprites (`data/sprite`), palettes, the client's own tables**, names only | `rathena/tools/list-client-files.py`, run on the VPS |
| music-and-sounds.md | **every music track, which map plays which track, and every sound** | same, on the VPS |

Remake the first group after a new rAthena commit or new customs: from `umiro/rathena`,
`python3 tools/gen-item-sprite-list.py /path/to/rathena-source ../itemAndSprite_List`.

### Making client-files.md and music-and-sounds.md (on the VPS, in Hostinger's terminal)

Tiles, trees, textures, sprites and sounds live only in the game data files on the VPS (`/root/umiro-client-data`), so these two lists
are made there. From the site folder:

```
cd /docker/uminionclassicv001 && python3 umiro/rathena/tools/list-client-files.py /root/umiro-client-data umiro/itemAndSprite_List/client-files.md
```

It writes both files (names only, never the pictures or sounds). Then send Claude the two files, or copy their text into a message,
and Claude adds them to the repository. They're not in the repository yet because only the VPS has the game data.

## umiRO's own looks (what we made, and where to change each)

| Thing | How it looks today | Where it's made | To change it |
|---|---|---|---|
| **Red skull** (Salem's Server) | the player's name shows always, in red (`#ff3b3b`), with ☠ in front; a red glow (effect `EF_REDBODY`) when it's given | `client/robrowser/patch-umiro-ui.mjs` part 9 (`UMIRO_SKULL_MARK`, `UMIRO_SKULL_COLOR`), `rathena/npc/umiro_skull.txt` (the glow) | a new mark or colour: change those two lines; a picture over the head: add the picture to umiRO's client data and draw it in part 9 instead of the ☠ |
| **Locked character slot** | the next slot greyed out (55% see-through, mostly grey), "Locked" in black | `patch-umiro-ui.mjs`, the CharSelectV4 CSS part | the `.umiro-locked` lines there |
| **Skin tones** (every world's creation screen, humans only) | 12 tones, squares like the Hair Color picker, Caramel picked first (~~"Class's own colours"~~, Salem 2026-12-28) | `client/robrowser/patch-skin-tone.mjs` (`UMIRO_SKIN_TONES`), body and face palettes from `client/skin-palettes.mjs` (the skin colours every first class shares, round 6; ~~entries 128 to 135~~, filler in the real art) | add or change a tone in both files (palettes 100 to 111 today; `max_cloth_color` in each world's `battle_conf.txt` must cover them) |
| **Onyx hair** (creation screen, humans only) | a black square after the Hair Color picker's last square; pitch-black hair | `patch-skin-tone.mjs` (`UMIRO_ONYX`), hair palette 100 from `client/skin-palettes.mjs` (`onyxPalette`) | the shades in `onyxPalette`; `max_hair_color` in each world's `battle_conf.txt` must cover 100 |
| **Doram description** (creation screen) | "???" (~~Gravity's "Race of Pasta continent ..."~~) | `patch-skin-tone.mjs` (the two `doram_desc` lines) | the text there |
| **Job names on the creation screen** | a dark box with the job's name in gold when pointing at a job picture | `patch-skin-tone.mjs` (`UMIRO_JOB_SPOTS`) | the names and spots there |
| **Union Token** and the other custom items | the look number in `View` (borrowed headgear looks); no item pictures of our own yet | `rathena/worlds/salem/db/item_db.yml` | README Quest 161 |
| **Custom monsters** | borrowed official sprites | `rathena/worlds/salem/db/mob_db.yml` | README Quest 162 |
| **Custom maps** | official maps' art under new names | `rathena/worlds/salem/custom-maps.txt`, `client/map-aliases.txt` | README Quests 158 and 159 |
| **Wild houses** | a town building copied onto each field | `client/house-art.mjs`, `client/house-maps.mjs` | README Quest 160 |
| **The umiRO window** (uminion.com) | umiRO's own (no Gravity art) | `includes/uhub/src/features/umiro/UmiroGame.tsx` | ask, any time |
| **Music** | none (the game asks for no music files: `window.umiroNoMusic` in `client/play/umiro.html`) | `client/robrowser/patch-umiro-ui.mjs` part 10 | README Quest 155: put umiRO's own mp3 files in the VPS's `BGM/` folder, set `umiroNoMusic` to false, rebuild the client |

## Music and sounds: what to change, and where

- **Music:** every map plays one track, named in the client's `data/mp3nametable.txt` (map → `BGM/<number>.mp3`). The login and
  character screens play `BGM/01.mp3`. None of these files is on the VPS (the community client has no music), so umiRO is silent and
  the game asks for none. To give umiRO music: make or pick free-to-use tracks (with their licence), put them in `/root/umiro-client-data/BGM/`
  with the numbers the maps use (music-and-sounds.md lists them), set `window.umiroNoMusic = false` in `client/play/umiro.html`, and
  rebuild the client. A track can also be given to a new number by changing `data/mp3nametable.txt` in umiRO's own client data.
- **Sounds:** clicks, hits, skills, monsters, items and screens are `.wav` files in the client's `data/wav/` (music-and-sounds.md lists
  them all). Replacing one is putting umiRO's own file with the same name in umiRO's client data (README Quests 164 and 165).

## The code itself

Everything umiRO runs is in this repository and can be changed: the window (`includes/uhub/src/features/umiro/`), the game page and
browser client changes (`umiro/client/`), the portal (`umiro/portal/`), and the worlds and their scripts (`umiro/rathena/`). rAthena
(the server) and roBrowser (the browser client) are free open-source projects, pinned to one version each and changed by umiRO's
patches (each patch file says what it changes). Making more of them umiRO's own, piece by piece, is part of README Quest 183.

## Which code is original and which is ours (2026-12-28, MiniPatchOneMore)

Salem (2026-12-28): "I want you to create a list of all the code we brought in as originals including folders ... Are we able to
compare how many lines of code we changed and are different and are the same?"

- [code-origins.md](code-origins.md): every file of rAthena, roBrowserLegacy and roBrowserLegacy-RemoteClient-JS, compared with the
  copy umiRO runs (unchanged, changed, removed, ours), lines kept and changed, common lines counted apart, and our own code by folder.
- [umiro-naming-plan.md](umiro-naming-plan.md): the plan for umiRO's own names (`umiRO_data001.xyz`). Nothing renamed yet.
- `tools/compare-code.py`: makes code-origins.md. To run it again (on a machine with the built images and clean copies of the
  pinned commits; nothing is started, nothing is downloaded):

```
python3 umiro/itemAndSprite_List/tools/compare-code.py \
  --rathena-clean /path/to/rathena --rathena-image umiro-world:loki \
  --robrowser-clean /path/to/roBrowserLegacy --robrowser-ours /path/to/patched-roBrowserLegacy \
  --remoteclient-clean /path/to/roBrowserLegacy-RemoteClient-JS --remoteclient-image umiro-client:latest
```

  The clean copies are git checkouts of the commits the Dockerfiles pin. The patched roBrowser is a clean copy after the three
  `umiro/client/robrowser/patch-*.mjs` files ran on it. Add `--mapping-sample 50` to print the proposed name table.

## Salem's changes

(Write here: the name and id from a list above, and what it should become. Claude moves each to "Done" once it's made.)

- 

## Done

- 
