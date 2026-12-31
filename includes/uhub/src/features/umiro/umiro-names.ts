// umiRO's world names as players see them (Salem, 2026-12-27: Odin → "Athena's Server" ("Server" added later the same day), Loki → "Loki's Server", Salem → "Salem's Server").
// Only the names shown change: inside the game, the database, the portal and the code still call the worlds odin, loki and salem.
export type UmiroWorldId = 'odin' | 'loki' | 'salem';
export const UMIRO_DISPLAY_NAMES: Record<UmiroWorldId, string> = { odin: "Athena's Server", loki: "Loki's Server", salem: "Salem's Server" };
// The order the umiRO window lists them in (Salem: "Loki, Salem, Odin").
export const UMIRO_WORLD_ORDER: UmiroWorldId[] = ['loki', 'salem', 'odin'];
// aRO ("AfricanRO") and ScholahRO (Salem, 2026-12-31): copies of Salem's Server, for Uminion user ids 1 and 3 only. They have no card of
// their own: "Play aRO" sits at the bottom of Loki's card and "Play ScholahRO" at the bottom of Salem's, and only when the umiRO portal
// lists them (it lists them only for ids 1 and 3).
export type UmiroCopyId = 'aro' | 'scholah';
export const UMIRO_COPY_NAMES: Record<UmiroCopyId, string> = { aro: 'aRO', scholah: 'ScholahRO' };
export const UMIRO_COPY_UNDER: Partial<Record<UmiroWorldId, UmiroCopyId>> = { loki: 'aro', salem: 'scholah' };
