/* umiRO: the three worlds (and Athena's renewal server, aRO and ScholahRO) as the browser game client (roBrowser) sees them. umiro/README.md.
 * packetver must equal PACKETVER in umiro/rathena/Dockerfile (a test checks this).
 * address is the world's name, not an IP: with forceUseAddress the client sends it to the umiRO portal's WebSocket bridge
 * as "<world>:<port>", and the bridge only lets these twelve pairs through to the game servers. */
window.UMIRO_WORLDS = {
	odin: {
		display: "Athena's Server", // Salem, 2026-12-27 (the world is still odin inside)
		desc: 'Chapter 1, Episode 1 · rates 1x / 1x / 1x',
		address: 'odin',
		port: 2610,
		version: 55,
		langtype: 1,
		packetver: 20220406,
		renewal: false,
		worldMapSettings: { episode: 1 },
		packetKeys: false
	},
	loki: {
		display: "Loki's Server",
		desc: 'Latest episode and classes · rates 100x / 100x / 10x',
		address: 'loki',
		port: 2620,
		version: 55,
		langtype: 1,
		packetver: 20220406,
		renewal: true,
		worldMapSettings: { episode: 98 },
		packetKeys: false
	},
	// Athena's renewal server (Salem, 2026-12-28, OneeeMorePatchhh: two servers): Chapters 5 to 7 of Athena's Server. Not in the world
	// list (order in umiro.html); Athena's card in the umiRO window opens it for a Chapter 5 to 7 episode.
	odinre: {
		display: "Athena's Server",
		desc: 'Chapters 5 to 7 · rates 1x / 1x / 1x',
		address: 'odinre',
		port: 2640,
		version: 55,
		langtype: 1,
		packetver: 20220406,
		renewal: true,
		worldMapSettings: { episode: 98 },
		packetKeys: false
	},
	// aRO ("AfricanRO") and ScholahRO (Salem, 2026-12-31): copies of Salem's Server, for Uminion user ids 1 and 3 only (the portal checks).
	aro: {
		display: 'aRO',
		desc: "A copy of Salem's Server (AfricanRO) · rates 50x / 50x / 10x",
		address: 'aro',
		port: 2650,
		version: 55,
		langtype: 1,
		packetver: 20220406,
		renewal: true,
		worldMapSettings: { episode: 98 },
		packetKeys: false
	},
	scholah: {
		display: 'ScholahRO',
		desc: "A copy of Salem's Server · rates 50x / 50x / 10x",
		address: 'scholah',
		port: 2660,
		version: 55,
		langtype: 1,
		packetver: 20220406,
		renewal: true,
		worldMapSettings: { episode: 98 },
		packetKeys: false
	},
	salem: {
		display: "Salem's Server",
		desc: 'umiRO customs · rates 50x / 50x / 10x · WoE every day',
		address: 'salem',
		port: 2630,
		version: 55,
		langtype: 1,
		packetver: 20220406,
		renewal: true,
		worldMapSettings: { episode: 98 },
		packetKeys: false
	}
};
