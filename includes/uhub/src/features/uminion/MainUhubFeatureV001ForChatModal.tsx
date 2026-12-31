// The uHome-Hub chat window: Sister Union pages #01–#30, chatrooms 1–7 (page #10: rooms 1–3 + member-made rooms).
// README 22.082 (Salem, 2026-12-30) changed, in order of Salem's list:
//   A/C  only the room's own today shows (the server sends today's newest 10; "View More?" brings 50 more of today). Earlier days are in the
//        archive ("Earlier days", 50 at a time, with names: D, G). ~~The archive buttons existed but nothing ever opened them~~ (out of date).
//   H    chatroom 7: motions (the motions panel above "Users Online", "Make a Motion" under the chat; ChatMotionsPanel.tsx).
//   I.1  the T and palette buttons moved from the top right to the bottom left (left of Share).
//   I.2  under the message box: "Make a Motion" · "Post Anonymously?" · a "More options" menu holding the other options (disabled for now).
//        ~~25 option buttons in pages of 7 with < and > arrows~~ (out of date).
//   I.3  "A" (Accessibility) opens/closes Size+ · Size− · T · palette · B. T recolours EVERY text of the chat, as a metallic gradient like
//        UnionRadio's gold/platinum; the palette steps through metallic backgrounds; Size± scales every text (chat-look.ts, saved in this browser).
//   I.4  "No messages yet today. Say hi!" follows T too.
//   I.5  pages other than #10: the room tabs are replaced by "☰  <  CH 7  >" (centered): the arrows go round the 7 rooms, ☰ lists them all.
//        Page #10 keeps its tab row.
//   I.6  the title and the background pictures come from Admin Hub → 💬 Chatrooms (user id 1; chat-look.ts fetchChatLook). B walks through
//        "Background image 1" one picture at a time, the messages and the right panel drawn as one picture.
// README 22.083 (MiiiiniPatchUpdate, Salem 2026-12-31; README section 32) added: each room's own purpose line, a picture per message, side
// threads ("3 replies" opens the thread in the right panel), safe link previews, /roll and /flip lines, the personal-info warning, guests'
// slow mode and Sign Up nudge, Follow, invite links for member rooms, Translate + easy font + high contrast + keyboard keys + big buttons +
// low data in A, and on phones: swipe between rooms, pull for earlier messages, a light buzz when your message went out, the draft keeper,
// "sending…" while offline, and the tablet split view (room list on the left).
// Import React hooks for state management and lifecycle management
import React, { useState, useEffect, useRef, useCallback } from 'react';
// Import Socket.IO for real-time chat functionality
import { io, Socket } from 'socket.io-client';
// Import UI components from shadcn/ui library
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
// Import shadcn Button component for interactive elements
import { Button } from '../../components/ui/button';
// Import shadcn Input component for text input fields
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
// Import custom authentication hook to get logged-in user data
import { useAuth } from '../../hooks/useAuth';
// Import Lucide React icons for UI elements
import { ChevronLeft, ChevronRight, ChevronDown, User as UserIcon, Palette, Type, Loader2, Menu, Image as ImageIcon, Lock, Gavel } from 'lucide-react';
import { Languages, Bell, BellRing, MessagesSquare, Camera, Link2 } from 'lucide-react'; // 22.083
import { looksPersonal, hasLinkText, drafts, outbox, buzz, translateMessages, TRANSLATE_HELP, peekSharedText, clearSharedText, type OutboxItem } from './chat-helpers'; // 22.083
// Import Popover component for context menus
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
// Import user profile modal component
import MainUhubFeatureV001ForUserProfileModal from '../profile/MainUhubFeatureV001ForUserProfileModal';
import PersonActions, { menuGhost } from '../friends/PersonActions';
import { BLOCKS_CHANGED_EVENT } from '../friends/friends-api';
import GreenThumbs, { HiddenByVotes, isHiddenByVotes } from '../../components/GreenThumbs';
import { Reply, X as CloseIcon, Ban, DoorOpen, Plus as PlusIcon, Share2 } from 'lucide-react';
import { peekSharedChat, clearSharedChat, shareChat, shareResultText, type SharedChat } from '../../lib/post-share'; // 22.053 (Salem): chatroom Share
import ChatMotionsPanel, { type MotionClock } from './ChatMotionsPanel'; // 22.082 (Salem H)
import {
  ANONYMOUS_INK, BACKGROUND_CHOICES, CHAT_LOOKS_CHANGED, cssUrl, fetchChatLook, INK_CHOICES, loadLookPrefs, metallicBackground, metallicInk,
  nextScale, pageBackground, saveLookPrefs, SCALE_MAX, SCALE_MIN, type ChatLook, type ChatLookPrefs,
} from './chat-look'; // 22.082 (Salem I.3, I.6)
import { pictureAsset } from '../../lib/picture-assets';

// Define the interface for component props passed from parent
interface MainUhubFeatureV001ForChatModalProps {
  // Controls if modal is visible (true) or hidden (false)
  isOpen: boolean;
  // Callback function to close the modal
  onClose: () => void;
  // Name of the page/chatroom (e.g., "SisterUnion001NewEngland")
  pageName: string;
  // The page's own colour (22.082: drawn as a metallic gradient of its hue, chat-look.ts pageBackground)
  backgroundColor: string;
  // Modal number (1-30) that identifies which Sister Union chatroom
  modalNumber: number;
}

interface Message {
  id: number;
  content: string;
  username: string;
  is_anonymous: boolean;
  timestamp: string;
  // 13.055 (Salem, question K): green thumbs, the viewer's own vote, and what it replies to
  upvotes?: number;
  downvotes?: number;
  myVote?: number;
  replyTo?: { id: number; username: string; content: string } | null;
  // 22.082 (Salem H): a motion's message ("[Motion 301] name")
  motionNumber?: number | null;
  motionTitle?: string | null;
  // 22.082 (Salem D, G): archived messages carry their day and their archive row
  day?: string | null;
  archiveId?: number;
  // 22.083: one picture, side threads, a server-made /roll or /flip line, the safe link preview
  picture?: string | null;
  threadParentId?: number | null;
  threadCount?: number;
  system?: 'roll' | 'flip' | null;
  preview?: { url: string; title: string; site: string; image: string | null } | null;
  archived?: boolean;
}

/** 13.055: a member-made room (uHome-Hub chat #10 → "+ User Created Chatrooms"). */
interface UserRoom { id: number; title: string; creator: string; isMine: boolean; bannedMe: boolean; online: number; isPrivate?: boolean; mayEnter?: boolean }

interface User {
  username: string;
}

// ~~backgroundGradients (30 two-stop gradients) and fontColors (10 plain colours)~~ (out of date, 22.082: chat-look.ts BACKGROUND_CHOICES and
// INK_CHOICES, drawn as metallic gradients like UnionRadio's gold and platinum).

// Quest 59: the last messages of each room seen in this visit, so reopening a chat shows them at once (memory only).
const recentRoomMessages = new Map<string, { messages: Message[]; hasMore: boolean }>();
const rememberRoomMessages = (room: string, messages: Message[], hasMore: boolean) => {
  recentRoomMessages.set(room, { messages: messages.slice(-50), hasMore: hasMore || messages.length > 50 });
};

const ROOM_COUNT = 7;
const MOTION_TAB = 6; // chatroom 7
const MOTION_TITLE_MAX = 24;
const MOTION_TEXT_MAX = 10_000;
const MESSAGE_MAX = 2000;
const GUEST_MESSAGE_MAX = 1000; // 22.083 (Salem): guests write up to half the usual length
// 22.083: these refusals put the message back in the box, to fix or send later.
const RESTORE_CODES = new Set(['too-fast', 'guest-wait', 'copy-paste', 'guest-link', 'guest-length', 'guest-picture', 'raid-locked', 'picture-gone']);

const MainUhubFeatureV001ForChatModal: React.FC<MainUhubFeatureV001ForChatModalProps> = (
   {
    isOpen,
    onClose,
    pageName,
    backgroundColor,
    modalNumber,
  }
) => {
const [activeTab, setActiveTab] = useState(0);
const [password, setPassword] = useState('');
const [isUnlocked, setIsUnlocked] = useState(false);
const [messages, setMessages] = useState<Message[]>([]);
const [isLoadingMessages, setIsLoadingMessages] = useState(true);
const [isLoadingUsers, setIsLoadingUsers] = useState(true);
// 22.082 (Salem D, G): earlier days, 50 at a time (oldest of the loaded ones first).
const [archivedMessages, setArchivedMessages] = useState<Message[]>([]);
const [showArchive, setShowArchive] = useState(false);
const [archiveBeforeId, setArchiveBeforeId] = useState<number | null>(null);
const [hasMoreArchives, setHasMoreArchives] = useState(false);
const [isLoadingArchive, setIsLoadingArchive] = useState(false);
const [hasMoreMessages, setHasMoreMessages] = useState(false);
const [isLoadingPreviousMessages, setIsLoadingPreviousMessages] = useState(false);
const [newMessage, setNewMessage] = useState('');
const [chatNotice, setChatNotice] = useState('');
// Salem 2026-12-30: 3 messages a minute, then a one-minute wait (the server counts; this only shows it). A refused message goes back in the box.
const [sendWaitUntil, setSendWaitUntil] = useState(0);
const [clockTick, setClockTick] = useState(0);
const lastSentRef = useRef<{ content: string; replyTo: Message | null } | null>(null);
// 22.083: side threads (the thread opens in the right panel), the picture waiting to be sent, the personal-info question, guests' nudge,
// followed rooms, translations, raid locks and "sending…" while offline.
const [threadParent, setThreadParent] = useState<Message | null>(null);
const [threadMessages, setThreadMessages] = useState<Message[]>([]);
const [threadLoading, setThreadLoading] = useState(false);
const threadParentRef = useRef<Message | null>(null);
threadParentRef.current = threadParent;
const [threadText, setThreadText] = useState('');
const [pendingPicture, setPendingPicture] = useState<{ pictureId: number; url: string } | null>(null);
const [pictureBusy, setPictureBusy] = useState(false);
const pictureInputRef = useRef<HTMLInputElement>(null);
const [personalAsk, setPersonalAsk] = useState<string | null>(null);
const [guestNudge, setGuestNudge] = useState(false);
const [following, setFollowing] = useState<Set<string>>(new Set());
const [translations, setTranslations] = useState<Map<number, string>>(new Map());
const [raidLockedUntil, setRaidLockedUntil] = useState<string | null>(null);
const [outboxItems, setOutboxItems] = useState<OutboxItem[]>(() => outbox.all());
const deliveredRef = useRef(0); // my messages on their way: the light buzz when one comes back
const messageInputRef = useRef<HTMLInputElement>(null);
const [inviteOpen, setInviteOpen] = useState(false);
const [invites, setInvites] = useState<{ token: string; expiresAt: string; uses: number; link: string }[] | null>(null);
const [roomPrivate, setRoomPrivate] = useState(false);
useEffect(() => {
  if (sendWaitUntil <= Date.now()) return;
  const timer = window.setInterval(() => { setClockTick(t => t + 1); if (Date.now() >= sendWaitUntil) { window.clearInterval(timer); setChatNotice(''); } }, 1000);
  return () => window.clearInterval(timer);
}, [sendWaitUntil]);
const waitSeconds = Math.max(0, Math.ceil((sendWaitUntil - Date.now()) / 1000)) + clockTick * 0;
  const [users, setUsers] = useState<User[]>([]);
  const [isAnonymous, setIsAnonymous] = useState(false);
  // 22.025 (v3.6.01, Salem): people who post anonymously are not in Users Online; this counts them (and logged-out visitors) instead.
  const [anonymousCount, setAnonymousCount] = useState(0);
  const isAnonymousRef = useRef(false);
  // 22.082 (Salem I.3): text size, text colour, background colour, the A tools open or shut (kept in this browser).
  const [lookPrefs, setLookPrefs] = useState<ChatLookPrefs>(() => loadLookPrefs());
  // 22.084 (Salem): Easy font = OpenDyslexic, fetched only the first time this browser turns it on (its own small chunk).
  useEffect(() => {
    if (!lookPrefs.easyFont) return;
    void import('./open-dyslexic').then(m => m.loadOpenDyslexic()).catch(() => undefined);
  }, [lookPrefs.easyFont]);
  const updateLook = (change: Partial<ChatLookPrefs>) => setLookPrefs(current => { const next = { ...current, ...change }; saveLookPrefs(next); return next; });
  // 22.082 (Salem I.6): the page's title + background pictures, which picture of "Background image 1" shows, and colour vs pictures.
  const [look, setLook] = useState<ChatLook | null>(null);
  const [pictureIndex, setPictureIndex] = useState(0);
  const [picturesOn, setPicturesOn] = useState(true);
  const [walkingPictures, setWalkingPictures] = useState(false);
  // 22.082 (Salem H): "Make a Motion".
  const [motionMode, setMotionMode] = useState(false);
  const [motionTitle, setMotionTitle] = useState('');
  const [motionClock, setMotionClock] = useState<MotionClock | null>(null);
  const [motionsRefresh, setMotionsRefresh] = useState(0);
  const motionPendingRef = useRef(false);
  const [viewedUser, setViewedUser] = useState<any>(null);
  const [isProfileViewOpen, setProfileViewOpen] = useState(false);
  const [chatWidth, setChatWidth] = useState(70);
  const [isDraggingDivider, setIsDraggingDivider] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const { user } = useAuth();
  const userRef = useRef(user);
  userRef.current = user;
  // 13.044: messages from people this member blocked are hidden (names from /api/friends/blocked; refreshed after a block).
  const [blockedNames, setBlockedNames] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!user || !isOpen) { setBlockedNames(new Set()); return; }
    const load = () => fetch('/api/friends/blocked', { credentials: 'include' }).then(r => (r.ok ? r.json() : []))
      .then((list: { username: string }[]) => setBlockedNames(new Set(list.map(b => b.username)))).catch(() => {});
    void load();
    window.addEventListener(BLOCKS_CHANGED_EVENT, load);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, load);
  }, [user, isOpen]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

 // 21.005 (V3.06): the Chatroom 3 password is checked on the server now (uhub-api chatroom-lock.ts); it is no longer in this file.
 // ~~const correctPassword = 'uminion';~~ (removed)
 // 22.015 (Salem, 2026-12-16): each Sister Union page's Chatroom 3 can have its own password, so they are remembered per room.
 // ~~const chatroom3PasswordRef = useRef<string | null>(null);~~ (out of date)
 const chatroom3PasswordRef = useRef<Map<string, string>>(new Map()); // room → password, in memory only, so a reconnect can unlock again
 // 13.055: in chat #10 the 4th tab is "+ User Created Chatrooms": the list of member-made rooms, or the one you went into.
 const isUserRoomsTab = modalNumber === 10 && activeTab === 3;
 const [userRooms, setUserRooms] = useState<UserRoom[] | null>(null);
 const [activeUserRoom, setActiveUserRoom] = useState<UserRoom | null>(null);
 const [newRoomTitle, setNewRoomTitle] = useState('');
 const [roomNotice, setRoomNotice] = useState('');
 const [roomBans, setRoomBans] = useState<{ banId: number; userId: number | null; username: string | null }[] | null>(null); // 22.003: anonymous bans carry no userId
 const [replyTo, setReplyTo] = useState<Message | null>(null);
 const [shownHidden, setShownHidden] = useState<Set<number>>(new Set());
 const roomName = isUserRoomsTab ? (activeUserRoom ? `userroom-${activeUserRoom.id}` : '') : `${pageName}-chatroom-${activeTab + 1}`;
 const loadUserRooms = () => fetch('/api/chatrooms', { credentials: 'include' }).then(r => (r.ok ? r.json() : { rooms: [] }))
   .then((data: { rooms: UserRoom[] }) => setUserRooms(data.rooms)).catch(() => setUserRooms([]));
 useEffect(() => { if (isOpen && isUserRoomsTab && !activeUserRoom) void loadUserRooms(); }, [isOpen, isUserRoomsTab, activeUserRoom]);
 const makeRoom = async () => {
   setRoomNotice('');
   const response = await fetch('/api/chatrooms', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: newRoomTitle }) });
   const data = await response.json().catch(() => ({}));
   if (!response.ok) { setRoomNotice(data.error || 'The room could not be made.'); return; }
   setNewRoomTitle('');
   setActiveUserRoom({ id: data.id, title: data.title, creator: user?.username || '', isMine: true, bannedMe: false, online: 0 });
 };
 const banFromRoom = async (msg: Message) => {
   if (!activeUserRoom || !confirm(`Ban ${msg.username} from "${activeUserRoom.title}"? They will be taken out and can't come back in.`)) return;
   const response = await fetch(`/api/chatrooms/${activeUserRoom.id}/ban`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messageId: msg.id }) });
   const data = await response.json().catch(() => ({}));
   setChatNotice(data.message || data.error || (response.ok ? 'Banned.' : 'That did not work.'));
   if (roomBans) void loadRoomBans();
 };
 const loadRoomBans = () => activeUserRoom && fetch(`/api/chatrooms/${activeUserRoom.id}/bans`, { credentials: 'include' }).then(r => (r.ok ? r.json() : { bans: [] }))
   .then((data: { bans: { banId: number; userId: number | null; username: string | null }[] }) => setRoomBans(data.bans)).catch(() => setRoomBans([]));
 const unbanFromRoom = async (banId: number) => {
   if (!activeUserRoom) return;
   // 22.003 (Quest 30): let back in by the ban's own number, so an anonymous poster's account is never sent to the room's maker.
   await fetch(`/api/chatrooms/${activeUserRoom.id}/unban`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ banId }) });
   void loadRoomBans();
 };
 const voteMessage = (msg: Message, vote: 1 | -1) => {
   if (!user) { setChatNotice('Log in to like or dislike messages.'); return; }
   socketRef.current?.emit('voteMessage', { messageId: msg.id, vote });
 };

 const restrictedTabs = [1, 3, 4, 5, 6];

 // 22.082 (Salem I.6): the page's look from Admin Hub → 💬 Chatrooms; a new random picture of "Background image 1" each time the chat opens.
 useEffect(() => {
   if (!isOpen) return;
   let cancelled = false;
   const load = (fresh: boolean) => fetchChatLook(modalNumber, fresh).then(found => {
     if (cancelled) return;
     setLook(found);
     setPictureIndex(found?.bg1.length ? Math.floor(Math.random() * found.bg1.length) : 0);
   });
   void load(false);
   const changed = () => { void load(true); };
   window.addEventListener(CHAT_LOOKS_CHANGED, changed);
   return () => { cancelled = true; window.removeEventListener(CHAT_LOOKS_CHANGED, changed); };
 }, [isOpen, modalNumber]);
 useEffect(() => { setPicturesOn(true); setWalkingPictures(false); }, [modalNumber]);

  // Quest 59 (2026-12-12): chat messages appear fast when a chat is opened.
  // ~~Before: every open/tab switch waited for /api/auth/me, then opened a brand-new connection, then joined.~~ (out of date)
  // Now: ONE connection per open chat window (no auth wait; the login cookie travels with it), rooms are switched on that
  // connection, each room's last messages are remembered so reopening shows them at once, and an empty room stops the spinner.
  const roomRef = useRef(roomName);
  roomRef.current = roomName;

  useEffect(() => {
    if (!isOpen) return;
    // Old version (out of date, Quest 59): const authResponse = await fetch('/api/auth/me', ...) ran before connecting, only for a log line.
    const socket = io(
      process.env.NODE_ENV === 'production'
        ? window.location.origin
        : 'http://localhost:3001',
      {
        withCredentials: true,  // This sends cookies automatically
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        reconnectionAttempts: 5,
        // Quest 42 (2026-12-12): start with polling, then upgrade to a live WebSocket when the server path allows it
        transports: ['polling', 'websocket'], // (was polling-only in production, which kept a request open all the time)
        // upgrade: process.env.NODE_ENV !== 'production', (out of date, 2026-12-12: this switched the WebSocket upgrade OFF in every real build, so chat stayed on polling; Quest 42)
      }
    );
    socketRef.current = socket;

    // Joins the room on screen; also runs again after a reconnect.
    socket.on('connect', () => {
      console.log('[CHAT] Connected to socket server');
      if (isAnonymousRef.current) socket.emit('chatAnonymous', true); // 22.025: the new connection starts named
      // 21.005: after a reconnect the server has forgotten the Chatroom 3 unlock: send the remembered password first.
      const remembered = [...chatroom3PasswordRef.current];
      if (remembered.length) {
        let left = remembered.length;
        for (const [lockedRoom, password] of remembered) {
          socket.emit('unlockChatroom3', { password, room: lockedRoom }, () => {
            left -= 1;
            if (left === 0 && roomRef.current) socket.emit('joinRoom', roomRef.current);
          });
        }
        return;
      }
      if (roomRef.current) socket.emit('joinRoom', roomRef.current);
    });

    // 13.055: thumbs changed / your own vote / a message deleted at 30 net 👎 / you were banned from a member-made room.
    socket.on('messageVotes', (update: { id: number; upvotes: number; downvotes: number }) => {
      setMessages(current => current.map(m => (m.id === update.id ? { ...m, upvotes: update.upvotes, downvotes: update.downvotes } : m)));
      setThreadMessages(current => current.map(m => (m.id === update.id ? { ...m, upvotes: update.upvotes, downvotes: update.downvotes } : m))); // 22.083
    });
    socket.on('myMessageVote', (update: { id: number; myVote: number }) => {
      setMessages(current => current.map(m => (m.id === update.id ? { ...m, myVote: update.myVote } : m)));
      setThreadMessages(current => current.map(m => (m.id === update.id ? { ...m, myVote: update.myVote } : m))); // 22.083
    });
    socket.on('messageDeleted', (update: { id: number }) => {
      setMessages(current => current.filter(m => m.id !== update.id));
      recentRoomMessages.delete(roomRef.current);
    });
    socket.on('roomBanned', (info: { room: string; message: string }) => {
      if (info.room !== roomRef.current) return;
      setActiveUserRoom(null);
      setMessages([]);
      setRoomNotice(info.message);
    });
    // 22.083: thread counts, safe link previews, side threads, room rules (guests, raid locks), held messages, the guest nudge.
    socket.on('threadCount', (update: { id: number; count: number }) => {
      setMessages(current => current.map(m => (m.id === update.id ? { ...m, threadCount: update.count } : m)));
    });
    socket.on('messagePreview', (update: { id: number; preview: Message['preview'] }) => {
      setMessages(current => current.map(m => (m.id === update.id ? { ...m, preview: update.preview } : m)));
      setThreadMessages(current => current.map(m => (m.id === update.id ? { ...m, preview: update.preview } : m)));
    });
    socket.on('loadedThread', (payload: { parentId: number; parent: Message | null; messages: Message[]; gone?: boolean }) => {
      if (threadParentRef.current?.id !== payload.parentId) return;
      setThreadLoading(false);
      if (payload.parent) setThreadParent(current => (current ? { ...current, ...payload.parent, archived: current.archived } : current));
      setThreadMessages(payload.messages || []);
      if (payload.gone) setChatNotice('That thread moved into Earlier days.');
    });
    socket.on('roomRules', (rules: { room: string; raidLockedUntil: string | null }) => {
      if (rules.room === roomRef.current) setRaidLockedUntil(rules.raidLockedUntil);
    });
    socket.on('roomRaidLocked', (info: { room: string; until: string }) => {
      if (info.room === roomRef.current) setRaidLockedUntil(info.until);
    });
    socket.on('messageHeld', (info: { message: string }) => { deliveredRef.current = Math.max(0, deliveredRef.current - 1); setChatNotice(info.message); });
    socket.on('guestNudge', () => { if (!userRef.current) setGuestNudge(true); });

    // 22.082 (Salem H): someone made, approved or voted… the motion lists of this chatroom 7 load again.
    socket.on('motionsChanged', () => { setMotionsRefresh(n => n + 1); });

    socket.on('loadMessages', (payload: Message[] | { room?: string; messages: Message[]; hasMore: boolean }) => {
      const room = !Array.isArray(payload) && payload.room ? payload.room : roomRef.current;
      if (room !== roomRef.current) return; // an answer for a room we already left
      const loadedMessages = Array.isArray(payload) ? payload : payload.messages;
      const hasMore = !Array.isArray(payload) && payload.hasMore;
      rememberRoomMessages(room, loadedMessages, hasMore);
      setMessages(loadedMessages);
      setIsLoadingMessages(false); // also when the room has no messages yet today (Quest 59; the spinner used to stay forever)
      setHasMoreMessages(hasMore);
    });

          socket.on('loadedPreviousMessages', (payload: { room?: string; messages: Message[]; hasMore: boolean }) => {
            if (payload.room && payload.room !== roomRef.current) { setIsLoadingPreviousMessages(false); return; } // 22.082: another room's answer
            setMessages((current) => [...payload.messages, ...current]);
            setHasMoreMessages(payload.hasMore);
            setIsLoadingPreviousMessages(false);
          });

          socket.on('receiveMessage', (message: Message) => {
  // 22.083: my own message is back from the server: a light buzz on phones (the "delivered tap").
  if (deliveredRef.current > 0 && userRef.current && message.username === userRef.current.username) { deliveredRef.current -= 1; buzz(); }
  else if (deliveredRef.current > 0 && !userRef.current && message.is_anonymous) { deliveredRef.current -= 1; buzz(); }
  // 22.083: a side-thread reply shows only in its thread (open in the right panel), never in the room itself.
  if (message.threadParentId) {
    if (threadParentRef.current?.id === message.threadParentId) setThreadMessages(current => [...current, message]);
    return;
  }
  setMessages((prevMessages) => [...prevMessages, message]);
  rememberRoomMessages(roomRef.current, (recentRoomMessages.get(roomRef.current)?.messages || []).concat(message), recentRoomMessages.get(roomRef.current)?.hasMore ?? false);
  setIsLoadingMessages(false);
  // 22.082 (Salem H): my own motion arrived: the motion box empties and closes.
  if (message.motionNumber && motionPendingRef.current && message.username === userRef.current?.username) {
    motionPendingRef.current = false;
    setNewMessage('');
    setMotionTitle('');
    setMotionMode(false);
  }

  // Emit event to parent that chatroom has new messages
  // This will be caught by the parent profile modal
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('chatroomNewMessage', {
      detail: { chatroomNumber: modalNumber }
    }));
  }
});

socket.on('updateUserList', (userList: User[]) => {
  setUsers(userList);
  if (userList.length > 0) setIsLoadingUsers(false);
});
// 22.025: "Anonymous Ppl: N" for the room on screen (a room with only anonymous people has an empty name list, so stop the spinner here too).
socket.on('updateAnonymousCount', (info: { room: string; count: number }) => {
  if (info?.room !== roomRef.current) return;
  setAnonymousCount(Math.max(0, Number(info.count) || 0));
  setIsLoadingUsers(false);
});

// 22.082 (Salem C): the room's midnight passed: its messages moved into the archive. Load the new day (empty until someone writes).
socket.on('messagesCleared', (info?: { room?: string }) => {
  const room = info?.room || roomRef.current;
  recentRoomMessages.delete(room);
  if (room !== roomRef.current) return;
  setMessages([]);
  setHasMoreMessages(false);
  setShowArchive(false);
  setArchivedMessages([]);
  setArchiveBeforeId(null);
  if (roomRef.current) socket.emit('joinRoom', roomRef.current);
  console.log('[CHAT] A new day began in this room');
});

socket.on('loadedArchivedMessages', (batch: { room?: string; messages: Message[]; hasMore: boolean; nextBeforeId: number | null; first?: boolean }) => {
  setIsLoadingArchive(false);
  if (batch.room && batch.room !== roomRef.current) return;
  setArchivedMessages(current => (batch.first ? batch.messages : [...batch.messages, ...current]));
  setHasMoreArchives(batch.hasMore);
  setArchiveBeforeId(batch.nextBeforeId);
});

socket.on('error', (error: any) => {
  console.error('[CHAT] Socket error:', error);
  // 13.044: the server now refuses some things (logged-in-only rooms for guests, too-long messages, talking bans): say why.
  if (error?.message) setChatNotice(String(error.message));
  if (error?.code === 'motion-refused') motionPendingRef.current = false; // 22.082: the motion stays in its box, to fix and send again
  if (RESTORE_CODES.has(error?.code)) { // ~~only 'too-fast'~~ (22.083: + the guests' and copy-paste refusals)
    motionPendingRef.current = false;
    deliveredRef.current = Math.max(0, deliveredRef.current - 1);
    if (['too-fast', 'guest-wait', 'copy-paste'].includes(error.code)) setSendWaitUntil(Date.now() + Math.max(1000, Number(error.waitMs) || 60_000));
    if (error.code === 'raid-locked' && error.until) setRaidLockedUntil(String(error.until));
    const last = lastSentRef.current;
    if (last) { setNewMessage(current => current || last.content); setReplyTo(current => current || last.replyTo); lastSentRef.current = null; }
  }
});

// ~~chatroomUnreadNotification (a note to every visitor on every message)~~ (out of date, 22.082: the uHub window watches the dots itself)

    return () => {
      if (roomRef.current) socket.emit('leaveRoom', roomRef.current);
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [isOpen]);

  // Switching rooms (tabs) reuses the open connection. Remembered messages show at once; the fresh ones replace them.
  useEffect(() => {
    if (!isOpen || !roomName) return; // 13.055: the member-made rooms list has no room of its own
    setReplyTo(null);
    // 22.083: each room has its own thread, translations, raid lock note and kept draft.
    setThreadParent(null); setThreadMessages([]); setTranslations(new Map()); setRaidLockedUntil(null); setPersonalAsk(null);
    setNewMessage(current => peekSharedText() ? current : drafts.get(roomName));
    setShowArchive(false); // 22.082: each room has its own earlier days
    setArchivedMessages([]);
    setArchiveBeforeId(null);
    const remembered = recentRoomMessages.get(roomName);
    if (remembered) {
      setMessages(remembered.messages);
      setHasMoreMessages(remembered.hasMore);
      setIsLoadingMessages(false);
    } else {
      setIsLoadingMessages(true);
    }
    setIsLoadingUsers(true);
    const socket = socketRef.current;
    // 21.005: Chatroom 3 is joined only after the server accepted its password (handlePasswordSubmit).
    const lockedRoom = /-chatroom-3$/.test(roomName) && !chatroom3PasswordRef.current.has(roomName);
    if (/-chatroom-3$/.test(roomName)) setIsUnlocked(chatroom3PasswordRef.current.has(roomName)); // 22.015: another page's room 3 asks again
    if (socket?.connected && !lockedRoom) socket.emit('joinRoom', roomName);
    return () => {
      if (socketRef.current?.connected) socketRef.current.emit('leaveRoom', roomName);
    };
  }, [isOpen, roomName]);

 useEffect(() => {
   if (!showArchive) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
 }, [messages, showArchive]);

 const handleTabClick = (index: number) => {
   if (restrictedTabs.includes(index) && !user) {
     alert('You must be logged in to access this chatroom.');
     return;
   }
   openTab(index);
 };
 // 22.053: the tab switch itself (a shared link uses it too, also for a room that needs a login: the room then shows its log-in note).
 const openTab = (index: number) => {
   // Quest 59: leaving/joining and the loading state are handled by the room effect (remembered messages show at once).
   const nextRoom = `${pageName}-chatroom-${index + 1}`;
   setActiveTab(index);
   setMessages(recentRoomMessages.get(nextRoom)?.messages || []);
   setIsLoadingMessages(!recentRoomMessages.has(nextRoom)); // no "No messages yet" flash before the new room answers
   setUsers([]);
   setPassword('');
   if (index !== 2) {
     setIsUnlocked(false);
   }
   setActiveUserRoom(null); // 13.055
   setRoomBans(null);
   if (index !== MOTION_TAB) { setMotionMode(false); setMotionClock(null); } // 22.082: motions live in chatroom 7 only
 };

 // 22.053 (Salem): a shared chatroom link (?uhubchat=<page>-<room> or u<member room id>) opens this window on that exact room.
 // Chatroom 3 still asks its password; a room that needs a login shows "You must be logged in…"; a removed member room says so.
 useEffect(() => {
   const chat = peekSharedChat();
   if (!isOpen || !chat || chat.page !== modalNumber) return;
   clearSharedChat();
   if (!('userRoomId' in chat)) { if (chat.room - 1 !== activeTab) openTab(chat.room - 1); return; }
   openTab(3); // page 10's "+ User Created Chatrooms" tab
   const wanted = chat.userRoomId;
   fetch(`/api/chatrooms/${wanted}`, { credentials: 'include' })
     .then(async response => ({ ok: response.ok, body: await response.json().catch(() => ({})) }))
     .then(({ ok, body }) => {
       if (!ok || !body.room) { setRoomNotice(body.error || 'That chat room could not be opened.'); return; }
       if (body.room.bannedMe) { setRoomNotice('You were banned from that chat room.'); return; }
       setRoomNotice('');
       setActiveUserRoom(body.room);
     })
     .catch(() => setRoomNotice('That chat room could not be opened just now.'));
 }, [isOpen, modalNumber]); // eslint-disable-line react-hooks/exhaustive-deps
 // 22.053: the room on screen, for its Share button (none while the member-made room list is showing).
 const sharedChatOfRoom: SharedChat | null = isUserRoomsTab
   ? (activeUserRoom ? { page: 10, userRoomId: activeUserRoom.id } : null)
   : { page: modalNumber, room: activeTab + 1 };
 const shareThisRoom = async () => {
   const title = isUserRoomsTab && activeUserRoom ? `${activeUserRoom.title} (Uminion chat room)` : `${pageName} Chatroom ${activeTab + 1}`;
   const text = shareResultText(await shareChat(sharedChatOfRoom, title));
   if (text) setChatNotice(text);
 };

 const handlePasswordSubmit = () => {
   const socket = socketRef.current;
   const tried = password;
   setPassword('');
   if (!socket?.connected) { alert('Not connected yet. Try again in a moment.'); return; }
   const lockedRoom = roomRef.current || '';
   socket.emit('unlockChatroom3', { password: tried, room: lockedRoom }, (answer: { ok: boolean; error?: string }) => {
     if (answer?.ok) {
       chatroom3PasswordRef.current.set(lockedRoom, tried);
       setIsUnlocked(true);
       if (roomRef.current) socket.emit('joinRoom', roomRef.current);
     } else {
       alert(answer?.error || 'Incorrect password');
     }
   });
 };

 // 22.082 (Salem H): "Make a Motion" is pressable only in chatroom 7 (not on page #10), logged in, not anonymous, 12:01am on the 25th → end of the 30th (Salem 2026-12-30;
  // ~~to 11:59pm on the 31st~~) of months with a 31st (the server says when: motionClock). Every other room shows it greyed out.
 const motionRoom = modalNumber !== 10 && activeTab === MOTION_TAB;
 const motionBlockedBecause = !motionRoom ? 'Motions are made in chatroom 7.'
   : !user ? 'Log in to make a motion.'
   : isAnonymous ? 'Motions are only for members who are not posting anonymously.'
   : !motionClock ? 'Checking the motion calendar…'
   : !motionClock.makeOpen ? 'Motions can be made from 12:01am on the 25th until the 30th ends, in months that have a 31st. Voting is on the 31st.'
   : '';
 useEffect(() => { if (motionBlockedBecause && motionMode && !motionPendingRef.current) setMotionMode(false); }, [motionBlockedBecause, motionMode]);
 const handleClock = useCallback((clock: MotionClock | null) => setMotionClock(clock), []);

 // 22.083: a message to send (the room's box or the thread's box) goes through the same checks: guests' rules, the personal-info question,
 // and "sending…" while there is no connection.
 const sendNow = (payload: { content: string; replyToId?: number; threadParentId?: number; pictureId?: number }) => {
   const socket = socketRef.current;
   if (!socket?.connected || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
     if (payload.pictureId) { setChatNotice('No connection: the picture goes once you are back online. Try again then.'); return false; }
     const item = outbox.add({ room: roomName, content: payload.content, isAnonymous, ...(payload.replyToId ? { replyToId: payload.replyToId } : {}),
       ...(payload.threadParentId ? { threadParentId: payload.threadParentId } : {}) });
     setOutboxItems(outbox.all());
     setChatNotice('No connection right now: your message shows as "sending…" and goes out when you are back online.');
     return !!item;
   }
   deliveredRef.current += 1;
   socket.emit('sendMessage', { room: roomName, isAnonymous, ...payload });
   return true;
 };
 const handleSendMessage = (confirmed = false) => {
   if ((!newMessage.trim() && !pendingPicture) || !socketRef.current || !roomName) return;
   if (sendWaitUntil > Date.now()) { setChatNotice(`You can send 3 messages a minute. Please wait ${waitSeconds} second${waitSeconds === 1 ? '' : 's'}.`); return; }
   if (motionMode) {
     const title = motionTitle.replace(/\s+/g, ' ').trim();
     if (!title) { setChatNotice('Give your motion a title (up to 24 characters) first.'); return; }
     motionPendingRef.current = true;
     socketRef.current.emit('sendMessage', { room: roomName, content: newMessage, isAnonymous: false, motion: { title } });
     return; // the box empties when the motion comes back from the server (receiveMessage)
   }
   const content = newMessage.trim() || '📷';
   if (!user) { // 22.083 (Salem): guests: half the length, no links (the server checks again)
     if (content.length > GUEST_MESSAGE_MAX) { setChatNotice(`Guests can write up to ${GUEST_MESSAGE_MAX.toLocaleString('en-US')} characters. Log in for 2,000.`); return; }
     if (hasLinkText(content)) { setChatNotice('Guests cannot post links. Log in or sign up to share a link.'); return; }
   }
   // 22.083 (Salem): "This is public, send anyway?" before a message that looks like a phone number, an email or a home address.
   const personal = confirmed ? null : looksPersonal(content);
   if (personal) { setPersonalAsk(personal); return; }
   setPersonalAsk(null);
   lastSentRef.current = { content: newMessage, replyTo };
   const sent = sendNow({ content, ...(replyTo ? { replyToId: replyTo.id } : {}), ...(pendingPicture ? { pictureId: pendingPicture.pictureId } : {}) });
   if (!sent) return;
   setNewMessage('');
   drafts.set(roomName, '');
   setReplyTo(null);
   setPendingPicture(null);
 };
 // 22.083: the draft keeper (each room's unsent text stays in this browser for 7 days).
 useEffect(() => { if (roomName && !motionMode) { const t = window.setTimeout(() => drafts.set(roomName, newMessage), 400); return () => window.clearTimeout(t); } return undefined; }, [newMessage, roomName, motionMode]);
 // 22.083: what was shared from the phone's share menu waits in the box of the first chat room opened.
 useEffect(() => {
   if (!isOpen) return;
   const shared = peekSharedText();
   if (!shared) return;
   clearSharedText();
   setNewMessage(shared);
   setChatNotice('Shared from your phone: pick the room, then press Send.');
 }, [isOpen]);
 // 22.083: "sending…": messages typed with no connection go out once it is back (3 a minute, like any message).
 const flushOutbox = useCallback(() => {
   const socket = socketRef.current;
   if (!socket?.connected || navigator.onLine === false) return;
   const waiting = outbox.all();
   for (const item of waiting.slice(0, 3)) {
     outbox.remove(item.id);
     deliveredRef.current += 1;
     socket.emit('sendMessage', { room: item.room, content: item.content, isAnonymous: item.isAnonymous,
       ...(item.replyToId ? { replyToId: item.replyToId } : {}), ...(item.threadParentId ? { threadParentId: item.threadParentId } : {}) });
   }
   setOutboxItems(outbox.all());
 }, []);
 useEffect(() => {
   if (!isOpen) return;
   const online = () => flushOutbox();
   window.addEventListener('online', online);
   const timer = window.setInterval(() => { if (outbox.all().length) flushOutbox(); }, 65_000);
   const first = window.setTimeout(() => flushOutbox(), 1500);
   return () => { window.removeEventListener('online', online); window.clearInterval(timer); window.clearTimeout(first); };
 }, [isOpen, flushOutbox]);

 // 22.083 (Salem): side threads. "3 replies" (or "Reply in thread") opens the thread in the right panel; today's from the room, an earlier
 // day's from the archive (it moved there with its message at midnight).
 const openThread = (msg: Message) => {
   setThreadParent(msg);
   setThreadMessages([]);
   setThreadLoading(true);
   setThreadText('');
   socketRef.current?.emit('loadThread', { room: roomName, parentId: msg.id, ...(msg.archived || msg.archiveId ? { archived: true } : {}) });
 };
 const sendThreadReply = () => {
   const text = threadText.trim();
   if (!text || !threadParent || threadParent.archived || threadParent.archiveId) return;
   if (sendWaitUntil > Date.now()) { setChatNotice(`You can send 3 messages a minute. Please wait ${waitSeconds} seconds.`); return; }
   if (!user && hasLinkText(text)) { setChatNotice('Guests cannot post links. Log in or sign up to share a link.'); return; }
   if (looksPersonal(text) && !window.confirm('This is public, send anyway?')) return;
   if (sendNow({ content: text, threadParentId: threadParent.id })) setThreadText('');
 };

 // 22.083 (Salem): one picture per message (members only): checked and re-saved by the server like TheGardenBux comments (15 MB).
 const choosePicture = async (file: File | undefined) => {
   if (!file) return;
   if (!user) { setChatNotice('Log in to share pictures in the chat rooms.'); return; }
   if (file.size > 15 * 1024 * 1024) { setChatNotice('Pictures can be up to 15 MB.'); return; }
   setPictureBusy(true);
   try {
     const form = new FormData();
     form.append('picture', file);
     const response = await fetch('/api/chat/picture', { method: 'POST', credentials: 'include', body: form });
     const data = await response.json().catch(() => ({}));
     if (!response.ok) { setChatNotice(data.error || 'The picture could not be added.'); return; }
     setPendingPicture({ pictureId: data.pictureId, url: data.url });
   } catch { setChatNotice('The picture could not be added just now.'); } finally {
     setPictureBusy(false);
     if (pictureInputRef.current) pictureInputRef.current.value = '';
   }
 };

 // 22.083 (Salem): follow a room: a short note ("12 new messages in #28 Sports, Chatroom 1") at most once an hour while it is busy.
 useEffect(() => {
   if (!isOpen || !user) { setFollowing(new Set()); return; }
   fetch('/api/chat/follows', { credentials: 'include' }).then(r => (r.ok ? r.json() : { rooms: [] }))
     .then((data: { rooms: string[] }) => setFollowing(new Set(data.rooms))).catch(() => {});
 }, [isOpen, user]);
 const toggleFollow = async () => {
   if (!user || !roomName) return;
   const on = !following.has(roomName);
   const response = await fetch('/api/chat/follows', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room: roomName, follow: on }) });
   const data = await response.json().catch(() => ({}));
   if (!response.ok) { setChatNotice(data.error || 'That did not work.'); return; }
   setFollowing(current => { const next = new Set(current); if (data.following) next.add(roomName); else next.delete(roomName); return next; });
   setChatNotice(data.following ? 'Following: you get a short note (phone or umiMail) when this room is busy and you are away.' : 'You no longer follow this room.');
 };

 // 22.083 (Salem): Translate in A. Chrome's built-in translator when the browser has it; otherwise the browser's own Translate button.
 const translateRoom = async () => {
   if (translations.size) { setTranslations(new Map()); return; }
   const shown = messages.filter(m => !m.system).slice(-50);
   const result = await translateMessages(shown.map(m => m.content));
   if (!result) { setChatNotice(TRANSLATE_HELP); return; }
   setTranslations(new Map(shown.map((m, i) => [m.id, result[i]])));
 };

 // 22.083 (Salem): invite links for a member-made room (its maker): 1 hour, 1 day or 7 days; making one turns the room invite-only.
 const loadInvites = () => activeUserRoom && fetch(`/api/chatrooms/${activeUserRoom.id}/invites`, { credentials: 'include' }).then(r => (r.ok ? r.json() : { invites: [] }))
   .then((data: { invites: { token: string; expiresAt: string; uses: number; link: string }[]; private?: boolean }) => { setInvites(data.invites); setRoomPrivate(!!data.private); }).catch(() => setInvites([]));
 const makeInvite = async (hours: number) => {
   if (!activeUserRoom) return;
   const response = await fetch(`/api/chatrooms/${activeUserRoom.id}/invites`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hours }) });
   const data = await response.json().catch(() => ({}));
   if (!response.ok) { setChatNotice(data.error || 'The link could not be made.'); return; }
   const link = `${window.location.origin}${data.link}`;
   try { await navigator.clipboard.writeText(link); setChatNotice('Invite link copied. It works until ' + new Date(data.expiresAt).toLocaleString() + '.'); } catch { setChatNotice(`Invite link: ${link}`); }
   void loadInvites();
 };
 const endInvite = async (token: string) => {
   await fetch(`/api/chatrooms/invites/${encodeURIComponent(token)}/revoke`, { method: 'POST', credentials: 'include' });
   void loadInvites();
 };
 const setPrivate = async (on: boolean) => {
   if (!activeUserRoom) return;
   await fetch(`/api/chatrooms/${activeUserRoom.id}/private`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ private: on }) });
   setRoomPrivate(on);
 };

 // 22.082 (Salem I.2): ~~25 options shown 7 at a time with < and > arrows~~ (out of date). Option 1 is "Make a Motion", option 2
 // "Post Anonymously?"; options 3–25 wait in the "More options" menu, disabled for now.
 const moreOptions = Array.from({ length: 23 }, (_, i) => `Modal${String(modalNumber).padStart(3, '0')}Option${String(i + 3).padStart(3, '0')}`);

 const toggleAnonymous = () => {
   if (!user) {
     alert("You must be logged in to choose to post anonymously.");
     return;
   }
   setIsAnonymous(prev => !prev);
 };
 // 22.025: tell the server when "Post Anonymously?" changes, so Users Online and "Anonymous Ppl" are right for everyone in the room.
 useEffect(() => {
   isAnonymousRef.current = isAnonymous;
   if (socketRef.current?.connected) socketRef.current.emit('chatAnonymous', isAnonymous);
 }, [isAnonymous]);

 const isChatDisabled = (activeTab === 2 && !isUnlocked) || (restrictedTabs.includes(activeTab) && !user) || (isUserRoomsTab && !activeUserRoom);

const getChatroomDescription = (tabIndex: number): { title: string; access: string } | null => {
  // For Hub #10, only show descriptions for chatrooms 1-3 (indices 0-2)
  if (modalNumber === 10 && tabIndex > 2) {
    return null;
  }

  const descriptions: Record<number, { title: string; access: string }> = {
    0: { title: 'CH 1', access: 'All Topics & All Welcome (Logged-in & not-Logged-in)' },
    1: { title: 'CH 2', access: 'All Topics & Only Logged-in Users Welcome' },
    2: { title: 'CH 3', access: 'Only That \"Sister Union\"\\s Members allowed in (Password protected)' },
    3: { title: 'CH 4', access: 'All Topics & Only Logged-in Users Welcome' },
    4: { title: 'CH 5', access: 'All Topics & Only Logged-in Users Welcome' },
    5: { title: 'CH 6', access: 'All Topics & Only Logged-in Users Welcome' },
    // 22.082 (Salem H): ~~'Event Info/Updates & Where to go to Vote (on how the Union should move forward (Coming Soon))'~~ (out of date)
    6: { title: 'CH 7', access: 'Motions & Votes (Logged-in only): make up to 3 motions from the 25th to the 30th, two members approve each, everyone votes on the 31st (months with a 31st).' },
  };
  return descriptions[tabIndex] || { title: `CH ${tabIndex + 1}`, access: 'Standard chatroom' };
};

const getChatTabs = () => {
  let tabs = [...Array(ROOM_COUNT)].map((_, i) => ({
    label: `Chatroom ${i + 1}`,
    isProtected: i === 2,
    isLoginRequired: restrictedTabs.includes(i),
  }));

  if (modalNumber === 10) {
    tabs = tabs.slice(0, 3);
    tabs.push({ label: '+ User Created Chatrooms:>', isProtected: false, isLoginRequired: true });
  }
  return tabs;
};
// 22.082 (Salem I.5): the arrows go round the 7 rooms ("till the cycle repeats over and over"). A room that needs a login opens on its
// log-in note for a logged-out visitor (so the circle never jumps over rooms); a click in the ☰ menu asks to log in first, like the tabs did.
const stepRoom = (direction: 1 | -1) => openTab((activeTab + direction + ROOM_COUNT) % ROOM_COUNT);
const [roomMenuOpen, setRoomMenuOpen] = useState(false);
const [moreOpen, setMoreOpen] = useState(false);
// 22.083 (Salem, A option "keys"): on computers, Alt+← / Alt+→ change rooms, Esc closes a thread (then the window), / jumps to the box.
useEffect(() => {
  if (!isOpen || !lookPrefs.keys) return;
  const onKey = (event: KeyboardEvent) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((event.target as HTMLElement)?.tagName || '') || (event.target as HTMLElement)?.isContentEditable;
    if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight') && modalNumber !== 10) { event.preventDefault(); stepRoom(event.key === 'ArrowLeft' ? -1 : 1); return; }
    if (event.key === 'Escape' && threadParentRef.current) { event.preventDefault(); event.stopPropagation(); setThreadParent(null); return; }
    if (event.key === '/' && !typing) { event.preventDefault(); messageInputRef.current?.focus(); }
  };
  window.addEventListener('keydown', onKey, true);
  return () => window.removeEventListener('keydown', onKey, true);
}, [isOpen, lookPrefs.keys, modalNumber, activeTab]); // eslint-disable-line react-hooks/exhaustive-deps
// 22.083 (Salem): on phones, swipe left/right on the messages to change rooms (like < >), and pull down at the top for earlier messages.
const touchRef = useRef<{ x: number; y: number; top: boolean } | null>(null);
const onChatTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
  const t = event.touches[0];
  touchRef.current = { x: t.clientX, y: t.clientY, top: event.currentTarget.scrollTop <= 0 };
};
const onChatTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
  const start = touchRef.current;
  touchRef.current = null;
  if (!start) return;
  const t = event.changedTouches[0];
  const dx = t.clientX - start.x;
  const dy = t.clientY - start.y;
  if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy) && modalNumber !== 10 && !threadParentRef.current) { stepRoom(dx < 0 ? 1 : -1); return; }
  if (start.top && dy > 80 && Math.abs(dy) > 2 * Math.abs(dx) && hasMoreMessages && !isLoadingPreviousMessages && !showArchive) loadPreviousMessages();
};
// 22.083 (Salem): tablets in landscape: the room list on the left, the chat on the right.
const [tabletSplit, setTabletSplit] = useState(false);
useEffect(() => {
  if (typeof window === 'undefined' || !window.matchMedia) return;
  const query = window.matchMedia('(min-width: 768px) and (max-width: 1366px) and (orientation: landscape) and (pointer: coarse)');
  const update = () => setTabletSplit(query.matches);
  update();
  query.addEventListener?.('change', update);
  return () => query.removeEventListener?.('change', update);
}, []);
const splitRooms = tabletSplit && modalNumber !== 10;

 // 22.082 (Salem I.3): T steps through the metallic text colours, the palette through the metallic backgrounds (and shows colour instead of
 // pictures), B through the pictures of "Background image 1".
 const changeFontColor = () => updateLook({ ink: (lookPrefs.ink + 1) % INK_CHOICES.length });
 const changeBackgroundColor = () => {
   updateLook({ background: lookPrefs.background === null ? 0 : (lookPrefs.background + 1) % BACKGROUND_CHOICES.length });
   setPicturesOn(false);
   setWalkingPictures(false);
 };
 const pictureList = look?.bg1 || [];
 const nextPicture = () => {
   if (!pictureList.length) { setChatNotice('This chat has no background pictures yet.'); return; }
   setPicturesOn(true);
   setWalkingPictures(true);
   setPictureIndex(index => (walkingPictures || !picturesOn ? (index + 1) % pictureList.length : index));
 };

const handleViewProfile = (username: string) => {
  // Don't open profile for anonymous users
  if (username.startsWith('Anonymous')) {
    return; // Anonymous users don't have profiles
  }

  // For logged-in users, we need to fetch their user ID from the backend
  // Since we only have username from the chatroom, fetch user data
  fetch(`/api/users/by-username/${encodeURIComponent(username)}`, {
    credentials: 'include',
  })
    .then(res => {
      if (!res.ok) {
        console.error(`[CHAT] User ${username} not found`);
        alert(`Could not find user profile for ${username}`);
        return null;
      }
      return res.json();
    })
    .then(userData => {
      if (userData) {
        setViewedUser({
          id: userData.id,
          username: userData.username,
          profile_image_url: userData.profile_image_url,
          cover_photo_url: userData.cover_photo_url || null,
        });
        setProfileViewOpen(true);
        console.log(`[CHAT] Opening profile for user: ${username} (ID: ${userData.id})`);
      }
    })
    .catch(error => {
      console.error('[CHAT] Error fetching user data:', error);
      alert(`Error loading profile for ${username}`);
    });
};

  const handleDividerMouseDown = () => {
    setIsDraggingDivider(true);
  };

  // 22.082 (Salem D, G): "Earlier days" opens the archive at its newest 50; "Older messages" brings the next 50 back. Nothing else loads.
  const openArchive = () => {
    setShowArchive(true);
    setArchivedMessages([]);
    setArchiveBeforeId(null);
    loadMoreArchives(null);
  };
  const closeArchive = () => {
    setShowArchive(false);
    setArchivedMessages([]);
    setArchiveBeforeId(null);
  };
  const loadMoreArchives = (beforeId: number | null) => {
    if (!socketRef.current || !roomName) return;
    setIsLoadingArchive(true);
    socketRef.current.emit('loadArchivedMessages', { room: roomName, ...(beforeId ? { beforeId } : {}) });
  };

  const loadPreviousMessages = () => {
    if (!socketRef.current || !messages.length) return;
    setIsLoadingPreviousMessages(true);
    socketRef.current.emit('loadPreviousMessages', { room: roomName, beforeId: messages[0].id });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingDivider) return;
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const newChat = ((e.clientX - rect.left) / rect.width) * 100;
      if (newChat > 30 && newChat < 85) {
        setChatWidth(newChat);
      }
    };

    const handleMouseUp = () => {
      setIsDraggingDivider(false);
    };

    if (isDraggingDivider) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingDivider]);

 const isMobile = window.innerWidth < 768;

// Format timestamp to readable date and time
const formatMessageTime = (isoString: string): string => {
  try {
    const date = new Date(isoString);
    const options: Intl.DateTimeFormatOptions = {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    };
    return date.toLocaleDateString('en-US', options);
  } catch (error) {
    console.error('Error formatting timestamp:', error);
    return 'Invalid date';
  }
};
const dayLabel = (day: string | null | undefined) => {
  if (!day) return 'An earlier day';
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};

  // ---------- 22.082 (Salem I.3, I.6): colours, text size and the background pictures ----------
  const ink = metallicInk(INK_CHOICES[lookPrefs.ink].h, INK_CHOICES[lookPrefs.ink].s);
  void backgroundColor; // the page's colour now comes from its number (pageBackground), drawn as a metallic gradient
  const colourBackground = lookPrefs.background === null ? pageBackground(modalNumber)
    : metallicBackground(BACKGROUND_CHOICES[lookPrefs.background].h, BACKGROUND_CHOICES[lookPrefs.background].s);
  const scrim = 'linear-gradient(rgba(0,0,0,0.38), rgba(0,0,0,0.38))'; // a light shade over pictures, so writing stays readable
  const picturesOnNow = picturesOn && !lookPrefs.lowData && !lookPrefs.contrast; // 22.083: low data / high contrast = no pictures
  const picture1 = picturesOnNow && pictureList.length ? pictureList[pictureIndex % pictureList.length] : '';
  const layer = (url: string) => (url ? `${scrim}, ${cssUrl(pictureAsset(url) || url)} center / cover no-repeat` : undefined);
  // B always draws the messages and the right panel as one picture (Salem: "treating right panel (3) and (1) as one merged image").
  const merge = !look ? 'none' : walkingPictures && look.merge === 'none' ? '1and3' : look.merge;
  const areaPictures = {
    whole: merge === 'all' ? layer(picture1) : undefined,
    header: merge !== 'all' && picturesOnNow ? layer(look?.bg2 || '') : undefined,
    body: merge === '1and3' ? layer(picture1) : undefined,
    chat: merge === 'none' ? layer(picture1) : undefined,
    panel: merge === 'none' && picturesOnNow ? layer(look?.bg3 || '') : undefined,
    footer: merge !== 'all' && picturesOnNow ? layer(look?.bg4 || '') : undefined,
  };
  const pageTitle = (look?.roomTitles?.[String(activeTab + 1)] && !isUserRoomsTab ? look.roomTitles[String(activeTab + 1)] : '') || look?.title || `${pageName} Chat`;
  const inkStyle = {
    '--uhub-chat-ink': ink,
    '--uhub-chat-ink-anon': ANONYMOUS_INK,
    '--uhub-chat-scale': String(lookPrefs.scale),
  } as React.CSSProperties;
  // 22.083 (Salem): each room's own purpose line from Admin Hub → 💬 Chatrooms (blank = the built-in one), plus who may come in.
  const builtInDescription = getChatroomDescription(activeTab);
  const ownPurpose = !isUserRoomsTab ? look?.roomDescriptions?.[String(activeTab + 1)] : '';
  const description = builtInDescription && ownPurpose ? { ...builtInDescription, access: ownPurpose, rule: builtInDescription.access } as { title: string; access: string; rule?: string } : builtInDescription as ({ title: string; access: string; rule?: string } | null);
  const tabs = getChatTabs();
  const lookButton = 'h-8 min-w-8 rounded border border-white/30 bg-black/30 px-2 text-xs font-bold text-white hover:bg-white/15';

  return (
    <>
       <Dialog open={isOpen} onOpenChange={onClose}>
          <DialogContent
            className={`${isMobile ? 'w-[95vw] h-[85vh]' : 'w-[95vw] h-[85vh]'} uhub-chat-modal flex flex-col p-0 text-white`}
            style={{ background: lookPrefs.contrast ? '#000' : areaPictures.whole ? `${areaPictures.whole}, ${colourBackground}` : colourBackground, ...inkStyle }}
            data-chat-page={modalNumber} data-chat-merge={merge} translate="yes"
            data-chat-easy-font={lookPrefs.easyFont ? '1' : undefined} data-chat-contrast={lookPrefs.contrast ? '1' : undefined}
            data-chat-big-taps={lookPrefs.bigTaps ? '1' : undefined} data-chat-low-data={lookPrefs.lowData ? '1' : undefined}
          >
          <DialogHeader className="p-4 border-b border-white/20 flex-row justify-between items-center flex-shrink-0" style={{ background: areaPictures.header }} data-chat-area="2">
            {/* 22.082 (Salem I.6): the title from Admin Hub → 💬 Chatrooms. (Salem I.1) ~~T and palette at the top right~~ (out of date: bottom left). */}
            <DialogTitle className="uhub-chat-ink pr-8" data-chat-title>{pageTitle}</DialogTitle>
          </DialogHeader>
          <div className="flex-grow flex flex-col overflow-hidden">
            {/* 22.082 (Salem I.5): only page #10 keeps the tab row ("keep lightPurpleCircled-Section for chatroom 10 as is"). */}
            {modalNumber === 10 && <div className="overflow-x-auto flex border-b border-white/20 flex-shrink-0">
              {tabs.map((tab, i) => (
                <Button
                  key={i}
                  variant="ghost"
                  // 13.056 (Salem PP): the site's own colours (the chosen room orange, the others clear); they showed browser grey.
                  className={`rounded-none flex-shrink-0 ${activeTab === i ? 'uhub-orange-shine bg-orange-600 text-black hover:bg-orange-500 hover:text-black' : 'text-white'}`}
                  aria-pressed={activeTab === i}
                  onClick={() => handleTabClick(i)}
                  disabled={tab.isLoginRequired && !user}
                >
                  {tab.label} {tab.isProtected ? ' (P)' : ''}
                </Button>
              ))}
            </div>}

            <div className="flex-grow flex overflow-hidden" ref={containerRef} style={{ background: areaPictures.body }} data-chat-body>
              {/* 22.083 (Salem): tablets in landscape: the room list on the left. */}
              {splitRooms && <nav className="w-36 flex-shrink-0 overflow-y-auto border-r border-white/20 p-2" aria-label="Chatrooms" data-chat-split-rooms>
                {tabs.map((tab, i) => (
                  <button key={i} type="button" onClick={() => handleTabClick(i)} aria-current={activeTab === i ? 'true' : undefined}
                    className={`mb-1 block w-full rounded px-2 py-2 text-left text-sm ${activeTab === i ? 'uhub-orange-shine bg-orange-600 text-black' : 'bg-black/25 text-white hover:bg-white/10'} ${tab.isLoginRequired && !user ? 'opacity-50' : ''}`}>
                    {look?.roomTitles?.[String(i + 1)] || tab.label}{tab.isProtected ? ' 🔒' : ''}</button>
                ))}
              </nav>}
              <div className="overflow-y-auto p-4" style={{ width: splitRooms ? `calc(${chatWidth}% - 9rem)` : `${chatWidth}%`, background: areaPictures.chat }} data-chat-area="1"
                onTouchStart={onChatTouchStart} onTouchEnd={onChatTouchEnd}>
                {isUserRoomsTab && !activeUserRoom && user ? (
  <div className="space-y-3" data-user-rooms>
    {/* 13.055 (Salem): member-made chat rooms. Only signed-in members can make or go into them. */}
    <h3 className="uhub-chat-ink text-base font-semibold">Member-made chat rooms</h3>
    <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void makeRoom(); }}>
      <Input placeholder="Name your own chat room (3 to 40 characters)" value={newRoomTitle} maxLength={40} onChange={event => setNewRoomTitle(event.target.value)} className="min-w-[14rem] flex-1 text-white" />
      <Button type="submit" className="bg-green-700 text-white hover:bg-green-600" disabled={newRoomTitle.trim().length < 3}><PlusIcon className="mr-1 h-4 w-4" />Make room</Button>
    </form>
    <p className="uhub-chat-ink text-xs">You can make up to 5 rooms. In your own room you can ban someone: click one of their messages → "Ban from my room".</p>
    {roomNotice && <p role="alert" className="text-xs text-orange-300">{roomNotice}</p>}
    {!userRooms ? <div className="uhub-skeleton h-16 w-full rounded" role="status" aria-label="Loading chat rooms" />
      : !userRooms.length ? <p className="uhub-chat-ink text-sm">No member-made rooms yet. Make the first one!</p>
      : <ul className="space-y-1">{userRooms.map(room => (
        <li key={room.id} className="flex items-center gap-2 rounded border border-white/15 bg-black/20 px-2 py-1 text-sm">
          <span className="min-w-0 flex-1 truncate"><b className="uhub-chat-ink">{room.title}</b> <span className="uhub-chat-ink text-xs">· by {room.creator}{room.isMine ? ' (yours)' : ''} · {room.online} in it</span></span>
          {room.bannedMe ? <span className="text-xs text-red-300">You were banned from this room</span>
            : room.isPrivate && !room.mayEnter ? <span className="flex items-center gap-1 text-xs text-yellow-200"><Lock className="h-3 w-3" />Invite-only</span>
            : <Button size="sm" className="bg-cyan-700 text-white hover:bg-cyan-600" onClick={() => { setRoomNotice(''); setRoomBans(null); setActiveUserRoom(room); }}><DoorOpen className="mr-1 h-4 w-4" />Go in</Button>}
        </li>
      ))}</ul>}
  </div>
) : isChatDisabled ? (
  <div className="flex flex-col items-center justify-center h-full">
    {activeTab === 2 && !isUnlocked ? (
      <>
        <h3 className="uhub-chat-ink text-lg font-semibold mb-4">This chatroom is password protected.</h3>
        <div className="flex gap-2">
          <Input type="password" placeholder="Enter password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button onClick={handlePasswordSubmit}>Enter</Button>
        </div>
      </>
    ) : (
      <h3 className="uhub-chat-ink text-lg font-semibold mb-4">You must be logged in to access this chatroom.</h3>
    )}
  </div>
) : showArchive ? (
  <div className="space-y-4 flex flex-col" data-chat-archive>
    {/* 22.082 (Salem D, G): earlier days, 50 at a time, names kept. */}
    <div className="flex items-center justify-between gap-2">
      <b className="uhub-chat-ink">Earlier days</b>
      <Button size="sm" className="bg-cyan-600 text-white hover:bg-cyan-500" onClick={closeArchive} data-chat-archive-back>Back to today</Button>
    </div>
    {hasMoreArchives && <Button className="w-full bg-white/10 text-white hover:bg-white/20" onClick={() => loadMoreArchives(archiveBeforeId)} disabled={isLoadingArchive} data-chat-archive-older>
      {isLoadingArchive ? 'Loading...' : 'Older messages'}</Button>}
    {isLoadingArchive && !archivedMessages.length && <div className="uhub-skeleton h-16 w-full rounded" role="status" aria-label="Loading earlier days" />}
    {!isLoadingArchive && !archivedMessages.length && <p className="uhub-chat-ink py-4 text-center text-sm">Nothing from earlier days yet.</p>}
    {archivedMessages.filter(msg => !blockedNames.has(msg.username)).map((msg, i, list) => (
      <div key={msg.archiveId || msg.id}>
        {(i === 0 || list[i - 1].day !== msg.day) && <div className="uhub-chat-ink my-2 border-b border-white/20 pb-1 text-center text-xs font-bold" data-chat-archive-day>{dayLabel(msg.day)}</div>}
        <div className="flex items-baseline gap-2 mb-1">
          {msg.motionNumber ? <b className="uhub-chat-ink text-xs">[Motion {msg.motionNumber}]</b> : null}
          <Popover>
            <PopoverTrigger asChild>
              <span className={`${msg.is_anonymous ? 'uhub-chat-ink-anon' : 'uhub-chat-ink'} font-bold cursor-pointer hover:underline text-xs`}>{msg.username}</span>
            </PopoverTrigger>
            <PopoverContent className="w-56">
              {/* 13.044: archived messages: the person's buttons (no "report this message": the archive is a copy) */}
              <PersonActions username={msg.username} onViewProfile={() => handleViewProfile(msg.username)} onOpenedMessages={onClose} />
            </PopoverContent>
          </Popover>
          <span className="uhub-chat-ink text-xs opacity-75">- {formatMessageTime(msg.timestamp)}</span>
        </div>
        {msg.motionTitle && <b className="uhub-chat-ink block text-sm">{msg.motionTitle}</b>}
        <span className={`${msg.system ? 'w-fit rounded-full border border-yellow-300/60 bg-black/40 px-3 text-yellow-200' : msg.is_anonymous ? 'uhub-chat-ink-anon' : 'uhub-chat-ink'} block whitespace-pre-wrap break-words text-sm`}>{msg.content}</span>
        {msg.picture && <a href={msg.picture} target="_blank" rel="noopener noreferrer" className="mt-1 block w-fit"><img src={pictureAsset(msg.picture) || msg.picture} alt="Picture shared in the chat" loading="lazy" className="max-h-40 max-w-full rounded border border-white/20 object-contain" /></a>}
        {(msg.threadCount || 0) > 0 && <button type="button" className="border-0 bg-transparent p-0 text-xs font-bold text-cyan-200 underline" onClick={() => openThread({ ...msg, archived: true })} data-chat-archive-thread={msg.id}>
          {msg.threadCount} {msg.threadCount === 1 ? 'reply' : 'replies'}</button>}
      </div>
    ))}
  </div>
) : (
  <div className="space-y-4 flex flex-col">
    {isUserRoomsTab && activeUserRoom && <div className="flex flex-wrap items-center gap-2 rounded border border-white/15 bg-black/20 px-2 py-1 text-sm" data-user-room-header>
      <b className="uhub-chat-ink w-full truncate" title={activeUserRoom.title}>{activeUserRoom.title}{activeUserRoom.isMine ? ' (your room)' : ` · by ${activeUserRoom.creator}`}</b>
      {activeUserRoom.isMine && <Button size="sm" variant="ghost" className="bg-transparent text-white hover:bg-white/10" onClick={() => (roomBans ? setRoomBans(null) : void loadRoomBans())}>{roomBans ? 'Hide banned list' : 'Banned people'}</Button>}
      {/* 22.083 (Salem): invite links with an end date; a link makes the room invite-only. */}
      {activeUserRoom.isMine && <Button size="sm" variant="ghost" className="bg-transparent text-white hover:bg-white/10" onClick={() => { const next = !inviteOpen; setInviteOpen(next); if (next) void loadInvites(); }} data-chat-invites>
        <Link2 className="mr-1 h-4 w-4" />Invite links</Button>}
      {activeUserRoom.isMine && inviteOpen && <div className="w-full space-y-1 rounded border border-white/15 bg-black/30 p-2 text-xs" data-chat-invite-panel>
        <div className="flex flex-wrap items-center gap-1">
          <span className="uhub-chat-ink">New link that works for</span>
          {[[1, '1 hour'], [24, '1 day'], [168, '7 days']].map(([hours, label]) => <Button key={hours} size="sm" className="h-7 bg-cyan-700 px-2 text-xs text-white hover:bg-cyan-600" onClick={() => void makeInvite(Number(hours))} data-chat-invite-hours={hours}>{label}</Button>)}
        </div>
        <label className="uhub-chat-ink flex items-center gap-2"><input type="checkbox" checked={roomPrivate} onChange={e => void setPrivate(e.target.checked)} />Invite-only (only people with a link can come in)</label>
        {invites && (invites.length ? invites.map(i => <div key={i.token} className="flex items-center gap-2"><span className="uhub-chat-ink min-w-0 flex-1 truncate">Ends {new Date(i.expiresAt).toLocaleString()} · used {i.uses}×</span>
          <Button size="sm" variant="ghost" className="h-6 bg-transparent px-2 text-xs text-white hover:bg-white/10" onClick={() => void endInvite(i.token)}>End link</Button></div>)
          : <p className="uhub-chat-ink">No working links.</p>)}
      </div>}
      <Button size="sm" variant="ghost" className="bg-transparent text-white hover:bg-white/10" onClick={() => { setActiveUserRoom(null); setRoomBans(null); setMessages([]); }}>Back to rooms</Button>
      {roomBans && <ul className="w-full space-y-1 text-xs">{roomBans.length ? roomBans.map(b => <li key={b.banId} className="flex items-center gap-2">{b.username || 'a member' /* 13.056 (QQ): ~~`#${b.userId}`~~ no account numbers for members */}
        <Button size="sm" variant="ghost" className="h-6 bg-transparent px-2 text-xs text-white hover:bg-white/10" onClick={() => void unbanFromRoom(b.banId)}>Let back in</Button></li>) : <li className="uhub-chat-ink">Nobody is banned from your room.</li>}</ul>}
    </div>}
    {/* 22.082 (Salem C, D): earlier days are one press away, above today's messages. */}
    <Button size="sm" variant="ghost" className="self-center bg-black/25 text-white hover:bg-white/15" onClick={openArchive} data-chat-archive-open>Earlier days</Button>
    {/* Quest 59: skeleton rows instead of a spinner; an empty room says so instead of loading forever. */}
    {isLoadingMessages && <div role="status" aria-label="Loading chat messages" className="space-y-3 py-2">
      {[0, 1, 2, 3].map(row => <div key={row} className="flex items-center gap-2"><span className="uhub-skeleton h-4 w-20 rounded" /><span className="uhub-skeleton h-4 flex-1 rounded" /></div>)}
    </div>}
    {/* 22.082 (Salem I.4): follows T. ~~text-white/55~~ (out of date) */}
    {!isLoadingMessages && messages.length === 0 && <div className="uhub-chat-ink py-4 text-center text-sm" data-chat-empty>No messages yet today. Say hi!</div>}
    {hasMoreMessages && <Button className="mb-2 w-full bg-white/10 text-white hover:bg-white/20" onClick={loadPreviousMessages} disabled={isLoadingPreviousMessages}>{isLoadingPreviousMessages ? 'Loading...' : 'View More?'}</Button>}
        {messages.filter(msg => !blockedNames.has(msg.username)).map((msg) => (
  <div key={msg.id} data-chat-row={msg.id}>
    <div className="flex items-baseline gap-2 mb-2">
      {/* 22.082 (Salem H): "[Motion 301]" in front of the name */}
      {msg.motionNumber ? <b className="uhub-chat-ink" data-chat-motion-tag={msg.motionNumber}>[Motion {msg.motionNumber}]</b> : null}
      <Popover>
        <PopoverTrigger asChild>
          <span className={`${msg.is_anonymous ? 'uhub-chat-ink-anon' : 'uhub-chat-ink'} font-bold cursor-pointer hover:underline`}>
            {msg.username}
          </span>
        </PopoverTrigger>
        <PopoverContent className="w-56">
          {/* 13.044: ~~these buttons did nothing~~ (out of date). Add Friend / Direct Message / Block / Report now work; Report sends this message. */}
          <PersonActions username={msg.username} onViewProfile={() => handleViewProfile(msg.username)} onOpenedMessages={onClose}
            report={{ context: 'chat', messageId: msg.id, what: `${msg.username}: ${msg.content}` }} />
        </PopoverContent>
      </Popover>
      <span className="uhub-chat-ink text-xs opacity-75">- {formatMessageTime(msg.timestamp)}</span>
    </div>
    {/* 13.055 (Salem, question K): what it replies to; the message itself opens its menu (Reply · 👍 · 👎 · Block · Report · Ban);
        5 more 👎 than 👍 hides it until clicked. */}
    {msg.replyTo && <p className="uhub-chat-ink mb-1 border-l-2 border-white/30 pl-2 text-xs" data-reply-quote>↳ {msg.replyTo.username ? <b>{msg.replyTo.username}: </b> : null}{msg.replyTo.content}</p>}
    {msg.motionTitle && <b className="uhub-chat-ink mb-1 block" data-chat-motion-title>{msg.motionTitle}</b>}
    {isHiddenByVotes(msg.upvotes, msg.downvotes) && !shownHidden.has(msg.id)
      ? <HiddenByVotes up={msg.upvotes || 0} down={msg.downvotes || 0} onShow={() => setShownHidden(prev => new Set(prev).add(msg.id))} />
      : <>
      <Popover>
        <PopoverTrigger asChild>
          {msg.system
            /* 22.083 (Salem): /roll and /flip: written by the server, so nobody can fake one. */
            ? <button type="button" data-chat-message={msg.id} data-chat-system={msg.system} className="block w-fit cursor-pointer rounded-full border border-yellow-300/60 bg-black/40 px-3 py-1 text-left text-sm font-bold text-yellow-200 hover:bg-white/10"
              title="Rolled by the server: nobody can fake this line">{msg.content}</button>
            : <button type="button" data-chat-message={msg.id} className={`${msg.is_anonymous ? 'uhub-chat-ink-anon' : 'uhub-chat-ink'} block w-full cursor-pointer whitespace-pre-wrap break-words rounded border-0 bg-transparent p-0 text-left hover:bg-white/5 ${user && msg.content.toLowerCase().includes(`@${user.username.toLowerCase()}`) ? 'ring-1 ring-yellow-300/70' : ''}`}>
              {translations.get(msg.id) ?? msg.content}{translations.has(msg.id) && translations.get(msg.id) !== msg.content ? <span className="ml-1 text-[10px] opacity-70">(translated)</span> : null}</button>}
        </PopoverTrigger>
        <PopoverContent className="w-60" data-chat-message-menu>
          {user ? <div className="grid gap-1">
            <Button variant="ghost" className={menuGhost} onClick={() => setReplyTo(msg)}><Reply className="mr-2 h-4 w-4" />Reply</Button>
            <Button variant="ghost" className={menuGhost} onClick={() => openThread(msg)} data-chat-open-thread={msg.id}><MessagesSquare className="mr-2 h-4 w-4" />Reply in thread</Button>
            <div className="flex items-center gap-2 px-2"><GreenThumbs up={msg.upvotes || 0} down={msg.downvotes || 0} myVote={msg.myVote} signedIn onVote={vote => voteMessage(msg, vote)} size={20} /></div>
            {activeUserRoom?.isMine && msg.username !== user.username && <Button variant="ghost" className={`${menuGhost} text-red-300`} onClick={() => void banFromRoom(msg)}><Ban className="mr-2 h-4 w-4" />Ban from my room</Button>}
            <PersonActions username={msg.username} onViewProfile={() => handleViewProfile(msg.username)} onOpenedMessages={onClose} className="grid gap-1"
              report={{ context: 'chat', messageId: msg.id, what: `${msg.username}: ${msg.content}` }} />
          </div> : <div className="grid gap-1">
            <Button variant="ghost" className={menuGhost} onClick={() => openThread(msg)}><MessagesSquare className="mr-2 h-4 w-4" />Open thread</Button>
            <p className="text-xs text-gray-300">Log in to reply, like, dislike, block or report.</p>
          </div>}
        </PopoverContent>
      </Popover>
      {/* 22.083 (Salem): one picture per message (hidden with the message when thumbs hide it); a tap opens the full picture. */}
      {msg.picture && <a href={msg.picture} target="_blank" rel="noopener noreferrer" className="mt-1 block w-fit" data-chat-picture>
        <img src={pictureAsset(msg.picture) || msg.picture} alt="Picture shared in the chat" loading="lazy" className="max-h-60 max-w-full rounded border border-white/20 object-contain" /></a>}
      {/* 22.083 (Salem): the safe link preview (made once by the server; never in low-data mode). */}
      {msg.preview && !lookPrefs.lowData && <a href={msg.preview.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="mt-1 flex max-w-md items-center gap-2 rounded border border-white/20 bg-black/30 p-2 no-underline hover:bg-white/10" data-chat-preview>
        {msg.preview.image && <img src={msg.preview.image} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded object-cover" />}
        <span className="min-w-0"><b className="uhub-chat-ink block truncate text-sm">{msg.preview.title}</b><span className="uhub-chat-ink block truncate text-xs opacity-75"><Link2 className="mr-1 inline h-3 w-3" />{msg.preview.site}</span></span>
      </a>}
      </>}
    <div className="mt-0.5 flex flex-wrap items-center gap-3"><GreenThumbs up={msg.upvotes || 0} down={msg.downvotes || 0} myVote={msg.myVote} signedIn={!!user} onVote={vote => voteMessage(msg, vote)} size={14} />
      {/* 22.083 (Salem): "3 replies" opens the side thread beside the chat. */}
      {(msg.threadCount || 0) > 0 && <button type="button" className="border-0 bg-transparent p-0 text-xs font-bold text-cyan-200 underline" onClick={() => openThread(msg)} data-chat-thread-count={msg.id}>
        {msg.threadCount} {msg.threadCount === 1 ? 'reply' : 'replies'}</button>}
    </div>
  </div>
))}
                    <div ref={messagesEndRef} />
  </div>
)}
              </div>

              <div
                className="w-1 bg-white/30 hover:bg-white/50 cursor-col-resize flex-shrink-0 transition-colors"
                onMouseDown={handleDividerMouseDown}
              />

<div className="overflow-y-auto p-4 border-l border-white/20 flex-shrink-0" style={{ width: `${100 - chatWidth}%`, background: areaPictures.panel }} data-chat-area="3">
  {/* 22.083 (Salem): a side thread opens here, beside the chat; it moves into the archive with its message at midnight. */}
  {threadParent ? <div className="flex h-full flex-col gap-2" data-chat-thread={threadParent.id}>
    <div className="flex items-center justify-between gap-2">
      <b className="uhub-chat-ink flex items-center gap-1"><MessagesSquare className="h-4 w-4" />Thread</b>
      <Button size="sm" variant="ghost" className="bg-transparent text-white hover:bg-white/10" onClick={() => setThreadParent(null)} data-chat-thread-close>Close</Button>
    </div>
    <div className="rounded border border-white/20 bg-black/25 p-2 text-sm">
      <b className={threadParent.is_anonymous ? 'uhub-chat-ink-anon' : 'uhub-chat-ink'}>{threadParent.username}</b>
      <p className="uhub-chat-ink whitespace-pre-wrap break-words">{threadParent.content}</p>
    </div>
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto" data-chat-thread-list>
      {threadLoading && <div className="uhub-skeleton h-10 w-full rounded" role="status" aria-label="Loading the thread" />}
      {!threadLoading && !threadMessages.length && <p className="uhub-chat-ink text-xs opacity-80">No replies yet. Start the thread.</p>}
      {threadMessages.filter(m => !blockedNames.has(m.username)).map(m => (
        <div key={m.id} className="text-sm" data-chat-thread-row={m.id}>
          <span className={`${m.is_anonymous ? 'uhub-chat-ink-anon' : 'uhub-chat-ink'} font-bold`}>{m.username}</span>
          <span className="uhub-chat-ink ml-1 text-[10px] opacity-70">{formatMessageTime(m.timestamp)}</span>
          {isHiddenByVotes(m.upvotes, m.downvotes) && !shownHidden.has(m.id)
            ? <HiddenByVotes up={m.upvotes || 0} down={m.downvotes || 0} onShow={() => setShownHidden(prev => new Set(prev).add(m.id))} />
            : <>
              <p className={`${m.system ? 'w-fit rounded-full border border-yellow-300/60 bg-black/40 px-3 text-yellow-200' : m.is_anonymous ? 'uhub-chat-ink-anon' : 'uhub-chat-ink'} whitespace-pre-wrap break-words`}>{m.content}</p>
              {m.picture && <img src={pictureAsset(m.picture) || m.picture} alt="Picture shared in the chat" loading="lazy" className="max-h-40 max-w-full rounded border border-white/20 object-contain" />}
            </>}
          {!m.archived && <GreenThumbs up={m.upvotes || 0} down={m.downvotes || 0} myVote={m.myVote} signedIn={!!user} onVote={vote => voteMessage(m, vote)} size={12} />}
        </div>
      ))}
    </div>
    {threadParent.archived || threadParent.archiveId
      ? <p className="uhub-chat-ink text-xs opacity-80">This thread is from an earlier day, so it is read-only.</p>
      : <div className="flex gap-1">
        <Input value={threadText} onChange={e => setThreadText(e.target.value)} maxLength={user ? MESSAGE_MAX : GUEST_MESSAGE_MAX} placeholder="Reply in the thread…"
          onKeyDown={e => { if (e.key === 'Enter') sendThreadReply(); }} disabled={isChatDisabled} className="text-white" data-chat-thread-input />
        <Button onClick={sendThreadReply} disabled={isChatDisabled || waitSeconds > 0 || !threadText.trim()} data-chat-thread-send>{waitSeconds > 0 ? `${waitSeconds}s` : 'Send'}</Button>
      </div>}
  </div> : <>
  {/* 22.082 (Salem I.5): "☰  <  CH 7  >", centered, on every page but #10. */}
  {modalNumber !== 10 && <div className="mb-3 flex items-center justify-center gap-1" data-chat-room-switcher>
    <Popover open={roomMenuOpen} onOpenChange={setRoomMenuOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded border border-white/30 bg-black/30 p-0 text-white hover:bg-white/15" aria-label="All chatrooms" data-chat-room-menu><Menu className="h-4 w-4" /></button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-1" data-chat-room-menu-list>
        {tabs.map((tab, i) => (
          <button key={i} type="button" className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm ${activeTab === i ? 'uhub-orange-shine bg-orange-600 text-black' : 'bg-transparent text-white hover:bg-white/10'} ${tab.isLoginRequired && !user ? 'opacity-50' : ''}`}
            aria-current={activeTab === i ? 'true' : undefined} onClick={() => { setRoomMenuOpen(false); handleTabClick(i); }}>
            <span className="flex-1">{tab.label}</span>{tab.isProtected && <Lock className="h-3 w-3" aria-label="password" />}{tab.isLoginRequired && !user && <span className="text-[10px]">log in</span>}
          </button>
        ))}
      </PopoverContent>
    </Popover>
    <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded border border-white/30 bg-black/30 p-0 text-white hover:bg-white/15" aria-label="Previous chatroom" onClick={() => stepRoom(-1)} data-chat-room-prev><ChevronLeft className="h-4 w-4" /></button>
    <h2 className="uhub-chat-ink min-w-[4.5rem] text-center font-bold" data-chat-room-label>CH {activeTab + 1}{activeTab === 2 ? ' (P)' : ''}</h2>
    <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded border border-white/30 bg-black/30 p-0 text-white hover:bg-white/15" aria-label="Next chatroom" onClick={() => stepRoom(1)} data-chat-room-next><ChevronRight className="h-4 w-4" /></button>
  </div>}
  {description && (
    <div className="mb-6 pb-4 border-b border-white/20" data-chat-description>
      {modalNumber === 10 && <h2 className="uhub-chat-ink font-bold text-sm mb-2">{description.title}</h2>}
      {/* 22.082 (Salem I.3): readable and recoloured by T. ~~text-xs text-gray-300~~ (out of date: hard to read) */}
      <p className={`uhub-chat-ink text-sm leading-relaxed ${modalNumber !== 10 ? 'text-center' : ''}`}>{description.access}</p>
      {description.rule && <p className={`uhub-chat-ink mt-1 text-xs opacity-80 ${modalNumber !== 10 ? 'text-center' : ''}`} data-chat-room-rule>{description.rule}</p>}
    </div>
  )}
  {/* 22.082 (Salem H): chatroom 7's motions, above "Users Online". */}
  {motionRoom && !isChatDisabled && <ChatMotionsPanel page={modalNumber} signedIn={!!user} refreshKey={motionsRefresh} onClock={handleClock} />}

  <h3 className="uhub-chat-ink font-bold mb-4 flex items-center gap-2">
    <UserIcon className="h-4 w-4" />
    Users Online
    {/* TO UNHIDE USER COUNT: Change the next line from "display: none" to "display: inline" */}
    <span style={{ display: 'none' }}>({users.length})</span>
  </h3>
  <div className="space-y-2">
    {isLoadingUsers && <div role="status" aria-label="Loading usernames" className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin" /></div>}
    {users.map((u, i) => (
      <div key={i} className="uhub-chat-ink text-sm hover:bg-white/10 p-2 rounded cursor-pointer transition-colors" onClick={() => handleViewProfile(u.username)}>
        {u.username}
      </div>
    ))}
    {/* 22.025 (Salem): a running count of the anonymous people in this room */}
    {!isLoadingUsers && <div className="uhub-chat-ink text-sm p-2 opacity-90" data-anonymous-count aria-live="polite">Anonymous Ppl: {anonymousCount}</div>}
  </div>
  </>}
</div>
            </div>

            <div className="p-4 border-t border-white/20 flex flex-col gap-2 flex-shrink-0" style={{ background: areaPictures.footer }} data-chat-area="4">
              {chatNotice && <p role="alert" className="text-xs text-orange-300" onClick={() => setChatNotice('')}>{chatNotice}</p>}
              {/* 22.083 (Salem): a raid lock makes the room members-only for a while. */}
              {raidLockedUntil && Date.parse(raidLockedUntil) > Date.now() && <p className="text-xs text-yellow-200" data-chat-raid-lock>This room is members-only until {new Date(raidLockedUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>}
              {/* 22.083 (Salem): after a guest's first message, a gentle line offers Sign Up. */}
              {guestNudge && !user && <div className="flex flex-wrap items-center gap-2 rounded border border-green-400/50 bg-black/40 px-2 py-2 text-xs text-white" data-chat-guest-nudge>
                <span className="min-w-0 flex-1">Thanks for joining in! You're free to keep chatting anonymously as much as you want, but as a guest your next message can only be sent once every 5+ minutes. Sign up to chat freely.</span>
                <Button size="sm" className="bg-green-700 text-white hover:bg-green-600" onClick={() => { setGuestNudge(false); onClose(); window.dispatchEvent(new CustomEvent('uhub-open-auth', { detail: { mode: 'signup' } })); }} data-chat-guest-signup>Sign Up</Button>
                <button type="button" className="border-0 bg-transparent p-0 text-white" aria-label="Close" onClick={() => setGuestNudge(false)}><CloseIcon className="h-3 w-3" /></button>
              </div>}
              {/* 22.083 (Salem): "This is public, send anyway?" */}
              {personalAsk && <div className="flex flex-wrap items-center gap-2 rounded border border-yellow-400/60 bg-black/40 px-2 py-2 text-xs text-white" role="alert" data-chat-personal-ask={personalAsk}>
                <span className="min-w-0 flex-1">This looks like {personalAsk === 'phone' ? 'a phone number' : personalAsk === 'email' ? 'an email address' : 'a home address'}. This is public, send anyway?</span>
                <Button size="sm" variant="destructive" onClick={() => handleSendMessage(true)} data-chat-personal-send>Send anyway</Button>
                <Button size="sm" variant="outline" className="bg-transparent text-white" onClick={() => setPersonalAsk(null)}>Edit</Button>
              </div>}
              {/* 22.083 (Salem): messages typed with no connection, waiting to go out. */}
              {outboxItems.filter(item => item.room === roomName).map(item => <p key={item.id} className="uhub-chat-ink text-xs opacity-80" data-chat-outbox>sending… {item.content.slice(0, 80)}</p>)}
              {pendingPicture && <div className="flex items-center gap-2 text-xs" data-chat-pending-picture>
                <img src={pendingPicture.url} alt="The picture you are adding" className="h-12 w-12 rounded object-cover" />
                <span className="uhub-chat-ink">Picture ready: it goes with your next message.</span>
                <button type="button" className="border-0 bg-transparent p-0 text-white" aria-label="Remove the picture" onClick={() => setPendingPicture(null)}><CloseIcon className="h-3 w-3" /></button>
              </div>}
              {replyTo && !motionMode && <div className="flex items-center gap-2 rounded border border-white/20 bg-black/20 px-2 py-1 text-xs" data-replying-to>
                <Reply className="h-3 w-3" /><span className="uhub-chat-ink min-w-0 flex-1 truncate">Replying to <b>{replyTo.username}</b>: {replyTo.content}</span>
                <button type="button" className="border-0 bg-transparent p-0 text-white" aria-label="Cancel reply" onClick={() => setReplyTo(null)}><CloseIcon className="h-3 w-3" /></button>
              </div>}
              {/* 22.082 (Salem H): a motion has a title (24 characters) and up to 10,000 characters; Enter sends it (Shift+Enter = a new line). */}
              {motionMode && <div className="flex items-center gap-2" data-motion-compose>
                <Gavel className="h-4 w-4 shrink-0 text-yellow-300" aria-hidden />
                <Input placeholder="Motion title (required, up to 24 characters)" value={motionTitle} maxLength={MOTION_TITLE_MAX} onChange={e => setMotionTitle(e.target.value)}
                  className="text-white" aria-label="Motion title" data-motion-title-input />
                <span className="uhub-chat-ink shrink-0 text-xs">{motionTitle.length}/{MOTION_TITLE_MAX}</span>
              </div>}
              <div className="flex gap-2">
                {motionMode
                  ? <Textarea placeholder="Your motion: what should the Union do, and why? (up to 10,000 characters)" maxLength={MOTION_TEXT_MAX} value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)} disabled={isChatDisabled} className="min-h-[90px] text-white" aria-label="Motion text" data-motion-text-input
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }} />
                  : <Input ref={messageInputRef} placeholder={user ? 'Type a message... (/roll, /flip, @name)' : 'Type a message... (guests: 1,000 characters, one every 5 minutes)'} maxLength={user ? MESSAGE_MAX : GUEST_MESSAGE_MAX}
                    value={newMessage} onChange={(e) => { setNewMessage(e.target.value); setPersonalAsk(null); }} disabled={isChatDisabled} onKeyPress={(e) => e.key === 'Enter' && handleSendMessage()} className="text-white" data-chat-input />}
                <div className="flex flex-col gap-1">
                  <Button onClick={() => handleSendMessage()} disabled={isChatDisabled || waitSeconds > 0} data-chat-send title={waitSeconds > 0 ? 'You can send 3 messages a minute.' : undefined}>{waitSeconds > 0 ? `Wait ${waitSeconds}s` : 'Send'}</Button>
                  {motionMode && <span className="uhub-chat-ink text-center text-[10px]">{newMessage.length.toLocaleString('en-US')}/10,000</span>}
                </div>
              </div>
              {/* 22.082 (Salem I.2): Make a Motion · Post Anonymously? · More options (3–25, disabled for now). ~~< 7 options >~~ (out of date) */}
              <div className="flex flex-wrap items-center justify-start gap-2 pb-1" data-chat-options>
                <Button size="sm" variant={motionMode ? 'secondary' : 'outline'} className="flex-shrink-0" disabled={!!motionBlockedBecause}
                  title={motionBlockedBecause || (motionMode ? 'Back to a normal message' : 'Put a motion on the table')} aria-pressed={motionMode}
                  onClick={() => { setMotionMode(on => !on); setReplyTo(null); }} data-make-motion>
                  <Gavel className="mr-1 h-4 w-4" />{motionMode ? 'Cancel motion' : 'Make a Motion'}</Button>
                <Button size="sm" variant={isAnonymous ? 'secondary' : 'outline'} onClick={toggleAnonymous} className="flex-shrink-0" aria-pressed={isAnonymous} data-post-anonymously>Post Anonymously?</Button>
                {/* 22.083 (Salem): one picture per message, members only. */}
                <input ref={pictureInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" className="hidden" onChange={e => void choosePicture(e.target.files?.[0])} />
                <Button size="sm" variant="outline" className="flex-shrink-0" disabled={!user || isChatDisabled || motionMode || pictureBusy} title={user ? 'Add one picture to your next message' : 'Log in to share pictures'}
                  onClick={() => pictureInputRef.current?.click()} data-chat-add-picture><Camera className="mr-1 h-4 w-4" />{pictureBusy ? 'Adding…' : 'Picture'}</Button>
                <Popover open={moreOpen} onOpenChange={setMoreOpen}>
                  <PopoverTrigger asChild>
                    <Button size="sm" variant="outline" className="flex-shrink-0" aria-label="More options" data-chat-more-options>More options<ChevronDown className="ml-1 h-4 w-4" /></Button>
                  </PopoverTrigger>
                  <PopoverContent className="max-h-72 w-60 overflow-y-auto p-1" data-chat-more-options-list>
                    <p className="px-2 py-1 text-xs text-gray-300">Coming soon</p>
                    {moreOptions.map(option => <button key={option} type="button" disabled className="block w-full cursor-not-allowed rounded bg-transparent px-2 py-1 text-left text-sm text-white/45">{option}</button>)}
                  </PopoverContent>
                </Popover>
              </div>
              {/* 22.082 (Salem I.1, I.3): bottom left = "A" (Accessibility) → Size+ · Size− · T · palette · B; bottom right = Share (22.053). */}
              <div className="flex items-center justify-between gap-2" data-chat-bottom-row>
                <div className="flex flex-wrap items-center gap-1" data-chat-look-tools>
                  <button type="button" className={`${lookButton} ${lookPrefs.tools ? 'bg-white/20' : ''}`} aria-expanded={lookPrefs.tools} aria-label="Accessibility: text size, text colour and background" title="Accessibility"
                    onClick={() => updateLook({ tools: !lookPrefs.tools })} data-chat-look="A">A</button>
                  {lookPrefs.tools && <>
                    <button type="button" className={lookButton} onClick={() => updateLook({ scale: nextScale(lookPrefs.scale, 1) })} disabled={lookPrefs.scale >= SCALE_MAX} aria-label="Bigger text" data-chat-look="size-up">Size+</button>
                    <button type="button" className={lookButton} onClick={() => updateLook({ scale: nextScale(lookPrefs.scale, -1) })} disabled={lookPrefs.scale <= SCALE_MIN} aria-label="Smaller text" data-chat-look="size-down">Size-</button>
                    <button type="button" className={lookButton} onClick={changeFontColor} aria-label={`Change the text colour (now ${INK_CHOICES[lookPrefs.ink].name})`} title={`Text colour: ${INK_CHOICES[lookPrefs.ink].name}`} data-chat-look="T"><Type className="h-4 w-4" /></button>
                    <button type="button" className={lookButton} onClick={changeBackgroundColor} aria-label="Change the background colour" title={lookPrefs.background === null ? 'Background colour' : `Background: ${BACKGROUND_CHOICES[lookPrefs.background].name}`} data-chat-look="palette"><Palette className="h-4 w-4" /></button>
                    <button type="button" className={lookButton} onClick={nextPicture} aria-label="Next background picture" title={pictureList.length ? `Background pictures (${pictureList.length})` : 'No background pictures yet'} data-chat-look="B"><ImageIcon className="mr-1 inline h-3 w-3" />B</button>
                    {/* 22.083 (Salem): Translate · easy-reading font · high contrast · keyboard keys · big buttons · low data */}
                    <button type="button" className={`${lookButton} ${translations.size ? 'bg-white/20' : ''}`} onClick={() => void translateRoom()} aria-pressed={translations.size > 0} title="Translate the messages" data-chat-look="translate"><Languages className="mr-1 inline h-3 w-3" />Translate</button>
                    <button type="button" className={`${lookButton} ${lookPrefs.easyFont ? 'bg-white/20' : ''}`} onClick={() => updateLook({ easyFont: !lookPrefs.easyFont })} aria-pressed={lookPrefs.easyFont} title="Easy-reading font (OpenDyslexic)" data-chat-look="easy-font">Easy font</button>
                    <button type="button" className={`${lookButton} ${lookPrefs.contrast ? 'bg-white/20' : ''}`} onClick={() => updateLook({ contrast: !lookPrefs.contrast })} aria-pressed={lookPrefs.contrast} title="White on black" data-chat-look="contrast">Contrast</button>
                    {!isMobile && <button type="button" className={`${lookButton} ${lookPrefs.keys ? 'bg-white/20' : ''}`} onClick={() => updateLook({ keys: !lookPrefs.keys })} aria-pressed={lookPrefs.keys} title="Keyboard: Alt+arrows change rooms, Esc closes, / jumps to the message box" data-chat-look="keys">Keys</button>}
                    {isMobile && <button type="button" className={`${lookButton} ${lookPrefs.bigTaps ? 'bg-white/20' : ''}`} onClick={() => updateLook({ bigTaps: !lookPrefs.bigTaps })} aria-pressed={lookPrefs.bigTaps} title="Bigger buttons" data-chat-look="big-taps">Big buttons</button>}
                    <button type="button" className={`${lookButton} ${lookPrefs.lowData ? 'bg-white/20' : ''}`} onClick={() => updateLook({ lowData: !lookPrefs.lowData })} aria-pressed={lookPrefs.lowData} title="Low data: no background pictures or link previews" data-chat-look="low-data">Low data</button>
                  </>}
                </div>
              {/* 22.053 (Salem): Share, at the very bottom right of every chatroom; its link opens this exact room. */}
              {sharedChatOfRoom && <div className="flex justify-end" data-chat-share-row><div className="flex gap-1">
                {/* 22.083 (Salem): follow this room (a short note when it is busy and you are away). */}
                {user && roomName && <Button size="sm" variant="outline" className="bg-transparent text-white hover:bg-white/10" onClick={() => void toggleFollow()} aria-pressed={following.has(roomName)} data-chat-follow>
                  {following.has(roomName) ? <BellRing className="mr-1 h-4 w-4" /> : <Bell className="mr-1 h-4 w-4" />}{following.has(roomName) ? 'Following' : 'Follow'}</Button>}
                <Button size="sm" variant="outline" className="bg-transparent text-white hover:bg-white/10" onClick={() => void shareThisRoom()}
                  aria-label="Share this chatroom" title="Share this chatroom" data-chat-share={'userRoomId' in sharedChatOfRoom ? `u${sharedChatOfRoom.userRoomId}` : `${sharedChatOfRoom.page}-${sharedChatOfRoom.room}`}>
                  <Share2 className="mr-1 h-4 w-4" />Share</Button>
              </div></div>}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {isProfileViewOpen && (
  <MainUhubFeatureV001ForUserProfileModal
    isOpen={isProfileViewOpen}
    onClose={() => setProfileViewOpen(false)}
    user={viewedUser}
    currentUser={user}
    onBadgeZoomOpen={(badge) => {
      console.log('[CHAT] Badge clicked in user profile:', badge);
      // Dispatch custom event to parent to show zoom
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('showBadgeZoom', {
          detail: badge
        }));
      }
    }}
    onProductView={(product) => {
      console.log('[CHAT] Product clicked in user profile:', product);
      // Dispatch custom event to parent to show product modal
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('showProductDetail', {
          detail: product
        }));
      }
    }}
  />
)}
    </>
  );
};

export default MainUhubFeatureV001ForChatModal;
