import type { ColumnType } from "kysely";

export type Generated<T> = T extends ColumnType<infer S, infer I, infer U>
  ? ColumnType<S, I | undefined, U>
  : ColumnType<T, T | undefined, T>;

export type Boolean = 0 | 1;

export type Timestamp = ColumnType<Date, Date | string, Date | string>;

export interface BlockedUsers {
  id: Generated<number>;
  blocker_id: number;
  blocked_id: number;
}

export interface Friends {
  id: Generated<number>;
  user_id1: number;
  user_id2: number;
  status: "pending" | "accepted" | "rejected";
}

export interface MainHubUpgradeV001ForBroadcasts {
  id: Generated<number>;
  user_id: number;
  name: string;
  image_url: string | null;
  click_url: string | null;
  description: string | null;
  display_order: Generated<number>;
  created_at?: Generated<string | null>;
}

export interface MainHubUpgradeV001ForCartItems {
  id: Generated<number>;
  user_id: number;
  product_id: number;
  quantity: Generated<number>;
}

export interface MainHubUpgradeV001ForEpisodeImages {
  id: Generated<number>;
  episode_id: number;
  image_url: string;
}

export interface MainHubUpgradeV001ForEpisodes {
  id: Generated<number>;
  broadcast_id: number;
  name: string;
  subtitle: string | null;
  description: string | null;
  media_url: string;
  cover_image_url: string | null;
  scheduled_at: string | null;
}

export interface MainHubUpgradeV001ForEpisodeTags {
  id: Generated<number>;
  episode_id: number;
  tag: string;
}

export interface MainHubUpgradeV001ForProducts {
  id: Generated<number>;
  name: string;
  subtitle: string | null;
  description: string | null;
  price: number | null;
  image_url: string | null;
  store_type: 'main' | 'user' | 'store';
  user_id: number | null;
  store_id: number | null;
  payment_method: string | null;
  payment_url: string | null;
  is_in_trash: Boolean;
  sku_id: string | null;
  url: string | null;
  created_at: Generated<string | null>;
  user_store_id: number | null;
  wc_product_id?: number | null; // 21.007: the WooCommerce product (or variation) with the same SKU
  woo_status?: string | null; // 21.007: 'linked' | 'missing' | 'pending' | 'error' | 'draft' | 'deleted'
  woo_synced_at?: string | null;
  woo_error?: string | null;
}

export interface Messages {
  id: Generated<number>;
  content: string;
  room: string;
  user_id: number | null;
  is_anonymous: Boolean;
  timestamp: Generated<string | null>;
  anonymous_username: string | null;
  // 13.055: green thumbs (community-votes.ts), replies, and "an automatic report was already sent"
  upvotes?: Generated<number>;
  downvotes?: Generated<number>;
  reply_to_id?: number | null;
  auto_reported?: Generated<number>;
  // 22.082 (Salem H): a chatroom-7 motion's message carries its number and title ("[Motion 301] uSalem")
  motion_number?: number | null;
  motion_title?: string | null;
  // 22.083 (MiiiiniPatchUpdate): one picture, side threads, server-made /roll and /flip lines, the link a safe preview was made for
  picture_url?: string | null;
  thread_parent_id?: number | null;
  system_kind?: string | null;
  preview_url?: string | null;
}

/** 22.082 (Salem C, D, G): a chat message from an earlier day, with its writer's name kept (anonymous ones stay anonymous). */
export interface ChatArchiveMessages {
  id: Generated<number>;
  original_id: number | null;
  room: string;
  user_id: number | null;
  username: string | null;
  content: string;
  is_anonymous: Generated<number>;
  anonymous_username: string | null;
  timestamp: string | null;
  reply_to_id: number | null;
  upvotes: Generated<number>;
  downvotes: Generated<number>;
  motion_number: number | null;
  motion_title: string | null;
  picture_url?: string | null; // 22.083
  thread_parent_id?: number | null;
  system_kind?: string | null;
  preview_url?: string | null;
  local_day: string | null;
  archived_at: Generated<string | null>;
}

/** 22.082 (Salem F): when a member last opened each Sister Union page's chat (one row per member per page, at most 30). */
export interface ChatPageReads {
  user_id: number;
  page: number;
  read_at: string;
}

/** 22.082 (Salem H): a motion made in a page's chatroom 7 (25th–31st of months with a 31st). */
export interface ChatMotions {
  id: Generated<number>;
  number: number;
  page: number;
  cycle: string;
  user_id: number;
  title: string;
  body: string;
  message_id: number | null;
  created_at: string;
  seconded_by: number | null;
  seconded_at: string | null;
  thirded_by: number | null;
  thirded_at: string | null;
  status: string; // 'table' (waiting for a second and a third) | 'vote' (seconded + thirded) | 'closed'
  result: string | null; // null while open | 'passed' | 'failed' | 'not-seconded'
  yes_votes: Generated<number>;
  no_votes: Generated<number>;
  closed_at: string | null;
}

/** 22.082 (Salem H): one member's vote on one motion (1 = checkmark, -1 = X); changing it updates this one row. */
export interface ChatMotionVotes {
  id: Generated<number>;
  motion_id: number;
  user_id: number;
  vote: number;
  updated_at: string;
}

/** 22.082 (Salem I.6): each Sister Union page's chat title and background pictures, set by user id 1 in the Admin Hub. */
export interface ChatroomLooks {
  page: number;
  title: string | null;
  room_titles: string | null; // JSON {"1": "…", … "7": "…"}
  bg1: string | null; // JSON list of picture addresses (one is picked each time the chat opens)
  bg2: string | null;
  bg3: string | null;
  bg4: string | null;
  merge_mode: Generated<string>; // 'none' | 'all' (1–4 as one picture) | '1and3' (chat + right panel as one picture)
  room_descriptions?: string | null; // 22.083: JSON {"1": "…", … "7": "…"}
  updated_at: string | null;
  updated_by: number | null;
}

/** 22.082: one-time jobs of the chatrooms that must never run twice (archive move, background fill). */
export interface ChatInitMarkers {
  name: string;
  done_at: Generated<string | null>;
}

/** 13.055: one member's 👍 (1) or 👎 (-1) on a chat-room message. */
export interface ChatMessageVotes {
  id: Generated<number>;
  message_id: number;
  user_id: number;
  vote_type: number;
  created_at: Generated<string | null>;
}

/** 13.055: people the maker of a member-made chat room (user_chatrooms) banned from it. */
export interface UserChatroomBans {
  id: Generated<number>;
  room_id: number;
  user_id: number;
  banned_by: number;
  created_at: Generated<string | null>;
  banned_anonymously: Generated<number>; // 22.003 (Quest 30): banned by an anonymous message; the maker never sees who
}

export interface Reports {
  id: Generated<number>;
  reporter_id: number;
  reported_id: number | null;
  reason: string;
  images: string | null;
  created_at: Generated<string | null>;
  // 13.044: where it was reported from, a copy of what was reported, and the admin's review
  context: string | null;
  evidence: string | null;
  status: Generated<string>;
  handled_by: number | null;
  handled_at: string | null;
  reason_kind?: string | null; // 22.083: spam | hate | scam | personal-info | other
}

// 13.044: direct messages between friends
export interface FriendMessages {
  id: Generated<number>;
  sender_id: number;
  receiver_id: number;
  content: string;
  created_at: Generated<string | null>;
  read_at: string | null;
}

// 13.044: "talking bans" set by the top admin from a report (no chat, DMs, friend requests, World Feed posts/comments)
export interface CommunityBans {
  id: Generated<number>;
  user_id: number;
  report_id: number | null;
  banned_by: number | null;
  created_at: Generated<string | null>;
}

export interface CommunityModerationLog {
  id: Generated<number>;
  report_id: number | null;
  admin_id: number;
  action: string;
  target_user_id: number | null;
  created_at: Generated<string | null>;
}

export interface UserChatrooms {
  id: Generated<number>;
  creator_id: number;
  title: string;
  password: string | null;
  allow_anonymous: Generated<Boolean>;
  background_color: string | null;
  font_color: string | null;
  created_at: Generated<string | null>;
  last_active_at: Generated<string | null>;
  is_private?: Generated<number>; // 22.083: 1 = only the maker and friends with an invite link can go in
}

export interface Users {
  id: Generated<number>;
  username: string;
  password: string;
  email: string | null;
  phone_number: string | null;
  profile_image_url: string | null;
  cover_photo_url: string | null;
  is_high_high_high_admin: Boolean;
  is_high_high_admin: Boolean;
  is_high_admin: Boolean;
  is_special_user: Boolean;
  is_special_special_user: Boolean;
  is_special_special_special_user: Boolean;
  is_blocked: Boolean;
  is_banned_from_chatrooms: Boolean;
  permabanned_at?: string | null; // 22.083: when the current PermaBan started (one appeal per ban)
  ban_appeal_blocked?: Generated<number>; // 22.083: 1 = user id 1 kept the ban: no log-in, no appeal, no umiMail
  is_permabanned?: Generated<number>; // 13.047: 1 = PermaBanned (uHub closed); set to 0 by hand to undo (site-bans.ts)
  is_banned_from_umimatch?: Generated<number>; // 13.047: 1 = removed from UmiMatch
  personal_data_purged_at?: string | null; // 21.027 (Salem J): leftover personal data erased 30 days after the delete
  account_deleted_at?: string | null; // 13.059 (Salem DD): the member deleted their account (username kept so it is never re-created)
  radio_favorites_public?: Generated<number>; // 13.054: 1 = show my UnionRadio favorites + Top 3 on my profile
  is_banned_from_chats?: Generated<number>; // 13.055: 1 = may read but not write in the uHome-Hub chat rooms (site-bans.ts)
  is_banned_from_worldfeed?: Generated<number>; // 13.055: 1 = may read but not post/reply/vote on the World Feed
  unionradio_takeover?: Generated<number>; // 13.056: 1 (default) = while something is live, UnionRadio takes over the UnionNews top
  token_version?: Generated<number>; // 21.002: raised to end every older login token (session-cookie.ts)
  // 22.034 (v3.6.6, Salem C): limited admins (admin-roles.ts). 0/1 switches, flipped by hand in uhub-sqlite-web if needed.
  is_traffic_viewer?: Generated<number>; // 1 = may open the Traffic button (every page a top admin who is not user id 1 sees)
  is_radio_moderator?: Generated<number>; // 1 = Admin Hub → UnionRadio#15 moderation (delete entries, radio-ban the recorder)
  is_limited_admin?: Generated<number>; // 1 = a high-high admin who reaches ONLY the switches above (regional stores 1–30 stay closed)
  is_banned_from_unionradio?: Generated<number>; // 1 = may listen/watch, but not share, vote or comment on UnionRadio#15 / unionTV#15
  is_new_user: Boolean;
  // README-UnionWaterfall11.md (V5.01.01): UnionWaterfall#11 business tiers (scripts/init-waterfall.cjs; kept true by waterfall.ts).
  is_business_user?: Generated<number>; // 1 = a business user id 1 verified
  is_high_business_user?: Generated<number>; // 1 = High Business ($20 a month in unionDollars) running now
  is_high_high_business_user?: Generated<number>; // 1 = High-High Business ($100 a week) running now
  is_high_high_high_business_user?: Generated<number>; // 1 = High-High-High Business ($100 a day) running now
  waterfall_hide_shares?: Generated<number>; // W.002: ~~1 = job shares hidden from the profile U$ grid~~ (W.011: no longer read; see waterfall_show_shares)
  waterfall_show_shares?: Generated<number>; // W.011 (Salem G): 1 = job shares shown on the profile U$ grid; 0 (the default) = hidden
  signed_up_at?: string | null; // 13.045: sign-up time (UTC) for "came back after 1/7/30 days"; NULL for older accounts
}

export interface MainHubUpgradeV001ForProductTrash {
  id: Generated<number>;
  product_id: number;
  user_id: number;
  deleted_at: string | null;
}

export interface MainHubUpgradeV001ForInternalCart {
  id: Generated<number>;
  user_id: number;
  product_id: number;
  quantity: Generated<number>;
  added_at: string | null;
  saved_for_later: Generated<number>;
  carousel_item_id: number | null;
  item_name: string | null;
  item_price: string | null;
  item_image_url: string | null;
  item_sku: string | null;
}

export interface MainHubUpgradeV001ForLookingFor {
  id: Generated<number>;
  user_id: number;
  store_id: number;
  item_name: string;
  description: string | null;
  created_at: string | null;
}

export interface MainHubUpgradeV001ForStores {
  id: Generated<number>;
  store_number: number;
  store_name: string;
  store_type: string;
  chatroom_id: number | null;
  description: string | null;
  created_at: string | null;
}

export interface UserStores {
  id: Generated<number>;
  user_id: number;
  name: string;
  subtitle: string | null;
  description: string | null;
  badge_url: string | null;
  banner_url: string | null;
  created_at: Generated<string | null>;
}

export interface ChatMessageArchives {
  id: Generated<number>;
  room: string;
  archived_messages: string;
  archived_at: Generated<string | null>;
}

export interface ChatResetSchedule {
  id: Generated<number>;
  room: string;
  timezone: string;
  last_reset_at: Generated<string | null>;
}

// ✅ MOVED HERE: This interface must be defined BEFORE the DB interface
export interface ChatroomUnreadStatus {
  id: Generated<number>;
  user_id: number;
  chatroom_room_name: string;
  has_unread: Generated<Boolean>;
}

export interface AnonymousCounter {
  id: Generated<number>;
  room: string;
  count: Generated<number>;
  last_reset_at: Generated<string | null>;
}

// Add these new interfaces before the DB interface

export interface MemeImplementation001Posts {
  id: Generated<number>;
  user_id: number | null;
  title: string;
  description: string | null;
  upvotes: Generated<number>;
  downvotes: Generated<number>;
  created_at: Generated<string | null>;
  is_edited: Generated<Boolean>;
  auto_reported: Generated<number>; // 13.059 (Salem B.2.5): an automatic report (10 net 👎) was already sent
}

export interface SocialMediaPosts {
  id: Generated<number>;
  user_id: number;
  content: string;
  upvotes: Generated<number>;
  downvotes: Generated<number>;
  created_at: Generated<string | null>;
  is_edited: Generated<Boolean>;
  auto_reported?: Generated<number>; // 13.055: an automatic report (10 net thumbs down) was already sent
}

export interface SocialMediaPostVotes {
  id: Generated<number>;
  post_id: number;
  user_id: number;
  vote_type: -1 | 1;
  created_at: Generated<string | null>;
}

export interface SocialMediaPostFavorites {
  id: Generated<number>;
  post_id: number;
  user_id: number;
  created_at: Generated<string | null>;
}

export interface SocialMediaPostComments {
  id: Generated<number>;
  post_id: number;
  user_id: number | null;
  content: string;
  created_at: Generated<string | null>;
}

export interface UserPrivacySettings {
  user_id: number;
  allow_logged_in_friends_list: Generated<Boolean>;
  allow_anonymous_posts: Generated<Boolean>;
  allow_anonymous_interactions: Generated<Boolean>;
}

export interface SocialMediaPostAnonymousVotes {
  id: Generated<number>;
  post_id: number;
  visitor_id: string;
  vote_type: -1 | 1;
  created_at: Generated<string | null>;
}

export interface UserBroadcasts {
  id: Generated<number>;
  user_id: number;
  name: string;
  created_at: Generated<string | null>;
  cover_image_url: string | null; // README 13.053
  description: string | null; // README 13.058 (Salem N): the broadcast's own description
  banner_url: string | null; // 13.058: cover banner
  logo_url: string | null; // 13.058: cover logo
  title_edits: Generated<number>; // 13.058: title changes so far (3 in the broadcast's lifetime)
  medium: Generated<string>; // 13.059: 'radio' (UnionRadio#15 broadcast) | 'tv' (unionTV#15 show, 3 per member)
  is_anonymous: Generated<number>; // 13.059: 1 = shown as "Anonymous" (admins still see who)
}

export interface UserBroadcastEpisodes {
  id: Generated<number>;
  broadcast_id: number;
  user_id: number;
  name: string;
  description: string | null;
  media_url: string | null;
  media_type: string | null;
  cover_image_url: string | null;
  scheduled_at: string | null;
  tags: string | null;
  website: string | null;
  upvotes: Generated<number>;
  downvotes: Generated<number>;
  is_edited: Generated<Boolean>;
  last_played_at: string | null;
  play_count: Generated<number>;
  created_at: Generated<string | null>;
  kind: Generated<string>; // README 13.053: 'episode' | 'talk' (talks: broadcast_id 0)
  duration_seconds: number | null; // README 13.053
  auto_reported?: Generated<number>; // 13.055: an automatic report (10 net thumbs down) was already sent
  description_edited_at: string | null; // 13.058 (Salem N): set when the description changed after it aired ("Description Edited")
  is_adult: Generated<number>; // 13.059 (Salem C): 1 = "Is this 18+?" yes (the +18 sign shows while it airs)
  is_anonymous: Generated<number>; // 13.059 (Salem B.2.7): "Post Anonymously?" (admins still see who)
  anon_poster_id: number | null; // 13.059: AnonymousPosters.id when a logged-out visitor posted (user_id 0)
  processing: Generated<number>; // 13.059: 1 = the video is still being turned into MP4 (not on air yet)
  processing_source: string | null; // 13.059: the received file waiting to be processed (outside the served folders)
  title_edits: Generated<number>; // 13.059: title changes after it aired (unionTV episodes: 3 in its lifetime)
  posted_from: string | null; // 22.029: 'frontpage' = made with the big platinum record button at the top of the phone layout
}

export interface UserBroadcastFollows { // 13.059: following a show (radio or TV): umiMail when it gets a new episode or changes
  id: Generated<number>;
  user_id: number;
  broadcast_id: number;
  created_at: Generated<string | null>;
}

export interface UserEpisodeFollows { // 13.059: following one episode: umiMail on its comments and changes
  id: Generated<number>;
  user_id: number;
  episode_id: number;
  created_at: Generated<string | null>;
}

export interface AnonymousPosters { // 13.059: logged-out visitors who posted a Share-A-Thought / Go-Live! (when the Admin Hub allows it)
  id: Generated<number>;
  visitor_key: string;
  address_hash: string | null;
  created_at: Generated<string>;
  last_post_at: string | null;
  post_count: Generated<number>;
  is_banned: Generated<number>;
}

export interface LoginAttempts { // 13.059 (Quest 29): 5 wrong passwords = locked 3 hours (per username and per address)
  id: Generated<number>;
  key: string;
  failures: Generated<number>;
  first_failure_at: string | null;
  locked_until: string | null;
  updated_at: Generated<string>;
}

export interface SignupsByAddress { // 13.059 (Quest 29): sign-ups per address (10 in 30 days, 20 ever)
  id: Generated<number>;
  address_hash: string;
  user_id: number | null;
  created_at: Generated<string>;
}

export interface UserBroadcastEpisodePlays {
  id: Generated<number>;
  episode_id: number;
  completed_at: Generated<string | null>;
}

export interface UserBroadcastEpisodeMedia {
  id: Generated<number>;
  episode_id: number;
  media_url: string;
  media_type: string;
  display_order: Generated<number>;
}

export interface UserBroadcastEpisodeVotes {
  id: Generated<number>;
  episode_id: number;
  user_id: number;
  vote_type: -1 | 1;
  created_at: Generated<string | null>;
}

export interface UhubManagedCarouselItems {
  id: Generated<number>;
  slot: 'left' | 'left-top' | 'right' | 'cover' | 'bottom' | 'center' | 'page-about' | 'page-terms' | 'page-welcome' | 'uhome-hub-buttons';
  image_url: string;
  title: string | null;
  description: string | null;
  price: string | null;
  website: string | null;
  button_number: Generated<number | null>;
  display_order: number;
  created_at: Generated<string | null>;
}

export interface UmiMatchProfiles {
  id: Generated<number>;
  user_id: number;
  bio: string | null;
  city: string | null;
  gender: string | null;
  interested_in: string | null;
  max_distance: Generated<number>;
  allow_anyone: Generated<Boolean>;
  image1: string | null;
  image2: string | null;
  image3: string | null;
  image4: string | null;
  image5: string | null;
  is_enrolled: Generated<Boolean>;
  deleted_at: string | null;
  created_at: Generated<string | null>;
  // Quest 62 (README 13.040)
  priority_image: Generated<string | null>;
  area_lat: number | null;
  area_lng: number | null;
  adult_confirmed_at: string | null;
  terms_accepted_at: string | null;
  // 13.041
  notify_opt_in: Generated<number>;
  notify_asked_at: string | null;
  last_swipe_id: number | null;
  last_ip: string | null;
  // 13.042 (JSON text columns: prompts [{q,a}], photo_backs [5 strings], interest_tags [3 strings], intention_filter [..], search_shape [[lat,lng]..])
  prompts: string | null;
  voice_file: string | null;
  voice_at: string | null;
  photo_backs: string | null;
  interest_tags: string | null;
  intention: string | null;
  intention_filter: string | null;
  search_mode: Generated<string>;
  search_shape: string | null;
  region: string | null;
  hide_town: Generated<number>;
  hide_marker: Generated<number>;
  onscreen_keys: Generated<number>;
  undiscoverable: Generated<number>; // 13.050: 1 = taking a break (left out of Discover, map, new swipes)
}

// 13.042: who flipped which photo (the owner sees a count per photo in Settings).
export interface UmiMatchPhotoFlips {
  owner_id: number;
  viewer_id: number;
  photo_slot: string;
  created_at: Generated<string | null>;
}

// 13.042: each Supah-Interested used (3 per 24 hours; changing it into a like doesn't give it back, Undo does).
export interface UmiMatchSupahUses {
  id: Generated<number>;
  user_id: number;
  target_user_id: number;
  created_at: Generated<string | null>;
}

// 13.042: one reaction per member per message.
export interface UmiMatchReactions {
  message_id: number;
  user_id: number;
  emoji: string;
  created_at: Generated<string | null>;
}

// 13.042: words that put a scam warning on a message (admin-editable).
export interface UmiMatchScamWords {
  id: Generated<number>;
  word: string;
  added_by: number | null;
  created_at: Generated<string | null>;
}

// 13.042: one row per pair that has played; game_match = matched by both swiping down (chat opens after 90 s of play).
export interface UmiMatchPairs {
  user_low: number;
  user_high: number;
  game_match: Generated<number>;
  play_seconds: Generated<number>;
  last_move_at: string | null;
  chat_unlocked_at: string | null;
  art_done: Generated<number>; // 13.043: Make Art Together was played (once per match)
}

// 13.043: voice notes (one a day; sending one = a like). status: new | kept | deleted | reported. Kept at most 7 days
// (reported ones until the admin closes the report). The file lives in DATA_DIRECTORY/umimatch-voice (no public address).
export interface UmiMatchVoiceNotes {
  id: Generated<number>;
  sender_id: number;
  receiver_id: number;
  file: string | null;
  status: Generated<string>;
  heard_at: string | null;
  report_id: number | null;
  created_at: Generated<string | null>;
}

// 13.043: reaction emojis the UmiMatch admin uploaded (key = "c<id>"; hidden = no longer offered, old reactions still show).
export interface UmiMatchCustomReactions {
  id: Generated<number>;
  label: string;
  file: string;
  hidden: Generated<number>;
  added_by: number | null;
  created_at: Generated<string | null>;
}

// 13.042: games between two matches (tic-tac-toe for now). state = JSON.
export interface UmiMatchGames {
  id: Generated<number>;
  user_low: number;
  user_high: number;
  kind: string;
  state: string;
  turn_user_id: number | null;
  status: Generated<string>;
  winner_id: number | null;
  created_at: Generated<string | null>;
  updated_at: Generated<string | null>;
}

export interface UmiMatchBans {
  id: Generated<number>;
  user_id: number | null;
  ip: string | null;
  kind: 'removed' | 'permaban';
  report_id: number | null;
  banned_by: number;
  created_at: Generated<string | null>;
}

export interface UmiMatchModerationLog {
  id: Generated<number>;
  report_id: number | null;
  admin_id: number;
  action: string;
  target_user_id: number | null;
  created_at: Generated<string | null>;
}

export interface UmiMatchBlocks {
  id: Generated<number>;
  user_id: number;
  blocked_user_id: number;
  created_at: Generated<string | null>;
}

export interface UmiMatchReports {
  id: Generated<number>;
  reporter_id: number;
  reported_user_id: number;
  reason: string;
  details: string | null;
  profile_json: string | null;
  messages_json: string | null;
  created_at: Generated<string | null>;
  reviewed_at: string | null;
  // 13.041: open | archived | deleted | removed | permabanned; closed ones are packed (gzip) weekly
  status: Generated<string>;
  action_at: string | null;
  packed: Buffer | null;
  packed_at: string | null;
}

export interface UmiMatchSwipes {
  id: Generated<number>;
  user_id: number;
  target_user_id: number;
  action: 'like' | 'skip' | 'super' | 'game'; // 'super' = Supah-Interested (13.041); 'game' = game invite (13.042)
  created_at: Generated<string | null>;
  note: string | null; // 13.042: a note sent with a like on one prompt answer
  prompt_index: number | null;
  photo_index: number | null; // 13.043: a like on one photo (index in their shown photo order), note in `note`
}

export interface UmiMatchMessages {
  id: Generated<number>;
  sender_id: number;
  receiver_id: number;
  content: string;
  created_at: Generated<string | null>;
  read_at: string | null;
  scam_warning: Generated<number>; // 13.042
}

export interface DeletedUmiMatchAccounts {
  id: Generated<number>;
  user_id: number;
  profile_json: string | null;
  swipes_json: string | null;
  messages_json: string | null;
  deleted_at: Generated<string | null>;
  packed: Buffer | null; // 13.041 weekly packing
  packed_at: string | null;
}

export interface DeletedUserAccounts {
  id: Generated<number>;
  user_id: number;
  user_json: string | null;
  deleted_at: Generated<string | null>;
}

export interface MillionPixels {
  id: Generated<number>;
  x: number;
  y: number;
  color: string;
  change_count: Generated<number>;
  next_cost_tickets: Generated<number>;
  last_changed_by: number | null;
  last_changed_at: string | null;
  created_at: Generated<string | null>;
}

export interface MillionPixelHistory {
  id: Generated<number>;
  pixel_x: number;
  pixel_y: number;
  change_number: number;
  color: string;
  changed_by_user_id: number;
  changed_at: Generated<string | null>;
}

export interface MillionPixelUserTickets {
  id: Generated<number>;
  user_id: number;
  total_pixeltickets: Generated<number>;
  created_at: Generated<string | null>;
}

export interface UserBroadcastEpisodeFavorites {
  id: Generated<number>;
  episode_id: number;
  user_id: number;
  created_at: Generated<string | null>;
}

// README 13.053 (UnionRadio)
export interface UserBroadcastFavorites {
  id: Generated<number>;
  broadcast_id: number;
  user_id: number;
  created_at: Generated<string | null>;
}

export interface UserBroadcasterFollows {
  id: Generated<number>;
  broadcaster_id: number;
  follower_id: number;
  created_at: Generated<string | null>;
}

// README 13.054: reports name the episode/broadcast by ID (admins only); Top 3 picks on a member's profile.

// 13.056: Admin Hub site settings (site-settings.ts), one row per setting; value is JSON.
// README 13.058 (Salem N): umiMail. owner_id = whose mailbox; folder inbox | sent; kind notice (from Uminion: something new from a
// member or broadcast you follow, a broadcast's new title) | mail (member to member). expires_at = created + 3 days, or saved + 3 years.
export interface UmiMail {
  id: Generated<number>;
  owner_id: number;
  folder: Generated<string>;
  kind: Generated<string>;
  from_user_id: number | null;
  to_user_id: number | null;
  subject: string;
  body: Generated<string>;
  link: string | null;
  created_at: Generated<string>;
  read_at: string | null;
  saved_at: string | null;
  expires_at: string;
}

export interface SiteSettings {
  key: string;
  value: string;
  updated_at: Generated<string | null>;
  updated_by: number | null;
}

// 13.056 (Salem MM): what was deleted (30 net thumbs down, or an admin). is_deleted 1 = gone from the site; set it to 0 and
// soft-delete.ts puts the saved rows back (within a minute). saved_rows = JSON {table: rows[]}.
// 22.034 (v3.6.6, Salem C): every delete / radio ban / lifted ban made from Admin Hub → UnionRadio#15 moderation.
export interface RadioModerationLog {
  id: Generated<number>;
  at: Generated<string>;
  moderator_id: number;
  action: string; // delete | ban | unban
  episode_id: number | null;
  target_user_id: number | null; // the recorder (kept even when the entry was anonymous; never shown to a limited moderator)
  was_anonymous: Generated<number>;
  title: string | null;
  score: number | null; // 👎 − 👍 when it was acted on
  reason: string | null;
}

export interface DeletedContent {
  id: Generated<number>;
  kind: string; // episode | chat | worldfeed | comment
  item_id: number;
  title: string | null;
  owner_id: number | null;
  reason: string | null;
  deleted_by: number | null;
  deleted_at: Generated<string | null>;
  is_deleted: Generated<number>;
  restored_at: string | null;
  restore_note: string | null;
  saved_rows: string;
}

export interface UnionRadioTopPicks {
  id: Generated<number>;
  user_id: number;
  slot: number; // 1-3
  episode_id: number | null;
  broadcast_id: number | null;
  created_at: Generated<string | null>;
}

export interface UnionRadioReminders {
  id: Generated<number>;
  episode_id: number;
  user_id: number;
  created_at: Generated<string | null>;
}

export interface UserBroadcastEpisodeComments {
  id: Generated<number>;
  episode_id: number;
  user_id: number | null;
  content: string;
  created_at: Generated<string | null>;
}

export interface MemeImplementation001Images {
  id: Generated<number>;
  post_id: number;
  image_url: string;
  title: string | null;
  description: string | null;
  display_order: Generated<number>;
  created_at: Generated<string | null>;
}

export interface MemeImplementation001Comments {
  id: Generated<number>;
  post_id: number;
  user_id: number | null;
  title: string | null;
  description: string | null;
  image_url: string | null;
  upvotes: Generated<number>;
  downvotes: Generated<number>;
  created_at: Generated<string | null>;
  is_deleted: Generated<number>;
}

export interface MemeImplementation001PostVotes {
  id: Generated<number>;
  post_id: number;
  user_id: number;
  vote_type: -1 | 1;
  created_at: Generated<string | null>;
}

export interface MemeImplementation001CommentVotes {
  id: Generated<number>;
  comment_id: number;
  user_id: number;
  vote_type: -1 | 1;
  created_at: Generated<string | null>;
}

// 13.046: views per post per day (memebox.sqlite; counts only).
export interface MemeBoxPostViews {
  post_id: number;
  day: string;
  views: Generated<number>;
}

// 13.046: user 3's uploads of more than 20 files, posted 20 at a time, 5 minutes apart (memebox.sqlite; memes.ts).
export interface MemeBoxPostQueue {
  id: Generated<number>;
  user_id: number;
  title: string;
  description: string | null;
  images: string; // JSON list of /api/uploads/memes/... addresses, already cleaned and stored
  publish_at: number; // ms since 1970
  created_at: Generated<string>;
  post_id: number | null;
  published_at: number | null;
  error: string | null;
}

export interface MemeImplementation001Favorites {
  id: Generated<number>;
  post_id: number;
  user_id: number;
  created_at: Generated<string | null>;
}

// ✅ Now the DB interface can reference ChatroomUnreadStatus
export interface DB {
  ArchiveImagesForUnionNews14: {
    image_id: number;
    archived_at: Generated<string>;
  };
  anonymous_counter: AnonymousCounter;
  blocked_users: BlockedUsers;
  friends: Friends;
  MainHubUpgradeV001ForBroadcasts: MainHubUpgradeV001ForBroadcasts;
  MainHubUpgradeV001ForCartItems: MainHubUpgradeV001ForCartItems;
  MainHubUpgradeV001ForEpisodeImages: MainHubUpgradeV001ForEpisodeImages;
  MainHubUpgradeV001ForEpisodes: MainHubUpgradeV001ForEpisodes;
  MainHubUpgradeV001ForEpisodeTags: MainHubUpgradeV001ForEpisodeTags;
  MainHubUpgradeV001ForProducts: MainHubUpgradeV001ForProducts;
  MainHubUpgradeV001ForProductTrash: MainHubUpgradeV001ForProductTrash;
  MainHubUpgradeV001ForInternalCart: MainHubUpgradeV001ForInternalCart;
  MainHubUpgradeV001ForLookingFor: MainHubUpgradeV001ForLookingFor;
  MainHubUpgradeV001ForStores: MainHubUpgradeV001ForStores;
  chat_message_archives: ChatMessageArchives;
  chat_reset_schedule: ChatResetSchedule;
  chatroom_unread_status: ChatroomUnreadStatus;
  messages: Messages;
  ChatArchiveMessages: ChatArchiveMessages;
  ChatPageReads: ChatPageReads;
  ChatMotions: ChatMotions;
  ChatMotionVotes: ChatMotionVotes;
  ChatroomLooks: ChatroomLooks;
  ChatInitMarkers: ChatInitMarkers;
  ChatRoomFollows: ChatRoomFollows; // 22.083
  ChatFollowSettings: ChatFollowSettings; // 22.084: the umiMail switch for followed rooms
  ChatPictures: ChatPictures;
  LinkPreviews: LinkPreviews;
  ChatRaidLocks: ChatRaidLocks;
  ChatHoldWords: ChatHoldWords;
  ChatHeldMessages: ChatHeldMessages;
  ChatDownvoteLog: ChatDownvoteLog;
  ChatDailyStats: ChatDailyStats;
  BanAppeals: BanAppeals;
  user_chatroom_members: UserChatroomMembers;
  ChatroomInvites: ChatroomInvites;
  ChatReplyTokens: ChatReplyTokens;
  reports: Reports;
  FriendMessages: FriendMessages;
  CommunityBans: CommunityBans;
  CommunityModerationLog: CommunityModerationLog;
  user_chatrooms: UserChatrooms;
  user_chatroom_bans: UserChatroomBans;
  ChatMessageVotes: ChatMessageVotes;
  users: Users;
  user_stores: UserStores;
  MemeImplementation001Posts: MemeImplementation001Posts;
  MemeImplementation001Images: MemeImplementation001Images;
  MemeImplementation001Comments: MemeImplementation001Comments;
  MemeImplementation001PostVotes: MemeImplementation001PostVotes;
  MemeImplementation001CommentVotes: MemeImplementation001CommentVotes;
  MemeImplementation001Favorites: MemeImplementation001Favorites;
  MemeBoxPostViews: MemeBoxPostViews;
  MemeBoxPostQueue: MemeBoxPostQueue;
  SocialMediaPosts: SocialMediaPosts;
  SocialMediaPostVotes: SocialMediaPostVotes;
  SocialMediaPostFavorites: SocialMediaPostFavorites;
  SocialMediaPostComments: SocialMediaPostComments;
  UserPrivacySettings: UserPrivacySettings;
  SocialMediaPostAnonymousVotes: SocialMediaPostAnonymousVotes;
  UserBroadcasts: UserBroadcasts;
  UserBroadcastEpisodes: UserBroadcastEpisodes;
    UserBroadcastEpisodePlays: UserBroadcastEpisodePlays;
  UserBroadcastEpisodeMedia: UserBroadcastEpisodeMedia;
  UserBroadcastEpisodeVotes: UserBroadcastEpisodeVotes;
  UhubManagedCarouselItems: UhubManagedCarouselItems;
  UmiMatchProfiles: UmiMatchProfiles;
  UmiMatchSwipes: UmiMatchSwipes;
  UmiMatchMessages: UmiMatchMessages;
  UmiMatchBlocks: UmiMatchBlocks;
  UmiMatchReports: UmiMatchReports;
  DeletedUmiMatchAccounts: DeletedUmiMatchAccounts;
  UmiMatchBans: UmiMatchBans;
  UmiMatchModerationLog: UmiMatchModerationLog;
  UmiMatchPhotoFlips: UmiMatchPhotoFlips;
  UmiMatchReactions: UmiMatchReactions;
  UmiMatchScamWords: UmiMatchScamWords;
  UmiMatchPairs: UmiMatchPairs;
  UmiMatchGames: UmiMatchGames;
  UmiMatchSupahUses: UmiMatchSupahUses;
  UmiMatchVoiceNotes: UmiMatchVoiceNotes;
  UmiMatchCustomReactions: UmiMatchCustomReactions;
  DeletedUserAccounts: DeletedUserAccounts;
  MillionPixels: MillionPixels;
  MillionPixelHistory: MillionPixelHistory;
  MillionPixelUserTickets: MillionPixelUserTickets;
  UserBroadcastEpisodeFavorites: UserBroadcastEpisodeFavorites;
  UserBroadcastEpisodeComments: UserBroadcastEpisodeComments;
  UserBroadcastFavorites: UserBroadcastFavorites;
  UserBroadcasterFollows: UserBroadcasterFollows;
  UnionRadioReminders: UnionRadioReminders;
  UnionRadioTopPicks: UnionRadioTopPicks;
  SiteSettings: SiteSettings; // 13.056
  UmiMail: UmiMail; // 13.058
  UserBroadcastFollows: UserBroadcastFollows; // 13.059
  UserEpisodeFollows: UserEpisodeFollows; // 13.059
  AnonymousPosters: AnonymousPosters; // 13.059
  LoginAttempts: LoginAttempts; // 13.059
  SignupsByAddress: SignupsByAddress; // 13.059
  DeletedContent: DeletedContent; // 13.056
  RadioModerationLog: RadioModerationLog; // 22.034
  // 21.003 (V3.06): scripts/init-v306.cjs
  UhubDataMigrations: UhubDataMigrations;
  SecretSettings: SecretSettings;
  UmiMailQueue: UmiMailQueue;
  UmiMailImmediateUse: UmiMailImmediateUse;
  WooProducts: WooProducts;
  StoreOrders: StoreOrders;
  StoreOrderLines: StoreOrderLines;
  SellerEscrow: SellerEscrow;
  SellerWithdrawals: SellerWithdrawals; // 22.047
  UnionDollarLog: UnionDollarLog; // 22.047
  StoreMailRecords: StoreMailRecords; // 22.048
  WelcomeGifts: WelcomeGifts; // 22.050
  PushDevices: PushDevices; // 22.058
  PushPreferences: PushPreferences; // 22.058
  SellerDebtPayoffs: SellerDebtPayoffs; // 22.047
  SellerWithdrawalAllocations: SellerWithdrawalAllocations; // 22.047
  StoreActionLog: StoreActionLog;
  PixelTicketLedger: PixelTicketLedger;
  GardenBuxComments: GardenBuxComments; // 22.044
  GardenBuxCommentVotes: GardenBuxCommentVotes; // 22.044
  MillionPixelPaintLog: MillionPixelPaintLog; // 22.044
  UserInventoryItems: UserInventoryItems; // 22.038
  UserInventoryLedger: UserInventoryLedger; // 22.038
  UnionTokenLog: UnionTokenLog; // 22.082
  UminionUnionTokenWallet: UminionUnionTokenWallet; // 22.082
  GardenBuxPosts: GardenBuxPosts; // 22.041 TheGardenBux
  WaterfallPosts: WaterfallPosts; // README-UnionWaterfall11.md (V5.01.01) UnionWaterfall#11
  WaterfallApplications: WaterfallApplications;
  WaterfallProfiles: WaterfallProfiles;
  WaterfallBusinesses: WaterfallBusinesses;
  WaterfallTierPayments: WaterfallTierPayments;
  WaterfallSeen: WaterfallSeen;
  WaterfallDaily: WaterfallDaily;
  WaterfallThreads: WaterfallThreads;
  WaterfallMessages: WaterfallMessages;
  WaterfallBans: WaterfallBans;
  WaterfallReports: WaterfallReports;
  WaterfallAdminLog: WaterfallAdminLog;
  WaterfallRoles: WaterfallRoles; // v5.01.09 SOOOSMALLPATCH (README-UnionWaterfall11.md W.009)
  WaterfallResumeLog: WaterfallResumeLog;
  WaterfallAiMails: WaterfallAiMails;
  WaterfallSettings: WaterfallSettings;
  GardenBuxMedia: GardenBuxMedia; // 22.041
  GardenBuxVotes: GardenBuxVotes; // 22.041
  GardenBuxRewards: GardenBuxRewards; // 22.041
  GardenBuxBans: GardenBuxBans; // 22.041
  GardenBuxReports: GardenBuxReports; // 22.041
  GardenBuxAdminLog: GardenBuxAdminLog; // 22.041
  WalletLedger: WalletLedger; // 21.026
  SellerEscrowPhotos: SellerEscrowPhotos; // 21.029
}

// ---- 21.003 (V3.06) tables: created in scripts/init-v306.cjs ----
export interface UhubDataMigrations { name: string; ran_at: Generated<string>; }
export interface SecretSettings { key: string; value: string; updated_at: Generated<string>; }
export interface UmiMailQueue {
  id: Generated<number>; kind: Generated<string>; from_user_id: number | null; to_user_id: number | null; recipients_json: string | null;
  subject: string; body: string; link: string | null; keep_saved: Generated<number>; immediate: Generated<number>; status: Generated<string>;
  attempts: Generated<number>; last_error: string | null; created_at: Generated<string>; deliver_by: string; delivered_at: string | null;
  no_phone?: Generated<number>; // 22.084: 1 = deliver without the umiMail phone buzz (a followed room's note already buzzed)
}
export interface UmiMailImmediateUse { id: Generated<number>; user_id: number; week_key: string; used_at: Generated<string>; }
export interface WooProducts {
  wc_id: number; parent_id: Generated<number>; type: Generated<string>; sku: string | null; sku_lower: string | null; name: Generated<string>;
  status: Generated<string>; price: string | null; regular_price: string | null; sale_price: string | null; stock_status: string | null;
  stock_quantity: number | null; purchasable: Generated<number>; virtual: Generated<number>; permalink: string | null; image_url: string | null;
  categories_json: string | null; attributes_json: string | null; uhub_product_id: number | null; pixeltickets: Generated<number>;
  synced_at: string; missing_since: string | null;
  uniontokens: Generated<number>; // 22.082: "5 -UnionToken" = 5
}
export interface StoreOrders {
  wc_order_id: number; status: string; is_paid: Generated<number>; currency: string | null; total_cents: Generated<number>;
  tax_cents: Generated<number>; shipping_cents: Generated<number>; refunded_cents: Generated<number>; payment_method: string | null;
  card_fee_cents: number | null; // 22.047: Stripe's real fee for the order (NULL = not known yet)
  buyer_user_id: number | null; created_at: string | null; paid_at: string | null; synced_at: string; delivered_at: string | null; retain_until: string;
}
export interface StoreOrderLines {
  id: Generated<number>; wc_order_id: number; wc_item_id: number; wc_product_id: number | null; wc_variation_id: number | null;
  sku: string | null; name: string | null; quantity: Generated<number>; line_cents: Generated<number>; tax_cents: Generated<number>;
  shipping_share_cents: Generated<number>; refunded_cents: Generated<number>; uhub_product_id: number | null; seller_user_id: number | null;
  kind: Generated<string>; pixeltickets_each: Generated<number>;
  uniontokens_each: Generated<number>; // 22.082
}
export interface SellerEscrow {
  id: Generated<number>; wc_order_id: number; wc_item_id: number; seller_user_id: number; uhub_product_id: number | null;
  gross_cents: number; seller_cents: number; union_cents: number; state: Generated<string>; carrier: string | null; tracking: string | null;
  tax_cents: Generated<number>; card_fee_cents: Generated<number>; card_fee_source: string | null; // 22.047: taken off the seller's side before 97/3
  proof_image_url: string | null; proof_at: string | null; approved_by: number | null; approved_at: string | null;
  payout_reference: string | null; payout_at: string | null; payout_error: string | null; refunded_at: string | null;
  created_at: Generated<string>; updated_at: Generated<string>; retain_until: string;
  // 21.026: a sale user id 1 denied (the buyer is refunded)
  denied_at: string | null; denied_reason: string | null; refund_state: string | null; refund_error: string | null; wc_refund_id: number | null;
  paid_out_cents: Generated<number>; // 22.047: sent to the seller so far (withdrawals fill it oldest sale first)
}
// 22.047 (Salem): a seller's withdrawal (held against "Approved to cash out" at once; no approval step).
export interface SellerWithdrawals {
  id: Generated<number>; seller_user_id: number; amount_cents: number; currency: Generated<string>; method: string; crypto_asset: string | null; crypto_network: string | null; crypto_address: string | null; fee_cents: Generated<number>;
  state: Generated<string>; request_key: string; reference: string | null; return_reason: string | null; provider: string | null;
  provider_ref: string | null; provider_status: string | null; provider_error: string | null; checked_at: string | null; decided_by: number | null;
  decided_at: string | null; created_at: Generated<string>; retain_until: string;
}
/** 22.048: a copy of every store umiMail as each person got it (receipts, sale / shipped / approved notices), append-only, 27 years. */
export interface StoreMailRecords {
  id: Generated<number>;
  user_id: number;
  kind: string;
  subject: string;
  body: string;
  link: string | null;
  wc_order_id: number | null;
  escrow_id: number | null;
  withdrawal_id: number | null;
  payoff_id: number | null;
  amounts_json: string | null;
  delivered: Generated<number>;
  created_at: Generated<string>;
  retain_until: string;
}

/** 22.050: the first 1,000 members' welcome gift (3 Black PixelTickets), once per member. */
export interface WelcomeGifts { user_id: number; place: number; tickets: number; created_at: Generated<string>; }

export interface UnionDollarLog {
  id: Generated<number>; user_id: number; delta_cents: number; balance_after_cents: number; kind: string; purpose: string | null; ref: string;
  escrow_id: number | null; wc_order_id: number | null; withdrawal_id: number | null; detail_json: string | null; created_at: Generated<string>;
}
export interface SellerDebtPayoffs {
  id: Generated<number>; user_id: number; method: string; request_key: string; owed_cents: number; pay_cents: number; writeoff_cents: Generated<number>;
  tickets: Generated<number>; rounding_penalty_cents: Generated<number>; // 22.048: the roundingUpPenaltyFee
  state: Generated<string>; wc_order_id: number | null; created_at: Generated<string>; paid_at: string | null;
}
export interface SellerWithdrawalAllocations { id: Generated<number>; withdrawal_id: number; escrow_id: number; cents: number; created_at: Generated<string>; }
export interface StoreActionLog {
  id: Generated<number>; action_key: string; kind: string; ref: string | null; state: Generated<string>; category: Generated<string>;
  detail_json: string | null; error: string | null; attempts: Generated<number>; created_at: Generated<string>; updated_at: Generated<string>;
  retain_until: string;
}
// 21.026: every movement of money between UnionWallet (held / own) and the sellers. Balance = SUM(delta_cents).
export interface SellerEscrowPhotos { id: Generated<number>; escrow_id: number; file_name: string; bytes: Generated<number>; created_at: Generated<string>; retain_until: string; }
export interface WalletLedger {
  id: Generated<number>; account: string; user_id: number | null; delta_cents: number; currency: Generated<string>; reason: string; ref: string;
  wc_order_id: number | null; escrow_id: number | null; created_at: Generated<string>; retain_until: string;
}
// 22.038: the inventory any button can add to (server/inventory.ts; tables made in scripts/init-sweep-batches.cjs).
export interface UserInventoryItems {
  id: Generated<number>; user_id: number; kind: string; item_key: string; name: string | null; quantity: Generated<number>;
  created_at: Generated<string | null>; updated_at: Generated<string | null>;
}
export interface UserInventoryLedger {
  id: Generated<number>; user_id: number; kind: string; item_key: string; delta: number; reason: string | null; ref: string; source: string | null;
  created_at: Generated<string>;
}
// 22.082 (MiiiiniPatch): every unionToken try (server/union-tokens.ts), and the uminionUnionTokenWallet where spent tokens go.
export interface UnionTokenLog {
  id: Generated<number>; user_id: number | null; world: string | null; what: string; tokens: Generated<number>; source: string; result: string;
  reason: string | null; ref: string | null; balance_after: number | null; created_at: Generated<string>;
}
export interface UminionUnionTokenWallet {
  id: Generated<number>; tokens: number; from_user_id: number | null; world: string | null; what: string; source: string; ref: string; created_at: Generated<string>;
}
export interface PixelTicketLedger { id: Generated<number>; user_id: number; delta: number; reason: string; ref: string; created_at: Generated<string>;
  source: string | null; balance_after: number | null; } // 22.040: where the tickets came from or went + the balance right after

// ---- 22.041 TheGardenBux tables: created in scripts/init-sweep-batches.cjs ----
export interface GardenBuxPosts {
  id: Generated<number>; user_id: number; caption: string | null; upvotes: Generated<number>; downvotes: Generated<number>; admin_bonus: Generated<number>;
  reported_at: string | null; created_at: Generated<string>;
  edited_at: string | null; // 22.044: set the first time the owner edits the description or the order (shows "Edited")
}
// ---- 22.044: comments on TheGardenBux posts + the append-only Million-Pixel paint log (scripts/init-sweep-batches.cjs) ----
export interface GardenBuxComments { id: Generated<number>; post_id: number; user_id: number; body: string; upvotes: Generated<number>; downvotes: Generated<number>; created_at: Generated<string>; picture_url: string | null; /* 22.046 */ }
export interface GardenBuxCommentVotes { id: Generated<number>; comment_id: number; post_id: number; user_id: number; vote: number; created_at: Generated<string>; }
export interface MillionPixelPaintLog {
  id: Generated<number>; user_id: number; username: string | null; pixel_x: number; pixel_y: number; layer: number; color: string;
  previous_color: string | null; tickets_spent: number | null; from_history: Generated<number>; painted_at: Generated<string>;
}
export interface GardenBuxMedia { id: Generated<number>; post_id: number; url: string; kind: string; display_order: Generated<number>; }
export interface GardenBuxVotes { id: Generated<number>; post_id: number; user_id: number; vote: number; created_at: Generated<string>; }
export interface GardenBuxRewards { id: Generated<number>; post_id: number; mark: number; user_id: number; ref: string; created_at: Generated<string>; }
export interface GardenBuxBans { id: Generated<number>; user_id: number; banned_by: number | null; reason: string | null; created_at: Generated<string>; lifted_at: string | null; lifted_by: number | null; }
export interface GardenBuxReports {
  id: Generated<number>; post_id: number; reporter_id: number | null; owner_id: number | null; auto: Generated<number>; reason: string | null;
  status: Generated<string>; created_at: Generated<string>; handled_at: Generated<string | null>;
}
export interface GardenBuxAdminLog {
  id: Generated<number>; admin_id: number | null; action: string; post_id: number | null; target_user_id: number | null; detail: string | null;
  undo_of: number | null; undone_at: string | null; undone_by: number | null; created_at: Generated<string>;
}

// 22.058 (v3.7): phone notifications (server/push.ts).
export interface PushDevices { id: Generated<number>; user_id: number; token: string; platform: 'android' | 'ios'; created_at: Generated<string>; last_seen_at: Generated<string>; }
export interface PushPreferences { user_id: number; umimail: Generated<number>; direct_messages: Generated<number>; chat_replies: Generated<number>; updated_at: Generated<string>;
  chat_mentions?: Generated<number>; chat_follows?: Generated<number>; } // 22.083: + @mentions, followed rooms

// ---- 22.083 (MiiiiniPatchUpdate): chatrooms batch 3, created in scripts/init-chat-extras.cjs (README section 32) ----
export interface ChatFollowSettings { user_id: number; mail_on: Generated<number>; updated_at: string; } // 22.084
export interface ChatRoomFollows { user_id: number; room: string; created_at: string; notified_at: string | null; mailed_at: string | null; }
export interface ChatPictures { id: Generated<number>; user_id: number; file_name: string; created_at: string; used_at: string | null; }
export interface LinkPreviews { url: string; title: string | null; site: string | null; image_file: string | null; status: Generated<string>; fetched_at: string; }
export interface ChatRaidLocks { room: string; until: string; set_by: number | null; set_at: string; }
export interface ChatHoldWords { word: string; added_by: number | null; added_at: string; }
export interface ChatHeldMessages {
  id: Generated<number>; room: string; user_id: number | null; is_anonymous: Generated<number>; anonymous_username: string | null; content: string;
  picture_url: string | null; reply_to_id: number | null; thread_parent_id: number | null; word: string | null; created_at: string;
  status: Generated<string>; handled_by: number | null; handled_at: string | null;
}
export interface ChatDownvoteLog { voter_id: number; target_key: string; day: string; count: Generated<number>; }
export interface ChatDailyStats {
  room: string; day: string; messages: Generated<number>; guest_messages: Generated<number>; pictures: Generated<number>; hours: Generated<string>;
  first_ms_total: Generated<number>; first_ms_count: Generated<number>;
}
export interface BanAppeals {
  id: Generated<number>; user_id: number; ban_key: string; message: string; created_at: string; replies: string | null; status: Generated<string>;
  handled_by: number | null; handled_at: string | null;
}
export interface UserChatroomMembers { room_id: number; user_id: number; added_at: string; invite_token: string | null; }
export interface ChatroomInvites { token: string; room_id: number; created_by: number; created_at: string; expires_at: string; uses: Generated<number>; revoked_at: string | null; }
export interface ChatReplyTokens { token: string; user_id: number; room: string; message_id: number | null; expires_at: string; used_at: string | null; }

// ---- README-UnionWaterfall11.md (V5.01.01 ItBegins): UnionWaterfall#11 tables, created in scripts/init-waterfall.cjs ----
export interface WaterfallPosts {
  id: Generated<number>; user_id: number | null; kind: string; source: string; url: string | null; url_host: string | null; picture_url: string | null;
  title: string | null; company: string | null; location: string | null; company_website: string | null; description: string | null;
  pay_low_cents: number | null; pay_high_cents: number | null; pay_unit: string | null; pay_hourly_cents: number | null; pay_yearly_cents: number | null;
  pay_text: string | null; pay_found_in: string | null; status: Generated<string>; reason: string | null; job_title_key: string | null;
  posted_by_ai: Generated<number>; is_example: Generated<number>; example_look: string | null; views: Generated<number>; clicks: Generated<number>;
  applies: Generated<number>; contested_at: string | null; contest_note: string | null; decided_at: string | null; decided_by: number | null;
  created_at: Generated<string>; updated_at: string | null;
  ends_at: string | null; // W.010: a High Business posting comes down 7 days after it was made
  photo_dump: Generated<number>; // W.012: 1 = one picture of a photo dump (no other fields, up 7 days)
}
export interface WaterfallApplications { id: Generated<number>; post_id: number; user_id: number; method: string; thread_id: number | null; created_at: Generated<string>; }
export interface WaterfallProfiles {
  id: Generated<number>; user_id: number | null; code: string; headline: string; experience_json: string | null; cv_text: string | null; skills: string | null;
  is_ai: Generated<number>; visible: Generated<number>; is_example: Generated<number>; example_week: Generated<number>; created_at: Generated<string>; updated_at: string | null;
  looking: Generated<number>; looking_until: string | null; roles_migrated: Generated<number>; // v5.01.09
}
export interface WaterfallBusinesses {
  id: Generated<number>; user_id: number | null; name: string; location: string; website: string; logo_url: string | null; background_url: string | null;
  status: Generated<string>; verified_at: string | null; verified_by: number | null; refused_reason: string | null; tier: Generated<string>; tier_until: string | null;
  is_example: Generated<number>; created_at: Generated<string>; updated_at: string | null;
}
export interface WaterfallTierPayments { id: Generated<number>; user_id: number; tier: string; cents: number; starts_at: string; ends_at: string; request_key: string; created_at: Generated<string>;
  approved_when_bought: Generated<number>; refunded_at: string | null; } // W.010: bought before user id 1 approved the business? refunded by user id 1?
export interface WaterfallSeen { day: string; viewer: string; target_kind: string; target_id: number; action: Generated<string>; }
export interface WaterfallDaily { day: string; target_kind: string; target_id: number; views: Generated<number>; clicks: Generated<number>; contributions: Generated<number>; top3: Generated<number>; featured: Generated<number>; }
export interface WaterfallThreads { id: Generated<number>; business_user_id: number; worker_user_id: number; profile_id: number | null; post_id: number | null; revealed: Generated<number>; created_at: Generated<string>; last_at: Generated<string>;
  business_read_at: string | null; worker_read_at: string | null; } // W.011: when each side last read it
export interface WaterfallMessages { id: Generated<number>; thread_id: number; from_user_id: number; body: string; created_at: Generated<string>; }
export interface WaterfallBans { id: Generated<number>; user_id: number; kind: string; until: string | null; reason: string | null; banned_by: number | null; created_at: Generated<string>; lifted_at: string | null; lifted_by: number | null; }
export interface WaterfallReports { id: Generated<number>; post_id: number | null; profile_id: number | null; reporter_id: number; reason: string | null; status: Generated<string>; created_at: Generated<string>; handled_at: string | null; }
export interface WaterfallAdminLog { id: Generated<number>; admin_id: number | null; action: string; post_id: number | null; target_user_id: number | null; detail: string | null; created_at: Generated<string>; }

// ---- v5.01.09 SOOOSMALLPATCH (README-UnionWaterfall11.md W.009): roles (each its own tile), the Resumé log, paid AI mails, settings ----
export interface WaterfallRoles {
  id: Generated<number>; profile_id: number; user_id: number | null; position: Generated<number>; role: string; months: Generated<number>; notes_json: string | null;
  trades_json: string | null; degrees_json: string | null; main_language: Generated<string>; multilingual: Generated<number>; languages: string | null;
  resume_path: string | null; resume_kind: string | null; resume_at: string | null; is_example: Generated<number>; created_at: Generated<string>; updated_at: string | null;
  desired_location: string | null; work_modes: string | null; // W.011 (Salem J)
}
export interface WaterfallResumeLog { id: Generated<number>; business_user_id: number; role_id: number | null; worker_user_id: number | null; action: string; detail: string | null; created_at: Generated<string>; }
export interface WaterfallAiMails { id: Generated<number>; business_user_id: number; role_id: number; worker_user_id: number | null; tokens: number; ref: string; created_at: Generated<string>; }
export interface WaterfallSettings { key: string; value: string; updated_at: Generated<string>; }
