// README 22.039 (2026-12-17, Salem): "Lets remove everything umimatch related for user id 10. The heart button is disabled and the
// stuff dont launch. The banner for unimatch doesnt show up." A limited admin (users.is_limited_admin = 1, today only user id 10 "uA",
// worked out by uhub-api/server/admin-roles.ts) has no UmiMatch: the heart (button 3) is greyed out, nothing opens UmiMatch, the
// phone "UmiMatch" button shows "Coming Soon", banners that open button 3 are left out, and Traffic page 12 (UmiMatch) is hidden.
// The server refuses every /api/umimatch request and /api/monitor/umimatch for them too (umimatch.ts, umimatch-stats.ts).
// Undo: return false here, and remove the server checks marked 22.039.
export const UMIMATCH_BUTTON = 3;
export const UMIMATCH_OFF_TEXT = 'UmiMatch is turned off for this account.';
export const hasNoUmiMatch = (user: { is_limited_admin?: number } | null | undefined) => Number(user?.is_limited_admin) === 1;
