// WRITTEN BY scripts/schema-list.cjs (README 13.046): do not edit by hand. Run `node scripts/schema-list.cjs` after changing db-types.ts.
// Every table and column the code expects, per database file. server/db-health.ts compares it with the real files.
export const EXPECTED_SCHEMA = {
    "database.sqlite": {
        "ArchiveImagesForUnionNews14": [
            "archived_at",
            "image_id"
        ],
        "anonymous_counter": [
            "count",
            "id",
            "last_reset_at",
            "room"
        ],
        "blocked_users": [
            "blocked_id",
            "blocker_id",
            "id"
        ],
        "friends": [
            "id",
            "status",
            "user_id1",
            "user_id2"
        ],
        "MainHubUpgradeV001ForBroadcasts": [
            "click_url",
            "created_at",
            "description",
            "display_order",
            "id",
            "image_url",
            "name",
            "user_id"
        ],
        "MainHubUpgradeV001ForCartItems": [
            "id",
            "product_id",
            "quantity",
            "user_id"
        ],
        "MainHubUpgradeV001ForEpisodeImages": [
            "episode_id",
            "id",
            "image_url"
        ],
        "MainHubUpgradeV001ForEpisodes": [
            "broadcast_id",
            "cover_image_url",
            "description",
            "id",
            "media_url",
            "name",
            "scheduled_at",
            "subtitle"
        ],
        "MainHubUpgradeV001ForEpisodeTags": [
            "episode_id",
            "id",
            "tag"
        ],
        "MainHubUpgradeV001ForProducts": [
            "created_at",
            "description",
            "id",
            "image_url",
            "is_in_trash",
            "name",
            "payment_method",
            "payment_url",
            "price",
            "sku_id",
            "store_id",
            "store_type",
            "subtitle",
            "url",
            "user_id",
            "user_store_id",
            "wc_product_id",
            "woo_error",
            "woo_status",
            "woo_synced_at"
        ],
        "MainHubUpgradeV001ForProductTrash": [
            "deleted_at",
            "id",
            "product_id",
            "user_id"
        ],
        "MainHubUpgradeV001ForInternalCart": [
            "added_at",
            "carousel_item_id",
            "id",
            "item_image_url",
            "item_name",
            "item_price",
            "item_sku",
            "product_id",
            "quantity",
            "saved_for_later",
            "user_id"
        ],
        "MainHubUpgradeV001ForLookingFor": [
            "created_at",
            "description",
            "id",
            "item_name",
            "store_id",
            "user_id"
        ],
        "MainHubUpgradeV001ForStores": [
            "chatroom_id",
            "created_at",
            "description",
            "id",
            "store_name",
            "store_number",
            "store_type"
        ],
        "chat_message_archives": [
            "archived_at",
            "archived_messages",
            "id",
            "room"
        ],
        "chat_reset_schedule": [
            "id",
            "last_reset_at",
            "room",
            "timezone"
        ],
        "chatroom_unread_status": [
            "chatroom_room_name",
            "has_unread",
            "id",
            "user_id"
        ],
        "messages": [
            "anonymous_username",
            "auto_reported",
            "content",
            "downvotes",
            "id",
            "is_anonymous",
            "motion_number",
            "motion_title",
            "picture_url",
            "preview_url",
            "reply_to_id",
            "room",
            "system_kind",
            "thread_parent_id",
            "timestamp",
            "upvotes",
            "user_id"
        ],
        "ChatArchiveMessages": [
            "anonymous_username",
            "archived_at",
            "content",
            "downvotes",
            "id",
            "is_anonymous",
            "local_day",
            "motion_number",
            "motion_title",
            "original_id",
            "picture_url",
            "preview_url",
            "reply_to_id",
            "room",
            "system_kind",
            "thread_parent_id",
            "timestamp",
            "upvotes",
            "user_id",
            "username"
        ],
        "ChatPageReads": [
            "page",
            "read_at",
            "user_id"
        ],
        "ChatMotions": [
            "body",
            "closed_at",
            "created_at",
            "cycle",
            "id",
            "message_id",
            "no_votes",
            "number",
            "page",
            "result",
            "seconded_at",
            "seconded_by",
            "status",
            "thirded_at",
            "thirded_by",
            "title",
            "user_id",
            "yes_votes"
        ],
        "ChatMotionVotes": [
            "id",
            "motion_id",
            "updated_at",
            "user_id",
            "vote"
        ],
        "ChatroomLooks": [
            "bg1",
            "bg2",
            "bg3",
            "bg4",
            "merge_mode",
            "page",
            "room_descriptions",
            "room_titles",
            "title",
            "updated_at",
            "updated_by"
        ],
        "ChatInitMarkers": [
            "done_at",
            "name"
        ],
        "ChatRoomFollows": [
            "created_at",
            "mailed_at",
            "notified_at",
            "room",
            "user_id"
        ],
        "ChatFollowSettings": [
            "mail_on",
            "updated_at",
            "user_id"
        ],
        "ChatPictures": [
            "created_at",
            "file_name",
            "id",
            "used_at",
            "user_id"
        ],
        "LinkPreviews": [
            "fetched_at",
            "image_file",
            "site",
            "status",
            "title",
            "url"
        ],
        "ChatRaidLocks": [
            "room",
            "set_at",
            "set_by",
            "until"
        ],
        "ChatHoldWords": [
            "added_at",
            "added_by",
            "word"
        ],
        "ChatHeldMessages": [
            "anonymous_username",
            "content",
            "created_at",
            "handled_at",
            "handled_by",
            "id",
            "is_anonymous",
            "picture_url",
            "reply_to_id",
            "room",
            "status",
            "thread_parent_id",
            "user_id",
            "word"
        ],
        "ChatDownvoteLog": [
            "count",
            "day",
            "target_key",
            "voter_id"
        ],
        "ChatDailyStats": [
            "day",
            "first_ms_count",
            "first_ms_total",
            "guest_messages",
            "hours",
            "messages",
            "pictures",
            "room"
        ],
        "BanAppeals": [
            "ban_key",
            "created_at",
            "handled_at",
            "handled_by",
            "id",
            "message",
            "replies",
            "status",
            "user_id"
        ],
        "user_chatroom_members": [
            "added_at",
            "invite_token",
            "room_id",
            "user_id"
        ],
        "ChatroomInvites": [
            "created_at",
            "created_by",
            "expires_at",
            "revoked_at",
            "room_id",
            "token",
            "uses"
        ],
        "ChatReplyTokens": [
            "expires_at",
            "message_id",
            "room",
            "token",
            "used_at",
            "user_id"
        ],
        "reports": [
            "context",
            "created_at",
            "evidence",
            "handled_at",
            "handled_by",
            "id",
            "images",
            "reason",
            "reason_kind",
            "reported_id",
            "reporter_id",
            "status"
        ],
        "FriendMessages": [
            "content",
            "created_at",
            "id",
            "read_at",
            "receiver_id",
            "sender_id"
        ],
        "CommunityBans": [
            "banned_by",
            "created_at",
            "id",
            "report_id",
            "user_id"
        ],
        "CommunityModerationLog": [
            "action",
            "admin_id",
            "created_at",
            "id",
            "report_id",
            "target_user_id"
        ],
        "user_chatrooms": [
            "allow_anonymous",
            "background_color",
            "created_at",
            "creator_id",
            "font_color",
            "id",
            "is_private",
            "last_active_at",
            "password",
            "title"
        ],
        "user_chatroom_bans": [
            "banned_anonymously",
            "banned_by",
            "created_at",
            "id",
            "room_id",
            "user_id"
        ],
        "ChatMessageVotes": [
            "created_at",
            "id",
            "message_id",
            "user_id",
            "vote_type"
        ],
        "users": [
            "account_deleted_at",
            "ban_appeal_blocked",
            "cover_photo_url",
            "email",
            "id",
            "is_banned_from_chatrooms",
            "is_banned_from_chats",
            "is_banned_from_umimatch",
            "is_banned_from_unionradio",
            "is_banned_from_worldfeed",
            "is_blocked",
            "is_business_user",
            "is_high_admin",
            "is_high_business_user",
            "is_high_high_admin",
            "is_high_high_business_user",
            "is_high_high_high_admin",
            "is_high_high_high_business_user",
            "is_limited_admin",
            "is_new_user",
            "is_permabanned",
            "is_radio_moderator",
            "is_special_special_special_user",
            "is_special_special_user",
            "is_special_user",
            "is_traffic_viewer",
            "password",
            "permabanned_at",
            "personal_data_purged_at",
            "phone_number",
            "profile_image_url",
            "radio_favorites_public",
            "signed_up_at",
            "token_version",
            "unionradio_takeover",
            "username",
            "waterfall_hide_shares"
        ],
        "user_stores": [
            "badge_url",
            "banner_url",
            "created_at",
            "description",
            "id",
            "name",
            "subtitle",
            "user_id"
        ],
        "SocialMediaPosts": [
            "auto_reported",
            "content",
            "created_at",
            "downvotes",
            "id",
            "is_edited",
            "upvotes",
            "user_id"
        ],
        "SocialMediaPostVotes": [
            "created_at",
            "id",
            "post_id",
            "user_id",
            "vote_type"
        ],
        "SocialMediaPostFavorites": [
            "created_at",
            "id",
            "post_id",
            "user_id"
        ],
        "SocialMediaPostComments": [
            "content",
            "created_at",
            "id",
            "post_id",
            "user_id"
        ],
        "UserPrivacySettings": [
            "allow_anonymous_interactions",
            "allow_anonymous_posts",
            "allow_logged_in_friends_list",
            "user_id"
        ],
        "SocialMediaPostAnonymousVotes": [
            "created_at",
            "id",
            "post_id",
            "visitor_id",
            "vote_type"
        ],
        "UserBroadcasts": [
            "banner_url",
            "cover_image_url",
            "created_at",
            "description",
            "id",
            "is_anonymous",
            "logo_url",
            "medium",
            "name",
            "title_edits",
            "user_id"
        ],
        "UserBroadcastEpisodes": [
            "anon_poster_id",
            "auto_reported",
            "broadcast_id",
            "cover_image_url",
            "created_at",
            "description",
            "description_edited_at",
            "downvotes",
            "duration_seconds",
            "id",
            "is_adult",
            "is_anonymous",
            "is_edited",
            "kind",
            "last_played_at",
            "media_type",
            "media_url",
            "name",
            "play_count",
            "posted_from",
            "processing",
            "processing_source",
            "scheduled_at",
            "tags",
            "title_edits",
            "upvotes",
            "user_id",
            "website"
        ],
        "UserBroadcastEpisodePlays": [
            "completed_at",
            "episode_id",
            "id"
        ],
        "UserBroadcastEpisodeMedia": [
            "display_order",
            "episode_id",
            "id",
            "media_type",
            "media_url"
        ],
        "UserBroadcastEpisodeVotes": [
            "created_at",
            "episode_id",
            "id",
            "user_id",
            "vote_type"
        ],
        "UhubManagedCarouselItems": [
            "button_number",
            "created_at",
            "description",
            "display_order",
            "id",
            "image_url",
            "price",
            "slot",
            "title",
            "website"
        ],
        "UmiMatchProfiles": [
            "adult_confirmed_at",
            "allow_anyone",
            "area_lat",
            "area_lng",
            "bio",
            "city",
            "created_at",
            "deleted_at",
            "gender",
            "hide_marker",
            "hide_town",
            "id",
            "image1",
            "image2",
            "image3",
            "image4",
            "image5",
            "intention",
            "intention_filter",
            "interest_tags",
            "interested_in",
            "is_enrolled",
            "last_ip",
            "last_swipe_id",
            "max_distance",
            "notify_asked_at",
            "notify_opt_in",
            "onscreen_keys",
            "photo_backs",
            "priority_image",
            "prompts",
            "region",
            "search_mode",
            "search_shape",
            "terms_accepted_at",
            "undiscoverable",
            "user_id",
            "voice_at",
            "voice_file"
        ],
        "UmiMatchSwipes": [
            "action",
            "created_at",
            "id",
            "note",
            "photo_index",
            "prompt_index",
            "target_user_id",
            "user_id"
        ],
        "UmiMatchMessages": [
            "content",
            "created_at",
            "id",
            "read_at",
            "receiver_id",
            "scam_warning",
            "sender_id"
        ],
        "UmiMatchBlocks": [
            "blocked_user_id",
            "created_at",
            "id",
            "user_id"
        ],
        "UmiMatchReports": [
            "action_at",
            "created_at",
            "details",
            "id",
            "messages_json",
            "packed",
            "packed_at",
            "profile_json",
            "reason",
            "reported_user_id",
            "reporter_id",
            "reviewed_at",
            "status"
        ],
        "DeletedUmiMatchAccounts": [
            "deleted_at",
            "id",
            "messages_json",
            "packed",
            "packed_at",
            "profile_json",
            "swipes_json",
            "user_id"
        ],
        "UmiMatchBans": [
            "banned_by",
            "created_at",
            "id",
            "ip",
            "kind",
            "report_id",
            "user_id"
        ],
        "UmiMatchModerationLog": [
            "action",
            "admin_id",
            "created_at",
            "id",
            "report_id",
            "target_user_id"
        ],
        "UmiMatchPhotoFlips": [
            "created_at",
            "owner_id",
            "photo_slot",
            "viewer_id"
        ],
        "UmiMatchReactions": [
            "created_at",
            "emoji",
            "message_id",
            "user_id"
        ],
        "UmiMatchScamWords": [
            "added_by",
            "created_at",
            "id",
            "word"
        ],
        "UmiMatchPairs": [
            "art_done",
            "chat_unlocked_at",
            "game_match",
            "last_move_at",
            "play_seconds",
            "user_high",
            "user_low"
        ],
        "UmiMatchGames": [
            "created_at",
            "id",
            "kind",
            "state",
            "status",
            "turn_user_id",
            "updated_at",
            "user_high",
            "user_low",
            "winner_id"
        ],
        "UmiMatchSupahUses": [
            "created_at",
            "id",
            "target_user_id",
            "user_id"
        ],
        "UmiMatchVoiceNotes": [
            "created_at",
            "file",
            "heard_at",
            "id",
            "receiver_id",
            "report_id",
            "sender_id",
            "status"
        ],
        "UmiMatchCustomReactions": [
            "added_by",
            "created_at",
            "file",
            "hidden",
            "id",
            "label"
        ],
        "DeletedUserAccounts": [
            "deleted_at",
            "id",
            "user_id",
            "user_json"
        ],
        "MillionPixels": [
            "change_count",
            "color",
            "created_at",
            "id",
            "last_changed_at",
            "last_changed_by",
            "next_cost_tickets",
            "x",
            "y"
        ],
        "MillionPixelHistory": [
            "change_number",
            "changed_at",
            "changed_by_user_id",
            "color",
            "id",
            "pixel_x",
            "pixel_y"
        ],
        "MillionPixelUserTickets": [
            "created_at",
            "id",
            "total_pixeltickets",
            "user_id"
        ],
        "UserBroadcastEpisodeFavorites": [
            "created_at",
            "episode_id",
            "id",
            "user_id"
        ],
        "UserBroadcastEpisodeComments": [
            "content",
            "created_at",
            "episode_id",
            "id",
            "user_id"
        ],
        "UserBroadcastFavorites": [
            "broadcast_id",
            "created_at",
            "id",
            "user_id"
        ],
        "UserBroadcasterFollows": [
            "broadcaster_id",
            "created_at",
            "follower_id",
            "id"
        ],
        "UnionRadioReminders": [
            "created_at",
            "episode_id",
            "id",
            "user_id"
        ],
        "UnionRadioTopPicks": [
            "broadcast_id",
            "created_at",
            "episode_id",
            "id",
            "slot",
            "user_id"
        ],
        "SiteSettings": [
            "key",
            "updated_at",
            "updated_by",
            "value"
        ],
        "UmiMail": [
            "body",
            "created_at",
            "expires_at",
            "folder",
            "from_user_id",
            "id",
            "kind",
            "link",
            "owner_id",
            "read_at",
            "saved_at",
            "subject",
            "to_user_id"
        ],
        "UserBroadcastFollows": [
            "broadcast_id",
            "created_at",
            "id",
            "user_id"
        ],
        "UserEpisodeFollows": [
            "created_at",
            "episode_id",
            "id",
            "user_id"
        ],
        "AnonymousPosters": [
            "address_hash",
            "created_at",
            "id",
            "is_banned",
            "last_post_at",
            "post_count",
            "visitor_key"
        ],
        "LoginAttempts": [
            "failures",
            "first_failure_at",
            "id",
            "key",
            "locked_until",
            "updated_at"
        ],
        "SignupsByAddress": [
            "address_hash",
            "created_at",
            "id",
            "user_id"
        ],
        "DeletedContent": [
            "deleted_at",
            "deleted_by",
            "id",
            "is_deleted",
            "item_id",
            "kind",
            "owner_id",
            "reason",
            "restore_note",
            "restored_at",
            "saved_rows",
            "title"
        ],
        "RadioModerationLog": [
            "action",
            "at",
            "episode_id",
            "id",
            "moderator_id",
            "reason",
            "score",
            "target_user_id",
            "title",
            "was_anonymous"
        ],
        "UhubDataMigrations": [
            "name",
            "ran_at"
        ],
        "SecretSettings": [
            "key",
            "updated_at",
            "value"
        ],
        "UmiMailQueue": [
            "attempts",
            "body",
            "created_at",
            "deliver_by",
            "delivered_at",
            "from_user_id",
            "id",
            "immediate",
            "keep_saved",
            "kind",
            "last_error",
            "link",
            "no_phone",
            "recipients_json",
            "status",
            "subject",
            "to_user_id"
        ],
        "UmiMailImmediateUse": [
            "id",
            "used_at",
            "user_id",
            "week_key"
        ],
        "WooProducts": [
            "attributes_json",
            "categories_json",
            "image_url",
            "missing_since",
            "name",
            "parent_id",
            "permalink",
            "pixeltickets",
            "price",
            "purchasable",
            "regular_price",
            "sale_price",
            "sku",
            "sku_lower",
            "status",
            "stock_quantity",
            "stock_status",
            "synced_at",
            "type",
            "uhub_product_id",
            "uniontokens",
            "virtual",
            "wc_id"
        ],
        "StoreOrders": [
            "buyer_user_id",
            "card_fee_cents",
            "created_at",
            "currency",
            "delivered_at",
            "is_paid",
            "paid_at",
            "payment_method",
            "refunded_cents",
            "retain_until",
            "shipping_cents",
            "status",
            "synced_at",
            "tax_cents",
            "total_cents",
            "wc_order_id"
        ],
        "StoreOrderLines": [
            "id",
            "kind",
            "line_cents",
            "name",
            "pixeltickets_each",
            "quantity",
            "refunded_cents",
            "seller_user_id",
            "shipping_share_cents",
            "sku",
            "tax_cents",
            "uhub_product_id",
            "uniontokens_each",
            "wc_item_id",
            "wc_order_id",
            "wc_product_id",
            "wc_variation_id"
        ],
        "SellerEscrow": [
            "approved_at",
            "approved_by",
            "card_fee_cents",
            "card_fee_source",
            "carrier",
            "created_at",
            "denied_at",
            "denied_reason",
            "gross_cents",
            "id",
            "paid_out_cents",
            "payout_at",
            "payout_error",
            "payout_reference",
            "proof_at",
            "proof_image_url",
            "refund_error",
            "refund_state",
            "refunded_at",
            "retain_until",
            "seller_cents",
            "seller_user_id",
            "state",
            "tax_cents",
            "tracking",
            "uhub_product_id",
            "union_cents",
            "updated_at",
            "wc_item_id",
            "wc_order_id",
            "wc_refund_id"
        ],
        "SellerWithdrawals": [
            "amount_cents",
            "checked_at",
            "created_at",
            "crypto_address",
            "crypto_asset",
            "crypto_network",
            "currency",
            "decided_at",
            "decided_by",
            "fee_cents",
            "id",
            "method",
            "provider",
            "provider_error",
            "provider_ref",
            "provider_status",
            "reference",
            "request_key",
            "retain_until",
            "return_reason",
            "seller_user_id",
            "state"
        ],
        "UnionDollarLog": [
            "balance_after_cents",
            "created_at",
            "delta_cents",
            "detail_json",
            "escrow_id",
            "id",
            "kind",
            "purpose",
            "ref",
            "user_id",
            "wc_order_id",
            "withdrawal_id"
        ],
        "StoreMailRecords": [
            "amounts_json",
            "body",
            "created_at",
            "delivered",
            "escrow_id",
            "id",
            "kind",
            "link",
            "payoff_id",
            "retain_until",
            "subject",
            "user_id",
            "wc_order_id",
            "withdrawal_id"
        ],
        "WelcomeGifts": [
            "created_at",
            "place",
            "tickets",
            "user_id"
        ],
        "PushDevices": [
            "created_at",
            "id",
            "last_seen_at",
            "platform",
            "token",
            "user_id"
        ],
        "PushPreferences": [
            "chat_follows",
            "chat_mentions",
            "chat_replies",
            "direct_messages",
            "umimail",
            "updated_at",
            "user_id"
        ],
        "SellerDebtPayoffs": [
            "created_at",
            "id",
            "method",
            "owed_cents",
            "paid_at",
            "pay_cents",
            "request_key",
            "rounding_penalty_cents",
            "state",
            "tickets",
            "user_id",
            "wc_order_id",
            "writeoff_cents"
        ],
        "SellerWithdrawalAllocations": [
            "cents",
            "created_at",
            "escrow_id",
            "id",
            "withdrawal_id"
        ],
        "StoreActionLog": [
            "action_key",
            "attempts",
            "category",
            "created_at",
            "detail_json",
            "error",
            "id",
            "kind",
            "ref",
            "retain_until",
            "state",
            "updated_at"
        ],
        "PixelTicketLedger": [
            "balance_after",
            "created_at",
            "delta",
            "id",
            "reason",
            "ref",
            "source",
            "user_id"
        ],
        "GardenBuxComments": [
            "body",
            "created_at",
            "downvotes",
            "id",
            "picture_url",
            "post_id",
            "upvotes",
            "user_id"
        ],
        "GardenBuxCommentVotes": [
            "comment_id",
            "created_at",
            "id",
            "post_id",
            "user_id",
            "vote"
        ],
        "MillionPixelPaintLog": [
            "color",
            "from_history",
            "id",
            "layer",
            "painted_at",
            "pixel_x",
            "pixel_y",
            "previous_color",
            "tickets_spent",
            "user_id",
            "username"
        ],
        "UserInventoryItems": [
            "created_at",
            "id",
            "item_key",
            "kind",
            "name",
            "quantity",
            "updated_at",
            "user_id"
        ],
        "UserInventoryLedger": [
            "created_at",
            "delta",
            "id",
            "item_key",
            "kind",
            "reason",
            "ref",
            "source",
            "user_id"
        ],
        "UnionTokenLog": [
            "balance_after",
            "created_at",
            "id",
            "reason",
            "ref",
            "result",
            "source",
            "tokens",
            "user_id",
            "what",
            "world"
        ],
        "UminionUnionTokenWallet": [
            "created_at",
            "from_user_id",
            "id",
            "ref",
            "source",
            "tokens",
            "what",
            "world"
        ],
        "GardenBuxPosts": [
            "admin_bonus",
            "caption",
            "created_at",
            "downvotes",
            "edited_at",
            "id",
            "reported_at",
            "upvotes",
            "user_id"
        ],
        "WaterfallPosts": [
            "applies",
            "clicks",
            "company",
            "company_website",
            "contest_note",
            "contested_at",
            "created_at",
            "decided_at",
            "decided_by",
            "description",
            "ends_at",
            "example_look",
            "id",
            "is_example",
            "job_title_key",
            "kind",
            "location",
            "pay_found_in",
            "pay_high_cents",
            "pay_hourly_cents",
            "pay_low_cents",
            "pay_text",
            "pay_unit",
            "pay_yearly_cents",
            "picture_url",
            "posted_by_ai",
            "reason",
            "source",
            "status",
            "title",
            "updated_at",
            "url",
            "url_host",
            "user_id",
            "views"
        ],
        "WaterfallApplications": [
            "created_at",
            "id",
            "method",
            "post_id",
            "thread_id",
            "user_id"
        ],
        "WaterfallProfiles": [
            "code",
            "created_at",
            "cv_text",
            "example_week",
            "experience_json",
            "headline",
            "id",
            "is_ai",
            "is_example",
            "looking",
            "looking_until",
            "roles_migrated",
            "skills",
            "updated_at",
            "user_id",
            "visible"
        ],
        "WaterfallBusinesses": [
            "background_url",
            "created_at",
            "id",
            "is_example",
            "location",
            "logo_url",
            "name",
            "refused_reason",
            "status",
            "tier",
            "tier_until",
            "updated_at",
            "user_id",
            "verified_at",
            "verified_by",
            "website"
        ],
        "WaterfallTierPayments": [
            "approved_when_bought",
            "cents",
            "created_at",
            "ends_at",
            "id",
            "refunded_at",
            "request_key",
            "starts_at",
            "tier",
            "user_id"
        ],
        "WaterfallSeen": [
            "action",
            "day",
            "target_id",
            "target_kind",
            "viewer"
        ],
        "WaterfallDaily": [
            "clicks",
            "contributions",
            "day",
            "featured",
            "target_id",
            "target_kind",
            "top3",
            "views"
        ],
        "WaterfallThreads": [
            "business_user_id",
            "created_at",
            "id",
            "last_at",
            "post_id",
            "profile_id",
            "revealed",
            "worker_user_id"
        ],
        "WaterfallMessages": [
            "body",
            "created_at",
            "from_user_id",
            "id",
            "thread_id"
        ],
        "WaterfallBans": [
            "banned_by",
            "created_at",
            "id",
            "kind",
            "lifted_at",
            "lifted_by",
            "reason",
            "until",
            "user_id"
        ],
        "WaterfallReports": [
            "created_at",
            "handled_at",
            "id",
            "post_id",
            "profile_id",
            "reason",
            "reporter_id",
            "status"
        ],
        "WaterfallAdminLog": [
            "action",
            "admin_id",
            "created_at",
            "detail",
            "id",
            "post_id",
            "target_user_id"
        ],
        "WaterfallRoles": [
            "created_at",
            "degrees_json",
            "id",
            "is_example",
            "languages",
            "main_language",
            "months",
            "multilingual",
            "notes_json",
            "position",
            "profile_id",
            "resume_at",
            "resume_kind",
            "resume_path",
            "role",
            "trades_json",
            "updated_at",
            "user_id"
        ],
        "WaterfallResumeLog": [
            "action",
            "business_user_id",
            "created_at",
            "detail",
            "id",
            "role_id",
            "worker_user_id"
        ],
        "WaterfallAiMails": [
            "business_user_id",
            "created_at",
            "id",
            "ref",
            "role_id",
            "tokens",
            "worker_user_id"
        ],
        "WaterfallSettings": [
            "key",
            "updated_at",
            "value"
        ],
        "GardenBuxMedia": [
            "display_order",
            "id",
            "kind",
            "post_id",
            "url"
        ],
        "GardenBuxVotes": [
            "created_at",
            "id",
            "post_id",
            "user_id",
            "vote"
        ],
        "GardenBuxRewards": [
            "created_at",
            "id",
            "mark",
            "post_id",
            "ref",
            "user_id"
        ],
        "GardenBuxBans": [
            "banned_by",
            "created_at",
            "id",
            "lifted_at",
            "lifted_by",
            "reason",
            "user_id"
        ],
        "GardenBuxReports": [
            "auto",
            "created_at",
            "handled_at",
            "id",
            "owner_id",
            "post_id",
            "reason",
            "reporter_id",
            "status"
        ],
        "GardenBuxAdminLog": [
            "action",
            "admin_id",
            "created_at",
            "detail",
            "id",
            "post_id",
            "target_user_id",
            "undo_of",
            "undone_at",
            "undone_by"
        ],
        "WalletLedger": [
            "account",
            "created_at",
            "currency",
            "delta_cents",
            "escrow_id",
            "id",
            "reason",
            "ref",
            "retain_until",
            "user_id",
            "wc_order_id"
        ],
        "SellerEscrowPhotos": [
            "bytes",
            "created_at",
            "escrow_id",
            "file_name",
            "id",
            "retain_until"
        ]
    },
    "memebox.sqlite": {
        "MemeImplementation001Posts": [
            "auto_reported",
            "created_at",
            "description",
            "downvotes",
            "id",
            "is_edited",
            "title",
            "upvotes",
            "user_id"
        ],
        "MemeImplementation001Images": [
            "created_at",
            "description",
            "display_order",
            "id",
            "image_url",
            "post_id",
            "title"
        ],
        "MemeImplementation001Comments": [
            "created_at",
            "description",
            "downvotes",
            "id",
            "image_url",
            "is_deleted",
            "post_id",
            "title",
            "upvotes",
            "user_id"
        ],
        "MemeImplementation001PostVotes": [
            "created_at",
            "id",
            "post_id",
            "user_id",
            "vote_type"
        ],
        "MemeImplementation001CommentVotes": [
            "comment_id",
            "created_at",
            "id",
            "user_id",
            "vote_type"
        ],
        "MemeImplementation001Favorites": [
            "created_at",
            "id",
            "post_id",
            "user_id"
        ],
        "MemeBoxPostViews": [
            "day",
            "post_id",
            "views"
        ],
        "MemeBoxPostQueue": [
            "created_at",
            "description",
            "error",
            "id",
            "images",
            "post_id",
            "publish_at",
            "published_at",
            "title",
            "user_id"
        ]
    },
    "usersAddedProfileAndCoverImages.sqlite": {
        "photos": [
            "caption",
            "created_at",
            "filename",
            "id",
            "purpose",
            "url",
            "user_id"
        ]
    }
};
//# sourceMappingURL=schema-expected.js.map