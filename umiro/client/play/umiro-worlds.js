/* umiRO: the three worlds as the browser game client (roBrowser) sees them. umiro/README.md.
 * packetver must equal PACKETVER in umiro/rathena/Dockerfile (a test checks this).
 * address is the world's name, not an IP: with forceUseAddress the client sends it to the umiRO portal's WebSocket bridge
 * as "<world>:<port>", and the bridge only lets these nine pairs through to the game servers. */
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
