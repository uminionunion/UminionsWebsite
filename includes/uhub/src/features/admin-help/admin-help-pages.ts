// README 22.034 (v3.6.6, 2026-12-17, Salem A): the pages of Admin Hub → "adminHelp".
// One entry per page. Written from the real code (AdminHub.tsx, StoreAdminPanel.tsx, WooItemsEditor.tsx, SiteSettingsPanel.tsx,
// FriendReportsPanel.tsx, RadioModerationPanel.tsx, TrafficModal.tsx, HealthPages.tsx …) on 2026-12-17.
//
// TO ADD A PAGE when a new button or Traffic page is made:
//   1. Add an entry below (where it lives, who sees it, what it does, what it collects, the steps in order).
//   2. Put the button's exact label (or the Traffic page title) in `covers`.
//   3. `tests/admin-help-22034.test.mjs` fails until every Admin Hub button and every Traffic page title is covered.
// `who` decides which admins see the page:  'top' = every top admin (is_high_high_high_admin) · 'userOne' = user id 1 only ·
// 'radio' = UnionRadio#15 moderators (uA, and the top admins) · 'traffic' = everyone with the Traffic button (uA, and the top admins).

export type HelpWho = 'top' | 'userOne' | 'radio' | 'traffic';
export type HelpSteps = { title: string; steps: string[] };
export type HelpPage = {
  id: string;
  section: 'Start' | 'Admin Hub: Pictures + carousels' | 'Admin Hub: Members + reports' | 'Admin Hub: Site + traffic' | 'Store' | 'Traffic' | 'TheGardenBux' | 'Fixes, step by step';
  title: string;
  where: string;
  who: HelpWho[];
  covers?: string[];
  what: string;
  collects?: string[];
  howTo?: HelpSteps[];
  notes?: string[];
};

export const ADMIN_HELP_PAGES: HelpPage[] = [
  // ───────────────────────── Start ─────────────────────────
  {
    id: 'start', section: 'Start', title: 'Start here', where: 'Admin Hub → adminHelp', who: ['top', 'radio', 'traffic'], covers: ['adminHelp'],
    what: 'adminHelp is page after page explaining each admin button: what it does, what it collects, and the order of steps for jobs that take more than one press. You only see the pages for the buttons you have.',
    howTo: [{ title: 'Finding a page', steps: [
      'Use Next page / Previous page, or pick a page from the list.',
      'Type a word (for example "pictures" or "ban") in the search box to jump to the pages that mention it.',
      'The "Fixes, step by step" pages at the end collect the multi-step jobs in one place.',
    ] }],
    notes: ['Every button checks on the server who you are, so a button you do not have will refuse even if someone sends you a link to it.'],
  },
  {
    id: 'roles', section: 'Start', title: 'Who can do what', where: 'Everywhere', who: ['top', 'radio', 'traffic'],
    what: 'The site has a few kinds of admin. User id 1 (the unionHouse) can do everything. Top admins (is_high_high_high_admin) see the whole Admin Hub and Traffic. User id 10 ("uA") is a high-high admin limited to two things: the Traffic button (every page but UmiMatch, 22.039) and UnionRadio#15 moderation.',
    collects: ['Nothing: this page only explains.'],
    notes: [
      'uA cannot add products to regional stores 1–30, open Site settings, Store, or Draft uminionMail, even though uA is marked high-high admin. The server refuses those for a limited admin.',
      'uA reads every report (Traffic → page 15, the Reports box) but cannot press the buttons on a report; uA acts through UnionRadio#15 moderation.',
      'uA watches Traffic but cannot press the buttons that run or change something there (Check now, Mark as looked at, Clean up now, I made a backup today, Check health, Check everything now). The server refuses them too.',
      'uA never sees who posted an anonymous entry, anywhere (moderation, Reports, Traffic pages 15 and 16).',
      '22.039 (Salem): uA has no UmiMatch at all: the heart (button 3) is greyed out, nothing opens UmiMatch, no UmiMatch banners, no phone UmiMatch button, no Traffic page 12. A UmiMatch profile uA had is taken out at start-up.',
      'Switches in the users table (edit by hand in uhub-sqlite-web only if needed): is_traffic_viewer, is_radio_moderator, is_limited_admin, is_banned_from_unionradio.',
    ],
  },

  // ───────────────────────── Pictures + carousels ─────────────────────────
  {
    id: 'add-images', section: 'Admin Hub: Pictures + carousels', title: 'Add Images?', where: 'Admin Hub → Pictures + carousels → Add Images?', who: ['top'], covers: ['Add Images?'],
    what: 'Opens the UnionNews#14 images window: the pictures shown in the UnionNews#14 spot at the top of the uHub.',
    collects: ['The pictures and words you upload. Every picture is checked and re-saved by the server (15 MB, JPG/PNG/GIF/WebP).'],
  },
  {
    id: 'carousels', section: 'Admin Hub: Pictures + carousels', title: 'L, C, R, Up, Down (carousels)', where: 'Admin Hub → Pictures + carousels', who: ['top'], covers: ['L', 'C', 'R', 'Up', 'Down'],
    what: 'Each letter opens the editor for one rotating picture strip: L = left (two strips: above and below the uHome-Hub), C = the center image carousel (up to 49), R = right, Up = the cover strip at the top (up to 10, includes the default cover that shows each member their own cover), Down = the bottom promo strip (up to 10 pictures and/or captions).',
    collects: ['Pictures, captions, descriptions, prices/button text and website links you type. Up and Down entries can also open one of the 10,000 buttons.'],
    howTo: [{ title: 'Change a carousel', steps: [
      'Press the letter (L, C, R, Up or Down). For L, pick "Above uHome-Hub" or "Below uHome-Hub".',
      'Add image adds an empty entry; choose its picture, then fill in caption, description, price and website.',
      'Move up / Move down to reorder; Remove to take one out (only after you save).',
      'Press Save carousel. Visitors see it on their next page load.',
    ] }],
    notes: ['Down: tick "Is this caption a URL?" to make the caption a link (http://, https:// or www.). Color, bold, italic and size change the caption look.'],
  },
  {
    id: 'welcome-title', section: 'Admin Hub: Pictures + carousels', title: 'T (welcome title)', where: 'Admin Hub → Pictures + carousels → T', who: ['top'], covers: ['T'],
    what: 'Edits the welcome text (the welcome words in the uHub). It can hold headings, pictures and links.',
    collects: ['The words you type.'],
  },
  {
    id: '30bkg', section: 'Admin Hub: Pictures + carousels', title: '30BKG', where: 'Admin Hub → Pictures + carousels → 30BKG', who: ['top'], covers: ['30BKG'],
    what: 'Titles and background pictures for the uHome-Hub buttons #01–#30. A blank title shows the button number; a button with no picture stays see-through.',
    collects: ['Titles and pictures.'],
    howTo: [{ title: 'Change a uHome-Hub button', steps: ['Press 30BKG.', 'Type a title and/or press Add image / Change image (Remove image takes it off).', 'Press Save.'] }],
  },

  {
    // 22.082 (Salem I.6, 2026-12-30)
    id: 'chatrooms-admin', section: 'Admin Hub: Pictures + carousels', title: 'Chatrooms (titles + backgrounds)', where: 'Admin Hub → Pictures + carousels → 💬 Chatrooms', who: ['userOne'], covers: ['💬 Chatrooms'],
    what: 'For each Sister Union page #01–#30: the chat window\'s title (top left), each chatroom\'s own name and purpose (22.083: 30 pages × 7 rooms = 210, e.g. "Buy, Sell, Trade" in #24 UnionMarket; the purpose shows in the right panel with the built-in "who may come in" line under it), and its background pictures. Area 1 = the messages, 2 = the header, 3 = the right panel, 4 = the footer. "Background image 1" is a list: the chat picks one at random each time it opens, and visitors can walk through them with the B button (under A, bottom left of the chat). The first list of every page was filled once from that page\'s store pictures (the Mountain button\'s stores); a picture you remove stays removed, even after the site restarts.',
    collects: ['Nothing from members. The titles and the picture addresses are saved in ChatroomLooks; uploaded pictures are checked and re-saved (camera data dropped) in uploads/chatroom-backgrounds.'],
    howTo: [
      { title: 'Give a room its own name and purpose (22.083)', steps: ['Press 💬 Chatrooms.', 'Pick the page.', 'Under each Chatroom, type its name (top left while it is open) and its purpose (up to 300 characters).', 'Press Save.'] },
      { title: 'Change a chat\'s title', steps: ['Press 💬 Chatrooms.', 'Pick the page.', 'Type the title (blank = the page\'s own name + " Chat").', 'Press Save. Open chats show it the next time they open.'] },
      { title: 'Remove a picture that should not be there', steps: ['Pick the page.', 'Under "1 · Background image 1", press the bin under that picture.', 'Press Save.'] },
      { title: 'Add pictures or change how they join', steps: ['Press Add pictures (one or several at once; JPG, PNG, WebP or a phone\'s HEIC, 15 MB each).', 'Pick Separate, "Merge all 4" or "Merge only 1 and 3"; the small drawing shows which areas share one picture.', 'Press Save.'] },
    ],
  },

  // ───────────────────────── Members + reports ─────────────────────────
  {
    // 22.082 (Salem H, 2026-12-30)
    id: 'motions-admin', section: 'Admin Hub: Members + reports', title: 'Motions (chatroom 7)', where: 'Admin Hub → Members + reports → 🗳 Motions', who: ['userOne'], covers: ['🗳 Motions'],
    what: 'Every motion made in chatroom 7 of every page, by month and year: who made it, who gave its first and second approval and when, its text, whether it passed and with how many ✓ and ✗. While a vote is open (the 31st), you also see its live tally (nobody else does). Each month lists who voted, never which way. At the top: totals, who made the most motions, who made the most passed motions, and the motions that did not pass.',
    collects: ['Each motion (title, text, maker, the two approvers, times), and one vote row per member per motion (kept so a vote counts once and can be changed on the day). Members only ever see the results.'],
    howTo: [{ title: 'How a motion moves', steps: [
      'From 12:01am on the 25th (months with a 31st, the page\'s own time zone) a logged-in member who is not posting anonymously presses Make a Motion in chatroom 7: a title of up to 24 characters and up to 10,000 characters. Numbers start at Motion 301.',
      'Until the end of the 30th it sits in "Motions on the Table". Another member clicks the first green checkmark, then a different member the second. The maker can click neither. Then it moves to "Motions to Vote on: (on the 31st:)".',
      'From 12:01am to 11:59pm on the 31st everyone logged in votes ✓ or ✗ in "Time To Vote!" (they can change it all day; it counts once).',
      'At 11:59pm the votes are counted: more ✓ than ✗ = passed. The results stay in chatroom 7 until the next 25th of a month with a 31st. Nothing carries over.',
    ] }],
  },
  {
    // 22.083 (MiiiiniPatchUpdate, README 32.9 and 32.13)
    id: 'chat-safety', section: 'Admin Hub: Members + reports', title: 'Chat safety', where: 'Admin Hub → Members + reports → 🛡 Chat safety', who: ['userOne'], covers: ['🛡 Chat safety'],
    what: 'Three tools for the chat rooms. Raid lock: pick a page and a room and press "Members-only 15 min" or "Members-only 3 hrs": logged-out guests can\'t join or write there until it ends ("Open again" ends it early). Hold-for-check words: a message with one of these words waits for your look instead of showing (whole words for plain words). Held messages: Let it through (posted as written) or Delete.',
    collects: ['The hold list, each held message (room, writer or guest, text, picture, the word) until you handle it (handled ones are kept 30 days), and when each raid lock ends.'],
    howTo: [{ title: 'During a spam wave', steps: ['Press 🛡 Chat safety.', 'Pick the page and the room.', 'Press Members-only 15 min (or 3 hrs).', 'Add the spam word to the hold list if it keeps coming back.'] }],
  },
  {
    // 22.083 (README 32.10)
    id: 'passed-motions', section: 'Admin Hub: Members + reports', title: 'Passed motions wall', where: 'Admin Hub → Members + reports → 🏛 Passed motions', who: ['userOne'], covers: ['🏛 Passed motions'],
    what: 'Every motion that passed, per Sister Union, by number and month, with its votes, maker and full text (tap a motion). Only you see it for now; README 32.10 says how to show it to everyone later.',
    collects: ['Nothing new: it reads the motions already kept for 🗳 Motions.'],
  },
  {
    // 22.083 (README 32.11)
    id: 'ban-appeals', section: 'Admin Hub: Members + reports', title: 'Ban appeals', where: 'Admin Hub → Members + reports → ⚖ Ban appeals', who: ['userOne'], covers: ['⚖ Ban appeals'],
    what: 'A PermaBanned member who logs in sees only a chance to appeal: one appeal per ban, up to 1,000 characters, cleaned, sent to you by umiMail. Answer sends them a umiMail (they may reply once after each answer). Unban lifts the PermaBan. Keep PermaBan closes the appeal: that account can no longer log in at all and gets and sends no umiMail.',
    collects: ['The appeal, your answers and their replies (with the member), kept with the ban.'],
    howTo: [{ title: 'Answer an appeal', steps: ['Press ⚖ Ban appeals.', 'Read the appeal; type a question or an explanation and press Answer.', 'When you have decided, press Unban or Keep PermaBan.'] }],
  },
  {
    id: 'reports', section: 'Admin Hub: Members + reports', title: 'Reports', where: 'Admin Hub → Members + reports → Reports (also inside Traffic → page 15 UnionRadio)', who: ['top'], covers: ['Reports'],
    what: 'One list of every report: chat rooms, World Feed, direct messages and profiles, MemeBox, UnionRadio and unionTV#15. Each report has a copy of what was reported, who reported it (or "Automatic" when net dislikes reach 10), and ID numbers. 22.083: each report shows its one-tap reason (Spam, Hate, Scam, Personal info, Other), and for user id 1 the member\'s history: past reports, hides, removals and bans with dates.',
    collects: ['Reports made by members and automatic reports. Every button press is written to CommunityModerationLog.'],
    howTo: [{ title: 'Handle a report', steps: [
      'Pick a filter (Open, Archived, Talking-banned, Deleted) and a group (Chat rooms, World Feed, Profiles + DMs, MemeBox, UnionRadio, unionTV#15, or All).',
      'Read the copy of what was reported.',
      'Remove what was reported (it is kept and can be brought back with Undelete), and/or ban: Talking ban, Ban from chats, Ban from World Feed, Ban visitor, or PermaBan (the whole site).',
      'Archive the report when you are done, or Delete report to hide the report itself. Reopen brings one back.',
    ] }],
    notes: ['Each ban has a Lift button (Lift talking ban, Lift chat ban, Lift World Feed ban, Lift visitor ban, Lift PermaBan).', 'UmiMatch reports stay in UmiMatch → Reports.',
      'UnionRadio#15 moderators (uA) read the same list inside Traffic → page 15, with no buttons, and with "Anonymous" in place of whoever posted an anonymous thing.'],
  },
  {
    id: 'draft-mail', section: 'Admin Hub: Members + reports', title: 'Draft uminionMail', where: 'Admin Hub → Members + reports → Draft uminionMail', who: ['top'], covers: ['Draft uminionMail'],
    what: 'Sends ONE umiMail to every account, from uminion@umiMail.com, kept 3 years. A second press confirms, because it cannot be taken back.',
    collects: ['The subject and words you write.'],
    howTo: [{ title: 'Send an announcement', steps: ['Write the subject and message.', 'Press send once; read the confirm text.', 'Press again to send to everyone.'] }],
  },
  {
    id: 'reaction-emojis', section: 'Admin Hub: Members + reports', title: 'reactionEmojisButton', where: 'Admin Hub → Members + reports → reactionEmojisButton', who: ['userOne'], covers: ['reactionEmojisButton'],
    what: 'Upload a picture and everyone can react with it in UmiMatch chats.',
    collects: ['The pictures you upload.'],
  },
  {
    // 22.044 (v3.6.11, Salem D): the admin tools moved out of the bee window into the Admin Hub.
    id: 'gardenbux-admin', section: 'Admin Hub: Members + reports', title: 'TheGardenBux', where: 'Admin Hub → Members + reports → 🐝 TheGardenBux', who: ['userOne'], covers: ['🐝 TheGardenBux'],
    what: 'Every TheGardenBux post, newest upload first, so you can scan them quickly and give points. Each post has +10 (10 points; a Black ticket is paid each time a post first reaches +10, +20, +30 …), Remove, Ban (from TheGardenBux only) and PermaBan (whole site). The other tabs hold the reports, the bans and the log, where every action can be undone once.',
    collects: ['Nothing new from members. Every +10, remove, ban, PermaBan and undo is written to GardenBuxAdminLog (who, when, which post or member).'],
    howTo: [
      { title: 'Scan new posts and give points', steps: ['Open All posts (newest first).', 'Look at the pictures, videos and score of each post.', 'Press +10 on a post that deserves points. Press Load older posts at the bottom for the next 20.'] },
      { title: 'Undo something', steps: ['Open the Log tab.', 'Press Undo next to the action, OK. A +10 already paid as a Black ticket stays paid.'] },
      { title: 'Handle a report', steps: ['Open the Reports tab (−10 posts are reported by themselves).', 'Look at the post in All posts, remove it or not, then press Handled.'] },
    ],
  },
  {
    // README-UnionWaterfall11.md (V5.01.01 ItBegins): UnionWaterfall#11, TheWaterfallButton's job board.
    id: 'waterfall-admin', section: 'Admin Hub: Members + reports', title: 'UnionWaterfall#11 (TheWaterfallButton)', where: 'Admin Hub → Members + reports → U$ UnionWaterfall#11', who: ['userOne'], covers: ['U$ UnionWaterfall#11'],
    what: 'The job board for $30.22+/hr and/or $62,500+/yr work. Contested: postings the server rejected (no pay found, or under the floor) whose poster pressed Contest; they are back up until you decide. Businesses: business cards waiting to be verified (their postings stay hidden until you verify them). Also reports, bans (ban, 7 days, 30 days), recently rejected postings and the log of every action. Resumés (W.009): which approved businesses opened whose Resumé or umiMailed whose tile, and the unionTokens AI agents\' umiMails paid into the union\'s wallet. Min: the $30.22/hr and $62,500/yr every tile\'s Min starts from. Verifying a business also sends it "You\'ve Been Approved! Please Pick Your Package:" with the three paid ranks. On the development server only: put back or remove the example tiles and postings.',
    collects: ['Each posting (link or cleaned picture, what was typed, the pay found and where), applies, tiles (no names, genders, pictures or locations), business cards, conversations, bans, reports, and every admin action (WaterfallAdminLog). Who looked at what is kept 7 days, daily totals 400 days.'],
    howTo: [
      { title: 'Decide a contested posting', steps: ['Open Contested.', 'Open the link or the picture and look for the pay.', 'Press Keep it up when it pays $30.22+/hr and/or $62,500+/yr, or Take it down when it does not.', 'If it was clearly under the floor, also press Suspend 7 days, Suspend 30 days or Ban.'] },
      { title: 'Verify a business', steps: ['Open Businesses (waiting ones come first).', 'Open its website and check that it is a real business.', 'Press Verify: its waiting postings go live and its card shows the green Verified check. Or press Not a real business and write why (they are told).'] },
      { title: 'Lift a ban', steps: ['Open Bans.', 'Press Lift next to the member.'] },
      { title: 'Change the Min', steps: ['Open Min.', 'Type the hourly and yearly amounts in dollars.', 'Press Save the Min: every tile shows the new Min within a few seconds.'] },
    ],
    notes: ['Packages (W.010): High $20 for a day (25 postings for the next month, each up 7 days), High-High $100 for a week (50 a week, plus AI agents\' tiles), High-High-High $200 for a month (100 a week, plus the 5th, 15th, 25th … places at least 100 times a day, catching up for up to 30 days). Every package opens Resumés, umiMail to people and the purple check. Anyone with a business card can buy one; a purchase before you approved the business shows under Packages, where you can approve it, pull the approval back, refund it, or suspend or ban the member.', 'Site settings → Posting has the two UnionWaterfall#11 switches: reading shared links (on) and paid business tiers (off until you switch it on).'],
  },
  {
    id: 'radio-mod', section: 'Admin Hub: Members + reports', title: 'UnionRadio#15 moderation', where: 'Admin Hub → UnionRadio#15 moderation', who: ['radio'], covers: ['UnionRadio#15 moderation'],
    what: 'Take bad UnionRadio#15 and unionTV#15 entries off the site, and ban the logged-in member who recorded one, even when they posted it anonymously. An anonymous entry never shows who posted it. Logged-out visitors (no account) can only be deleted.',
    collects: ['Nothing new from members. Every delete, ban and lifted ban is written to RadioModerationLog (who did it, when, the entry, its score, the reason) and the UnionRadio log (Traffic page 15).'],
    howTo: [
      { title: 'Delete a bad entry', steps: [
        'Open the Flagged tab: every entry members voted down to −5 or lower (👎 minus 👍 = 5 or more). It is already hidden from listeners at −5.',
        'Press play to listen (or watch) and decide.',
        'Press Delete, type why (optional), OK. It leaves the site at once and is kept in DeletedContent, so the top admin can bring it back.',
      ] },
      { title: 'Ban the member who recorded it', steps: [
        'Entries by a logged-in member show the ban buttons, named or anonymous. Logged-out visitors show "Logged-out visitors (no account) can be deleted, but not banned."',
        'Named entry: press "Ban the member + delete" (or "Ban only" to leave the entry up), type why, OK.',
        'Anonymous entry by a member: press "Ban whoever posted it + delete" (or "Ban only"). The ban reaches them, and their name stays hidden: the Bans tab and the Log say "A member who posted anonymously".',
        'They can still listen and watch, but cannot post, vote or comment on UnionRadio#15 / unionTV#15. They see: "You\'ve been banned from sharing on UnionRadio#15…".',
      ] },
      { title: 'Undo a ban', steps: ['Open the Bans tab.', 'Press Lift ban next to the member (or next to "A member who posted anonymously"), OK.'] },
      { title: 'Find one entry', steps: ['Open Look up by ID.', 'Type its ID number (Traffic → UnionRadio shows ID numbers) and press Look up.'] },
    ],
    notes: [
      'Score marks: −5 hidden (shown in Flagged), −10 sends an automatic report (Reported tab), −30 deletes it by itself.',
      'Admin accounts are never banned here, and you cannot ban yourself.',
      'The Log tab shows every action; an anonymous entry\'s poster is never named there either.',
    ],
  },

  // ───────────────────────── Site + traffic ─────────────────────────
  {
    id: 'site-settings', section: 'Admin Hub: Site + traffic', title: 'Site settings', where: 'Admin Hub → Site + traffic → Site settings', who: ['userOne'], covers: ['Site settings'],
    what: 'Switches for the whole site, saved on the server; every visitor gets them on their next page load.',
    collects: ['Only your choices.'],
    howTo: [{ title: 'The four pages', steps: [
      'Page 1 Site: ads up top / down bottom (and phones), left/right carousel ads, the middle scrollbar, show account numbers, the far-right default store, phone up-top banners, the Monthly24th background picture and its words.',
      'Page 2 Store titles: the "Store NN" titles in the far-right column; press Save the store titles.',
      'Page 3 Posting: who may post without logging in (Share-A-Thought, Go-Live!, the front-page phone microphone), whether logged-out visitors can read the World Feed, and (22.041) whether TheGardenBux gives out Black tickets.',
      'Page 4 Alerts: the same switches as the Alerts button.',
    ] }],
  },
  {
    id: 'alerts', section: 'Admin Hub: Site + traffic', title: 'Alerts', where: 'Admin Hub → Site + traffic → Alerts', who: ['userOne'], covers: ['Alerts'],
    what: 'Which problems send an alert email, the number each one watches, who gets the email (the WordPress admin address and/or your list), quiet hours and a limit per problem per day.',
    collects: ['The email addresses you add (kept in uhub-api, never in the public site settings).'],
    notes: ['Alerts you can turn on: a site check fails twice in a row, many failed log-ins in an hour, the data disk getting full, memory nearly used up, the newest backup too old, a burst of server errors, a jump in reports, user 3\'s MemeBox queue stuck.'],
  },
  {
    id: 'umiro-admin', section: 'Admin Hub: Site + traffic', title: '⚔ umiRO', where: 'Admin Hub → Site + traffic → ⚔ umiRO', who: ['userOne'], covers: ['⚔ umiRO'],
    what: 'How umiRO (the Ragnarok Online game) is doing: whether each world is online, how many people are playing on each one right now, characters made, uptime over the last day and week, the most players at once today, and the game log (worlds going down or coming back, refused game logins, connection errors). It refreshes every 30 seconds.',
    collects: ['Every minute the game\'s portal notes whether each world is online and how many people are playing, and keeps those notes for 30 days. The log keeps the newest events (with the Uminion username for refused logins).'],
    notes: [
      'If the page says the game is not answering, umiRO is not running on the VPS: start it with the steps in umiro/README.md.',
      "Athena's Server: one On/Off switch for each Chapter and Episode. A green light means that step's count of people online at once was reached. A step's switch can be turned On (press twice) once it is built and tested and the step before it is On; only the newest step that is On can be turned Off again (players in its lands go to Prontera). The world moves within a minute.",
      "Players: how many have signed up, how many are on each world now, and every game account with its Uminion user id, Loki's Anonymous number and the characters it has on now. Ban (press twice) locks that game account on every world and takes it out of the game at once; Unban gives it back.",
    ],
  },
  {
    id: 'traffic-button', section: 'Admin Hub: Site + traffic', title: 'Traffic', where: 'The Traffic button (top-left of the uHub; on phones it is in the Admin Hub and the bottom bar)', who: ['traffic'], covers: ['Traffic'],
    what: 'Opens the Traffic window: 16 pages of numbers about the site (19 for user id 1). Use Next page / Previous page or the page list. Each page is explained on the "Traffic" pages of adminHelp.',
    collects: ['See each Traffic page. Counts and sizes only: no passwords, card numbers or message text.'],
  },

  // ───────────────────────── Store ─────────────────────────
  {
    id: 'store', section: 'Store', title: 'Store (overview)', where: 'Admin Hub → Site + traffic → Store', who: ['top'], covers: ['Store', 'Sync now'],
    what: 'The store\'s admin window. WooCommerce is the source of truth for products, prices, cart and Stripe; the uHub copies it by SKU. Tabs: Seller payouts, Withdrawals (22.047: bank, card, crypto), SKU report, WooCommerce items (user id 1), Problems, Switches.',
    collects: ['Store actions are logged first in StoreActionLog (never paid twice, payments never retried).'],
    howTo: [{ title: 'Sync now', steps: ['Press Sync now (top right) to copy WooCommerce\'s products onto the uHub right away (it also runs by itself).', 'The SKU report tab shows when the last sync ran and whether it failed.'] }],
    notes: ['22.039: a member\'s new or changed item goes to WooCommerce by itself the moment it is saved; nobody has to press Sync now. If WordPress could not take it right then, the next sync (each hour, or Sync now) sends it again, up to 25 a time. Never one in the Trash or one deleted in WooCommerce on purpose.'],
  },
  {
    id: 'store-payouts', section: 'Store', title: 'Store → Seller payouts', where: 'Admin Hub → Store → Seller payouts', who: ['top'], covers: ['Seller payouts'],
    what: 'UnionWallet totals and every member sale. A member sale is held until the seller ticks "I shipped it" with photos; then user id 1 releases exactly the seller\'s share, or denies it and the buyer is refunded in full. Each sale shows sale = sales tax + card fee + seller (97% of what is left, as unionDollars) + UnionWallet (3%, last).',
    collects: ['Sales, amounts, shipping photos. Every cent moves through WalletLedger; rows are never edited. A copy of every store umiMail (receipts, sale, shipped, approved, refund, payoff, withdrawal) is kept word for word in StoreMailRecords, 27 years.'],
    howTo: [
      { title: 'Release a sale (user id 1)', steps: [
        'Find the sale marked "Seller says shipped: check the photos".',
        'Look at the photos.',
        'Press Release $X, read the box (tax, card fee, the seller\'s unionDollars, the Union\'s 3%), OK.',
        'That is all: the money is now the seller\'s unionDollars. They spend it on the site or withdraw it themselves (Stripe Connect); nothing is sent by hand.',
      ] },
      { title: 'Deny a sale', steps: ['Press Deny and refund buyer.', 'Write the reason (the seller and buyer are told).', 'If the refund failed, press Refund again.'] },
    ],
    notes: ['"Money check" in the UnionWallet box must say all sales add up. If not, releases/refunds/payouts it can\'t cover are stopped; see Problems.',
      'A denied sale leaves the seller owing Stripe\'s card fee; they pay it off themselves, rounded up to the whole dollar (the extra is a roundingUpPenaltyFee).',
      'To check what someone was told (a receipt\'s tax, a sale\'s numbers): table StoreMailRecords, or /api/store/admin/mail-records?user=&order=&sale= while signed in as user id 1.'],
  },
  {
    id: 'store-skus', section: 'Store', title: 'Store → SKU report + Send the rest', where: 'Admin Hub → Store → SKU report', who: ['top'], covers: ['SKU report', 'Send the rest to WooCommerce', 'Copy missing pictures only'],
    what: 'Lists uHub products with no WooCommerce match, WooCommerce products no uHub product uses, and SKUs used twice. For user id 1 it also has "Send the rest to WooCommerce".',
    collects: ['Nothing new: it compares the two product lists.'],
    howTo: [{ title: 'Send the rest to WooCommerce (user id 1)', steps: [
      'Read "Ready now" (how many new 2026_ SKUs, joins by exact name, pictures to copy).',
      'Press Send the rest to WooCommerce and wait for "Last run".',
      'Open Problems inside the box if any; fix those products in the WooCommerce items tab.',
      'Every SKU starting 2026_ was made by this button: recheck its price, picture, name and URL slug.',
      '"Copy missing pictures only" copies uHub pictures onto WooCommerce products that have none, without sending anything new.',
    ] }],
  },
  {
    id: 'store-woo', section: 'Store', title: 'Store → WooCommerce items (editor + picture fix)', where: 'Admin Hub → Store → WooCommerce items', who: ['userOne'], covers: ['WooCommerce items', 'Fix WooCommerce pictures', 'Check only', 'Save in WooCommerce'],
    what: 'Every WooCommerce product, searchable. Edit name, pictures, SKU, URL slug, descriptions, prices and shipping; saved in WooCommerce first, then copied onto the linked uHub product. The tab also has Send the rest and Fix WooCommerce pictures.',
    collects: ['What you type, saved into WooCommerce.'],
    howTo: [
      { title: 'Edit one product', steps: ['Search, press Edit.', 'Change what you need.', 'Press Save in WooCommerce. Back to the list returns.'] },
      { title: 'Fix WooCommerce pictures', steps: [
        'Press Check only first: it shows what would happen and changes nothing.',
        'Press Fix WooCommerce pictures: every linked product with a missing or broken picture gets the uHub picture. A working picture is never replaced; one you removed on purpose stays removed.',
        'WooCommerce products that are not linked to the uHub are matched by name (Samira\'s Wares, dashes, "Poster" in front, words in another order count as the same). Only a clear match gets a picture; [not linked] lines in the list show unclear matches and the closest uHub name.',
        'Twins: when Send the rest made a 2026_ copy of a product WooCommerce already had, the fix keeps the original (linked, with the picture) and moves the 2026_ copy to WooCommerce\'s Trash. You can restore it from the Trash in WooCommerce. A copy with orders or reviews is never touched.',
        'Read the result; anything still missing is listed with why. To fix an unclear one, make its name match the uHub product\'s name, then press Fix again.',
      ] },
    ],
  },
  {
    id: 'store-withdrawals', section: 'Store', title: 'Store → Withdrawals (sellers cash out)', where: 'Admin Hub → Store → Withdrawals', who: ['top'],
    covers: ['Withdrawals'],
    what: 'Sellers withdraw their own money from Home → My Store → SellerAccount (22.047): $100.00 or more, once a week, to their bank account or debit card through Stripe Connect. It became theirs when you released the sale after checking the shipping photos, so this is NOT an approval list, and nothing is sent by hand (Salem). Stripe Connect is not set up yet, so the sellers\' Withdraw button is disabled and this list stays empty; README 23.4 says every step to turn it on.',
    collects: ['Amount and the way (bank account or debit card). Stripe keeps the bank and card details; the site stores none. Stripe\'s fee is taken out of the seller\'s amount and shown here. Every step is logged first in StoreActionLog; the money moves in WalletLedger (seller → paid_to_seller).'],
    howTo: [
      { title: 'Turn withdrawals on (once)', steps: ['Set up Stripe Connect (README 23.4, steps 1–5).', 'Ask Claude to build the Stripe sending and switch WITHDRAW_READY on (README 23.4, step 6). The Withdraw button then lights up for sellers by itself.'] },
      { title: 'Read the list', steps: ['Each row shows the seller, the amount, where it goes, Stripe\'s fee and whether Stripe has sent it. A returned one went back into the seller\'s SellerAccount and doesn\'t count toward their weekly limit.'] },
    ],
    notes: ['The old "Payout sent / Payout failed" buttons on each sale are switched off, and so are the old "Mark sent / Return to seller" buttons: Stripe finishes or returns each withdrawal itself.', 'Venmo and Cash App were taken out (Salem, 2026-12-19). Crypto is ready but switched off: see "Crypto withdrawals (ready, switched off)".'],
  },
  {
    id: 'store-problems', section: 'Store', title: 'Store → Problems + Switches', where: 'Admin Hub → Store → Problems / Switches', who: ['top'], covers: ['Problems', 'Switches'],
    what: 'Problems: store steps that failed (tried again every hour; payments are never retried). Switches (user id 1): open or close the Million-Pixel board and TheGardenBux together (one switch lights the palm tree, button 4, and the bee, button 14, for everyone), Chatroom 3 passwords (one per page, or the shared one), and give PixelTickets for an order bought while logged out.',
    collects: ['Passwords are stored only as a hash.'],
    howTo: [
      { title: 'Set a Chatroom 3 password', steps: ['Switches → Chatroom 3 passwords.', 'Pick a room #01–#30 in the list, or "All rooms (shared password)" for every room without its own.', 'Type the new password (8 to 200 characters) and press Save.', 'To send a room back to the shared password, pick it and press "Use the shared password".'] },
      { title: 'Open Million-Pixel#23 and TheGardenBux to everyone (22.042)', steps: [
        'Switches → "Million-Pixel board + TheGardenBux" → press "Open both to everyone".',
        'Within 2 minutes every visitor\'s palm tree (button 4) turns on with its yellow background, and every logged-in member\'s bee (button 14) turns on with its green one. Your own screen changes at once.',
        'Logged-out visitors can look at the board; painting, posting and voting need an account.',
        'Press "Close both" to go back to only you. Tickets members already hold are kept.',
      ] },
      { title: 'Give PixelTickets for a logged-out order', steps: ['Fill in the WooCommerce order number, the item number and the member\'s user id.', 'Press Give.'] },
      { title: 'Sell a PixelTickets pack (22.037)', steps: [
        'In WooCommerce, make a normal product (not one sent from the uHub) whose name ends in "= N PixelTickets", for example "Pro- 1 GoldTicket = 250 PixelTickets", or give it the SKU PIXELTICKETS-250.',
        'Publish it with a price. Within an hour (or after Store → Sync now) it shows under "Buy PixelTickets" in Million-Pixel#23.',
        'A paid order adds the tickets to the buyer once; a refund takes them back. A product a member sells never counts as tickets.',
        'Everyone starts at 0 PixelTickets, the first 300 accounts too, until you have tested (bringing the gift back is Quest 153). The board stays closed until you open it here.',
      ] },
      { title: 'Test the board as a member (22.038)', steps: [
        'Log in and open Million-Pixel#23 (custom button 4, or Home → My Inventory → Use next to PixelTickets).',
        'The board (22.042): layers Live and 1–10 are the column on the left, the pixel box is on the right (on a narrow screen it goes under the board), and the PixelTickets packs are the coloured stacks of cash under the board.',
        'Type x (across) and y (down), each 0 to 999, in "Find a pixel" and press Check: it says whether that pixel is available, taken or full, and opens its box. Or click a pixel on the board.',
        'Click a pixel: the box says Empty or Taken (and "by you"), what painting it costs (1, 2, 4 … 512 PixelTickets for coats 1 to 10), which layer it would be, and how many tickets you have and will have left.',
        'Pick a colour from the round swatches, the rainbow swatch (any colour) or type its code, then press Paint. Your tickets go down in the board and in Home → My Inventory (its Recent changes list the pixel and layer). Paint the same pixel again to put a second layer on top; the Layers 1–10 buttons show each layer of the whole board.',
        'A 1,000 pack pays for a 1-ticket pixel and leaves 999: tickets are one balance, never kept as one big ticket.',
      ] },
    ],
  },

  // ───────────────────────── Traffic pages ─────────────────────────
  {
    id: 't1', section: 'Traffic', title: 'Traffic 1: Traffic', where: 'Traffic → page 1', who: ['traffic'], covers: ['Traffic'],
    what: 'Page hits for the past day, week, 30, 90, 180 days and year, plus the last 30 days one by one (hover a bar for that day).',
    collects: ['Counted by WordPress per hour: hits, phone hits, logged-in hits, and different visitors per day. No addresses are shown.'],
  },
  {
    id: 't2', section: 'Traffic', title: 'Traffic 2: Endpoints + uptime', where: 'Traffic → page 2', who: ['traffic'], covers: ['Endpoints + uptime'],
    what: 'Is the website up (checked every 5 minutes), open alerts (a check that failed twice in a row), API requests and server errors per day, a tester for any page, and every endpoint with its count and speed.',
    collects: ['Each request\'s address pattern, answer code and time (raw kept 7 days).'],
  },
  {
    id: 't3', section: 'Traffic', title: 'Traffic 3: Errors + logs', where: 'Traffic → page 3', who: ['traffic'], covers: ['Errors + logs', 'Mark as looked at', 'Clean up now'],
    what: 'Errors grouped (the same error in the same place), errors per day, and the logs database size.',
    collects: ['Error messages and where they happened (kept 90 days), never passwords or tokens.'],
    howTo: [{ title: 'Deal with a repeating error', steps: ['Fix the cause (or ask Claude).', 'Press Mark as looked at.', 'Come back later: if it shows again it is not fixed.'] }],
    notes: ['Clean up now deletes old log rows past their keep time right away (it also runs by itself).', 'Mark as looked at and Clean up now are for the top admins only; uA watches.'],
  },
  { id: 't4', section: 'Traffic', title: 'Traffic 4: Speed', where: 'Traffic → page 4', who: ['traffic'], covers: ['Speed'],
    what: 'Slow answers per hour, average answer time per day, the slowest endpoints, how fast pages load for visitors, and slow database queries.',
    collects: ['Timings only.'] },
  { id: 't5', section: 'Traffic', title: 'Traffic 5: Clicks + time on page', where: 'Traffic → page 5', who: ['traffic'], covers: ['Clicks + time on page'],
    what: 'The most-clicked buttons, which windows people click in, time on each page or window, visit length, clicks and visits per day, and how fresh the last backup is.',
    collects: ['Button names and times from browsers (no names of people).'] },
  { id: 't6', section: 'Traffic', title: 'Traffic 6: Databases', where: 'Traffic → page 6', who: ['traffic'], covers: ['Databases', 'Check health'],
    what: 'The disk the databases live on, each SQLite database with size and use, size and queries per day, and MySQL (WordPress + WooCommerce).',
    collects: ['Sizes and counts only.'],
    notes: ['"Check health" runs a read-only check. Anything but ✓ Healthy: take a backup first, then ask for help before changing anything.', 'Check health is for the top admins only; uA watches.',
      '22.056: "Room left" (user id 1 only, at the top): free space on each disk the site writes to, how many days it lasts at today\'s speed, each database\'s size, and each uploads folder (counted every 6 hours). Under 90 days: plan more room (README 26).'] },
  { id: 't7', section: 'Traffic', title: 'Traffic 7: Servers', where: 'Traffic → page 7', who: ['traffic'], covers: ['Servers'],
    what: 'Memory and disk, each container every 5 minutes, API CPU and memory, the VPS load, disk used per day.', collects: ['Machine numbers only.'] },
  { id: 't8', section: 'Traffic', title: 'Traffic 8: Connections', where: 'Traffic → page 8', who: ['traffic'], covers: ['Connections'],
    what: 'Requests per minute in the last hour, chat rooms with people in them now, connections to the other services (WordPress, pantry, MySQL), and the most live connections in a day.', collects: ['Counts only.'] },
  { id: 't9', section: 'Traffic', title: 'Traffic 9: Growth + capacity', where: 'Traffic → page 9', who: ['traffic'], covers: ['Growth + capacity'],
    what: 'A rough guess of how many people the site can hold at once, what fills up first, disk growth and which parts of the site do the most work.', collects: ['Worked out from the other pages.'] },
  { id: 't10', section: 'Traffic', title: 'Traffic 10: Members + sign-ups', where: 'Traffic → page 10', who: ['traffic'], covers: ['Members + sign-ups'],
    what: 'The sign-up funnel, how many come back after 1, 7 and 30 days, failed log-ins, sign-ups and active members per day.', collects: ['Counts only, no names.'] },
  { id: 't11', section: 'Traffic', title: 'Traffic 11: Store + email', where: 'Traffic → page 11', who: ['traffic'], covers: ['Store + email', 'Month by month', 'Last 30 days'],
    what: 'WooCommerce numbers, paid orders (last 30 days or month by month), all orders by state, and emails sent by WordPress.', collects: ['Order counts and totals, no buyer details.'] },
  { id: 't12', section: 'Traffic', title: 'Traffic 12: UmiMatch', where: 'Traffic → page 12', who: ['top'], covers: ['UmiMatch'],
    what: 'Joining and leaving, swiping, talking and playing, safety (blocks, reports), button clicks inside UmiMatch, and what members are looking for.', collects: ['Counts only.'],
    notes: ['22.039 (Salem): the one Traffic page uA (user id 10) does not get.'] },
  { id: 't13', section: 'Traffic', title: 'Traffic 13: MemeBox', where: 'Traffic → page 13', who: ['traffic'], covers: ['MemeBox'],
    what: 'Votes, favorites, comments and posts, button clicks, the most viewed posts, views per day, and user 3\'s post queue.', collects: ['Counts only.'] },
  { id: 't14', section: 'Traffic', title: 'Traffic 14: Databases + ports', where: 'Traffic → page 14', who: ['traffic'], covers: ['Databases + ports'],
    what: 'Missing tables or columns the code expects (checked on start and every 5 minutes), each database up or down, and every port with where to change it.', collects: ['Names of tables and ports only.'] },
  {
    id: 't15', section: 'Traffic', title: 'Traffic 15: UnionRadio', where: 'Traffic → page 15', who: ['traffic'], covers: ['UnionRadio', 'Delete'],
    what: 'Uploads, airing on time, listeners, who uploads the most, uploads per day, who heard each airing, the shared talk queue, reports, what went wrong and everything that happened lately. Every entry shows its ID number.',
    collects: ['Radio events (kept 7 days, problems 90 days) and airing audiences (open tabs, never accounts, kept 400 days).'],
    howTo: [{ title: 'Delete an entry by ID', steps: ['Find its ID on this page.', 'Type it in "Delete an episode or talk by its ID number" and press Delete.', 'For uA this goes through the same log as UnionRadio#15 moderation.'] }],
    notes: ['uA sees this page without the names of anonymous posters. uA reads the Reports box too (every report, no buttons on them).'],
  },
  { id: 't16', section: 'Traffic', title: 'Traffic 16: unionTV + diagnostics', where: 'Traffic → page 16', who: ['traffic'], covers: ['unionTV + diagnostics'],
    what: 'unionTV#15 and Go-Live! right now, views, the most watched airings, what went wrong, and every browser\'s own play and record report.',
    collects: ['Playback reports from browsers (no names for anonymous posts when uA looks).'] },
  { id: 't17', section: 'Traffic', title: 'Traffic 17: Store sales', where: 'Traffic → page 17', who: ['traffic'], covers: ['Store sales'],
    what: 'Sales, shipping, sellers and products for the past week, 30 days, 90 days and year, and every sale newest first (who bought what from whom).', collects: ['Sales records (no card numbers or addresses).'] },
  { id: 't18', section: 'Traffic', title: 'Traffic 18–19: Error traces', where: 'Traffic → pages 18 and 19', who: ['traffic'], covers: ['Error traces', 'Error trace detail'],
    what: 'Every error with the steps that led to it, grouped by "same error, same place", and a detail page for one trace.',
    collects: ['Error traces, always cleaned: never tokens, passwords, emails, phones, card numbers, IP addresses or what was typed.'] },
  { id: 't20', section: 'Traffic', title: 'Traffic 20: Million-Pixel', where: 'Traffic → page 20', who: ['traffic'], covers: ['Million-Pixel'],
    what: 'Million-Pixel#23 for the past day, week, 30, 90 days and year: packs sold and paid, PixelTickets bought, refunded and spent, coats of paint (on empty pixels and on top of others), painters, pixel looks, refused paints and why, the board\'s button clicks, layers, packs sold, members with tickets, every ticket change (who, +/−, why) and the newest coats. 22.040: PixelTickets of each colour (every member\'s tickets piled up into the biggest colours, 1 PixelTicket = 1 Black, then added up), the top 10 holders, the top 10 holders of each colour, where every ticket came from and went (bought, given by user id 1, refunded, spent, gifts), and the Ticket check (money check).',
    collects: ['Every ticket change and every coat of paint, with the member (kept for good, like the store records).', 'Pixel looks, refusals and button clicks as daily counts only (kept 400 days, no accounts).'],
    howTo: [{ title: 'Check a test purchase (22.038)', steps: [
      'Buy a pack while logged in, then open Traffic → page 20.',
      '"Every ticket change" shows +N "Bought (order #…)" for your account once the payment went through, and Home → My Inventory shows the same number.',
      'Paint a pixel: a −1 line (first coat) or −2, −4 … (coats on top) shows up, and "Newest coats of paint" names the pixel and its layer.',
    ] }, { title: 'Read the Ticket check (22.040)', steps: [
      'Green "All good" means every member\'s ledger adds up to their balance and every bought row points at a paid order line worth exactly that many tickets.',
      'Anything listed in red is worth a look (possible fraud or a bug): it names the member and the ledger row.',
      'The 1,941 tickets user id 1 gave user id 3 (one of each colour) are real tickets: they are in every total, and their ledger row says "Given by user id 1".',
    ] }] },

  { id: 't21', section: 'Traffic', title: 'Traffic 21: TheGardenBux', where: 'Traffic → page 21', who: ['traffic'], covers: ['TheGardenBux'],
    what: 'TheGardenBux (22.041) for the past day, week, 30, 90 days and year: posts, posters, Black tickets given and winners, votes and button clicks; totals (posts, pictures and videos, votes, removed posts, bans, reports); the Black tickets TheGardenBux gave next to the tickets bought (kept apart in the PixelTicket ledger as "TheGardenBux"), the top 10 winners and posts, the last 50 tickets, the admin log, and the ticket check.',
    collects: ['Posts, votes, tickets and admin actions with the member (kept like the store records).', 'Button clicks and server steps as daily counts only (kept 400 days, no accounts).'],
    howTo: [{ title: 'Read the ticket check', steps: [
      'Green means every Black ticket TheGardenBux gave has exactly one PixelTicket ledger row of 1 ticket for the same member, and nobody has more than 100.',
      'Anything in red names the reward or ledger row to look at (possible fraud or a bug).',
      'Traffic → page 20 also shows these tickets as "From TheGardenBux", apart from "Bought (paid orders)".',
    ] }] },
  { id: 't23', section: 'Traffic', title: 'Traffic 23: Chat', where: 'Traffic → page 23', who: ['traffic'], covers: ['Chat'],
    // 22.083 (README 32.16)
    what: 'The uHome-Hub chat rooms in counts only, never what anyone wrote or who: messages per day for 14 days (guests\' share and pictures), the busiest rooms, the busiest hours (each room\'s own clock), the time until a room\'s first messages show, and the Sister Union rooms with nothing in a week (worth renaming, merging or keeping).',
    collects: ['Daily counts per room (kept 400 days). No text, no names.'] },
  { id: 't22', section: 'Traffic', title: 'Traffic 22: UnionWaterfall#11', where: 'Traffic → page 22', who: ['traffic'], covers: ['UnionWaterfall#11'],
    what: 'UnionWaterfall#11 (README-UnionWaterfall11.md) for the past day, week, 30, 90 days and year: postings shared, live and rejected, posters, applies and appliers, button clicks; live jobs per job site; why postings were rejected; tiles, businesses, contested postings, bans, reports, conversations and paid tiers; the week\'s top contributors; the admin log.',
    collects: ['Postings, applies and admin actions with the member (like the store records).', 'Button clicks and server steps as daily counts only (no accounts).'] },
  {
    id: 'gardenbux', section: 'TheGardenBux', title: 'TheGardenBux (button 14)', where: 'Page 1 of the 10,000 buttons → button 14 (the bumblebee on green)', who: ['userOne'],
    what: 'A second MemeBox: members share a post of up to 30 pictures or videos and vote up or down (their own post too; every post starts at +1 with its owner\'s vote). The first time a post reaches +10, +20, +30 … its owner gets 1 Black ticket (1 PixelTicket) in My Inventory and a umiMail; each mark pays once, at most 100 per member. Posts show one at a time and move on by themselves like MemeBox posts. −5 only hides a post (members can tap it to show it or go to the next post), −10 reports it to user id 1 for moderation, −30 removes it. The bee is greyed out for members until you open it with the Million-Pixel switch (Admin Hub → Store → Switches), which opens Million-Pixel#23 at the same time. The wrench (GitHub) is button 24 now, on button page 2.',
    collects: ['The pictures, videos and caption a member shares, their votes and reports, and every Black ticket given (with the member).'],
    howTo: [{ title: 'Your tools on every post', steps: [
      '+10: gives the post 10 points at once; if that passes a mark, the owner gets the Black ticket straight away.',
      'Remove: takes the post down (kept in DeletedContent).',
      'Ban: the member can\'t post, vote or win tickets in TheGardenBux; their posts stay up.',
      'PermaBan: bans the member from the whole site.',
      'Open "Admin log, reports and bans": every action, and every removal at −30, has Undo. Undo of +10 takes the points off but keeps a ticket already given.',
    ] }, { title: 'Open it to everyone (22.042, was Quest 154)', steps: [
      'Admin Hub → Store → Switches → "Open both to everyone": the bee lights up on button 14 for every logged-in member, together with the palm tree (Million-Pixel#23).',
    ] }],
  },
  {
    id: 'gardenbux-switch', section: 'TheGardenBux', title: 'Pause the Black tickets', where: 'Admin Hub → Site + traffic → Site settings → page 3', who: ['userOne'],
    what: 'The switch "Bux From TheGardenBux Being Given Out: Yes or No?". No pauses every Black ticket from TheGardenBux; posts and votes keep working. Marks a post reaches while paused are paid at that post\'s next vote or +10 after you switch it back to Yes.',
    collects: ['Only your choice.'] },

  {
    id: 'withdraw-crypto-switch', section: 'Store', title: 'Crypto withdrawals (ready, switched off)', where: 'Nowhere yet: it is commented out in the code (README 23.4)', who: ['userOne'],
    what: 'What\'s up with crypto: a way for sellers to withdraw in Tether (USDT, on Tron or Ethereum) is built and tested (the wallet-address checks are in uhub-api/server/store/crypto-options.ts), but every line that would show it or use it is commented out, so it is OFF and nobody can pick it. There is no switch in the Admin Hub until it is turned on. README 23.4 "Crypto: ready, not switched on" lists the lines to put back, what to check first (network fees come out of the seller\'s withdrawal, wrong-network losses are permanent, records, tax), and how to add another coin.',
    collects: ['Nothing while it is off. Turned on, it would keep only the seller\'s public wallet address; the site never holds a wallet key or seed phrase.'] },

  // ───────────────────────── Fixes, step by step ─────────────────────────
  {
    id: 'fix-pictures', section: 'Fixes, step by step', title: 'Broken or missing WooCommerce pictures', where: 'Admin Hub → Store → WooCommerce items', who: ['userOne'],
    what: 'When product pictures are missing or broken in the WooCommerce store.',
    howTo: [{ title: 'In this order', steps: [
      'Admin Hub → Site + traffic → Store → WooCommerce items.',
      'Fix WooCommerce pictures → Check only (changes nothing; read what it would do).',
      'Press Fix WooCommerce pictures.',
      'Then press Send the rest to WooCommerce again, so items that were skipped before (for example SKUs with commas) go over too. Fix first: it links uHub products to the WooCommerce products that already have their name, so Send the rest makes no twins of them.',
      'Press Check only once more: any twin or unclear name that is left shows there.',
      'Check a few products in the store. Anything still listed under Problems: open it with Edit and add the picture by hand.',
    ] }],
  },
  {
    id: 'fix-radio', section: 'Fixes, step by step', title: 'Someone said something bad on UnionRadio#15', where: 'Admin Hub → UnionRadio#15 moderation', who: ['radio'],
    what: 'When listeners vote an entry down, or you hear something that must go.',
    howTo: [{ title: 'In this order', steps: [
      'Admin Hub → UnionRadio#15 moderation → Flagged (or Look up by ID if you know the number).',
      'Listen to it.',
      'Logged-in member: "Ban the member + delete". Anonymous entry by a member: "Ban whoever posted it + delete" (their name stays hidden). Logged-out visitor: Delete (no ban is possible).',
      'Check the Log tab: your action is there.',
    ] }],
  },
  {
    id: 'fix-site-down', section: 'Fixes, step by step', title: 'An alert says a check failed', where: 'Traffic → page 2', who: ['traffic'],
    what: 'When an alert email or the red dot says a site check failed twice in a row.',
    howTo: [{ title: 'In this order', steps: [
      'Traffic → page 2 Endpoints + uptime: see which check is red.',
      'Use "Test an endpoint or page" on it.',
      'Traffic → page 3 Errors + logs: look for errors at the same time.',
      'Traffic → page 7 Servers and page 14 Databases + ports: is something down or full?',
      'Tell the unionHouse (user id 1) what you saw, with the times.',
    ] }],
  },
];

export type HelpViewer = { isUserOne: boolean; topAdmin: boolean; radioModerator: boolean; trafficViewer: boolean };

/** The pages this admin may read (a page shows when any of its `who` fits). */
export function pagesFor(viewer: HelpViewer): HelpPage[] {
  return ADMIN_HELP_PAGES.filter(page => page.who.some(who =>
    who === 'userOne' ? viewer.isUserOne
      : who === 'top' ? viewer.topAdmin || viewer.isUserOne
        : who === 'radio' ? viewer.radioModerator || viewer.topAdmin
          : viewer.trafficViewer || viewer.topAdmin));
}

/** For the search box: every word of the page in one lower-case string. */
export const pageText = (page: HelpPage) => [page.title, page.where, page.what, ...(page.collects || []), ...(page.notes || []),
  ...(page.howTo || []).flatMap(h => [h.title, ...h.steps])].join(' ').toLowerCase();
