// README 13.044 (2026-12-13): the public chat's room rules, kept apart from chat.ts so they can be tested on their own.
import { createHmac } from 'crypto';
import { JWT_SECRET } from './auth-middleware.js';
// The 30 Sister Union pages (same list as the hub's MainUhubFeatureV001ForSisterUnionPages and chat.ts roomTimezoneMap).
export const CHAT_PAGE_NAMES = [
    'SisterUnion001NewEngland', 'SisterUnion002CentralEastCoast', 'SisterUnion003SouthEast', 'SisterUnion004TheGreatLakesAndAppalachia',
    'SisterUnion005CentralSouth', 'SisterUnion006CentralNorth', 'SisterUnion007SouthWest', 'SisterUnion008NorthWest', 'SisterUnion009International',
    'SisterUnion010TheGreatHall', 'SisterUnion011WaterFall', 'SisterUnion012UnionEvent', 'SisterUnion013UnionSupport', 'SisterUnion014UnionNews',
    'SisterUnion015UnionRadio', 'SisterUnion016UnionDrive', 'SisterUnion017UnionArchiveAndEducation', 'SisterUnion018UnionTech',
    'SisterUnion019UnionPolitic', 'SisterUnion020UnionSAM', 'SisterUnion021UnionUkraineAndTheCrystalPalace', 'SisterUnion022FestyLove',
    'SisterUnion023UnionLegal', 'SisterUnion024UnionMarket', 'SisterUnion025UnionArena', 'SisterUnion026UnionTradeEnergyAndCommunityWIFI',
    'SisterUnion027Secret027', 'SisterUnion028Sports', 'SisterUnion029WheelsVehiclesAndeMods', 'SisterUnion030HousingAndHealthcare',
];
// README 13.044 (2026-12-13): which rooms the public chat may use. ~~Before, a socket could join, read or write ANY room name
// it sent, including the private per-member rooms the server uses for UmiMatch (`umimatch:<id>`) and friends (`friends:<id>`),
// and the "logged-in only" chatrooms were only greyed out in the browser.~~ (out of date) Now only `<SisterUnion page>-chatroom-1…7`
// is accepted, and chatrooms 2, 4, 5, 6 and 7 need a signed-in socket here on the server too. (Chatroom 3's password is
// still only asked in the browser: see the security quests.)
const CHAT_PAGES = new Set(CHAT_PAGE_NAMES);
const CHAT_ROOM = /^(SisterUnion\d{3}[A-Za-z0-9]+)-chatroom-([1-7])$/;
const LOGIN_ONLY_CHATROOMS = new Set([2, 4, 5, 6, 7]);
export const CHAT_MESSAGE_MAX = 2000;
// README 13.055 (Salem): member-made chat rooms (uHome-Hub chat #10 → "+ User Created Chatrooms") are `userroom-<id>`
// (table user_chatrooms). Only signed-in members may use them; chat.ts also checks the room exists and its maker did not ban them.
export const USER_ROOM = /^userroom-([1-9]\d{0,8})$/;
export const userRoomId = (room) => (typeof room === 'string' && USER_ROOM.test(room) ? Number(USER_ROOM.exec(room)[1]) : null);
export function chatRoomAccess(room, signedIn) {
    if (typeof room !== 'string')
        return 'unknown';
    if (USER_ROOM.test(room))
        return signedIn ? 'ok' : 'login';
    const match = CHAT_ROOM.exec(room);
    if (!match || !CHAT_PAGES.has(match[1]))
        return 'unknown';
    return LOGIN_ONLY_CHATROOMS.has(Number(match[2])) && !signedIn ? 'login' : 'ok';
}
/** 13.044: a signed-in member's "Post Anonymously?" name: same person + same room + same day = same code; it can't be reversed. */
export const anonymousCode = (userId, room, day = new Date().toISOString().slice(0, 10)) => createHmac('sha256', JWT_SECRET).update(`${userId}|${room}|${day}`).digest('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 6);
//# sourceMappingURL=chat-rooms.js.map