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
}

export interface Messages {
  id: Generated<number>;
  content: string;
  room: string;
  user_id: number | null;
  is_anonymous: Boolean;
  timestamp: Generated<string | null>;
  anonymous_username: string | null;
}

export interface Reports {
  id: Generated<number>;
  reporter_id: number;
  reported_id: number | null;
  reason: string;
  images: string | null;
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
  is_new_user: Boolean;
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
}

export interface SocialMediaPosts {
  id: Generated<number>;
  user_id: number;
  content: string;
  upvotes: Generated<number>;
  downvotes: Generated<number>;
  created_at: Generated<string | null>;
  is_edited: Generated<Boolean>;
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
}

export interface UmiMatchSwipes {
  id: Generated<number>;
  user_id: number;
  target_user_id: number;
  action: 'like' | 'skip';
  created_at: Generated<string | null>;
}

export interface UmiMatchMessages {
  id: Generated<number>;
  sender_id: number;
  receiver_id: number;
  content: string;
  created_at: Generated<string | null>;
  read_at: string | null;
}

export interface DeletedUmiMatchAccounts {
  id: Generated<number>;
  user_id: number;
  profile_json: string | null;
  swipes_json: string | null;
  messages_json: string | null;
  deleted_at: Generated<string | null>;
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
  reports: Reports;
  user_chatrooms: UserChatrooms;
  users: Users;
  user_stores: UserStores;
  MemeImplementation001Posts: MemeImplementation001Posts;
  MemeImplementation001Images: MemeImplementation001Images;
  MemeImplementation001Comments: MemeImplementation001Comments;
  MemeImplementation001PostVotes: MemeImplementation001PostVotes;
  MemeImplementation001CommentVotes: MemeImplementation001CommentVotes;
  MemeImplementation001Favorites: MemeImplementation001Favorites;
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
  DeletedUserAccounts: DeletedUserAccounts;
  MillionPixels: MillionPixels;
  MillionPixelHistory: MillionPixelHistory;
  MillionPixelUserTickets: MillionPixelUserTickets;
  UserBroadcastEpisodeFavorites: UserBroadcastEpisodeFavorites;
  UserBroadcastEpisodeComments: UserBroadcastEpisodeComments;
}
