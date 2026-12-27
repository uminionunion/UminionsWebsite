// umiRO Salem: the game text the browser client needs for Salem's custom items, quests and maps (umiro/README.md,
// "Salem: what's custom"). The client reads item names, item pictures, item descriptions, quest titles and map names
// from text tables in the game data (loadLua is off in play/umiro.html, so it uses these .txt tables). umiro-client.mjs
// serves each table with these lines added after the official ones, so nothing is copied into or changed in the game data.
// Ids must match rathena/worlds/salem/db/*.yml and maps must match rathena/worlds/salem/custom-maps.txt (a site test checks).

/** A picture name from the official game data, as the client stores it (Korean, CP949 bytes). Only official
 *  pictures are used, so no new art is needed; an item simply borrows a look. */
const PIC = {
  jellopy: '\xc1\xa9\xb7\xce\xc7\xc7', // 젤로피 Jellopy
  apple: '\xbb\xe7\xb0\xfa', // 사과 Apple
  giftBox: '\xbc\xb1\xb9\xb0\xbb\xf3\xc0\xda', // 선물상자 Gift Box
  butterflyWing: '\xb3\xaa\xba\xf1\xb3\xaf\xb0\xb3', // 나비날개 Butterfly Wing
  whitePotion: '\xc7\xcf\xbe\xe1\xc6\xf7\xbc\xc7', // 하얀포션 White Potion
  ironOre: '\xc3\xb6\xb1\xa4\xbc\xae', // 철광석 Iron Ore
  hood: '\xc8\xc4\xb5\xe5', // 후드 Hood
  crown: '\xbf\xd5\xb0\xfc', // 왕관 Crown
  flyWing: '\xc6\xc4\xb8\xae\xb3\xaf\xb0\xb3', // 파리날개 Fly Wing
  card: '\xc0\xcc\xb8\xa7\xbe\xf8\xb4\xc2\xc4\xab\xb5\xe5', // 이름없는카드 a card
};

export const ITEMS = [
  { id: 1500001, name: 'Union Token', pic: PIC.jellopy, desc: ['The Uminion Union\'s own coin on Salem.', 'Spend it with the Union Exchange, the Quartermaster, the Union Smith and the Guild Registrar.', 'Weight: 0'] },
  { id: 1500002, name: 'Uminion Union Crown', pic: PIC.crown, slots: 0, desc: ['A crown for the Union\'s most loyal members.', 'All stats +2. Max HP +5%, max SP +5%.', 'Class: Headgear  Defense: 5', 'Location: Upper  Weight: 10', 'Set with the Union Badge Cape: all stats +1, max HP +5%.', 'Cannot be traded.'] },
  { id: 1500003, name: 'Union Mount Whistle', pic: PIC.flyWing, desc: ['Calls your mount, or sends it away.', 'Any class can ride; mounts are 25% faster on Salem.', 'Not inside castles during War of Emperium.', 'Weight: 0'] },
  { id: 1500004, name: 'Union Spirit Scroll', pic: PIC.whitePotion, desc: ['The Union\'s spirit: Blessing 10, Increase AGI 10 and Gloria 5 for 10 minutes.', 'Weight: 1'] },
  { id: 1500005, name: 'Union Gift Box', pic: PIC.giftBox, desc: ['A present from the Union.', 'Union Tokens, White Potions, Spirit Scrolls, an Old Card Album, or even a Union Crown.', 'Weight: 2'] },
  { id: 1500006, name: 'Union Sentry Badge', pic: PIC.ironOre, desc: ['A badge from a rogue Union Sentry.', 'The Cavern Warden and the Union Smith want these.', 'Weight: 1'] },
  { id: 1500007, name: 'Union Return Charm', pic: PIC.butterflyWing, desc: ['Takes you back to Uminion Union Town.', 'Doesn\'t work in castles, PvP or battlegrounds.', 'Weight: 0.5'] },
  { id: 1500015, name: 'Union Home Key', pic: PIC.butterflyWing, desc: ['Takes you straight into a house you own on Salem.', 'Comes with your first house from the Property Registrar.', 'Reusable every 10 seconds. Not in castles, PvP or battlegrounds.', 'Cannot be traded.', 'Weight: 0'] },
  { id: 1500008, name: 'Union Rally Horn', pic: PIC.giftBox, desc: ['Union Rally: Blessing 10 and Increase AGI 10 for 5 minutes on you and every party member on your map.', 'Reusable every 5 minutes. Cannot be traded.', 'Weight: 3'] },
  { id: 1500009, name: 'Union Badge Cape', pic: PIC.hood, slots: 0, desc: ['A cape made of Union Sentry Badges.', 'MDEF +3. Max HP +3%.', 'Class: Garment  Defense: 3', 'Set with the Uminion Union Crown: all stats +1, max HP +5%. Set with the Union Apple Hat: DEX +2, 3% more ranged damage.', 'Required level: 30  Weight: 20'] },
  { id: 1500011, name: 'Union Shell Charm', pic: PIC.jellopy, slots: 0, desc: ['A charm of shells from the Union Shore.', 'AGI +1, Flee +5.', 'Class: Accessory', 'Set with the Union Shell Ring: LUK +3, Critical +3, 10% more damage to Fish.', 'Required level: 20  Weight: 10'] },
  { id: 1500012, name: 'Costume Union Poring Hat', pic: PIC.crown, slots: 0, desc: ['A Poring hat, Union style. Looks only: no stats.', 'Class: Costume  Location: Upper', 'Cannot be traded.'] },
  { id: 1500013, name: 'Costume Union Bunny Band', pic: PIC.crown, slots: 0, desc: ['Bunny ears for Union members. Looks only: no stats.', 'Class: Costume  Location: Upper', 'Cannot be traded.'] },
  { id: 1500014, name: 'Costume Union Cat Band', pic: PIC.crown, slots: 0, desc: ['Cat ears for Union members. Looks only: no stats.', 'Class: Costume  Location: Upper', 'Cannot be traded.'] },
  { id: 1500016, name: 'Union Fishing Rod', pic: PIC.ironOre, desc: ['A rod for the Fishing Spots on the Union Shore.', 'Sold by the Union Fisherman.', 'Weight: 5'] },
  { id: 1500017, name: 'Union Sardine', pic: PIC.jellopy, desc: ['A small fish from the Union Shore.', 'The Union Fishmonger pays 50z, and wants 10 a day for the Union Catch.', 'Weight: 0.5'] },
  { id: 1500018, name: 'Union Bass', pic: PIC.jellopy, desc: ['A fine fish from the Union Shore.', 'The Union Fishmonger pays 200z.', 'Weight: 1'] },
  { id: 1500019, name: 'Golden Union Carp', pic: PIC.apple, desc: ['A rare golden fish from the Union Shore.', 'The Union Fishmonger gives 5 Union Tokens for it.', 'Weight: 1'] },
  { id: 1500020, name: 'Union Peak Feather', pic: PIC.butterflyWing, desc: ['A feather from the creatures of the Union Peak.', 'The Peak Hermit makes Union Wings from 10 of them.', 'Weight: 0.1'] },
  { id: 1500021, name: 'Union Wings', pic: PIC.hood, slots: 1, desc: ['Wings made from Union Peak Feathers.', 'AGI +2, Flee +5. Max HP +2%.', 'Class: Garment  Defense: 4', 'Set with the Union Masterwork Ring: ATK +10, MATK +10, Flee +5.', 'Required level: 40  Weight: 30'] },
  { id: 1500022, name: 'Grilled Union Sardine', pic: PIC.apple, desc: ['A Union Sardine, grilled by the Union Cook.', 'Restores 10% HP. STR +5 for 10 minutes.', 'Weight: 0.5'] },
  { id: 1500023, name: 'Union Bass Stew', pic: PIC.apple, desc: ['A hearty stew of Union Bass from the Union Cook.', 'Restores 15% HP and 5% SP. VIT +5 for 10 minutes.', 'Weight: 1'] },
  { id: 1500024, name: 'Union Shovel', pic: PIC.ironOre, desc: ['A sturdy shovel from the Union Cartographer.', 'Use it near the spot on your weekly treasure map to dig up the treasure.', 'Not used up.  Weight: 5'] },
  { id: 1500025, name: 'Union Pearl', pic: PIC.jellopy, desc: ['A pearl from the Union Isle, carried by Isle Crabs and Pirate Lookouts.', 'The Isle Keeper sets 10 in a ring, or trades 5 for a Union Token.', 'Weight: 1'] },
  { id: 1500026, name: 'Union Shell Ring', pic: PIC.ironOre, slots: 1, desc: ['A ring of Union Pearls from the Isle Keeper.', 'LUK +2. Max HP +3%. 5% less damage from Water.', 'Class: Accessory', 'Set with the Union Shell Charm: LUK +3, Critical +3, 10% more damage to Fish. Set with the Union Lantern: HP and SP recover 10% faster.', 'Required level: 30  Weight: 1'] },
  { id: 1500027, name: 'Union Ledger Page', pic: PIC.jellopy, desc: ['A torn page of the Union\'s first ledger, carried by the dead of the Union Crypt.', 'The Crypt Warden wants 20 for The Lost Ledger, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500028, name: 'Union Lantern', pic: PIC.ironOre, slots: 1, desc: ['A lantern from the Union Crypt, for The Lost Ledger.', 'INT +2. Max SP +5%. 5% less damage from Undead monsters.', 'Class: Accessory', 'Set with the Union Shell Ring: HP and SP recover 10% faster.', 'Required level: 45  Weight: 1'] },
  { id: 1500029, name: 'Union Elixir', pic: PIC.whitePotion, desc: ['Made by the Union Artisan from Union Pearls and a Ledger Page.', 'Restores 30% HP and 30% SP.', 'Weight: 1'] },
  { id: 1500030, name: 'Union Travel Scroll', pic: PIC.butterflyWing, desc: ['Made by the Union Artisan.', 'Read it to go straight to one of Salem\'s own places: Union Town, Hall, Fields, Orchard, Shore, Peak, Grove, Isle, Crypt, Frostfield, Sands, Forge, Marsh, Canyon, Tomb, Highlands, Clockworks, Abyss, Ruins, Glacier, Gardens or Keep.', 'Kept if you change your mind. Not in castles during WoE.', 'Weight: 0.5'] },
  { id: 1500031, name: 'Union Masterwork Ring', pic: PIC.crown, slots: 1, desc: ['The Union Artisan\'s finest work: a Shell Ring and a Lantern made one.', 'LUK +2, INT +2. Max HP +3%, max SP +5%.', '5% less damage from Water and from Undead monsters.', 'Class: Accessory', 'Set with the Union Wings: ATK +10, MATK +10, Flee +5.', 'Required level: 50  Weight: 1'] },
  { id: 1500032, name: 'Union Snowflake', pic: PIC.jellopy, desc: ['A snowflake from the Union Frostfield that never melts.', 'The Frost Ranger knits 15 into a scarf or trades 5 for a Union Token; the Union Artisan makes Union Cocoa from 3.', 'Weight: 0.5'] },
  { id: 1500033, name: 'Union Frost Scarf', pic: PIC.hood, slots: 1, desc: ['Knitted by the Frost Ranger from Union Snowflakes.', 'VIT +2. Max HP +3%. 10% less damage from Water.', 'Class: Garment  Defense: 3', 'Required level: 50  Weight: 2'] },
  { id: 1500034, name: 'Union Cocoa', pic: PIC.apple, desc: ['Hot cocoa from the Union Artisan, made with Union Snowflakes.', 'Restores 10% HP and 10% SP. AGI +5 for 10 minutes.', 'Weight: 0.5'] },
  { id: 1500035, name: 'Union Hunter\'s Hat', pic: PIC.hood, slots: 1, desc: ['The Union Boss Hunter\'s prize for helping beat all eighteen of Salem\'s mini bosses.', 'STR +2, DEX +2. 5% more damage to bosses.', 'Class: Headgear  Defense: 4', 'Location: Upper  Required level: 50  Weight: 3', 'Cannot be traded.'] },
  { id: 1500036, name: 'Union Sun Shard', pic: PIC.ironOre, desc: ['A warm shard of the desert sun, carried by Sand Scorpions and Dune Golems on the Union Sands.', 'The Sands Warden wants 15 for boots, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500037, name: 'Union Sand Boots', pic: PIC.hood, slots: 1, desc: ['Boots made for the Union Sands, from Union Sun Shards.', 'AGI +2, Flee +5. Max HP +3%. 10% less damage from Fire.', 'Class: Footgear  Defense: 4', 'Set with the Union Forge Mail: VIT +3, max HP +5%, 10% less damage from Fire.', 'Required level: 60  Weight: 3'] },
  { id: 1500038, name: 'Isle Snapper', pic: PIC.apple, desc: ['A red snapper from the Fishing Spots on the Union Isle.', 'The Union Fishmonger pays 300z; the Union Cook makes Snapper Skewers from 2.', 'Weight: 1'] },
  { id: 1500039, name: 'Union Snapper Skewers', pic: PIC.apple, desc: ['Isle Snapper on skewers, from the Union Cook.', 'Restores 12% HP and 3% SP. DEX +5 for 10 minutes.', 'Weight: 0.5'] },
  { id: 1500040, name: 'Union Atlas', pic: PIC.butterflyWing, desc: ['Explorer Mara\'s map of Salem, for finishing The Union Atlas.', 'Read it to go straight to one of Salem\'s own places. Never used up; once a minute.', 'Not in castles during WoE. Cannot be traded.', 'Weight: 1'] },
  { id: 1500041, name: 'Union Ember', pic: PIC.ironOre, desc: ['A coal that never cools, carried by Cinder Imps and Ember Golems in the Union Forge.', 'The Forge Master wants 15 for a coat of mail, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500042, name: 'Union Forge Mail', pic: PIC.ironOre, slots: 1, desc: ['A coat of mail from the Union Forge, made with Union Embers.', 'VIT +2. Max HP +5%. 10% less damage from Fire.', 'Class: Armor  Defense: 40', 'Set with the Union Sand Boots: VIT +3, max HP +5%, 10% less damage from Fire.', 'Required level: 70  Weight: 15'] },
  { id: 1500043, name: 'Sentry Captain Card', pic: PIC.card, desc: ['A card from the Sentry Captain, one of Salem\'s mini bosses (1% chance).', 'VIT +2. 5% less damage from Demi-Humans.', 'Compound on: Armor', 'Weight: 1'] },
  { id: 1500044, name: 'Peak Warden Card', pic: PIC.card, desc: ['A card from the Peak Warden, one of Salem\'s mini bosses (1% chance).', 'Flee +10.', 'Compound on: Garment', 'Weight: 1'] },
  { id: 1500045, name: 'Grove Elder Card', pic: PIC.card, desc: ['A card from the Grove Elder, one of Salem\'s mini bosses (1% chance).', 'Max HP +5%. HP recovers 10% faster.', 'Compound on: Footgear', 'Weight: 1'] },
  { id: 1500046, name: 'Tide Captain Card', pic: PIC.card, desc: ['A card from the Tide Captain, one of Salem\'s mini bosses (1% chance).', 'LUK +3, Critical +3.', 'Compound on: Accessory', 'Weight: 1'] },
  { id: 1500047, name: 'Crypt Archivist Card', pic: PIC.card, desc: ['A card from the Crypt Archivist, one of Salem\'s mini bosses (1% chance).', 'INT +2. Max SP +5%.', 'Compound on: Headgear', 'Weight: 1'] },
  { id: 1500048, name: 'Frost Titan Card', pic: PIC.card, desc: ['A card from the Frost Titan, one of Salem\'s mini bosses (1% chance).', 'DEF +2. 10% less damage from Water.', 'Compound on: Shield', 'Weight: 1'] },
  { id: 1500049, name: 'Sun King Card', pic: PIC.card, desc: ['A card from the Sun King, one of Salem\'s mini bosses (1% chance).', '10% more damage to Undead monsters.', 'Compound on: Weapon', 'Weight: 1'] },
  { id: 1500050, name: 'Forge Wyrm Card', pic: PIC.card, desc: ['A card from the Forge Wyrm, one of Salem\'s mini bosses (1% chance).', 'Max HP +3%. 10% less damage from Fire.', 'Compound on: Armor', 'Weight: 1'] },
  { id: 1500061, name: 'Marsh King Card', pic: PIC.card, desc: ['A card from the Marsh King, one of Salem\'s mini bosses (1% chance).', '15% less damage from Poison. Max HP +2%.', 'Compound on: Garment', 'Weight: 1'] },
  { id: 1500062, name: 'Canyon Firebrand Card', pic: PIC.card, desc: ['A card from the Canyon Firebrand, one of Salem\'s mini bosses (1% chance).', '10% more damage to Brute monsters.', 'Compound on: Weapon', 'Weight: 1'] },
  { id: 1500063, name: 'Tomb Pharaoh Card', pic: PIC.card, desc: ['A card from the Tomb Pharaoh, one of Salem\'s mini bosses (1% chance).', '15% less damage from Undead monsters.', 'Compound on: Shield', 'Weight: 1'] },
  { id: 1500064, name: 'Highland Giant Card', pic: PIC.card, desc: ['A card from the Highland Giant, one of Salem\'s mini bosses (1% chance).', 'VIT +1. Max HP +5%.', 'Compound on: Footgear', 'Weight: 1'] },
  { id: 1500065, name: 'Clockmaster Card', pic: PIC.card, desc: ['A card from the Clockmaster, one of Salem\'s mini bosses (1% chance).', 'DEX +2. Casting 3% faster.', 'Compound on: Accessory', 'Weight: 1'] },
  { id: 1500066, name: 'Union Wayfarer Cape', pic: PIC.hood, slots: 1, desc: ['A traveling cape from Explorer Tobin, for finishing the Union Almanac.', 'AGI +2, DEX +2. Max HP +3%. Flee +5.', 'Class: Garment  Defense: 4', 'Set with the Union Dragonscale Mail: STR +2, INT +2, 10% more damage to Dragons.', 'Required level: 70  Weight: 3', 'Cannot be traded.'] },
  { id: 1500069, name: 'Abyss Dragon Card', pic: PIC.card, desc: ['A card from the Abyss Dragon, one of Salem\'s mini bosses (1% chance).', '10% more damage to Dragons and 10% less damage from them.', 'Compound on: Headgear', 'Weight: 1'] },
  { id: 1500072, name: 'Ruin Colossus Card', pic: PIC.card, desc: ['A card from the Ruin Colossus, one of Salem\'s mini bosses (1% chance).', '10% more damage to Formless monsters. ATK +5.', 'Compound on: Weapon', 'Weight: 1'] },
  { id: 1500075, name: 'Glacier Beast Card', pic: PIC.card, desc: ['A card from the Glacier Beast, one of Salem\'s mini bosses (1% chance).', '15% less damage from Water. Max SP +2%.', 'Compound on: Garment', 'Weight: 1'] },
  { id: 1500078, name: 'Garden Queen Card', pic: PIC.card, desc: ['A card from the Garden Queen, one of Salem\'s mini bosses (1% chance).', 'HP and SP recover 10% faster. AGI +1.', 'Compound on: Footgear', 'Weight: 1'] },
  { id: 1500081, name: 'Keep Lord Card', pic: PIC.card, desc: ['A card from the Keep Lord, one of Salem\'s mini bosses (1% chance).', '15% less damage from Demons. DEF +2.', 'Compound on: Shield', 'Weight: 1'] },
  { id: 1500051, name: 'Union Marsh Lily', pic: PIC.jellopy, desc: ['A lily from the Union Marsh, carried by Marsh Toads and Marsh Serpents.', 'The Marsh Keeper wants 15 for a charm, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500052, name: 'Union Lily Charm', pic: PIC.ironOre, slots: 1, desc: ['A charm of Union Marsh Lilies from the Marsh Keeper.', 'INT +1, DEX +1. Max SP +5%. 10% less damage from Poison.', 'Class: Accessory', 'Set with the Union Canyon Cloak, Union Tomb Sandals and Union Lily Charm (all three): all stats +1, max HP +5%, Flee +5.', 'Set with the Union Garden Boots: INT +2, max SP +5%, SP recovers 10% faster.', 'Required level: 70  Weight: 1'] },
  { id: 1500053, name: 'Union Canyon Quartz', pic: PIC.jellopy, desc: ['A red quartz from the Union Canyon, carried by Canyon Beetles and Canyon Moths.', 'The Canyon Ranger wants 15 for a cloak, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500054, name: 'Union Canyon Cloak', pic: PIC.ironOre, slots: 1, desc: ['A dust cloak from the Canyon Ranger.', 'AGI +1, FLEE +5. 10% less damage from Earth.', 'Class: Garment  Defense: 2', 'Set with the Union Canyon Cloak, Union Tomb Sandals and Union Lily Charm (all three): all stats +1, max HP +5%, Flee +5.', 'Required level: 70  Weight: 4'] },
  { id: 1500055, name: 'Union Tomb Scarab', pic: PIC.jellopy, desc: ['A golden scarab from the Union Tomb, carried by Tomb Mummies and Tomb Priestesses.', 'The Tomb Keeper wants 15 for sandals, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500056, name: 'Union Tomb Sandals', pic: PIC.ironOre, slots: 1, desc: ['Light sandals from the Tomb Keeper.', 'Max HP +5%. Move a little faster. 10% less damage from Undead.', 'Class: Footgear  Defense: 3', 'Set with the Union Canyon Cloak, Union Tomb Sandals and Union Lily Charm (all three): all stats +1, max HP +5%, Flee +5.', 'Required level: 70  Weight: 5'] },
  { id: 1500057, name: 'Union Highland Wool', pic: PIC.jellopy, desc: ['Thick wool from the Union Highlands, carried by Highland Goats and Highland Boars.', 'The Highland Shepherd wants 15 for a shield, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500058, name: 'Union Highland Shield', pic: PIC.ironOre, slots: 1, desc: ['A wool-lined shield from the Highland Shepherd.', 'VIT +1. Max HP +5%. 10% less damage from Brute monsters.', 'Class: Shield  Defense: 6', 'Set with the Union Glacier Cloak: VIT +2, max HP +5%, 10% less damage from Water.', 'Set with the Union Knight\'s Plate: STR +2, max HP +5%, 5% less damage from Demi-Humans.', 'Required level: 70  Weight: 8'] },
  { id: 1500059, name: 'Union Brass Gear', pic: PIC.jellopy, desc: ['A brass gear from the Union Clockworks, carried by Clock Sentries and Alarm Bells.', 'The Clock Keeper wants 15 for a pocket watch, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500060, name: 'Union Pocket Watch', pic: PIC.ironOre, slots: 1, desc: ['A brass pocket watch from the Clock Keeper.', 'DEX +2. Casting 5% faster. Attack speed +3%.', 'Class: Accessory', 'Set with the Union Core Amulet: DEX +2, casting 5% faster, attack speed +3%.', 'Required level: 70  Weight: 1'] },
  { id: 1500067, name: 'Union Abyss Scale', pic: PIC.jellopy, desc: ['A dark scale from the Union Abyss, carried by Abyss Drakes and Abyss Wyrmlings.', 'The Abyss Warden wants 15 for a coat of mail, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500068, name: 'Union Dragonscale Mail', pic: PIC.ironOre, slots: 1, desc: ['Mail of Union Abyss Scales from the Abyss Warden.', 'VIT +1, INT +1. Max HP +5%. 5% less damage from Fire and Water.', 'Class: Armor  Defense: 45', 'Set with the Union Wayfarer Cape: STR +2, INT +2, 10% more damage to Dragons.', 'Required level: 80  Weight: 16'] },
  { id: 1500070, name: 'Union Ruin Core', pic: PIC.jellopy, desc: ['A humming core from the Union Ruins, carried by Ruin Sentinels and Ruin Drones.', 'The Ruin Scholar wants 15 for an amulet, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500071, name: 'Union Core Amulet', pic: PIC.ironOre, slots: 1, desc: ['An amulet built around a Union Ruin Core, from the Ruin Scholar.', 'STR +2. ATK +10, MATK +10.', 'Class: Accessory', 'Set with the Union Pocket Watch: DEX +2, casting 5% faster, attack speed +3%.', 'Required level: 80  Weight: 1'] },
  { id: 1500073, name: 'Union Glacier Shard', pic: PIC.jellopy, desc: ['A shard of blue ice from the Union Glacier, carried by Ice Golems and Glacier Wolves.', 'The Glacier Guide wants 15 for a cloak, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500074, name: 'Union Glacier Cloak', pic: PIC.hood, slots: 1, desc: ['A frost-lined cloak from the Glacier Guide.', 'INT +1. Max SP +5%. 10% less damage from Water.', 'Class: Garment  Defense: 3', 'Set with the Union Highland Shield: VIT +2, max HP +5%, 10% less damage from Water.', 'Required level: 80  Weight: 4'] },
  { id: 1500076, name: 'Union Rose Petal', pic: PIC.jellopy, desc: ['A wild rose petal from the Union Gardens, carried by Garden Floras and Garden Mandragoras.', 'The Union Gardener wants 15 for boots, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500077, name: 'Union Garden Boots', pic: PIC.hood, slots: 1, desc: ['Soft boots from the Union Gardener.', 'AGI +1. Max HP +3%. HP recovers 15% faster.', 'Class: Footgear  Defense: 4', 'Set with the Union Lily Charm: INT +2, max SP +5%, SP recovers 10% faster.', 'Required level: 80  Weight: 4'] },
  { id: 1500079, name: 'Union Keep Seal', pic: PIC.jellopy, desc: ['An old wax seal from the Union Keep, carried by Keep Knights and Keep Archers.', 'The Keep Steward wants 15 for a suit of plate, or trades 5 for a Union Token.', 'Weight: 0.5'] },
  { id: 1500080, name: "Union Knight's Plate", pic: PIC.ironOre, slots: 1, desc: ['Heavy plate armor from the Keep Steward.', 'STR +1, VIT +1. Max HP +3%. 5% less damage from Demi-Humans.', 'Class: Armor  Defense: 50', 'Set with the Union Highland Shield: STR +2, max HP +5%, 5% less damage from Demi-Humans.', 'Required level: 80  Weight: 18'] },
  { id: 1500010, name: 'Union Apple Hat', pic: PIC.apple, slots: 0, desc: ['Fresh from the Union Orchard.', 'DEX +2, LUK +2. +5% damage against brutes.', 'Class: Headgear  Defense: 2', 'Set with the Union Badge Cape: DEX +2, 3% more ranged damage.', 'Location: Upper  Required level: 10  Weight: 10'] },
  ...WILDS_ITEMS.map((i) => ({ ...i, pic: PIC[i.pic] })), // the Union Wilds (wilds.mjs, made by tools/gen-salem-wilds.py)
];

export const QUESTS = [
  { id: 70000, title: 'Poring Trouble', summary: 'Hunt 10 Union Porings, bring Umi 5 Jellopy.', desc: 'Umi the Guide in the Union Fields needs Union Porings chased off: hunt 10, then bring her 5 Jellopy.' },
  { id: 70001, title: 'Union Dues', summary: 'Bring 10 Jellopy and 5 Sticky Mucus.', desc: 'The Quartermaster in the Union Hall takes dues in kind: 10 Jellopy and 5 Sticky Mucus.' },
  { id: 70002, title: 'Field Sweep (daily)', summary: 'Hunt 25 Union Porings today.', desc: 'The Union Ranger in the Union Fields wants 25 Union Porings hunted before the day is out.' },
  { id: 70003, title: 'Hall Errand: the Quartermaster', summary: 'Greet the Quartermaster.', desc: 'the Union Founder sends greetings to the Quartermaster in the Union Hall.' },
  { id: 70004, title: 'Hall Errand: the WoE Herald', summary: 'Greet the WoE Herald.', desc: 'Take the Founder\'s greetings on to the WoE Herald in the Union Hall.' },
  { id: 70005, title: 'Treasure Hunter', summary: 'Catch 3 Treasure Porings.', desc: 'Treasure Porings appear in the Union Fields every hour on the hour. Catch 3 for the Union Ranger.' },
  { id: 70006, title: 'Cavern Patrol (daily)', summary: 'Hunt 30 Union Sentries.', desc: 'The Cavern Warden in the Union Caverns wants 30 rogue Union Sentries brought down.' },
  { id: 70007, title: 'Sentry Badges', summary: 'Bring 10 Union Sentry Badges.', desc: 'The Cavern Warden counts the rogue Sentries by their badges: bring him 10.' },
  { id: 70008, title: 'Founder\'s Story: the Lost Charter', summary: 'Talk to the Cavern Warden.', desc: 'The Union\'s first charter is missing. The Cavern Warden in the Union Caverns saw where it went.' },
  { id: 70009, title: 'Founder\'s Story: the Sentry Captain', summary: 'Defeat the Sentry Captain.', desc: 'The Sentry Captain holds the charter in the Deep Union Caverns. Bring friends.' },
  { id: 70010, title: 'Founder\'s Story: Return the Charter', summary: 'Bring the charter to the Union Founder.', desc: 'Take the Union\'s charter back to the Union Founder in Uminion Union Town.' },
  { id: 70011, title: 'Orchard Harvest (daily)', summary: 'Hunt 20 Apple Thieves, bring 10 Apples.', desc: 'The Orchard Keeper in the Union Orchard pays to keep Apple Thieves off the trees.' },
  { id: 70012, title: 'Union Post: the Orchard Keeper', summary: 'Deliver a letter.', desc: 'The Union Postman has a letter for the Orchard Keeper in the Union Orchard.' },
  { id: 70013, title: 'Union Post: the Cavern Warden', summary: 'Deliver a letter.', desc: 'The Union Postman has a letter for the Cavern Warden in the Union Caverns.' },
  { id: 70021, title: 'Shore Cleanup (daily)', summary: 'Hunt 25 Tide Spirits, bring 10 Clam Shells.', desc: 'The Shore Warden on the Union Shore pays to keep Tide Spirits off the beach.' },
  { id: 70022, title: 'Union Catch (daily)', summary: 'Bring the Union Fishmonger 10 Union Sardines.', desc: 'The Union Fishmonger on the Union Shore wants 10 Union Sardines today, for 3 Union Tokens. Fish at the Fishing Spots by the water.' },
  { id: 70023, title: 'Peak Patrol (daily)', summary: 'Hunt 30 Peak Harpies on the Union Peak.', desc: 'The Peak Hermit on the Union Peak asks you to thin out the Peak Harpies: hunt 30 today for 3 Union Tokens.' },
  { id: 70024, title: "The Peak's Secret (1/3): Feathers", summary: 'Bring the Peak Hermit 5 Union Peak Feathers.', desc: 'The Peak Hermit on the Union Peak wants to show you something, but first: 5 Union Peak Feathers.' },
  { id: 70025, title: "The Peak's Secret (2/3): Wolves", summary: 'Hunt 10 Peak Wolves for the Peak Hermit.', desc: 'The Peak Wolves guard the path to the summit. Hunt 10, then see the Peak Hermit.' },
  { id: 70026, title: "The Peak's Secret (3/3): The Warden", summary: 'Be on the Union Peak when the Peak Warden falls.', desc: 'The Peak Warden comes at Boss Hour, 9:00 PM Eastern. Be on the Union Peak when it is brought down, then see the Peak Hermit.' },
  { id: 70027, title: 'Market Restock (weekly)', summary: 'Bring the Market Quartermaster 5 Union Sardines, 1 Peak Feather and 10,000z.', desc: 'The Market Quartermaster in the Union Market needs stock: 5 Union Sardines, 1 Peak Feather and 10,000z, for 20 Union Tokens and a Union Gift Box. Once a week.' },
  { id: 70028, title: 'Grove Clearing (daily)', summary: 'Hunt 40 Grove Willows in the Union Grove.', desc: 'The Grove Ranger in the Union Grove asks you to clear 40 Grove Willows today, for 4 Union Tokens.' },
  { id: 70029, title: "The Grove's Heart (1/3): Wood", summary: 'Bring the Grove Ranger 20 Trunks.', desc: 'Something at the heart of the Union Grove is waking the willows. The Grove Ranger needs 20 Trunks to start.' },
  { id: 70030, title: "The Grove's Heart (2/3): Willows", summary: 'Clear 15 Grove Willows.', desc: 'Thin the willows around the old roots: clear 15 Grove Willows in the Union Grove, then see the Grove Ranger.' },
  { id: 70031, title: "The Grove's Heart (3/3): The Elder", summary: 'Be in the Union Grove when the Grove Elder falls.', desc: 'The Grove Elder wakes every two hours, on the half hour. Be in the Union Grove when it falls, then see the Grove Ranger.' },
  { id: 70032, title: 'Isle Patrol (daily)', summary: 'Clear 30 Isle Crabs and 15 Pirate Lookouts.', desc: 'The Isle Keeper on the Union Isle wants the beach cleared: 30 Isle Crabs and 15 Pirate Lookouts. Pays 5 Union Tokens, once a day.' },
  { id: 70033, title: 'The Pearl Diver', summary: 'Bring the Isle Keeper 10 Union Pearls.', desc: 'Isle Crabs and Pirate Lookouts carry Union Pearls. Bring 10 to the Isle Keeper for a Union Shell Ring.' },
  { id: 70034, title: 'The Tide Captain', summary: 'Be on the Union Isle when the Tide Captain falls.', desc: 'The Tide Captain comes ashore every three hours, at a quarter past. Be on the isle when it falls, then see the Isle Keeper. Once a week.' },
  { id: 70035, title: 'Crypt Sweep (daily)', summary: 'Put down 30 Crypt Ghouls and 15 Ledger Wraiths.', desc: 'The Crypt Warden in the Union Crypt wants the halls swept: 30 Crypt Ghouls and 15 Ledger Wraiths. Pays 5 Union Tokens, once a day.' },
  { id: 70036, title: 'The Lost Ledger (1/2): Pages', summary: 'Bring the Crypt Warden 20 Union Ledger Pages.', desc: 'Crypt Ghouls and Ledger Wraiths carry the pages of the Union\'s first ledger. Bring 20 to the Crypt Warden.' },
  { id: 70037, title: 'The Lost Ledger (2/2): The Archivist', summary: 'Be in the Union Crypt when the Crypt Archivist falls.', desc: 'The Crypt Archivist rises every four hours, at a quarter to the hour. Be in the crypt when it falls, then see the Crypt Warden.' },
  { id: 70038, title: 'Workshop Apprentice', summary: 'Make 3 things with the Union Artisan.', desc: 'The Union Artisan in Union Town makes Elixirs, Travel Scrolls and Masterwork Rings from what Salem\'s monsters drop. Make 3 things there for 10 Union Tokens.' },
  { id: 70039, title: 'Frost Patrol (daily)', summary: 'Clear 30 Frost Siromas and 15 Snow Wisps.', desc: 'The Frost Ranger on the Union Frostfield wants the field safe: 30 Frost Siromas and 15 Snow Wisps. Pays 5 Union Tokens, once a day.' },
  { id: 70040, title: 'Snow for the Union', summary: 'Bring the Frost Ranger 15 Union Snowflakes.', desc: 'Frost Siromas and Snow Wisps carry Union Snowflakes that never melt. Bring 15 to the Frost Ranger for a Union Frost Scarf.' },
  { id: 70041, title: 'The Frost Titan', summary: 'Be on the Union Frostfield when the Frost Titan falls.', desc: 'The Frost Titan wakes every two hours, at twenty to the odd hours. Be on the field when it falls, then see the Frost Ranger. Once a week.' },
  { id: 70042, title: 'Sands Patrol (daily)', summary: 'Clear 30 Sand Scorpions and 15 Dune Golems.', desc: 'The Sands Warden on the Union Sands wants the caravan road safe: 30 Sand Scorpions and 15 Dune Golems. Pays 5 Union Tokens, once a day.' },
  { id: 70043, title: 'Shards of the Sun', summary: 'Bring the Sands Warden 15 Union Sun Shards.', desc: 'Sand Scorpions and Dune Golems carry Union Sun Shards. Bring 15 to the Sands Warden for Union Sand Boots.' },
  { id: 70044, title: 'The Sun King', summary: 'Be on the Union Sands when the Sun King falls.', desc: 'The Sun King rises every three hours, at ten to the hour. Be on the sands when it falls, then see the Sands Warden. Once a week.' },
  { id: 70045, title: 'The Union Atlas (1/4): The Isle', summary: 'Bring Explorer Mara 5 Union Pearls.', desc: 'Explorer Mara in Union Town is drawing the Union Atlas. Bring her 5 Union Pearls from the Union Isle.' },
  { id: 70046, title: 'The Union Atlas (2/4): The Crypt', summary: 'Bring Explorer Mara 5 Union Ledger Pages.', desc: 'Next for the Union Atlas: 5 Union Ledger Pages from the Union Crypt.' },
  { id: 70047, title: 'The Union Atlas (3/4): The Frostfield', summary: 'Bring Explorer Mara 5 Union Snowflakes.', desc: 'Next for the Union Atlas: 5 Union Snowflakes from the Union Frostfield.' },
  { id: 70048, title: 'The Union Atlas (4/4): The Sands', summary: 'Bring Explorer Mara 5 Union Sun Shards.', desc: 'Last for the Union Atlas: 5 Union Sun Shards from the Union Sands. Mara gives you the Union Atlas.' },
  { id: 70049, title: 'Forge Patrol (daily)', summary: 'Clear 30 Cinder Imps and 15 Ember Golems.', desc: 'The Forge Master in the Union Forge wants the halls clear: 30 Cinder Imps and 15 Ember Golems. Pays 5 Union Tokens, once a day.' },
  { id: 70050, title: 'Embers for the Forge', summary: 'Bring the Forge Master 15 Union Embers.', desc: 'Cinder Imps and Ember Golems carry Union Embers. Bring 15 to the Forge Master for a Union Forge Mail.' },
  { id: 70051, title: 'The Forge Wyrm', summary: 'Be in the Union Forge when the Forge Wyrm falls.', desc: 'The Forge Wyrm crawls out every four hours, at five past. Be in the forge when it falls, then see the Forge Master. Once a week.' },
  { id: 70052, title: 'Marsh Patrol (daily)', summary: 'Clear 30 Marsh Toads and 15 Marsh Serpents.', desc: 'The Marsh Keeper in the Union Marsh wants the paths safe: 30 Marsh Toads and 15 Marsh Serpents. Pays 5 Union Tokens, once a day.' },
  { id: 70053, title: 'Lilies of the Marsh', summary: 'Bring the Marsh Keeper 15 Union Marsh Lilies.', desc: 'Marsh Toads and Marsh Serpents carry Union Marsh Lilies. Bring 15 to the Marsh Keeper for a Union Lily Charm.' },
  { id: 70054, title: 'The Marsh King', summary: 'Be in the Union Marsh when the Marsh King falls.', desc: 'The Marsh King surfaces every three hours, at twenty-five past. Be in the marsh when it falls, then see the Marsh Keeper. Once a week.' },
  { id: 70055, title: 'Canyon Patrol (daily)', summary: 'Clear 30 Canyon Beetles and 15 Canyon Moths.', desc: 'The Canyon Ranger in the Union Canyon wants the trails safe: 30 Canyon Beetles and 15 Canyon Moths. Pays 5 Union Tokens, once a day.' },
  { id: 70056, title: 'Quartz of the Canyon', summary: 'Bring the Canyon Ranger 15 Union Canyon Quartz.', desc: 'Canyon Beetles and Canyon Moths carry Union Canyon Quartz. Bring 15 to the Canyon Ranger for a Union Canyon Cloak.' },
  { id: 70057, title: 'The Canyon Firebrand', summary: 'Be in the Union Canyon when the Canyon Firebrand falls.', desc: 'The Canyon Firebrand crawls out every four hours, at thirty-five past. Be in the canyon when it falls, then see the Canyon Ranger. Once a week.' },
  { id: 70058, title: 'Tomb Patrol (daily)', summary: 'Clear 30 Tomb Mummies and 15 Tomb Priestesses.', desc: 'The Tomb Keeper in the Union Tomb wants the halls quiet: 30 Tomb Mummies and 15 Tomb Priestesses. Pays 5 Union Tokens, once a day.' },
  { id: 70059, title: 'Scarabs of the Tomb', summary: 'Bring the Tomb Keeper 15 Union Tomb Scarabs.', desc: 'Tomb Mummies and Tomb Priestesses carry Union Tomb Scarabs. Bring 15 to the Tomb Keeper for Union Tomb Sandals.' },
  { id: 70060, title: 'The Tomb Pharaoh', summary: 'Be in the Union Tomb when the Tomb Pharaoh falls.', desc: 'The Tomb Pharaoh wakes every three hours, at five to the hour. Be in the tomb when it falls, then see the Tomb Keeper. Once a week.' },
  { id: 70061, title: 'Highland Patrol (daily)', summary: 'Clear 30 Highland Goats and 15 Highland Boars.', desc: 'The Highland Shepherd in the Union Highlands wants the hill paths safe: 30 Highland Goats and 15 Highland Boars. Pays 5 Union Tokens, once a day.' },
  { id: 70062, title: 'Wool of the Highlands', summary: 'Bring the Highland Shepherd 15 Union Highland Wool.', desc: 'Highland Goats and Highland Boars carry Union Highland Wool. Bring 15 to the Highland Shepherd for a Union Highland Shield.' },
  { id: 70063, title: 'The Highland Giant', summary: 'Be in the Union Highlands when the Highland Giant falls.', desc: 'The Highland Giant comes down every three hours, at twenty past. Be in the highlands when it falls, then see the Highland Shepherd. Once a week.' },
  { id: 70064, title: 'Clockworks Patrol (daily)', summary: 'Clear 30 Clock Sentries and 15 Alarm Bells.', desc: 'The Clock Keeper in the Union Clockworks wants the gears running quietly: 30 Clock Sentries and 15 Alarm Bells. Pays 5 Union Tokens, once a day.' },
  { id: 70065, title: 'Gears of the Clockworks', summary: 'Bring the Clock Keeper 15 Union Brass Gears.', desc: 'Clock Sentries and Alarm Bells carry Union Brass Gears. Bring 15 to the Clock Keeper for a Union Pocket Watch.' },
  { id: 70066, title: 'The Clockmaster', summary: 'Be in the Union Clockworks when the Clockmaster falls.', desc: 'The Clockmaster winds itself up every four hours, at ten past. Be in the clockworks when it falls, then see the Clock Keeper. Once a week.' },
  { id: 70067, title: 'The Union Almanac (1/5): The Marsh', summary: 'Bring Explorer Tobin 5 Union Marsh Lilies.', desc: 'Explorer Tobin in Union Town is writing the Union Almanac. Bring him 5 Union Marsh Lilies from the Union Marsh.' },
  { id: 70068, title: 'The Union Almanac (2/5): The Canyon', summary: 'Bring Explorer Tobin 5 Union Canyon Quartz.', desc: 'Explorer Tobin in Union Town is writing the Union Almanac. Bring him 5 Union Canyon Quartz from the Union Canyon.' },
  { id: 70069, title: 'The Union Almanac (3/5): The Tomb', summary: 'Bring Explorer Tobin 5 Union Tomb Scarabs.', desc: 'Explorer Tobin in Union Town is writing the Union Almanac. Bring him 5 Union Tomb Scarabs from the Union Tomb.' },
  { id: 70070, title: 'The Union Almanac (4/5): The Highlands', summary: 'Bring Explorer Tobin 5 Union Highland Wool.', desc: 'Explorer Tobin in Union Town is writing the Union Almanac. Bring him 5 Union Highland Wool from the Union Highlands.' },
  { id: 70071, title: 'The Union Almanac (5/5): The Clockworks', summary: 'Bring Explorer Tobin 5 Union Brass Gears.', desc: 'Explorer Tobin in Union Town is writing the Union Almanac. Bring him 5 Union Brass Gears from the Union Clockworks.' },
  { id: 70072, title: 'Abyss Patrol (daily)', summary: 'Clear 30 Abyss Drakes and 15 Abyss Wyrmlings.', desc: 'The Abyss Warden in the Union Abyss wants the lake shore safe: 30 Abyss Drakes and 15 Abyss Wyrmlings. Pays 5 Union Tokens, once a day.' },
  { id: 70073, title: 'Scales of the Abyss', summary: 'Bring the Abyss Warden 15 Union Abyss Scales.', desc: 'Abyss Drakes and Abyss Wyrmlings carry Union Abyss Scales. Bring 15 to the Abyss Warden for Union Dragonscale Mail.' },
  { id: 70074, title: 'The Abyss Dragon', summary: 'Be in the Union Abyss when the Abyss Dragon falls.', desc: 'The Abyss Dragon rises every four hours, on the hour. Be in the abyss when it falls, then see the Abyss Warden. Once a week.' },
  { id: 70075, title: 'Ruins Patrol (daily)', summary: 'Clear 30 Ruin Sentinels and 15 Ruin Drones.', desc: 'The Ruin Scholar in the Union Ruins wants the old halls quiet: 30 Ruin Sentinels and 15 Ruin Drones. Pays 5 Union Tokens, once a day.' },
  { id: 70076, title: 'Cores of the Ruins', summary: 'Bring the Ruin Scholar 15 Union Ruin Cores.', desc: 'Ruin Sentinels and Ruin Drones carry Union Ruin Cores. Bring 15 to the Ruin Scholar for a Union Core Amulet.' },
  { id: 70077, title: 'The Ruin Colossus', summary: 'Be in the Union Ruins when the Ruin Colossus falls.', desc: 'The Ruin Colossus powers up every four hours, at half past. Be in the ruins when it falls, then see the Ruin Scholar. Once a week.' },
  { id: 70078, title: 'Glacier Patrol (daily)', summary: 'Clear 30 Ice Golems and 15 Glacier Wolves.', desc: 'The Glacier Guide in the Union Glacier wants the ice paths safe: 30 Ice Golems and 15 Glacier Wolves. Pays 5 Union Tokens, once a day.' },
  { id: 70079, title: 'Shards of the Glacier', summary: 'Bring the Glacier Guide 15 Union Glacier Shards.', desc: 'Ice Golems and Glacier Wolves carry Union Glacier Shards. Bring 15 to the Glacier Guide for a Union Glacier Cloak.' },
  { id: 70080, title: 'The Glacier Beast', summary: 'Be in the Union Glacier when the Glacier Beast falls.', desc: 'The Glacier Beast breaks out every three hours, at a quarter to the hour. Be in the glacier when it falls, then see the Glacier Guide. Once a week.' },
  { id: 70081, title: 'Garden Weeding (daily)', summary: 'Clear 30 Garden Floras and 15 Garden Mandragoras.', desc: 'The Union Gardener in the Union Gardens wants the flower beds tidy: 30 Garden Floras and 15 Garden Mandragoras. Pays 5 Union Tokens, once a day.' },
  { id: 70082, title: 'Petals of the Gardens', summary: 'Bring the Union Gardener 15 Union Rose Petals.', desc: 'Garden Floras and Garden Mandragoras carry Union Rose Petals. Bring 15 to the Union Gardener for Union Garden Boots.' },
  { id: 70083, title: 'The Garden Queen', summary: 'Be in the Union Gardens when the Garden Queen falls.', desc: 'The Garden Queen blooms every two hours, at ten to the even hours. Be in the gardens when it falls, then see the Union Gardener. Once a week.' },
  { id: 70084, title: 'Keep Patrol (daily)', summary: 'Clear 30 Keep Knights and 15 Keep Archers.', desc: 'The Keep Steward in the Union Keep wants the halls quiet: 30 Keep Knights and 15 Keep Archers. Pays 5 Union Tokens, once a day.' },
  { id: 70085, title: 'Seals of the Keep', summary: 'Bring the Keep Steward 15 Union Keep Seals.', desc: "Keep Knights and Keep Archers carry Union Keep Seals. Bring 15 to the Keep Steward for Union Knight's Plate." },
  { id: 70086, title: 'The Keep Lord', summary: 'Be in the Union Keep when the Keep Lord falls.', desc: 'The Keep Lord rises every two hours, at twenty to the even hours. Be in the keep when it falls, then see the Keep Steward. Once a week.' },
  { id: 70014, title: 'Union Bounty (Sunday): Union Porings', summary: 'Hunt 40 Union Porings in the Union Fields.', desc: 'Today\'s bounty from the Union Bounty Board in the Union Hall: hunt 40 Union Porings in the Union Fields.' },
  { id: 70015, title: 'Union Bounty (Monday): Apple Thieves', summary: 'Hunt 40 Apple Thieves in the Union Orchard.', desc: 'Today\'s bounty from the Union Bounty Board in the Union Hall: hunt 40 Apple Thieves in the Union Orchard.' },
  { id: 70016, title: 'Union Bounty (Tuesday): Zombies', summary: 'Hunt 40 Zombies in the Union Caverns.', desc: 'Today\'s bounty from the Union Bounty Board in the Union Hall: hunt 40 Zombies in the Union Caverns.' },
  { id: 70017, title: 'Union Bounty (Wednesday): Union Sentries', summary: 'Hunt 30 Union Sentries in the Union Caverns.', desc: 'Today\'s bounty from the Union Bounty Board in the Union Hall: hunt 30 Union Sentries in the Union Caverns.' },
  { id: 70018, title: 'Union Bounty (Thursday): Orc Warriors', summary: 'Hunt 30 Orc Warriors in the Deep Union Caverns.', desc: 'Today\'s bounty from the Union Bounty Board in the Union Hall: hunt 30 Orc Warriors in the Deep Union Caverns.' },
  { id: 70019, title: 'Union Bounty (Friday): Rockers', summary: 'Hunt 40 Rockers in the Union Orchard.', desc: 'Today\'s bounty from the Union Bounty Board in the Union Hall: hunt 40 Rockers in the Union Orchard.' },
  { id: 70020, title: 'Union Bounty (Saturday): Skeletons', summary: 'Hunt 40 Skeletons in the Union Caverns.', desc: 'Today\'s bounty from the Union Bounty Board in the Union Hall: hunt 40 Skeletons in the Union Caverns.' },
];

import { HOUSE_MAPS } from './house-maps.mjs';
import { WILDS_ITEMS, WILDS_MAPS } from './wilds.mjs';
import { CASTLE_MAPS } from './castles.mjs';

/** Map name shown in the game for each custom map (custom-maps.txt's third column) and each copied house map
 *  (house-maps.txt); the site test checks both. */
export const MAPS = {
  umi_town: 'Uminion Union Town',
  umi_hall: 'Uminion Union Hall',
  umi_fild: 'Union Fields',
  umi_arena: 'Union Arena',
  umi_event: 'Union Event Hall',
  umi_raid: 'Union Raid',
  umi_dun01: 'Union Caverns',
  umi_dun02: 'Deep Union Caverns',
  umi_fild2: 'Union Orchard',
  umi_shore: 'Union Shore',
  umi_trial: 'Union Trial Hall',
  umi_peak: 'Union Peak',
  umi_market: 'Union Market',
  umi_grove: 'Union Grove',
  umi_vault: 'Union Vault',
  umi_isle: 'Union Isle',
  umi_crypt: 'Union Crypt',
  umi_frost: 'Union Frostfield',
  umi_sands: 'Union Sands',
  umi_forge: 'Union Forge',
  umi_marsh: 'Union Marsh',
  umi_canyon: 'Union Canyon',
  umi_tomb: 'Union Tomb',
  umi_high: 'Union Highlands',
  umi_clock: 'Union Clockworks',
  umi_abyss: 'Union Abyss',
  umi_ruins: 'Union Ruins',
  umi_glacier: 'Union Glacier',
  umi_garden: 'Union Gardens',
  umi_keep: 'Union Keep',
  umi_wcamp: 'Wilds Camp',
  ...Object.fromEntries(Object.entries(HOUSE_MAPS).map(([map, [, name]]) => [map, name])),
  ...WILDS_MAPS, // the Union Wilds (wilds.mjs, made by tools/gen-salem-wilds.py)
  ...CASTLE_MAPS, // the 30 new castles (castles.mjs, made by tools/gen-salem-castles.py)
};

const clean = (s) => s.replace(/#/g, '');
const under = (s) => clean(s).replace(/ /g, '_'); // these tables write spaces as "_"

/** Lines to add to each table, by its path in the game data (lower case). */
export const OVERLAYS = {
  'data/idnum2itemdisplaynametable.txt': () => ITEMS.map((i) => `${i.id}#${under(i.name)}#`),
  'data/num2itemdisplaynametable.txt': () => ITEMS.map((i) => `${i.id}#${under(i.name)}#`),
  'data/idnum2itemresnametable.txt': () => ITEMS.map((i) => `${i.id}#${i.pic}#`),
  'data/num2itemresnametable.txt': () => ITEMS.map((i) => `${i.id}#${i.pic}#`),
  'data/idnum2itemdesctable.txt': () => ITEMS.map((i) => `${i.id}#\n${i.desc.map(clean).join('\n')}\n#`),
  'data/num2itemdesctable.txt': () => ITEMS.map((i) => `${i.id}#\n${i.desc.map(clean).join('\n')}\n#`),
  'data/itemslotcounttable.txt': () => ITEMS.filter((i) => i.slots !== undefined).map((i) => `${i.id}#${i.slots}#`),
  'data/questid2display.txt': () => QUESTS.map((q) => `${q.id}#${clean(q.title)}#SG_FEEL#QUE_NOIMAGE#\n${clean(q.desc)}\n#${clean(q.summary)}#`),
  'data/mapnametable.txt': () => Object.entries(MAPS).map(([map, name]) => `${map}.rsw#${clean(name)}#`),
};

/** The table a request asks for ("data/mapnametable.txt"), or null when it's not one umiRO adds to. */
export function overlayKey(url) {
  let path;
  try { path = decodeURIComponent(new URL(url, 'http://x').pathname); } catch { return null; }
  const key = path.replace(/^\/+/, '').replace(/\\/g, '/').toLowerCase();
  return Object.prototype.hasOwnProperty.call(OVERLAYS, key) ? key : null;
}

/** The official table (or nothing) with umiRO's lines after it, as bytes (the picture names are CP949 bytes). */
export function withOverlay(key, official) {
  const extra = Buffer.from(`\n// umiRO Salem\n${OVERLAYS[key]().join('\n')}\n`, 'latin1');
  return official && official.length ? Buffer.concat([official, extra]) : extra;
}

// ---------------------------------------------------------------- the English translation's lua files (Salem, 2026-12-27)
// Salem chose the community English translation (llchrisll's Ragnarok Translation Project, laid over the Korean client on the VPS;
// README "English game text"). The game then reads items from SystemEN/itemInfo.lua (with lua switched on, umiro.html) and quests
// from SystemEN/OngoingQuests.lub instead of the .txt tables above, so umiRO's own items and quests go into those files too.
/** A Lua string (quotes and backslashes escaped; the picture names stay CP949 bytes, written out as latin1). */
const luaStr = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')}"`;

/** SystemEN/itemInfo_C.lua (the translation's file for custom items) made from ITEMS: the whole file is umiRO's. */
export function customItemInfoLua() {
  const rows = ITEMS.map((i) => [
    `\t[${i.id}] = {`,
    `\t\tunidentifiedDisplayName = ${luaStr(i.name)},`,
    `\t\tunidentifiedResourceName = ${luaStr(i.pic)},`,
    `\t\tunidentifiedDescriptionName = { "" },`,
    `\t\tidentifiedDisplayName = ${luaStr(i.name)},`,
    `\t\tidentifiedResourceName = ${luaStr(i.pic)},`,
    `\t\tidentifiedDescriptionName = {`,
    i.desc.map((line) => `\t\t\t${luaStr(line)}`).join(',\n'),
    `\t\t},`,
    `\t\tslotCount = ${Number.isInteger(i.slots) ? i.slots : 0},`,
    `\t\tClassNum = 0,`,
    `\t\tcostume = false`,
    `\t},`,
  ].join('\n'));
  return `-- umiRO's own items (umiro/client/umiro-text.mjs), served in place of the translation's itemInfo_C.lua\ntbl_custom = {\n${rows.join('\n')}\n}\n\ntbl_override = {\n}\n`;
}

/** Quest lines added after the translation's QuestInfoList. */
export function customQuestLua() {
  return QUESTS.map((q) => `QuestInfoList[${q.id}] = { Title = ${luaStr(q.title)}, Description = { ${luaStr(q.desc)} }, Summary = ${luaStr(q.summary)} }`).join('\n');
}

/** The translation's settings in SystemEN/itemInfo.lua, set for umiRO: no "[kRO]"-style server tags in item names, and umiRO's name
 *  where a custom item shows its server. */
export function umiroItemInfoSettings(text) {
  return text
    .replace(/^(\s*DisplayServer\s*=\s*)\d+/m, '$10')
    .replace(/^(\s*DisplayCustomServer\s*=\s*)\d+/m, '$10')
    .replace(/^(\s*CServerName\s*=\s*)'[^']*'/m, "$1'umiRO'");
}

/** The lua files umiRO changes, by their path (lower case): replace (the whole file is umiRO's), append, or settings. */
export const LUA_OVERLAYS = {
  'systemen/iteminfo_c.lua': { mode: 'replace', make: customItemInfoLua },
  'systemen/ongoingquests.lub': { mode: 'append', make: customQuestLua },
  'systemen/iteminfo.lua': { mode: 'settings', make: umiroItemInfoSettings },
};

/** The lua file a request asks for, or null when umiRO doesn't change it. */
export function luaOverlayKey(url) {
  let path;
  try { path = decodeURIComponent(new URL(url, 'http://x').pathname); } catch { return null; }
  const key = path.replace(/^\/+/, '').replace(/\\/g, '/').toLowerCase();
  return Object.prototype.hasOwnProperty.call(LUA_OVERLAYS, key) ? key : null;
}

/** The file's bytes with umiRO's changes. `original` is the translation's file (or null when it isn't there). */
export function withLuaOverlay(key, original) {
  const o = LUA_OVERLAYS[key];
  if (o.mode === 'replace') return Buffer.from(o.make(), 'latin1');
  if (!original || !original.length) return o.mode === 'append' ? Buffer.from(`QuestInfoList = QuestInfoList or {}\n${o.make()}\n`, 'latin1') : null;
  if (o.mode === 'append') return Buffer.concat([original, Buffer.from(`\n-- umiRO Salem\n${o.make()}\n`, 'latin1')]);
  return Buffer.from(o.make(original.toString('latin1')), 'latin1');
}
