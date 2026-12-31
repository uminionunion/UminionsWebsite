# Uminion Website: Architecture and Maintenance Guide

Last updated: 2026-12-10. Start here before changing the website. Keep this README updated alongside changes to navigation, features, APIs, database structure, loading behavior, or deployment. This guide covers the public application and ordinary development workflow.

This is the single maintained project guide. [README-ARCHIVE.md](README-ARCHIVE.md) combines the superseded setup and lag guides and is marked OUTDATED throughout its historical sections. Dependency/vendor READMEs are not project instructions and must not be consolidated or deleted. Privileged account tiers, restricted-tool procedures and credentials are deliberately outside both guides.

## Table of contents

- [1. System overview](#1-system-overview)
- [2. Active entry points](#2-start-with-the-active-entry-points)
- [3. The 10,000 buttons](#3-the-10000-buttons-where-and-how-to-modify-them)
- [4. Feature-to-file map](#4-feature-to-file-map)
  - [Mobile dashboard and More rows](#approved-mobile-dashboard-branchexpansion001)
- [5. API and persistent storage](#5-api-and-persistent-storage)
- [6. Pantry Finder and SQL data](#6-pantry-finder-and-its-sql-data)
- [7. Loading and performance](#7-loading-and-performance-preserve-these-boundaries)
  - [Chat loading indicators](#chat-loading-indicators)
- [8. Build, deployment and validation](#8-build-deployment-and-validation)
  - [Launch the live browser / local preview](#launch-the-live-browser--local-preview)
  - [Lag tracker (local preview only)](#lag-tracker-local-preview-only-quest-39)
  - [Meme uploads and sound](#meme-uploads-and-independent-sound)
  - [Profile, cover and Photo Library](#profile-cover-and-photo-library-lifecycle)
  - [Input protection and sanitation](#input-protection-and-upload-sanitization)
  - [HTTP 500s and schema compatibility](#reported-http-500-errors-and-schema-compatibility)
- [9. Maintenance rules](#9-maintenance-rules-for-future-changes)
  - [Dialog integration](#dialog-integration-and-documentation-baseline-2026-10-16)
  - [Saved image collections and startup refresh](#saved-image-collections-and-startup-refresh)
  - [Main Cart (internal cart)](#main-cart-internal-cart)
- [10. Navigation and route tracing](#10-navigation-and-route-tracing)
- [11. Patching, rebuilding and safe delivery](#11-patching-rebuilding-and-safe-delivery)
- [12. Troubleshooting and acceptance checklist](#12-troubleshooting-and-acceptance-checklist)
- [13. Change log](#13-change-log)
  - [13.000 ⚠ Open warnings (keep until fixed)](#13000-open-warnings-keep-until-fixed)
- [14. Hostinger VPS explanation (by Salem)](#14-hostinger-vps-explanation-by-salem)
- [15. VPS architecture (by Salem)](#15-vps-architecture-by-salem)
- [16. Preview vs production: how they are kept apart](#16-preview-vs-production-how-they-are-kept-apart)
- [17. UmiMatch#22: how it works](#17-umimatch22-how-it-works)
  - [17.1 UmiMatch reactions and emojis: how to add more (grow this list)](#171-umimatch-reactions-and-emojis-how-to-add-more-grow-this-list)
- [19. Bringing production logs into development, and reviewing them](#19-bringing-production-logs-into-development-and-reviewing-them)
- [20. Where things live (a quick finder)](#20-where-things-live-a-quick-finder)
- [21. V3.06 TeenyTinyUpgrade: WooCommerce store, security and apps](#21-v306-teenytinyupgrade-woocommerce-store-security-and-apps-2026-12-15)
  - [21.001 Map and the deploy-survival rule](#21001-how-to-read-section-21-and-the-v306-map)
  - [21.023 Steps only Salem can do (VPS, accounts)](#21023-steps-only-salem-can-do-on-the-vps-and-in-accounts-step-by-step)
  - [21.024 Optional quests (key rotation first)](#21024-optional-quests-after-v306)
- [22. Security sweep, UnionRadio clean-up, polish and speed (2026-12-16)](#22-security-sweep-unionradio-clean-up-polish-and-speed-four-batches-2026-12-16)
  - [22.020 Tests and steps only Salem can do](#22020-tests-and-steps-only-salem-can-do)
  - [22.021 v3.6.01 miniPatch: Send the rest to WooCommerce](#22021-v3601-minipatch-send-the-rest-to-woocommerce-2026_-skus)
  - [22.027 miniPatch tests and steps only Salem can do](#22027-v3601-minipatch-quest-moves-tests-and-steps-only-salem-can-do)
- [Outdated archive](README-ARCHIVE.md)
- [Quests to Tackle on Before 3rd Birthday](Quests-To-Tackle-On-Before-3rd-Birthday.md) (prioritized to-do list, not a guide)

## 1. System overview

This is not a single React application or a single database:

| Layer | Source | Responsibility |
|---|---|---|
| WordPress / Astra child theme | [wp-content/themes/astra-child](wp-content/themes/astra-child) | Outer page, legacy PHP functionality, mount points, page styling |
| uHub React / TypeScript / Vite | [includes/uhub](includes/uhub) | Main interactive interface, numbered buttons, profiles, stores, feed, broadcasts, chat |
| uHub Express / Kysely / SQLite | [uhub-api](uhub-api) | Accounts, application records, uploads, chat sockets, feature APIs |
| Pantry React / Leaflet | [includes/pantry-finder](includes/pantry-finder) | Standalone pantry launcher and components also imported directly into uHub |
| Pantry Express / Kysely / SQLite | [pantry-api](pantry-api) | Pantry records, location data, geocoding, candidate routes |

WordPress uses MySQL. Each Node service uses its own SQLite database. Do not assume that WordPress accounts, uHub accounts, and pantry records share one schema.

Browser requests follow this path:

```text
Browser -> host nginx -> WordPress / Apache (published port 4002)
  /uhub/dist/                 -> compiled uHub frontend
  /pantry-finder/dist/        -> compiled standalone pantry frontend
  /api/...                   -> uhub-api:4001
  /socket.io/...              -> uhub-api:4001 (chat connection)
  /data/...                  -> uHub runtime static data
  /pantry-api/api/...         -> pantry-api:4000
```

Routing is configured in [apache-uhub-proxy.conf](apache-uhub-proxy.conf), [apache-pantry-proxy.conf](apache-pantry-proxy.conf), and [docker-compose.yml](docker-compose.yml). Use same-origin browser URLs; do not hard-code internal Docker addresses into React.

## 2. Start with the active entry points

- [front-page.php](wp-content/themes/astra-child/front-page.php): outer page markup, substantial inline CSS/JavaScript, legacy media/archive/forms, and React integration. Read surrounding code before changing it.
- [functions.php](wp-content/themes/astra-child/functions.php): child-theme hooks, parent stylesheet, PHP session and CSRF setup.
- [style.css](wp-content/themes/astra-child/style.css): child-theme metadata and stylesheet; not the only location of page CSS.
- [uHub main.tsx](includes/uhub/src/main.tsx): mounts on `emojiLineForGitHubQuest34onFrontPage001`, falling back to `root`, and establishes the isolated root.
- [uHub App.tsx](includes/uhub/src/App.tsx): authentication provider, launcher/autolaunch, profile dialogs, shared-profile URL handling and top-level routing.
- [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx): main hub composition, desktop/mobile layouts, navigation, feature selection, stores, carousels and many inline feature components.

Important: similarly named `MainHubUpgradeV001...` and `MainUhubFeatureV001...` files coexist. Follow imports from the active entry point before editing; a similar filename is not proof it is used.

## 3. The 10,000 buttons: where and how to modify them

The numbered button area is a hard-coded page/slot map, ~~not 10,000 separate React files~~ and not a SQL-generated menu. **Since 22.060
every button also has its own React file** (Salem): `custom-buttons/10,000buttons/1-1000/Button00001.tsx` … `10001-11000/Button10012.tsx`,
11 folders of up to 1,000; to change ONE button's look or job, edit its file (how: `10,000buttons/README.md`; glue: `own-button.tsx`).
**Since 13.041 the buttons have their own folder,** [includes/uhub/src/features/custom-buttons/](includes/uhub/src/features/custom-buttons/) (Salem: so they can
be looked after on their own). Before that they lived inside the hub file; that version is in git (commit e7e7415b).

| File | What it holds |
|---|---|
| [custom-button-pages.ts](includes/uhub/src/features/custom-buttons/custom-button-pages.ts) | **Where** each button sits: pages 1–72 (`customButtonSlots(page)`), the page count (715), `pageOfButton(number)`. |
| [additional-hard-coded-custom-button-pages.ts](includes/uhub/src/features/custom-buttons/additional-hard-coded-custom-button-pages.ts) | Pages 73–715. |
| [custom-button-actions.ts](includes/uhub/src/features/custom-buttons/custom-button-actions.ts) | **What** a button does when clicked (`runCustomButton`): one branch per button, each commented. |
| [CustomButtonGrid.tsx](includes/uhub/src/features/custom-buttons/CustomButtonGrid.tsx) | **How** a page looks (icons, colours, titles, switched-off buttons) and the scroll box (Quest 46: only the grid redraws while scrolling). |

How they connect: the hub file ([MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx))
keeps the page number (`customizableButtonPage`) and the things buttons may change (which centre view shows, the stores window, Snake, About/Terms…).
Its `activateCustomButton(number, page)` hands those to `runCustomButton`. **Every click goes through it:** the grid, the cover and bottom banners and
adverts (`activateBannerButton`, which finds the page with `pageOfButton`), so a button behaves the same wherever it's opened from.

Lookup values are ordered arrays of 16 slots (4×4, left to right, top to bottom): numbers identify buttons; text such as `CustomButtonsPage073sNextPageButton`
is a page arrow (only the `sPreviousPageButton` / `sNextPageButton` ending matters); `null` is an empty slot. Page 1 shows Friends and Code first, so its
list has 14 entries. Pages are clamped to 1–715; changing the range means updating the lookup and `CUSTOM_BUTTON_PAGE_COUNT` together.

Many numbers are only meant for one page (the actions check the page too), so don't attach a new global number branch without checking that.

Public examples on page 715: button 9998 opens About Us, 9999 opens Terms of Use & Service (both [features/hub/SitePageModal.tsx](includes/uhub/src/features/hub/SitePageModal.tsx)),
and 10000 opens the main Uminion website.

For a button change:
- Find its page and slot in custom-button-pages.ts, its action in custom-button-actions.ts and its look in CustomButtonGrid.tsx; change action and look together.
- If it opens a feature, follow the centre view (`broadcastView`) into [features/hub/BroadcastView.tsx](includes/uhub/src/features/hub/BroadcastView.tsx).
- For saved data, add or reuse a backend route and database table rather than storing records in the button lookup.
- Check desktop/mobile, paging, keyboard access, and visitor/logged-in behaviour; run `banner-actions` and `mobile-dashboard` tests in `uhub-api`.
- Rebuild uHub and update this section if the structure changes.

## 4. Feature-to-file map

### How the hub file is split (13.041)

The hub window starts in [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx) (~2,300 lines:
the hub's state, stores/products loading, Main Cart, the desktop and mobile layouts). Pieces that can be looked after on their own live in their own files
(Salem, 13.041); the hub file imports them. "Loads when opened" = a separate chunk in `dist/chunks/`, fetched the first time it is used.

| File | What it is | How it connects |
|---|---|---|
| [features/custom-buttons/](includes/uhub/src/features/custom-buttons/) | The 10,000 Customizable-Buttons | Section 3. |
| [features/hub/BroadcastView.tsx](includes/uhub/src/features/hub/BroadcastView.tsx) | The centre: UnionNews#14 front page (MemeBox, UnionNews carousel, World Feed), UnionRadio#15, Find-a-Pantry#13, UmiMatch#22, Million-Pixel#23, Beta Button | The hub passes `broadcastView` and its setters; Pantry, UmiMatch and Million-Pixel load when opened. Also holds `FrontPageSocial` (World Feed + post box). |
| [features/hub/carousels.tsx](includes/uhub/src/features/hub/carousels.tsx) | Top-left (`left-top`), bottom-left (`left`), UnionSAM#20 right (`right`), cover, centre anchor, bottom banner | Lists from `/api/carousels/<slot>/items`, fetched once per page view and shared; banner clicks call the hub's `activateBannerButton`. Admins edit them in [AdminHub.tsx](includes/uhub/src/features/profile/AdminHub.tsx). |
| [features/hub/site-pages.tsx](includes/uhub/src/features/hub/site-pages.tsx) + [SitePageModal.tsx](includes/uhub/src/features/hub/SitePageModal.tsx) | About Us, Terms of Use & Service, the Welcome sentence | Text from `/api/site-pages/<key>`; the window loads when opened. |
| [features/hub/HomeModal.tsx](includes/uhub/src/features/hub/HomeModal.tsx) | The Profile "Home" window | Loads the first time it opens, then stays (a half-written post isn't lost). |
| [features/hub/UnionPoliticCandidates.tsx](includes/uhub/src/features/hub/UnionPoliticCandidates.tsx) | UnionPolitic candidate cards | Data from the Pantry API (`/pantry-api/api/candidates`). |
| [features/hub/social-links.tsx](includes/uhub/src/features/hub/social-links.tsx) | The footer social-link rows | Plain lists; the hub pages through them. |
| [features/hub/hub-buttons.tsx](includes/uhub/src/features/hub/hub-buttons.tsx) | Logged In / Log Out?, site mute, Admin Hub buttons | Used by the hub and BroadcastView. |
| ~~[features/unionradio/UnionRadioPlayer.tsx](includes/uhub/src/features/unionradio/UnionRadioPlayer.tsx) | UnionRadio#15 player (paused) | Moved unchanged; its upgrade is Quest 48.~~ (out of date, 13.054: commented out) |
| [features/unionradio/](includes/uhub/src/features/unionradio/) | UnionRadio (13.053–13.058): `UnionRadioView.tsx` (tabs, My Broadcasts, Play All), `radio-ui.tsx` (tiles, icons, List/Tile), `radio-takeover.tsx` (unmute, LIVE NOW bar, tab row), `NowPlayingBar.tsx` (+ purple `RadioControlGroup`), `radio-header-ticker.tsx`, `BroadcastEditor.tsx`, `radio-share.ts`; engine `lib/radio-engine.ts` | Server `uhub-api/server/unionradio*.ts`. |
| [features/umimail/UmiMailPanel.tsx](includes/uhub/src/features/umimail/UmiMailPanel.tsx) | umiMail inside Settings (13.058) | Server `umimail.ts`; unread count `lib/umimail.ts`. |
| [features/umimatch/](includes/uhub/src/features/umimatch/) | UmiMatch#22 | Section 17. |
| [hooks/useMobileViewport.ts](includes/uhub/src/hooks/useMobileViewport.ts) | "Is this a phone-sized screen?" (767px) | Shared by the hub and BroadcastView. |

Still inside the hub file on purpose: the stores and Main Cart (they move out during the WooCommerce quests, Quest 16) and the unused `ProductBox`
(the WooCommerce quests decide about it). Tests that check the hub's code read all these files through
[uhub-api/tests/hub-source.mjs](uhub-api/tests/hub-source.mjs).

### Approved mobile dashboard: branchExpansion001

The approved Testing000 mobile dashboard has been ported to Testing002. The reactive breakpoint is 767px and below; desktop keeps its existing layout and features. Layout and navigation are in [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx), with mobile rules in [index.css](includes/uhub/src/index.css).

- The Uminion Union title opens mobile About Us, including the welcome/rally description, coding link, and saved About Us content with applicable administrator editing controls. Login/signup remain beneath the title; the site sound control occupies the top right. The separate welcome/exclamation row and mobile header X are removed. Close uHub is under More.
- For signed-in members, the mute control shares the brand row at the far right; the shared desktop/mobile Logged In status (green dot, gray text) sits directly beneath it, on the username row. Clicking it shows the same red Log Out? confirmation on both layouts. Avatar, brand and username remain on the left; picture/cover editing remains below.
- The circled customizable-button symbols (book, palm/skull, wheel/ship, key, tools, star, projector/image and next-page), plus heart and previous-page controls, use bundled Lucide SVGs in the shared desktop/mobile grid rather than OS-dependent emoji glyphs. Shapes and active-state changes now match across devices; existing actions and paging are unchanged. Unchanged animal/hieroglyph buttons still use their existing characters.
- MemeBox uploads require a nonblank title for every account except authenticated numeric user ID `3`. That account alone may omit both title and description when uploading supported media (MP4/GIF/JPG/JPEG/PNG); the API derives the exemption from the signed-in identity, never a submitted user ID. Text validation, authentication, media limits and sanitization still apply. Descriptions remain optional for everyone, and post-edit/comment validation is unchanged. This is an API behavior change as well as a form update; rebuild/restart the uHub API when deploying it. No database/schema migration is required.

Header/upload verification (2026-10-21): API compilation and focused mobile/media tests passed. Isolated API tests cover untitled ID-3 uploads in all five supported formats, blank/omitted captions, rejection for IDs 1/2/13/30 and string `"3"`, spoofed form identity, invalid caption types, and required media. A real Edge fixture using the built CSS and source-derived header passed 15 member/logout/visitor cases at 320/360/390/430/700px, checking row alignment, far-right positioning, no horizontal overflow and desktop-matching status colors. This does not replace testing on a physical phone.

- Above the cover, shortcuts are Profile (the existing login-gated Home/profile surface), uHome-Hub, UnionRadio, a rotating UmiMatch/Coming Soon slot, and 10,000. The supplied [10,000-button logo](includes/uhub/public/mobile-custom-buttons-logo.png) replaces its former ellipsis. Footer order is Front Page, Stores, a rotating Find a Pantry/Coming Soon slot, and More. The **top slot** (`#uhub-mobile-coming-soon-top`) shows the red (`#dc2626`) Button003 heart labelled **UmiMatch** first, then switches to the disabled Coming Soon anvil every **6.7 seconds**, back and forth. Tapping the heart opens umiMatch exactly like Button003. The **footer slot** (`#uhub-mobile-coming-soon-footer`) shows the blue (`#2563eb`) Button005 lion labelled **Find a Pantry** first, then switches to the disabled Coming Soon anvil every **7.6 seconds**. Tapping the lion opens Find a Pantry exactly like Button005. While showing Coming Soon, both slots stay disabled with no click action, and the footer one is dimmed. The timers (`MOBILE_TOP_ANVIL_ROTATE_MS`, `MOBILE_BOTTOM_ANVIL_ROTATE_MS`) run only on mobile.
- The top 10,000 shortcut is the only mobile entry to the customizable-button page. It uses the existing shared page/slot map, actions, permissions, scrolling and page controls (1-715), not a duplicate grid or modal. Its heading is "Your 10,000 Customizable-Buttons:" with only the orange coding link centered underneath. More has three matching full-width rows immediately above the bottom navigation: Friends, Social links & promotions, then Close uHub. Friends retains its existing center-view action, pending-request count and logged-out disabled state, with an upward chevron at the right. Social links & promotions retains its expand/collapse behavior and inserts its contents between that row and Close uHub. Close uHub has an X at the right and uses the original close callback. These rows share background, padding, typography and touch-target sizing; the former outlined buttons below the More heading are removed.
- On the front page, World Feed and the post composer replace the anchor image in the carousel row's left third. The adjacent carousel uses the other two thirds. The collapsed feed is 192px high; clicking, typing or keyboard interaction expands it to two thirds of the row width and 384px high, while the adjacent carousel uses the remaining third. Clicking or focusing outside collapses the feed. Both surfaces remain within their own columns; the old lower feed is not duplicated.
- Unsent mobile post text lives only in page-layout React state in [App.tsx](includes/uhub/src/App.tsx), passed into the main hub. Collapsing the feed, changing mobile sections, switching broadcasts, closing/reopening uHub, or opening About Us does not submit or discard it. Refresh/page teardown, account logout/change, or a successful submission clears it; failed submissions keep the draft and show an error. There is no draft database route or browser-storage persistence.
- The eight mobile MemeBox controls (Previous, Upload, Upvote, Comments, Next, User Posts, Downvote and Favorites) use compact, non-overlapping side rails. Previous/Upload and Next/User Posts stay at the top of the media; Upvote/Comments and Downvote/Favorites stay at its bottom, with a flexible spacer between pairs. The media stack and both rails share grid row 1; title/description/attribution use row 2, so a long caption does not pull the bottom buttons below the image. The mobile viewer uses `display: contents` to share that grid without moving its DOM/event handlers; image/video sizing changes automatically resize the row. Each rail reserves at least 172px for four 40px controls and three 4px gaps. All icon assets and existing actions, counts, media zoom and independent sound behavior are retained. Additional MemeBoxes and the shared credit are hidden only on mobile. The separate creator/alternate-content strip is commented out with a restoration note; desktop keeps its original strip.
- On mobile UnionNews#14 (Front Page) only, the broadcast title and its previous/next arrows appear below the MemeBox instead of above the feed/carousel. Other broadcasts and desktop retain navigation at the top. Broadcast hooks execute before alternate-view returns to avoid hook-order errors when changing broadcasts.
- Stores keeps Browse All Stores with its mountain icon. The left managed product carousel moves from the bottom of mobile uHome-Hub to below the Stores heading/browse controls and above the selected regional store (initially UnionSAM#20). It uses the same saved left-carousel collection and scheduler; desktop placement is unchanged. The numbered uHome-Hub/chat section and unread indicators are available through the top shortcut.
- Mobile profile dialogs, the photo editor, Home/profile and store-browser grids have responsive sizing, scrolling and overflow rules. Existing explicit-save photo behavior, Photo Library ownership/lazy loading and resource cleanup remain intact.
- The prior focused World Feed SQL-injection review found no vulnerability in the submission/read path. The identical Testing002 [social-posts.ts](uhub-api/server/social-posts.ts) inserts post text through Kysely `.values(...)` and applies feed cursors through query-builder comparisons, not SQL string concatenation. Type/length validation supplements parameterization; SQL-looking punctuation remains ordinary post data. This is not a whole-application security audit.

Build with `npm.cmd run build` in `includes/uhub`. The public logo is copied into the build alongside JS/CSS and must be deployed too. [Dockerfile](Dockerfile) copies the complete uHub build directory. A disk build alone does not refresh a running WordPress container; publishing/rebuilding a live environment remains a separate deployment step. This frontend port does not require API/schema changes, database migrations, or copying Testing000 data, uploads, dependencies, credentials or preview configuration.

Regression coverage is in [mobile-dashboard.test.mjs](uhub-api/tests/mobile-dashboard.test.mjs) alongside the existing media/profile tests. Check 320/390/430px mobile layouts and 1440px desktop, visitor/member navigation, both disabled placeholders, feature pagination/actions, exact feed dimensions, draft retention/reset rules, carousel placement, photo editing and library cleanup. Validate against Testing002's own type-check baseline; do not assume its existing unrelated errors are fixed by this mobile port.

Mobile image-edge rail correction: all 10 focused dashboard tests passed, including the eight existing button handlers and row/spacer assertions. A real Edge layout fixture using the generated CSS passed 30 cases across 320/360/390/430/700px container widths and 200/350/600px media heights: first buttons aligned to media top, last buttons aligned to media bottom, no button overlap, and captions below the rails. The frontend was rebuilt and the local preview updated. These fixture checks do not claim a walkthrough of every production post.

Testing002 mobile verification (2026-10-18): all 20 targeted mobile/media/profile/lifecycle tests passed, and the frontend production build passed. Browser checks loaded Testing002's built assets into the existing local preview page with fixture accounts and intercepted mutations; 320/390/430px mobile, 1440px desktop, navigation, feature scrolling, exact feed geometry, draft lifecycle, Stores placement, profile/editor overflow and runtime-error checks passed without real account/post writes. The full frontend compiler reported the same 40 pre-existing diagnostics before and after the initial port (no new messages, ignoring shifted line positions). Initial source/test/logo parity and unchanged non-port files were checked; Testing002's subsequent More-row refinement is an intentional difference from Testing000. No production deployment, API restart or replacement of the Testing000 preview assets was performed.

The subsequent More-row refinement passed the same 20 targeted tests and production build. Browser checks additionally verified identical row background/padding/type sizing and full-width alignment, 44px-or-larger touch targets, row order at all three mobile widths, social expansion/collapse, the member Friends view, visitor disabling and Close uHub. The compiler still reports only the same 40 baseline diagnostics. Both consolidated guides' local links and contents anchors resolve; only the two project README files remain outside vendor dependencies.

Paths below are under [includes/uhub/src](includes/uhub/src), unless a backend is named.

| Task | Start here |
|---|---|
| Hub layout, header/footer, view selection | [features/profile/MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx) |
| Sister Union routes | [features/uminion/MainUhubFeatureV001ForSisterUnionRoutes.tsx](includes/uhub/src/features/uminion/MainUhubFeatureV001ForSisterUnionRoutes.tsx) |
| Login/signup and session state | [features/auth](includes/uhub/src/features/auth), [hooks/useAuth.tsx](includes/uhub/src/hooks/useAuth.tsx); backend [auth.ts](uhub-api/server/auth.ts) |
| Own/other profile, settings, friends | Active `MainUhubFeatureV001For...` components in [features/profile](includes/uhub/src/features/profile); backend [friends.ts](uhub-api/server/friends.ts) |
| Profile/cover editor and Photo Library | [ProfilePhotoEditor.tsx](includes/uhub/src/features/profile/ProfilePhotoEditor.tsx), [UserPhotoLibrary.tsx](includes/uhub/src/features/profile/UserPhotoLibrary.tsx), [MainUhubFeatureV001ForUserProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForUserProfileModal.tsx); backend [user-photos.ts](uhub-api/server/user-photos.ts) |
| My Store, product forms/detail | ~~[MyStoreView.tsx](includes/uhub/src/features/profile/MyStoreView.tsx), [MyStoreProductSection.tsx](includes/uhub/src/features/profile/MyStoreProductSection.tsx), related product modal components~~ *(out of date: deleted in 13.029, Quest 22)*; related product modal components |
| Stores window (HikingToAllStores / mountain browser) | [QuadrantsModal.tsx](includes/uhub/src/features/profile/QuadrantsModal.tsx), store list and `Product` type in [stores-data.ts](includes/uhub/src/features/profile/stores-data.ts) (13.031, Quest 25) |
| Everything / Users' Stores / quadrants | [EverythingProductsList.tsx](includes/uhub/src/features/profile/EverythingProductsList.tsx), [UserStoresQuadrantView.tsx](includes/uhub/src/features/profile/UserStoresQuadrantView.tsx), main hub; backend [products.ts](uhub-api/server/products.ts) |
| World Feed / post rendering | [WorldFeed.tsx](includes/uhub/src/features/profile/WorldFeed.tsx), [FeedEntryCard.tsx](includes/uhub/src/features/profile/FeedEntryCard.tsx), [hooks/usePaginatedFeed.ts](includes/uhub/src/hooks/usePaginatedFeed.ts); backend [social-posts.ts](uhub-api/server/social-posts.ts) |
| MemeBoxes | [TheMemeBoxRenderer.tsx](includes/uhub/src/TheMemeBoxRenderer.tsx), [TheMemeBoxImplementation001.jsx](includes/uhub/src/features/profile/TheMemeBoxImplementation001.jsx); backend [memes.ts](uhub-api/server/memes.ts) |
| MyBroadcasts uploads/recording/schedule UI | [CreateBroadcastView.tsx](includes/uhub/src/features/profile/CreateBroadcastView.tsx); backend [broadcasts.ts](uhub-api/server/broadcasts.ts) |
| UnionRadio playback/calendar | ~~`UnionRadioPlayer` in the main hub file~~ (out of date, 13.053) `lib/radio-engine.ts` + `features/unionradio/`; backend [unionradio.ts](uhub-api/server/unionradio.ts), [broadcasts.ts](uhub-api/server/broadcasts.ts) |
| Broadcast image gallery/zoom | [BroadcastCarousel.tsx](includes/uhub/src/features/profile/BroadcastCarousel.tsx), [BroadcastCarouselZoomModal.tsx](includes/uhub/src/features/profile/BroadcastCarouselZoomModal.tsx) |
| Chat | [MainUhubFeatureV001ForChatModal.tsx](includes/uhub/src/features/uminion/MainUhubFeatureV001ForChatModal.tsx); backend [chat.ts](uhub-api/server/chat.ts) |
| UmiMatch / Million-Pixel | UmiMatch: its own folder [features/umimatch/](includes/uhub/src/features/umimatch/) (13.040, [section 17](#17-umimatch22-how-it-works)); Million-Pixel: [MillionPixelView.tsx](includes/uhub/src/features/profile/MillionPixelView.tsx). Both load when opened. Backend [umimatch.ts](uhub-api/server/umimatch.ts), [million-pixel.ts](uhub-api/server/million-pixel.ts) |
| Reusable UI, style utilities | [components](includes/uhub/src/components), [lib/utils.ts](includes/uhub/src/lib/utils.ts), [index.css](includes/uhub/src/index.css) |

Frontend state chooses what is visible; backend records provide persistent content. After finding a frontend request, follow its exact URL into the backend route instead of assuming a similarly named component owns the data.

### UnionNews#14 image pairs and zoom

The broadcast heading is **UnionNews#14 & GGEMMMS#25**, its creator attribution is **by GGEMMMS#25**, and both shared/standalone MemeBox credits read **A GGEMMMS#25 Creation: "The MemeBox"** (two leading Gs).

The green Add button retains its existing high-high-high-admin upload permission. The UnionNews#14 carousel now shows exactly **two images per page** on desktop and mobile. The API's descending `display_order` remains authoritative: new uploads occupy the left slot and shift older images right, then onto subsequent pages. Five uploads appear as `[5, 4]`, `[3, 2]`, `[1, empty]`. A new first image resets the carousel to page one; removing images clamps the active page. Existing manual reorder actions are preserved, and refreshes no longer re-sort by unavailable `created_at` fields.

**Maximum: 183 pages / 366 active images.** Pages are populated as images are uploaded, not shown as 183 empty pages. There is no page 184: once full, a new upload enters page 1 and the last image leaving page 183 is permanently removed from the active carousel and recorded in **ArchiveImagesForUnionNews14**. Page navigation wraps between page 183 and page 1 when full. Other carousels are not subject to this cap.

The archive is a persistent table in the main uHub `database.sqlite`, not a temporary browser list or a deletion folder. It stores `image_id` and `archived_at`; the original image metadata remains in `MainHubUpgradeV001ForBroadcasts` and its bytes stay in the existing `DATA_DIRECTORY/broadcast-images` directory. This preserves IDs, URLs and any historical episode references without destructive moves. Join the archive table to the original table by `image_id = id` to retrieve archived metadata in a future feature. Archive entries never automatically return to the active carousel, even if active entries are removed. Archived media is retained, not made private; existing file URLs remain valid. Include the main database and media directory in backups.

[union-news-archive.ts](uhub-api/server/union-news-archive.ts) archives pre-existing overflow at API startup and enforces the cap in the same immediate SQLite transaction as each upload record insert. An archive failure rolls back that database insert and surfaces an API error. Public gallery reads and manual reorder operations exclude archived IDs. No scheduled job or manual production SQL is needed; rebuild/redeploy the API as well as the frontend.

**Future admin feature TODO:** create an admin-only **ArchiveImagesForUnionNews14** browser/page or plug-in entry point for viewing archived images, metadata and archive dates. No admin archive UI or restore/delete controls are included yet. Any future restore action must explicitly enforce the same 366-active-image cap and define which image is displaced; do not silently reinsert archived images.

Both image slots fill their complete half of the 192px-high container, with no reserved arrow columns, gaps or button padding. UnionNews#14 uses a black background matching uHub on desktop and mobile, including the empty half and the no-images message; other broadcast carousels keep their existing muted background. Paging arrows overlay the outer edges. Thumbnails use `object-cover` to fill each half (cropping when aspect ratios differ); the enlarged viewer fits the complete image without cropping. A lone image stays in the left half, leaving the right half empty. Unrelated carousels retain their configured item counts.

Clicking an image, including as an admin, opens a simple enlarged viewer showing the complete image fitted to the window. There are no zoom percentage, magnification, reset, pan or image-navigation controls. The shared [Dialog](includes/uhub/src/components/ui/dialog.tsx) supplies scoped portal styling, focus management, Escape, outside-click dismissal and a close button. Linked images still enlarge on image click; an explicit **Open link** action preserves external navigation. Reorder buttons occupy only their own hit areas rather than an invisible overlay intercepting the image.

Regression checks: `node --test tests/broadcast-carousel.test.mjs tests/mobile-dashboard.test.mjs` from `uhub-api` (17 tests, including the page-183 boundary and the fitted viewer without magnification controls). The carousel/zoom components also passed a strict targeted TypeScript check before the archive upgrade. An isolated actual Edge browser previously verified exact half-width, full-height images and overlapping arrows at 1200px, 600px and 360px widths; five-image pagination/wrapping; admin click-to-zoom; Escape close; and a single image remaining in the left half. Those checks used synthetic images, not production records. The intermediate 100%-300% controls have since been removed at the user's request.

Archive boundary checks: build the API with `npm.cmd run build`, then run `node --test tests/union-news-archive.test.mjs tests/broadcast-carousel.test.mjs tests/mobile-dashboard.test.mjs tests/startup-api.test.mjs` from `uhub-api`. Synthetic fixtures cover 366/367/368 images, page-183 wraparound, initial overflow, timestamp/metadata/reference preservation, restarts/idempotence, transaction rollback, actual public API filtering and exclusion of archived images from reordering.

Validation for the 183-page upgrade: API TypeScript build, frontend builds and preview launch passed; the archive table exists in the persistent local API database. All 23 targeted archive/carousel/mobile/startup/Testing01-migration tests passed together with `--test-concurrency=1`. No production database was changed by these checks.

## 5. API and persistent storage

[uhub-api/server/index.ts](uhub-api/server/index.ts) configures Express, upload handling, cookie parsing, route mounts, Socket.IO and startup. Authentication, friends and products mount under `/api/auth`, `/api/friends`, and `/api/products`. Other route modules define their full paths; inspect the route declarations before adding a prefix.

[db.ts](uhub-api/server/db.ts) creates the uHub SQLite connection; [db-types.ts](uhub-api/server/db-types.ts) defines table contracts. [scripts](uhub-api/scripts) contains initialization/startup scripts. Changing a TypeScript table interface alone does not migrate an existing SQL database: update schema initialization/migration logic and preserve existing records.

Both Node services resolve `DATA_DIRECTORY`, falling back to a local `data` directory. The pantry service and the main uHub account service each use their own `database.sqlite`. In Compose, `uhub_data` and `pantry_data` mount separately at `/app/data`. The uHub service additionally keeps two independent SQLite files:

- `memebox.sqlite`: all MemeBox posts, media records, comments, votes and favorites. [meme-db.ts](uhub-api/server/meme-db.ts) migrates all `MemeImplementation001*` tables out of the main database, preserving IDs, relationships, indexes and sequences. The migration is transactional and marked complete so deleted content is not resurrected on restart. Account identities stay in the main database; MemeBox reads live account data for attribution. (13.045: old volumes still had MemeBox tables pointing at a stale `users` copy inside memebox.sqlite, which broke posting for newer members; `dropStaleUserReferences()` removes that link once, after a backup.) [social-posts.ts](uhub-api/server/social-posts.ts) also reads MemeBox feed/favorite data through the dedicated connection.
- `usersAddedProfileAndCoverImages.sqlite`: photo-library records, captions, original upload purpose, current profile/cover selections and migration bookkeeping, owned by [user-photos-db.ts](uhub-api/server/user-photos-db.ts). Existing nondefault user image URLs and historical files matching the old `profile-USERID-TIMESTAMP` naming convention are imported once. Defaults are excluded. Deleted entries remain deleted on restart. Legacy history is preserved even if it already exceeds the new 100-photo cap; no new uploads are allowed until there is room.

Image/video bytes are stored as files, not enormous SQL blobs: new MemeBox media uses `uploads/memes`; new profile/cover/library media uses `uploads/user-photos`. **Out of date (13.016, 2026-12-12: the base64 pictures were moved into files):** ~~Legacy MemeBox base64 records remain readable in the separate MemeBox database.~~ Legacy profile files remain readable at their original URLs. The main `users.profile_image_url` and `users.cover_photo_url` fields retain only compatibility URL references so existing account, chat and store displays continue to work; library records, captions and selection ownership live in the photo database. Selection/reference updates share one attached-database transaction.

Uploaded media is runtime data too; [static-serve.ts](uhub-api/server/static-serve.ts) and the upload routes determine its served URLs. `/data` and `/api/uploads` both honor `DATA_DIRECTORY`. Back up **all three uHub SQLite files and their media together**, in addition to the separate pantry database. Do not restore only one side of a migration.

Never commit database files, credentials, session tokens, or production uploads. Back up each live database and media directory before migrations. Do not remove named volumes during normal deployment. UI changes must not silently change API response shapes or bypass server-side checks.

### Uploads and pictures: how they are stored (read before adding any picture feature)

Decided by Salem on 2026-12-12 during the lag quests (README 13.015–13.017). **Follow it for every new picture feature, or the lag comes back.**

1. **Pictures are files, never stored inside a database.** No base64 `data:image/...` text in SQLite. Big rows made every query slow
   (the old 26 MB MemeBox feed). Save the file under `DATA_DIRECTORY/uploads/<folder>/` and store only its `/api/uploads/...` address.
2. **On screen = small WebP; on click = the true original.** Every uploaded picture gets a small WebP copy (max 1200 px, quality 80):
   - original: `DATA_DIRECTORY/uploads/<path>`, served at `/api/uploads/<path>`;
   - copy: `DATA_DIRECTORY/uploads/pictureAssets/<path>.webp`, served at `/api/uploads/pictureAssets/<path>.webp`.
   Server: [picture-assets.ts](uhub-api/server/picture-assets.ts) (`queuePictureAsset()` after a successful upload, `pictureAssetUrl()` in
   API responses, a one-time backfill at start-up). Frontend: [picture-assets.ts](includes/uhub/src/lib/picture-assets.ts) `pictureAsset(url)`
   for `src`, and put the original in `data-original` (or the component's zoom view) so a click opens it. Until a copy exists its address
   redirects to the original, so nothing breaks. Profile/cover photos (`uploads/user-photos/`) are left out because they can be replaced
   under the same name.
3. **Site pictures** (banners, placards, ads, store art) live in git as small WebP in [includesUserPictures/](includesUserPictures)
   (made with [make-web-pictures.cjs](scripts/make-web-pictures.cjs)). Their **originals** live in the uHub data volume under
   `DATA_DIRECTORY/originals/<folder>/` (served at `/data/originals/...`), stored as **lossless WebP** (every pixel checked identical) or as the
   unchanged file, made with [make-original-pictures.cjs](scripts/make-original-pictures.cjs). `originals/catalog.json` lists them and is imported into
   the `UhubPictureOriginals` table on every start. The front page's click handler looks pictures up in that catalog.
4. **Nothing new goes into `/root/private-includes`.** That folder is being closed down (Quest 50; Quest 43 for the rest).
5. ~~**Load pictures when they are about to be seen**, not all at once (see `ProductQueuedImage`), and never preload a whole store.~~ *(out of date: 13.024)*
   **Current (13.024):** no picture queues. A store page shows all its products at once; only very long lists (the 433-product Everything list) load
   pictures lazily. While a picture loads, or after it fails, show a **skeleton**, never a "loading" text or an error box (section 7). Pictures must be
   small WebP so loading everything at once stays fast (aim: each picture in 0.33–0.50 s or faster).
6. **`/data` serves only picture folders** (`broadcast-images`, `profile-images`, `uploads`, `originals`). Never add a folder that holds
   databases, backups or anything private (13.021).
7. Back up the whole uHub data volume (databases + `uploads/` + `originals/`) together. With WAL mode (13.020) a database's `-wal` file belongs to it.

## 6. Pantry Finder and its SQL data

There are two entry paths:
- Standalone: [pantry main.tsx](includes/pantry-finder/src/main.tsx) -> [App.tsx](includes/pantry-finder/src/App.tsx) -> [landing-page.tsx](includes/pantry-finder/src/pages/landing/landing-page.tsx).
- Embedded in uHub: `PantryFinderBroadcastView` in the main hub imports [TheFoodPantryFeature](includes/pantry-finder/src/pages/pantry-feature/the-food-pantry-feature.tsx) directly.

~~The embedded view requests `/pantry-api/api/pantries` three seconds after opening. Closing it clears the timer and aborts the request. The server returns the collection in one response; the browser filters it and reveals 50 matching records at a time, every three seconds. This is **render batching**, not SQL pagination or 50-row network requests. Changing country/state/category restarts the visible batch. The standalone entry has a separate fetch lifecycle; do not assume the embedded delay applies there.~~ *(out of date: 13.024)*

**Current (13.024):** the embedded view fetches `/pantry-api/api/pantries` once per page visit, straight away (no 3 s wait), and shares that list with every later opening (`loadPantryList()` in the main hub; a newly added pantry is appended). Apache gzips the answer (1.6 MB → 211 KB, [apache-pantry-proxy.conf](apache-pantry-proxy.conf)). All matching pins appear at once: [map.tsx](includes/pantry-finder/src/pages/home/map.tsx) draws pantry pins on one shared canvas (`PantryMarkersLayer`, `CanvasPin`) instead of thousands of separate map markers. Clicking a pin works as before: it changes colour and opens the same details box with "View Details". Politicians and candidates still use normal markers.

Data comes from the pantry service's SQLite database, not from a static pantry list. [pantry-api/server/index.ts](pantry-api/server/index.ts) defines pantry CRUD, politician/candidate and geocoding routes. [db.ts](pantry-api/server/db.ts) maps SQL tables; [types.ts](pantry-api/server/types.ts) defines server contracts. Startup [init-db.cjs](pantry-api/scripts/init-db.cjs) initializes schema; [backfill-pantry-locations.cjs](pantry-api/scripts/backfill-pantry-locations.cjs) maintains location metadata.

Frontend modification map:
- Layout/batch size/filters: [the-food-pantry-feature.tsx](includes/pantry-finder/src/pages/pantry-feature/the-food-pantry-feature.tsx).
- Controls/view switching: [pantry-controls.tsx](includes/pantry-finder/src/pages/pantry-feature/pantry-controls.tsx).
- Filter UI: [find-pantry-view.tsx](includes/pantry-finder/src/pages/pantry-feature/find-pantry-view.tsx).
- Countries/states: [countries-data.ts](includes/pantry-finder/src/pages/pantry-feature/countries-data.ts).
- Map/markers: [map.tsx](includes/pantry-finder/src/pages/home/map.tsx), [marker-icons.ts](includes/pantry-finder/src/pages/home/marker-icons.ts).
- Submission/details: [host-pantry-form.tsx](includes/pantry-finder/src/pages/home/host-pantry-form.tsx), [pantry-details-view.tsx](includes/pantry-finder/src/pages/pantry-feature/pantry-details-view.tsx).
- Browser contracts/API base: [types.ts](includes/pantry-finder/src/pages/home/types.ts), [api.ts](includes/pantry-finder/src/lib/api.ts).

Running for Office is disabled, its filter options are commented out, and its automatic politician/candidate fetches are disabled. Preserve that state unless explicitly changing the feature. Leaflet styling and Tailwind scanning of shared pantry components are necessary for the embedded map to display correctly.

## 7. Loading and performance: preserve these boundaries

**Current (13.024, final lag batch):** pictures no longer wait in any queue. The browser loads them itself; the old 4-at-a-time and 3-at-a-time queues made the stores fail Salem's test ("they must all load").
- [image-load-queue.ts](includes/uhub/src/lib/image-load-queue.ts) keeps its names for the callers but has no queue: `preloadQueuedImage()` loads at once (high priority when critical) and remembers up to 300 loaded pictures; `retainQueuedImages()` does nothing.
- [product-image-cache.ts](includes/uhub/src/lib/product-image-cache.ts) is a thin wrapper over it.
- [ProductQueuedImage.tsx](includes/uhub/src/components/ProductQueuedImage.tsx): draws the `<img>` at once with a skeleton shine until it loads. Store pages load **eagerly** (all products at once); the long Everything list (433 products) passes `lazy`. A failed photo keeps its skeleton and retries by itself after 3 s, 10 s, 30 s and 90 s (alternating the WebP copy and the original). No Retry button.
- [QueuedImage.tsx](includes/uhub/src/components/QueuedImage.tsx) and the avatar draw their `<img>` straight away with the skeleton class.
- **Skeletons, never "loading" text:** [ProductSkeletons.tsx](includes/uhub/src/components/ProductSkeletons.tsx) (`tiles` / `rows`) in the store pages, the right-hand store column and the Everything list; skeleton cards in World Feed and the MemeBox. The shine is `.uhub-skeleton` in [index.css](includes/uhub/src/index.css) (off for reduced motion). "No products yet" / "No posts available" show only after the answer really came back empty.
- **Store prefetch:** 0.4 s after the mountain store window opens, every store's product list loads in the background; 1.2 s after a page change, the next and previous pages' pictures preload. Since 13.026 the background load is one batch (`prefetchAllStoreProducts()`, one state update), page changes run as interruptible transitions, and the Everything list draws 40 tiles first and the rest in steps of 60.
- [carousel-rotation-queue.ts](includes/uhub/src/lib/carousel-rotation-queue.ts): no shared scheduler and no `flushSync`. Each carousel has its own timer (first change after 5–10 s, then every 5 s), skips while hovered or while the tab is hidden, preloads the next WebP (up to 4 s) and switches with `startTransition`. `useQueuedImageSlot` keeps its signature.
- The bottom promo carousel is its own memoized component (`BottomPromoCarousel`), so its rotation doesn't redraw the hub.

- ~~[image-load-queue.ts](includes/uhub/src/lib/image-load-queue.ts): general queued media, 4 concurrent loads, decoded-image cache targets of 40 images / 48 MiB. Retained images can exceed eviction targets because they are protected. [QueuedImage.tsx](includes/uhub/src/components/QueuedImage.tsx) integrates it with React.~~ *(out of date: 13.024)*
- ~~[product-image-cache.ts](includes/uhub/src/lib/product-image-cache.ts): separate product media cache, 3 concurrent loads, 48 images / 48 MiB. Union/users queues alternate individual requests and continuously drain asynchronously, including regional stores and standalone product lists. There are no timed slices, no-progress discards or selected-store activation gate. A stalled image times out after 30 seconds, reports an error and releases its slot so later images still load; failed URLs can be retried. Duplicate URLs share an in-flight request and cached entries use LRU eviction.~~ *(out of date: 13.024)*
- ~~[ProductQueuedImage.tsx](includes/uhub/src/components/ProductQueuedImage.tsx): product image display. Do not route product media or MemeBox media through the general queue indiscriminately.~~ *(out of date: 13.024)*

~~Store thumbnail correction (2026-10-21): the previous scheduler could discard unfinished batches while their image promises remained unresolved, and paused queued thumbnails outside UnionSAM#20/the store browser. Testing01 used direct browser images, so it did not have these queue gates. Product requests now continue independently, without waiting for every image to finish before displaying successful thumbnails. Loading thumbnails reserve their space; failures are logged and show a clickable Retry instead of silently disappearing. Changing a product URL clears the previous thumbnail. The queue does not modify stored image URLs or migrate product records; missing/invalid server files still require repair.~~ *(out of date: 13.024)*

Store icon controls (eye/search/cart, both in UnionSAM#20 and the mountain store browser) use transparent backgrounds, white SVGs/text, explicit sizing and transparent hover colors. Scoped rules prevent theme-inherited white squares. The Everything list uses a cart SVG instead of a plus and keeps its shuffled order stable across unrelated renders. Eye/search buttons still open product details; the full product-detail modal retains its orange labeled Add to Cart button.

Mountain/Everything follow-up (2026-10-21): the quadrants modal received fetched products as `everythingProducts` but passed its unused, default-empty `allProducts` prop to Everything. This meant no product thumbnail components or requests were created there, even after the API had finished. Everything now renders directly from `everythingProducts`; the unused alias is removed. Opening mountain page 1 requests both main-store and Everything metadata. Metadata failures display an explicit error and Retry. The existing asynchronous thumbnail queue is unchanged by this wiring fix. The cart icon opens a saved purchase URL, or the existing SKU/cart link; products without either open details so visitors can choose their purchase/contact option. It no longer just logs a fake cart success or toggles a pretend in-cart state.

~~Regression coverage is in [product-images.test.mjs](uhub-api/tests/product-images.test.mjs): 150-image queue drain, fairness/concurrency, failed/stalled requests, retries, deduplication, exact cache limits, URL changes, unmount cleanup and action styles, plus actual QuadrantsModal rendering with supplied Everything products, mountain-open loads, metadata errors/retry and purchase callbacks. The prior isolated image fixture proved the shared thumbnail component but did not test this parent-to-child data connection; do not treat that earlier check as verification of the mountain browser. Rebuilt assets must be deployed; no API/database migration is needed. Missing production media files are not repaired by frontend wiring.~~ *(out of date: 13.024)*

Follow-up verification: 22 targeted product/mobile tests passed. A real Edge fixture using the actual source-derived QuadrantsModal, actual Everything list, thumbnail queue and built CSS passed at 390px and 1200px. Clicking the mountain entry triggered metadata loading, an intentional metadata failure displayed Retry, and retry requested/displayed all 24 synthetic Everything images in under one second on localhost. Eye/search/cart computed styles were transparent with white SVGs, detail clicks worked, and cart icons replaced plus icons. Those localhost timings are not a production latency guarantee.
- ~~[carousel-rotation-queue.ts](includes/uhub/src/lib/carousel-rotation-queue.ts): `useQueuedImageSlot` registers a single-image placeholder at each former auto-changing carousel location (top-left, bottom-left, right, center, each cover, bottom promo). One browser scheduler chooses a different saved entry (cover's second entry for its first change, random afterward; the mobile cover, which also carries the bottom entries, goes in saved order instead), removes the current image from the DOM, requests the replacement through the existing cache path, and fills that same placeholder. It then waits five seconds before the next location. There is no slide track, multi-image rotation, or independent autoplay clock. Manual arrows still select an entry.~~ *(out of date: 13.024)*
- ~~The scheduler retains each location's image URLs and requests the chosen image through the image cache. **Current implementation caveat:** it races that request against four seconds and selects the replacement even on timeout/failure; it does not guarantee a ready image or skip a slow image. The old image is removed first; the slot stays blank until `QueuedImage` has its replacement. These slots no longer use `keepPreviousWhileLoading`; keyed image elements also remove the old image on manual changes. Captions, links, saved collections, management tools, hover pauses and cache limits are preserved. Do not describe this as guaranteed network-free display or a proven fix for long-running lag.~~ *(out of date: 13.024)*
- ~~Registration order determines the visit order; instance IDs distinguish multiple covers. Hover state is consulted on a visit. Obsolete per-carousel interval and next-slide options have been removed. The manually paged broadcast gallery is separate from these queue-controlled image locations.~~ *(out of date: 13.024)*
- Carousel metadata is fetched on mount and relevant update events, not on every rotation. No carousel socket is currently implemented; chat Socket.IO is separate.
- Startup all-store request fan-out stays disabled. MemeBox 1 mounts normally; the extra boxes mount on expansion.
- UnionRadio uses the next scheduled time and a single timer, plus `uhub:episodes-changed` and focus refreshes. Retired WordPress video scheduling and old interval pollers must not be casually re-enabled.

~~User testing found major lag improvements with caches and serialized rotations; occasional transition hitches remain. This is not a measured browser performance profile. Image fetching, decoding, React rendering and paint remain distinct possible costs. Change one performance variable at a time and test on slow connections.~~ *(out of date: 13.024)*

### Chat loading indicators

~~[MainUhubFeatureV001ForChatModal.tsx](includes/uhub/src/features/uminion/MainUhubFeatureV001ForChatModal.tsx) has independent username and message spinners. Opening a room, switching tabs, or reconnecting starts both. A nonempty `updateUserList` clears only the username spinner; nonempty `loadMessages` or a received message clears only the message spinner. Empty responses do not dismiss them. Existing error handling, archive behavior and socket transport are unchanged; no new error UI or timeout was added.~~ *(out of date: 13.028)*

**Current (13.028, Quest 59):** opening a chat keeps one connection for as long as the chat window is open (no login check first; the login cookie travels with it). Switching rooms reuses it. The server answers `joinRoom` with the newest 10 of today (`FIRST_MESSAGES` in [chat.ts](uhub-api/server/chat.ts)) plus the room name, and "View More?" loads older ones. While waiting, skeleton rows show; an empty room shows "No messages yet today. Say hi!" instead of spinning. Each room's last messages are remembered for the visit (memory only), so reopening shows them at once and the fresh answer replaces them. The username spinner is unchanged.

## 8. Build, deployment and validation

### Meme uploads and independent sound

**MemeBox auto-rotation speed:** the MemeBox changes to the next meme on its own every **6 seconds** for image posts and every **16 seconds** for posts with videos/GIFs. These times were doubled from 3 and 8 seconds. Change `ROTATION_IMAGE_DELAY_MS` / `ROTATION_MOTION_DELAY_MS` in [TheMemeBoxImplementation001.jsx](includes/uhub/src/features/profile/TheMemeBoxImplementation001.jsx) to adjust them.

**Mountain stores window close button:** the top-right X uses `.uhub-store-browser-close`, a black background with a white X, so theme button styles can't recolor it.

The upload button beside "Got Memes? Share Memes:" opens the main MemeBox uploader. ~~It accepts MP4, GIF, JPG, JPEG and PNG, with **1-10 entries per post and at most 50 GiB (50 x 1024 cubed bytes) per file**.~~ *(out of date: 13.045)* It accepts MP4, **MOV** (stored as MP4), GIF, JPG, JPEG and PNG, with **1-10 entries per post (no limit for user 3, `memeFileLimit()` in meme-upload.ts) and at most 50 GiB (50 x 1024 cubed bytes) per file**. The feed shows WebP copies; the original opens on click. (13.046: when user 3 sends more than 20 files they are stored first, then posted 20 at a time as "." posts, 5 minutes apart, from `MemeBoxPostQueue`.) Selection errors reject the selection rather than silently dropping extra files. MP4 previews use video elements; image previews use images. Browser object URLs avoid reading complete files into base64 strings, and are revoked on removal, completion or unmount.

[TheMemeBoxImplementation001.jsx](includes/uhub/src/features/profile/TheMemeBoxImplementation001.jsx) sends multipart `media` files, `title` and `description` to authenticated `POST /api/memes/posts`. [meme-upload.ts](uhub-api/server/meme-upload.ts) uses Busboy and backpressure-aware stream pipelines into request-specific temporary disk storage, not the general memory-buffered upload parser. [memes.ts](uhub-api/server/memes.ts) repeats count, extension and byte-size validation, sanitizes the media, moves it to `DATA_DIRECTORY/uploads/memes`, and saves URLs and post metadata together in the dedicated MemeBox database. New posts no longer put large base64 media into SQLite; existing base64 posts still display. Failed saves roll back metadata and remove newly moved files. Temporary request directories are cleaned after success, rejection or disconnect. Owner deletion and the existing downvote auto-delete also remove newly file-backed media. Public `/api/uploads/memes/...` delivery supports video range requests through Express static serving. Back up both SQL and uploaded files.

The application accepts the specified byte limit; this is **not evidence of a completed 50 GiB production upload**. Deploy the updated API, frontend and [Apache proxy configuration](apache-uhub-proxy.conf) together. Apache removes its request-body cap and uses a 24-hour proxy timeout; Node removes its five-minute whole-request deadline, while meme uploads use a 60-second connection-inactivity timeout. Check any external CDN/reverse-proxy upload limits and timeouts separately. Temporary and persistent disks need enough capacity for up to ten such files, including any cross-filesystem copy overhead. Browser/container resources and MP4 codec support also matter; accepting MP4 does not transcode it. Title and description are each limited to 64 KiB during multipart parsing.

The former welcome-area play button had no action. It is now `siteWideMuteButton`, rendered in all three layouts as a speaker with an X while muted and a speaker with sound waves when enabled. [media-sound.ts](includes/uhub/src/lib/media-sound.ts) shares its state across React roots. Each page starts with UnionRadio sound muted; clicking toggles Now Playing audio/video (including replay players), without affecting MemeBoxes. Enabling sound attempts playback of active autoplay media directly from the click; browser playback refusals are logged, and native playback controls remain available.

MemeBox sound is separate and also starts muted for a new user preference. Bottom-right speaker controls on video memes share one setting across MemeBoxes, post changes, zoom playback and favorites detail for that user. Favorites-grid video thumbnails are silent previews, not players. The setting persists in this browser's local storage under a user-specific key (visitors have a separate key) until toggled again. GIFs and still images do not have audio controls. Storage errors are logged; within-page sound changes still work. This is browser-local persistence, not account synchronization between devices.

In `uhub-api`, run `npm.cmd run test:memes` for the focused regression suite: supported formats, ten-entry limit, exact byte boundary validation without allocating a 50 GiB file, disk-backed multipart delivery, SQL rollback and cleanup, aborted uploads, range playback, deletion, independent sound preferences and responsive-player wiring. Tests use an in-memory SQLite database and temporary test files, not live data.

### Profile, cover and Photo Library lifecycle

Both the launcher-avatar edit button and the hub-avatar edit button use [ProfilePhotoEditor.tsx](includes/uhub/src/features/profile/ProfilePhotoEditor.tsx). Before selection, the present picture is on the left and file selection on the right. After selection, controls move to the middle and the new preview appears on the right. Profile previews use a circular frame with `object-contain`, not stretched dimensions. Selection creates a temporary object URL; it does **not** upload or save. Only the orange, black-text **Save** button submits. Cancel discards the selection, and replacement/cancel/unmount revokes preview URLs. Failed saves stay in the editor with an error and never publish a success event.

After an actual successful save, shared auth state is updated without a page reload; [profile-photo-events.ts](includes/uhub/src/lib/profile-photo-events.ts) sends `uhub:profile-photos-changed` so open profiles and libraries refresh their selected URLs. Role flags are preserved; deleted selections apply exact `null` resets. The success message is a colored toast, **"Profile Picture Updated- Successfully!"**, not a browser alert. New uploaded avatars bypass the retained general image queue, avoiding stale queued profile-image state. The old immediate-upload `/api/auth/profile-image` endpoint now returns an explicit refresh-required error instead of allowing an unvalidated alternate upload path.

The former `/api/auth/me` response omitted both saved photo URLs, and the old upload handler did not update shared auth state before reloading. Those are confirmed causes of inconsistent avatar display in the code; the user's exact ten-minute delay was not measured or independently reproduced. Current-account responses now include both image URLs with `Cache-Control: no-store`; login includes the cover URL too. Database errors retrieving the current account are logged as server errors rather than mislabeled invalid-token responses.

The formerly inert **Change Cover** button opens the same explicit-save editor for a cover. A saved personal cover is shown directly and stays selected in the header rather than rotating away through the site's managed images; it also appears in the opened profile's cover area. With no personal cover, the existing managed-cover image queue is unchanged. Both profile and cover displays preserve aspect ratio; clicking the profile portrait or cover inside that profile opens a local full-image zoom.

In [MainUhubFeatureV001ForUserProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForUserProfileModal.tsx), the left Products for Sale column is preserved. The middle column has two equal-height, independently vertically scrolling sections: Hosted Broadcasts above the unchanged Recent Posts & Episodes content. The right column is Photo Library.

[UserPhotoLibrary.tsx](includes/uhub/src/features/profile/UserPhotoLibrary.tsx) is mounted **only while that user's profile is open**, including one's own profile. It starts with a spinner, fetches `/api/user-photos/:userId`, then retrieves small thumbnails sequentially. It does not preload libraries at site startup or put them in the global retained image cache. Closing the profile aborts metadata/thumbnail requests, unmounts zoom/library images, removes listeners and revokes its thumbnail object URLs. Reopening retrieves a fresh collection. Full originals load only on zoom. New photo originals and thumbnails are served with `Cache-Control: no-store`; browser resource reclamation timing remains browser-managed.

The owner's **+** uploads JPG/JPEG/PNG files only, up to **25 GiB per file**, with **100 photos total across library, profile and cover uploads**. Picking a file for the profile/cover editor does not count until saved. The existing owner Edit button enables clicking library pictures to add/edit a caption (up to **1,000 Unicode characters**) or delete the image. Other users can zoom but cannot modify another user's records. Zoom shows the caption as plain text below the image. Deleting a currently selected image clears that selection and returns its display to the default rather than leaving a broken URL; deleting all pictures resets both selections. Deletions also remove new image files and thumbnails; identifiable historical profile files are removed too.

[user-photos.ts](uhub-api/server/user-photos.ts) defines public metadata/thumbnail retrieval and authenticated owner-only upload, caption and delete endpoints. Size/count checks run server-side too, including a final transactional count check for concurrent requests. The media parser is shared with MemeBox, but limits and accepted formats are separate. Photo-library retrieval failures and save failures are explicit; they are not converted into successful empty results.

### Input protection and upload sanitization

[media-sanitizer.ts](uhub-api/server/media-sanitizer.ts) verifies file contents, not just extensions. JPG/PNG/GIF are decoded and re-encoded through Sharp, stripping copied metadata and honoring EXIF display orientation without resizing or changing proportions; GIF animation is preserved. Sharp's protective pixel limit remains enabled, so pathological/decompression-bomb images can be rejected even below the byte limit. Sanitization is not byte-for-byte preservation, antivirus scanning, or a promise that every possible codec/file is supported.

MP4 (and, since 13.045, MOV, saved as `.mp4`; HEVC gets the `hvc1` tag) inputs must have an MP4/QuickTime container header; FFmpeg remuxes the video/audio tracks into a clean MP4, removing global metadata, chapters and nonmedia streams. It uses file-only input protocols and argument arrays, not shell interpolation, and does not transcode codecs. Production [uhub-api/Dockerfile](uhub-api/Dockerfile) installs FFmpeg; rebuild the API image, not only the frontend. Native/noncontainer runs need `ffmpeg` on PATH or `FFMPEG_PATH` set to its executable. The development test dependency provides a local executable for real media regression tests. MemeBox comment-image data URLs are also validated and sanitized. Existing stored historical media is preserved by migration rather than silently rewritten.

[input-validation.ts](uhub-api/server/input-validation.ts) rejects malformed text-field types, prototype-shaped keys, excessive nesting and unsupported control characters at HTTP entry; Socket.IO input is checked too, and streamed upload fields are validated after parsing. Plain captions/posts/messages remain text and are escaped by React when rendered. SQL-like apostrophes and punctuation are not stripped: query **values are parameterized** through Kysely or bound SQLite statements, including the new caption/ownership queries. Rich site-page HTML uses a parser-based tag/attribute/style/URL allowlist rather than regex-only removal. This is defense in depth, not a guarantee against every future vulnerability or an instruction to concatenate user values into SQL.

### Reported HTTP 500 errors and schema compatibility

The supplied older schema was missing product columns such as `store_id` and `is_in_trash`, broadcast-image columns such as `image_url`, and the `user_stores` / `chatroom_unread_status` tables. These omissions reproduced the reported store, gallery and unread-status HTTP 500s in an isolated startup test. [init-data.cjs](uhub-api/scripts/init-data.cjs) now adds the required fields/tables idempotently without replacing existing records; main-store products get their expected store-0 reference. Existing timestamps are preserved, while new product/gallery rows get timestamps through compatibility triggers.

This is a confirmed local reproduction, not inspection of the live server database or logs. Deployment must run the normal `npm start` initialization path before serving the API. If production still returns 500s afterward, inspect the corresponding API server logs rather than guessing from browser stack traces. Frontend unread-status loading now checks HTTP status instead of announcing an empty successful load on a failed request.

Requested informational messages for archive visibility, initial gallery fetching and pending-friend-request counts are commented as retired debug output; uncomment only for debugging. Actual request/storage failures remain logged.

Run from the relevant package directory (PowerShell on Windows can use `npm.cmd`):

| Changed source | Command / output |
|---|---|
| uHub, or pantry components imported into uHub | In `includes\uhub`: `npm.cmd run build` -> `dist\uhub.js` (since 13.038 a ~0.1 KB loader), `dist\uhub.css`, `dist\chunks\*.js` (the app is `chunks\main-<hash>.js`; commit the whole `dist\`). **Nothing may import `uhub.js`** (WordPress loads it as `uhub.js?ver=…`, a different address; importing it runs the uHub twice). |
| Standalone pantry | In `includes\pantry-finder`: `npm.cmd run build` -> `dist` |
| uHub API | In `uhub-api`: `npm.cmd run build` -> `dist`; use `npx.cmd tsc --project tsconfig.server.json --noEmit` for an unmasked type check |
| Pantry API | In `pantry-api`: `npm.cmd run build` -> `dist` |

The uHub API build runs TypeScript without masking errors; compilation failures stop the build. Frontend Vite builds do not substitute for full TypeScript checks.

### Launch the live browser / local preview

When the user asks an AI to **"launch the live browser"**, **"open the live view"** or **"start the local preview"**, use this Testing002 repository, run the launcher below, and open **http://localhost:4002/**. This replaces the former Testing000 preview at the same address; do not launch Testing000 alongside it. This is local development, not a production deployment or a Testing01 data migration.

Prerequisites: Docker Desktop running Linux containers, Windows PowerShell, Node/npm, and installed frontend dependencies. If dependencies are missing, run `npm.cmd ci` in the affected frontend package before retrying. The first launch needs internet access to pull Docker images and install the Astra parent theme.

From the repository root:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\local-preview\launch.ps1
```

[launch.ps1](local-preview/launch.ps1) builds both frontends, builds/starts [docker-compose.preview.yml](docker-compose.preview.yml), initializes local WordPress when needed, installs Astra if missing, activates the child theme and checks the home page responds successfully. Wait for its ready message before opening the browser. If startup fails, inspect `docker compose -f docker-compose.preview.yml logs --tail 100`; do not use the production Compose configuration as a fallback.

The preview uses project name `uminion-preview`, reusing the existing local WordPress/MariaDB volumes from the former Testing000 preview without deleting them. It runs its own uHub and Pantry APIs with separate local SQLite/media volumes and its own Docker network; Testing000's API containers are no longer required. It does **not** attach production databases, migration directories, private deployment mounts or the external production network. WordPress alone is published, on loopback port 4002. The local PHP connector deliberately disables legacy external account-database access, so this preview is not validation of those production-only integrations.

For a newly initialized preview only, WordPress administration at `http://localhost:4002/wp-admin/` uses `preview-admin` / `local-preview-only`; existing local administrator accounts are left unchanged. Preview database/JWT values are deliberately local-only, not production credentials. Never deploy this preview configuration publicly.

The preview image contains this repository's child theme, rebuilt frontend bundles, emojis and default assets. Its shared [startup script](scripts/start-wordpress.sh) refreshes only those application assets in the WordPress volume each time the container starts, preserving WordPress configuration and uploads. This avoids stale files in the persistent volume and does not require Windows drive sharing or manual `docker cp`. After frontend, backend, theme or Docker edits, rerun the launcher and refresh the browser (hard refresh if cached); this is a built preview, not hot-module reloading. The launcher also verifies the served frontend contains the updated message. The shared broadcast carousel now displays exactly **"Coming Soon This Week!!!"** when empty; existing uploaded images still render normally. Mobile More uses **"Social Links & Promotions"**.

Validation: the complete Windows launcher passed; the served home page, frontend bundle, main-store products, chat health and Pantry endpoints returned HTTP 200. The served bundle contains both updated labels. All 10 focused mobile-dashboard tests passed, including empty/default carousel messaging and preservation of populated images. These are local build, component and HTTP checks, not a production deployment or a visual browser walkthrough.

To stop without deleting preview data:

```powershell
docker compose -f docker-compose.preview.yml stop
```

Never use `down -v` unless explicitly intending to erase these local databases/uploads. Do not change production Compose or run migration commands to start this preview. Production takeover remains documented separately in [MIGRATION.md](MIGRATION.md).

### Preview vs production

Moved to its own section on 2026-12-12 (README 13.040, Salem): [section 16, "Preview vs production: how they are kept apart"](#16-preview-vs-production-how-they-are-kept-apart). Read it before running anything.

### Lag tracker (local preview only, Quest 39)

The preview has a built-in lag tracker. Production never runs it: the production [Dockerfile](Dockerfile) and [docker-compose.yml](docker-compose.yml) don't include any of it.

**Turn it on:** open **http://localhost:4002/?lagtrace=1**. In VS Code: Ctrl+Shift+P → "Simple Browser: Show" → paste that address. A cookie remembers the setting; **?lagtrace=0** turns it off. A small meter appears in the bottom-left corner (click it to shrink or expand). Its border is **green** when smooth, **yellow** for some lag and **red** for lagging. It shows:
- frames per second;
- freezes in the last 10 s (moments the page couldn't respond to clicks);
- requests still waiting;
- requests finished in the last 5 s;
- memory in use;
- JavaScript errors.

**Read the data** (from the repository root, in a VS Code terminal):

```powershell
node local-preview/lag-watch.mjs            # live: prints each lag event as it happens (Ctrl+C stops)
node local-preview/lag-watch.mjs --report   # ranked "lag culprits" summary of everything recorded
node local-preview/lag-watch.mjs --report --last   # summary of the most recent page load only
node local-preview/lag-watch.mjs --clear    # archive the current log and start a fresh measurement
```

**How to read the report:**

| Report part | What it tells you |
|---|---|
| PAGE LOADS | One row per page load: when the first paint, uHub and MemeBox appeared, how many requests and MB, total freeze time, and whether it was a reload. |
| WORST FREEZES | The longest moments the page couldn't respond, and which requests finished just before. A freeze usually means the browser was processing what had just arrived. |
| MOST REPEATED REQUESTS | Request floods: the same kind of request fired many times. |
| HEAVIEST DOWNLOADS / SLOWEST SINGLE REQUESTS | What costs the most data and time. |
| SLOW API ROUTES / SLOW SQL QUERIES / API FREEZES | The server side: routes over 200 ms, queries over 20 ms, and moments the whole API was frozen. |

**How it works:**

| Part | File | Notes |
|---|---|---|
| Browser tracker and meter | [local-preview/lag-trace/lag-trace.js](local-preview/lag-trace/lag-trace.js) | Records freezes (long tasks), slow frames with the script that caused them and what started it (Chromium "long animation frames"), clicks, frame gaps, every request, waiting fetch/XHR, memory, key moments and errors. Posts them to `/api/dev/lag-trace` every 2 s. |
| Loader | [local-preview/mu-plugins/uminion-lag-trace.php](local-preview/mu-plugins/uminion-lag-trace.php) | WordPress must-use plugin, copied only by [Dockerfile.preview](Dockerfile.preview). Adds the script at the top of `<head>` when `?lagtrace=1` or its cookie is set. |
| Server tracker | [uhub-api/server/lag-trace.ts](uhub-api/server/lag-trace.ts) | Active only when `UMINION_LAGTRACE=1`, which only [docker-compose.preview.yml](docker-compose.preview.yml) sets. Records event-loop freezes, routes over 200 ms, SQLite queries over 20 ms, and the browser's reports. With the variable unset, it adds no route, timer or file, and the database logging stays exactly as before. |
| Log file | `local-preview/lag-trace-logs/lag-trace.jsonl` | Bind-mounted from the preview's uHub API container onto the PC. Ignored by git. |
| Reader | [local-preview/lag-watch.mjs](local-preview/lag-watch.mjs) | Live view and ranked report. No dependencies. |

**Limits:**
- The preview's database starts nearly empty, so data-heavy lag (MemeBox posts, many products) looks smaller here than in production.
- VS Code's Simple Browser works, but desktop Chrome or Edge gives fuller DevTools if needed.

### Linux Docker build isolation and production retesting

The uHub service builds with `uhub-api` as its Docker context, so the repository-root `.dockerignore` does not apply to it. Its own [.dockerignore](uhub-api/.dockerignore) excludes host `node_modules`, local runtime data, precompiled output, environment files and logs, while retaining `seed`, source, scripts and the lockfile. This prevents `COPY . .` from overwriting Linux-installed dependencies with tracked Windows launchers/native modules, which caused `sh: tsc: Permission denied` (exit 126).

[uhub-api/Dockerfile](uhub-api/Dockerfile) installs the locked dependencies with `npm ci --include=dev` in the builder and `npm ci --omit=dev` in the runtime. Do not fix this by adding `chmod` to the copied host dependencies or restoring `|| true`; both hide rather than solve the context problem. Commit the new context-local ignore file along with the Dockerfile changes.

After pulling these changes, first run `docker compose build --no-cache uhub-api` on the deployment host without bringing down the existing stack. Start/recreate services only after the build succeeds. For the Testing01 takeover, use the completed migration directory and migration Compose commands in [MIGRATION.md](MIGRATION.md), not an unconfigured base Compose invocation. Retain the private `.env.migration` and both Compose files for subsequent builds/starts. This build fix does not itself migrate production data or change volumes, credentials or URLs.

Validation on 2026-10-19: no-cache Linux uHub image builds passed for both Testing002 (through Compose) and Testing000. Disposable, network-isolated runtime checks with synthetic account data passed the chat health endpoint, main-store products and photo-library API; native SQLite, sharp image encoding and system FFmpeg worked, and the runtime excluded TypeScript. No existing containers or data volumes were replaced. npm also reported four dependency advisories (one moderate, two high, one critical); these are unresolved dependency-audit findings, not fixed by build isolation. Passing these checks makes the reported build blocker ready for production retesting, not a claim that every production feature or dependency is cleared for launch.

For this upgrade, run `npm.cmd test` in `uhub-api` after an unmasked `npx.cmd tsc --project tsconfig.server.json`. The suite covers database migration/restart behavior, ownership, sanitized real images/GIF/MP4, upload and caption limits, deletion/default reset, explicit-save behavior, auth synchronization, lazy-library cleanup and all six reported API routes against schema-only fixtures. No live user records are copied into those fixtures. Boundary checks use metadata/small fixtures, not actual 25/50 GiB uploads. Full frontend type-checking still reports pre-existing errors in legacy/other components; the production frontend build and focused new-code checks must be distinguished from that unresolved baseline.

[Dockerfile](Dockerfile) stages built frontends, the child theme and selected public assets outside WordPress's persistent document root. The shared [startup script](scripts/start-wordpress.sh) copies just those application files into the document root before normal WordPress startup, so a reused anonymous/named WordPress volume cannot hide the new frontend. It does not erase WordPress configuration, parent themes, plugins, uploads or private mounts. The backend Dockerfiles compile their services. Source edits without rebuilding do not update the served frontend bundles. Ensure generated assets are included in delivery; never hand-edit minified output.

[docker-compose.yml](docker-compose.yml) defines WordPress, both APIs, persistent volumes and database browsers. WordPress uses the existing external MySQL/network and private bind mounts. Pantry/uHub API ports are internal; database browsers are loopback-bound on 8091/8092/8093. Preserve these boundaries and inspect the active deployment configuration before restarting services.

### SQLite database browsers over SSH

The production Compose stack provides the same `sqlite-web` interface for these databases:

| VPS port | Service | Database | Contents |
| --- | --- | --- | --- |
| 8091 | `sqlite-web` | Pantry `database.sqlite` | Pantry data |
| 8092 | `uhub-sqlite-web` | uHub `database.sqlite` | Accounts, UnionNews carousel and other uHub data |
| 8093 | `memebox-sqlite-web` | uHub `memebox.sqlite` | MemeBox posts, media URLs, comments, votes and favorites |

After pushing/merging this upgrade, the normal VPS deployment starts the persistent MemeBox browser automatically. It restarts with Docker/the host, waits for a healthy uHub API, and refuses to open a missing/empty database rather than creating a misleading blank one. The migration override gives it the same migrated directory as the API and accounts browser. No data import or schema change is required. This service belongs to production Compose, not the isolated local-preview stack.

On your computer, open the MemeBox tunnel:

```bash
ssh -o ExitOnForwardFailure=yes -L 8093:127.0.0.1:8093 root@72.61.7.100
```

Keep that SSH session open, then visit **http://localhost:8093/** in your computer's browser. Use `MemeImplementation001Posts` for titles/descriptions/uploader IDs and `MemeImplementation001Images` for media URLs. Actual media files remain in the API data directory's `uploads/memes/`, not inside SQLite. This is separate from UnionNews carousel uploads, which remain in the main uHub database on 8092.

To tunnel all three browsers in one SSH session:

```bash
ssh -o ExitOnForwardFailure=yes -L 8091:127.0.0.1:8091 -L 8092:127.0.0.1:8092 -L 8093:127.0.0.1:8093 root@72.61.7.100
```

Open `http://localhost:8091/`, `http://localhost:8092/` or `http://localhost:8093/` as needed. WordPress uses external **MySQL**, not SQLite, and is not included in these browsers. Like the existing browsers, the MemeBox interface allows database edits; inspect carefully and back up before changing anything. None of these ports should be exposed publicly or opened in the VPS firewall.

If starting just the new browser manually on the VPS after updating the checkout, use the configuration that matches the running API:

```bash
# With the existing migration configuration:
docker compose --env-file .env.migration -f docker-compose.yml -f docker-compose.migration.yml up -d --wait --wait-timeout 180 memebox-sqlite-web

# Only for a deployment that does NOT use .env.migration:
docker compose up -d --wait --wait-timeout 180 memebox-sqlite-web
```

If a temporary browser from the earlier `docker run` instructions is still using VPS port 8093, stop that specific temporary container before deployment. Do not stop the website or remove data volumes. Diagnose startup with `docker compose logs --tail=80 memebox-sqlite-web` (include the migration flags above on migrated deployments).

Regression coverage: `node --test uhub-api/tests/memebox-browser.test.mjs` checks both base and migration Compose configurations, shared API/browser data sources, loopback-only ports, API readiness dependency, missing-database guard and the browser health check (requires Docker Compose). An isolated container check also verified that the real sqlite-web UI lists a synthetic MemeBox table and stored post, its health check succeeds, and a missing database fails explicitly. No production data or running website containers were used for that check.

### Automatic VPS deployment after merging

[deploy.yml](.github/workflows/deploy.yml) is the only automatic workflow: each push/merge to `main` creates one **Deploy to VPS** run. Opening/updating a pull request or pushing a feature branch does not start a separate run or deploy production. Validation and deployment remain two jobs inside that single run; deployment waits for validation to pass. It can also be rerun manually on `main` from Actions. Keep using the existing push-branch, merge-on-GitHub workflow; no routine VPS login is required for nonconflicting server edits.

The confirmed failure in VPS run `39376735582` was `cannot pull with rebase: You have unstaged changes`. Git synchronization belongs in the deployment workflow, not a Dockerfile. The workflow fetches `main` and runs [deploy-vps.sh](scripts/deploy-vps.sh) from the triggering commit, even if the server still has the older workflow/script checked out. It:

1. Serializes GitHub deployments and takes a VPS-side lock. The checkout must already be on `main`; divergent/server-only commits or existing unresolved conflicts produce explicit failures, never a reset.
2. Stashes tracked server edits only when needed. Untracked/ignored files, including private `.env.migration`, are left in place; it never uses `git clean`, `reset --hard` or `stash --all`.
3. Fast-forwards to the exact triggering merge commit. This is the fetch/update equivalent of `git pull --ff-only`, without the server's `pull.rebase` setting interfering or silently deploying a later commit.
4. Restores the exact stash, including staged edits, before building; drops that stash only after successful restoration, leaving older stashes untouched. If an update fails, restoration is attempted before exiting. A restore conflict preserves the stash and stops before Docker runs: conflicts cannot safely be auto-resolved by choosing either version. Inspect the Actions error and resolve those exceptional conflicts explicitly.
5. Validates Compose, runs `build --no-cache`, then `up -d --wait --wait-timeout 180`. There is no `docker compose down`: current containers keep serving during source synchronization/build. Failed builds do not stop them. Service replacement can still cause a brief interruption; startup failures are surfaced, not automatically rolled back.
6. Uses `.env.migration` and both Compose files whenever that private file exists, preserving the migrated data binding. Without it, the existing base Compose setup is used. Do not remove that file after migration.
7. Checks the home page, store/chat/Pantry endpoints and compares the HTTP-served uHub JavaScript byte-for-byte with the deployment bundle before reporting success. A stale volume/cache or unsuccessful endpoint fails deployment explicitly.

The workflow allows 40 minutes for remote commands and 45 minutes for its job, rather than the SSH action's former 10-minute default. The VPS needs Bash, Git, Docker Compose with `--wait` support, `flock`, `curl` and `cmp`. Keep application data in the existing Docker volumes/private mounts or completed migration directory, not in tracked source files. Server-local edits are preserved, not silently made the repository's authoritative source: commit intentional code changes through GitHub when practical.

The frontends remain built artifacts copied by the production Dockerfile. Include rebuilt `includes/uhub/dist` and any changed Pantry bundle in the commit; `docker compose build` does not run their Vite builds. **"Coming Soon This Week!!!"** is the visible marker for this deployment test. The local preview does not prove GitHub-to-VPS deployment: after merging, check **Deploy to VPS** in Actions and hard-refresh the public site to confirm the three exclamation marks.

[AutoDeployWebsite.yml](.github/workflows/AutoDeployWebsite.yml) is retained as **Legacy FTP deployment (manual only)**, with no push or pull-request trigger. It no longer runs alongside VPS deployments after merges. Use its manual Actions button only when intentionally updating the separate legacy FTP target. Its last observed connection timeout is not repaired by disabling automatic runs; do not treat this retained workflow as a second required VPS deployment. Historical runs remain visible in GitHub; trigger changes affect future events after merging.

Deployment regression checks use disposable local Git repositories and mocked Docker/HTTP commands (never production data): `node --test uhub-api/tests/deploy-vps.test.mjs`. They cover dirty/clean checkouts, staged edits, older stash preservation, migration arguments, conflicts, untracked collisions, divergent commits, locking, failed builds/startups/HTTP and stale frontend detection. They run before the SSH deployment within the single VPS workflow, not as separate pull-request runs.

Local validation for this deployment upgrade: all 20 focused deployment/mobile-dashboard tests passed; workflow YAML checks and the frontend build passed. A production WordPress image was built and its asset refresh tested against synthetic existing configuration, plugins, uploads and private files, all preserved. The local preview serves the three-exclamation bundle and its home/store/chat/Pantry checks return HTTP 200. No commit was pushed, GitHub deployment triggered or VPS changed by these local checks; end-to-end production confirmation remains the first merged run.

After a functional change, verify: correct feature/view and button page, visitor and logged-in paths, desktop/mobile layout, browser network/console, persisted records after reopening, and timer/request cleanup after closing. For pantry work, check the three-second delay, 50-record increments, filter resets and SQL-backed data. For rotation work, watch for overlapping transitions and test slow image responses.

## 9. Maintenance rules for future changes

1. Read this guide, then follow the current imports and request path in code. The code is the final authority.
2. Keep changes localized. Do not replace the entire main hub file to change one feature.
3. Preserve instance-specific layouts, login gates, and storage contracts.
4. Update both frontend and backend types when changing an API; migrate SQL explicitly where required.
5. Rebuild the actual consuming bundle, especially when editing shared pantry components.
6. Update this README in the same change: file map, navigation, API/storage changes, loading semantics, validation and deployment steps. Document actual behavior, not just the intended outcome.
7. Report what was tested and what remains unverified. Do not treat expected visitor `/api/auth/me` 401 responses as the same as server 500 failures.

### Dialog integration and documentation baseline (2026-10-16)

Dialogs must be mounted in the React render tree, not created as unused JSX inside upload/save callbacks. Callbacks update state; the rendered dialog consumes that state. Validate opening, closing, loading, saving, and refreshing displayed content independently of profile-photo uploads. Retain frontend visibility rules and backend permission checks.

Carousel help text describes the shared random scheduler and its five-second gap between visits, not independent three-to-six-second rotations. The cover's first change selects its second saved entry (initially the pantry ad); subsequent changes and other locations are random. Default entries can be edited, reordered or removed like other entries.

This README is the maintained architecture reference. Update it whenever implementation changes. Older guides with an OUTDATED notice are historical context, not an implementation specification. Privileged-tool details remain outside this public guide.

### Saved image collections and startup refresh

[init-data.cjs](uhub-api/scripts/init-data.cjs) imports previously hard-coded display entries into `UhubManagedCarouselItems` once per slot. `UhubCarouselDefaultsImported` records completion, including intentionally emptied collections. Existing side collections are preserved instead of replaced; the former additive cover, anchor and bottom defaults are inserted ahead of their existing entries. Subsequent startup does not reinsert removed entries. Default captions, prices, links and images are now ordinary SQL records; the event-date caption is imported as editable text, not recomputed each visit.

Display and editing use the same `/api/carousels/:slot/items` records. Locations start empty until their SQL-backed response arrives, without flashing outdated hard-coded entries. A successful empty response stays empty instead of restoring deleted content. Limits include all entries: 10 per collection, or 49 for the center. While the original default-cover entry exists, a member's own cover is substituted for that entry; deleting or replacing it removes that substitution. Collection saves delete removed rows before inserting new rows so new uploads survive the replacement transaction. Static source assets are not deleted from disk when their entries are removed.

#### Clickable Up/Down banner ads

The desktop bottom banner row is **100px tall** (2.5× its former 40px `h-10`). The row, the linked-image wrapper and the image all use `h-[100px]`. The desktop top banner stays **160px** (`md:h-40`). A trial 1.5× increase for both banners (240px/150px) was judged too large and reverted. The mobile top cover (`h-32` and `.uhub-mobile-cover`) is unchanged. Widths, `object-cover` fitting and arrows are unchanged. Saved top and bottom banners retain their original `object-cover` fitting; personal top covers retain their original `object-contain` fitting. Button associations must not resize the slots or force captioned images to occupy half the available width.

The supplied red umiMatch and blue Food & Clothing Pantry images live in [public](includes/uhub/public/) and are copied into the built assets. `food-clothing-pantry-banner.jpg` must be the **blue lion** image (top, button 5) and `umimatch-banner.jpg` the **red heart** image (bottom, button 3).

**To swap a banner image manually,** replace the file with a new JPG of the **same name** in `includes/uhub/public/`, rebuild the frontend (which copies it into `includes/uhub/dist/`), and redeploy. The saved banner rows in `UhubManagedCarouselItems` point at `/uhub/dist/umimatch-banner.jpg` and `/uhub/dist/food-clothing-pantry-banner.jpg`; the one-time migration that created them is in [init-data.cjs](uhub-api/scripts/init-data.cjs) (`redBanner` / `blueBanner`). Alternatively, use the pink **Up** / purple **Down** editors to upload a different image and associate it with a button, with no code change.

An earlier build had the two files' contents swapped (red showed on top with the pantry action); the contents were swapped back with no database change, because the saved rows reference the file names.

**Mobile.** The bottom banner row is not shown on mobile. Instead, the mobile top cover plays the top (Up) entries in saved order, then every bottom (Down) entry that has an image (caption-only entries are skipped), then loops top → bottom → top. Mobile uses this sequential order; desktop keeps the random-after-first-change order. Linked bottom images remain clickable in the mobile cover.

When a banner (or numbered button) opens umiMatch, Find-a-Pantry, Million-Pixel or Beta-Button on mobile, that feature takes the MemeBox's place on the Front Page, which is scrolled into view. An **X** button in the top right above the feature (screen-reader label "Close & back to MemeBox"), or the feature's own exit, restores the MemeBox. When logged out, umiMatch shows **Log-in or SignUp to use UmiMatch** centered in its area. On mobile, Find a Pantry puts its three buttons (Find a Pantry, Know-of a Pantry?/Host a Pantry?, Running for Office?) in one row. Below them are three columns: the **Find a:** checkboxes as a single list, then **Country**, then **States/Provinces**. Labels use smaller text and wrap at words, at the slash, or with a hyphen, so they never spill into the next column. The desktop layout and the map are unchanged. A MemeBox returning from such a feature starts on a random post that the main MemeBox has not shown during this page visit; once all have been shown, the list resets. The first MemeBox load and desktop behavior are unchanged. The mobile cover's decorative `.uhub-mobile-cover::after` layer uses `pointer-events: none` so taps reach the linked banner underneath; without it, tapping a mobile banner did nothing. `banner-actions.test.mjs` guards this. On API startup, the one-time `banner-button-links-v1` migration adds nullable `button_number` to `UhubManagedCarouselItems` and:

- Replaces only the unedited, unlinked bottom default-cover placeholder with the red ad linked to **button 3 / heart**. The membership caption and other bottom entries remain.
- Inserts the blue ad linked to **button 5 / lion** immediately after the first cover entry, retaining existing entries and IDs. This is only done when the original default cover remains and there is room within the 10-entry limit. Intentionally customized/full/empty collections are not overwritten.
- Records completion in `UhubCarouselDefaultsImported`. Restarting does not duplicate ads, restore deleted ads, or overwrite later admin edits.

The first top-cover change selects the second saved entry, then resumes random selection. The initial cover remains the member's personal cover substituted for the saved default, or the default itself. Personal covers no longer prevent the remaining saved ads from rotating. The shared five-second gap between locations, four-second load timeout, bottom hover/manual pauses and arrows are unchanged; this is not an independent five-second timer per banner.

In the pink **Up** and purple **Down** image editors, each image has **"Would you like to associate this image with a button?"**. Check it, choose a whole number **1-10,000**, then save. Unchecking and saving removes the association; it is optional for both new and existing images. Caption-only bottom entries do not offer image associations. Image actions do not replace separate caption website links.

Both banners invoke the same dispatcher as the numbered feature buttons, resolving the associated button's own page even if the visitor is currently browsing a different button page. Button 3 opens/toggles umiMatch and button 5 opens/toggles Find-a-Pantry exactly like their normal controls. Existing authentication, disabled-feature and page-visibility restrictions still apply; associating an unavailable button does not unlock it. Clicks do not change rotation state or timing. Unassociated images remain noninteractive.

`GET /api/carousels/:slot/items` includes `button_number`. The authenticated highest-admin replace endpoint persists it for cover/bottom only, rejects out-of-range/fractional/non-numeric values and caption-only associations, accepts `null` to unlink, and preserves existing associations when older clients omit the property. Data remains in the main **database.sqlite**, not the MemeBox database. Back up the normal destination before deployment; rebuild **both API and uHub frontend** so the startup schema, banner assets and editor agree. The normal merge-triggered full deployment performs these steps.

Validation: `npm.cmd run build` in the API and frontend, then `node --test tests/banner-actions.test.mjs tests/startup-api.test.mjs tests/mobile-dashboard.test.mjs tests/startup-refresh.test.mjs` in the API. These cover fresh/old-schema migration, custom-entry preservation, repeated startup/deletion, actual multipart save/reorder/unlink/auth checks, source-derived shared actions and editors, first cover selection followed by random rotation, the 160px top and 100px bottom rows, the mobile top-then-bottom sequential cover queue, mobile MemeBox replacement/random restore, and existing mobile/refresh behavior (27 tests). Whole-frontend type-checking still has documented unrelated legacy errors; the production Vite build is separate.

**Out of date (13.013, 2026-12-12: the forced reload was removed in Quest 1):** ~~[main.tsx](includes/uhub/src/main.tsx) schedules one full-page reload after 6000 ms on the first application load per tab session. A window-level guard prevents duplicate startup executions from scheduling multiple timers. The existing `uhub:first-load-refresh:v1` session marker is set to `scheduled` before scheduling and to `completed` before reloading; the callback checks its marker so it cannot reload twice. A document whose navigation type is already `reload` never schedules another timer, even if the session marker is missing. Existing session markers remain compatible and are not reset by an upgrade.~~

**Out of date (13.013, 2026-12-12: the forced reload was removed in Quest 1):** ~~The timer does not wait for login or image loading. If session storage is unavailable at scheduling or completion, it logs an error and cancels the automatic refresh rather than risking a loop. No visible countdown is added. `node --test tests/startup-refresh.test.mjs tests/broadcast-carousel.test.mjs tests/mobile-dashboard.test.mjs` from `uhub-api` verifies exactly one 6000ms timer/reload, duplicate startup/callback handling, reload-navigation suppression, retained session markers, blocked storage and the simple fitted image viewer (21 tests).~~

**Partly out of date (13.013):** the reload checks in this paragraph no longer apply because the reload was removed. Validation: all 21 checks passed, the scheduler and simplified image viewer passed targeted strict type-checks, and the rebuilt preview was tested in a fresh actual Edge session. Over 22 seconds there were exactly two main-frame navigations: the initial visit and one automatic reload. A subsequent manual reload with its session marker removed caused no extra automatic reload during the next 10 seconds.

### Admin Hub

The admin buttons no longer sit in rows above the broadcast area. They are collected in one **Admin Hub** window: green **Add Images?**, **L**, **C**, **R**, **Up**, **Down**, **T** and **30BKG**. Each opens the same editor it did before.

- **Desktop:** for a logged-in high-high-high admin, the top-left quadrant (Broadcast, Stores / UnionRadio, Home) gets a third row: an orange **Admin Hub** button and a disabled anvil **Admin Coming Soon** placeholder (`#uhub-admin-coming-soon`, kept for future admin tools). The quadrant keeps its exact height; the six buttons are shorter (class `uhub-top-left-admin`). Everyone else sees the original four buttons.
- **Mobile:** there is no quadrant, so admins get a single **Admin Hub** button where the admin row used to be on the Front Page.

### 30BKG: uHome-Hub button titles and background images

A logged-in high-high-high admin sees a peach **30BKG** button (`#FFDAB9` background, dark blue `#0B1F4D` text) inside the **Admin Hub** window. Visitors and ordinary members never see it. It opens a window listing the uHome-Hub buttons **#01–#30**. For each one, the admin can:

- set a **title** of up to 40 characters, which replaces the `#NN` label on that button. Leave it blank to keep `#NN`.
- **add, change or remove** a background image. It fills the button with `cover` fitting, and the white text gets a dark shadow so it stays readable. Buttons without an image stay transparent, exactly as before.

**Save** sends only the buttons that changed, and the uHome-Hub list updates immediately. Clicking a button still opens its chatroom as before.

Storage needs no migration. Each button is a private row in `UhubManagedCarouselItems` with `slot = 'uhome-hub-buttons'`, `display_order` = the button number, `title`, and `image_url`. The public `/api/carousels/:slot/items` route does not expose that slot.

- `GET /api/uhome-hub-buttons` returns all 30 buttons; empty title and image mean "not customized".
- `POST /api/uhome-hub-buttons` (high-high-high admin only, multipart) takes a `buttons` JSON list of `{ number, title, uploadIndex?, removeImage? }` plus `images` files. It rejects bad numbers, duplicates, titles over 40 characters, missing uploads and non-image files.
- Images are saved to `uploads/managed-carousels/uhome-hub-buttons/`. Replaced or removed images are deleted from disk.
- Code: [broadcasts.ts](uhub-api/server/broadcasts.ts) for the API; `UHomeHubButtonsAdminButton` / `UHomeHubButtonsAdminModal` / `useUHomeHubButtonSettings` in [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx) for the frontend. Tests are in `startup-api.test.mjs` and `banner-actions.test.mjs`.

### Main Cart (internal cart)

The Main Cart is uHub's own cart. It lives in the `MainHubUpgradeV001ForInternalCart` table in the main **database.sqlite**. Every uHub add-to-cart button now feeds it. Only logged-in members can use it. A logged-out visitor who presses any cart or add-to-cart button gets the login screen instead.

**Opening it.** The 🛒 next to **Union Store** is the main **View Cart** button. The 🛒 next to **Users' Stores** and the 🛒 in the Store 01–30 headers open the same cart. These buttons have transparent backgrounds and white icons.

- **Desktop:** the cart replaces the MemeBox/center area. Closing it (X) relaunches the MemeBox on a random entry.
- **Mobile:** it opens as a modal like the numbered buttons. Closing it returns the visitor to whatever they were viewing.
- Any code can open it with `window.dispatchEvent(new CustomEvent('uhub-open-main-cart'))`. It also closes on logout.

**Each entry shows:**

- the picture (clicking it opens the product details window);
- the price, the name and the SKU (if there is one);
- **Sold by** the seller (the user who added the product; managed carousel items show *Uminion Union*);
- a quantity when it is above 1;
- a gray **bookmark** (save for later) and a **trash** icon (remove).

The **Saved for later** list sits at the bottom. It shows the same details, but with a **plus** icon that moves the entry back into the cart. An entry whose product was later deleted or trashed shows *No longer available*.

**Checkout is intentionally grayed out** (`disabled`, `.uhub-cart-checkout`). It stays disabled until real store checkout exists. Today the purchase flow is split across pieces that are not connected to uHub:

1. **The external store at `page001.uminion.com/cart`.** Links ending in `?add-to-cart=SKU` open that store's cart in a new tab.
2. **The theme's own add-to-cart buttons.** The old WordPress `front-page.php` has 34 🛒 buttons with `data-sku`. They call `/wp-json/custom/v1/add-to-cart`, which is **not defined in this repository**, and the preview has no WooCommerce. Their "View Cart/Checkout" buttons go to `uminion.com/cart`, not `page001.uminion.com/cart`.

Once WooCommerce (or another payment provider) is connected and the Main Cart can hand its items to a real checkout, enable the Checkout button. **Seller notification TODO:** when a member buys products from another member's store, that seller must automatically receive a message. It must tell them to send the product (with the buyer's shipping details) and what they earned from the sale.

**What each button does:**

| Location | Button | Action |
| --- | --- | --- |
| UnionSAM#20 → Union Store header | 🛒 | Opens the Main Cart |
| UnionSAM#20 → Users' Stores header | 🛒 | Opens the Main Cart |
| Store 01–30 header | 🛒 (transparent, white) | Opens the Main Cart |
| Store 01–30 product rows | 🔍 / 🛒 (transparent, white) | 🔍 opens product details; 🛒 **adds that row's product** to the Main Cart |
| Mountain → store pages 2+ and users' store pages (tiles) | 🛒 / 👁 (transparent, white) | 🛒 sits just left of the 👁 and **adds that tile's product**; 👁 stays in the bottom-right corner and opens product details |
| Mountain → Everything list | 🔍 / 🛒 | 🔍 opens product details; 🛒 adds that product to the Main Cart |
| Product details window | 🛒 (transparent, white icon) | Adds that product to the Main Cart |
| Small header/footer carousels | Price button | A price-like label (e.g. `$69.95`) adds that carousel entry to the Main Cart. Any other label (e.g. `u24.gov.ua`) opens the saved website. The title links to the saved website when one exists. |

Adding shows an "Added to your cart" toast in the bottom-right corner. It uses the same gray style as the site's other toasts (`#3f464f` background, `#64748b` border) with white text, and stays above open windows. Adding something already in the cart increases its quantity (1–99) and moves it out of Saved for later.

**API** (`/api/products`, all require login):

- `POST /cart/add {product_id}` adds a real store product (it must exist and not be trashed).
- `POST /cart/add {carousel_item_id}` adds a left/right managed-carousel entry whose price is price-like. It is stored with `product_id = 0` and a snapshot of its name, price, image and SKU. The SKU comes from its `add-to-cart=` link.
- `GET /cart` returns `{items, saved}` with display-ready fields, and `Cache-Control: no-store`.
- `PATCH /cart/:itemId {saved_for_later}` saves an entry for later or moves it back.
- `DELETE /cart/:itemId` removes an entry.

Requests for other members' entries return 403. Banners and website-label carousel entries return 404.

**Schema.** On startup, `scripts/init-data.cjs` adds these columns if they are missing: `saved_for_later` (default 0), `carousel_item_id`, `item_name`, `item_price`, `item_image_url`, `item_sku`. Existing cart rows are kept.

**Frontend files:**

- [internal-cart.ts](includes/uhub/src/lib/internal-cart.ts): API calls, events, the `useMainCart` hook and `isCartPriceLabel`.
- [MainCartView.tsx](includes/uhub/src/features/profile/MainCartView.tsx): the cart UI.
- The dashboard wiring is in [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx).

**Future upgrade: let logged-out visitors add to cart.** This is not built yet. Logged-out visitors are sent to login on purpose. (Steps when ready:

1. Give each guest a random guest-cart ID in an httpOnly cookie, or keep the guest cart in `localStorage`.
2. Add a nullable `guest_id` column (or a separate guest-cart table) and guest-aware add/view/save/remove endpoints with rate limits.
3. On login or signup, merge the guest cart into the member's cart, combining quantities, then delete the guest rows.
4. Expire abandoned guest carts with a scheduled cleanup.
5. Remove the `requestLogin` gate in `addToMainCart` and `showMainCart`, still requiring login at Checkout if needed.
6. Add tests for guest add, merge and cleanup.)

Still unused/legacy:

- `ProductBox` in the dashboard file ~~and `MyStoreProductSection.tsx`~~ *(deleted, 13.029)* are not displayed.
- `MainHubUpgradeV001ForProductDetailModal.tsx` ~~and `MainHubUpgradeV001ForMyProfileModal.tsx`~~ *(deleted, 13.029)* (which link to `uminion.com/cart`) are not mounted. `MainHubUpgradeV001ForChatModal.tsx` is unused too since 13.029. *(All six old `MainHubUpgradeV001For…` files deleted 2026-12-12, 13.039.)*
- The 34 theme buttons above are untouched.

Validation: `npm.cmd run build` in the API and frontend, then `node --test tests/banner-actions.test.mjs tests/startup-api.test.mjs tests/mobile-dashboard.test.mjs tests/startup-refresh.test.mjs tests/product-images.test.mjs` from `uhub-api` (**36 tests passed**). These cover the API (logged-out 401s, validation, banner and website-label rejection, product and carousel adds, save/move back, re-add, cross-user 403s, delete) and the source wiring. The logged-in desktop and mobile flows, and the logged-out login prompts were checked in Edge against the preview with a temporary account, which was deleted afterwards.

## 10. Navigation and route tracing

Use these search terms within the [main hub](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx) rather than relying on line numbers:

| Surface / state | Search terms and behavior |
|---|---|
| Selected center feature | `centerView`, `broadcastView`, `renderCenterContent`, `BroadcastView` |
| Front page / radio / uploads | `UnionNews#14`, `UnionRadio#15`, `MyBroadcasts`, ~~`UnionRadioPlayer`~~ (deleted, 22.010) |
| Embedded tools | `PantryFinderBroadcastView`, `UmiMatchView` (a lazy import of [UmiMatchView.tsx](includes/uhub/src/features/umimatch/UmiMatchView.tsx) since 13.040), `MillionPixelView` |
| Right store selection | `ALL_STORES`, `centerRightView`; UnionSAM#20 is the union/users-store surface, UnionPolitic#19 includes filtering |
| Desktop layout widths | `leftWidthDesktop`, `centerWidthDesktop`, `rightWidthDesktop` and divider handlers |
| Mobile routing | `useMobileViewport`, `mobileSection`, `mobileContentRef`, `mobileFooterOpen`; breakpoint changes must not violate hook ordering |
| Saved image displays | `RotatingUnionEventCard`, `ManagedProductCarousel`, `HeaderProductCarousel`, `FooterPosterCarousel`, `CoverImageRotator`, `AnchorRotator` |
| Informational content | `SitePageModal`, `useSitePage`, `WelcomeDescription`; public requests use `/api/site-pages/about`, `/api/site-pages/terms`, `/api/site-pages/welcome` |
| Footer links | `socialLinksLeft`, `socialLinksRight`, `socialLinkPagesLeft`, `socialLinkPagesRight` |

The named center states and numbered buttons are not interchangeable: trace a click through state updates into rendering, then trace the rendered component's fetch URL into its route. Avoid copying a new action into several unrelated layouts when a shared handler already owns the behavior.

### Backend route map

Paths are interpreted relative to route mounts in [server/index.ts](uhub-api/server/index.ts); do not add `/api` twice.

| Module | Responsibility |
|---|---|
| [auth.ts](uhub-api/server/auth.ts) | Signup/login/logout, current account and account lookup; current photo uploads belong to the photo routes |
| [friends.ts](uhub-api/server/friends.ts) | Requests, acceptance/rejection, block/report behavior |
| [products.ts](uhub-api/server/products.ts) | Stores/products, user stores, cart/looking-for, trash/restore |
| [memes.ts](uhub-api/server/memes.ts) | MemeBox posts, media, comments, votes and favorites |
| [user-photos.ts](uhub-api/server/user-photos.ts) | Library metadata, thumbnails, photo upload, captions, deletion and current selections |
| [social-posts.ts](uhub-api/server/social-posts.ts) | Post creation, privacy, world/friends/union feeds |
| [broadcasts.ts](uhub-api/server/broadcasts.ts) | Broadcasts, episodes, schedule/calendar, media, archives, managed carousels, site pages and uHome-Hub button titles/backgrounds (30BKG) |
| [chat.ts](uhub-api/server/chat.ts) | Socket.IO rooms, messages, archives and unread state |
| [umimatch.ts](uhub-api/server/umimatch.ts), [million-pixel.ts](uhub-api/server/million-pixel.ts) | Their respective application features |
| [server/index.ts](uhub-api/server/index.ts) | Remaining upload/gallery/account helpers and service wiring |

Use [db-types.ts](uhub-api/server/db-types.ts) and each dedicated database module for actual column/table names; older docs used conceptual names and are not SQL migration specifications. Existing public reads worth tracing include `/api/carousels/:slot/items`, `/api/episodes/scheduled`, `/api/episodes/calendar`, `/api/feed/world`, `/api/feed/friends` and `/api/feed/union-announcements`.

## 11. Patching, rebuilding and safe delivery
**CRITICAL:** Any changes made to the source code in `includes/uhub/src` or `includes/pantry-finder/src` will NOT be visible in the browser until the project is rebuilt. You must run `npm run build` in the respective directory to update the files in the `dist/` folders. Failure to do this will result in the browser serving outdated code.

### Before editing

1. Establish the intended workspace and inspect its existing diff. Testing002 and Testing000 are independent workspaces: do not copy an entire folder to port a feature.
2. Identify active imports, shared components, routes, database ownership and generated assets using the maps above. Read surrounding code and existing tests before changing it.
3. Capture relevant validation baselines. If a migration is involved, arrange a consistent backup of all affected SQLite files and uploaded media before startup; do not run real startup scripts simply to test a frontend change.
4. Preserve environment files, secrets, dependency lockfiles unless intentionally changing dependencies, local data, production uploads, private mounts, external networks and database ownership. Do not print or duplicate credential values into documentation.

### Local validation commands

Run these from the project root in PowerShell. They build/test local files, not running services:

```powershell
Set-Location .\includes\uhub
npm.cmd run build
node ..\..\uhub-api\node_modules\typescript\bin\tsc --noEmit --pretty false
Set-Location ..\..\uhub-api
node .\node_modules\typescript\bin\tsc --project tsconfig.server.json --noEmit --pretty false
node --experimental-vm-modules --test tests\mobile-dashboard.test.mjs tests\meme-media.test.mjs tests\profile-editor.test.mjs tests\photo-library-lifecycle.test.mjs
```

For backend/storage/media changes, run `npm.cmd test` in [uhub-api](uhub-api), not just the mobile selectors. Use `npm.cmd run build` there to emit server output, while separately requiring an unmasked compiler check. For standalone pantry changes, build [includes/pantry-finder](includes/pantry-finder); shared pantry components also require rebuilding uHub. For pantry backend changes, build [pantry-api](pantry-api). Install/restore dependencies only when required, with the package's existing manifest and lockfile; do not copy another workspace's dependency directory.

The mobile selectors currently cover 20 tests; counts will change as tests are added. A passing Vite build does not erase the known full-frontend TypeScript baseline. Compare diagnostics by file/code/message, allowing line shifts, and fix any newly introduced failures. `git diff --check` checks patch whitespace. Validate README local paths and table-of-contents anchors after documentation edits.

### Generated assets and deployment boundaries

- Build the source; do not manually edit [includes/uhub/dist](includes/uhub/dist). Include generated JS, CSS and public assets in delivery together, including the mobile custom-button logo. Check the generated output actually changed where intended.
- [Dockerfile](Dockerfile) copies existing frontend build output; it does not run the frontend Vite build. Rebuilding only WordPress with stale local output ships stale UI.
- [uhub-api/Dockerfile](uhub-api/Dockerfile) compiles the API and installs FFmpeg. A profile/media backend upgrade needs that rebuilt API image, not simply a frontend refresh. The normal service start runs schema initialization before the server.
- [docker-compose.yml](docker-compose.yml) expects an external network, external WordPress MySQL and host-specific private bind mounts. It is not a portable clean-machine development launcher. Inspect the intended host's configuration before any Compose operation.
- [deploy.yml](.github/workflows/deploy.yml) is the only automatic workflow on pushes/merges to `main`. Its validation job gates the VPS deployment in the same run. It preserves server edits, fast-forwards, builds without cache while existing containers keep running, then updates services and verifies them; there is no routine Compose `down` or volume deletion. Service replacement may still briefly interrupt requests.
- [AutoDeployWebsite.yml](.github/workflows/AutoDeployWebsite.yml) is manual-only legacy FTP delivery. It uploads selected PHP/includes, existing uHub dist output and the child theme; it is not an API image rebuild and does not run automatically after a merge.
- Rebuilding disk assets alone does not update an existing container volume or a browser already running old code. Verify the intended environment's served asset bytes and browser behavior after an authorized deployment. Do not overwrite Testing000's local preview just to inspect Testing002; asset interception with fixture accounts can validate a Testing002 build without deploying it.

### Data-aware rollback

Keep the previous application build and a consistent pre-migration backup. A frontend-only rollback can restore its prior source/build pair without replacing databases. A backend/schema rollback needs a reviewed compatibility plan and matching data/media backup; do not restore only the main database while leaving dedicated photo/MemeBox databases out of sync. Never use archive prose as an automatic rollback script.

## 12. Troubleshooting and acceptance checklist

| Symptom | Check before changing code |
|---|---|
| UI still looks old after a build | Correct workspace, build success, generated timestamps/content, deployed destination/volume, served JS/CSS/logo, browser cache and open-page reload |
| `/api/auth/me` returns 401 | Expected visitor state versus expired login; distinguish it from 500/database failures |
| Store/gallery/unread request returns 500 | Exact request URL, API logs, deployed server build, `DATA_DIRECTORY`, normal initialization and schema repair; do not hide failure behind empty success |
| New profile picture is delayed or reverts | Successful explicit Save, auth response URLs, photo-change event subscription, current selections in photo DB and compatibility URLs; do not reintroduce forced reloads |
| Empty library or persistent spinner | Metadata/thumbnail HTTP status, ownership, mount lifecycle, abort cleanup and failed requests; do not fetch all users' libraries at startup |
| MP4 upload fails | Content validation, FFmpeg availability/path, API image version, supported container/codecs, disk space and proxy/body/inactivity limits |
| Images stall or transitions hitch | General versus product queue, retained cache exceptions, scheduler timeout and request/decode/render costs; measure before changing concurrency |
| Pantry map is empty or unstyled | Selected feature, three-second fetch delay, filter/batch state, API response, Leaflet styles and shared Tailwind scanning |
| Switching radio/front page crashes | Hooks must run before alternate-view returns; check browser page errors and resize transitions |
| Draft disappears unexpectedly | Account-change reset, refresh/session teardown, successful submission versus a failed request; never persist a draft to SQL just to preserve collapse state |

Acceptance after a mobile change:

1. Check 320/390/430px, portrait scrolling, 1440px desktop and crossing the 767/768px breakpoint in both directions. Desktop should retain its intended layout/actions.
2. Test visitor and fixture-member paths; the rotating slots open umiMatch/Find a Pantry when showing their icon and stay disabled when showing Coming Soon. Confirm feature pagination/scroll/actions and About/title navigation.
3. In More, verify the matching Friends / Social links & promotions / Close uHub stack above navigation, pending-count/visitor gating, expanded social contents, Friends view and original close action. No duplicated controls should remain under the heading.
4. Check exact feed widths/heights, outside-click/focus collapse and unsent draft retention across view changes/close/reopen; failed submission keeps text, success clears it, and refresh/logout clears it.
5. Check MemeBox rails, broadcast navigation placement, Stores carousel order, profile/editor overflow, explicit-save and lazy-library request/object-URL cleanup.
6. Intercept writes or use disposable fixtures for browser automation; never change real accounts/posts as a side effect of acceptance testing. Inspect console/network and record runtime errors.
7. Record build/test/type-check results and remaining limits. Real production transfers of 25/50 GiB, deployment and production acceptance are separate work; small/metadata boundary fixtures are not equivalent evidence.

Keep this guide current after changes. Only [README-ARCHIVE.md](README-ARCHIVE.md) owns outdated setup/experiment history; do not create competing current guides.

## 13. Change log

**Section 13 belongs to the work of StorytellingSalem (Union Secretary of the Uminion Union and Head Developer) and Claude, which started on 2026-12-10.** Each change gets the next number (13.001, 13.002, 13.003, …), oldest first, so the history reads in order and nothing gets lost. Sections 14 and 15 are Salem's explanations of the Hostinger VPS and its architecture. A future human or AI working on their own starts the next free section (16, then 17, …) and numbers its entries the same way (16.001, …).

Every entry records what changed, which files, how it was verified, and **how to undo it**. Claude also keeps a shorter running log in [CLAUDE.md](CLAUDE.md). Planned work lives in [Quests to Tackle on Before 3rd Birthday](Quests-To-Tackle-On-Before-3rd-Birthday.md), not here.

### 13.000 Open warnings (keep until fixed)

> **#4 (found 2026-12-12, fixed in code in 13.021, live until Salem pushes):** the uHub API's `/data` address served more than the picture
> folders. After the push, confirm that only pictures load under `/data/` (13.021 says how). Remove this warning once confirmed in production. Follow-up layers: Quest 51.

> ⚠ **Read these before changing anything.** Each warning stays here until its quest is done. Then that quest's section 13 entry removes it.
>
> **1. ~~Nothing in the code tells "preview" from "production" (fix: Quest 40).~~** (out of date, 13.059: Quest 40 added a code-level guard: `UMINION_ENVIRONMENT` + a mark in each data volume; an API refuses to start on the other kind's volume. The notes below stay for the history; the separate computers and Compose files still apply.)
> - The app code is identical everywhere. It always uses "whatever database and folders Docker gives me". Even the preview's API runs with `NODE_ENV: production`.
> - What keeps your test clicks away from real member data:
>   - **Different computers.** Real data lives in Docker volumes on the Hostinger VPS. The preview runs on a developer's PC, so it can't reach the VPS volumes at all.
>   - **Which Compose file is used.**
>     - [local-preview/launch.ps1](local-preview/launch.ps1) always runs `docker compose -f docker-compose.preview.yml`. That gives the preview its own `preview_*` volumes (its uHub database starts from [uhub-api/seed/database.sqlite](uhub-api/seed), which has 0 users), its own MariaDB, no `/root/private-includes` mount, no `uminionnet` network, and loopback-only port 4002.
>     - [scripts/deploy-vps.sh](scripts/deploy-vps.sh) (run by GitHub Actions on the VPS) always runs `docker compose -f docker-compose.yml`, which is the real volumes.
>   - [local-preview/db.Conn.Ver01.php](local-preview/db.Conn.Ver01.php) sets `$conn = null`, so the legacy PHP login connects to nothing.
> - **Risks:**
>   - Running the preview file *on the VPS*, or the production file with the real volumes on a PC, or a Docker "context" that points at the VPS, would not be blocked by anything in the code.
>   - Preview volumes are reused between launches, so old local test accounts may still exist there.
> - Details: [Launch the live browser / local preview](#launch-the-live-browser--local-preview).
>
> **2. ~~Million-Pixel gives every user 1,000 free PixelTickets (fix: Quest 17).~~** (out of date, V3.06 21.010: new accounts start at 0, tickets are bought in WooCommerce, and the board has a user-1 switch that starts closed. Remove this warning after the V3.06 deploy.)
> - `ensureInventory()` in [million-pixel.ts](uhub-api/server/million-pixel.ts) creates 1,000 tickets for any logged-in user who opens Million-Pixel.
> - Today only user ID 1 can spend tickets (`userId !== 1 → 403`), so the others can't use them yet. **Never remove that gate before Quest 17 is done**, or every account instantly gets 1,000 spendable tickets.
>
> **3. On the VPS, never run a plain `docker compose down` for uminionclassicv001 (fix: Quest 41).** (Fixed in code by V3.06 21.015: a named volume. It stays true until the one-time copy in 21.023 step 2 is done; remove this warning then.)
> - The production WordPress container keeps `/var/www/html` in an **anonymous** Docker volume. The repo's [docker-compose.yml](docker-compose.yml) gives it no named volume, and the `wordpress` base image declares one, so Docker creates an unnamed one. That volume holds WordPress core, the restored **WooCommerce plugin**, the restored **Astra parent theme** and `wp-content/uploads`.
> - What happens on each command:
>   - **`docker compose up -d`** (used by the automatic deploy, [scripts/deploy-vps.sh](scripts/deploy-vps.sh)) recreates the container and **keeps** that anonymous volume. Safe.
>   - **`docker compose down`, then `up`** creates a **new, empty** anonymous volume. WordPress would come back without WooCommerce, Astra or media files: same database, but a broken site. The old volume would be left dangling, and a later `docker volume prune` would delete it permanently. Section 15's manual "rebuild test" starts with `docker compose down`, so don't use it until Quest 41 is done.
> - The child theme and uHub bundle are re-copied into `/var/www/html` from the image on every start ([scripts/start-wordpress.sh](scripts/start-wordpress.sh)), so those survive either way.

### 13.001 (2026-12-10): uHub Log In / Sign Up re-enabled

**Why:** the stable-version rollback (commit `b988c095`, "v3.0X.X … re-connecting-to a stable version") had deliberately disabled the uHub login and signup buttons. The backend auth routes (`/api/auth/login`, `/api/auth/signup`) were never changed and kept working.

**What changed:** exactly the frontend lines `b988c095` changed, reversed:

| File | Change |
|---|---|
| [App.tsx](includes/uhub/src/App.tsx) | Removed `AUTH_FLOW_DISABLED`. `handleOpenAuthModal` opens `AuthModal` again, and the modal renders whenever `authModal.isOpen`. |
| [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx) | Mobile header (search `uhub-mobile-inline-auth`) and desktop header (search `AccountStatusButton showLogout`): **Log In** / **Sign Up** call `onOpenAuthModal('login')` / `onOpenAuthModal('signup')` again, instead of being `disabled` no-ops. |
| [includes/uhub/dist](includes/uhub/dist) | Rebuilt `uhub.js` / `uhub.css` with `npm.cmd run build`. |

No API, database or Docker change. No migration.

**Verification:** the rebuilt bundle no longer contains the disabled Log In button and does contain the login/signup modal openers. In the local preview (http://localhost:4002/), the served `uhub.js` is byte-identical to the build, and `POST /api/auth/login` with wrong credentials returns 401 as expected. 20 of 21 targeted tests passed (`mobile-dashboard`, `profile-editor`). `startup-api.test.mjs` could not start its fixture API locally because the local `uhub-api/node_modules` lacks `sanitize-html`, an environment gap unrelated to this frontend change. Checked in the local preview; Salem pushed it and confirmed Log In / Sign Up work in production on 2026-12-11.

**How to undo:** revert this change's commit, or reapply the original disabling edit, which spans commits `b988c095` and `8a1facb9` (`git diff b988c095^ 8a1facb9 -- includes/uhub/src | git apply`), then rebuild `includes/uhub` and commit `dist/`.

**Known issues not changed here (listed in the Quests file):**
- Signup grants admin roles by username.
- `AuthModal` reads `data.message`, but the API returns `{ error }`, so failures show "An error occurred."
- Signup email and phone are sent but not saved.

**Local build note:** `includes/uhub/node_modules` was missing `leaflet`, so `npm.cmd ci` was run. Because `node_modules` is tracked in git, that rewrote ~15,000 tracked files (mostly line endings). They were restored with `git checkout -- includes/uhub/node_modules`; only the four files above changed.

### 13.002 (2026-12-10): AI working notes and quest list added

- Added [CLAUDE.md](CLAUDE.md), which Claude Code loads automatically each session: an architecture summary, the rules that cause breakage, Salem's decisions and a running change log.
- Added [Quests-To-Tackle-On-Before-3rd-Birthday.md](Quests-To-Tackle-On-Before-3rd-Birthday.md), the prioritized work list.
- Added this section 13 and its link in the table of contents.
- Documentation only. Undo by deleting the two files and this section.

### 13.003 (2026-12-10): Quest list upgraded; section 13 numbering

- **Quests file** (now 38 quests), with source tags such as `(1-J)` and `(2-B)` linking each item to Salem's request:
  - New lag quests: **3** (UnionNews#14 images and store products load at a convenient time), **4** (map which server serves `uminion.com` before choosing caches), **5** (free caching for the VPS app) and **11** (LiteSpeed and Hostinger CDN on the WordPress side, after recovery). These are based on Hostinger Kodee's cache report.
  - New quests: **17** (Million-Pixel gives no free PixelTickets; tickets only by verified purchase) and **19** (Astra 4.14.0 update, after recovery, tested in preview first).
  - Quest 15: Salem decided to also rename the internal `Page001` identifiers.
  - Quest 16: notes that WooCommerce may live on the Business Web Hosting WordPress.
  - Quest 20: backups now also come before any cache or theme change.
  - Quest 36: turn on the Hostinger CDN WAF.
- **This section:** entries renumbered as 13.001, 13.002, … (see the rule at the top of section 13).
- **Local environment only, no repo change:** the old `uminionswebsite` Docker stack from `F:\testing002` was holding port 4002, so it was **stopped, not removed**. Its containers use `restart: always`, so restarting Docker Desktop brings them back. Stop them again with `docker compose -p uminionswebsite stop` before launching this preview.
- Documentation only. Undo with `git checkout` of the previous versions of these files.

### 13.004 (2026-12-10): "Read first" warnings, lag-tracking quest, preview-guard quest

- **README:** added "⚠ Read first: open warnings" above the table of contents. It explains how preview and production are actually kept apart (different computers and different Compose files, not code) and warns about Million-Pixel's free tickets. Each warning names the quest that fixes it, and stays until that quest's entry removes it.
- **Quests file:**
  - **Quest 39** (now at the very top): a live lag-tracking session in the preview, with tracking code set up beforehand.
  - **Quest 40** (top of Part 3): make the code itself refuse to mix preview and production.
  - Quest 17 marked dangerous, with the rule that the user-1 gate stays until it's done.
  - New rule: quest numbers are permanent IDs, and position in the file is the priority. New quests take the next unused number, so references in this log never go stale.
- Documentation only. Undo by deleting the warnings block, its table-of-contents line and Quests 39/40, and reverting the Quest 17 text.

### 13.005 (2026-12-10): Open warnings moved into section 13

- At Salem's request, the warnings block moved from the top of the README into section 13 as **13.000 Open warnings**. It sits first in the section, so anyone reading section 13 sees it before the entries. The table of contents links to it under "13. Change log".
- References updated in the Quests file and CLAUDE.md. Documentation only. Undo by moving the block back above the table of contents.

### 13.006 (2026-12-10): Section 14 added: Salem's VPS explanation

- Added [section 14](#14-hostinger-vps-explanation-by-salem), Salem's "Uminion VPS Docker Documentation" (dated 2026-12-10). Salem's wording is unchanged; it was only formatted as Markdown. A link was added to the table of contents, and the section 13 intro now says later contributors start at section 15.
- The Quests file now cites section 14 in Quest 4 (which server serves uminion.com), Quest 16 (where WooCommerce lives) and Quest 27 (credential rotation order).
- Documentation only. Undo by deleting section 14 and its table-of-contents line.

### 13.007 (2026-12-11): Section 15 added: Salem's VPS architecture

- Added [section 15](#15-vps-architecture-by-salem), Salem's "Uminion VPS Architecture README". Salem's wording is unchanged; it was only formatted as Markdown. The one exception is a clearly labelled note from Claude under the rebuild sequence that points to warning #3. A table-of-contents link was added, and later contributors now start at section 16.
- **Claude cross-checked section 15 against the repo.** Findings:
  - **Matches:** the WordPress mounts from `/root/private-includes`, the `memebox-sqlite-web` service, the `/app/data` volumes, and the `uminionnet` network all match [docker-compose.yml](docker-compose.yml). (Correction to something Claude said in chat on 2026-12-10: `memebox-sqlite-web` *is* in the repo's Compose file.)
  - **New risk:** WordPress files live in an anonymous volume, so a plain `docker compose down` loses WooCommerce/Astra files. Added warning #3 in 13.000 and Quest 41.
  - **Difference:** the repo's Compose file still has placeholder values (`secret001`–`secret004`), while section 15 says it should use `${VARIABLE}` references. So the server's copy has uncommitted edits, which the deploy script stashes and reapplies on every deploy. Added to Quest 27.
  - **Difference:** section 15 calls `uhub-api/data/database.sqlite` live data. But the uHub API reads the `uminionclassicv001_uhub_data` volume at `/app/data`, and the image doesn't copy that working-tree file. It's also tracked in git, as is `pantry-api/data/database.sqlite`, despite `.gitignore`. Added to Quest 21.
  - **To confirm:** section 15 says "Astra is the intended active theme". The uHub front page lives in the **child** theme `astra-child`, so WordPress's `stylesheet` option should be `astra-child` and `template` should be `astra`. Added to Quest 19.
  - **Live bug:** with page001–page005 retired in nginx, every remaining `page001.uminion.com` link (UnionNews#14/UnionRadio#15 logos, default carousel cart links) now points to a retired address. Added to Quest 15.
- **Other Quests updated:** 4 (nginx config location), 5 (nginx caching lives in `/etc/nginx/sites-available/uminion`), 20 (the recovery backup set as the template for automatic backups) and 36 (port 4002 reachable directly by IP).
- Documentation only. Undo by deleting section 15, its table-of-contents line, warning #3, Quest 41 and the Quest notes marked "(section 15)".

### 13.008 (2026-12-11): Quest 39 (part 1): preview-only lag tracker built

**Why:** Salem wants to watch the lag live and bend it down. Every later lag fix gets measured with this tool. The guide is [Lag tracker (local preview only, Quest 39)](#lag-tracker-local-preview-only-quest-39).

**What changed:**

| File | Change |
|---|---|
| [uhub-api/server/lag-trace.ts](uhub-api/server/lag-trace.ts) (new) | Server tracker and the `/api/dev/lag-trace` endpoint. Does nothing unless `UMINION_LAGTRACE=1`. |
| [uhub-api/server/index.ts](uhub-api/server/index.ts) | One import and one `installLagTrace(app)` call right after `express()`. |
| [uhub-api/server/db.ts](uhub-api/server/db.ts), [meme-db.ts](uhub-api/server/meme-db.ts) | The Kysely `log` option goes through `kyselyLogOption()`. With the variable unset it returns exactly the previous values (`['query', 'error']` and none), so production logging is unchanged. |
| [local-preview/lag-trace/lag-trace.js](local-preview/lag-trace/lag-trace.js) (new) | Browser tracker and on-screen meter. |
| [local-preview/mu-plugins/uminion-lag-trace.php](local-preview/mu-plugins/uminion-lag-trace.php) (new) | Loads the tracker with `?lagtrace=1`. |
| [local-preview/lag-watch.mjs](local-preview/lag-watch.mjs) (new) | Live reader and ranked report. |
| [docker-compose.preview.yml](docker-compose.preview.yml), [Dockerfile.preview](Dockerfile.preview) | Preview-only switches, log bind mount, and copying the plugin and script. |
| [.gitignore](.gitignore) | Ignores `local-preview/lag-trace-logs/`. |

The production [Dockerfile](Dockerfile) and [docker-compose.yml](docker-compose.yml) are **unchanged**. No frontend bundle change and no database change. The tracked `uhub-api/dist/` was not rebuilt: both Docker images compile the API from source (`npm run build`), so it doesn't affect what ships.

**Verification (local preview):**
- `/api/dev/lag-trace/status` reports enabled.
- Without `?lagtrace=1` the page contains no tracker. With it, the script is added and the cookie is set.
- A 25-second hidden Edge test run produced 167 browser events plus server events, and the report printed correctly.
- `tsc` builds inside the preview image. Local `tsc` shows only the known missing local packages (`sanitize-html`, `sharp`).

**First smoke-test numbers** (headless Edge, near-empty preview data; not the official baseline, which comes from the live session with Salem):

| | First visit (load #1) | After the forced reload (load #2) |
|---|---|---|
| First paint | 1.7 s | 0.5 s |
| uHub shown | 2.2 s | 0.6 s |
| MemeBox shown | 5.6 s | 3.6 s |
| Requests / data | 63 / 4.4 MB | 73 / 2.9 MB |
| Freezes | 3, worst 292 ms | none |
| Peak requests waiting | 16 | 15 |

- **The forced reload is visible:** the first visit is left after 8.5 s and reloaded (Quest 1).
- **Images:** `defaultUminionUbadge.png` alone is 1.1 MB. (**Correction, 13.010:** the `/StoreProductsAndImagery` and `/includes` timings here were preview artifacts. Those folders didn't exist in the preview, so each "image" was a WordPress redirect plus error page.)
- **API froze for up to 483 ms** right after startup.

**How to undo:** delete the four new files and `local-preview/lag-trace-logs/`. Revert the small edits in `index.ts`, `db.ts`, `meme-db.ts`, `docker-compose.preview.yml`, `Dockerfile.preview` and `.gitignore`, then relaunch the preview.

**Session 1 with Salem (about 4 minutes of clicking in VS Code's Simple Browser):**
- 2 page loads; the second was the forced reload (Quest 1).
- After the reload: 26 freezes totalling 2.8 s during interaction, with frames per second dropping as low as 7.
- 45 Socket.IO long-poll requests. The uHub build forces `transports: ['polling']` in production, so chat never uses a live WebSocket and permanently ties up a browser request slot (new lag culprit).
- 9 repeated loads of each MemeBox feed, and 32 store-product requests. (The 44 store "PNGs" were missing-file error pages in the preview; see 13.010.)
- The API froze for up to 924 ms in the first 15 s after it started.

The freezes couldn't yet be matched to their cause. So the tracker now also records **clicks** and **slow frames with the responsible script**, and the report shows both. The raw log is kept locally as `local-preview/lag-trace-logs/session-1-salem-2026-12-11.jsonl`.

**Still to do for Quest 39:** a second short session with the upgraded tracker, then saving the ranked "lag culprits" baseline.

### 13.010 (2026-12-11): Production data copy loaded into the LOCAL preview (development only, never committed)

**Why:** with the preview's nearly empty database, the biggest lag sources didn't show up. Salem provided a production data copy **for development only**, with the rule that none of it may end up in git or affect production.

**Where it went:** only into the preview's Docker volumes on Salem's PC. **Nothing was copied into the repository folder**, so `git status` shows none of it and a push can't include it. The source folder stays outside the repo (in Salem's Documents). All 10 SHA256 checksums were verified before loading.

| Data | Loaded into (preview only) |
|---|---|
| `uhub-database.sqlite`, `memebox.sqlite` | volume `uminion-preview_preview_uhub_data` as `database.sqlite`, `memebox.sqlite` |
| `uhub-media.tar.gz` (215 UnionNews#14 images) | same volume, `broadcast-images/` |
| `pantry.sqlite` | volume `uminion-preview_preview_pantry_data` as `database.sqlite` |
| Store imagery (93 files, 2.0 GB), `uploads` (52), `uploadsSecondary` (empty), `URTesting001` (75) | volume `uminion-preview_preview_wordpress_files`, at the same paths production mounts them |
| `uminiondb.sql` (WordPress/WooCommerce MySQL) | **Not loaded.** The uHub front page doesn't use it, and loading it would replace the preview's WordPress setup (theme, plugins) for little lag value. |

**Checked:** 81 MemeBox posts, 85 images, 3 comments, 214 UnionNews#14 records and 5,705 pantries, matching README sections 14–15. Also 22 users and 443 products.

**Still missing in the preview:** the `/includes/*.png` images. They live only in the server's private folder (`/root/private-includes/includes`), which wasn't part of this copy.

**Big first finding:** `GET /api/memes/posts/viral` returns **26.8 MB and takes about 10 s**, because old MemeBox images are stored as base64 text inside the database (Quests 2 and 8). `/user-submitted` returns 0.67 MB.

**Before loading,** the preview's own test data was saved to volumes `uminion-preview-backup_uhub_data_before_proddata` and `uminion-preview-backup_pantry_data_before_proddata`.

**How to remove it after the lag work (restore the preview's test data):**

```powershell
docker compose -f docker-compose.preview.yml stop uhub-api pantry-api wordpress
docker run --rm -v uminion-preview-backup_uhub_data_before_proddata:/from:ro -v uminion-preview_preview_uhub_data:/to alpine sh -c "rm -rf /to/* && cp -a /from/. /to/"
docker run --rm -v uminion-preview-backup_pantry_data_before_proddata:/from:ro -v uminion-preview_preview_pantry_data:/to alpine sh -c "rm -rf /to/* && cp -a /from/. /to/"
docker run --rm -v uminion-preview_preview_wordpress_files:/w alpine rm -rf /w/StoreProductsAndImagery /w/uploads /w/uploadsSecondary /w/URTesting001
docker compose -f docker-compose.preview.yml up -d --wait
```

Then delete the two backup volumes with `docker volume rm` (exact names only, never `prune`), and archive or delete `local-preview/lag-trace-logs/` (ignored by git).

### 13.011 (2026-12-12): Quest 39 done: lag baseline with production data (session 2)

**Session:** Salem used the preview with production data for about 16 minutes in VS Code's Simple Browser: logged in, uploaded an image to the MemeBox, posted in chat, and clicked through stores, UnionNews#14 and more. The raw log is kept locally as `local-preview/lag-trace-logs/session-2-salem-2026-12-12.jsonl` (ignored by git).

**Headline numbers (page load #3):**

| Measure | Value |
|---|---|
| First paint / uHub shown / MemeBox shown | 6.2 s / 6.8 s / 10.2 s |
| Everything loaded | **489 s** |
| Requests / data downloaded | 1,468 / **780 MB** |
| Page freezes | 1,642, totalling **400 s**; worst **32 s** |
| Frames per second | down to **1** |
| Requests waiting at once | up to **91** |
| API frozen (event loop) | worst **57.7 s**; 202 of 417 two-second windows had a freeze over 100 ms |

**Ranked lag culprits:**

| # | Culprit | Evidence | Fix (quest) |
|---|---|---|---|
| 1 | **Giant images in `/StoreProductsAndImagery`** | `TapestryVersion001.png` is **378 MB** and loaded 3 times. About 40 `UminionLogo…Classic.png` files are **~40 MB each**. 31 requests = **1.5 GB**. Decoding them caused most of the 168 s of "style/layout/paint" freezes. Used by the legacy front page (`initialImage…` carousels and the placard rotations in [front-page.php](wp-content/themes/astra-child/front-page.php)). | **Quest 44** (new) |
| 2 | **All ~440 store product images load at once, 2–4 times each** | 923 `/api/uploads/*` requests (436 distinct files, mostly CSS backgrounds), averaging about 11 s each. | Quests 3, 10 |
| 3 | **MemeBox** | `/api/memes/posts/viral` returns 26.8 MB and took up to **113 s** on the server. One image query per post (93 times, 25.6 s total). 103 comment requests averaging 18 s. One meme upload is a **68.7 MB** PNG. `POST /api/memes/posts` took 46 s. | Quests 2, 8, 9 |
| 4 | **Legacy front-page timers** | One legacy `setInterval` caused a single **14.8 s** render (placard rotations swapping ~40 MB PNGs every 3–9 s). | Quests 14, 44 |
| 5 | **Whole-hub redraws** | React's scheduler (`MessagePort.onmessage`) 42 s; hub click handler 28 s; store "Add to cart" timer code 16 s; animation-event handlers 3 s. | Quest 13 |
| 6 | **API frozen while serving** | Huge JSON responses and synchronous SQLite reads of base64 images block the whole Node process. | Quests 7, 8 |
| 7 | **Chat polling** | 223 Socket.IO polling requests. | Quest 42 |
| 8 | **Forced reload** | Page load #3 was a reload. | Quest 1 |

**Side effects seen:**
- **Pantry didn't show.** The browser cancelled `/pantry-api/api/pantries` (AbortError) because the connection was jammed by the giant downloads. The endpoint itself is fine: 1.6 MB, 5,705 pantries, 0.7 s when tested alone.
- The `/includes/*.png` images are still missing in the preview (13.010).

**Tracker's own cost:** about 10 s of the 400 s (meter, frame counter, DOM count every 2 s). Small, but it can be trimmed. One 31 s freeze is attributed to the tracker's observer callback only because that callback ran in the same frame as an image decode.

**Quest 39 is done:** the tracker works, production never loads it, and this baseline is the "before" measurement for every lag fix.

### 13.012 (2026-12-12): Quest 44: small WebP web versions of the store images (batch L1)

**Why:** culprit #1 in 13.011. The front page loaded print-resolution originals from `/StoreProductsAndImagery`: a 378 MB tapestry and about 40 logos of ~40 MB each, about 1.5 GB per visit.

**What changed:**

| File | Change |
|---|---|
| [scripts/make-web-pictures.cjs](scripts/make-web-pictures.cjs) (new) | Reusable converter: reads a folder of originals (never changes them) and writes `<name>.webp` (max 1600 px wide, quality 80) plus `originals.json` (web name → original URL). Re-runnable; skips images already converted. When two originals share a name (`A.png` and `A.JPG`), the `.png` keeps `A.webp` and the other becomes `A-jpg.webp`. |
| [includesUserPictures/](includesUserPictures) (new, **committed to git**) | The web versions of all store images, plus `originals.json`. Served at `/includesUserPictures/…`. Kept outside `includes/` because production covers `/includes` with the private server folder. |
| [Dockerfile](Dockerfile), [Dockerfile.preview](Dockerfile.preview) | One `COPY ./includesUserPictures …` line each, the same way the emojis ship. |
| [front-page.php](wp-content/themes/astra-child/front-page.php) | All 90 `/StoreProductsAndImagery/*.png` references (48 images: banners, legacy carousels, the 20 placards and their rotation lists) now use `/includesUserPictures/*.webp`. The 12 `<img>` tags also carry `data-original="/StoreProductsAndImagery/…png"`, and the existing click-to-zoom shows **the real original** (`img.dataset.original`). That's Salem's rule: shown small, original on click. |
| [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx) | The 3 UnionNews#14 extra images used dead `https://page001.uminion.com/StoreProductsAndImagery/*.png` links and now use `/includesUserPictures/*.webp` (also part of Quest 15). |
| [init-data.cjs](uhub-api/scripts/init-data.cjs) | The 4 default carousel images use the web versions. A **one-time database update** (marker `web-pictures-v1`) changes saved `image_url` values in `UhubManagedCarouselItems` and `MainHubUpgradeV001ForBroadcasts` that still point at `/StoreProductsAndImagery/<name>.png` (including the `page001` host) to `/includesUserPictures/<name>.webp`. In the production copy that's 6 carousel rows and 1 broadcast row. Nothing is deleted. |
| [includes/uhub/dist](includes/uhub/dist) | Rebuilt. |

**Production:** nothing has to be done on the VPS. The web versions ship with the push, and the database update runs when the uHub API starts. **The originals stay untouched** in `/root/private-includes/StoreProductsAndImagery`, so click-to-original keeps working.

**How to undo:**
- Revert this change's commit.
- If the database update already ran, set the rows back with `UPDATE UhubManagedCarouselItems SET image_url = REPLACE(REPLACE(image_url, '/includesUserPictures/', '/StoreProductsAndImagery/'), '.webp', '.png') WHERE image_url LIKE '/includesUserPictures/%';` (the same for `MainHubUpgradeV001ForBroadcasts`), and delete the `web-pictures-v1` row from `UhubCarouselDefaultsImported`.

### 13.013 (2026-12-12): Quest 1: forced first-visit reload removed (batch L1)

**Why:** `scheduleFirstLoadRefresh()` in [main.tsx](includes/uhub/src/main.tsx) reloaded the whole page 6 s after a tab's first visit, so every first visit downloaded everything twice. Both lag sessions recorded it (13.008, 13.011).

**What changed:**
- **[main.tsx](includes/uhub/src/main.tsx):** the function and its call were removed, with a comment left in their place explaining what was there.
- **[uhub-api/tests/startup-refresh.test.mjs](uhub-api/tests/startup-refresh.test.mjs):** a new active test checks the reload stays gone. The original tests are **kept in the file, marked OUT OF DATE** and no longer running, per Salem's rule: mark it out of date, don't delete.
- **README section 9** ("Saved image collections and startup refresh"): the two reload paragraphs are **struck through and labelled "Out of date"**.
- `includes/uhub/dist` rebuilt (shared with 13.012).

**Verification:** the new test passes. The rebuilt bundle no longer contains `first-load-refresh`.

**Batch L1 measured result (13.012 + 13.013 together, local preview with production data, 2026-12-12):** checked by Claude with a
scripted 2-minute session (`node local-preview/lag-autoclick.mjs 120`: hidden Edge, scrolls the page, clicks a zoomable banner,
then clicks 22 uHub buttons). Before = 13.011 (Salem's 16-minute session).

| Measure | Before (13.011) | After (L1) |
|---|---|---|
| Page loads | 3 (one was the forced reload) | **1** (no reload) |
| Data downloaded | 780 MB | **43.8 MB** (26.2 MB of it is the MemeBox feed, Quest 2) |
| Store pictures | 31 requests, about 1.5 GB | 14 requests, **1.8 MB** |
| Worst page freeze | 32 s | **2.3 s** |
| Everything loaded | 489 s | **10.3 s** |
| Pantry list | cancelled (network jammed) | **loads** (1.6 MB) |
| Click-to-original | n/a | Banner shows `/includesUserPictures/Banner001.webp`; clicking opens `/StoreProductsAndImagery/Banner001.png` |

The served page has no `src="/StoreProductsAndImagery…"` left, the API log shows "Web pictures: 7 saved image link(s) moved", and the 93
originals (2,021 MB) became 13.8 MB of web versions.

**Still laggy (next batches):** the MemeBox viral feed (26.2 MB, 35.6 s on the server; Quests 2 + 8), 82 comment requests (Quest 2),
uHub redraws (`MessagePort.onmessage` and the hub click handler, worst frames about 2–2.8 s; Quest 13), Socket.IO polling (29 polls; Quest 42),
the per-post image query (32 times, 3.8 s; Quest 7), and the API event loop still freezing up to 7.2 s while serving the feed.

**How to undo:** revert this change's commit (restores the function, the old tests and the README paragraphs), then rebuild `includes/uhub`.

### 13.014 (2026-12-12): Lag session 3 (after batch L1): findings, Quests 46 and 47

Documentation only. Salem used the preview (logged in, stores, UnionNews#14, chat, MemeBoxes 2–6, 10,000-button scroll) for about 7 minutes after batch L1.

| Measure | 13.011 (before L1) | Session 3 (after L1) |
|---|---|---|
| Data downloaded | 780 MB | 312 MB, of which **236 MB is the MemeBox feed** (9 × 26.2 MB) |
| Worst page freeze | 32 s | 4.6 s |
| Page loads | 3 | 1 |
| API worst freeze | 57.7 s | 29.8 s (while building the MemeBox feed) |

**Findings:**
- **MemeBox (Quests 2, 8, 7):** MemeBox 1 and MemeBoxes 2–6 each fetch the whole feed and then one `/comments` request per post: 9 feed downloads,
  498 comment requests, and 191 per-post image queries (33.5 s) on the server. Until the feed arrives the MemeBox shows "No posts available".
- **Store pictures in the preview (new Quest 47):** the production data copy didn't include the uHub `uploads/` folder, so all 440 product images 404 in
  the preview ("Retry" boxes, empty squares in the Union Store column). Production has them. The 30 s image timeout can still show "Retry" in production
  when the network is jammed (Quest 3).
- **10,000-button scroll (new Quest 46):** every page scrolled past redraws the whole hub; 230–436 ms frames while scrolling.
- Also seen: legacy placard ads re-downloaded 25 times (Quest 14), 60 chat polls (Quest 42), a 70 MB meme PNG (Quest 45).

**Undo:** delete this entry, Quests 46 and 47, and the "Session 3" notes in the Quests file.

### 13.015 (2026-12-12): Quest 50 part 1: pictures off the private server folder; tapestry retired; UnionRadio paused; Quests 48–50

**Why:** Salem's go-ahead of 2026-12-12 (message 6). Production served `includes/WYSad001.png` at **59.7 MB** and `includes/Uminionad001.png` at
**38.4 MB** (checked on uminion.com); the uHub's top carousel re-requested them (245 times across the lag sessions).

**What changed:**

| File | Change |
|---|---|
| [includesUserPictures/](includesUserPictures) | +34 small WebP copies of the `/includes` pictures (199 MB → 23.2 MB; the two ads are now 330 KB and 148 KB). The 12 UnionRadio GIFs became animated WebP (only a little smaller, but UnionRadio is paused). The retired tapestry's two WebP files were removed. |
| [make-web-pictures.cjs](scripts/make-web-pictures.cjs) | Animated GIFs stay animated. |
| [make-original-pictures.cjs](scripts/make-original-pictures.cjs) (new) | Fills the originals store (`DATA_DIRECTORY/originals/<folder>/`): PNG/GIF as lossless WebP with **every pixel compared to the original** (if anything differs, the original file is kept unchanged), JPG copied unchanged, retired names skipped, `catalog.json` written. |
| [front-page.php](wp-content/themes/astra-child/front-page.php) | 42 `/includes/*.png|gif` links → `/includesUserPictures/*.webp`. Click-to-original now tries the originals store (catalog) first, then the old location (`data-original`), so it works before and after the store is filled. The tapestry placards show the T-shirt; the two tapestry buy buttons are hidden. A **UnionRadio pause switch** (`window.UNIONRADIO_PAUSED = true`, at the top of `<head>`) blocks the legacy upload forms/record buttons/upload endpoints, answers the schedule endpoints with empty lists, and stops legacy page audio/video from playing (media inside the uHub and MemeBox are not affected). |
| [MainUhubFeatureV001ForMyProfileModal.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx) | `UNION_RADIO_PAUSED = true`: the UnionRadio#15 view shows a "paused while we upgrade it" notice instead of the player. The tapestry extra image → T-shirt. |
| [init-data.cjs](uhub-api/scripts/init-data.cjs) | Default carousel: T-shirt instead of the tapestry. One-time update `web-pictures-v2-includes-tapestry` (saved `/includes/*` links → WebP, tapestry → T-shirt). New table `UhubPictureOriginals`, filled from `originals/catalog.json` on every start. |
| [index.ts](uhub-api/server/index.ts) | `/data/originals` served with 30-day browser caching. |
| Quests file | Quests 48 (UnionRadio overhaul, paused), 49 (first security quest: `db.Conn.Ver01.php` stays in the private folder until then), 50 (this). |

**To turn UnionRadio back on (Quest 48):** set `window.UNIONRADIO_PAUSED = false` in front-page.php and `UNION_RADIO_PAUSED = false` in the hub file, rebuild `includes/uhub`.

**Salem's VPS step after pushing (fills the originals store from the private folder; reads it only, changes nothing there):**
1. Check the names: `docker volume ls | grep uhub_data` (expect `uminionclassicv001_uhub_data`) and `docker images | grep uhub-api` (the built API image).
2. From the repo checkout on the VPS, run once per folder (replace `<uhub-api image>` with the name from step 1):
   ```
   docker run --rm --name uminion-originals --cpus 1 -e NODE_PATH=/app/node_modules \
     -v /root/private-includes/StoreProductsAndImagery:/src:ro -v uminionclassicv001_uhub_data:/app/data -v "$PWD/scripts:/scripts:ro" \
     <uhub-api image> node /scripts/make-original-pictures.cjs /src /app/data StoreProductsAndImagery TapestryVersion001
   docker run --rm --name uminion-originals --cpus 1 -e NODE_PATH=/app/node_modules \
     -v /root/private-includes/includes:/src:ro -v uminionclassicv001_uhub_data:/app/data -v "$PWD/scripts:/scripts:ro" \
     <uhub-api image> node /scripts/make-original-pictures.cjs /src /app/data includes
   ```
   (It only picks up picture files; the PHP files, `db.Conn.Ver01.php` included, are never read or copied.) **It takes hours** (each 40 MB logo is
   converted and then checked pixel by pixel, about 3–4 minutes). `--cpus 1` keeps the live site responsive; run it at a quiet time. To stop it:
   `docker stop uminion-originals` (re-running continues where it stopped). Run only one at a time. Until it finishes, clicks use the old location.
3. `docker compose restart uhub-api` (imports the catalog), then click a banner and a placard on uminion.com: the zoom should load from `/data/originals/…`.
4. Only after that, Salem may delete the pictures from `/root/private-includes` (`StoreProductsAndImagery/` and the `.png/.gif/.jpg` files in the private `includes/`). Keep the PHP files and `db.Conn.Ver01.php` (Quests 48, 49).

**Pictures to refresh later ("update with a fresher look"):** none are required. Every original fits the store. The tapestry (20,450 px, too big for WebP) is retired.

**Undo:** revert the commit (restores links, tapestry, UnionRadio). The originals store and the catalog table can stay (unused) or be deleted from the volume.

### 13.016 (2026-12-12): Quests 2 + 8: MemeBox feed in small batches; pictures moved out of the database

**Before (13.014):** each MemeBox downloaded 26.2 MB (all pictures as base64 text) in 35–96 s, then one comments request per post (498 in one visit).

**What changed:**
- **[init-data.cjs](uhub-api/scripts/init-data.cjs), one-time `meme-pictures-to-files-v1`:** writes a full backup to `DATA_DIRECTORY/backups/memebox.before-quest8-<time>.sqlite`,
  then moves every base64 picture (posts and comments) into `uploads/memes/<uuid>.<ext>` and keeps only the address. Preview: **86 pictures moved**.
- **[memes.ts](uhub-api/server/memes.ts):** `/viral` and `/user-submitted` return **10 posts** by default (max 20; `?exclude=` for the next batch), read with
  one query each for pictures, authors, favourites and comment counts (was one per post). Pictures come as WebP (`images`) plus `original_images`.
  Comment votes are read in one query. New comment pictures are saved as files. Deleting a post also deletes its WebP copies.
- **[TheMemeBoxImplementation001.jsx](includes/uhub/src/features/profile/TheMemeBoxImplementation001.jsx):** loads one batch (only the user feed for user-submitted
  MemeBoxes); comments load when the comments panel opens (the count shows until then); when every post was shown it fetches a different batch;
  the zoom view and comment pictures open the originals. MemeBoxes 2–6 still load only when opened (they already did).
- **Measured in the preview:** `/api/memes/posts/viral?limit=10` = **3.9 KB in 0.3 s** (was 26.2 MB, 35–96 s).

**Undo:** revert the commit, then stop the API and copy the backup over `memebox.sqlite` (the moved picture files can stay).

### 13.017 (2026-12-12): Quests 3 + 10 + 45: product photos load when needed, as small WebP copies

- **[picture-assets.ts](uhub-api/server/picture-assets.ts) (new):** WebP copies for every uploaded picture (see "Uploads and pictures" in section 5), made after uploads and once for older uploads at start-up; uploads served with 7-day caching.
- **[ProductQueuedImage.tsx](includes/uhub/src/components/ProductQueuedImage.tsx):** shows the WebP copy, starts loading only when the thumbnail is within 400 px of the screen, retries once by itself, gives up only after 90 s (was 30 s), and clicking opens the original.
- **Hub:** the bulk preloads of every store product picture were removed; 5 product `<img>` tags and 2 background pictures use the WebP copy.
- **Quest 47 is still open:** the uHub `uploads/` folder (440 product photos) wasn't among the folders received, so in the preview the product photos still 404. Production has them.

**Undo:** revert the commit; the `uploads/pictureAssets/` folder can be deleted.

### 13.018 (2026-12-12): Quest 46: scrolling the 10,000 buttons no longer redraws the whole hub

The scroll position goes into a tiny store; only the 16-button grid (`CustomButtonGridHost`) redraws while scrolling, and the hub learns the page 200 ms after scrolling stops. Every button still uses the same click code.
**Undo:** revert the commit.

### 13.019 (2026-12-12): Quests 14 + 42: no repeat picture downloads; chat may use a live WebSocket

- [apache-uhub-proxy.conf](apache-uhub-proxy.conf): `/includesUserPictures/`, `/EmojisForUminionWebsite/`, `/defaultUminionUassets/` get `Cache-Control: public, max-age=604800` (7 days), so placard and carousel rotations stop re-downloading. Both Dockerfiles enable Apache `headers`.
- Chat (hub + chat modal): `transports: ['polling', 'websocket']`. It starts with polling and upgrades to a WebSocket when the server path allows, instead of polling forever. If nginx doesn't pass WebSocket upgrades, it simply stays on polling (Quest 42 follow-up).
**Undo:** revert the commit.

### 13.020 (2026-12-12): Quests 6 + 7 + 9: lighter server

- **Quest 6:** the main database logs errors only (was every query).
- **Quest 7:** both SQLite connections use WAL, `synchronous = NORMAL` and a 5 s busy wait; index `idx_messages_room_timestamp` for chat.
- **Quest 9:** general uploads go to temporary files instead of memory (`useTempFiles`); every route already saves them with `file.mv()`.
**Undo:** revert the commit (WAL files merge back automatically).

### 13.021 (2026-12-12): `/data` serves only picture folders (security fix found during the lag work)

While building the originals store, Claude found that `/data` served the whole uHub data folder. It now serves only `broadcast-images`, `profile-images`, `uploads` and `originals`; everything else under `/data` answers 404.
**After the push, Salem checks:** a UnionNews#14 picture still loads, and `/data/` followed by anything that isn't one of those four folders answers 404. Then remove warning #4 in 13.000.
**Undo:** revert the commit (not recommended).

### 13.022 (2026-12-12): Quests file: Quest 47 moved to the stores part; new security Quest 51

- **Quest 47** (bring in the uHub `uploads/` folder with the 440 store product photos) moved from Part 1 (lag) to Part 2, right after Quest 16 (WooCommerce), at Salem's request, so it isn't confused with the lag quests. It now carries a note on how to handle the pictures without bringing the lag back (README section 5 rules).
- **New Quest 51** (Part 4, right after Quest 49): the follow-up to 13.021. Check after the push, decide on follow-up for members, and add the extra layers (web-server rule, separate database folder, backups outside served folders). Notes that a firewall can't solve this one.
- Warning #4 in 13.000 now points to Quest 51.
- **Undo:** move the Quest 47 block back before Quest 2 and delete the Quest 51 block. Docs only.

### 13.023 (2026-12-12): Security part reordered; Quests 52, 53, 54 added (Salem)

- **Quest 51** is now the **top of security**: confirm the `/data` fix after the push, then decide on downloads before the fix, changing the sign-in secret, password changes and telling members. Its extra layers moved into their own quests.
- **New Quest 52:** recheck `/data` and find and close every other opening like it (served folders, public API answers, ports), plus a web-server rule refusing database and backup files.
- **New Quest 53:** move the databases into their own never-served folder in the volume.
- **Quest 49** now comes right after 51–53 (its "first security quest" line is struck through as out of date). **Quest 36 (firewall)** moved to the end of security.
- **New Quest 54** (right before security): all logs in one place, kept 7 days then deleted automatically, turned into analytics; first alert is chat falling back from WebSocket to polling, logged only when it happens.
- **Undo:** docs only; move the blocks back (51 after 49, 36 after 35) and delete 52, 53 and 54.

### 13.024 (2026-12-12): Final lag batch: stores load all at once, skeletons, every pantry pin at once, no picture queues

Salem's go-ahead (items A–J). Measured by Claude in the local preview with the production data copy (13.010), at Salem's 627 px window and on desktop.

| Measure | Before (session 4, Salem clicking) | After (scripted session, same preview) |
|---|---|---|
| Freezes | 1105, 248 s in total, worst 777 ms | 11–12, about 1.45 s in total, worst 242–274 ms, every one right after a click |
| Busy while idle | 95–100 % for about 4 min after the stores window | 0 ms in the idle windows |
| Chat requests (Socket.IO) | 55 long-polls | 3 (it upgrades to a WebSocket: verified) |
| Pantry list | 1.6 MB, fetched twice, 3 s wait, 50 pins every 3 s | 211 KB gzip, fetched once; first open 0.39 s, USA 0.20 s, Mexico 0.13 s, Canada 0.11 s, California 0.07 s |
| uHub opens | 3 s countdown | 1.5 s countdown; uHub on screen 1.3–2.4 s, MemeBox 3.0–4.1 s |

The two sessions aren't identical (one was Salem's clicking, the other a script), but both exercise the stores, pantry and idle time. Desktop, 40 random hub clicks: worst 281 ms (mostly "View product details").

- **Stores (A, H):** picture queues removed (README section 7). Store pages load every product at once, show skeletons while loading, and retry failed photos by themselves. All 31 store product lists load in the background 0.4 s after the store window opens; the next and previous pages' pictures preload. The Everything list no longer reshuffles 433 products on every redraw.
- **Skeletons (C):** [ProductSkeletons.tsx](includes/uhub/src/components/ProductSkeletons.tsx) (new) in the store pages, the right-hand store column and the Everything list; skeletons in World Feed and the MemeBox instead of "loading" text. "No products available" became "No products yet", shown only when a store really has none.
- **Pantry (B):** no 3 s wait, list fetched once and shared, gzip in [apache-pantry-proxy.conf](apache-pantry-proxy.conf), the 50-every-3-s reveal removed, pins drawn on one canvas so the whole USA appears at once. Pin clicks behave as before (no new popups).
- **Countdown (D):** [App.tsx](includes/uhub/src/App.tsx) counts 3-2-1 every 0.5 s (1.5 s in total).
- **Chat (E):** the `upgrade: false` line that kept production on polling is struck out in both chat files; checked in the preview (3 requests). **Production still needs the nginx WebSocket headers** (Quest 42).
- **Carousels (H):** the shared rotation timer and `flushSync` are gone; each carousel has its own timer and switches with `startTransition`. The bottom promo carousel is its own component.
- **Pictures:** carousel, cover, store badge and banner pictures use their WebP copies (`pictureAsset()`), original on click. New WebP files in [includes/uhub/public](includes/uhub/public): `UminionAnchor.webp` (521 → 64 KB), `defaultUminionUbadge.webp` (1083 → 21 KB), 13 emojis (41–393 KB → 4–12 KB each). `pictureAsset()` also maps `/data/uploads/...` (frontend and server). [front-page.php](wp-content/themes/astra-child/front-page.php): `loading="lazy" decoding="async"` on 47 legacy `<img>` tags.
- **Tests:** [product-images.test.mjs](uhub-api/tests/product-images.test.mjs) skips the 5 queue tests (struck out as out of date); [banner-actions.test.mjs](uhub-api/tests/banner-actions.test.mjs) checks the new carousel timers and that `flushSync` is gone; small stub fixes in `mobile-dashboard`, `meme-database` and `meme-media` tests (left over from 13.016). Passing: product-images 4 (5 skipped), banner-actions 14, mobile-dashboard 14, broadcast-carousel 8, photo-library-lifecycle 1, meme-media 5, meme-database 6 (in a container). Failing for environment reasons only: `startup-api` (local `sanitize-html` missing), `user-photos` and `testing01-migration` (local `sharp` / container `ffmpeg-static` missing).
- **Slow pictures to replace in production (G, over 0.33 s in session 4):** listed in Quest 5's "Slow pictures" note.
- **Still open (not counted done):** the first page-layout frame of the WordPress page (774 ms); "View product details" clicks up to about 0.28 s (Quest 13); one 1.3 MB bundle (Quest 12); product photos can't be measured until Quest 47; API compression for the rest of the API (new security Quest 55).

**Undo:** revert the commit. Delete the new `.webp` files in `includes/uhub/public` and `includes/uhub/dist` (`UminionAnchor.webp`, `defaultUminionUassets/defaultUminionUbadge.webp`, `EmojisForUminionWebsite/*.webp`) and `ProductSkeletons.tsx`. Rebuild `dist/`.

### 13.025 (2026-12-12): Standalone pantry bundle rebuilt; Optional Extras part (Quests 56–58); emoji cache reminder

- `includes/pantry-finder/dist/pantry-finder.js` rebuilt, so the standalone pantry page (shipped by the Dockerfile) carries the 13.024 pantry changes too. The uHub bundle (`includes/uhub/dist`) was already rebuilt in 13.024.
- Quests file: new **Part 5: Optional Extras** after security (the very last quest became Part 6): Quest 56 (decide whether to replace `sanitize-html`, `sharp`, `ffmpeg-static` for a matching developer/production setup), Quest 57 (read up on development environments for contributors), and under **Efficiency Upgrades** Quest 58 (replace the slow pictures). Quest 5 got an emoji cache reminder.
- **Undo:** `git checkout` the old `pantry-finder.js`; delete Part 5 and the emoji note from the Quests file. Docs otherwise.

### 13.026 (2026-12-12): Lag session 5 (Salem clicking) and the fixes it led to

**Session 5** (Salem, 627 px, about 3.8 min, production data copy): first paint 1.4 s, uHub 1.6 s, MemeBox 3.3 s; 225 small freezes, 19.5 s in total.
Where the time went:
- **Opening the stores window: 654 ms**, then "Previous"/"Next" 557 ms and 303 ms, and the page stayed about 10 % busy while the window was open, even without clicks. Causes: each of the 31 background store loads made 3–4 separate state updates (about 120 hub redraws), and the Everything list drew all 433 tiles at once.
- **Fast repeated clicks** ("Next Post" about 20 times, "›" about 25 times): about 70 ms per click, expected work for each click.
- **525 ms and 277 ms:** the window crossed 767 px wide, which switches uHub between its mobile and desktop layouts (resizing or zooming; rare for visitors).
- "Custom 5" 351 ms (Quest 13). Pantry: Find a Pantry 221 ms, USA 201 ms, Canada/Mexico 114–132 ms, states under 100 ms.
- 1,006 product-picture requests that fail only in the preview (photos missing, Quest 47); slow pictures otherwise as in Quest 58.

**Fixes:**
- Main hub: `prefetchAllStoreProducts()` loads all 31 store lists together and stores them in one update (in a transition); a store that fails falls back to the normal loader with its Retry message.
- Store page buttons (4) change pages with `startTransition`, so a click never waits for the whole page to draw.
- [EverythingProductsList.tsx](includes/uhub/src/features/profile/EverythingProductsList.tsx): first 40 tiles at once, the rest in steps of 60 in the background. The test now expects 40 on the first draw (old 80 struck out as out of date).

**After** (Claude's scripted session, same preview, run twice): stores window opens in **79–109 ms** (was 654), nothing slow while it stays open; whole session **9–11 freezes, 1.1–1.3 s in total, worst 0.20–0.25 s** (the Find a Pantry click). First paint 2.3 s on the confirming run (5.5 s on the first run, straight after the container restart).
Tests: product-images 4 pass (5 skipped), banner-actions 14, mobile-dashboard 14, broadcast-carousel 8. `dist/` rebuilt.

**Undo:** revert the commit and rebuild `dist/`.

### 13.027 (2026-12-12): Lag work called done for the birthday; Quest 59 (fast chat messages) added

- Salem agreed (2026-12-12) to call the lag work done for the birthday. Open lag quests keep their leftovers (Quests 3, 5, 10–14, 42, 50) as follow-ups.
- **New Quest 59** (top of the list, next after the push is checked): chat messages appear fast when a chat is opened, at least the newest 10 of that day first.
- **Undo:** docs only; delete the note and the Quest 59 block.

### 13.028 (2026-12-12): Quest 59: chat messages appear fast when a chat is opened

- **Why it was slow:** opening a chat waited for a login check, then opened a brand-new connection, then the server ran the midnight check, counted every message in the room and sent only the newest 3. And when a room had no messages yet that day, the spinner never stopped until someone posted.
- [MainUhubFeatureV001ForChatModal.tsx](includes/uhub/src/features/uminion/MainUhubFeatureV001ForChatModal.tsx): one connection per open chat window, no login check first, rooms switch on the same connection, each room's last messages remembered for the visit, skeleton rows while loading, "No messages yet today. Say hi!" for an empty room, and answers for a room already left are ignored.
- [chat.ts](uhub-api/server/chat.ts): `joinRoom` sends the newest 10 of today (`FIRST_MESSAGES`), asking the database for 11 to know whether "View More?" is needed (no more counting the whole room), and includes the room name.
- **Measured (preview, 627 px):** first open 0.14–0.33 s, reopen 0.04–0.09 s, empty room 0.12–0.14 s, switching rooms about 0.03 s.
- **Undo:** revert both files and rebuild `dist/`.

### 13.029 (2026-12-12): Quests 22, 23, 24: unused files deleted, debug patches removed, one login check

- **Quest 22:** deleted `MainHubUpgradeV001ForMyProfileModal.tsx`, `MainHubUpgradeV001ForSisterUnionRoutes.tsx`, `MyStoreView.tsx`, `MyStoreAddProductForm.tsx`, `MyStoreProductSection.tsx` (nothing imported them). `MainHubUpgradeV001ForChatModal.tsx` was only used by the first one; it's now unused but kept until Salem decides.
- **Quest 23:** removed `sanitizeStringRoute`, `patchMethodOn` and the Router prototype patching from [uhub-api/server/index.ts](uhub-api/server/index.ts), and the path-to-regexp parse patch and `installMountLogging` from [pantry-api/server/index.ts](pantry-api/server/index.ts). Every route uses a plain written path, so behaviour is unchanged; the pantry API's startup log is much shorter.
- **Quest 24:** [auth-middleware.ts](uhub-api/server/auth-middleware.ts) is the one login check and the one place that reads the sign-in secret (`JWT_SECRET`, `readTokenUser`). `index.ts` (its own copy removed), `memes.ts`, `auth.ts` and `chat.ts` use it. 401 answers now carry both `message` and `error` so every caller keeps working. Test stub added in `meme-database.test.mjs`.
- **Tests (container, with the server packages):** startup-api, meme-database, testing01-migration, meme-media, profile-editor and the rest pass. `deploy-vps` passes on Windows (the container has no `bash`/`git`); `user-photos` still needs `ffmpeg-static` in the container (unchanged).
- **Undo:** restore the five files from git; revert the three server files and the test.

### 13.030 (2026-12-12): Quest 5 (code side) cache headers; Quest 10 small favicons

- [picture-assets.ts](uhub-api/server/picture-assets.ts): WebP copies `public, max-age=31536000, immutable` (was 30 days). A copy never changes under its name.
- [index.ts](uhub-api/server/index.ts): `/data/broadcast-images/` 7 days (timestamped names). Profile pictures keep the default because they can be replaced.
- [apache-uhub-proxy.conf](apache-uhub-proxy.conf): `uhub.js` / `uhub.css` a year when loaded with `?ver=` (the front page always does, and every deploy changes it), otherwise `no-cache`; `/uhub/dist/chunks/` a year (13.032). Checked in the preview with `apachectl -t` and `curl -I`.
- **Quest 10:** `favicon.ico`, `favicon.svg`, `apple-touch-icon.png`, `android-chrome-192x192.png`, `android-chrome-512x512.png` in `includes/uhub/public` and `dist` were all the same 1.1 MB file. They're now real icons at their sizes (3 KB, 6 KB, 16 KB, 18 KB, 77 KB), made from the same picture with `sharp`.
- **Undo:** revert the three files; restore the old icons from git.

### 13.031 (2026-12-12): Quest 25 first step: the stores window has its own file

- The stores window (`QuadrantsModal`, ~1,070 lines) moved unchanged from the hub file to [QuadrantsModal.tsx](includes/uhub/src/features/profile/QuadrantsModal.tsx); `ALL_STORES` and the `Product` type to [stores-data.ts](includes/uhub/src/features/profile/stores-data.ts), imported by both. No new type errors. Two checks in `product-images.test.mjs` now read the new file.
- **Undo:** paste the block back into the hub file and revert the test.

### 13.032 (2026-12-12): Quest 12 (part): the map stack loads only when opened

- [vite.config.js](includes/uhub/vite.config.js): split chunks go to `dist/chunks/[name]-[hash].js`; all CSS stays in the one `uhub.css` (`cssCodeSplit: false`); `modulePreload: false`, so chunks are fetched relative to `uhub.js`.
- Hub: the Pantry finder and the UmiMatch location map load with `React.lazy` (a skeleton shows meanwhile). The Pantry part is fetched quietly ~6 s after the page settles, so opening Pantry stays instant.
- **Result:** `uhub.js` 1.29 MB → 0.91 MB (262 KB compressed); two chunks (156 KB and 227 KB) load only when needed. Pantry in the preview: first open 0.40 s, USA 0.30 s, Mexico 0.23 s, Canada 0.13 s, California 0.10 s.
- **Shipping:** `dist/chunks/` must be committed with `dist/` (the start-up script copies the whole folder). The deploy byte check still compares `uhub.js` only.
- **Undo:** revert `vite.config.js` and the two hub imports, rebuild `dist/`.

### 13.033 (2026-12-12): Quest 21 (part): `node_modules` no longer tracked

- `git rm -r --cached` on `includes/pantry-finder/node_modules`, `includes/uhub/node_modules`, `uhub-api/node_modules`, `pantry-api/node_modules` (42,038 files). The files stay on disk and `.gitignore` keeps them out. Docker builds ignore them and run `npm ci`; the GitHub check uses only Node's built-ins.
- **On the VPS:** pulling this removes the working-tree `node_modules` folders. That's fine; the images install their own.
- **Not done (needs Salem on the VPS first):** untracking `uhub-api/data/database.sqlite` and `pantry-api/data/database.sqlite` (see Quest 21).
- **Undo:** `git add -f` the folders back (not recommended).

### 13.034 (2026-12-12): Quests file: Salem's decisions after the push

- Quests 13 and 14 called done by Salem; 59, 22, 23, 24 done; 5, 12, 21, 25 partly done.
- Quests 20, 41, 19 moved to the top of **Part 5: Optional Extras** (20 first), and Quest 11 to its end.
- Quest 54 got a full list of what could be tracked across the site, plus the decisions Salem needs to make.
- **Undo:** docs only.

### 13.035 (2026-12-12): Production checks (read-only) for Quests 5 and 42

- `openssl s_client -alpn h2` shows production speaks **HTTP/2**; `uhub.js` and the pantry list come back **gzip**-compressed; `/includesUserPictures/` carries the 7-day cache; JSON API answers aren't compressed.
- A WebSocket handshake to `/socket.io/` answers **101 Switching Protocols**: the VPS nginx already passes chat WebSockets.
- **Undo:** docs only.

### 13.036 (2026-12-12): Quest 25 step 2 + Quest 12: Million-Pixel and Snake in their own files, loaded when opened

- [MillionPixelView.tsx](includes/uhub/src/features/profile/MillionPixelView.tsx): Million-Pixel#23 moved unchanged; the hub loads it with `React.lazy` (skeleton meanwhile). Still only open to user 1 until Quest 17.
- [SnakeGame.tsx](includes/uhub/src/features/profile/SnakeGame.tsx): the uHub Arcade Snake game (button 18, page 2 of the button grid) with all of its state. The hub keeps only the open/close switch (`isSnakeModalOpen`, `closeSnakeGame`). The game mounts only while open, so closing resets it as before, and its 150 ms tick no longer redraws the whole hub.
- **Checked in the preview:** Snake opens, starts, the snake moves (3 cells in 0.6 s) and closes. Million-Pixel builds and type-checks (it can't be opened anonymously). `uhub.js` 0.90 MB; tests pass.
- **Undo:** paste both back into the hub file, remove the two `React.lazy` lines, rebuild `dist/`.

### 13.037 (2026-12-12): Quest 18 moved to Optional Extras (Salem)

- Salem: "our code is working fine now with the bundles and i dont want this to mess it up." Quest 18 now sits in Part 5, before Quest 56.
- **Undo:** docs only.

### 13.038 (2026-12-12): Login/double-start fix, versioned site pictures, Admin Hub split, old files rechecked, quest moves

**1. The uHub started twice in production (broke Log In) — fixed.**
- **What Salem saw:** Log In failed before the form appeared; console: two `GET /api/auth/me 401` (one from `uhub.js?ver=…`, one from plain
  `uhub.js`), `Blocked aria-hidden… button.uhub-launcher-uhub`, and `NotFoundError: Failed to execute 'removeChild' on 'Node'`.
- **Cause (caused by 13.032, Quest 12):** the split-off chunks imported `../uhub.js` without `?ver=`. WordPress loads `uhub.js?ver=…`; to the
  browser those are two different files, so when the first chunk loaded (the Pantry warm-up ~6 s in) the whole uHub ran a second time. Two React apps
  on one mount fought over the page → `removeChild` errors, Log In broken, "launches twice".
- **Fix:**
  - [boot.ts](includes/uhub/src/boot.ts) is the new entry (`index.html` points at it): `uhub.js` is now only `import('./chunks/main-<hash>.js')`.
  - [vite.config.js](includes/uhub/vite.config.js): Vite's small loading helper gets its own chunk (`chunks/vite-loader-<hash>.js`), so no chunk
    imports `uhub.js` at all (checked in `dist/`).
  - [main.tsx](includes/uhub/src/main.tsx): a guard (`window.__UHUB_BOOTED__`) so the uHub can never start twice, even if the bundle is loaded twice.
  - [App.tsx](includes/uhub/src/App.tsx): `releaseLauncherFocus()` lets go of the footer launcher's focus before the hub dialog opens (the aria-hidden warning).
- **The other console lines are harmless:** `[Intervention] Images loaded lazily…` is the browser explaining `loading="lazy"`; `401` on
  `/api/auth/me` just means "not logged in" for a visitor.
- **Checked in the preview (Edge, scripted):** one `/api/auth/me`, `uhub.js` loaded once, the Pantry chunk loads at ~6 s **without** a second start, no
  exceptions, one launcher, Log In opens the password form.

**2. Site pictures get automatic version tags (Salem's option 2).**
- Every address to `/includesUserPictures/`, `/EmojisForUminionWebsite/`, `/defaultUminionUassets/` gets `?v=<fingerprint>`. Replace a picture under the
  same name and its address changes, so the 7-day cache (13.019) can never show the old one. Unchanged pictures keep their address and cache.
  - uHub: [vite.config.js](includes/uhub/vite.config.js) fingerprints each file's bytes at build time and adds `?v=` to complete addresses in the code;
    [picture-assets.ts](includes/uhub/src/lib/picture-assets.ts) `sitePicture()` / `pictureAsset()` add it to addresses that come from the database;
    [site-picture-versions.d.ts](includes/uhub/src/site-picture-versions.d.ts) declares the list. The default-cover comparison in the hub now ignores `?v=`.
  - Front page: [front-page.php](wp-content/themes/astra-child/front-page.php) rewrites those addresses as the page is sent (`ob_start`), with
    `?v=` from each file's date + size (the container copy keeps file dates).
- **Checked:** all 128 picture addresses in the served page and all 42–43 site pictures on screen in the uHub carry `?v=`; a tagged address answers 200 with the 7-day cache.

**3. Quest 25: Admin Hub split (Salem approved the Admin Hub only).** [AdminHub.tsx](includes/uhub/src/features/profile/AdminHub.tsx) = Admin Hub window
+ 30BKG editor + carousel editor, moved unchanged and loaded only when admin 1 opens it (15 KB chunk; main chunk 916 → 901 KB). Shared types/helpers →
[admin-hub-shared.ts](includes/uhub/src/features/profile/admin-hub-shared.ts). The "T" welcome button stays in the hub and is handed in (`welcomeButton`).
The carousel editor now mounts only while open (its upper/lower-left choice resets each time it opens). `banner-actions.test.mjs` reads both files.

**4. Old `MainHubUpgradeV001…` files rechecked, kept.** AddProductModal, FriendsView, ProductDetailModal, SettingsView, UserProfileModal, ChatModal:
no imports (whole repo), no dynamic/folder imports, none of their text in `dist/`. Each got a dated "RECHECKED 2026-12-12 … NO" comment naming the
file the site really uses. Not deleted (Salem).

**5. Quests file (Salem's moves):** 3 done; 5 + 11 → Part 2 (caching with WooCommerce); 50, 47, 10 → Optional Extras (10 last); 21 → Security (with
the VPS database findings); 54 → Optional Extras top 10; UnionRadio split 25 → 48; notes on 12 and 42; Quest 15 recount; Quest 16 ideas; Quest 17 goal in depth.

- **Tests:** banner-actions 14/14, broadcast-carousel 8/8, mobile-dashboard 14/14, product-images 4/4, meme-media 5/5, deploy-vps 10/10 and the rest pass
  on Windows except the known local gaps (startup-api: `sanitize-html`; user-photos: ffmpeg; testing01-migration: `sharp`; meme-database: a Windows
  file lock while deleting its temp folder). Type check: no new errors.
- **Undo:** (1) delete `src/boot.ts`, point `index.html` back at `/src/main.tsx`, remove `manualChunks` and the guard/`releaseLauncherFocus` — but then the
  double start returns; (2) remove the plugin + `define` in `vite.config.js`, `sitePicture` in `picture-assets.ts`, the `.d.ts`, and the `ob_start`
  block in `front-page.php`; (3) paste `AdminHub.tsx` and `admin-hub-shared.ts` back into the hub, drop the two `React.lazy` lines; (4) remove the six
  comments; rebuild `dist/` after any of these. Quests file: the copy before this change is reproducible from git.

### 13.039 (2026-12-12): Six old unused files deleted; Quest 42 done; preview-vs-production section; Quests 60–61

- **Deleted on 2026-12-12 (Salem's decision):** `profile/MainHubUpgradeV001ForAddProductModal.tsx`, `…ForFriendsView.tsx`, `…ForProductDetailModal.tsx`,
  `…ForSettingsView.tsx`, `…ForUserProfileModal.tsx` and `uminion/MainHubUpgradeV001ForChatModal.tsx`.
  **Why:** the 13.038 deep check found nothing connected to them: no file imported them (the old ChatModal imported the old UserProfileModal, nothing
  imported the ChatModal), no dynamic or folder-wide import could reach them, and none of their text was in the shipped bundle. They were early
  versions; the site uses the `MainUhubFeatureV001For…` files of the same names. The UserProfileModal was a mock-up with buttons that did nothing.
- **Effect:** the bundle's JavaScript is byte-identical; `uhub.css` lost a few styles only those files used; the type check lost two old errors from the
  old ChatModal and gained none.
- **Quest 42 done:** Salem tested chat on uminion.com after the 13.038 push and called it complete. Log In works, so **warning #5 is removed**.
- **README:** new section "Preview vs production: how they are kept apart" (in section 8, after the local preview), including how Quest 40's lock will work.
- **Quests file:** 42 ticked; new **Quest 60** (security, top 5: stop tracking the two repo-folder databases after a VPS backup); new **Quest 61**
  (Optional Extras: run the four locally failing tests the production way).
- **Undo:** `git checkout <commit before this change> -- <the six paths>` brings the files back (they are in git history); docs edits are plain text.

### 13.040 (2026-12-12): Quest 62 UmiMatch overhaul; Quests 12 + 25 ticked; preview-vs-production became section 16; Quest 63 (privacy policy)

**What changed and why (Salem: "We're gonna start with umiMatch now… lets make sure this is not part of the 4,500 code"):**

- **UmiMatch Settings never saved in production.** The form always sent `priority_image`, and the map read `lat`/`lng`; none of those columns existed in
  `UmiMatchProfiles`, so every save and every map load answered 500, and the page said nothing. [init-data.cjs](uhub-api/scripts/init-data.cjs) now adds
  `priority_image`, `area_lat`, `area_lng`, `adult_confirmed_at`, `terms_accepted_at` (profiles) and `read_at` (messages), plus two new tables,
  `UmiMatchBlocks` and `UmiMatchReports`, and four indexes. It runs on the next API start and is safe to run again; existing rows are kept.
- **UmiMatch has its own folder**, [includes/uhub/src/features/umimatch/](includes/uhub/src/features/umimatch/), loaded only when UmiMatch opens
  (3 chunks: window 19 KB, Settings 7 KB, map 156 KB). The old ~270-line `UmiMatchView` left the hub file (4,504 → 4,241 lines); the map file moved
  from `features/profile/` (git keeps its history). The main app chunk got 12.6 KB smaller.
- **Server rewritten** ([umimatch.ts](uhub-api/server/umimatch.ts), rules in [umimatch-rules.ts](uhub-api/server/umimatch-rules.ts)). The old version is in
  git (commit 6353d179). Quests 31, 32 and 33 are done by this, and the UmiMatch part of Quest 34. Full description: [section 17](#17-umimatch22-how-it-works).
- **Quests file:** Quest 62 added (ticked) before Quest 48; Quests 31–33 ticked; Quest 34 note; **Quests 12 and 25 ticked** (Salem: "if its considered
  ticked, just tick it"); new **Quest 63** (privacy policy, with the facts collected from the code) placed right before the firewall quest (36).
- **README:** "Preview vs production" moved out of section 8 into its own [section 16](#16-preview-vs-production-how-they-are-kept-apart) (Salem); section 8
  keeps a pointer. New [section 17](#17-umimatch22-how-it-works) (UmiMatch). Later contributors now start at section 18.
- **`uhub-api/dist` rebuilt.** It is only used by the tests on a PC (Docker builds its own copy, and `uhub-api/.dockerignore` leaves `dist` out). The committed
  copy was behind the source since earlier quests (it lacked `lag-trace.js` and `picture-assets.js`); now it matches.
- **Hub file deep dive** (Salem's item E; for later splits, each only with Salem's go-ahead). What the 4,241 lines are now:
  - ~260 lines of imports, social links, `ProductBox`, `UnionPoliticCandidates`;
  - `UnionRadioPlayer` + paused notice, ~300 lines (moves out in Quest 48);
  - `SitePageModal` + `useSitePage` (About / Terms / Welcome pages), ~150 lines: **safe to move, and can load when opened**;
  - `HomeModal` (the Profile "Home" window with the World Feed post box), ~185 lines: **safe to move, and can load when opened**;
  - the saved-image carousels (`ManagedProductCarousel`, `ManagedCoverImageSlot`, `RotatingUnionEventCard`, `AnchorRotator`, `BottomPromoCarousel`),
    ~250 lines: safe to move to one file for upkeep, but they show on every page load, so it doesn't make the page faster;
  - `BroadcastView` (the center view switcher), ~450 lines: movable for upkeep only (always on screen);
  - the main component `MainUhubFeatureV001ForMyProfileModal` itself, ~2,480 lines (state, the stores/products loading, Main Cart, mobile
    layout, the 10,000 buttons, the big layout). Splitting it needs care, one piece at a time.

**Checks:** API type check: no new errors (only the known missing `sharp`/`sanitize-html` on this PC). uHub type check: 26 errors before and after (all old).
Tests: umimatch 8/8 (new), banner-actions 14/14, mobile-dashboard 14/14, broadcast-carousel 8/8, product-images 4/4, meme-media 5/5, deploy-vps 10/10.
In the preview (production data copy): a 30-step API walk-through (sign-up gate, Settings save, city rounding, real/fake photo, first photo, remove photo,
city markers, Discover filters, message refused before a match, skip + undo, match, live message over Socket.IO, unread, block/report, admin-only reports)
and a headless browser check (sign-up gate, Settings save, map with city circles, Discover card with distance; no errors). Three throwaway test members
(`uumitestA…`, `uumitestB…`, `uumitestC…`) exist only in the local preview copy, which gets restored from its backup anyway.

**To undo:** restore the files from the commit before 13.040: `git checkout <commit> -- uhub-api/server/umimatch.ts uhub-api/server/index.ts
uhub-api/server/db-types.ts uhub-api/scripts/init-data.cjs includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx
includes/uhub/src/features/profile/UmiMatchLocationMap.tsx`, delete `includes/uhub/src/features/umimatch/`, `uhub-api/server/umimatch-rules.ts` and
`uhub-api/tests/umimatch.test.mjs`, then rebuild `includes/uhub` and redeploy. The added columns and tables can stay (nothing else reads them).

### 13.041 (2026-12-13): Hub file split; UmiMatch round 2; quest notes (Salem's items A–K)

**Hub split (Salem: "move them into their own place"):** the hub file went from 4,241 to ~2,300 lines. New folders `features/custom-buttons/`
(the 10,000 buttons: where, what, how they look; `additional-hard-coded-custom-button-pages.ts` moved there with `git mv`), `features/hub/`
(BroadcastView, carousels, site pages, Home window, candidates, social links, hub buttons), `features/unionradio/` and `hooks/useMobileViewport.ts`.
Code was moved as is; the button actions are the old `activateCustomButton` branches in `runCustomButton`. The Home window and the About/Terms window
now load when opened. Map: section 3 and section 4 "How the hub file is split". Tests that read the hub's code use `uhub-api/tests/hub-source.mjs`.

**Carousels lighter for crowds:** each carousel list (UnionNews#14, top-left, bottom-left, UnionSAM#20, cover, banner) is fetched once per page view and
shared (it was fetched by every carousel that showed it). The server keeps the lists in memory and sends `Cache-Control: public, max-age=60,
stale-while-revalidate=300`; any admin change empties that memory, and the Admin Hub always reads fresh (`cache: 'no-store'`). After an admin
saves, other visitors see it within about a minute.

**UmiMatch round 2 (section 17):** people who never signed up are deleted at every start (preview start removed 2 such rows); one-step Undo;
Supah-Interested (swipe up); swipe-only "It's a Match!" screen; full profile view; no read receipts; notifications asked after sign-up;
user-1-only Reports with archive / delete / removeUser / PermaBan, a moderation log and weekly packing; bans checked on every UmiMatch request.
New files: `UmiMatchProfileView.tsx`, `umimatch-notify.ts`, `uhub-api/server/client-address.ts`. `POST /reports/:id/reviewed` was replaced by
`POST /reports/:id/action`.

**Quests file:** Quest 16 (stores, Main Cart, ProductBox move with WooCommerce), Quests 28 + 29 moved after Quest 60 with Salem's login-lockout rules
(not built yet), Quest 20 (backups in Docker containers, new images need Salem's OK), Quest 62 notes, Quest 63 (UmiMatch never tracks location;
there is no privacy button among the 10,000: 9999 is Terms of Use & Service, 9998 About Us), new Quests 64 (hand-written CSS audit) and 65
(notifications with the site closed).

**Verified (local preview):** uHub type check 24 errors (was 26; the rest are older), API type check unchanged; tests umimatch 10/10,
banner-actions 14/14, mobile-dashboard 14/14, broadcast-carousel 8/8, product-images 4/4, meme-media 5/5, deploy-vps 10/10; a 25-step API run
through every new UmiMatch rule; phone-size and desktop browser runs (cards, profile, match swipes, chat, the 10,000 buttons pages 1, 2 and 715,
carousels without duplicate requests, Home window). Twenty throwaway accounts `UmiTester01`–`UmiTester20` were made **in the local preview only**
(details given to Salem directly, not written here); restoring the preview from its backup removes them.

**Known, not changed:** re-opening the collapsed MemeBox side in BroadcastView calls `renderTheMemeBox(broadcasts[...])` with an undefined
`broadcasts` (older than this change).

**To undo:** `git checkout <commit before 13.041> -- includes/uhub/src uhub-api/server uhub-api/scripts/init-data.cjs uhub-api/tests`, delete the
new folders `features/hub`, `features/custom-buttons`, `features/unionradio`, the new UmiMatch/hook/server files and `tests/hub-source.mjs`, then rebuild
both `dist/` folders. The new columns and tables can stay (nothing else reads them). The start-up cleanup of never-signed-up rows can't be undone
(those rows held nothing a member chose to keep).

### 13.043 (2026-12-13): UmiMatch round 4: night lights, fog, photo likes, voice notes, Make Art Together, uploaded reaction emojis

**Salem approved:** night-lights map, fog (with the "fogs up again when more people come" rule), reacting to a photo as a like, voice notes
(one a day; sending one = a right swipe; the other person must right-swipe to hear it; Keep / Delete / Report after listening, the options fade if
ignored and come back when they press play again; 7 days), Make Art Together (quick doodles as a game: one page for 10 minutes, once per match),
and uploading new reaction emojis from the admin screen. **Salem declined:** swipe sounds, and choosing which game to play (games stay random).

- **Night lights** ([UmiMatchLocationMap.tsx](includes/uhub/src/features/umimatch/UmiMatchLocationMap.tsx)): from 6 pm to 6 am on the member's own
  clock, the same OpenStreetMap tiles are darkened by a CSS filter (no new map service), so the town glows read as city lights.
- **Fog:** `GET /api/umimatch/all-markers` now sends `fog` (true/false, nothing else) per town. A town is clear only when you've swiped through
  everyone there who can show up in your Discover (`townCleared` in umimatch-rules.ts); a newcomer there, or a skip coming back after 30 days,
  makes it misty again. Towns with nobody for you stay misty.
- **Photo likes:** a heart on each photo of an opened profile; like with an optional note (500 characters). Stored as `UmiMatchSwipes.photo_index`
  + `note`; the other person's card says "Liked your photo" and their profile shows which photo with the note; on a match the note becomes the
  first message ("📷 Re: your photo #2").
- **Voice notes** (`POST /api/umimatch/voice-note`, table `UmiMatchVoiceNotes`, files in `DATA_DIRECTORY/umimatch-voice/` like the voice hello,
  never public): "Send a voice note (1 left today)" under the Discover card; sending it saves a like. The receiver's card says "Sent you a voice
  note"; it can be listed and played only once they match (`isMatch`), with `Cache-Control: private, no-store`. In the chat: Play → Keep / Delete /
  Report (the buttons fade 20 s after the clip ends and come back on the next Play). Report = a "voice" report for user 1 (who can hear it) plus
  the usual block; the clip is deleted when the report is closed. Every voice note is deleted 7 days after it was sent (hourly clean-up, and the
  play address checks the age too); unmatching or leaving deletes them sooner.
- **Make Art Together** ([UmiMatchArt.tsx](includes/uhub/src/features/umimatch/UmiMatchArt.tsx)): `GAME_KINDS` is now tic-tac-toe + art, and the
  server always picks at random ("Start a random game"; game matches too). Art = a shared 1000×700 page for 10 minutes; finished lines are checked
  (`artStroke`: 10 colours, 3 brush sizes, at most 300 points a line) and only the new line is sent live (`umimatchArt`). Moves on one game run one
  after another (`withGameLock`), so two people drawing at once never lose a line. `UmiMatchPairs.art_done` = once per match. The finished page
  stays visible and can be saved as a PNG.
- **Uploaded reaction emojis** (table `UmiMatchCustomReactions`, pictures in `uploads/umimatch-reactions/`, 96×96 WebP): user 1's
  **reactionEmojisButton** (next to scamMessagesButton in UmiMatch → Reports) adds one with a name; "Stop offering" hides it from the picker
  (it is never deleted: old reactions use it). Key = `c<number>`. README 17.1 updated.
- **Also:** `fileReport()` now serves both the Report button and voice-note reports; [banner-actions.test.mjs](uhub-api/tests/banner-actions.test.mjs) expected the old "Admin Coming Soon"
  button (the TrafficButton took that slot in 13.042 round 2), so that check was updated.

**Verified (local preview):** API type check unchanged (only sharp/sanitize-html); uHub type check 22 (all older); tests umimatch 15/15,
banner-actions 14/14, mobile-dashboard 14/14, broadcast-carousel 8/8, meme-media 5/5, product-images 4/4, deploy-vps 10/10. A 44-step API
walk-through passed 44/44 (fog misty → clear → misty again; photo like + note → first message; voice note = like, one a day, not playable
before the match or by anyone else, playable after, Keep, gone after 7 days, Report → admin can hear it, closing the report deletes it; art came
up at random, bad colours refused, the other person gets lines live, 20 lines drawn at once by both: none lost, finished after 10 minutes, never
twice; emoji upload admin-only, 96×96 WebP, reacting, "Stop offering"). The 13.042 walk-through still passes 49/50 (the one failure checks the map
marker fields are exactly city/count/lat/lng and now also sees `fog`; one earlier run had a second failure that didn't repeat in three more runs).
Browser at 1500×950: 15/15 (voice-note button, both badges, photo heart, two matches, "voice note waiting", Play → Keep/Delete/Report, Keep,
Make Art Together drawn with the mouse saved, uploaded emoji in the picker and on the message, night lights, mist); no page errors, no failed
requests. **More throwaway accounts** were made in the local preview (`umi4…`, `umi4u…`): the preview restore removes them.

**To undo:** `git checkout <commit before 13.043> -- uhub-api/server/umimatch.ts uhub-api/server/umimatch-rules.ts uhub-api/server/db-types.ts
uhub-api/scripts/init-data.cjs uhub-api/tests/umimatch.test.mjs includes/uhub/src/features/umimatch`, delete `UmiMatchArt.tsx`, rebuild both
`dist/` folders. The new columns/tables can stay (nothing else reads them); delete `DATA_DIRECTORY/uploads/umimatch-reactions/` if wanted.

### 13.042 (2026-12-13): TrafficButton; UmiMatch round 3; MemeBox re-open fix; quests 66–69

**TrafficButton (Salem, item A):** a page-hit counter in the child theme ([inc/uminion-traffic.php](wp-content/themes/astra-child/inc/uminion-traffic.php),
loaded from `functions.php`). Every normal page view counts (not wp-admin, background requests, 404s, prefetches or known robots; counted after
WordPress's own redirects). Stored: hits per hour and different visitors per day (three small tables `wp_uminion_traffic_*`, made on the first visit).
Visitors are told apart for one day by a one-way fingerprint (day + address + browser + the site's secret salt) kept at most 2 days; no addresses,
names or cookies are stored. ~~WordPress administrators see **TrafficButton** in the admin bar (the top bar with the plugins' coloured buttons); it
opens Dashboard → Uminion Traffic~~ — out of date, see "Round 2" below. Shows past day, week, 30, 90, 180 days and year, and the last 30 days day
by day (chart + table). Upgrades: Quest 68.

**TrafficButton round 2 (Salem: "The traffic button belongs in the top left quadrant that becomes 6 slots when an admin is logged in. Not in
wordpress"):** the button is now **Traffic** in the uHub's top-left quadrant, in the old greyed "Admin Coming Soon" slot (high-high-high admins,
next to Admin Hub; [hub-buttons.tsx](includes/uhub/src/features/hub/hub-buttons.tsx)). It opens [TrafficModal.tsx](includes/uhub/src/features/hub/TrafficModal.tsx)
(own lazy chunk: six period tiles, 30-day bar chart with hover/tap/keyboard read-out, "Show the numbers" table). The admin-bar button and the
Dashboard page were removed. The numbers come from `/?rest_route=/uminion/v1/traffic` (WordPress keeps counting every page, shop and cart
included; the uHub only loads on the front page). Because the uHub has its own login, that address forwards the visitor's uHub `token` cookie to
`http://uhub-api:4001/api/auth/me` over the private Docker network (the same address Apache's `/api` proxy uses; can be changed with the
`UMINION_UHUB_API_INTERNAL` setting) and answers only when `is_high_high_high_admin` is 1; no new secret, nothing cached (`no-store`).

**UmiMatch round 3 (Salem, items B and H; details in section 17):** prompts + liking one answer with a note; voice hello; private profile tips;
photo backs only matches can flip (+ the owner's flip count); 3 interests; intention + filter; swipe down = game invite, game matches play 90 s
before chatting; tic-tac-toe in chats; reactions (section 17.1); scam-word warnings + scamMessagesButton; heat-glow map + town pulse; draw-your-own
search area; hide my town / hide my marker; arrows (desktop keys and clicks, phones only when turned on); Supah-Interested 3 a day; PermaBan
greyed out and refused by the server until Quest 66; user 1 sees Reports without signing up. Map markers never carried names (checked; item B).
Fixed on the way: a Supah-Interested person came back in Discover after 30 days (only likes were kept out).

**MemeBox (item G):** re-opening the collapsed MemeBox side called `renderTheMemeBox(broadcasts[...])` with an undefined `broadcasts`;
it now uses the view's own `broadcast` (two places in [BroadcastView.tsx](includes/uhub/src/features/hub/BroadcastView.tsx)).

**Quests file:** Quest 63 (merge the old footer "Terms of Service & Privacy Policy" link + its tooltip text into Button 9999 and retire them; 13.042
privacy facts), Quest 62 round-3 notes, new Optional Extras **66** (PermaBan production check), **67** (20 game ideas), **68** (TrafficButton upgrades),
**69** (finger / mouse / tablet check of the whole site).

**Verified (local preview):** API type check unchanged (only sharp/sanitize-html); uHub type check 22 errors (was 24; all older); tests umimatch
12/12, banner-actions 14/14, mobile-dashboard 14/14, broadcast-carousel 8/8, meme-media 5/5, product-images 4/4, deploy-vps 10/10; a 50-step API
walk-through of every new UmiMatch rule (all passed); browser runs at desktop (11/11: arrows + keys, badges, prompt heart, game match, locked chat,
a move, scam warning, a reaction), phone (6/6: swipe only, swipe down invite, Settings sections + tips, on-screen arrows) and as user 1 (reports
without signing up, PermaBan greyed, scam panel); no page errors. Traffic: browser visits counted, a robot and a redirect not, a phone visit
counted as phone; the page renders; TrafficButton shows for an administrator only. Round 2: the traffic address answers 401 with no cookie,
a made-up cookie and a member's login, 200 (`no-store`) for user 1; in the browser a member has no Traffic button, user 1 has the six slots
Broadcast | Stores | UnionRadio | Home | Admin Hub | Traffic, the window shows all six periods and the chart at desktop and phone sizes, no page
errors; uHub type check still 22 (all older).

**To undo:** traffic: remove the `require_once` line in `functions.php` and delete `inc/uminion-traffic.php` (the three tables can be dropped or
left), then take `TrafficButton` out of the hub (put back the disabled "Admin Coming Soon" button), delete `TrafficModal.tsx` and rebuild `dist/`. UmiMatch: `git checkout <commit before 13.042> -- uhub-api/server/umimatch.ts uhub-api/server/umimatch-rules.ts uhub-api/server/db-types.ts
uhub-api/scripts/init-data.cjs uhub-api/tests/umimatch.test.mjs includes/uhub/src/features/umimatch`, delete `UmiMatchGames.tsx`,
`UmiMatchVoice.tsx`, `umimatch-reactions.ts`, `uhub-api/scripts/umimatch-scam-words.cjs`, rebuild both `dist/` folders. The new columns/tables can
stay (nothing else reads them). MemeBox: put back `broadcasts['UnionNews#14']` (not recommended: it is the bug).

### 13.009 (2026-12-11): Quest 4 done: uminion.com is served by the VPS

Read-only checks from the developer's PC (DNS lookups and response headers; nothing was changed):

| Check | Result |
|---|---|
| `uminion.com`, `www.uminion.com` DNS | Both resolve to **72.61.7.100**, the VPS (README section 15). Nameservers are Hostinger's (`dns-parking.com`). |
| Who answers | `Server: nginx/1.24.0 (Ubuntu)`; the API answers with `X-Powered-By: Express`. **No LiteSpeed headers** anywhere. |
| Redirect | `https://uminion.com/` returns **301 → `https://www.uminion.com/`**. |
| `uhub.js` | Served by the VPS, 1,302,412 bytes, the same as the committed bundle. It has an ETag but **no `Cache-Control`** (Quest 5). |
| Front page | Sets `PHPSESSID` on every visit, with `Cache-Control: no-store` (Quest 11: full-page caching is blocked today). |
| `page001.uminion.com` | Resolves to **different Hostinger servers** (92.112.198.156, 77.37.76.23, and IPv6 `2a02:4780:…`), most likely the Business Web Hosting plan. **Its SSL certificate has expired**, so every page001 link fails in browsers (Quest 15). |

**Conclusion:**
- The live site, the uHub API and WooCommerce all run on the VPS stack `uminionclassicv001`.
- The Business Web Hosting plan's LiteSpeed and Hostinger CDN settings **don't affect uminion.com**. That plan appears to serve only the old `page001` subdomain.
- Quest 11 is mostly moot for the live site. VPS-side caching (Quest 5) is what matters.

Documentation only. Undo by deleting this entry and the Quest notes marked "(13.009)".

---

### 13.044 (2026-12-13): Big pre-production test; Friends rebuilt (requests, direct messages, block, report); chat-room and World Feed checks; PermaBan on; Traffic health pages; Quests 70–71

**Salem asked for (A):** a big test with all the throwaway accounts (different UmiMatch settings and distances, messages, prompts,
Supah-Interested, everything), PermaBan switched on, every admin report button tested, a check that members reach only their own data, and the
non-UmiMatch **Friends** fixed so members can add / accept / decline / message / report one another, talk in chat rooms #01–#30, click each
other's names to see profiles, and post in the World Feed. Preview only: nothing of this test touches production.
**(B) and (C) confirmed as they are:** every voice note (kept or not) is gone 7 days after sending; reporting a voice note ends the match and
blocks the sender. **(D):** reactionEmojisButton moved to the **Admin Hub**. **(E):** health pages in the Traffic window. **(F) + (G):** Quests 70
(keys/passwords anyone can read) and 71 (row-level security), right after Quest 52. **(H)** came through empty.

**Friends (rebuilt; `uhub-api/server/friends.ts`, `includes/uhub/src/features/friends/`, `MainUhubFeatureV001ForFriendsView.tsx`):**
- One request per pair; asking someone who already asked you makes you friends; decline, cancel, unfriend; incoming and sent lists.
- **Direct messages between friends only** (new table `FriendMessages`; 2000 characters, 30 a minute; unread counts; they arrive live).
- **Block / unblock** (ends the friendship; no requests or messages either way; their chat messages and World Feed posts are hidden for you; the
  blocked person is not told).
- **Report** from a profile, a chat message, a World Feed post or comment, or a direct-message chat. The server copies what was reported (it
  finds a chat message's author itself, also for anonymous posts, and never tells the reporter who that was). 20 reports a day. "Also block"
  is ticked by default.
- **Admin Hub → Reports (top admin):** Open / Archived / Talking-banned / Deleted; Archive, Delete, Remove what was reported, **Talking ban**
  (no chat, direct messages, friend requests, World Feed posts or comments; everything else still works), Lift talking ban, Reopen. Every
  click goes to `CommunityModerationLog`. New tables `CommunityBans`, `CommunityModerationLog`; `reports` got `context`, `evidence`, `status`,
  `handled_by`, `handled_at` (init-data.cjs).
- **One set of buttons everywhere** (`PersonActions.tsx`): click a name in any chat room, the chat archive, the World Feed, or open a profile →
  View Profile, Add Friend / Cancel / Accept / Decline / Unfriend, Direct Message, Block, Report. The dead "Direct Message" button on profiles
  was replaced. Signing up still makes every new member friends with accounts 2, 9 and 10 (`auth.ts`), so they can now message those three.

**Holes found and closed during the test:**
- The chat socket could join **any** room name, including other members' private UmiMatch and Friends rooms (it would have received their
  live messages). Now only `<page>-chatroom-1..7` of the 30 pages (`chat-rooms.ts`); guests are refused from the login-only rooms 2, 4, 5, 6,
  7 by the server, not only by the page.
- Anonymous chat names were `Anonymous_<account number>`; now a 6-letter code that changes per room and day.
- Chat messages had no length limit (now 2000); World Feed comments had none (now 1000); the "posts by user" list had no cap (now 50).
- Deleting someone else's World Feed post answered "deleted" (nothing was deleted); now "not found".
- In the browser, the name menu and the Report window opened **behind** the chat window (unclickable). The menu now sits on the top layer
  (`components/ui/popover.tsx`, affects every popover); Report is a real nested window. "Also block" hides the person after the thank-you.
- The Traffic window's "Go to page" text was dark on dark.

**UmiMatch:** **PermaBan is ON** (`PERMABAN_ENABLED = true`, Salem: "this time; turn on permaban"); new **Lift ban** for removed/permabanned
members; reactionEmojisButton moved to the Admin Hub (`ReactionEmojisPanel.tsx`, user 1 only). Quest 66 keeps only the production address check.

**Traffic window health pages (`hub/TrafficModal.tsx` + lazy `hub/HealthPages.tsx`; server `uhub-api/server/monitor.ts` + `monitor-db.ts`):**
- **Previous page / Next page / Go to page**, 9 pages: 1 Visitors (13.042), 2 Endpoints + uptime (every API route with its last status;
  WordPress, WP REST, Pantry API, uHub API and the public site checked every 5 min, with TLS days left; a request **tester**), 3 Errors + logs
  (where, why, how often; mark seen), 4 Speed (median, 95th and 99th percentile, slowest routes), 5 Clicks + time on page (most-clicked uHub
  buttons, time in each window), 6 Databases (each SQLite file's size, free disk, quick check, busiest/slowest queries per table, MySQL size and
  connections from the new WordPress route `uminion/v1/health`), 7 Servers (CPU, memory, disk, load, event-loop delay), 8 Connections
  (sockets, people per chat room, signed in), 9 Growth + capacity (month-by-month graphs; a rough guess of how many people each part can take
  and what to upgrade first). Every page ends with **What to look for**. Charts show their numbers on hover and in a "Show the numbers" table.
- **Logs have their own database** `logs.sqlite` in the uHub data folder (same container, same volume, never served; `UMINION_LOGS_DB` can move
  it). Raw records delete after **7 days**, errors after **90 days**, daily totals after 400 days; **monthly totals stay**, so the graphs keep
  growing. Cleanup runs every hour; writes are batched every 5 s.
- **What the page sends** (`lib/site-monitor.ts`): which buttons are clicked, time in each window, page speed and browser errors, with a random
  code per tab; no account, address or cookie. With Do Not Track / Global Privacy Control only errors are sent. Requests are timed by route
  (member or guest; never who or the address). Privacy facts added to Quest 63. All pages and routes: top admin only (members 403, guests 401).
- Preview: `UMINION_PUBLIC_SITE_URL: "off"` in docker-compose.preview.yml (the preview must not check the real site every 5 min).

**Checks (local preview only):**
- **API script: 154/154.** 14 throwaway members (`t44…`) with 12 different UmiMatch setting sets and distances (Discover matched the rules
  exactly), prompts, Supah-Interested limit, photo likes, voice notes (play / keep / report ends the match), scam warning, reactions, games,
  unmatch; every UmiMatch report button incl. PermaBan (address part with a made-up public address; a spoofed address is ignored) and Lift
  ban; Friends requests / decline / cancel / auto-accept / block / unblock / direct messages / live; spies and guests can't join others' rooms;
  30 chat rooms both ways; World Feed posts and comments, edit/delete only by the owner; every report button and the talking ban (post, direct
  message, request and chat all refused, then allowed again); 20-a-day limit; every health page (member 403, admin 200, guest 401), the
  beacon and its limit, `logs.sqlite` not downloadable.
- **Browser (1500×950): 31/31** as a member (`t44u…`): accept and decline requests, read and answer a direct message (and a live reply), chat
  room #01, click a name → profile → Direct Message, report a chat message, World Feed name menu → Add Friend → Report, post to the World Feed;
  then as admin: Admin Hub → Reports + reactionEmojisButton, Talking ban and Lift talking ban from the window, all 9 Traffic pages with Next
  and Previous, the tester. Then repeated with real mouse clicks and typing (this is what found the menu/Report layering). No failed requests.
  (The test browser reports a tooling-only error during page loads; the page itself never threw it and the site's error catcher saw nothing.)
- Unit tests: umimatch 17/17 (two new: chat-room rules / anonymous code / Friends source, and log retention), banner-actions 14/14,
  mobile-dashboard 14/14, broadcast-carousel 8/8, meme-media 5/5, product-images 4/4, deploy-vps 10/10.
- **Found, not fixed (in quests):** login and sign-up have no limits (Quest 29); chatroom 3's password is checked only in the page (Quest 70);
  the preview compose file holds a real-looking preview `JWT_SECRET` (Quest 70; production's compose file has only a placeholder, Quest 27).
- **More throwaway accounts** exist in the local preview (`t44…`, `t44u…`, `ut44u…`) with their messages, reports and friendships; the preview
  restore removes them.

**To undo:** `git checkout <commit before 13.044> --` the files listed by `git status` for this change: `uhub-api/server/{friends,chat,social-posts,
umimatch,umimatch-rules,db,meme-db,db-types,index}.ts`, `uhub-api/scripts/init-data.cjs`, `uhub-api/tests/umimatch.test.mjs`,
`includes/uhub/src/features/{profile/AdminHub,profile/MainUhubFeatureV001ForFriendsView,profile/MainUhubFeatureV001ForMyProfileModal,
profile/MainUhubFeatureV001ForUserProfileModal,profile/WorldFeed,uminion/MainUhubFeatureV001ForChatModal,umimatch/UmiMatchView,hub/TrafficModal}.tsx`,
`includes/uhub/src/components/ui/popover.tsx`, `includes/uhub/src/main.tsx`, `wp-content/themes/astra-child/inc/uminion-traffic.php`,
`docker-compose.preview.yml`; delete `uhub-api/server/{community,chat-rooms,monitor,monitor-db}.ts`, `includes/uhub/src/features/friends/`,
`features/hub/HealthPages.tsx`, `features/umimatch/ReactionEmojisPanel.tsx`, `lib/site-monitor.ts`; rebuild both `dist/` folders. The new
tables/columns can stay (nothing else reads them). `logs.sqlite` can be deleted at any time (it only holds logs). To switch only PermaBan off
again: `PERMABAN_ENABLED = false` in umimatch-rules.ts.

### 13.045 (2026-12-13): MemeBox posting fixed for new members; JPG/PNG/GIF/MOV checked; user 3 unlimited; Traffic pages 10–11, alerts, backups, containers; Quest 72

**Salem asked for:** (A) keep "new sign-ups are friends with 2, 9 and 10" as it is (kept, nothing changed). (B) an optional quest to tidy the
z-index numbers → **Quest 72** (Optional Extras). (C) build the tracking ideas from 13.044. (D) handle the test-browser error. (E) PermaBan goes
to production if it works → it worked, so it **stays ON** (Quest 66 keeps the production address check). (F) test MemeBox posting of
JPG/PNG/GIF/MOV with throwaway accounts, then delete those posts. (G) user 3 may post any number of pictures in the MemeBox; everything is stored,
the MemeBox shows a good WebP copy and the original only on click.

**MemeBox (F + G):**
- **Bug found and fixed: new members could not post in the MemeBox** (500 "FOREIGN KEY constraint failed"). `memebox.sqlite` still held tables
  copied from the old all-in-one schema that point at an old `users` table inside memebox.sqlite (22 rows), so anyone newer than those 22
  could not post, comment, vote or favourite. Production has the same file history, so it is very likely affected too.
  `dropStaleUserReferences()` in `uhub-api/server/meme-db.ts` rebuilds only those tables without the stale link, once, on API start:
  it first writes a full copy to `DATA_DIRECTORY/backups/memebox.before-13045-user-references-<time>.sqlite`, then copies every row, keeps the
  ids, indexes, triggers and the links between MemeBox tables, checks the row counts match and runs SQLite's foreign-key check. In the preview it
  repaired 6 tables (82 posts, 88 images, 3 comments, 2 post votes, 1 comment vote, 2 favourites; every count unchanged); a restart does nothing.
  New test `uhub-api/tests/memebox-repair.test.mjs`.
- **MOV accepted** (`meme-upload.ts`, `media-sanitizer.ts`, `memes.ts`, the MemeBox form): it is cleaned like MP4 and **stored as `.mp4`**
  (same video, metadata stripped). iPhone HEVC videos are tagged so Safari plays them; H.264 ones are left alone. A file that only pretends to be
  a MOV is refused.
- **User 3 has no file limit per meme** (`UNLIMITED_MEME_USER_ID = 3` and `memeFileLimit()` in `meme-upload.ts`; the form shows no "/ 10"
  for them). Everyone else keeps 10 files per meme. (There was no 50-picture cap in the MemeBox code; the 10-per-meme cap was the only one.)
- **On screen vs on click (already so since 13.016/13.017, now checked for every type):** every upload is stored as sent (after the safety
  clean); the feed shows a WebP copy (up to 1200 px wide, quality 80; GIFs stay animated; cached a year); clicking opens the original.
  Measured: JPG 26 KB shown vs 681 KB original, PNG 43 KB vs 1061 KB, GIF 40 KB vs 47 KB. Videos stream in pieces (range requests).
- A WebP copy could be left behind if a post was deleted while its copy was still being made → `picture-assets.ts` now removes it.

**Tracking (C), in the Traffic window (now 11 pages):**
- **Page 10 Members + sign-ups:** log-ins per day (worked / wrong password / refused / incomplete), sign-ups (worked / refused); the funnel
  WordPress visitors → opened the uHub → signed up → came back, for 1, 7 and 30 days; how many come back 1, 7 and 30 days after signing up.
  New column `users.signed_up_at` (init-data.cjs; filled at sign-up; older members have none and count as "came back").
- **Page 11 Store + email:** WooCommerce orders per day and month by status (failed payments included), carts with items, carts left more than
  an hour; emails WordPress sent and failed (and the last failure's reason).
- **Endpoints page, alerts:** a check that fails **twice in a row** opens an alert, logs an error, asks WordPress to email the site's admin
  address, and puts a **red dot on the TrafficButton**; when the check passes again the alert closes with a second email. **Emails only arrive
  once WordPress can send mail** (production probably needs an SMTP mail service set up; the preview has none, so the page says "WordPress could
  not send mail").
- **Databases page, backups:** how old the newest backup file is (`DATA_DIRECTORY/backups` plus folders in `UMINION_BACKUP_DIRS`) and an
  "I made a backup today" mark for backups made elsewhere (Quest 20).
- **Servers page, each container:** memory and CPU for uhub-api, pantry-api and WordPress, and MySQL connections, every 5 minutes, with a
  memory-per-day history.
- Code: new `uhub-api/server/monitor-extras.ts` (hooked into `monitor.ts`); pantry-api `GET /api/internal/container`; WordPress
  (`uminion-traffic.php`) routes `uminion/v1/store-health` (top admin), `uminion/v1/container` and `uminion/v1/alert-mail` (both only from
  inside Docker: requests carrying forwarding headers are refused; Quest 52 notes the nginx check), email counters on `wp_mail_succeeded` /
  `wp_mail_failed`; uHub `HealthPages.tsx` (MembersPage, StorePage, alerts/backups/containers cards), `TrafficModal.tsx`, `hub-buttons.tsx`
  (red dot), `lib/site-monitor.ts` (`trackFunnel`), `App.tsx` (one "opened uHub" mark per tab per day). Privacy facts added to Quest 63.

**(D) test-browser error:** it did not come back. The big test was rerun (API 154/154, browser 31/31) with every page error recorded: none.
It came from the test browser's own scripts, not the site. If it shows up again it will be reported.

**Checks (preview only):** new 13.045 run 45/45 (all six file kinds incl. HEVC and H.264 MOV, one meme with all six, WebP vs original sizes,
video range requests, the fake MOV refused, a member held to 10, user 3 posting 60 files, all test posts and their files deleted afterwards,
log-in/sign-up counts, funnel, come-back days, backups mark, containers, an alert opened by stopping pantry-api twice and closed on recovery,
admin-only pages); browser run through the real MemeBox form (5 files incl. MOV, then deleted), red dot, pages 10–11. 13.044's runs again
154/154 and 31/31. Unit tests: memebox-repair 1/1, meme-media 5/5, umimatch 17/17, banner-actions 14/14, mobile-dashboard 14/14,
broadcast-carousel 8/8, product-images 4/4, deploy-vps 10/10, meme-database 5/6: the 6th stops at `import('sharp')` because `sharp` is
not installed in the local `uhub-api/node_modules` (like `sanitize-html`); its checks up to that point pass. Its `monitor-db` mock, missing since
13.044, was added. More throwaway accounts (`t45…`, `t45u…`, `ut44uS…`) exist in the local preview only; the preview restore removes them.

**To undo:** `git checkout <commit before 13.045> --` `uhub-api/server/{meme-upload,media-sanitizer,memes,meme-db,picture-assets,auth,db-types,
monitor}.ts`, `uhub-api/scripts/init-data.cjs`, `uhub-api/tests/meme-database.test.mjs`, `pantry-api/server/index.ts`,
`wp-content/themes/astra-child/inc/uminion-traffic.php`, `includes/uhub/src/{App.tsx,lib/site-monitor.ts,features/profile/TheMemeBoxImplementation001.jsx,
features/hub/{HealthPages,TrafficModal,hub-buttons}.tsx}`; delete `uhub-api/server/monitor-extras.ts` and `uhub-api/tests/memebox-repair.test.mjs`;
rebuild both `dist/` folders. `signed_up_at` and the logs tables can stay. **Do not undo the MemeBox repair by hand** unless needed: to go back,
stop uhub-api and copy the `memebox.before-13045-user-references-*.sqlite` backup over `memebox.sqlite` (the stale link, and the bug, come back).

### 13.046 (2026-12-13): Traffic pages UmiMatch, MemeBox and Databases + ports; the "no such column" guard; user 3's 20-per-post queue; PermaBan own-address guard; Quests 73–77

**Salem asked for:** (A) a UmiMatch page and a MemeBox page in the Traffic window (clicks, votes, favorites, comments, views per post, for
24 hours / 7 / 30 / 90 / 180 days / 1 year), a database health page (up or down, ports), and the ports shown wherever relevant "so i know
where to go to make modifications". (B) a security quest for MemeBox upload cleaning → **Quest 74**. (C) "guarantee" the missing-column
failures are over. (D) an optional mail-plugin quest with recommendations → **Quest 73** (with the "emails don't arrive yet" note).
(E) a security quest to grow the alerts and choose where they go → **Quest 75**. (F) how to undo a PermaBan on yourself. (G) every
logged-in member can use the MemeBox. (H) user 3's photo dumps go up 20 per post, titled ".", 5 minutes apart, plus queue and view numbers.
(I) nothing to do. (J) an optional quest for more than 10 pictures per post → **Quest 76** (next to Quest 20). (K) a quest about `sharp` →
**Quest 77**. (L) no mail service set up yet (Salem: "not yet").

**C: the "no such column" guard.** The failures I reported earlier ("no such column: lat", "priority_image") came from the 13.040 UmiMatch
bug (columns the code used but no database had, fixed in 13.040) and from my own check queries using the old name (`lat`; the column is
`area_lat`). New, so it cannot come back unseen:
- `uhub-api/scripts/schema-list.cjs` reads `server/db-types.ts` (every table and column the code is written against) and writes
  `server/schema-expected.ts` before every build (`prebuild`). `tests/schema-check.test.mjs` fails if that list is out of date.
- `server/db-health.ts` compares the list with the real database files **on every start** (log line `[SCHEMA] OK: all 68 tables and 468
  columns the code uses exist.`) and **every 5 minutes**; a gap is a failed check, so two in a row open an alert (red dot + email).
- The new test found real gaps: a database older than the seed file never got `users.phone_number` or the three old UnionRadio episode
  tables. `scripts/init-data.cjs` now adds them (idempotent).
- Checked: a brand-new data folder; a made-up old-style database; **copies** of the two older data volumes on this PC
  (`uminionswebsite_uhub_data`, `uminion-preview-backup_uhub_data_before_proddata`; the originals were only read); and the preview's
  production-data copy. All report every table and column present.

**A: three new Traffic pages (now 14)** in `features/hub/HealthPages.tsx`:
- **12 UmiMatch** (`server/umimatch-stats.ts`, `GET /api/monitor/umimatch`): joined / left, swipes (interested, skipped, Supah, game invites,
  photo and answer likes, different swipers), matches, messages (and scam warnings), voice notes, games, reactions, photo flips, blocks,
  reports, bans, and clicks inside UmiMatch, each for 24 hours, 7, 30, 90, 180 days and 1 year; plus members now, intentions, swipes per day.
- **13 MemeBox** (`server/memebox-stats.ts`, `GET /api/monitor/memebox`): upvotes, downvotes, favorites, comments, comment votes, new posts,
  views per period; button clicks (Next, Previous, swipes, Upvote, Downvote, Comments, Favorite, Favorites list, User posts, Upload, open
  picture, sound, comment sent, delete); most viewed posts per period; user 3's queue. **Views:** a post on screen 2 seconds in a visible tab
  counts once per post per browser tab per day (`trackMemeView`); totals per post per day in the new `memebox.sqlite` table
  `MemeBoxPostViews` (kept 400 days); who viewed is never stored. Clicks go through the anonymous beacon (`trackMemeBox`, kinds `memebox` /
  `memeview` in `monitor.ts`, names on an allow-list). The automatic rotation is not counted.
- **14 Databases + ports** (`server/db-health.ts`, `GET /api/monitor/db-health`): each database (the three uHub SQLite files, `logs.sqlite`,
  the pantry database through pantry-api, MySQL through WordPress) with where it lives, its port (or "a file, no port"), size, up/down now and
  over 7/30 days; the tables + columns check; every port (nginx 80/443, WordPress 80 → 4002, uhub-api 4001, pantry-api 4000, MySQL 3306,
  phpMyAdmin, sqlite-web 8091–8093) with who can reach it and **which file to change**. Each database and the WordPress / pantry-api / MySQL
  ports are part of the 5-minute checks (plain connections, no passwords), so they open alerts too. "Check everything now" button.
- **Servers** page: a Port column for each container. pantry-api's internal route also reports its database (a count of pantries).
- Clicks inside UmiMatch and the MemeBox now count under their own area (`data-track-area`, `lib/site-monitor.ts`).
- Preview compose: `UMINION_MYSQL_INTERNAL=preview-db:3306` and `UMINION_SITE_COPY=preview` (production defaults: `uminionmysql:3306`).

**H: user 3's big uploads** (`server/memes.ts`): more than 20 files → every file is cleaned and stored first, then the post list goes into the
new `memebox.sqlite` table `MemeBoxPostQueue`; posts of 20 go up titled "." with no description (the typed title is not used), at most one
every 5 minutes (the first straight away if nothing is waiting); it survives restarts. 20 or fewer → one normal post as before. The MemeBox
form explains it when user 3 picks more than 20.

**F + G:** the admin account cannot be banned and is never checked against bans, so Lift ban stays reachable; new: PermaBan never saves the
admin's own current address (bans the account only and says so). The MemeBox works for every logged-in member since the 13.045 repair; checked
again with brand-new accounts (ids 236/237): post, upvote, downvote, favorite, comment, comment vote. Email is not needed for any of that
(email only matters for the alerts and WooCommerce, Quest 73).

**Checks (preview only):** new 13.046 run 46/47 (the one miss was the test's own check: `discover` answers "sign up first" for an admin who never joined
UmiMatch; checked separately that the admin is not banned and reaches Reports from that address). It covered: brand-new members post, vote,
favorite, comment; user 3's 43 files → 20/20/3 "." posts, nothing early, kept across a restart; 20 files stay one normal post; members still 10;
click and view counting (made-up names ignored, once per tab per day); the three pages for the admin only; the UmiMatch year total equal to the
database; every database and port up, then pantry-api stopped → its port and database alerts opened and closed again; PermaBan from the same
address saves no address; all test posts, 43 files, queue rows and view rows removed. Browser: 10/12 (the 2 misses were the test reading
`sendBeacon` bodies, which the browser hides; the server counted the clicks, the views and the "MemeBox" area), no page errors, no 5xx.
Schema test: 3/3 (two in the API's Docker image). Earlier runs again: 13.044 API 154/154, browser 31/31 (no page errors). 13.045 run 41/45:
two misses are expected now (user 3's 60 files are queued instead of one post; the pantry-api stop opens more alerts, so WordPress counted more
emails); one was the leftover of that (its post was not cleaned up because its check failed; removed by hand with its 40 queued files); the
"opened uHub" count passed when run alone (8 → 9; likely the shared test address hit the beacon's 30-a-minute limit in the full run).
Unit tests: memebox-repair 1/1, meme-media 5/5, umimatch 17/17, banner-actions 14/14, mobile-dashboard 14/14, broadcast-carousel 8/8,
product-images 4/4, deploy-vps 10/10, meme-database 5/6 (missing local `sharp`, Quest 77). More throwaway accounts (`t46…`, `t46u…`) exist in
the local preview only; the preview restore removes them. Test clicks/views are in the preview's logs (preview only).

**To undo:** `git checkout <commit before 13.046> --` `uhub-api/server/{memes,meme-db,db-types,monitor,monitor-extras,umimatch}.ts`,
`uhub-api/scripts/init-data.cjs`, `uhub-api/package.json`, `uhub-api/tests/meme-database.test.mjs`, `pantry-api/server/index.ts`,
`docker-compose.preview.yml`, `includes/uhub/src/{lib/site-monitor.ts,features/profile/TheMemeBoxImplementation001.jsx,
features/umimatch/UmiMatchView.tsx,features/hub/{HealthPages,TrafficModal}.tsx}`; delete `uhub-api/server/{db-health,memebox-stats,
umimatch-stats,schema-expected}.ts`, `uhub-api/scripts/schema-list.cjs`, `uhub-api/tests/schema-check.test.mjs`; rebuild both `dist/`
folders. The two new MemeBox tables and the init-data additions can stay (nothing else reads them). Queued posts not yet published would
stay unposted; their files remain in `uploads/memes`.

### 13.047 (2026-12-14): PermaBan + UmiMatch ban as 0/1 switches with notices; UmiMatch match list faster; heavy load test; logs review; UnionRadio findings and Quests 78–88

*Salem's request (items AA–KK): finish UmiMatch, prepare (not build) UnionRadio, and the extras below. Nothing here touches production.*

**BB: bans as switches Salem can flip by hand** (`uhub-api/server/site-bans.ts`, new):
- Two columns on `users` in `database.sqlite`: `is_permabanned` and `is_banned_from_umimatch` (0 or 1, default 0; added by `init-data.cjs`, which
  copies existing `UmiMatchBans` rows into them once, when the columns are first made). removeUser sets the UmiMatch switch, PermaBan sets both,
  Lift ban resets them to match whatever ban rows remain.
- **PermaBanned:** every signed-in request gets 403, login (even with the right password) and the live connection (Socket.IO) are refused, and
  visitors from a PermaBanned address cannot log in or sign up. The uHub closes and will not open; a black-and-orange notice (bottom centre,
  `includes/uhub/src/components/BanNotice.tsx`) says "You've been PermaBanned. Please Contact an Admin if you think this is Wrong or a Mistake."
  Still allowed: `/api/ban-status`, log out, the monitor beacon.
- **Removed from UmiMatch:** the uHub works; the UmiMatch button (page 1, button 3) and every UmiMatch request show "You've been Banned from
  UmiMatch. Please Contact an Admin if you think this is Wrong or a Mistake."
- **By hand (for any admin's mistake):** uhub-sqlite-web (127.0.0.1:8092 through the SSH tunnel) → `database.sqlite` → `users` → set the switch
  to 0 (or 1). It applies within 30 seconds (cache). User 1 is never banned, even with a switch set to 1.
- The browser asks `/api/ban-status` on load and after login (`includes/uhub/src/lib/ban-status.ts`); if that fails it never locks anyone out.

**KK: UmiMatch upgrades and the heavy test.**
- `GET /api/umimatch/matches` used to read every message of every match to find the last one and the unread count; it now asks the database for
  only the newest message per person and the unread counts (old code struck through in `umimatch.ts`).
- A message arriving outside the open chat now updates that match in the list (last message, unread count, moves to the top) instead of
  reloading the whole list; an unknown sender reloads once, 2 s later.
- **Load test (preview, 30 throwaway members in 15 matched pairs, 30 messages each, plus a 30×10 burst, chat rooms and browsing):** every message
  that was accepted was delivered live once, saved once, came back in order, and unread counts were exact; no server errors in the logs.
  Straight to the API: 1,200/1,200 OK, sending p50 98 ms; the server's own work was about 10 ms per request. Through Apache inside Docker:
  1,200/1,200, p50 72 ms, but p95 2.9 s and worst 13 s while Apache was starting extra workers (with 40 spare workers: p95 0.25 s). From Windows
  through Docker Desktop's port forwarding there were ~2.8 s waits and some 502s: a preview-only effect of that forwarding. **Found:** each open
  uHub holds one of Apache's 150 workers → Quest 88 (Salem decides; the spare-worker experiment was undone).
- **CC rerun:** every earlier test was run again with new throwaway accounts (`q47…`): 13.044 API 154/154 and browser 31/31; 13.045 45/45 and
  15/15; 13.046 47/47 and 12/12; UmiMatch flows 30/30, 25/25, 50/50, 44/44; UmiMatch screens (desktop 11/11, phone 6/6, night lights 15/15);
  ban test 43/43. The browser's only page errors came from the React Developer Tools extension, not the site.

**AA: logs from production in development.** `uhub-api/scripts/logs-review.cjs` (read-only) summarises a `logs.sqlite`: errors grouped,
4xx/5xx by route, slowest routes, slow queries, load peaks, failed checks, alerts. How to use it: README section 19.

**GG:** `npm ci` in `uhub-api` on this computer; `sharp` and `sanitize-html` now load, and the whole test folder passes (101 pass, 5 skipped).

**UnionRadio findings (prepared only, not built; Quests 78–82):**
- **Salem's `Documents\Folders4Claude`:** `URTesting001` (= UnionRadioTesting001) `\uploads` has 31 M4A, 8 MP3 and 36 logo pictures (names are
  PHP `uniqid` stamps, about April–October 2025); `uploads` has 44 WAV browser recordings; `includes` has the 25 PHP files and the
  `UminionRadioGIFversion01–10` logos. The entries' titles, air times and votes are only in production MySQL (`audios`, `AudioUserVotes`).
  These become the dev-only "legacyUnionRadioEntriesBeforeV3.4..5+" (Quest 78) and are removed by the last radio quest (82).
- **`db.Conn.Ver01.php`:** an 8-line file that starts a PHP session and opens one MySQL connection with the details written inside it. It is not
  a cleaner or a guard. 24 radio PHP files include it, and `front-page.php` requires it on its first lines, so when the file is missing or
  MySQL refuses it the whole front page fails to load. Better: details from environment settings (Quest 49), a soft failure, and in the end no
  PHP radio at all (Quests 79 + 85).
- **Where the old radio showed things (front page):** header left, the UnionRadio logo is the record button with "Upload Mp3?" (title,
  description, "When to Air?", logo); the schedule in the page body; the GIF logo rotation; at the bottom the archive with tabs (Archive, Most
  Upvoted, Random, This Year's, Recently Played, Last Year's), each entry with votes, its logo and an audio player with "Show More"; scheduled videos.
- **Where it will go (uHub):** the UnionRadio center view (`UnionRadio#15`: ~~grid button 6~~ (out of date, 13.050: button 6 is switched off; it is the
  "UnionRadio" button in the uHub's top-left corner and the phone's "UnionRadio" shortcut), mobile nav "UnionRadio"); Broadcasts for each
  broadcaster's episodes; the site-wide mute button in the uHub header on phones and in the BroadcastView header on desktop.

**Quests:** new 78–82 (UnionRadio), 83 (Auto-DJ), 84 (audio conversion), 85 (PHP to React, Optional top 10), 86 (volumes and databases
walk-through), 87 (Settings: password, phone, email), 88 (Apache capacity). Quest 73 moved to Part 2 as "WooCommerce email". Notes in 28, 56,
61, 63, 66, 74 (upload limits of the big sites), 77.

**To undo:** delete `uhub-api/server/site-bans.ts`, `uhub-api/scripts/logs-review.cjs`, `includes/uhub/src/lib/ban-status.ts`,
`includes/uhub/src/components/BanNotice.tsx`; `git checkout <commit before 13.047> --` `uhub-api/server/{index,auth,chat,umimatch,db-types,
schema-expected}.ts`, `uhub-api/scripts/init-data.cjs`, `uhub-api/tests/banner-actions.test.mjs`, `includes/uhub/src/{App.tsx,
features/custom-buttons/custom-button-actions.ts,features/umimatch/{UmiMatchView.tsx,umimatch-shared.ts}}`; rebuild both `dist/` folders.
The two new columns can stay (nothing else reads them); to clear them set both to 0.

### 13.048 (2026-12-14): UmiMatch map fog in heat colours

Salem: the grey fog "looks ugly. it should be more orange to hot red like an actual heat map but with gradient colors in it so not pure one
color". The fog (`.uhub-umimatch-mist` in `includes/uhub/src/features/umimatch/UmiMatchLocationMap.tsx`) is now layered heat colours: a hot
red core, red-orange and orange swirls, an amber edge fading out (old colours kept struck through in a comment). Checked side by side on the
day and night maps; rebuilt `dist/`; the preview serves the new file byte for byte. Also (Salem, 2026-12-14): the "u" added to the front of
every username at sign-up is core to the site and must never be removed (rule added to CLAUDE.md).

**To undo:** put the old background back on `.uhub-umimatch-mist` (from the struck-through comment) and rebuild `includes/uhub`.

### 13.049 (2026-12-14): the big U on the front page stays centred on narrow windows

Salem: the big U behind the uHub was "not centered". Cause (also in production, not from 13.047/13.048): since the first commit the page is at
least 1275 px wide (`body` and `.header-container` `min-width` in `front-page.php`), so on a narrower window (or 150% display scaling, or the
VS Code browser) the U was centred on the full 1275 px and looked pushed right. Fix: `#uhub-body-avatar` gets `max-width: calc(100vw - 56px)`,
so the U is centred in the visible window. Checked at 810 px (centre 405 of 405) and 1370 px (685 of 685); the 1275 px minimum is unchanged.

**To undo:** delete the `max-width` line (and its comment) under `#uhub-body-avatar` in `wp-content/themes/astra-child/front-page.php`.

### 13.050 (2026-12-14): UmiMatch "Undiscoverable" (a break from UmiMatch); readable Settings switches; all preview throwaway accounts removed

**Undiscoverable** (Salem): a new switch in UmiMatch Settings, **off by default** for every member (`UmiMatchProfiles.undiscoverable`,
0/1, added by `init-data.cjs`). While it is on:
- the member is left out of everyone's Discover, the map counts and the fog;
- nobody can newly like, Supah-Interest, game-invite or voice-note them ("This member is taking a break from UmiMatch.");
- their own Discover is paused with a message and a "Turn it off in Settings" button; they cannot swipe on new people or use Undo;
- **existing matches keep everything**: the match list, messages, reactions, games, voice notes between matches.
Turning it off brings them straight back. Code: `isUndiscoverable` in `uhub-api/server/umimatch.ts` (discoverPool, all-markers, discover,
swipe, voice-note, undo); `UmiMatchSettings.tsx` (switch) and `UmiMatchView.tsx` (paused Discover). Tests: unit 102 pass / 0 fail
(new `13.050` test in `umimatch.test.mjs`), API walk-through 25/25, browser 7/7, and the earlier UmiMatch, ban and big API runs all 0 failures.

**Settings switches readable:** the old front-page rule `label { opacity: .4; color: #a1a1a1; font-size: 24px }` (made for the old radio
archive tabs) leaks into the uHub and made the UmiMatch switches look switched off; the three switches now set their own colour and size
(`switchLabel` in UmiMatchSettings.tsx). The rule still dims other uHub labels (a candidate for Quest 79 or 64).

**Throwaway accounts removed from the local preview** (Salem: so nothing of theirs shows up): all 600 test accounts (ids 23–622, every one with
a test name; ids 1–22 are the real accounts of the production copy and were kept) and everything tied to them: 8,780 UmiMatch messages,
1,854 friend rows, 809 chat-room messages, 63 direct messages, 50 World Feed posts, 208 + 88 reports, 483 UmiMatch profiles, swipes, games,
reactions, voice notes, blocks, bans, moderation-log lines; the 16 test reaction emojis; the preview-only MemeBox view counts; 564 files
(UmiMatch photos and their WebP copies, voice notes, test emojis). A re-check found 0 rows and 0 files left, no test content in the chat
archives, and the database passes its integrity check. A safety copy taken just before is in the preview volume
(`backups/database.before-throwaway-cleanup-…sqlite`); delete it once Salem is happy. The preview logs (`logs.sqlite`) only say
"member"/"guest", so they hold no account, but their totals include test traffic. None of this data ever reaches production or git.

**To undo:** Undiscoverable: `git checkout <commit before 13.050> --` `uhub-api/server/{umimatch,db-types,schema-expected}.ts`,
`uhub-api/scripts/init-data.cjs`, `uhub-api/tests/umimatch.test.mjs`, `includes/uhub/src/features/umimatch/{UmiMatchSettings.tsx,
UmiMatchView.tsx,umimatch-shared.ts}` and rebuild both `dist/` folders (the column can stay). The clean-up: restore `database.sqlite` from
that safety copy (preview only).

### 13.051 (2026-12-14): optional Quest 89 (old front-page `label` style dims the uHub)

Salem asked for a quest in case it keeps showing up. Quest 89 (Optional Extras) records the rule (`front-page.php` ~line 812), where it was seen
(UmiMatch Settings, 13.050), every uHub file whose labels it can reach, and the one-place fix (best with Quest 79). Docs only.

**To undo:** delete Quest 89 from the Quests file.

### 13.052 (2026-12-14): the front page no longer depends on `db.Conn.Ver01.php` to load

Salem: the `require_once('/app/includes/db.Conn.Ver01.php')` on the first lines of `front-page.php` has shut the whole site down several times
(a missing file or a refused MySQL connection is a fatal error for `require_once`). It is now loaded softly: only if the file is there, inside
a try/catch, with `mysqli_report(MYSQLI_REPORT_OFF)`; on any failure `$conn` stays null, a one-line note (no connection details) goes to the
server log, and the page loads. The old PHP sign-up/login forms (legacy UnionRadio accounts) run only with a connection; without one they show
"UnionRadio accounts are paused…". Tested in the preview by breaking the file four ways (missing, refused, throwing, broken PHP): the full
page loaded every time (HTTP 200), and the original stand-in file was put back. Production's real file in `/root/private-includes` is not
touched; nothing changes there while it works. The file and the old radio PHP go away with Quests 79 + 85.

**To undo:** in `front-page.php` put back the single `require_once('/app/includes/db.Conn.Ver01.php');` (shown struck through in the comment)
and remove the two `&& $conn` guards and the "accounts are paused" block.

### 13.053 (2026-12-14): UnionRadio rebuilt (Quests 48, 78, 80, 81; most of 79): channels, talks, favorites, follows, reminders, archive search

Salem's go-ahead (2026-12-14) with the full spec: channels for episodes airing at the same time, a talk channel, favorites of whole broadcasts,
following broadcasters, reminders, a timezone-aware calendar, archive search and tag stations, cover art, lock-screen controls, the big U
pulsing with the sound, and the old URTesting files as preview-only throwaways. Tested in the preview only; nothing pushed.

**How it works now**
- **Channels** (`uhub-api/server/unionradio-rules.ts`, `assignChannels`): every episode airing right now gets its own channel. Channel 1 = the
  broadcast with the most favorites, then descending; ties and broadcasts with no favorites get a fixed random order (the same for every
  listener). Channel 2 is the **talk channel** while any broadcast is on (broadcasts take 1, 3, 4, …); with no broadcast on, talks are Channel 1.
  A channel disappears when its episode ends; the episode goes to the archive by itself (`last_played_at`, `play_count`, a play row).
- **Talks** ("sharing thoughts", up to 10 minutes, `kind = 'talk'`, `broadcast_id = 0`): first come, first served, 3 seconds apart; at most
  ~~3~~ waiting per member (out of date, 13.054: 10; the shared queue has no limit). **Episodes** (up to 60 minutes) belong to one of your broadcasts: "Air now" (airs 5 s after it is queued, so within
  10 s) or a scheduled time (up to a year ahead).
- **Nothing scheduled → silence** (Salem's earlier rule; Auto-DJ stays Quest 83).
- **Listening** (`includes/uhub/src/lib/radio-engine.ts`, always loaded, small): one `<audio>` on the page, kept in step with the server clock
  (you join live, not from the start; drift over 4 s is corrected). It never cuts an episode off; when one ends there are 3 quiet seconds while
  the next loads, then your channel: a show from a broadcast you favorited or a broadcaster you follow, otherwise Channel 1. **Lock Channel 2**
  (shown next to the talk channel only while talks exist, or while locked) keeps you on the talk channel even when it is quiet. Sound keeps
  playing when you leave UnionRadio or close the hub (a small bar bottom-left: Pause / Stop). Pressing Listen turns the site-wide sound on.
- **Reminders:** the bell on an upcoming episode; at air time, if you are on the site, you are switched to its channel with a notice.
- **Lock screen / headphones** (Media Session): title, broadcast, "Channel N", cover; play/pause/stop; next/previous = channel up/down (or the
  next episode in a replay list).
- **Radio wall:** while UnionRadio plays, the big U on the front page (`#uhub-body-avatar`) grows and glows orange with the sound (measured
  10 times a second, smoothed). On phones it breathes gently instead (measuring would stop the sound on the lock screen); "reduce motion" turns it off.
- **Screens** (`features/unionradio/UnionRadioView.tsx`, loaded only when opened): **On Air** (channels, Listen, votes, ☆ episode, ♥ broadcast,
  ♥ Follow, comments, Lock Channel 2, "Up next"), **Schedule** (next 14 days by day, in the listener's time zone, bells), **Archive** (All, Most
  upvoted, Recently played, Random, This year, Last year; search by title, tag or broadcaster; tag stations: ▶ plays a tag's best one after
  another), **Share** (Talk or Episode; choose a file or Record; title, description, tags, website, episode cover; make a broadcast and set its
  cover; Air now or Schedule with the **open-slot strip** for the day), **Favorites** (followed broadcasters' + favorite broadcasts' newest
  episodes with Play all, coming up, favorite broadcasts, favorite episodes, who you follow).
- **Elsewhere:** Home window → "My UnionRadio Favorites"; profiles → "Favorited Broadcasts" opens your own favorites (other people's stay
  private), "Follow broadcaster" heart, ♥ + count on each hosted broadcast (with its cover).
- **Uploads** (`POST /api/unionradio/upload`, streamed, login needed): only the sound is kept (first audio track), **all hidden details are
  removed** (title/artist/location/device tags), copied without re-encoding (AAC fallback if a file can't be copied); video files become
  sound-only `.m4a` (unionTV is a later optional quest); files with no sound or fake files are refused; files are stored in
  `DATA_DIRECTORY/uploads/unionradio/`. Cover pictures go through the existing `/api/upload` and must be one of our own `/api/uploads/…` pictures.
- **Other routes** (`server/unionradio.ts`): `GET /api/unionradio/now`, `/schedule`, `/archive`, `/tags`, `/hosts/:id`, `/favorites`;
  `POST /broadcasts/:id/favorite`, `/hosts/:id/follow`, `/episodes/:id/remind`; `PUT /broadcasts/:id/cover`, `/episodes/:id/cover`.
- **Database** (`init-data.cjs`, idempotent): `UserBroadcastEpisodes` + `kind`, `duration_seconds`, `legacy`; `UserBroadcasts` +
  `cover_image_url`, `legacy`; new tables `UserBroadcastFavorites`, `UserBroadcasterFollows`, `UnionRadioReminders`; index on `scheduled_at`.
  Schema check: 71 tables / 488 columns OK.
- **Changed on old routes:** `POST /api/episodes/:id/played` now needs a login (anyone could add plays); My Broadcasts episodes get their length
  measured and are refused over 60 minutes (so they can air on a channel too). The general upload handler in `index.ts` now skips
  `/api/unionradio/upload` (it swallowed the upload and the request hung, found in testing).
- **front-page.php:** the Quest 50 "UnionRadio paused" guard still blocks the **legacy** radio, but lets the new engine's
  `<audio data-union-radio-player="engine">` play (it blocked it: the radio looked like it played but stayed silent).
  ~~`window.UNIONRADIO_PAUSED` stays `true`: the old front-page radio is still off.~~ (out of date, 13.054: the guard and the old radio are
  commented out; to be deleted before the push.)
- **Styling:** ~~the page's own white `button` style (same family as the `label` leak, Quest 89) hid text on buttons without a background~~
  (out of date, 13.054: not a page style; the uHub's Tailwind has `preflight: false`, so such buttons get the browser's grey, see 13.054 P);
  every UnionRadio button sets its own background.
- **Old player:** `features/unionradio/UnionRadioPlayer.tsx` is no longer used (marked out of date, kept for reference). (13.054: commented out; to be deleted before the push.)

**Quest 78: legacy test entries (preview only).** `local-preview/seed-legacy-unionradio.cjs` copies Salem's `URTesting001\uploads` (39 sound
files, logos) into the preview's data volume and adds them as broadcast `legacyUnionRadioEntriesBeforeV3.4..5+` (owner: user 1), every row
`legacy = 1`, aired on their old upload dates (from the file names), tagged `legacy` + the year; `--demo` also puts some on air now (3
channels, 3 talks, 3 later on the calendar); `--remove` deletes them all (Quest 82). It refuses to run unless the container has
`UMINION_SITE_COPY=preview`. Titles are "Legacy UnionRadio #N (date)" (the real titles are only in production MySQL). No audio is in git.

**Tests:** unit 111 pass / 5 skipped / 0 fail (new `tests/unionradio.test.mjs`: channel numbers, talk queue, caps, tags, the upload-skip fix);
API walk-through 58/58 (uploads, caps, refusals, hidden details removed, Range requests, channels, favorites → Channel 1, follows, shelf,
reminders, schedule, covers, archive tabs/search/tags, auto-archive, My Broadcasts length); browser 26/26 at 1400×950, 840×900 and 390×844
(open, channels, Listen plays live, LIVE · CH, lock-screen info, the U pulse, Lock Channel 2, bells, archive search, tag station, talk upload from
the page, open slots, Record button, Favorites, mini bar, Stop, Home favorites, no page errors); q47-big 154/154; q47-ban 43/43. All throwaway
accounts and their rows/files were deleted afterwards (preview back to 22 members; integrity ok).

**To undo:** remove `app.use(unionRadioRouter)` + its import in `index.ts` and `unionradio\/upload` from the upload-skip list; in `broadcasts.ts`
remove the length check and `requireAuth` on `/played`; in `BroadcastView.tsx` put back the struck `UnionRadioPlayer` import and line
(`UNION_RADIO_PAUSED ? <UnionRadioPausedNotice/> : <UnionRadioPlayer/>`); remove `RadioMiniBar` from `App.tsx`, the favorites block from
`HomeModal.tsx`, the radio parts of the user profile modal, `isNewUnionRadio` from `front-page.php`; rebuild. The new columns/tables can stay
(nothing else reads them). Preview test rows: `node local-preview/seed-legacy-unionradio.cjs --remove`.

### 13.054 (2026-12-14): UnionRadio round 2 (Salem's A–S): one radio only, Traffic page 15, rewind/restart, reports with ID numbers, profile Top 3, own emojis

Salem's message A–S ("You now have my permission to continue upgrading with what was covered"). Preview only; nothing pushed.
**Out-of-date code is commented out, not deleted** (Salem G): search `OUT OF DATE, COMMENTED OUT (README 13.054)`; **delete those blocks before the
push** once Salem calls the UnionRadio upgrade done.

**A. "The general upload handler swallowed the upload": a trap that can come back.** `index.ts` has a general multipart reader for every
`/api/...` POST; routes that read the upload themselves as a stream (`createMediaUpload`, busboy) must be skipped, or the body is already read and
the request hangs. It had bitten MemeBox, user photos and profile images before UnionRadio. Now: **one list** `uhub-api/server/streamed-uploads.ts`
(`STREAMED_UPLOAD_PATHS`), used by `index.ts`; `createMediaUpload` answers **at once with a clear error** if the body was already read
(`uploadAlreadyRead`), instead of hanging; and `tests/streamed-uploads.test.mjs` scans `server/*.ts` and **fails if a route that streams its upload
is missing from the list**. Rule (also in CLAUDE.md "Rules that bite"): a new streamed upload route goes into `STREAMED_UPLOAD_PATHS`.

**B. Traffic page 15 "UnionRadio"** (`features/hub/HealthPages.tsx` `UnionRadioPage`; server `uhub-api/server/unionradio-stats.ts`, log
`unionradio-log.ts`). Tiles (on air, uploads 24 h, aired 7 days, problems 7 days); per period (24 h … 1 year): uploads (episodes, talks, members,
broadcasts, turned away, failed on the server), **airing at the allotted time** (scheduled, on air at its time, finished, could not air, no
measurable sound, listeners who could not play one), listeners (favorites, follows, reminders, votes, comments, reports); **who uploads the most**
(period picker); uploads per day (30 days); **reports** with episode/broadcast ID numbers (Delete #ID, Mark handled); **delete any episode by ID**;
problems (what failed and why) and the latest events. The server checks every 15 s what is starting (file there, length known → "on air at its
time"; otherwise "could not air", also written to the error log). Events go into `logs.sqlite` table `radio_events`: **normal rows kept 7 days,
problem rows 90 days**, then deleted automatically (same cleanup as the other logs); monthly/daily totals are kept.

**C. The big U pulses only while the uHub is closed.** `setRadioHubOpen` (`App.tsx` → `lib/radio-engine.ts`): opening the hub stops the level
meter loop completely (no animation frame, no CSS changes); closing it starts again if the radio plays.

**D.** The old GIF logo rotation → optional **Quest 112** (commented out with the old radio).

**E. PHP files in the repo.** `wp-content/themes/astra-child/`: `front-page.php` (the page), `functions.php` (theme setup), `inc/uminion-traffic.php`
(Traffic counts + WooCommerce/email/health routes). `local-preview/`: `db.Conn.Ver01.php` (preview stand-in, no real secrets), `mu-plugins/uminion-lag-trace.php`
(preview lag tracker). `includes/` (24, the **old radio's endpoints + the old PHP logout**, production serves `/root/private-includes` over this folder):
AudioScheduledTimeBackUp, UpdateSkippedAudio, VideoSubmit, VoteDown, VoteUp, checkAudioPlayed, fetchFiles, filterExpiredEntries, getHistoricalArchive,
getPopularityArchive, getRandomArchive, getRecentArchive, getScheduledMp3s, getScheduledVideos, getUpcomingVideos, logout, submitMp3,
updateAudioPlayedStatus, updateAudioTimePlayed, updateAudioTimes, updateVideoAsPlayed, updateVideoPlayed, updateVideoStatus, uploadRecordedAudio
(`.php`). Nothing in the page calls them any more; they were not changed.

**F/O/S. One UnionRadio only.** In `front-page.php`, commented out (PHP `/* */` for markup, `//` per line for JS): the Quest 50 pause guard
(`window.UNIONRADIO_PAUSED`, the fetch/XHR/play blocking), the `mp3Form` record/upload block, the header-right video form + camera buttons +
Now Playing / Coming Up / Channels / Recently Played, the dropdown's UnionRadio and "clear calendar/archive" links, and the radio JS (Audio +
Video implementation, ~5,480 lines; Parts 40–43; Parts 49–50). Kept: `#uhub-launcher-layout`, placards, cart, ads, logo bar, share modal, bug
report, tooltips. Also commented out: the uHub's old `features/unionradio/UnionRadioPlayer.tsx` (nothing imported it) and the four old player
routes in `broadcasts.ts` (`/api/episodes/scheduled`, `/calendar`, `/:id/played`, `/api/episode-archive/:mode`). Checked: `php -l` clean, the page
script parses, the page loads with **no script errors** at 1400 and 400 px, layout unchanged (screenshots). The old radio CSS was left (it only
styles elements that are gone; the page-wide `label` rule still styles other tabs, Quest 89).

**H. "‹ › arrows, the Broadcast button, grid button 6 (still off)":** the ‹ › arrows switch the center view; the Broadcast and microphone buttons
open My Broadcasts / UnionRadio. Button 6 on page 1 of the 10,000-button grid (ship wheel) only toggled the old microphone flag; Salem switched
it off in V3.0.10 (2026-10-29). It is not an "is being upgraded" warning and has nothing to do with UnionRadio, so it was left as it is.

**I.** My Broadcasts (`CreateBroadcastView.tsx`) shows "Max 60 min per uploaded episode" under Upload Media; recording stops by itself at 60 min.
UnionRadio's Share tab shows "Max 10 min per talk" / "Max 60 min per uploaded episode" for the chosen kind.

**J. Rewind, restart, never cut off, come back where you left.** Now-playing bar: **<Rewind** (back 10 s, keeps playing), **<<Rewind** (episode
from the start), **Go live**, ‹ › channel arrows with a **NEW** badge when a show starts on another channel, "BEHIND LIVE" / "YOUR OWN TIME".
Pausing, rewinding or restarting puts you on **your own time**: when the live channel moves on, your episode keeps playing to its end and is
listed under "Still playing for you" (Continue). The position of each paused/rewound episode is remembered (up to 5) and you continue from
there when you come back. Mini bar: rewind button + "behind live". Headphones/lock screen: seek back.

**K.** Nothing scheduled → silence (unchanged, as Salem wants).

**L.** **10 waiting talks per member** (was 3); the shared queue has no limit. Traffic page 15 lists who uploads the most.

**M. Reports with ID numbers; delete by ID.** Members press **Report** on an episode (not on their own; a short reason; max 20 a day; no
duplicates while one is open). The report stores the episode and broadcast IDs (`UnionRadioReports`); members never see ID numbers. The top admin
deletes by ID on Traffic page 15 (`deleteEpisodeById`: file, plays, votes, comments, favorites, reminders, Top 3 picks; open reports marked
handled). The owner's own delete (`DELETE /api/episodes/:id`) uses the same clean-up and now answers 404 for an episode that is not theirs
(before it said "Episode deleted" without deleting anything).

**N. Favorites on the profile.** UnionRadio → Favorites: switch "Show my UnionRadio favorites on my profile" (off by default,
`users.radio_favorites_public`) and pick a **Top 3** (episodes or broadcasts, `UnionRadioTopPicks`). Profiles show it as "UnionRadio Favorites":
Top 3 covers with a play button + favorites newest first. A cover opens a **preview window** (cover + info, muted). **Un-mute** plays that episode
(a broadcast plays its newest aired one) and pauses the background radio and any other playing sound; **closing** brings back only what was
playing. The window goes inside the profile dialog (a modal dialog blocks clicks outside itself).

**P. White button backgrounds.** Not a front-page rule after all: the uHub's Tailwind runs with `preflight: false`, so a uHub button without its own
background class shows the browser's light grey. Fixed for the radio's body-level pieces (mini bar, preview) with `radioPortalRoot()` (a
`uhub-root dark` box with `display: contents`). Seen elsewhere: profile Add Friend / Block (Quest 89 has the one-line fix, waiting for Salem).

**Q.** The stale cards fix from 13.053 (cards update from their own copy) is in and tested again.

**R. Own emojis:** 24 original glossy-green SVGs, `includes/uhub/public/EmojisForUminionWebsite/GreenEmoji014…037Radio*.svg` (listen, pause, stop,
rewind 10, restart, go live, remind/reminding, favorite episode/broadcast, follow, record, lock/unlock talk, report, search, tag station, website,
volume, talk, radio set, Top 3, show on profile, new channel), plus Salem's GreenEmoji002/003/004/010/011/012/013 reused. **To change one, save a
picture with the same file name** (SVG; or change the address in `RADIO_ICONS` in `radio-ui.tsx`), rebuild.

**S2. The 44 WAVs** from `Folders4Claude\uploads` are in the preview's legacy archive (17 real WAV; 27 were WebM recordings named .wav with no length
inside, copied once to `<name>.fixed.webm` with the same sound). Preview only, never in git.

**Tests:** unit 114 pass / 5 skipped / 0 fail (new `streamed-uploads.test.mjs`; `meme-media` + `unionradio` tests updated for the retired player
and routes); API walk-through 32/32 (talk cap 10, shared queue, reports + duplicates + visitors, Traffic data + admin only, play problems,
showcase private/public/Top 3/≤3, owner/other/admin deletes, report handled, archive has legacy rows); browser 25/25 at 1400×950 with real mouse
clicks for the preview window (emojis load, live, U still while hub open, <Rewind, BEHIND LIVE, pause → resume where left, <<Rewind, Go live,
length note, Report form, keeps playing + U pulses with the hub closed, profile Top 3, preview muted → un-mute pauses the radio → close brings it
back with the profile still open, Traffic page 15, no page errors); phone 390–420 px: playback, rewind, restart, go live, layout. Front page: no
script errors at 1400/400 px. Served `uhub.js`, main chunk and CSS match `dist/`. Throwaway accounts (55) and their rows/files removed after a backup.

**To undo:** `index.ts`: back to the inline skip list (13.053 entry) and drop the `streamed-uploads` import; remove the guard line in
`meme-upload.ts`; delete `streamed-uploads.ts`, `unionradio-log.ts`, `unionradio-stats.ts` (+ the `addUnionRadioStatsRoutes` line in
`monitor.ts`, the `radio_events` table lines in `monitor-db.ts`), the new routes in `unionradio.ts` (play-problem, report, showcase) and
`startRadioHousekeeping`; `MAX_WAITING_TALKS_PER_MEMBER` back to 3; un-comment the four routes in `broadcasts.ts`; in the browser code remove
`UnionRadioPage` + its title, `setRadioHubOpen` from `App.tsx`, the new buttons and `RadioShowcase`/`ShowcaseSettings`/`RadioPreviewModal`
(radio-ui.tsx, UnionRadioView.tsx, RadioMiniBar.tsx, the user profile modal), the 24 SVGs; remove the `//` / `/* */` in `front-page.php`
around the 13.054 blocks (a copy of the page before this entry: scratchpad `front-page.before54.php`, or `git diff`); rebuild both. New tables/
column can stay (nothing else reads them). Preview rows: `node local-preview/seed-legacy-unionradio.cjs --remove`.

### 13.055 (2026-12-14): Green thumbs everywhere, member-made chat rooms, report groups + bans, who heard each airing, middle scrollbar (Salem's A–P)

**Why:** Salem's A–P message (UnionRadio big test round). Answers only (nothing changed): A (the 5 skipped tests), E (emoji folder), O (event date).

**Answers.**
- **A.** The 5 skipped tests are all in `uhub-api/tests/product-images.test.mjs`, kept as `test.skip` for history: they tested the product
  picture loading queue that 13.024 removed (no picture queues). They can be deleted with that file whenever Salem wants.
- **E.** Emojis live in `includes/uhub/public/EmojisForUminionWebsite/` (the build copies them to `includes/uhub/dist/EmojisForUminionWebsite/`),
  served as `/EmojisForUminionWebsite/...`.
- **O.** The front page's own date (front-page.php Parts 51/52, `#dateForAd001/002`) already moves itself: from the 25th it shows next month's
  24th. The uHub's top-left carousel card is different: init-data.cjs wrote its title ONCE into `UhubManagedCarouselItems` (marker
  `UhubCarouselDefaultsImported`), so it stays "Oct 24, 2026 (9am to 9pm)". Nothing changed; Salem will explain the wanted rule later.

**What changed.**
- **Protected PHP (Salem C):** `astra-child/front-page.php`, `functions.php`, `inc/uminion-traffic.php`, `local-preview/db.Conn.Ver01.php` and
  `local-preview/mu-plugins/uminion-lag-trace.php` are never changed without Salem's explicit OK (none were changed here).
- **Old PHP commented out (Salem D):** all 24 `includes/*.php` (old radio/video endpoints, VoteUp/Down, submitMp3, uploadRecordedAudio, logout…)
  are wrapped in `<?php /* OUT OF DATE, COMMENTED OUT (README 13.055) … */` and answer 410. All pass `php -l`. Their only callers in
  front-page.php are inside the 13.054 commented-out blocks, except the old "Logout" link in the old dropdown menu (front-page.php ~line 3733,
  protected, left alone; logout.php itself redirected to the old `/URTesting001/` page). Production mounts `/root/private-includes` over
  `includes/`, so production keeps its own copies until Quest 114.
- **Green thumbs (Salem K):** new `uhub-api/server/community-votes.ts`: net = dislikes − likes; net 5 = hidden (click to show), net 10 =
  reported to the admin automatically (reporter shown as "Automatic", stored as user 1 with `evidence.auto`), net 30 = deleted. One vote per
  member; the same thumb again takes it back. Used by chat messages (`ChatMessageVotes`, socket `voteMessage`), World Feed posts and
  episodes/talks (`voteEpisode` in broadcasts.ts; old up/down routes commented out). Hidden episodes/talks stop playing and keep their slot;
  "Play anyway" continues (`radio-engine.ts` `playHiddenAnyway`, UnionRadioView + mini bar). Browser: `components/GreenThumbs.tsx`
  (GreenEmoji002/003).
- **Message menu (Salem K):** clicking a chat message or World Feed post opens Reply / 👍 / 👎 / Block / Report (+ "Ban from my room" for a
  room maker). Replies show a quote of the message answered (`Messages.reply_to_id`, same room only). World Feed replies use the existing
  comments (now members only). Members never see IDs.
- **Member-made chat rooms (Salem K):** chat #10's "+ User Created Chatrooms" tab: signed-in members make a room (3–40 characters, unique
  name, 5 per member) in the old `user_chatrooms` table; rooms are `userroom-<id>` sockets. The maker (or the top admin) can ban someone from the
  message menu: they are pushed out and can't come back (`user_chatroom_bans`); the maker can lift it under "Banned people".
  New `server/user-chatrooms.ts`; `chat-rooms.ts` lets signed-in people (only) into `userroom-N`.
- **Logged out (Salem K + L):** likes, dislikes, replies, emojis, rooms, blocks and reports need an account. The World Feed shows
  "Log-in to: View & Use" instead of "No posts yet" (and the API sends guests no posts); Quest 115 removes it later.
- **Admin reports (Salem K):** Admin Hub → Reports has groups (UnionRadio, Chats, World Feed, People), shows reporter and reported with
  username + user id, and buttons: delete the content, ban from chats, ban from World Feed, PermaBan (and lift each). New switches
  `users.is_banned_from_chats` / `is_banned_from_worldfeed` (`site-bans.ts`). The OLD `users.is_banned_from_chatrooms` column blocks log-in
  (auth.ts) and was left alone. UnionRadio reports now go into the same `reports` table (episode / talk / whole broadcast, with IDs);
  `UnionRadioReports` is commented out; Traffic page 15 shows the same panel.
- **Who heard each airing (Salem G):** `unionradio-audience.ts`: every open tab says "I'm here (+ what I play)" every 30 s
  (`POST /api/unionradio/presence`, kept in memory 75 s). For each airing, logs.sqlite `radio_audience` keeps: listeners when it started,
  people on its channel when it started, listeners in total / peak / at the end, people on the site at start / end / peak / in total,
  joined and left during it, and on the whole time. Traffic page 15: "On the site now" and "Who heard each airing". Counts are of tabs.
- **Talk queue (Salem J):** shared talk queue (no limit before) now holds at most **500** (a new talk is refused when full); Traffic page 15 shows its peak for 24 h / 7 / 30 / 90 / 180 days / 1 year
  (daily max kept 400 days).
- **Toggle Transparency (Salem H):** while the hub is see-through, the big U pulses with the radio like when the hub is closed
  (`setRadioHubSeeThrough`).
- **Middle scrollbar TRIAL (Salem I):** the 10,000-button grid looks like a book: 2 columns, the scrollbar, 2 columns; the one scrollbar scrolls
  all four (desktop; phones unchanged). To turn it off: `BOOK_SCROLLBAR = false` in `features/custom-buttons/CustomButtonGrid.tsx` + rebuild.
- **Grey buttons (Salem M):** the profile's Add Friend / Block / Report / … (`PersonActions.tsx`) now match the dark palette. Cause everywhere:
  the `ghost`/`link` looks in `components/ui/button.tsx` have no background and the uHub has no reset, so the browser's grey shows (Quest 117).
- **Other people's episodes (Salem N):** no delete button (the API refuses too); they get quick 👍 / 👎 / ☆ / Report (`EpisodeQuickActions`).
- **Quests:** 113 (Security: audit uploads for the swallowed-upload failure), 114 (Security: delete the commented-out code once proven unused),
  115–117 (Optional: remove the World Feed log-in text, more reaction emojis, grey buttons everywhere).
- **Found + fixed during the big test:** (1) every popover (the menu behind clicked names, and the new chat / World Feed menus) was placed
  straight into `<body>`, outside `.uhub-root`, so it showed as loose white/grey buttons: popovers, selects and tooltips now go into one
  `.uhub-root` box (`lib/uhub-portal.ts`; UnionRadio's `radioPortalRoot()` uses it). (2) The 10,000-button box could not be scrolled at all
  in the test browser (its only snap point is the sticky grid, so `scroll-snap-type: y mandatory` pulled it back to page 1; HEAD has the
  same setting, so the old right-hand scrollbar is probably affected too): in the book look the browser snapping is off and the box settles
  on the nearest page itself 160 ms after scrolling stops. (3) Menu buttons got the person-button look (`menuGhost`); a member room's name
  has its own line in the room header.
- **Tests:** new `uhub-api/tests/community-votes.test.mjs` (Salem's 28/30 and 24/30 examples, 5/10/30, vote toggling, room names, bans, cap 500,
  presence). All: 124 tests, 5 skipped (A), 0 failed (the Testing01 migration test timed out once under load and passes alone).
  Preview walk-through (scratchpad, not committed): API 88 checks (86 + 2 corrected test mistakes rechecked: both fine): World Feed thumbs/
  replies/5/10/30 + Salem's two examples on the live route, reports with reporter + reported (#id), World Feed ban / chat ban / PermaBan and
  their lifts, admins can't be banned, friends request/accept/DM, non-friends can't DM, block (no DMs, no posts either way), chat replies +
  thumbs live + auto-report + delete at 30, member rooms (guests refused, unique names, maker-only ban, pushed out, can't come back, unban),
  episode thumbs (hidden at 5, slot kept, auto-report at 10, taking back un-hides), episode + whole-broadcast reports, no self-reports, no
  delete of others' episodes, favorites on/off show/disappear on the profile, 501st talk refused, presence, Traffic 15 data. Browser (headless
  Edge, real clicks) 46/46 at 1400 px: logged-out "Log-in to: View & Use", hidden post + click to show, post menu, Like (green emojis),
  reply, Toggle Transparency pulse on/off, middle scrollbar (drag + mouse wheel), no grey buttons, chat #10 rooms (make, go in, message menu
  styled, Like, reply quote, ban pushes out, banned list), other profile (quick actions, no Delete, Add Friend colour), hidden episode stops +
  Play anyway, Traffic 15 (on the site now, airings card, queue peaks, report groups), 0 page errors; phone 400 px: hub opens, no book
  scrollbar, no page errors.
- **Preview only:** 104 throwaway accounts `uur55…` (ids 740–843) with their posts, rooms, votes, reports and episodes, plus 30+ minutes of
  programming from 2026-12-14 22:07 UTC (copies of the preview's legacy test recordings: 4 shows on channels 1/3/4/5, 27 talks on channel
  2). They stay until Salem says to remove them (then: back up, delete ids 740–843 and their rows/files, like 13.054).

**To undo:** delete `community-votes.ts`, `user-chatrooms.ts` (+ its line in `index.ts`), `unionradio-audience.ts`, `GreenThumbs.tsx`,
`tests/community-votes.test.mjs`; un-comment the `// OUT OF DATE … 13.055` blocks (social-posts.ts guest votes + World Feed, broadcasts.ts
up/down routes, unionradio.ts + unionradio-stats.ts report routes, `UnionRadioReports` in db-types.ts + init-data.cjs, HealthPages report
table); remove the 13.055 parts of chat.ts, chat-rooms.ts, site-bans.ts, friends.ts, community.ts, unionradio.ts (presence route, cap check,
`onAirNow`), monitor-db.ts (`radio_audience`), and in the browser the chat modal, WorldFeed.tsx, FriendReportsPanel.tsx, HealthPages.tsx,
radio-engine.ts, radio-ui.tsx, UnionRadioView.tsx, RadioMiniBar.tsx, the profile modals, App.tsx, PersonActions.tsx, CustomButtonGrid.tsx +
index.css book block, `lib/uhub-portal.ts` (+ the `container` lines in popover/select/tooltip.tsx and
`radioPortalRoot` back to its own function), `menuGhost`; remove `MAX_SHARED_TALKS` and its check in unionradio.ts; `node scripts/schema-list.cjs`; rebuild both. For the 24 PHP files: `git checkout --
includes/*.php`. New columns/tables can stay (nothing else reads them).

### 13.056 (2026-12-14): UnionRadio takes the top while live, one-click unmute, tiles, share links, Admin Hub site settings, deletions you can undo (Salem's A–G + AA–RR)

**Why:** Salem's round-4 message (A–G, AA–RR), all approved. Answers only (nothing changed): AA, DD, EE, HH.

**Answers.**
- **AA ("I'm here"):** every open tab sends `POST /api/unionradio/presence` every 30 s with a random tab number (not the account), the channel
  and the episode it is playing. The server keeps it in memory for 75 s only; Traffic page 15 turns it into "on the site now" and the
  per-airing counts (`radio_audience`, counts only).
- **DD:** before 13.055 the **shared talk queue** (all members' talks waiting together) had no limit; each member was already capped at 10.
  It now holds 500.
- **EE:** CRLF vs LF are the two ways to end a line in a text file: Windows uses CR+LF (two characters), Linux/macOS only LF. Git and editors
  can switch them, so a file can look "changed" while no visible text changed (the pantry `dist` noise). Many repo files are CRLF; PHP is LF.
- **HH:** the 5 skipped tests (`uhub-api/tests/product-images.test.mjs`, `test.skip`) test the product-picture queue that 13.024 removed. They
  are safe to delete; not deleted (waiting for Salem's OK).

**What changed.**
- **A. Unmute + takeover.** New `features/unionradio/radio-takeover.tsx`. A site-wide **unmute** button (desktop: top-left corner of the
  avatar area, `data-unmute-corner`; phone: top right with an **ON AIR** chip) plays whatever is live; the first unmute of a visit opens
  UnionRadio#15. While something is live, **UnionRadio (player + tabs) replaces the UnionNews top** (welcome, GitHub link, logo, carousel); the
  World Feed and MemeBox stay. Desktop far-right column: a red **"Live now"** bar under its header. The old speaker moved into the unmute
  button. The top-left **Broadcast** button now opens UnionNews#14 (it was broken) and rests the takeover for 1 hour (browser
  `uhub:unionradio:takeover-snoozed-until`). Members can turn the takeover off (`users.unionradio_takeover`, on by default;
  `GET/PUT /api/my/radio-takeover`; switch in Settings and in My Broadcasts).
- **B. Section headers:** left arrow far left, title centred, extra buttons between the title and the right arrow, right arrow far right
  (`data-broadcast-header`, a 3-part grid).
- **C.** The bottom-left radio mini bar is gone (App.tsx portal commented out; `RadioMiniBar.tsx` kept until Quest 114).
- **E. UnionRadio view:** no Share tab; one tab row **On Air / Schedule / Archive / Favorites / My Broadcasts** (green mic; only the emojis on
  phones and in narrow boxes). **List / Tile** buttons replace the time-zone sentence; Tile is the default (browser `uhub:unionradio:view-mode`).
  Tiles: cover = episode's, else broadcast's, else random colours per broadcast with a gradient per episode (new each visit); desktop hover
  grows the tile, phone tap opens a small window; Play plays that episode ("Your pick") and the radio goes back to live afterwards
  (`playPicked` in `radio-engine.ts`). **Thumbs only after listening** (the browser remembers up to 500 heard episodes,
  `uhub:unionradio:heard`); comments, star and heart without listening. **Share links** per episode and broadcast
  (`/?unionradio=e123` / `b45`, `radio-share.ts`; opens the hub on it, then cleans the address bar). **My Broadcasts** is now inside UnionRadio
  (`MyBroadcastsTab`: your broadcasts with favourite counts, On air now / Coming up / Aired, the upload form; `GET /api/unionradio/my`). New
  routes `GET /api/unionradio/episodes/:id` and `/broadcasts/:id`. New icons GreenEmoji038–041. Optional Quest 119 (members pick tile colours).
- **F/GG/BB/QQ/JJ. Admin Hub → Site settings** (user id 1 only; new `server/site-settings.ts`, table `SiteSettings`, `GET/PUT
  /api/site-settings`; browser `lib/site-settings.ts`, panel `features/profile/SiteSettingsPanel.tsx`; read on page load):
  Advertise-upTop (off = the cover stops rotating and the top is about half height), Advertise-downBottom (off = the bottom bar is gone; on
  phones Friends/Close stay), default far-right store 1–30, ToggleLeftCarouselAds / ToggleRightCarouselAds, ToggleScrollBar (book in the
  middle, or the original right-hand scrollbar), account numbers for members (off by default; top admins always see them), and the
  **Monthly24th** card: background picture + editable words with `{date}` = the next 24th (from 00:01 on the 25th, next month's). This fixes
  the frozen "Next Union Event" card. Store titles now wrap instead of being cut.
- **UnionRadio top-left button:** gold with a moving shine (bottom-left → top-right); platinum while UnionRadio is open.
- **FF. Everything typed or uploaded into UnionRadio is cleaned** (`cleanRadioText`, `cleanWebsite` in `unionradio-rules.ts`): control,
  direction-flipping and zero-width characters and HTML tags are removed, then cut to length; websites must be real http(s) links without a
  login inside (`www.` gets `https://`); tags are cleaned. Covers go through the new `POST /api/unionradio/cover` (pictures only, 15 MB,
  redrawn by sharp as WebP, at most 1600 px, hidden photo details dropped; on the streamed-upload list). The old
  `POST /api/broadcasts/:id/episodes` accepts only files uploaded here (outside links refused) and real dates; episode comments are cleaned,
  max 1000, 404 for a missing episode, and respect the chat ban.
- **MM. Deletions can be undone.** Episodes, talks, chat messages, World Feed posts and comments deleted by votes (net 30), by the Admin Hub /
  reports or by the top admin's delete-by-ID are moved (with their votes, favourites, comments, reminders…) into the new
  **`DeletedContent`** table with `is_deleted = 1`, and disappear from the site. **To undo:** in uhub-sqlite-web set that row's `is_deleted`
  to **0**; within about 30 s it is put back with the same ids (`restored_at` + `restore_note` say how it went). Sound/picture files are kept.
  (A holding table instead of an `is_deleted` column on each table: 70+ queries read those tables and would each need a filter.) A member's
  own delete of their own episode is still a real delete. Favorites show "This has been deleted." for deleted episodes. New
  `server/soft-delete.ts`.
- **NN. No read receipts:** the API no longer sends `read_at` to the sender of a direct message (no screen showed it, but it was sent).
  UmiMatch already had none.
- **PP.** `ghost` / `link` buttons have a transparent background with white / orange text (`components/ui/button.tsx`); chat tabs orange when
  active. Quest 117 crossed out.
- **QQ.** Members no longer see account numbers (`#id`) in profiles unless the switch is on.
- **KK.** front-page.php's old "Logout" link is commented out (**Salem's OK for this one change**; `php -l` clean). `includes/logout.php` is
  kept; Security note in Quest 38.
- **Docs:** README section 20 "Where things live" (II); Quests 114 (CC: push the 24 PHP files once, then delete), 38 (KK), 63 (LL: what
  the site measures + draft wording), 118 (OO: app for Apple and Android, top of the optional extras), 119 (E), 117 done.
- **Found + fixed during the big test (RR):** (1) **the 30th dislike never answered** and nothing was deleted: the soft delete asked "does
  this table exist?" on the main database connection while its own transaction held SQLite's only connection, so it waited forever. It now
  asks through the transaction (and so does the undo). (2) The old episode route quietly dropped an outside sound link and saved an episode
  with no sound: it now refuses. (3) In the takeover the tab row was cut off ("My B…"): the takeover box now counts as a narrow box (emojis
  only). (4) With Advertise-upTop off, the top was squeezed to 37 px (buttons and avatar cut): it is now held at its half height.
- **Tests:** new `uhub-api/tests/round4-13056.test.mjs` (9). Three older source-text tests updated to the new code (marked out of date). All:
  133 tests, 128 pass, 0 fail, 5 skipped (HH). Preview walk-through (scratchpad, not committed): **API 57/57**: site settings (guests read;
  members, other top admins and guests refused; user 1 saves all; store 31, outside pictures, unknown keys and HTML refused; uploaded
  background accepted; back to defaults), takeover switch, FF (HTML / bidi / javascript: / login-in-link / tags / non-picture cover / outside
  cover / outside sound / comment cap / missing episode), share-link routes, My Broadcasts, favourites + hearting, soft delete by votes
  (episode, World Feed post, chat message live) and by admin ID with `deleted_by`, "This has been deleted", undo by flipping to 0 (episode +
  post, favourite comes back), chat report → PermaBan → refused → lifted, friends DM, no `read_at` for the sender, hidden at net 5.
  **Browser (headless Edge, real clicks) desktop 52/52, phone 44/44, 0 page errors:** mini bar gone, unmute corner / ON AIR chip, live bar,
  takeover + its tab row fits, World Feed stays, header layout, gold → platinum, first unmute plays and opens UnionRadio, one tab row (words on
  desktop, emojis on phone), List/Tile, tiles with covers/gradients, hover / tap window, thumbs locked until heard, share button, play → heard,
  share links for an episode and a broadcast (address cleaned), Broadcast button → UnionNews + 1-hour rest, member switch off, My Broadcasts
  as the host (+ form + switch), Admin Hub site-settings panel, every switch after a reload (compact top at half height, bottom bar gone,
  carousels gone, store 7, right-hand scrollbar scrolls, event words + December 24, back to defaults), store title wraps, no light-grey buttons.
  QQ checked in the code (the profile window is the only place showing `#id`).
- **Preview only:** throwaway accounts `uur56…` (ids 844–974, 131 accounts; the final seed is ids 969–974, programming from 2026-12-15 01:19 to about 02:30 UTC) with their
  posts, votes, reports, rooms, episodes and DeletedContent rows; one more hour of programming (copies of the preview's legacy test
  recordings) and the hosts `uur56hostx2f06` (first seed) and `uur56hostxim8c` (final seed), whose password Salem sets with the prompt script. They stay until Salem says to remove them.
  The site settings were put back to the defaults after the test.

**To undo:** delete `server/site-settings.ts`, `server/soft-delete.ts` (+ their lines in `index.ts`), `tests/round4-13056.test.mjs`,
`lib/site-settings.ts`, `features/unionradio/radio-takeover.tsx`, `radio-share.ts`, `NowPlayingBar.tsx`, `features/profile/SiteSettingsPanel.tsx`,
GreenEmoji038–041; un-comment the `13.056` OUT OF DATE blocks (App.tsx RadioMiniBar, the hub's CreateBroadcastView, front-page.php Logout link);
replace `softDelete(...)` calls with the old deletes (chat.ts, social-posts.ts, friends.ts, broadcasts.ts, unionradio-stats.ts); remove the
13.056 parts of unionradio.ts (cover/episode/broadcast/my routes, cleaners), unionradio-rules.ts, broadcasts.ts, friends.ts (`read_at`),
streamed-uploads.ts, radio-engine.ts (heard, playPicked), radio-ui.tsx, UnionRadioView.tsx, BroadcastView.tsx, carousels.tsx, the hub +
profile + settings files, AdminHub.tsx, CustomButtonGrid.tsx (`BOOK_SCROLLBAR` back), button.tsx, index.css 13.056 block; `node
scripts/schema-list.cjs`; rebuild both. Tables `SiteSettings`, `DeletedContent` and `users.unionradio_takeover` can stay (restore anything
still in `DeletedContent` first by flipping it to 0).

### 13.057 (2026-12-14): Salem's follow-up to 13.056 (A–M): 7-second minimum, admin-kept items stay, quiet "I'm here", mic-plus tab, phone admin + gold button, WooCommerce game plan

**Why:** Salem's message after 13.056 (A–M), all approved. Answers: C, F (below).

**Answers.**
- **C.** Yes: likes have no limit. At net 30 dislikes something is moved to `DeletedContent` (the members' safety valve). When an admin brings
  it back (flips `is_deleted` to 0), it is **never deleted automatically again**: people can keep liking and disliking it for ever (built now,
  `keptByAdmin` in `soft-delete.ts`). It still shows the "hidden by members, click to show" cover while it has net 5+ dislikes, and is not
  reported again (it was already reported once).
- **F.** "Kept in memory for 75 s" = a small list in the uhub-api program's working memory (RAM), one line per open tab (about 100 bytes);
  nothing about it is written to disk, and a tab drops off 75 s after its last note. 1,000 open tabs ≈ 0.1 MB. What is kept longer: one
  summary row of counts per airing (`radio_audience`, 400 days) and the daily/monthly totals. The real cost was elsewhere and is fixed now:
  every note was also written as one raw row in the 7-day request log (2,880 rows a day per open tab); now these notes (and the browser-health
  notes) are only counted in the daily totals (`QUIET_ROUTES` in `monitor.ts`), and a hidden tab that plays nothing stays quiet.

**What changed.**
- **D. At least 7 seconds** for every episode and talk (upload, recording and the old My Broadcasts route): the server refuses with
  "Min Upload Time: 7-Seconds Please" (`MIN_UPLOAD_SECONDS` in `unionradio-rules.ts`), and the form checks the length first and shows that text
  in a grey + orange toast (`lib/uhub-toast.ts`, same box as the cart toast). The form's hint says "At least 7 seconds".
- **E.** The My Broadcasts tab is the green mic + a bright orange **+** (no words; black + while its tab is open so it shows on the orange).
  The tab row stays one row as long as it fits, then emojis only, then wraps into 2–3 rows (it no longer scrolls sideways).
- **G.** The 5 skipped tests (and their helper) were deleted from `tests/product-images.test.mjs`.
- **I.** The phone's top-row UnionRadio button is gold, platinum while UnionRadio is open (same as desktop).
- **J.** Phones: top admins (like user id 1) get an **Admin** button right of **More** in the bottom bar (members never see it). It opens the Admin
  Hub; the Admin Hub on phones also has **Traffic** (phones have no top-left Traffic button). Every Admin Hub button was clicked on a phone:
  each window opens on top and fits the screen.
- **M.** Quest 118 (apps) is its own **Part 5: Apps for Apple and Android**, after Security; Optional Extras is now Part 6, the very last quest Part 7.
- **L.** README section 21 "WooCommerce game plan" + a pointer at the top of Quests Part 2.
- **Found + fixed during the big test:** (1) a shared link (`?unionradio=e…`) lost its episode about 1 load in 6: the screen is built twice while
  the page starts and the first copy took it alone; now every copy in the first 10 s gets it (12/12 after the fix). (2) On phones the Traffic
  window opened behind the Admin Hub: the Admin Hub now closes first.
- **Lag (Salem's goal 0.33–0.50 s per click; measured inside the page, click → screen updated):** desktop: open the uHub 0.03 s, unmute →
  UnionRadio 0.34 s, List / Tile 0.14 / 0.09 s, Archive 0.08 s, tile window 0.14 s, Broadcast → UnionNews 0.20 s, My Broadcasts 0.19 s,
  Admin Hub 0.14 s, Site settings 0.29 s; longest freeze 0.23 s. Phone: every click 0.02–0.12 s, longest freeze 0.14 s. Page: HTML ready
  0.16–0.20 s, fully loaded 0.50 s (phone) / 0.77 s (desktop, the pictures). The browser test now fails any click slower than 0.75 s.
- **Tests:** `round4-13056.test.mjs` 12 (7-second rule, admin-kept items, quiet notes); `mobile-dashboard.test.mjs` knows the new phone
  Admin button and the gold UnionRadio button. All: **131 tests, 131 pass, 0 skipped**. Preview walk-through (scratchpad): API **63/63**,
  browser desktop **57/57**, phone **65/65**, 0 page errors.
- **Preview only:** more throwaways `uur56…` (up to id 1066). The host for Salem's check is `uur56hostx1gpm` (3 broadcasts, 12 episodes: aired,
  on air, coming up; 2 talks); its password was given to Salem in the chat only (Salem's instruction), never written to a file. Fresh
  programming from 2026-12-15 02:57 UTC.

**To undo:** remove `MIN_UPLOAD_SECONDS`/`MIN_UPLOAD_TEXT` and their checks (unionradio-rules.ts, broadcasts.ts, UnionRadioView.tsx),
`lib/uhub-toast.ts` + its CSS; `keptByAdmin` and its 3 uses; `QUIET_ROUTES` (monitor.ts) and the hidden-tab line in radio-engine.ts; the
`data-radio-plus` tab + CSS (back to the word "My Broadcasts", `flex-nowrap overflow-x-auto`); the phone Admin button, `onOpenTraffic`, the
phone gold classes; `clearSharedRadio` / the 10-s window in radio-share.ts; `git checkout` the two test files; move Quest 118 back and rename
the parts. Rebuild both.


### 13.058 (2026-12-15): Salem's round 5 (A–U, AA–GG): channel 2 fixed, purple controls + header ticker, umiMail, Broadcast editor, Play All, store titles, phone banners

**Why:** Salem's message after 13.057 (A–U, AA–GG), all approved ("Please implement alllllll").

**Answers.**
- **D / R. Why channel 2 said "This sound could not start" and a queued talk played nothing.** The files were fine: real AAC `.m4a` and
  Opus `.webm`, the server answers byte ranges (206), and a fresh browser played every one. The errors always came 1–3 s after a switch. The
  engine kept a second, hidden `<audio>` that "pre-loaded" the same file at the same time, and the browser sometimes gave up on the real
  player while the hidden one held the file. There was also no second try, and an error from the *previous* file (after switching) was
  reported as a failure of the new one. Fix (`lib/radio-engine.ts`): the hidden preload player is gone (commented out); warming a file now
  downloads it into the browser cache with `fetch` (files over 15 min are skipped); an error from a file that is no longer playing is
  ignored; a real error gets **one retry** after 0.7 s (at the live point or the saved position); only then the message appears, now with the
  browser's reason, the file and "after one retry". Checked: a freshly uploaded talk and the queued talk both played on channel 2 with 0
  browser errors and 0 `play_error` rows.
- **S. The three buttons:** palm tree = slot 4 **Million-Pixel#23** (user 1 only for now; turns into a skull while open); ship wheel = slot 6,
  a placeholder (disabled); projector "lamp" = slot 15, a placeholder (disabled; toggles to a picture icon).
- **AA.** Yes: an item an admin brings back still shows the "hidden by members, click to show" cover while it has net 5+ dislikes, and is never
  deleted automatically again (13.057 `keptByAdmin`).
- **BB.** Yes: one vote per member per item. Each votes table has one row per (member, item); clicking the same thumb again takes the vote back,
  clicking the other thumb switches it.

**What changed.**
- **A.** On Air channel tiles are a grid of small tiles (about 66 % smaller; `uhub-radio-channel-grid`, 104–120 px wide).
- **B.** The desktop unmute button has a see-through background.
- **C.** List / Tile buttons are emoji-only on their own line at the right (words kept for screen readers); the tab words are back
  (Live Now / On Air, Schedule, Archive, Favorites); the My Broadcasts tab shimmers gold ↔ platinum (`uhub-radio-tab-shimmer`), orange
  gradient while open.
- **D.1.** Purple controls left of the UnionRadio#15 / My Broadcasts header title, only while something plays: ◀ ▶ channel, Pause, Stop,
  <Rewind, <<Restart (`RadioControlGroup` in `NowPlayingBar.tsx`).
- **D.2.** The header title is a vertical ticker (`radio-header-ticker.tsx`): title → now playing → episode → broadcast, every 4.5 s; any purple
  control jumps it to "now playing" (`jumpTickerToNowPlaying`).
- **E.** Admin Hub → Site settings: "Advertise up top (phones)" switch and a phone banners list (up to 20, https links only; a banner with a link
  opens it in a new tab).
- **F / G / I.** Unmute (and Listen) switches the far right to **#15** and opens it; the LIVE NOW bar shows only there, with the purple controls;
  a now-playing bar sits above Store 15.
- **H.** Admin Hub → Site settings **page 2**: a title for each store 1–30 (60 characters; empty = "Store NN"). `storeTitle()` in
  `lib/site-settings.ts`.
- **J / K.** The UnionPolitic filter, the "No candidate cards" text and the empty boxes are commented out (the box hides when there are no cards);
  they come back with the new **UnionPolitic#19** quest category.
- **K / Q.** The takeover switch is gone from My Broadcasts (commented out; the member setting still exists). New icons: calendar (Schedule),
  three stars (Favorites), easel (Edit) = `GreenEmoji042–044Radio*.svg`.
- **L.** The heart button is red even when not clicked (black outline until clicked).
- **M.** Orange gradient (`uhub-orange-gradient`); Pause buttons are see-through and turn orange only while pressed.
- **N.** "Share Broadcast" works and is named so. **Edit Br. & Ep. Imagery** opens a window (`BroadcastEditor.tsx`): broadcast name (3 renames,
  followers + favoriters are told by umiMail), description, cover, banner, logo (pictures up to 15 MB); pick an episode: before it airs = name,
  description, cover; after = description (shows "Description Edited") and cover; delete a broadcast (moved to `DeletedContent` with its
  episodes). Nothing can be edited while it is live (409). Server: `/api/unionradio/broadcasts/:id/details` (GET/PUT), `DELETE
  /api/unionradio/broadcasts/:id`, `PUT /api/unionradio/episodes/:id/details`.
- **N. umiMail** (new): every member has `u<name>@umiMail.com` inside the site (not real email). Settings (gear) → umiMail: Inbox, Saved, Sent,
  write, reply, save, delete, block an address. The gear turns into a white envelope with a red dot when something is unread. Followers get a
  notice when someone they follow posts an episode, broadcast, World Feed post, MemeBox post or store item. Mail is kept 3 days, saved mail 3
  years; 50 sent per day; blocked members can't mail each other. Server `uhub-api/server/umimail.ts` (table `UmiMail`, hourly cleanup); browser
  `features/umimail/UmiMailPanel.tsx`, `lib/umimail.ts` (unread count every 2 min, only while the tab is visible; `/api/umimail/unread` is
  in `QUIET_ROUTES`).
- **O.** **Play All** on each of your broadcasts, with a > / < toggle (oldest first or newest first); when it ends the radio goes back to live
  (`playAll()` in the engine).
- **P.** "Coming up" shows tiles by default, with its own List / Tile toggle.
- **CC.** Phones: admins get a **Traffic** button in the bottom bar (6 columns).
- **Schema** (`init-data.cjs`, 13.058 block): `UserBroadcasts.description`, `banner_url`, `logo_url`, `title_edits`;
  `UserBroadcastEpisodes.description_edited_at`; new table `UmiMail` (2 indexes). The schema guard says 77 tables / 548 columns, all OK.
- **Logs:** `broadcast_renamed`, `broadcast_deleted` radio events (Traffic page 15).
- **Lag (goal 0.33–0.50 s; measured in the page, click → screen updated):** desktop: open the uHub 0.02 s, unmute 0.24, Pause → ticker 0.03,
  gear → umiMail 0.10, open a mail 0.04, UnionRadio 0.24, My Broadcasts 0.28, editor 0.13, Admin Hub 0.10, Site settings page 2 0.21; longest
  freeze 0.39 s. Phone: every click 0.02–0.15 s, longest freeze 0.17 s. Page: HTML ready 0.18 s, fully loaded 0.48 s.
- **Tests:** new `round5-13058.test.mjs` (6); 5 test files updated for the new strings / a umiMail stub. All: **137 tests, 137 pass, 0
  skipped**. Preview walk-through (scratchpad): API **49/49**, browser desktop **43/43**, phone **33/33**.
- **Preview:** the throwaways of 13.053–13.058 were deleted by restoring the preview from the `uminion-preview-backup_*_before_proddata` volumes
  (see the end of this entry).

**To undo:** in `radio-engine.ts` bring back `preload` + the old `preloadFile` (commented out) and remove `retriedOnce` / the src check;
delete `umimail.ts` (+ its 2 lines in `index.ts`, its `notifyFollowers` calls in broadcasts.ts, social-posts.ts, memes.ts, products.ts,
unionradio.ts, and the QUIET_ROUTES line), `features/umimail/`, `lib/umimail.ts`, the gear mail icon in `CustomButtonGrid.tsx`;
delete `BroadcastEditor.tsx`, `radio-header-ticker.tsx`, `RadioControlGroup`, the broadcast/episode details routes in `unionradio.ts`, the
`broadcast` kind in `soft-delete.ts`; remove the 3 new site settings (+ page 2 and the phone banners manager); bring back the commented-out
politics filter, takeover switch, NowPlayingBar and tab CSS; delete the 13.058 CSS block in `index.css` and the 3 SVGs; `git checkout` the
changed tests. The new columns/table can stay (unused). Rebuild both.

### 13.059 (2026-12-15): Salem's round 6 (A–II): recorded talks play, Go-Live! + unionTV#15, camera, 18+, My stuff + account delete, Admin Hub pages, logins locked after 5 tries, security headers

**Why:** Salem's message after 13.058 (A–II), all approved. HH: nothing commented out earlier was deleted ("we havent pushed yet so dont delete").

**Answers.**
- **A. Why a recorded talk said "The sound could not start".** Recordings from the browser's microphone are WebM/Opus (Chrome, Edge,
  Firefox) or MP4 (Safari), and some browsers could not play the WebM they had recorded themselves from the middle of the file (the live
  point). Fix: the server now turns every recording (and any WebM/OGG upload) into AAC `.m4a` with ffmpeg before it airs
  (`unionradio.ts`, the `aac m4a` step), and the player gets one more try with a fresh address after a "not supported" answer. Heavy logs
  stay on, as Salem asked: every upload, play, error and retry is written with the browser's details (what it can play, the file's first
  bytes, the player's state, a timeline of events) to the new `media_debug` table in `logs.sqlite`. Admins read them in Traffic → page 16
  "unionTV + diagnostics". Checked in a real browser: a 9-second microphone recording uploaded, became `.m4a`, and played (time moving,
  no message) on desktop and phone.
- **B.2.1 Go-Live!** goes on **channel 1 when nothing else is on, otherwise channel 3** (other shows then start at 4). When something is
  playing, the picture shows in UnionRadio's Live Now page and the takeover panel. **Someone who is not listening sees it start muted** in the
  takeover spots: on phones the "Coming Soon This Week!!!" spot, on desktop the takeover panel (`watchVideoMuted()` in the engine). It never
  interrupts something you chose, never unmutes, and stops when no video is on. "🔇 Tap for sound" unmutes it.
- **The `+18` badge covers the phone's "More" button** (bottom-right, as asked). Taps go through it to "More".

**What changed (by Salem's letters).**
- **A.** The talk button says **"Add My Recording to the UnionRadio#15 Queue"**. Recordings → `.m4a`; diagnostics as above.
- **B.1 / B.2 / B.2.8.** The upload form groups the kinds under **UnionRadio#15** (Share-A-Thought, unionRadio#15) and **unionTV#15**
  (Go-Live!, unionTV#15); each kind's description sits in the yellow length note.
- **B.2.1 / B.2.3 Go-Live!:** up to 10 minutes, from the camera: **Start camera** (permission is asked only then) → preview → **Record /
  Stop / Retry / Switch camera**; max 600 s; MP4 when the browser can, otherwise WebM. Every video is turned into MP4 (H.264 + AAC,
  "faststart") by a background worker, one at a time (`processing = 1` until done; it airs after that). 100 Go-Lives a week per member.
- **B.2.2 unionTV#15:** shows (3 per member; radio broadcasts stay at 7) and episodes (MP4/MOV, up to 60 minutes). Shows and episodes can
  be favorited and **followed**; title renames (3 each) send umiMail to followers and favoriters. Anyone can watch; creating needs log-in
  (see B.2.9).
- **B.2.4 Traffic page 16 "unionTV + diagnostics"** (admins only): Go-Lives, unionTV episodes and shows, anonymous / logged-out / 18+ counts, views (from who-heard-each-airing), play problems, what is processing or waiting, and the media diagnostics. Logs: raw
  7 days, errors 90 days, as before. **Logs now live in their own Docker volume**: `uhub_logs` (production) / `preview_uhub_logs`
  (preview), mounted at `/app/logs` (`LOGS_DIRECTORY`). The old `data/logs.sqlite` is moved there once, on the first start.
- **B.2.5 Net dislikes** (−5 hides, −10 reports to the admins, −30 deletes into `DeletedContent`) now also cover **Go-Live!, unionTV#15 and
  MemeBox posts** (MemeBox: "Show anyway" cover; `auto_reported` column). Admin Hub → Reports: groups "unionTV" and "MemeBox", **Undelete**,
  **Ban visitor / Lift visitor ban** (for logged-out posters), plus the existing ban and PermaBan. A listeners' delete at −30 now leaves the
  automatic report **open** so admins see it (an admin's or owner's delete still closes it).
- **B.2.6** Button 15 (projector) is enabled: copper gradient, white icon; clicks alternate **Go-Live! → unionTV#15 → Go-Live! …** and open
  My Broadcasts with the form on that kind (`radio-upload-pick.ts`).
- **B.2.7 "Post Anonymously?"** on uploads and new shows: members see "Anonymous"; admins still see who it was (`anonymous_admin_view`).
  Logged-out posters get a random browser mark (`AnonymousPosters`, cookie `uhubAnonPoster`; their address is stored only as a one-way hash).
- **B.2.9 Admin Hub** is split into 3 pages: Pictures + carousels / Members + reports / Site + traffic. Site settings page 3 "Posting":
  **"Only Logged in Users can use: Share-a-Thought"** and **"… Go-Live"** (both on by default). Off = logged-out visitors may post that kind
  (at most 30 a day per connection); episodes and unionTV#15 always need log-in.
- **C. "Is this 18+?"** toggle: yes by default for Share-A-Thought and Go-Live!, no for episodes and unionTV#15. While an 18+ item airs, or
  an airing item drops to net −5, a big white **+18** with a black outline sits at the bottom-right of the page.
- **D.** Radio and TV share one database and one uploads volume; the code keeps them apart by `kind` / `medium` (folders
  `uploads/unionradio` and `uploads/uniontv`), so they can be split later.
- **AA. Draft uminionMail** (Admin Hub → Members + reports, user 1 only): subject + message, confirmed twice, sent to every account's umiMail
  (`POST /api/umimail/announce`).
- **DD. Settings → My stuff:** everything you made (MemeBox, UnionRadio, unionTV, World Feed, comments, chat), newest first, each with
  **Delete** (moved to `DeletedContent`). **Delete my account** asks "Are you sure you wanna delete everything? Please re-enter your Password
  if so:" → everything is moved to `DeletedContent`, friends and UmiMatch are removed (a copy is kept in `DeletedUserAccounts`), email/phone/
  pictures/password are blanked, and the username stays taken forever (sign-up now refuses a taken name in any upper/lower case). User 1
  cannot delete itself. Server: `uhub-api/server/my-stuff.ts`; browser `features/profile/MyStuffPanel.tsx`. (The old delete is commented out.)
- **EE. Limits:** titles 60 characters, descriptions 5,000, **pictures 15 MB** everywhere (store products, badges, banners, store images,
  covers, profile photos, MemeBox pictures). Every picture upload now goes through one checker, `uhub-api/server/safe-picture.ts` (JPG, PNG,
  GIF, WebP only; re-saved by sharp, so a fake or broken file is refused). Member MemeBox videos: up to 2 GB (user 3 keeps 50 GB).
- **FF. Security:**
  - Quest 121 #1: request bodies are limited to **1 MB** (they were 50 GB); MemeBox comments with a picture 21 MB.
  - Quest 121 #3: `X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, no `X-Powered-By`, and a
    **Content-Security-Policy in report-only mode** (nothing is blocked yet; reports go to `/api/csp-report` and the API log).
  - Quest 121 #6: the World Feed cookie is `secure` in production.
  - **Quest 29: 5 wrong passwords → that username AND that connection are locked for 3 hours** (even the right password is refused, with a
    clear message). Table `LoginAttempts`.
  - **Sign-ups: at most 10 accounts per connection in 30 days, 20 ever** (`SignupsByAddress`, address stored as a one-way hash). The
    preview on your own computer is not counted (no public address).
- **GG. Quests:** 113, 34, 74, 35 (Socket.IO only accepts uminion.com / www and, outside production, the preview's own address), 37 (pantry:
  adding needs log-in, changing/deleting needs a high-high admin; it now asks uhub-api who you are instead of reading the token itself),
  40 (preview/production guard, see below), 115 (logged-out visitors can read the World Feed; posting, replying, voting still need log-in),
  120 (accessibility, part: a visible focus ring, less motion for people who ask their system for it), 61/64/72 (see "Code health").
- **Quest 40 guard:** `UMINION_ENVIRONMENT` is `production` in `docker-compose.yml` and `preview` in `docker-compose.preview.yml` (uhub-api and
  pantry-api). On start each API writes that word into its data volume (`.uminion-environment`) the first time, and **refuses to start** if
  the volume says something else. So the preview can no longer run on production data or the other way round. A volume with no mark (the
  production volume on its first start after the push) just gets one.
- **BB.** Quests file: Part 6 is "unionDrive#16 & UnionPolitic#19: 122."; ship-wheel note added.
- **II.** All throwaways from before Salem's message were removed by restoring the preview from the backup volumes; new ones were made for
  this test and removed the same way at the end (see "Preview").

**Code health.**
- **Quest 61** (tests in the production image): the API tests run inside the Linux image's build stage (Node 22, the same native modules as
  production): **132 pass; the 10 that fail are the deploy-script tests**, which drive `bash` and `git`, and the image has neither. On
  Windows all **144 pass**.
- **Quest 64:** `index.css` notes "THIS MIGHT NOT BE GETTING USED" on 5 rules whose classes nothing uses any more (nothing deleted).
- **Quest 72:** the z-index ladder is written at the top of `index.css` (an inventory; nothing was moved).
- **Upload inventory test** (`tests/upload-inventory.test.mjs`): lists the 14 routes that take files; a new upload route that isn't on the
  list fails the test.

**Compose changes (production needs them on the push).** `docker-compose.yml`: uhub-api gets `UMINION_ENVIRONMENT: production`,
`LOGS_DIRECTORY: /app/logs` and the volume `uhub_logs:/app/logs` (+ top-level `uhub_logs:`); pantry-api gets `UMINION_ENVIRONMENT: production`.
`docker compose up -d` creates the new volume by itself. The Dockerfile makes `/app/logs`.

**Tests.** New `round6-13059.test.mjs` (5) and `upload-inventory.test.mjs` (2); 8 test files updated (new stubs, 15 MB, the projector
icon). All: **144 tests, 144 pass**. Preview walk-through (scratchpad, fresh throwaways): API **63/63**, browser desktop **23/23**, phone
**19/19**, phone takeover checked separately.

**Lag (goal 0.33–0.50 s; click → screen updated, in the page).** Desktop: open the uHub 0.02 s, UnionRadio 0.01, projector → Go-Live! form
0.05, → unionTV#15 form 0.04, Start camera → live picture 0.14, Settings 0.07, Admin Hub 0.05, its pages 0.03, Site settings 0.06, Traffic
0.04; longest freeze 0.19 s. Phone: every click 0.02–0.18 s, longest freeze 0.15 s. Page: HTML ready 0.24–0.33 s, fully loaded
0.39–0.49 s. API: sign-up 0.10 s, upload 0.16 s, everything else under 0.04 s.

**Preview.** Restored from the `uminion-preview-backup_*_before_proddata` volumes (removes every throwaway), then one fresh host was made
for Salem's check (its password was given in the chat only). ~~The restored preview has no user 1, so Site settings and Draft uminionMail
can't be opened there without making one.~~ (out of date, 13.060: Salem's host is now user 1 in the preview.)

**To undo:**
- **Server:** delete `my-stuff.ts`, `safe-picture.ts`, `round6-13059.test.mjs` and `upload-inventory.test.mjs`.
- In `index.ts`: bring back the commented-out 50 GB parsers, the old Socket.IO config and the old `/api/account/delete`; remove the
  headers/CSP block, `/api/csp-report`, the environment guard and the `my-stuff` line.
- In `auth.ts`: remove the lock / sign-up-limit code and the lower-case name check.
- In `site-bans.ts`: remove the `deleted` flag.
- Bring back the commented-out code in `unionradio.ts`, `products.ts`, `meme-upload.ts`, `user-photos.ts` and `pantry-api/server/index.ts`.
- In `unionradio-rules.ts` the 13.059 kinds and limits can stay (unused once the form is back).
- **Browser:** bring back the commented-out `UploadForm` and the `<audio>` player line in `radio-engine.ts`; remove `watchVideoMuted`,
  the +18 badge, `radio-video.tsx`, `radio-upload-pick.ts`, `MyStuffPanel.tsx`, `DraftUminionMail.tsx`, the Admin Hub category tabs, Site
  settings page 3 and Traffic page 16; set button 15 back to disabled.
- **Compose:** remove `UMINION_ENVIRONMENT`, `LOGS_DIRECTORY` and `uhub_logs` (the logs then go back to `data/logs.sqlite`; copy the file
  back from the volume first).
- The new tables and columns can stay (unused). Rebuild both.

---

### 13.060 (2026-12-15): Salem's follow-up to 13.059 (A–J): World Feed visitors switch, +18 only on the front page, 3 new quests, preview = Salem's admin only

**Why:** Salem's message after 13.059 (A–J).

**What changed.**
- **A. World Feed visitors switch** (Quest 115 made switchable): Admin Hub → Site settings → page 3 "Posting" → **"Logged-out visitors can
  read the World Feed"** (user id 1 only; on by default = 13.059's behaviour). Off: visitors get "Log-in to: View & Use" and the server sends
  them no posts (`worldFeedVisitorsCanRead` in `site-settings.ts`, checked in `social-posts.ts` `/api/feed/world` and `WorldFeed.tsx`).
- **I. The +18 badge** shows only on the front page (by the big U) while the uHub is closed; the uHub covers it and it hides while the uHub
  is open (`!state.hubOpen` in `updateAdultBadge`, layer 99000, below the uHub's 100000). So it no longer sits over the phone's "More" button.
  For that, the radio engine now asks `/api/unionradio/now` once 3 s after the page loads (visitors too) and then every 60 s (and at the next
  start / end of an airing) while the uHub is closed and the tab is visible. It never did that before for visitors; the answer is small
  (about 15 ms).
- **B / C / J. New quests:** 134 (make sure the visitor address used for limits can't be faked; security, top), 135 (which recordings from
  other phones and computers to accept; security, "nowish"), 136 (optional: members' video limit 2 GB → 5 GB or more).
- **F. Preview data:** the preview was restored from the backup volumes again (every throwaway and its files and logs removed); Salem's own
  host account was put back as **user id 1 with all admin rights** (copied as it was, password unchanged; its name and password are not
  written anywhere in the repo, Salem keeps them).
- **Tests:** `round6-13059.test.mjs` +1 (the switch and the badge rule). All **145 / 145**. Preview: World Feed switch 6/6 (guest, member,
  non-owner refused, page text both ways), badge 3/3 (hidden while the auto-opened uHub shows, shown after closing it, hidden again on open).

**To undo:** remove `worldFeedVisitorsCanRead` (server + browser settings, the panel toggle, the check in `social-posts.ts` and
`WorldFeed.tsx`); in `radio-engine.ts` remove `&& !state.hubOpen`, set the badge's z-index back to 2147483000, remove
`FRONT_PAGE_CHECK_MS`, the `frontPage` lines in `schedulePoll`, the `schedulePoll()` in `setRadioHubOpen` and the 3-second start-up check at
the end of the file; rebuild both.

---

## 14. Hostinger VPS explanation (by Salem)

> Written by StorytellingSalem (Union Secretary of the Uminion Union and Head Developer). This is the authoritative description of the live Hostinger VPS: read it before touching Docker, volumes, nginx or credentials on the server. Salem owns this section.

**UMINION VPS DOCKER DOCUMENTATION**
Document date: 2026-12-10

### Purpose

This document describes the protected Docker applications, their data, storage and relationships on this VPS after the recovery and cleanup work.

### Protected applications

#### 1. uminionclassicv001

This is the primary version 3 application stack serving uminion.com.

Known containers:

- `uminionclassicv001-wordpress-1`
  WordPress and WooCommerce website container. It reads the WordPress files and connects to the shared MySQL container for the uminiondb database.
- `uminionclassicv001-uhub-api-1`
  uHub API container. It serves the uHub application API and reads the active uHub data volume mounted inside the container at `/app/data`.
- `uminionclassicv001-memebox-sqlite-web-1`
  Memebox web/database interface service. It works with the active uHub data volume and the Memebox database.
- `uminionclassicv001-uhub-sqlite-web-1`
  SQLite web interface for uHub SQLite data. It is an administration/inspection interface, not the public WordPress site.
- `uminionclassicv001-sqlite-web-1`
  SQLite web interface associated with the version 3 application data.
- `uminionclassicv001-pantry-api-1`
  Pantry API. It reads the Pantry SQLite database from the Pantry data volume.

Important recovered live data:

- Pantry database: 5,705 records
- Memebox: 81 posts, 85 images, 3 comments, 2 favorites, 2 post votes and 1 comment vote
- Union News 14: 214 broadcast records and 215 image files
- Shared version 3 users and uHub product data

Important active volumes:

- `uminionclassicv001_uhub_data`
  Active uHub data. It contains the active memebox.sqlite, the general database.sqlite, user/product data and broadcast-images.
  - The active Memebox database is: `/var/lib/docker/volumes/uminionclassicv001_uhub_data/_data/memebox.sqlite`
  - The general uHub database is: `/var/lib/docker/volumes/uminionclassicv001_uhub_data/_data/database.sqlite`
  - Union News 14 image files are under: `/var/lib/docker/volumes/uminionclassicv001_uhub_data/_data/broadcast-images/`
- `uminionclassicv001_pantry_data`
  Active Pantry data volume. The live Pantry SQLite database is: `/var/lib/docker/volumes/uminionclassicv001_pantry_data/_data/database.sqlite`
- `uminionclassicv001_wordpress_html`
  WordPress application files and uploads volume used by the version 3 WordPress container.

### WordPress and WooCommerce

The WordPress container connects to the shared MySQL container. The WordPress database is named uminiondb.
The database contains WordPress, WooCommerce products, product variations, product metadata, pages, posts and settings.

At the time of this documentation:

- WooCommerce products: 144
- Product variations: 72

The current WordPress files are stored in the protected WordPress volume above.

#### 2. Shared MySQL

Container:

- `container_uminionmysql`

Role:

- MySQL database server used by WordPress/WooCommerce and other application databases on this VPS.
- It contains the uminiondb WordPress/WooCommerce database.
- It also contains other databases that may be used by the application stack.

Protected volume:

- `uminionmysql_db_data`

Do not remove or recreate this container or volume without updating every dependent application first.

#### 3. phpMyAdmin

Container:

- `uminionmysql-phpmyadmin-1`

Role:

- Web administration interface for MySQL.
- It is not the database itself. The database remains in `container_uminionmysql` and `uminionmysql_db_data`.
- It may be stopped without deleting the MySQL data, but it is intentionally being kept.

#### 4. WeBuild

Project/container:

- `webuildwebsitesandappsdotcomversion002-app-1`

Role:

- Separate protected application.
- It must remain functioning independently of uminionclassicv001.
- Its current application files are stored through its project configuration and bind-mounted paths, rather than being treated as version 3 recovery data.

### Protected host directory

- `/root/private-includes`

This directory is important and must not be deleted, renamed or included in broad cleanup commands.

### Nginx

- Main configuration reviewed: `/etc/nginx/sites-available/uminion`
- uminion.com and www.uminion.com remain active.
- page004.uminion.com and page005.uminion.com were isolated to return HTTP 404 instead of serving the main WordPress site.
- The old page001-page005 routes were retired/disabled as part of cleanup.

### Removed retired projects

The following retired Compose projects and their project resources were removed after recovery:

- mainuhubfeaturev001
- millionpixelwebsitev001
- salemsrunforoffice2026v001

Detached volumes associated with retired projects were also removed after the recovery data was saved externally.

### Current safety rules

Never use these casually:

- `docker volume prune`
- `docker system prune --volumes`
- `docker compose down -v`
- `docker builder prune`
- `docker volume rm` on a protected volume

The protected application data is in named volumes and bind-mounted directories. Containers can be recreated, but deleting the wrong volume deletes persistent data.

### Docker image storage explanation

The `docker system df` result showed:

- Images total: 5.532 GB
- Images reclaimable: 3.338 GB
- Build cache: 571.4 MB reclaimable

Reclaimable image space is image data Docker believes is not referenced by any active container. It is usually old image layers left by older builds or replaced images. It is separate from the protected volumes, databases and bind-mounted application files.

Reclaimable does not mean that it is safe to delete blindly while more Docker changes are planned. It can be cleaned after credential rotation and after confirming the protected applications still start from their current Compose files.

The build cache is temporary data used to speed future Docker builds. Clearing it does not delete named volumes, but future builds may take longer and download/rebuild layers again.

### Credential rotation dependencies

Credentials must be rotated in a controlled order:

1. Inventory where the database user, database password and application secret are referenced.
2. Create or confirm an external backup before changing anything.
3. Create a new MySQL password or credential without deleting the old credential yet.
4. Update the dependent WordPress and application environment/configuration files.
5. Restart only the affected services.
6. Test WordPress, WooCommerce, uHub, Memebox, Pantry and Union News 14.
7. Remove the old credential only after all dependent services work.
8. Rotate the version 3 application secret separately and test again.

Do not paste passwords or secret values into chat, logs or shell history.

*End of Salem's VPS document.*

---

## 15. VPS architecture (by Salem)

> Written by StorytellingSalem (Union Secretary of the Uminion Union and Head Developer). It describes the current production deployment on the Hostinger VPS and works alongside [section 14](#14-hostinger-vps-explanation-by-salem). Salem owns this section. Claude's cross-checks against the repo, and the questions they raised, are in [13.007](#13007-2026-12-11-section-15-added-salems-vps-architecture) and [13.000](#13000-open-warnings-keep-until-fixed).

**UMINION VPS ARCHITECTURE README**

### Purpose

This document describes the current Uminion deployment on the Hostinger VPS in a sanitized form. It intentionally contains no passwords, tokens, private keys, application secrets or credential values.

Update this document after major architecture, database, Compose, volume or deployment changes.

### Host

- Provider: Hostinger VPS
- VPS identifier: 1122265
- Hostname: srv1122265.hstgr.cloud
- Public IPv4: 72.61.7.100
- Primary public site: https://uminion.com

The VPS currently runs Docker Compose projects for:

- uminionclassicv001, the primary application stack
- uminionmysql, the shared MySQL service and phpMyAdmin
- webuildwebsitesandappsdotcomversion002, a separate protected application

The following retired Compose projects were removed after their required data was recovered:

- mainuhubfeaturev001
- millionpixelwebsitev001
- salemsrunforoffice2026v001

### Protected host directories

- `/docker/uminionclassicv001`
  Primary Compose project directory. Contains Compose definitions, application source and build configuration.
- `/root/private-includes`
  Protected bind-mounted application data. Do not delete, rename, prune or replace casually.
- `/root/private-includes/includes`
  Persistent custom PHP include files. This includes db.Conn.Ver01.php, which contains the custom PHP database connection used by the live WordPress application. The file must be updated through this persistent host path so a container recreation does not erase the change.
- `/root/private-includes/uploads`, `/root/private-includes/uploadsSecondary`, `/root/private-includes/StoreProductsAndImagery`, `/root/private-includes/URTesting001`
  Persistent bind-mounted application content, uploads, imagery and test data.
- `/etc/nginx/sites-available/uminion`
  Main Nginx configuration for the public routing layer.

### Docker project: uminionclassicv001

This is the primary Version 3 application stack.

Compose project directory: `/docker/uminionclassicv001`

Known services and containers:

#### 1. WordPress

Container: `uminionclassicv001-wordpress-1`

Role:

- Serves the WordPress website at uminion.com.
- Provides the WordPress administrator area.
- Hosts WooCommerce products and the Astra-based public WordPress experience.
- Connects to the shared MySQL service using the WordPress database settings.

Persistent storage:

- An anonymous Docker volume mounted at `/var/www/html`.
- `/root/private-includes/includes` mounted at `/var/www/html/includes`.
- `/root/private-includes/includes` mounted at `/app/includes`.
- `/root/private-includes/uploads` mounted at `/var/www/html/uploads`.
- `/root/private-includes/uploadsSecondary` mounted at `/var/www/html/uploadsSecondary`.
- `/root/private-includes/StoreProductsAndImagery` mounted at `/var/www/html/StoreProductsAndImagery`.
- `/root/private-includes/URTesting001` mounted at `/var/www/html/URTesting001`.

WordPress filesystem state recovered during this work:

- WooCommerce plugin files restored into wp-content/plugins/woocommerce.
- Astra theme files restored into wp-content/themes/astra.
- Astra is the intended active theme.
- WooCommerce is active and the existing product pages work.

WordPress database state:

- Database name: uminiondb
- Table prefix: wp_
- The database is hosted by the shared MySQL container.
- WordPress administrator login credentials are separate from the MySQL application credentials.

#### 2. uHub API

Container: `uminionclassicv001-uhub-api-1`

Role:

- Serves the uHub application API.
- Reads and writes the active uHub data under `/app/data`.
- Supports application users, products, broadcasts and related Version 3 records.

#### 3. Memebox SQLite web service

Container: `uminionclassicv001-memebox-sqlite-web-1`

Role:

- Provides the Memebox web/database interface.
- Uses the active uHub data volume.
- The live Memebox database is memebox.sqlite, not merely the general database.sqlite.

#### 4. uHub SQLite web service

Container: `uminionclassicv001-uhub-sqlite-web-1`

Role:

- Administrative and inspection interface for uHub SQLite data.
- It is separate from the public WordPress site.

#### 5. General SQLite web service

Container: `uminionclassicv001-sqlite-web-1`

Role:

- Administrative/inspection interface associated with the Version 3 SQLite data.

#### 6. Pantry API

Container: `uminionclassicv001-pantry-api-1`

Role:

- Serves Pantry functionality.
- Reads the Pantry SQLite database from the Pantry data volume mounted at `/app/data`.

### Active Version 3 Docker volumes

- `uminionclassicv001_uhub_data`
  Main uHub application data volume.

  Important contents include:
  - database.sqlite, the general uHub SQLite database
  - memebox.sqlite, the live Memebox database
  - broadcast-images/, Union News 14 image files
  - uHub users, products, broadcasts and related application records

  Verified recovery state:
  - Memebox: 81 posts, 85 images, 3 comments, 2 favorites, post votes and comment votes
  - Union News 14: 214 broadcast records and 215 image files
  - uHub users and product data preserved

- `uminionclassicv001_pantry_data`
  Active Pantry data volume.

  Verified recovery state:
  - Pantry: 5,705 records

- `uminionclassicv001_wordpress_html`
  Named WordPress volume kept as protected application storage. The live WordPress container also uses an anonymous volume mounted at `/var/www/html`, so inspect the current container mounts before changing WordPress storage.

### Shared MySQL project

Container: `container_uminionmysql`

Role:

- Shared MySQL database server for the WordPress/WooCommerce installation and other database-backed application services.
- Provides the uminiondb database used by WordPress and WooCommerce.

Protected volume:

- `uminionmysql_db_data`

WordPress/WooCommerce state:

- 144 WooCommerce products
- 72 product variations
- Product records, orders, users, settings and metadata are stored in MySQL, not in the WooCommerce plugin files.

The MySQL container and its volume must remain protected. Do not recreate, remove or reset them without checking every dependent application.

### phpMyAdmin

Container: `uminionmysql-phpmyadmin-1`

Role:

- Web administration interface for the shared MySQL server.
- It is not the database itself.
- Removing phpMyAdmin would not automatically remove MySQL data, but this container is intentionally protected and should remain available.

### WeBuild project

Container: `webuildwebsitesandappsdotcomversion002-app-1`

Role:

- Separate protected application.
- Must remain independent from uminionclassicv001 and the shared MySQL service unless its own Compose configuration says otherwise.
- Preserve its project files, bind mounts and runtime behavior.

### Database and file relationships

Public request flow, simplified:

```
Visitor
  -> Nginx routing
  -> WordPress container for uminion.com
  -> WordPress/WooCommerce files and mounted custom PHP files
  -> shared MySQL container for uminiondb
```

Application API flow, simplified:

```
Application client
  -> uHub API container
  -> uminionclassicv001_uhub_data
     -> database.sqlite
     -> memebox.sqlite
     -> broadcast-images/
```

Pantry flow, simplified:

```
Pantry client
  -> Pantry API container
  -> uminionclassicv001_pantry_data
     -> Pantry database.sqlite
```

The custom PHP file under `/root/private-includes/includes` uses its own mysqli connection. It must use the same current application database credential as the MySQL account, but credential values are intentionally not documented here.

### Credential architecture

There are separate credential categories:

1. **MySQL application credential**
   Used by WordPress and custom PHP database connections to access uminiondb. Its actual value is not stored in this README.
2. **WordPress administrator credential**
   Used only for /wp-admin login. It is separate from the MySQL password.
3. **Application signing secret**
   Used by Version 3 application authentication/session logic. It was intentionally not changed during the cleanup documented here.
4. **Docker Manager environment value**
   Docker Manager has an Environment section separate from the YAML editor. The Compose YAML should reference the variable rather than contain its literal value.

Current intended pattern:

- Docker Manager Environment stores the actual runtime value.
- `/docker/uminionclassicv001/.env` stores the terminal Compose value with root-only permissions and is ignored by Git.
- docker-compose.yml contains a variable reference such as `WORDPRESS_DB_PASSWORD: ${WORDPRESS_DB_PASSWORD}`.

Never put passwords, API keys, tokens or private keys into this README, Git commits, chat messages or public documentation.

### Git and deployment model

The Compose project is a Git working tree. Multiple contributors may push code changes.

Important local files/data:

- docker-compose.yml: tracked deployment configuration. It should contain variable references, not literal secrets.
- .env: local root-only runtime values for terminal Compose commands. It is intentionally ignored by Git.
- .gitignore: protects local environment files and deployment logs from Git tracking.
- uhub-api/data/database.sqlite: live application data. Treat it as persistent data, not disposable source code.
- .build.log: small Docker Manager deployment log. It records build/deployment output and is not application data.

Before testing a new Git pull and rebuild:

- Keep an external current-state backup.
- Do not use `docker compose down -v`.
- Do not use `git reset --hard`.
- Confirm the local environment value remains available.
- Preserve live SQLite data separately.
- Use docker compose, not git compose.

The intended rebuild test is:

```
docker compose down
git stash
git pull
git stash pop
docker compose build --no-cache
docker compose up -d
```

The sequence causes temporary downtime. It must never include the -v option on docker compose down.

> **Note added by Claude (13.007):** before running this sequence, read warning #3 in [13.000 Open warnings](#13000-open-warnings-keep-until-fixed). With WordPress on an *anonymous* volume, a plain `docker compose down` followed by `up` gives WordPress a new, empty `/var/www/html`. The automatic deploy ([scripts/deploy-vps.sh](scripts/deploy-vps.sh)) uses `up -d` without `down`, which keeps it.

### Backups and recovery

Current-state backups created during recovery included:

- MySQL database dump
- MySQL volume archive
- WordPress volume archive
- uHub data volume archive
- Pantry data volume archive
- /root/private-includes archive
- Compose files and deployment inventory
- SHA256 checksum verification

Verified external backups were downloaded with WinSCP before the VPS copies were removed. Keep the external copies secure because they contain application data and private files.

### Recovery work completed

- Pantry data restored and verified at 5,705 records.
- Memebox data restored and verified at 81 posts and 85 images, with related interaction records.
- Union News 14 restored and verified at 214 records and 215 images.
- Old duplicate Memebox rows in the unused general database were removed during the earlier cleanup.
- Retired projects were removed only after recovery work: mainuhubfeaturev001, millionpixelwebsitev001, salemsrunforoffice2026v001.
- Retired detached Docker volumes were removed.
- page001 through page005 legacy routes were retired from Nginx; page004 and page005 intentionally return HTTP 404.
- uminion.com remained operational.
- WooCommerce plugin files and Astra theme files were restored into the live WordPress filesystem.
- Astra was made active and WooCommerce was activated.
- 144 WooCommerce products and 72 variations were preserved and verified.
- The database application credential was rotated and aligned across the relevant runtime configuration and custom PHP connection.

### Current resource baseline

After backup cleanup and retired-resource cleanup, the VPS showed approximately:

- Root filesystem: 96 GB total, 28 GB used, 69 GB available, 29% used
- Docker images: approximately 5.532 GB total, with approximately 3.338 GB reclaimable
- Docker containers: 9 active, approximately 75 MB
- Docker local volumes: approximately 1.272 GB
- Docker build cache: approximately 571 MB reclaimable

The reclaimable image layers and build cache are separate from persistent application volumes. Clean them only after the Git rebuild and service verification are complete.

### Safe operating rules

Never run casually:

- `docker compose down -v`
- `docker volume prune`
- `docker system prune --volumes`
- `docker system prune`
- `docker builder prune` before the deployment test is complete
- `git reset --hard`
- `rm -rf` on /root/private-includes
- `rm -rf` on Docker volume mountpoints

Before deleting a container or volume:

- Confirm whether it belongs to a protected project.
- Check its mounts and dependencies.
- Preserve any required data externally.
- Prefer removing only an exact named target.

After any rebuild or deployment, verify:

- Protected containers are running.
- uminion.com loads.
- WordPress admin works with the WordPress admin credential.
- Astra is active.
- WooCommerce is active.
- A product page loads.
- Pantry works.
- Memebox works.
- Union News 14 works.
- MySQL and phpMyAdmin remain available.
- The application data counts remain consistent.

### Troubleshooting pointers

If WordPress shows a database access error:

- Check the effective WordPress database environment value without printing it.
- Check the MySQL application account without displaying passwords.
- Check `/root/private-includes/includes/db.Conn.Ver01.php` because the custom PHP connection is separate from the standard WordPress environment.

If WooCommerce appears missing:

- Check `wp-content/plugins/woocommerce/woocommerce.php` in the live WordPress filesystem.
- Do not assume products are deleted. Product records are stored in MySQL.
- Check the WooCommerce product count in uminiondb.

If Astra appears missing:

- Check `wp-content/themes/astra/style.css`.
- Check WordPress options template and stylesheet.
- Do not activate an unintended theme over the working site.

If application records appear missing:

- Check the correct active volume and database. Memebox uses memebox.sqlite; Pantry uses its own Pantry volume; Union News 14 images are stored under the uHub data volume.

*End of Salem's VPS architecture document.*

## 16. Preview vs production: how they are kept apart

**Read this before running anything.**


*Added 2026-12-12 (README 13.039) at Salem's request, so future coders and AI agents understand the difference. Moved here from section 8 into its own section on 2026-12-12 (README 13.040).*

**The two places:**

| | Preview (local testing) | Production (the real uminion.com) |
|---|---|---|
| Where | A developer's own PC (Docker Desktop) | The Hostinger VPS (72.61.7.100, README sections 14–15) |
| Started by | [local-preview/launch.ps1](local-preview/launch.ps1) → `docker-compose.preview.yml`, project `uminion-preview` | GitHub Actions → [scripts/deploy-vps.sh](scripts/deploy-vps.sh) → `docker-compose.yml`, project `uminionclassicv001` |
| Address | `http://localhost:4002/` (only this PC can reach it) | `https://www.uminion.com/` (nginx → Apache WordPress → Express) |
| Data | Its own `uminion-preview_*` Docker volumes; a fresh uHub database starts from `uhub-api/seed/database.sqlite` (0 users) | The real volumes (`uminionclassicv001_uhub_data`, `_pantry_data`, MySQL `uminiondb`), real members and orders |
| Private folder | Not mounted; `local-preview/db.Conn.Ver01.php` connects to nothing | `/root/private-includes` mounted over `includes/` |

**What keeps them apart today:** only (1) they run on **different computers**, so the preview can't reach the VPS volumes, and (2) **which Compose
file is run**. Nothing in the code itself knows which one it is (README 13.000 warning #1). A wrong command (the preview file on the VPS, the production
file on a PC, or a Docker "context" pointing at the VPS) would not be stopped by the code.

**Exception to know about:** for the lag work the preview was loaded with a **copy of production data** (13.010). It stays only in the local preview
volumes, is never committed, and is restored from the `uminion-preview-backup_*_before_proddata` volumes when Salem's checks are done.

**Rules until Quest 40 is done:**
- Run the preview only with `launch.ps1` / `docker-compose.preview.yml` on a PC; run production only through the deploy workflow on the VPS.
- Check `docker context show` says a local context before any `docker compose` command on a PC.
- Never copy production data into the repo; never point preview code at production volumes; never `down -v` or prune volumes on either side.
- When unsure which one you're looking at: the preview's address is `localhost:4002`; production's is `www.uminion.com`.

**The planned lock (Quest 40), and how it will be used once built:**
- Each Compose file sets `UMINION_ENVIRONMENT` to `preview` or `production`. uhub-api and pantry-api refuse to start without it, print it when they
  start, and report it in their health check (so `/api/health` tells you which one you're talking to).
- On first start each data volume gets a small mark file (`.uminion-environment`). If a container's setting doesn't match its volume's mark, it refuses
  to start: the preview can never open production data, and production can never open preview data.
- The preview shows a visible **"PREVIEW – local test data"** banner on the page.
- `launch.ps1` refuses to run if Docker points at a remote machine; `deploy-vps.sh` confirms it is starting `production`.
- Resetting preview data will be documented step by step (never production's), with tests that try each mismatch and expect a refusal.
- When Quest 40 is done, its section 13 entry removes warning #1 and updates this section from "planned" to "how it works".

## 17. UmiMatch#22: how it works

*Added 2026-12-12 (README 13.040, Quest 62). Keep this section current when UmiMatch changes.* Salem's original goals: [umimatch-goal.md](umimatch-goal.md)
and [umimatch-ui-upgrade.md](umimatch-ui-upgrade.md).

**Where it shows:** center view `UmiMatch#22`, opened by the heart button (page 1, button 3 of the 10,000 buttons), the bottom red umiMatch banner,
and on phones the rotating UmiMatch button (there it takes the MemeBox's place). Logged-out visitors see "Log-in or SignUp to use UmiMatch".

**Files (everything UmiMatch is in these):**

| File | What it does |
|---|---|
| [features/umimatch/UmiMatchView.tsx](includes/uhub/src/features/umimatch/UmiMatchView.tsx) | The window: sign-up gate, Discover, Matches, Messages, "It's a Match!", report dialog, Reports tab (top admins). Lazy-loaded from the hub file. |
| [features/umimatch/UmiMatchSettings.tsx](includes/uhub/src/features/umimatch/UmiMatchSettings.tsx) | Settings: photos, city, bio, gender, interested in, distance. |
| [features/umimatch/UmiMatchProfileView.tsx](includes/uhub/src/features/umimatch/UmiMatchProfileView.tsx) | The full profile (tap a card or a chat header): swipeable photos, bio, X top-left; also the shared swipe gesture hook. (13.041) |
| [features/umimatch/umimatch-notify.ts](includes/uhub/src/features/umimatch/umimatch-notify.ts) | Shows "There's ppl Chanting Yo Name Ovah-at: UmiMatch" (browser notification when the tab is hidden, a note on the page otherwise). (13.041) |
| [uhub-api/server/client-address.ts](uhub-api/server/client-address.ts) | Finds the visitor's public address for PermaBans (never a private/proxy address). (13.041) |
| [features/umimatch/UmiMatchGames.tsx](includes/uhub/src/features/umimatch/UmiMatchGames.tsx) | Tic-tac-toe between two matches, the random-game panel (13.043) and the "chat opens after 90 s of play" note. (13.042) |
| [features/umimatch/UmiMatchArt.tsx](includes/uhub/src/features/umimatch/UmiMatchArt.tsx) | Make Art Together: the shared 10-minute drawing page. (13.043) |
| [features/umimatch/UmiMatchVoice.tsx](includes/uhub/src/features/umimatch/UmiMatchVoice.tsx) | Recording the 10-second voice hello (Settings) and the voice button on a profile (13.042); sending a voice note and the chat's Keep / Delete / Report panel (13.043). |
| [features/umimatch/umimatch-reactions.ts](includes/uhub/src/features/umimatch/umimatch-reactions.ts) | The reactions list ([section 17.1](#171-umimatch-reactions-and-emojis-how-to-add-more-grow-this-list)). (13.042) |
| [uhub-api/scripts/umimatch-scam-words.cjs](uhub-api/scripts/umimatch-scam-words.cjs) | The starting scam-warning words (copied into the database once; after that user 1 edits them). (13.042) |
| [features/umimatch/UmiMatchLocationMap.tsx](includes/uhub/src/features/umimatch/UmiMatchLocationMap.tsx) | The city map (Leaflet + OpenStreetMap), loaded only when opened. |
| [features/umimatch/umimatch-shared.ts](includes/uhub/src/features/umimatch/umimatch-shared.ts) | Types, the API helper, **the rules text shown at sign-up**, report reasons. |
| [uhub-api/server/umimatch.ts](uhub-api/server/umimatch.ts) | All `/api/umimatch/*` routes and the live updates. |
| [uhub-api/server/umimatch-rules.ts](uhub-api/server/umimatch-rules.ts) | Plain rules (location rounding, distance, who fits whom, photo order, Discover order); tested by [umimatch.test.mjs](uhub-api/tests/umimatch.test.mjs). |
| [uhub-api/scripts/init-data.cjs](uhub-api/scripts/init-data.cjs) | Creates/upgrades the UmiMatch tables (search "UmiMatch"). |
| [MainUhubFeatureV001ForSettingsView.tsx](includes/uhub/src/features/profile/MainUhubFeatureV001ForSettingsView.tsx) | "Remove my UmiMatch account" (uHub Settings window). |

**Tables** (in `database.sqlite`): `UmiMatchProfiles` (one per member; photos `image1`–`image5` filled from 1 up, `priority_image` = which is shown
first, `city`, `area_lat`/`area_lng` = rough spot, `adult_confirmed_at`, `terms_accepted_at`, `is_enrolled`, `deleted_at`), `UmiMatchSwipes` (like/skip,
one per pair and direction), `UmiMatchMessages` (`read_at` for unread counts), `UmiMatchBlocks`, `UmiMatchReports` (with copies of the profile and chat),
`DeletedUmiMatchAccounts` (copy kept when someone leaves).
Added in 13.041: profile columns `notify_opt_in`, `notify_asked_at`, `last_swipe_id` (the one swipe Undo can bring back), `last_ip` (only for PermaBan;
never sent to any page); report columns `status` (open / archived / deleted / removed / permabanned), `action_at`, `packed`, `packed_at`;
`UmiMatchBans` (UmiMatch bans and PermaBans) and `UmiMatchModerationLog` (every admin action).
Added in 13.042: profile columns `prompts`, `voice_file`/`voice_at`, `photo_backs`, `interest_tags`, `intention`, `intention_filter`, `search_mode`/
`search_shape`, `region`, `hide_town`, `hide_marker`, `onscreen_keys` (lists are JSON text); swipe columns `note`, `prompt_index` (and the action
`game`); message column `scam_warning`; tables `UmiMatchPhotoFlips` (who flipped which photo), `UmiMatchReactions`, `UmiMatchScamWords`,
`UmiMatchPairs` (play time and the game-match chat lock), `UmiMatchGames`, `UmiMatchSupahUses` (the 3-a-day count). Voice clips are files in
`DATA_DIRECTORY/umimatch-voice/`, **outside** `uploads/`, so no public address serves them.
Added in 13.043: swipe column `photo_index`; pair column `art_done`; tables `UmiMatchVoiceNotes` (status new / kept / deleted / reported, `heard_at`,
`report_id`; files in the same voice folder; deleted 7 days after sending) and `UmiMatchCustomReactions` (the admin's uploaded reaction emojis;
pictures in `uploads/umimatch-reactions/`).

**Rules the code follows:**
- **Signing up** needs "I am 18 or older" + "I agree to the rules" (`POST /api/umimatch/enroll`). Members from before 13.040 confirm once. Every other
  UmiMatch route refuses members who haven't. Just looking (`GET /profile`) no longer creates a profile row.
- **Location:** the browser sends the clicked spot; the server snaps it to the centre of a ~1.7-mile square before saving (snapping, not random noise,
  so saving many times can't reveal the real spot). Others only ever get the city and a distance in whole miles, never "under 2 miles" closer.
  The map shows one red circle per city with a member count; your own spot is the green dot. The town name comes from OpenStreetMap Nominatim.
- **Discover** (`GET /discover`, 10 at a time; the page sends back the cards it still holds so they don't repeat): only signed-up members, never
  yourself, blocked people (either way) or people you liked; skipped people come back after 30 days. Both people must fit each other's
  "interested in" (empty or Everyone = anyone) and be within **both** people's distance; people without a city come after the nearby ones;
  each group is shuffled. ~~"Undo last swipe" works for 10 minutes~~ *(out of date, 13.041)*: **"Bring back the previous person" undoes only the
  most recent swipe** (Salem), and not once the two have messaged. People who Supah-Interested you come first.
- **Swipes:** drag right = like, left = skip, **up = Supah-Interested** (notifies that person; their card shows a star for you); the three round buttons do the same.
  Tapping a card opens the full profile. **"It's a Match!" has no buttons:** swipe up to talk, swipe down to keep swiping (Salem: slows bots).
- **No read receipts:** `read_at` stays on the server for the unread counts but is never sent to the other person (13.041).
- **Notifications** are asked once, right after "Yes" at sign-up (also a checkbox in Settings), for likes, matches, Supah-Interested and messages,
  at most one per minute per member. They only work while uminion.com is open in a tab; notifications with the site closed are Quest 65.
- **Nobody who didn't sign up is kept:** every API start deletes profile rows (and their swipes/messages) of people who never clicked sign-up (13.041).
- **Matches and messages:** a match is two likes. Messages can only be read or sent between matches. New messages, new matches and ended
  matches are pushed live over Socket.IO: every signed-in connection joins the room `umimatch:<userId>` (`attachUmiMatchSockets` in umimatch.ts;
  sign-in is checked by chat.ts's `io.use`). Opening a chat marks it read.
- **Unmatch** deletes both likes and the chat. **Block** does the same and hides both people from each other for good (also after leaving and
  re-joining). **Report** saves a copy of the profile and chat, then blocks. ~~Top admins see reports and mark them reviewed~~ *(out of date, 13.041)*:
  **only user id 1** sees the Reports tab, with Open / Archived / Removed users / PermaBanned lists and four buttons: archiveButton, delete (hidden
  from the lists but kept in the database), removeUser (UmiMatch ban) and PermaBan (account + public IP ~~banned from UmiMatch~~ (out of date, 13.047:
  banned from the whole site)). Each is logged in `UmiMatchModerationLog`. **13.047 switches:** every account has `users.is_permabanned` and
  `users.is_banned_from_umimatch` (0/1, `uhub-api/server/site-bans.ts`). PermaBanned: every signed-in request and the live connection are refused,
  the uHub will not open and a black-and-orange notice says "You've been PermaBanned. Please Contact an Admin if you think this is Wrong or a
  Mistake." (also for logged-out visitors from a PermaBanned address). Removed from UmiMatch: the uHub works, the UmiMatch button shows "You've
  been Banned from UmiMatch. …". Flip a switch by hand in uhub-sqlite-web (`users` table); it applies within 30 s. Lift ban resets both.
  User 1 is never banned, even with a switch set by mistake.
- **Undiscoverable (13.050):** a Settings switch, off by default. On = a break: out of Discover, the map and new swipes, and no discovering
  new people; matches, chats and games keep going. Closed reports and copies of left accounts older than 7 days are packed (gzip) once a week. User 1 can't be banned.
- **Photos:** JPG/PNG/WebP/GIF only, checked by reading the file (not the name), 20 MB max, saved as `uploads/umimatch/<user>-<time>-<random>.<ext>`
  with a small WebP copy (README section 5). A replaced or removed photo is deleted with its WebP copy; removing one moves the later ones down.
  The "Show this first" choice appears only with 2+ photos.

**Round 3 (13.042, Salem):**
- **Profile extras:** up to 3 prompts (question + answer); a **like on one exact answer** can carry a note (500 characters), shown on the liker's card
  to the other person and turned into the first chat message when they match. A **10-second voice hello** (recorded in Settings; it stops itself at
  10 s; others hear it only by pressing the voice button on an opened profile; `GET /api/umimatch/voice/:id` needs a signed-up member). **3 interests**
  (emoji + up to 15 characters). **Intention** (dating / friends / long-term) and "show me people here for" in Settings. **Profile tips** appear only
  in your own Settings.
- **Photo backs:** each photo can have a short prompt behind it. Only a **match** can flip it (press and hold, or the Flip button; `POST /flip`);
  the owner sees "Flipped by N matches" under the photo. Backs and counts move with their photo when photos are removed.
- **Swipes:** down = **game invite**. Both down = a **game match**: they play first and the chat opens after 90 seconds of play (play time = the time
  between moves, at most 20 s per move). A game invite + a like = an ordinary match. **Supah-Interested: 3 in any 24 hours** (a log, so changing
  one into a like doesn't give it back; Undo does). Cards show "Wants to play!", "Supah-Interested in you!" or "Liked your answer"; those come first.
- **Arrows:** desktop shows clickable arrows (← Skip, → Like, ↑ Supah, ↓ Game) and the keyboard arrows work; phones swipe, and show the arrows
  only with "On-screen arrows" in Settings.
- **Chat:** tic-tac-toe in any match ("Play a game"); reactions ([17.1](#171-umimatch-reactions-and-emojis-how-to-add-more-grow-this-list));
  **scam shield**: a message using a warning word shows the receiver a warning. Unmatch/block/report deletes the chat, reactions, games and play time.
- **Map:** towns glow (bigger and brighter with more members; still no names, only town + count); your town (or your green dot) **pulses** when
  someone from your town is Supah-Interested in you (last 7 days, not yet swiped). Settings: **Distance or Draw my own area** (press and drag on
  the map; Discover then uses the shape for you, and the other person's own distance or shape for them), **Hide my town** (cards show the
  county/region instead) and **Hide my marker** (not counted on the map; Hide my town also keeps you off it).
- **Admin (user 1):** sees Reports even without signing up for UmiMatch; **scamMessagesButton** (next to the report filters) edits the warning
  words and lists reports with the reason "Scam" (archive / delete / removeUser / PermaBan). ~~**PermaBan is switched off** until Quest 66
  checks production saves real addresses~~ (out of date: **switched on in 13.044**, Salem; `PERMABAN_ENABLED` in umimatch-rules.ts; Quest 66
  still checks production saves real addresses). **Lift ban** (13.044) undoes a removeUser or PermaBan.

**Round 4 (13.043, Salem):**
- **Map:** **night lights** (6 pm–6 am on the member's clock the tiles are darkened) and **fog** (a town is misty until you've swiped through everyone
  there who can show up for you; newcomers bring the mist back).
- **Photo likes:** the heart on a photo likes it (note optional); "Liked your photo" on the card; the note becomes the first message on a match.
- **Voice notes:** one a day from the Discover card ("Send a voice note"); sending it is your like. They hear it in your chat once they like you
  back: Play → Keep / Delete / Report (the buttons fade 20 s after the clip ends if ignored). All voice notes are gone 7 days after sending.
- **Games are always random** (nobody picks): tic-tac-toe or **Make Art Together** (one shared page for 10 minutes, once per match; save as PNG).
- **Admin:** **reactionEmojisButton** (~~in UmiMatch → Reports~~ moved to the **Admin Hub** in 13.044) uploads new reaction emojis ([17.1](#171-umimatch-reactions-and-emojis-how-to-add-more-grow-this-list)); a
  reported voice note can be heard from its report until the report is closed. **No swipe sounds** (Salem).

**Changing things safely:** the rules wording is `UMIMATCH_RULES` in umimatch-shared.ts; the 30-day skip, page size, maximum distance, notification
quiet time, 7-day packing, Supah-per-day, prompt/interest/note lengths, the 90-second chat unlock, the game list, art time/colours/brushes,
voice notes per day and their 7 days, and PermaBan on/off are
constants in umimatch-rules.ts. A new column goes in init-data.cjs (`ALTER TABLE … ADD COLUMN` behind a column check) **and**
db-types.ts. After changing server code run `npm.cmd run build` and the tests in `uhub-api`; after changing the folder, rebuild `includes/uhub`.

### 17.1 UmiMatch reactions and emojis: how to add more (grow this list)

*Added 2026-12-13 (13.042, Salem: "where we can go add more reactions and emojis to this list over time to help it grow more").*

Members react to a message by pressing the smiley under it and picking one. One reaction per member per message; picking the same one again
takes it off. Reactions are stored in `UmiMatchReactions` by **key** (a short name), never by picture, so a picture can be swapped later.

**Today's list (12):** thumbsup, favorite, thumbsdown, mail, megaphone, memebox (the site's green emoji pictures) and lion 𓃭, bison 🦬,
mammoth 🦣, buffalo 🐃, paw 🐾, peace ✌︎ (the signs used on the 10,000 buttons).

**Easiest: no code (13.043).** As user 1 open ~~UmiMatch → Reports~~ the **Admin Hub** (13.044) → **reactionEmojisButton**, type a name, choose a picture (PNG, JPG, WebP or
GIF up to 5 MB; animated GIFs stay animated) and press Add. The server makes a 96×96 WebP copy in `uploads/umimatch-reactions/` with a new name,
and everyone can use it straight away (key `c<number>`, table `UmiMatchCustomReactions`). "Stop offering" takes it out of the picker; it is never
deleted, because old reactions use it. Every add / stop / offer-again is written to `UmiMatchModerationLog`.

**Built into the code instead (two files, same key):**
1. [includes/uhub/src/features/umimatch/umimatch-reactions.ts](includes/uhub/src/features/umimatch/umimatch-reactions.ts): add
   `{ key: 'name', label: 'What it is', image: '/EmojisForUminionWebsite/<picture>.webp' }` or `{ key: 'name', label: '…', text: '🙂' }`.
   A new picture goes in `includes/uhub/public/EmojisForUminionWebsite/` (make a `.webp` copy, like the others).
2. [uhub-api/server/umimatch-rules.ts](uhub-api/server/umimatch-rules.ts): add the same key to `REACTION_KEYS` (the server refuses unknown keys).
3. Run the tests in `uhub-api` (`umimatch.test.mjs` fails if the two lists differ), rebuild `includes/uhub` and `uhub-api`.

**Never rename or remove a key that has been used** (old reactions point at it). To stop offering one, add `hidden: true`: old messages still show it,
the picker doesn't. The list order is the picker order.

---

## 19. Bringing production logs into development, and reviewing them

*Added 2026-12-14 (13.047, Salem: "when logs are brought over, the coder or AI agent reviews them and reports what needs addressing").*

**What the logs are:** `logs.sqlite` in the uHub data folder (README 13.044): requests, errors (kept 90 days), site checks, alerts, server load
samples and slow queries. It lives in the uHub data volume, so it comes along whenever that volume is copied (as in 13.010's production-data copy).

**Bringing it over (Salem, on the VPS; read-only for production):**
1. Make a consistent copy (not a raw copy of a file being written), inside the uhub-api container:
   `docker exec <uhub-api container> node -e "require('better-sqlite3')('/app/data/logs.sqlite').backup('/tmp/logs-copy.sqlite')"`,
   then `docker cp <uhub-api container>:/tmp/logs-copy.sqlite .` and remove `/tmp/logs-copy.sqlite` in the container.
2. Download that file (WinSCP) to a folder **outside the repo** on the development computer, and delete the copy on the VPS.
3. Never commit it: it holds visitor addresses and account numbers (the review below never prints them).

**Reviewing it (the coder or AI agent does this every time logs are brought over):**
1. `node uhub-api/scripts/logs-review.cjs <path-to-logs-copy.sqlite> [days]` (default 7 days). Read-only.
2. Write a short "what needs addressing" list for Salem: one line per error group, slow route, failed check or alert, with how often, the likely
   cause, and the quest it belongs to (or a new quest). Say which ones are harmless (for example 404s from old links, test traffic).
3. Nothing is changed because of the review until Salem approves it, like any other quest.

**First run (preview logs, 2026-12-14), as an example of the report:** the pantry checks failed while the preview's pantry-api was stopped
during rebuilds (preview only; passing again); 15 MemeBox post failures on 2026-12-13 were the stale-member bug fixed in 13.045; many static-file
404s are the product pictures the preview copy lacks (Quest 47); `check-now` is slow because it runs every check at once (expected).

---

## 20. Where things live (a quick finder)

*Added 2026-12-14 (13.056, Salem II). Code is the final authority; section 4 has the full feature-to-file map.*

| What | Where |
|---|---|
| The page itself (protected) | `wp-content/themes/astra-child/front-page.php`, `functions.php`, `inc/uminion-traffic.php` |
| uHub (React) source / what ships | `includes/uhub/src` → build → `includes/uhub/dist` (committed; `uhub.js` is only a loader for `chunks/main-<hash>.js`) |
| **Emojis** | `includes/uhub/public/EmojisForUminionWebsite/` (the build copies them to `dist/EmojisForUminionWebsite/`; served as `/EmojisForUminionWebsite/…`). UnionRadio's own: `GreenEmoji014–044Radio*.svg` (042 calendar, 043 three stars, 044 easel = 13.058) |
| Site pictures | `includesUserPictures/` (WebP copies), originals kept separately (section 5) |
| The hub window | `features/profile/MainUhubFeatureV001ForMyProfileModal.tsx` (+ `features/hub/`, `features/custom-buttons/`) |
| UnionRadio | browser `lib/radio-engine.ts`, `features/unionradio/` (`UnionRadioView.tsx`, `radio-ui.tsx`, `radio-takeover.tsx`, `radio-share.ts`, `NowPlayingBar.tsx`); server `uhub-api/server/unionradio*.ts`, `broadcasts.ts` |
| Admin Hub + Site settings | `features/profile/AdminHub.tsx`, `SiteSettingsPanel.tsx`; server `site-settings.ts` (table `SiteSettings`) |
| Traffic / health pages | `features/hub/TrafficModal.tsx`, `HealthPages.tsx`; server `monitor*.ts`, `*-stats.ts` → `logs.sqlite` |
| Friends, DMs, reports, bans | `features/friends/`; server `friends.ts`, `community.ts`, `site-bans.ts`, `community-votes.ts` |
| Deleted things (undo) | table `DeletedContent` in `database.sqlite` (flip `is_deleted` to 0); server `soft-delete.ts` |
| Chat | browser chat modal; server `chat.ts`, `chat-rooms.ts`, `user-chatrooms.ts` |
| MemeBox | `TheMemeBoxRenderer.tsx` (own React root); server `memes.ts`, `memebox.sqlite` |
| UmiMatch | `features/umimatch/`; server `umimatch*.ts` (section 17) |
| Pantry Finder | `includes/pantry-finder` + `pantry-api` (port 4000) |
| Databases | uHub data folder: `database.sqlite`, `memebox.sqlite`, `usersAddedProfileAndCoverImages.sqlite`, `logs.sqlite`; schema in `uhub-api/scripts/init-data.cjs` + `server/db-types.ts` |
| Uploaded files | `DATA_DIRECTORY/uploads` (radio sound `uploads/unionradio`, covers `uploads/unionradio-covers`) |
| ~~Old PHP endpoints (commented out)~~ | deleted from the repo (22.010, Quest 114); production still mounts `/root/private-includes` over `includes/`, and Apache refuses `/includes/*.php` |
| **umiMail** (13.058) | browser `features/umimail/UmiMailPanel.tsx` (inside Settings), `lib/umimail.ts` (unread dot on the gear in `CustomButtonGrid.tsx`); server `umimail.ts` (table `UmiMail`; `notifyFollowers` is called by broadcasts, episodes, World Feed, MemeBox, store items) |
| **Broadcast editor** (13.058) | `features/unionradio/BroadcastEditor.tsx`; server `/api/unionradio/broadcasts/:id/details`, `/api/unionradio/episodes/:id/details` in `unionradio.ts` |
| **Radio header** (13.058) | purple controls `RadioControlGroup` in `NowPlayingBar.tsx`; ticker `radio-header-ticker.tsx`; both placed in the hub file (`data-radio-header`) |
| Store titles, phone banners (13.058) | Site settings page 2 / page 1 (`SiteSettingsPanel.tsx`); `storeTitles`, `mobileUpTopBanners`, `advertiseUpTopMobile` in `server/site-settings.ts`; `storeTitle()` in `lib/site-settings.ts` |
| Followers / favorites of broadcasts | tables `UserBroadcasterFollows`, `UserBroadcastFavorites` (used by umiMail notices) |
| **Go-Live! / unionTV#15** (13.059) | same engine + server as UnionRadio; kinds `golive` / `tv`, shows = `UserBroadcasts.medium = 'tv'`; videos in `uploads/uniontv` (made MP4 by the worker in `unionradio.ts`); picture boxes `features/unionradio/radio-video.tsx`; camera = `CameraRecorder` in `UnionRadioView.tsx`; projector button 15 = `radio-upload-pick.ts` |
| **Logs volume** (13.059) | `logs.sqlite` lives in its own volume at `/app/logs` (`LOGS_DIRECTORY`; volumes `uhub_logs` / `preview_uhub_logs`); media diagnostics = table `media_debug` (Traffic page 16) |
| **Preview / production guard** (13.059, Quest 40) | `UMINION_ENVIRONMENT` in both Compose files + `.uminion-environment` in each data volume; checked at the top of `uhub-api/server/index.ts` and `pantry-api/server/index.ts` |
| **My stuff + account delete** (13.059) | browser `features/profile/MyStuffPanel.tsx` (in Settings); server `my-stuff.ts` (copy of deleted accounts in `DeletedUserAccounts`) |
| **Picture uploads** (13.059) | every one goes through `uhub-api/server/safe-picture.ts` (15 MB, JPG/PNG/GIF/WebP, re-saved); the list of upload routes is checked by `tests/upload-inventory.test.mjs` |
| **Login lock + sign-up limits** (13.059) | `uhub-api/server/auth.ts` (tables `LoginAttempts`, `SignupsByAddress`); address hash = `hashAddress()` in `client-address.ts` |
| Tests | `uhub-api/tests/*.test.mjs` |
| Plans | `Quests-To-Tackle-On-Before-3rd-Birthday.md`; this README section 13 = change log |

---

## 21. V3.06 TeenyTinyUpgrade: WooCommerce store, security and apps (2026-12-15)

*V3.06 (branch `V3.06-TeenyTinyUpgrade`) made WooCommerce the source of truth for everything that can be bought, added a right-side
checkout panel with Stripe, held sellers' money until they ship, closed the security gaps found in the 2026-12-14 code walk-through,
and turned the site into an installable app with Android and iPhone projects. Each entry below is one patch: what it does, where it
lives, how it works, and how to undo it. Entries are numbered 21.001, 21.002 … ~~so later patches continue the list (21.0NN)~~ (out of date,
22.031: section 21 holds V3.06 itself, 21.001–21.031; every update after it, from the 2026-12-16 batches and v3.6.01 on, is in
[section 22](#22-security-sweep-unionradio-clean-up-polish-and-speed-four-batches-2026-12-16), 22.001 onward).*

**Jump to:** [21.001 Map](#21001-how-to-read-section-21-and-the-v306-map) ·
[21.002 Security](#21002-uhub-api-security-login-secret-cookies-csrf-uploads-chat) ·
[21.003 Tables](#21003-one-file-for-every-new-table-and-column) ·
[21.004 Account](#21004-email-phone-and-account-security-in-settings) ·
[21.005 Chatroom 3](#21005-chatroom-3-password-checked-on-the-server) ·
[21.006 UmiMail](#21006-umimail-queue-and-the-hidden-weekly-immediates) ·
[21.007 Catalog](#21007-woocommerce-is-the-source-of-truth-sku-sync) ·
[21.008 Orders](#21008-orders-seller-escrow-973-and-pixeltickets-delivery) ·
[21.009 Log first](#21009-log-first-then-do-then-confirm-then-deliver) ·
[21.010 PixelTickets](#21010-pixeltickets-are-bought-million-pixel-board-switch) ·
[21.011 Checkout](#21011-the-right-side-checkout-panel) ·
[21.012 WP security](#21012-wordpress-side-security) ·
[21.013 Front page](#21013-front-pagephp-clean-up-part-1) ·
[21.014 page001](#21014-quest-15-every-page001-removed) ·
[21.015 Infrastructure](#21015-infrastructure-named-wordpress-volume-apache-safety-closed-ports) ·
[21.016 Front page 2](#21016-front-pagephp-clean-up-part-2) ·
[21.017 Apps](#21017-the-website-as-an-app-pwa-android-iphone) ·
[21.018 Secret scan](#21018-secret-scan-test) ·
[21.019 Payment gateways](#21019-how-to-switch-or-add-a-payment-gateway) ·
[21.020 Test tally](#21020-v306-test-pass-and-tally) ·
[21.021 App stores](#21021-getting-approved-on-google-play-and-the-app-store) ·
[21.022 Firewalls](#21022-firewalls-explained-kinds-pros-and-cons-2026) ·
[21.023 VPS steps](#21023-steps-only-salem-can-do-on-the-vps-and-in-accounts-step-by-step) ·
[21.024 Optional quests](#21024-optional-quests-after-v306) ·
[21.025 Quest 60](#21025-quest-60-the-two-unused-repo-folder-databases-are-no-longer-tracked) ·
[21.026 Seller payments](#21026-how-a-seller-gets-paid-sales-section-shipping-photo-release-or-deny-unionwallet) ·
[21.027 Deleted accounts](#21027-deleted-accounts-erased-after-30-days-privacy-page-under-13-contact) ·
[21.028 Store sales page](#21028-store-sales-in-the-traffic-button-who-bought-what-from-whom-and-shipping-times) ·
[21.029 Sale umiMails + photos](#21029-sale-umimails-the-buyers-receipt-the-7-day-rule-and-up-to-5-shipping-photos-the-unionhouse) ·
[21.030 Money trail](#21030-the-money-trail-every-cent-followed-and-no-payout-the-union-cant-cover) ·
[21.031 Error tracing](#21031-error-tracing-two-new-traffic-pages-and-the-big-everything-test) ·
[21.000 The original plan](#21000-the-plan-written-before-v306-kept-for-history)

### 21.001 How to read section 21, and the V3.06 map

**The deploy-survival rule (applies to every patch here).** The VPS keeps its own edits on four lines of `docker-compose.yml`:
`WORDPRESS_DB_USER`, `WORDPRESS_DB_PASSWORD`, `WORDPRESS_DB_NAME` (lines 13 to 15) and `JWT_SECRET` (line 63). Its manual deploy is
`docker compose down` → `git stash` → `git pull` → `git stash pop` → `docker compose build --no-cache` → `docker compose up -d`.
**Never change those four lines or the lines directly next to them**, or `git stash pop` stops with a conflict. V3.06 was tested with
exactly that sequence against a copy of the VPS edits.

**The Astra rule.** `functions.php` and `front-page.php` hook the child theme onto the Astra parent theme. V3.06 put everything new in
separate files (`inc/uminion-security.php`, `inc/uminion-store-bridge.php`, `inc/uminion-picture-versions.php`) that `functions.php`
only `require_once`s. The Astra enqueue code, the child theme header and the page template stayed exactly as they were.

**How the pieces talk (V3.06).**

```
 Browser (www.uminion.com, or the Android/iPhone app showing the same site)
   │  uHub (React, includes/uhub)          WooCommerce pages (/cart, /checkout, /product/…) inside the right-side panel
   │      │ /api/…                                │ /wp-json/wc/store/v1 (Store API: cart, totals)
   ▼      ▼                                       ▼
 nginx :443 ──▶ Apache+WordPress :4002 (127.0.0.1 only) ──▶ /api proxied to uhub-api :4001
                  │  inc/uminion-store-bridge.php            │  server/store/* (catalog, orders, escrow, store log)
                  │   ◀── POST ?rest_route=/uminion/v1/store/<route>   (X-Uminion-Store-Code, one-time, 2 min)
                  │   ──▶ GET  /api/store/internal/verify   ("yes, I asked")
                  │   ──▶ POST /api/store/internal/event    ("order 123 changed, come and look")
                  ▼
               MySQL (uminionmysql: WordPress + WooCommerce orders, Stripe settings)      SQLite (uhub_data: members, escrow, logs)
```

- **WooCommerce owns:** products, prices, stock, carts, tax, shipping, checkout, payment (Stripe) and refunds.
- **uhub-api owns:** members, the uHub product pages and their SKU links, seller escrow (who is owed what), PixelTickets balances,
  the store action log and umiMail.
- **Nothing about money is ever trusted from a message.** When WordPress says "order 123 changed", uhub-api asks WordPress for the
  order itself (pull-on-notify), and once an hour it asks for every order changed since its last look (reconciliation).

**Files added by V3.06 (quick finder).**

| Area | Files |
|---|---|
| Store (Node) | `uhub-api/server/store/` (`catalog.ts`, `orders.ts`, `store-log.ts`, `wp-bridge.ts`, `routes.ts`, `index.ts`, `wallet.ts` and `sales-stats.ts` from 21.026/21.028) |
| Store (WordPress) | `wp-content/themes/astra-child/inc/uminion-store-bridge.php` |
| Store (React) | `includes/uhub/src/features/store/` (`CheckoutPanel.tsx`, `MyStorePanel.tsx`, `SkuField.tsx`, `StoreAdminPanel.tsx`, `SalesSection.tsx`, `SalesTrafficPage.tsx`), `src/lib/woo-cart.ts` |
| Security | `uhub-api/server/session-cookie.ts`, `request-guards.ts`, `chatroom-lock.ts`, `account-settings.ts`, `inc/uminion-security.php`, `apache-uminion-security.conf` |
| Mail | `uhub-api/server/umimail-queue.ts` |
| Accounts | `uhub-api/server/account-purge.ts` (21.027, erases deleted accounts' leftovers after 30 days) |
| Error tracing | `uhub-api/server/error-trace.ts`, `includes/uhub/src/features/hub/ErrorTracesPage.tsx` (21.031) |
| Database | `uhub-api/scripts/init-v306.cjs` (every new table and column) |
| Infrastructure | `docker-compose.yml` (named volume, ports), `scripts/fetch-wordpress-extensions.sh`, `scripts/vps-move-wordpress-to-named-volume.sh`, `scripts/start-wordpress.sh` |
| Apps | `app-web/` (manifest, service worker, icons, offline/privacy/delete-account pages), `apps/uminion-app/` (Android + iPhone), `.github/workflows/build-android-app.yml` |
| Tests | `uhub-api/tests/v306-*.test.mjs` |

**Undo the whole of V3.06:** `git revert` the V3.06 merge, or on the VPS check out the commit before it. The database changes are all
"add if missing", so older code simply ignores them (21.003). Do the VPS volume step in reverse only if you also go back to the old
compose file (see 21.015 undo).

### 21.002 uhub-api security: login secret, cookies, CSRF, uploads, chat

**What changed (Salem CC, ZZ, AAA).**
- **No built-in login secret.** `auth-middleware.ts` used to fall back to a value written in this public code when `JWT_SECRET` was
  missing, so anyone could make a valid login token. Now the API refuses to start without `JWT_SECRET`, and warns in the log when it is
  shorter than 32 characters or looks like a placeholder.
- **One login cookie for all of www.uminion.com** (`session-cookie.ts`): 7 days (it survives closing the browser), path `/`,
  `httpOnly`, `Secure` in production, `SameSite=Strict`, and **no Domain**, so it belongs to www.uminion.com only. Subdomains are a
  future quest (21.024).
- **token_version** (`users.token_version`, carried in each token as `tv`). Changing your password or pressing "Log out everywhere"
  raises it, which ends every older login at once, in the API and in live chat.
- **CSRF guard** (`request-guards.ts`, wired in `index.ts`): a signed-in request that changes something must come from our own page
  (its `Origin` or `Referer` must be www.uminion.com, uminion.com, the address the page was opened on, or one listed in
  `UMINION_ALLOWED_ORIGINS`). This replaces the PHP `$_SESSION['csrf_token']` that was never checked (21.012).
- **Product owner checks** (`products.ts`): a member can only post into their own store; only the top admin may move a product
  between Union stores 0 to 30; a payment link must be a plain `http(s)` address.
- **Uploads:** the general file reader takes at most 64 MB per file (was 50 GB) and only reads files for a signed-in visitor. Picture
  rules from 13.059 (`safe-picture.ts`) still apply. (Deeper upload checking is an optional quest, as Salem asked.)
- **Chat rate limit** (`chat.ts`): at most 5 messages per 10 seconds per connection and 30 a minute per member.
- **No accidental file serving** (`static-serve.ts`): only `dist/public`, and only when it holds an `index.html`.
- The report-only Content Security Policy from 13.059 is **enforced** on what the API answers (JSON and uploaded files).

**Undo:** each piece is marked `21.002` in its file. To allow tokens again after a rotation mistake, set `JWT_SECRET` back to the old
value (all logins made with the new one end). To turn off the CSRF guard, remove `app.use(csrfOriginGuard)` in `index.ts`.

### 21.003 One file for every new table and column

`uhub-api/scripts/init-v306.cjs` holds every table and column V3.06 added, so the next coder sees the whole change in one place.
`init-data.cjs` calls it at every start; everything is "create if missing", so running it again is harmless.

- **New tables:** `UhubDataMigrations` (one-time steps already done), `SecretSettings` (hashed settings such as the Chatroom 3
  password), `UmiMailQueue`, `UmiMailImmediateUse`, `WooProducts` (copy of the WooCommerce catalog), `StoreOrders`, `StoreOrderLines`,
  `SellerEscrow`, `StoreActionLog`, `PixelTicketLedger`.
- **New columns on `users`:** `token_version`, `email`, `phone_number`.
- **One-time steps** (recorded in `UhubDataMigrations`): the first 300 accounts get 1 PixelTicket each (21.010), and every
  `page001.uminion.com` address saved in the database becomes `www.uminion.com` (21.014, runs at every start and only touches rows that
  still contain it).

**Undo:** new tables can be dropped by hand (sqlite-web or the `sqlite3` shell); older code ignores the new columns. **Never drop the
store tables without a backup:** they hold purchase records that must be kept 27 years.

### 21.004 Email, phone and account security in Settings

`account-settings.ts` (Salem N). Sign-up now **saves** the email and phone number the form already asked for (before, `auth.ts` dropped
them). Settings → Account security (`AccountSecurityPanel.tsx`) shows them to their owner only and lets the member change them, change
their password (needs the current one; every other device is logged out) and "Log out everywhere".

Routes: `GET/PUT /api/account/contact`, `PUT /api/account/password`, `POST /api/account/logout-everywhere`.
**Undo:** remove `accountSettingsRouter` from `index.ts` and the panel line in `MainUhubFeatureV001ForSettingsView.tsx`.

### 21.005 Chatroom 3 password checked on the server

`chatroom-lock.ts` (Salem ZZ). Chatroom 3 ("only that Sister Union's members") used to keep its password inside the browser code and
only hid the room on screen. Now the password is a bcrypt hash in `SecretSettings`; the browser sends it once and the server
remembers "unlocked" for that live connection only. 5 wrong tries per connection per 10 minutes, 20 per internet address per hour.

Until user 1 sets a new password (Admin Hub → Store → "Chatroom 3 password", 8 to 200 characters), **the old password keeps
working** so nothing changes for members on deploy day. Change it soon: the old one is in the public code history (21.024, key list).
**Undo:** remove the `isChatroom3Locked` check in `chat.ts` `refused()`.

### 21.006 UmiMail queue and the hidden weekly immediates

`umimail-queue.ts` (Salem T: "I want my own server to handle the umiMail"). No mail plugin and no outside mail service.
1. Every umiMail (member mail, follower notices, store notices, admin alerts, announcements) is written to `UmiMailQueue` first. The
   sender's "Sent" copy appears at once.
2. Every 15 seconds the worker delivers when the server is quiet (fewer than `UMIMAIL_QUIET_REQUESTS` requests in the last 10 seconds,
   default 40), or when a message has waited `UMIMAIL_MAX_DELAY_MINUTES` (default 15), so nothing waits forever.
3. **Immediates:** each member gets 3 per week (Monday to Sunday, New York time) that jump the queue. The count is **never shown**; the
   API only says whether one is available right now, so the Immediate switch simply turns off after the third. System notices (sales,
   payouts, alerts) are immediate without counting against anyone.
4. Delivered queue rows are kept 7 days, failed ones 90 days.

**Undo:** set `UMIMAIL_QUEUE=off` in the uhub-api environment (everything is delivered at once again, the old behaviour).

### 21.007 WooCommerce is the source of truth: SKU sync

`uhub-api/server/store/catalog.ts` + `inc/uminion-store-bridge.php` (Salem D, L, M).
- **WooProducts** mirrors the WooCommerce catalog (products and variations). It refreshes every hour, right after any product change in
  WooCommerce (WordPress nudges uhub-api), and on Admin Hub → Store → "Sync now".
- **One SKU = one product, everywhere.** Every uHub product has a SKU (a blank one is made up for you; `SkuField.tsx` in the add/edit
  forms). The API refuses a SKU another product already uses, in any letter case. A SKU can be changed but never emptied.
- **What a uHub product does in WooCommerce:**
  - its SKU already exists in WooCommerce → linked. WooCommerce keeps its own name, price and stock; the cart uses WooCommerce's price;
  - its SKU is new → the product is **created** in WooCommerce (marked `_uhub_managed`), and later uHub edits update it;
  - trash → WooCommerce draft (hidden, kept); restore → published again; permanent delete → WooCommerce trash (its SKU is freed).
- **Categories:** `union-store-00` … `union-store-30` (Union stores), `member-stores`, `pixeltickets`. They are created when missing.
- **Missing SKUs:** Admin Hub → Store → "SKU report" lists uHub products whose SKU isn't in WooCommerce, WooCommerce products with
  no uHub match, and name-based guesses. Salem asked to be told about missing products: run it after the deploy (21.023 step 8).
- **Old cart links** (`?add-to-cart=<SKU>`) keep working: the bridge turns a SKU into the product (or variation) id.

**Undo:** `UMINION_STORE_SYNC=off` in the uhub-api environment stops the store module; removing the `require_once` of
`inc/uminion-store-bridge.php` in `functions.php` leaves plain WooCommerce.

### 21.008 Orders, seller escrow (97/3) and PixelTickets delivery

`uhub-api/server/store/orders.ts` (Salem L, GG, HH).
- For a **paid** order (WooCommerce status processing or completed) each line is handled once:
  - **Union product** (stores 0 to 30, or a WooCommerce product the uHub doesn't know) → Union money, nothing to pay out.
  - **Member's product** → a `SellerEscrow` row. Gross = the line + its tax + its share of shipping. **97% is the seller's, 3% the
    Union's.** ~~The seller sees it under My sales (`MyStorePanel.tsx`), marks it shipped with proof (tracking number and/or a picture),
    and **user id 1** approves and records the payout.~~ (out of date: 21.026 has the exact flow Salem asked for: Home → My Store →
    Sales Section, a required photo, then user id 1 releases the exact 97% or denies and refunds the buyer in full.)
  - **PixelTickets product** → the buyer's uHub account gets N tickets per item.
- Then "delivered" is written back to WooCommerce (an order note + `_uhub_delivered`), so both databases know.
- **Refund:** escrow → refunded (if not paid out yet), PixelTickets taken back, once. A refund of the **whole order** counts for every
  line even when it names no lines (that is how a refund made in the Stripe dashboard arrives; this was found and fixed during the
  real WooCommerce check in 21.020). A **part** refund that names no lines can't be matched to a seller, so user 1 gets one umiMail to
  settle it by hand and nothing else changes. A refund after the seller was paid also tells user 1, and changes nothing by itself.
- **Failed payment:** the buyer gets a umiMail asking them to try again. **We never retry a payment ourselves** (Salem HH). A failed
  payout is marked failed and both the admin and the seller are told; user 1 starts a new payout by hand.
- Payouts today are recorded by hand (the money is sent from the Union's bank or Stripe dashboard). Stripe Connect is an optional quest (Quest 138).

Routes: `/api/store/my-orders`, `/api/store/my-sales`, `/api/store/my-sales/:id/shipped`, `/api/store/proof/:id`, and the admin routes
under `/api/store/admin/*` (approve, deny and payout are user id 1 only). 21.026 adds `ship-to`, `deny` and `admin/wallet`.
**Undo:** `UMINION_STORE_SYNC=off` stops order processing; WooCommerce still takes orders normally.

### 21.009 Log first, then do, then confirm, then deliver

`uhub-api/server/store/store-log.ts` (Salem GG, HH). Every store action (take in an order, credit PixelTickets, hold a seller's money,
a payout, a "delivered" note) gets **one** row in `StoreActionLog` with a unique key **before** anything is done:
`logged → doing → done → confirmed → delivered` (or `failed`, with the error kept). The unique key means the same order can never be
credited or paid twice, however often WooCommerce reports it. Every step is also appended to
`DATA_DIRECTORY/store-journal/YYYY-MM.jsonl`, one JSON line per step, so a second server can copy it (21.023 step 11).

**Retention:** category `log` 7 days, `error` 90 days, `purchase` **27 years** (`retain_until`); a daily job deletes rows past it.
Admin Hub → Store → Problems lists the steps that failed (tried again every hour; payments never). **Undo:** none needed; the table only records.

### 21.010 PixelTickets are bought; Million-Pixel board switch

`million-pixel.ts` + `init-v306.cjs` (Salem P, XX; Quest 17).
- New accounts start with **0** PixelTickets (was 1,000). **The first 300 accounts ever made (lowest ids) got 1 each, once**, written
  in `PixelTicketLedger`.
- Tickets are sold as WooCommerce products: SKU `PIXELTICKETS-<N>` (for example `PIXELTICKETS-100`) or the product meta
  `_uhub_pixeltickets`. Buying one needs a uHub login (the checkout refuses PixelTickets for a buyer who isn't logged in to the uHub).
- Every balance change is written to `PixelTicketLedger`.
- **The board stays closed to everyone but user 1** until user 1 opens it (Admin Hub → Store → Million-Pixel board). The literal
  `userId !== 1` check stays in the code (CLAUDE.md rule); the switch only adds a way to open it, and it starts closed.
- "Buy PixelTickets" packs show above the board, **except inside the Android/iPhone apps** (21.021, app-store rules on digital goods).

**Undo:** close the board with the switch. For an order bought while logged out: Admin Hub → Store → "Give PixelTickets for an order bought while logged out" (user 1 only, logged).

### 21.011 The right-side checkout panel

`includes/uhub/src/features/store/CheckoutPanel.tsx` + `src/lib/woo-cart.ts` (Salem M, idea C).
- Opening checkout slides a wide panel in from the right with everything in the Main Cart: quantity +/−, remove, size/colour choice for
  products that have it, then **WooCommerce's own numbers** (items, shipping, tax, total).
- At that moment the panel copies the Main Cart into the WooCommerce cart through WooCommerce's Store API (`/wp-json/wc/store/v1`, same
  website, same cookies). No price or total is computed in React.
- "Checkout" opens WooCommerce's checkout page **inside the panel**, where Stripe takes the payment. When the order is placed the panel
  says thank you and empties the Main Cart.
- Buying starts from the mountain buttons' store entries and the right-hand unionSAM#20 Union and member stores (Salem FF); the old hidden
  placard buttons were removed (21.013).

**Undo:** in `MainCartView.tsx`, remove the `CheckoutPanel` button; the Main Cart works as before (checkout off).

### 21.012 WordPress-side security

`wp-content/themes/astra-child/inc/uminion-security.php` (Salem I, Q).
- The old "CSRF" block in `functions.php` is gone: it started a PHP session on every page and made a token nothing ever checked, so it
  protected nothing, set a cookie on every visitor and stopped pages from being cached. Forms now use WordPress nonces
  (`uminion_csrf_field()` / `uminion_csrf_ok()`).
- XML-RPC is off; the WordPress version is no longer printed; visitors who aren't logged in to WordPress can't list WordPress user names.

`functions.php` changed in **one place only**: the session block became two `require_once` lines. Astra's hookup is untouched.
**Undo:** remove the two `require_once` lines (and, if wanted, put the old block back from git history).

### 21.013 front-page.php clean-up, part 1

(Salem H, J, K.) Removed from `front-page.php`: the legacy UnionRadio PHP accounts at the top of the page (its own MySQL table and
plain-text passwords, Quest 38), the hidden placards AD00002 and the three-sided store placard with their 79 old `data-sku` buttons,
and the always-true `$_SESSION` checks. The picture-version code moved unchanged to `inc/uminion-picture-versions.php`.
The page went from about 13,300 lines to under 3,800. The Astra template header and `get_header()`/`get_footer()` calls are unchanged.
**Undo:** `git show <commit before 21.013>:wp-content/themes/astra-child/front-page.php > front-page.php`.

### 21.014 Quest 15: every page001 removed

(Salem Q: "We dont have page001 at all.") Every `page001.uminion.com` link, name and saved database address now points at
www.uminion.com:
- right-carousel store links → `https://www.uminion.com/cart/?add-to-cart=<SKU>`; the Union card → its www product page;
- saved addresses in the uHub database are rewritten at every start (`init-v306.cjs`, only rows that still contain `page001`);
- the mount id is now `emojiLineForGitHubQuest34onFrontPage` (the old id still works as a fallback in `main.tsx`);
- the Beta Buttons are labelled "Beta 001" … instead of "Page001" …

**Undo:** `git revert` the 21.014 commit (the database rewrite can't be undone, but page001 was dead anyway).

### 21.015 Infrastructure: named WordPress volume, Apache safety, closed ports

(Salem R, AAA, DD; Quest 41.)
- **Named WordPress volume.** `docker-compose.yml` now mounts `/var/www/html` from the named volume `uminion_wordpress_site`. Before,
  it was an anonymous volume, and `docker compose down` then `up` brought WordPress back without WooCommerce, Astra or media
  (13.000 warning #3). **One-time VPS step before the first V3.06 deploy:** copy the old volume across with
  `scripts/vps-move-wordpress-to-named-volume.sh` (21.023 step 2). The script only reads the old volume and never deletes anything.
- **Self-healing plugins.** The image keeps a copy of Astra, WooCommerce and the WooCommerce Stripe gateway
  (`scripts/fetch-wordpress-extensions.sh`, at build time). At start, `scripts/start-wordpress.sh` copies one in **only if it is
  missing**. Existing plugins and their settings are never overwritten; WordPress updates them as usual.
- **Apache safety** (`apache-uminion-security.conf`): request size limit 64 MB (the meme and UnionRadio upload routes and WordPress media
  uploads keep their own larger limits), security headers (`nosniff`, `SAMEORIGIN`, `Referrer-Policy`, a `Permissions-Policy` that
  lets Stripe use payments), no server version, and refused addresses for database, backup, environment and git files and for the old
  `/includes/*.php` scripts.
- **Port 4002** is published on `127.0.0.1` only, so the site can't be reached around nginx by IP. (Check nginx uses
  `127.0.0.1:4002` or `localhost:4002`: 21.023 step 1.) The three sqlite-web ports were already loopback-only.
- **sqlite-web passwords.** The three database browsers ask for a password when the file
  `/root/private-includes/sqlite-web/password` exists and isn't empty (21.023 step 4). With no file, they behave as before.

**Undo:** remove the `wordpress_site` lines from `docker-compose.yml` (WordPress then goes back to an anonymous volume, so copy the
data back first), set the port back to `"4002:80"`, and remove the `a2enconf uminion-security` line in `Dockerfile`.

### 21.016 front-page.php clean-up, part 2

(Salem H: "most of commented out out of date code feel free removing".) Removed the commented-out legacy UnionRadio blocks (MP3 form,
video recorder, PAUSED guard, old markup) and the commented-out PHP logout link. Each spot keeps a one-line PHP comment saying what
was there. `php -l` and the browser check pass. **Undo:** as 21.013, from the commit before 21.016.

### 21.017 The website as an app (PWA, Android, iPhone)

(Salem YY: "make sure we are compliant then to be approved for both stores".)
- **Install as app (PWA).** `app-web/` is copied to the site root by both Dockerfiles: `uminion.webmanifest` (name "Uminion Union",
  colour #0d3b4f, icons in `/app-icons/`), `uminion-sw.js` (service worker), `offline.html`, `privacy-policy.html`,
  `delete-account.html`. `front-page.php`'s `<head>` links the manifest and registers the service worker (6 lines after the viewport
  tag; nothing else in the head changed).
- **The service worker never stores private things.** It only gives page loads an offline page when there's no internet. It never
  answers for `/api`, chat, logins, wp-admin, the WooCommerce cart, checkout, account or product pages, uploads or form posts.
- **Android and iPhone** (`apps/uminion-app/`, Capacitor 9): a thin app that opens https://www.uminion.com/?source=app, adds
  `UminionApp/1.0` to its browser name so the site knows it's inside the app (`includes/uhub/src/lib/native-app.ts`), and asks for
  camera, microphone, photos and location only because the site uses them (Go-Live!, recordings, pictures, UmiMatch and Pantry maps).
- **Android build on GitHub:** Actions → "Build Android app" → Run workflow (manual only, never on push). It needs four repository
  secrets for the upload key (21.023 step 13). Without them it still makes a debug build to try on a phone.
- **iPhone build** needs a Mac with Xcode, or a cloud Mac service (21.023 step 13).

**Undo:** delete `app-web/`, `apps/`, the workflow file, the two `COPY ./app-web` lines in the Dockerfiles and the 6 head lines in
`front-page.php`. Installed copies stop updating; the service worker can be removed by serving an empty `uminion-sw.js`.

### 21.018 Secret scan test

`uhub-api/tests/v306-secret-scan.test.mjs` runs with every `npm test`. It reads every tracked text file and fails if it finds
something shaped like a live Stripe key, a webhook secret, a private key block, an AWS, GitHub, Slack, Google or AI-service token, or
an Android signing key file. Placeholders (`secret004`, `XXXXXX`) pass. **If it ever fails:** remove the value, and rotate the key
(the repository is public, so a pushed secret must be treated as known). **Undo:** delete the test file.

### 21.019 How to switch or add a payment gateway

The checkout panel shows **WooCommerce's own checkout page**, so a gateway is a WooCommerce setting, not code.
1. **Stripe (now, production mode):** WordPress → WooCommerce → Settings → Payments → Stripe. Enter the live publishable and secret
   keys from the Stripe dashboard there (they live in the WordPress database, never in this repository). Apple Pay and Google Pay can be
   switched on in the same screen.
2. **Add another gateway** (for example Square or Authorize.net; Salem prefers no PayPal): install its official WooCommerce plugin
   (keep the total under 7 plugins, Salem D), enable it under Payments, and put it in test mode first.
3. **Two code places to update for a new gateway's own pages:**
   - `apache-uminion-security.conf`, the `Permissions-Policy` line: add the gateway's payment domain next to `https://js.stripe.com`;
   - `apps/uminion-app/capacitor.config.json`, `allowNavigation`: add its domains so the apps don't open it outside.
4. **Turn Stripe off:** untick it under Payments. Orders already paid are kept; refunds of Stripe orders still go through Stripe.

### 21.020 V3.06 test pass and tally

Run on 2026-12-15, in Claude Duet's cloud computer, on the final code of this branch. "×2" means run twice, both times green.

**1. Automated tests (`cd uhub-api && npm test`): 160 of 160 passed, ×2.** 33 test files. **After 21.026–21.028 (second round, same day): 161 of 161, ×2**, 34 files (see point 7). **After 21.029–21.031 (round 4): 164 of 164, ×2**, 36 files (see point 8). The ones added in V3.06:

| Test file | What it proves |
|---|---|
| `v306-store-flow.test.mjs` | A real uhub-api with a pretend WordPress that checks every one-time code. One escrow row per line however many nudges arrive; 97/3 split of line + tax + shipping share; PixelTickets credited once and taken back once; delivered note sent once; purchase rows kept 27 years; only user 1 approves and pays out; a failed payout is recorded and never retried; never paid twice; refund after payout leaves the money alone; whole-order refund with no lines; part refund with no lines tells user 1 once; failed payment tells the buyer once; unsigned webhook refused; nudge from outside Docker refused; bad codes refused; proof pictures only for seller and admin; cross-site requests refused; Million-Pixel closed to everyone but user 1; "log out everywhere" ends old logins. |
| `v306-account-mail.test.mjs` | Sign-up cookie (7 days, HttpOnly, SameSite=Strict, no Domain), the "u" prefix kept, email and phone saved and shown only to the owner, wrong password changes nothing, bad email refused, the 3 hidden weekly immediates (4th goes in the queue, no counts shown anywhere), the queue delivers, "log out everywhere". |
| `v306-apps.test.mjs` (4) | App manifest and icons, the offline helper never stores private pages, the app is recognised as the app, Android permissions, iPhone permission texts, signing keys only from secrets, privacy and delete-account pages, PixelTickets hidden inside the apps, the social icon links in `front-page.php`. |
| `v306-infrastructure.test.mjs` (5) | The four VPS lines of `docker-compose.yml` unchanged, WordPress reachable only through nginx and kept in a named volume, the image carries Astra, WooCommerce and Stripe, Apache limits and headers and closed secret files, the one-time volume move script only reads. |
| `v306-quest15-page001.test.mjs` (3) | No source file links to page001, saved page001 links are moved to www.uminion.com once, and the SKU cart link is turned into a product id. |
| `v306-secret-scan.test.mjs` (1) | No secret-shaped value in any tracked file (also checked that it does catch a planted fake key). |
| `v306-account-purge.test.mjs` (1, 21.027) | Leftovers of an account deleted 31 days ago are erased (saved copies, profile copy, its umiMail, queued mail, its own uploaded files); a 5-day-old delete is kept until its 30 days are up; erased once; the username, purchase and wallet records, mail in other people's inboxes and shared pictures are kept. |

Older test files that V3.06 changed were updated and pass (for example `mobile-dashboard`, `round6-13059`, `meme-media`, `user-photos`).

**2. Builds and code checks.**
- uhub-api `npm run build` (TypeScript): clean. The committed `dist` matches the source.
- uHub `npm run build`: clean, and the built `dist` came out identical to the committed one. TypeScript check: 53 old messages, the same
  count as before V3.06 (no new ones).
- pantry-finder `npm run build`: clean.
- PHP syntax check (PHP 8.2) on all 6 theme PHP files and both local-preview PHP files: 8 of 8 clean.
- `front-page.php` loaded in a browser emulator (jsdom): 0 script errors.
- `docker compose config` on `docker-compose.yml` and the preview compose file: both valid. `docker-compose.yml` lines 13 to 15 and 63 untouched.

**3. The real WordPress image (built from this branch's Dockerfile, run in a container).**
- 200 for the app manifest (correct type), the offline helper (no-cache), the offline, privacy and delete-account pages, the app icons and the uHub script.
- 403 for `.sqlite` files, `/includes/*.php`, `/.git/` and `/icons/`. Security headers present. `apache2ctl -t`: Syntax OK. A 70 MB upload gets 413.

**4. Real WordPress + WooCommerce + Stripe plugin + uhub-api, wired together (local test copy, deleted afterwards).**
- The Astra child theme loads on an Astra parent with no PHP warnings or errors; the front page, shop, cart, checkout and login pages all 200.
- XML-RPC off (405); the public user list closed (404); `?author=1` doesn't reveal usernames.
- Products made in WooCommerce reached the uHub through "Sync now" by SKU, with PixelTickets packs recognised (100 per item).
- A product a member made in the uHub appeared in WooCommerce with its SKU and seller; trash hid it, restore brought it back, and the
  top-admin delete moved it to WooCommerce's trash and freed the SKU. A member could not trash someone else's product.
- `/cart/?add-to-cart=<SKU>` puts the right product in the WooCommerce cart; an unknown SKU is ignored.
- A paid order: seller hold 19.40 / Union 0.60 on a 20.00 item, 200 PixelTickets credited once. WooCommerce's own order hooks nudged
  the uHub straight away for a second order. A whole-order refund then took the hold and the tickets back, once.
  **This step found a real bug** (refunds that name no lines were skipped), fixed in `uhub-api/server/store/orders.ts` and now covered by
  `v306-store-flow.test.mjs`.

**5. The VPS deploy sequence, rehearsed on a copy of `main` with pretend VPS edits.** With step 2b of 21.023: stash, pull and pop are
clean, and the four VPS lines stay. Without step 2b: git stops on the two old database files; the recovery line in step 2b was tested
and works.

**6. What could not be tested here, and why.**
- Building the Android app: Google's download server is blocked in this cloud computer. The GitHub action in 21.017 builds it.
- Building the iPhone app: needs a Mac with Xcode (21.021).
- Downloading WooCommerce and the Stripe plugin during the image build: blocked here; the same script was tested with local copies, and
  works on the VPS, which can reach wordpress.org.
- A real Stripe payment: needs your live keys, which never go in this repository. Do one small real purchase after steps 5 to 7 of 21.023, then refund it, to see both go through.
- Chatroom 3's password over a live chat connection: checked in the source and by the server tests, not in a live browser.

**7. Second round (21.026 to 21.028, after Salem's answers to the 12 questions), 2026-12-15.**
- `npm test`: **161 of 161, ×2.** `v306-store-flow.test.mjs` now also proves: user 1 gets one "money is held" umiMail per order; UnionWallet's
  ledger holds the whole sale until release; the seller's Sales Section shows the money waiting; the ship-to address is read from the
  WooCommerce checkout for the seller only, and no table stores it; "I shipped it" without a photo is refused; the photo is kept and only
  the seller and user 1 can see it; no release before shipping; a release without the exact amount, or with more than the 97%, releases
  nothing; release puts 97% on the seller's account and 3% in UnionWallet; once sent, nothing is owed for that sale; a paid-out sale can't
  be denied; deny is user 1 only; a refund that fails keeps the money held and is never retried by the server; "Refund again" refunds the
  whole sale once; both tries logged; the Store sales Traffic page is user 1 only and lists sellers and buyers. New: `v306-account-purge.test.mjs`.
- uhub-api `npm run build` and server TypeScript check: clean. uHub `npm run build`: clean; TypeScript check: still the same 53 old messages.
- PHP syntax check of `inc/uminion-store-bridge.php` (PHP 8.3): clean. The new `refund-line` route and the ship-to address were not run
  against a real WooCommerce this round (the container tool was not available); they use WooCommerce's own `wc_create_refund` and the
  order's shipping address. Check once after the deploy: deny a small test sale and see the refund in WooCommerce → Orders and Stripe.

**8. Round 4 (21.029 to 21.031: sale umiMails and photos, the money trail and its guards, error tracing), 2026-12-15.**
- `npm test`: **164 of 164, ×2**, 36 files. New: `v306-everything.test.mjs` (2 tests: the error-trace cleaner, and the whole round end to end:
  main doors answer with a request id, sale and receipt umiMails, photo limits including a 16 MB photo refused, release, refund and payout
  blocked and logged when UnionWallet doesn't hold the money, then the real release, payout and deny with the buyer and seller in the trail and
  every sale adding up, a real server error and a browser error on the Error traces pages with file, line, request id and member, and nothing
  private kept) and `v306-ship-reminders.test.mjs` (5-day reminder and 7-day notices once each, nothing refunded). `v306-store-flow.test.mjs`
  now also checks the sale umiMails, the receipt, priority sending, up to 5 photos and who can see them, and the approved umiMail's amount.
- uhub-api `npm run build` and server TypeScript check: clean. uHub `npm run build`: clean; TypeScript check: still the same 53 old messages.
- No PHP, `docker-compose.yml`, `front-page.php`, `functions.php` or deploy workflow file was changed this round.
- Not tested here: the new pages in a real browser on the live site, and a real Stripe refund. After the deploy, open Traffic pages 18 and 19
  as user id 1, and deny one small test sale to see the refund and the trail.

### 21.021 Getting approved on Google Play and the App Store

- **Digital goods rule.** Both stores require their own in-app purchase for digital items used inside an app. PixelTickets are digital,
  so **the apps hide "Buy PixelTickets"** and the checkout refuses PixelTickets inside the app. Members buy them on the website; the
  balance then works everywhere. Physical goods (T-shirts, the Union card as real-world membership) may use Stripe in the app.
- **"Just a website" risk** (Apple guideline 4.2). Apple can refuse apps that only wrap a site. The app helps its case with: an
  offline page, a home-screen icon and splash, camera/microphone/location used for real features (Go-Live!, recordings, maps), and
  a member community. Push notifications would strengthen it (optional quest).
- **Account deletion.** Both stores require it inside the app and on the web: Settings → My stuff → Delete My Account (13.059), and the
  web page https://www.uminion.com/delete-account.html for the store forms. **Google Play also asks whether the data is erased:** what is
  left of a deleted account is erased automatically 30 days later (21.027); purchase records are kept for tax law, which Google allows
  ("kept for legal reasons"). Answer the Data deletion form that way.
- **Children.** ~~The privacy page says the site is not for children under 13 (Salem K). In Google Play's Target audience form, pick
  13 and over only (or 18+ if you prefer, given the +18 areas)~~ (out of date, 22.057: the whole site is 18+, Salem); Target audience = 18 and
  over only; in App Store Connect, don't choose the Kids category.
- **Contact email for the listings and privacy page:** storytellingsalem@outlook.com (Salem G). The privacy page tells members to use
  UmiMail first.
- **Privacy.** Use https://www.uminion.com/privacy-policy.html. Data safety (Google) and privacy labels (Apple), from what the code
  does: name/username, email and phone (optional, account only), photos and recordings the member posts, approximate and precise
  location (UmiMatch, Pantry Finder, only when the member uses them), purchases (through WooCommerce and Stripe), no ads and no tracking
  across other companies' apps, data not sold.
- **Reviewer test account.** Both stores need a working login for their reviewers. Make one normal (not admin) account for them.
- **Age rating.** The site has 18+ content behind its +18 switch (13.059). Answer the rating questionnaires honestly; expect 17+ (Apple)
  / Mature (Google) unless 18+ content is turned off in the app.
- **Encryption.** `ITSAppUsesNonExemptEncryption` is set to false (the app only uses standard HTTPS).

### 21.022 Firewalls explained: kinds, pros and cons (2026)

(Salem OO.) A firewall decides which network traffic may reach a computer or a program. They work at different places, and the
safest setup uses several layers, each catching what another misses.

**1. Provider (cloud) firewall: Hostinger's VPS firewall in hPanel.** Rules run on Hostinger's network before traffic reaches the VPS.
- Pros: blocks traffic before it uses any of the VPS's resources; can't be undone by a mistake inside the server or by Docker; easy to
  manage from the browser; still protects you if the server itself is misconfigured.
- Cons: simple rules only (ports and addresses, no "this many tries a minute"); a separate place to remember; a wrong rule can lock you
  out of SSH (Hostinger's browser terminal still works).
- For us: allow 22 (SSH), 80 and 443 only; everything else closed.

**2. Host firewall on the server: nftables / iptables, with ufw or firewalld as friendly front ends.** The Linux kernel filters every
packet. `iptables` is the older command, `nftables` the modern one (Ubuntu and Debian use nftables underneath today), and `ufw`
("uncomplicated firewall") writes those rules for you.
- Pros: free, built in, very fast; can rate-limit (for example `ufw limit 22/tcp`); works even if the provider firewall is off.
- Cons: **Docker bypasses ufw.** Docker writes its own iptables rules, so a published port such as `"4002:80"` was reachable from the
  internet even with ufw saying "deny". The fix is what V3.06 did: publish container ports on `127.0.0.1` only, or add rules to the
  `DOCKER-USER` chain (the tool `ufw-docker` does this). A mistake can also lock you out of SSH.

**3. Docker networks and loopback binding.** Containers on `uminionnet` talk to each other by name; only nginx is public. Ports bound to
`127.0.0.1` (4002, 8091 to 8093) are reachable only from the VPS itself (or through an SSH tunnel).
- Pros: the strongest and simplest rule ("not on the internet at all"); no firewall rule to forget.
- Cons: you reach the database browsers through an SSH tunnel instead of a web address.

**4. Reverse proxy limits: nginx.** nginx can limit requests per address (`limit_req`), connections (`limit_conn`) and body sizes, and
add HSTS.
- Pros: understands web requests (paths, methods), so it can protect only the login or upload routes; already installed.
- Cons: only protects web traffic; settings are easy to get subtly wrong; nginx config lives outside this repository.

**5. Web application firewall (WAF): Cloudflare in front of the site, or ModSecurity with the OWASP Core Rule Set inside nginx/Apache.**
Inspects each web request for known attack patterns (SQL injection, cross-site scripting, scanners).
- Pros (Cloudflare): hides the VPS's real address, absorbs large floods (DDoS), bot management, free tier, caching as a bonus.
- Cons (Cloudflare): all traffic passes through another company; WebSocket (live chat) and big uploads need its settings checked; the
  free plan's upload limit is 100 MB per request, which matters for UnionRadio and videos.
- Pros (ModSecurity): stays on your server, no third party.
- Cons (ModSecurity): false alarms block real members until tuned; uses CPU; needs care with WooCommerce and the uHub's JSON.

**6. Intrusion prevention: fail2ban or CrowdSec.** Reads log files and bans addresses that keep failing (SSH passwords, WordPress
logins, 404 scanners) for a while.
- Pros: stops password guessing that the other layers allow through; CrowdSec shares bad addresses between its users.
- Cons: only acts after the first tries; must be told about Docker (bans go in the `DOCKER-USER` chain); can ban a member who mistypes
  a lot (the uHub already locks logins after 5 tries for 3 hours, 13.059).

**7. Outbound (egress) filtering.** Limits where the server itself may connect to.
- Pros: if something on the server is ever broken into, it can't easily send data out or join a botnet.
- Cons: WordPress, WooCommerce, Stripe, plugin updates and Docker builds all need the internet, so the allow list is long and breaks
  updates when it is wrong. Usually left for later.

**8. Next-generation / hardware firewalls** (Fortinet, Palo Alto, pfSense/OPNsense). For offices and private networks; not something a
single VPS needs.

**Recommended for uminion.com, in order:** (1) Hostinger firewall: 22, 80, 443 only; (2) ufw with the same rules plus `ufw limit 22`,
and `ufw-docker` or the `DOCKER-USER` chain; (3) keep every container port on `127.0.0.1` (done in V3.06); (4) nginx: HSTS and a
`limit_req` on `/api/auth/` and `wp-login.php`; (5) fail2ban for SSH; (6) consider Cloudflare later, after checking chat and upload
sizes. Step-by-step commands are in 21.023 step 10 and Quest 36.

### 21.023 Steps only Salem can do (on the VPS and in accounts), step by step

Do them in this order. Commands are run on the VPS as root in `/docker/uminionclassicv001` unless a step says otherwise. Nothing here
deletes data.

**Step 1. Check nginx reaches WordPress on 127.0.0.1 (before the deploy).**
1. `grep -n proxy_pass /etc/nginx/sites-available/uminion`
2. Every line that sends to port 4002 must say `127.0.0.1:4002` or `localhost:4002`. If one says the server's public address, change it
   to `127.0.0.1:4002`, then `nginx -t` and `systemctl reload nginx`.

**Step 2. Copy WordPress into its named volume (before the first V3.06 deploy, while the site is running).**
1. Get the script without changing anything else:
   `git fetch origin V3.06-TeenyTinyUpgrade && git show origin/V3.06-TeenyTinyUpgrade:scripts/vps-move-wordpress-to-named-volume.sh > /root/vps-move-wordpress.sh`
   (after the merge to main, use `origin/main:` instead).
2. `bash /root/vps-move-wordpress.sh`
3. It prints which volume it copied and ends with "Done". It refuses if WordPress already uses the named volume (nothing to do).
4. Already ran `docker compose down` first? `bash /root/vps-move-wordpress.sh --find` lists old volumes that look like WordPress; then
   `bash /root/vps-move-wordpress.sh --from <that volume name>`.
5. Keep the old anonymous volume. **Never** run `docker volume prune`, `docker system prune` or `down -v`.

**Step 2b. Put aside the two old repo-folder databases (Quest 60, before the deploy).** V3.06 stops tracking
`uhub-api/data/database.sqlite` and `pantry-api/data/database.sqlite` (nothing uses them; the APIs read their Docker volumes). If the
VPS copies have local changes, `git stash` would hold them and `git stash pop` would stop with a conflict after the pull (the automatic
deploy, `scripts/deploy-vps.sh`, would stop safely without replacing the running site). So first:
1. `mkdir -p /root/backup-repo-dbs-$(date +%F) && cp -a uhub-api/data/database.sqlite pantry-api/data/database.sqlite /root/backup-repo-dbs-$(date +%F)/`
2. `git checkout -- uhub-api/data/database.sqlite pantry-api/data/database.sqlite` (puts the committed copies back, so nothing is stashed for them).
3. After the pull, git removes those two working-tree files; that is expected. `uhub-api/data/memebox.sqlite` (untracked) stays.
4. If you skipped this and `git stash pop` says "deleted by us: uhub-api/data/database.sqlite": your four `docker-compose.yml` lines
   were still put back. Run `git reset -q && git stash drop`, check with `grep -n "WORDPRESS_DB\|JWT_SECRET" docker-compose.yml`, and carry on
   with the build. (Tested on a copy of this situation: the next deploy's stash works normally afterwards.)

**Step 3. Deploy.** Merging into `main` deploys automatically (`deploy.yml`). Or by hand, the usual way: `docker compose down`,
`git stash`, `git pull`, `git stash pop`, `docker compose build --no-cache`, `docker compose up -d`. After it starts:
`docker compose logs --tail=50 wordpress uhub-api` should show no errors, and the site should look as before.

**Step 4. Give the database browsers a password.**
1. `mkdir -p /root/private-includes/sqlite-web && chmod 700 /root/private-includes/sqlite-web`
2. `openssl rand -base64 24 > /root/private-includes/sqlite-web/password && chmod 600 /root/private-includes/sqlite-web/password`
3. `cat /root/private-includes/sqlite-web/password` and save it in your password manager.
4. `docker compose up -d --force-recreate sqlite-web uhub-sqlite-web memebox-sqlite-web`
5. Open one through your SSH tunnel: it now asks for that password.

**Step 5. Stripe in production mode.**
1. WordPress admin → Plugins: check **WooCommerce** and **WooCommerce Stripe Gateway** are active (activate them if not).
2. Stripe dashboard → Developers → API keys (live mode): copy the publishable key and secret key.
3. WooCommerce → Settings → Payments → Stripe → Settings: paste them in live mode, save. Turn on Apple Pay / Google Pay if wanted.
4. Stripe's own setup screen offers to create the webhook for you; accept it there (it is Stripe → WordPress, separate from ours).
5. Buy something cheap with a real card, check the order arrives and shows in My orders, then refund it from WooCommerce.

**Step 6. PixelTickets products.** For each pack: WooCommerce → Products → Add new: name (for example "100 PixelTickets"), tick
**Virtual**, price, **SKU** `PIXELTICKETS-100` (the number is how many tickets), category **PixelTickets**, publish.
(Prices and pack sizes are yours to set in WooCommerce. The uHub reads both from WooCommerce on every sync: the pack size from the SKU
number, the price from the product. Nothing in the code sets a price; change it in WooCommerce and press Sync now.)

**Step 7. Sync the catalog.** uHub → Admin Hub → Store → **Sync now** (top of the page).

**Step 8. Missing SKUs.** Admin Hub → Store → **SKU report**. Each uHub product without a WooCommerce match is listed with a
guess. Give it the right SKU in the uHub edit form, or create the product in WooCommerce with that SKU.

**Step 9. Pictures check.** Open these two addresses; if either doesn't show a picture, upload it to WordPress media (December 2025
folder) with that exact name:
`https://www.uminion.com/wp-content/uploads/2025/12/iArt06505.15-Made-on-NC-JPEG.png` and the same with `.16`.

**Step 10. Firewall and HSTS** (21.022 explains why).
1. hPanel → VPS → Security → Firewall: create rules allowing TCP 22, 80, 443 from anywhere; drop the rest; apply to this VPS.
2. On the VPS: `ufw allow 22/tcp && ufw limit 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw enable` (keep your SSH session
   open and test a second login before closing it).
3. nginx, inside the `server { listen 443 …` block of `/etc/nginx/sites-available/uminion`, add
   `add_header Strict-Transport-Security "max-age=31536000" always;`, then `nginx -t && systemctl reload nginx`.
4. Optional: `apt install fail2ban` (its default protects SSH).

**Step 11. Off-server backups (redundancy, Salem GG).**
1. Make a second place: a small second VPS, or storage such as Backblaze B2 / Hetzner Storage Box.
2. Every night, copy: the MySQL dump (`docker exec uminionmysql mysqldump --all-databases …` with the root password from your private
   file), the volumes `uhub_data`, `uhub_logs`, `pantry_data`, `uminion_wordpress_site` (a `docker run --rm -v <volume>:/v:ro … tar`),
   and `/root/private-includes`. `DATA_DIRECTORY/store-journal/*.jsonl` (in `uhub_data`) is the purchase journal: it must be included.
3. Use `restic` or `rclone` with encryption; keep 7 daily, 4 weekly, 12 monthly copies.
4. Once a month, restore one copy into the preview to prove it works. (Quest 20 has more detail.)

**Step 12. Rotate keys** (the first optional quest, 21.024).

**Step 13. App store accounts and builds.**
1. Google Play Console (one-time fee) and Apple Developer Program (yearly fee), in the Union's name. Both ask for identity and a
   D-U-N-S number for an organisation.
2. **Android upload key** (on a computer with Java, or ask for help): `keytool -genkeypair -v -keystore uminion-upload.jks -keyalg RSA
   -keysize 2048 -validity 10000 -alias uminion`. Keep the file and passwords in your password manager; never commit them.
3. GitHub → repository Settings → Secrets and variables → Actions: add `UMINION_ANDROID_KEYSTORE_BASE64` (the .jks file as base64:
   `base64 -w0 uminion-upload.jks`), `UMINION_ANDROID_KEYSTORE_PASSWORD`, `UMINION_ANDROID_KEY_ALIAS` (`uminion`),
   `UMINION_ANDROID_KEY_PASSWORD`.
4. GitHub → Actions → "Build Android app" → Run workflow. Download the `uminion-android` artifact: the `.aab` goes to Play Console
   (internal testing first), the debug `.apk` can be installed on a phone to try.
5. iPhone: open ~~`apps/uminion-app/ios/App/App.xcworkspace`~~ `apps/uminion-app/ios/App/App.xcodeproj` (22.047: the project uses Swift packages, so there is no `.xcworkspace`; see section 24) in Xcode on a Mac (or a cloud Mac service such as Codemagic or a rented
   Mac), set the team, then Product → Archive → upload to App Store Connect → TestFlight first.
6. Fill in the store forms with 21.021 (privacy page, delete-account page, data safety, reviewer account, age rating).

**Step 14. Afterwards.** Remove 13.000 warning #3 once step 2 is done and a `docker compose down`/`up` keeps the site working.
Don't delete the old anonymous WordPress volume for at least a month.

### 21.024 Optional quests after V3.06

**0. ⭐ TOP: rotate keys and passwords (Salem EE).** Do this after the V3.06 deploy. Each item: where it is, and how to change it.

| Key / password | Where it lives | How to rotate |
|---|---|---|
| `JWT_SECRET` (uHub logins) | VPS `docker-compose.yml` line 63 (local edit, never in git) | `openssl rand -base64 48`, replace the value, `docker compose up -d uhub-api`. Everyone logs in again. |
| WordPress DB user/password | VPS `docker-compose.yml` lines 13–14 + MySQL | change in MySQL first (`ALTER USER`), then the compose lines, then `docker compose up -d wordpress` |
| MySQL root password | `uminionmysql` container / your private file | `ALTER USER 'root'@…` inside MySQL; update your private notes and backup script |
| WordPress admin passwords | WordPress → Users | each admin changes theirs; turn on two-step login if you add a plugin for it |
| Chatroom 3 password | uHub Admin Hub → Store | set a new one (the old one is in public git history) |
| Stripe live keys | WooCommerce → Settings → Payments → Stripe; Stripe dashboard | Stripe → API keys → "Roll key", paste the new secret key into WooCommerce |
| Stripe webhook signing secret | Stripe → Webhooks; WooCommerce Stripe settings | roll in Stripe, paste in WooCommerce |
| `WOOCOMMERCE_WEBHOOK_SECRET` (only if you set it) | uhub-api environment | new random value in both WooCommerce → Webhooks and the environment |
| sqlite-web password | `/root/private-includes/sqlite-web/password` | write a new one (21.023 step 4) and recreate the three containers |
| `/root/private-includes/includes` DB connection files | VPS private folder | update after the DB password change |
| Android upload key passwords | your password manager + 4 GitHub secrets | the key itself can't change once published (Google can reset it on request); passwords can |
| GitHub secrets for the VPS deploy (`deploy.yml`) | GitHub → Settings → Secrets | make a new SSH deploy key, put the public half in the VPS `authorized_keys`, update the secret, remove the old key |
| VPS root / SSH keys | Hostinger hPanel, `~/.ssh/authorized_keys` | new key pair, remove old keys; prefer key-only login |
| Hostinger, GitHub, Google Play, Apple, Stripe account passwords | each website | change, and turn on two-step login everywhere |

**Other optional quests (as Salem placed them):**
1. **Quest 5 and Quest 11:** caching (nginx, LiteSpeed/CDN). Lag is fine for now.
2. **Quest 47:** bring in the 440 store product photos.
3. **Quest 65 and Quest 130:** Web Push notifications and offline episode saves (the app projects in 21.017 make both easier).
4. **Admin roles from the database** instead of by username at sign-up (Quest 26).
5. **Read the WordPress DB login from settings** instead of the PHP connection file.
6. **Deeper upload checks** (file types inside videos and audio, virus scanning).
7. **JWT across subdomains** (Salem CC): if a future `page001.uminion.com` (or any subdomain) must share the login, give the cookie
   `Domain=.uminion.com` in `session-cookie.ts` (`cookieBase()`), add the subdomain to `UMINION_ALLOWED_ORIGINS` and the socket origins
   in `index.ts`, and keep `SameSite=Strict` (subdomains of the same site still count as same-site). Only do this for subdomains you
   fully control, since every one of them would then receive the login cookie.
8. **Quest 53:** move the live uHub databases into `DATA_DIRECTORY/db/` (Quest 60 was done in 21.025). Salem (L, 2026-12-15) moved it
   to the optional quests.
9. ~~**Erase soft-deleted content of deleted accounts** after a waiting period~~ (done in 21.027: 30 days).
10. **Stripe Connect** for automatic seller payouts instead of recording payouts by hand (Quest 138).
13. ~~**Remind sellers who haven't shipped**, and tell user 1 about slow shippers (Quest 139).~~ (done in 21.029: 5-day reminder, 7-day notices)
14. **Products made only in WooCommerce** shown in the uHub (Quest 140).
15. **Million-Pixel prices per change:** 1, 2, 4 … 512 PixelTickets today; change only if Salem wants (Quest 145).
16. **A daily money check** that umiMails user id 1 only when a sale stops adding up (Quest 146, from 21.030).
17. **Compare UnionWallet with Stripe's real balance** each day, read only (Quest 147, from 21.030).
18. **Error alerts** for new or sudden errors, and source-file lines for uHub page errors (Quest 148, from 21.031).

All of these are in `Quests-To-Tackle-On-Before-3rd-Birthday.md`, Part 7, "V3.06 optional quests" (Quests 53 and 137 to 148; item 0 is
Quest 137, item 7 Quest 143, item 6 Quest 144, items 11 and 12 Quests 142 and 141), each with what brought it up.
11. **WooCommerce webhooks** (optional; WordPress already nudges uhub-api and the hourly check catches misses): WooCommerce → Settings
    → Advanced → Webhooks → "Order updated" to `http://uhub-api:4001/api/store/webhooks`, with a secret also set as
    `WOOCOMMERCE_WEBHOOK_SECRET` for uhub-api.
12. **App push notifications** (Firebase for Android, APNs for iPhone).

### 21.025 Quest 60: the two unused repo-folder databases are no longer tracked

(Salem LL: "[53, 60, 21] i have a fresh vps backup go ahead".) `git rm --cached uhub-api/data/database.sqlite pantry-api/data/database.sqlite`.
The files stay on any computer that already has them, and `.gitignore` already keeps them out. `uhub-api/seed/database.sqlite` stays
tracked: a brand-new install starts from it. Nothing reads the two files (the APIs use the volumes `uminionclassicv001_uhub_data` and
`uminionclassicv001_pantry_data`; Salem checked on 2026-12-12). VPS: do 21.023 step 2b before the deploy. Quest 21 is now done too.
**Undo:** `git add -f` the two files (only if a backup copy is wanted in git; they hold no members).

**Quest 53 (databases in their own folder) was not moved in V3.06:** the `/data` address already serves only the picture folders
(13.021) and Apache refuses `.sqlite` files (21.015), so no web address reaches them. Moving the live files changes paths in about nine
places (uhub-api, its scripts, the three sqlite-web services, backups). It is kept as a quest (see the final V3.06 report).

### 21.026 How a seller gets paid: Sales Section, shipping photo, release or deny, UnionWallet

Salem's answers C, D, H and I (2026-12-15), built exactly as asked. **Seller** = the member whose product was bought. **Buyer** = the
member who paid. **UnionWallet** = the Union's money, which holds every member sale until user id 1 decides.

**The flow, step by step.**
1. **The buyer pays** in the WooCommerce checkout (Stripe). The money lands in the Union's Stripe account, so UnionWallet holds it.
   uhub-api sees the paid order (21.008) and writes it to the database.
2. **User id 1 gets one umiMail per order:** who bought it, and for each member sale "$X goes to <seller> once you approve" (97%), the 3%
   for UnionWallet, and the Union's own total (stores 01 to 30 and PixelTickets are all UnionWallet's, Salem I).
3. **The seller gets a umiMail** and finds the sale in **uHub → Home → My Store → Sales Section** (`SalesSection.tsx`): what they made
   so far, what is waiting, what was released, what was sent, and per sale the item, the amount they get and **where to ship it**. The
   address is read from that order's WooCommerce checkout each time the seller opens it (shipping address, or billing if there is none),
   only while the sale still needs shipping. The uHub never stores the address.
4. **The seller ships, then presses "I shipped it"** for that one sale and **must attach a photo** (21.029: 1 to 5 photos, JPG or PNG, 15 MB each) of the shipped item (carrier and
   tracking number are optional). User id 1 gets a umiMail with the photo link and the exact amounts. A seller can replace the photo
   until user 1 decides.
5. **User id 1 decides** in **Admin Hub → Store → Seller payouts** (`StoreAdminPanel.tsx`), which shows each sale with seller, buyer,
   amounts and the photo:
   - **Release $X:** a confirm box shows the exact 97% for this sale and the 3% that stays in UnionWallet. The screen sends that exact
     amount back; if it isn't this sale's 97%, nothing is released. So a seller can never get more than their share of one sale.
   - **Deny and refund buyer:** asks for a reason, then WooCommerce refunds the buyer the **whole sale** (item + tax + its shipping
     share) to how they paid (`refund-line` in `inc/uminion-store-bridge.php`, WooCommerce's own `wc_create_refund` with Stripe). Seller
     and buyer get a umiMail. If Stripe refuses, the sale stays denied with the error, the money stays held, and user 1 can press
     **Refund again** (or refund by hand in WooCommerce → Orders). The server never retries a refund by itself (Salem HH).
6. **Sending the released money:** the released 97% now sits on the seller's account in UnionWallet. The Union sends it to the seller
   (bank or Stripe transfer, by hand for now) and presses **Payout sent** with the transfer's reference, or **Payout failed** (the seller
   is told; never retried automatically). Automatic sending is Quest 138 (Stripe Connect).

**Every movement is written to the database.** `WalletLedger` (new table, `scripts/init-v306.cjs`, kept 27 years) has three accounts (21.030 adds `paid_to_seller` and `refunded_to_buyer`, and the guards):
`union_held` (member sales held), `union` (UnionWallet's own: union stores, PixelTickets, every released 3%) and `seller` (what the Union
owes each seller). Rows are never edited; each says which sale and why. `server/store/wallet.ts` works out what each sale's balance
should be from its state and adds one row for the difference, so running it twice adds nothing. The admin page's top box shows
UnionWallet's own money, what is held, and what is owed to each seller. Every step (shipped, released, denied, each refund try, payout)
is also in `StoreActionLog` (21.009). `SellerEscrow` gained `denied_at`, `denied_reason`, `refund_state`, `refund_error`, `wc_refund_id`.

Routes: `GET /api/store/my-sales` (now with a money summary), `GET /api/store/my-sales/:id/ship-to`, `POST /api/store/my-sales/:id/shipped`
(photo required), `POST /api/store/admin/escrow/:id/approve` (needs `seller_cents`), `POST /api/store/admin/escrow/:id/deny`,
`GET /api/store/admin/wallet`. Release, deny and payout are user id 1 only. "My orders" stays in `MyStorePanel.tsx`; its old "My sales" list moved to the Sales Section.

**Undo:** remove the Sales Section button in `HomeModal.tsx` and the `deny`/`ship-to` routes; the `WalletLedger` table can stay (older code ignores it).

### 21.027 Deleted accounts erased after 30 days; privacy page, under 13, contact

- **30-day erase (Salem J, for Google Play's account-deletion rules).** "Delete My Account" already empties the profile and takes
  everything off the site, keeping a copy so mistakes and abuse reports can be handled. `uhub-api/server/account-purge.ts` now erases
  what is left **30 days after the delete**: the saved copies of their posts, the saved profile copy, their umiMail and anything of theirs
  still waiting in the umiMail queue, and their own uploaded files (memes, UnionRadio and unionTV uploads and covers, user photos, with
  their WebP copies). It runs 10 minutes after start, then daily, and marks each account in `users.personal_data_purged_at` so it is
  done once. **Kept on purpose:** the username (reserved, so nobody can pretend to be them), purchase and wallet records (tax law), mail
  in other members' inboxes, and shared pictures. User id 1 is never purged. Undo: remove `startAccountPurge()` from `server/index.ts`.
- **Pages.** `app-web/delete-account.html` and `app-web/privacy-policy.html` say all this in plain words. The privacy page now says the
  site is **not for children under 13** (Salem K) and that the seller sees the checkout address only while a sale needs shipping.
- **Contact (Salem G):** UmiMail to the Union Secretary first; if someone can't use UmiMail, storytellingsalem@outlook.com. The same
  address goes in the app store listings (21.021).
- **App ID (Salem F):** stays `com.uminion.app` (it can't change once the apps are published).

### 21.028 Store sales in the Traffic button: who bought what from whom, and shipping times

Salem asked (2026-12-15) for analytics on which sales happened, who the buyers are for which products from which sellers, whether
sellers ship and how long they take, shown to the logged-in user id 1 in one of the Traffic button's pages.

- **Where:** uHub → **Traffic** → page 17, **Store sales** (`includes/uhub/src/features/store/SalesTrafficPage.tsx`). User id 1 only,
  because it names buyers (`GET /api/monitor/sales`, `uhub-api/server/store/sales-stats.ts`; anyone else gets 403).
- **What it shows:**
  - **Sales:** orders, items, money, members' sales vs Union sales, and different buyers, for the last day, 7, 30, 90 and 365 days.
  - **Shipping:** how many sales are shipped or still waiting, average and middle (median) time to ship, the slowest, and the oldest
    sale still waiting.
  - **Sellers:** per seller, sales, money, their 97%, shipped, waiting, denied, and their own shipping times.
  - **Products:** the top 50 by money, with how many items and how many different buyers.
  - **Every sale:** the latest 150, with buyer, product, seller, state and how long shipping took, plus a search box.
- **Where the numbers come from:** the store's own records (`StoreOrders`, `StoreOrderLines`, `SellerEscrow`), kept 27 years, so nothing
  new is stored. Shipping time runs from the paid order to the seller's "I shipped it" with a photo.
- **Undo:** remove the `Store sales` line from `HEALTH_PAGES` (`HealthPages.tsx`) and `addSalesStatsRoutes` from `server/monitor.ts`.

### 21.029 Sale umiMails, the buyer's receipt, the 7-day rule, and up to 5 shipping photos (The unionHouse)

Salem's round 4 answer B (2026-12-15). **The unionHouse** is the name sellers and buyers see for the admin user id 1, who holds
UnionWallet and takes the 3%. Every message below is a **priority umiMail**: delivered at once, ahead of everything else, and never
counted against anyone's weekly immediates (21.006).

- **The seller, when a sale happens** (`server/store/orders.ts`): "You made a sale: ship N × item by <day>". It says what was bought, the
  seller's 97%, that The unionHouse holds the money in UnionWallet, and to **ship it and let us know within 7 days, or the money may be
  returned to the buyer**, then the three steps (Sales Section for the address; "I shipped it" with photos; The unionHouse releases).
- **The buyer, when the payment goes through:** "Receipt: order #N, $X paid", with each item and who sold it, shipping, tax, the total
  paid (card, through Stripe), the time, the 7-day note for member items, and where to find the order (uHub → Home → My Store → My orders).
  It is kept in the buyer's saved umiMail.
- **The buyer, when the payment fails:** says it did not go through and to try again. Also kept.
- **The seller, when The unionHouse approves:** "Approved: $X is now in your seller account (sale #N)": how much (their 97% of the sale)
  moved from the Union account (UnionWallet) to their seller account, and that the 3% stays with The unionHouse.
- **The 7-day rule** (`remindLateShipping`, runs every hour): at 5 days without "I shipped it" the seller gets one reminder; at 7 days the
  seller gets "Late: … is not marked shipped" and user id 1 gets "Not shipped in 7 days: sale #…" (wait, or deny and refund). **Nothing
  is refunded by itself**: the decision stays with user id 1 (Salem HH). The Sales Section shows "Ship by <day>", or "Late" in red.
- **Up to 5 shipping photos per sale, JPG or PNG only.** "I shipped it" needs at least one; the seller can add more (one per upload, so
  each upload stays small) and remove them until The unionHouse decides (the last one can't be removed once marked shipped). Each photo
  is **cleaned** before it is kept (re-made by the picture library, so hidden data and anything that isn't a real picture is dropped,
  `server/safe-picture.ts`). Only the seller and user id 1 can open them (`GET /api/store/proof/:id/:photoId`). The admin's Seller
  payouts list shows them all. New table `SellerEscrowPhotos` (kept 27 years with the sale), `scripts/init-v306.cjs`.
- **Photo size: 15 MB per photo** (Salem C, "a reasonable limit where servers accept generally everywhere"). Why not 3 GB: no photo is that
  big (a phone photo is about 2 to 8 MB, even a high-end camera's JPG is under 15 MB), and the cleaner opens the whole picture in memory,
  so one 3 GB upload could stop the server for everyone. 15 MB fits under this site's own limits (Apache 64 MB per request, the upload
  reader 64 MB per file) and under what web hosts and proxies normally allow once uploads are switched on, and it matches the site's
  other picture uploads. It can be changed without code with `STORE_PROOF_MAX_MB` (1 to 60) in uhub-api's environment; it is not needed.
- **Routes:** `POST /api/store/my-sales/:id/photos` (field `photo`), `DELETE /api/store/my-sales/:id/photos/:photoId`,
  `POST /api/store/my-sales/:id/shipped` (photos already added, or attached here; carrier and tracking optional).
- **Tests:** `v306-store-flow.test.mjs` (sale and receipt umiMails, priority, GIF refused, 6th photo refused, remove, who can see them,
  approved umiMail with the amount, failed-payment umiMail), `v306-ship-reminders.test.mjs` (new: 5-day reminder and 7-day notices sent
  once each, nothing refunded), `v306-everything.test.mjs` (a 16 MB photo refused with "15 MB" in the message).
- **Undo:** remove `remindLateShipping` from the hourly job in `server/store/index.ts`; set `immediate` back to `false` in the notices.

### 21.030 The money trail: every cent followed, and no payout the Union can't cover

Salem's round 4 answer B (2026-12-15): track when a buyer's money moves to UnionWallet and when UnionWallet moves it to the seller, so
"we don't lose a dime", and never pay a seller or refund a buyer if UnionWallet doesn't have that money, "so we don't cause an
accidental bankruptcy via code".

- **Five accounts in `WalletLedger` now** (`server/store/wallet.ts`; rows are never edited, every row says which sale and why):
  - `union_held`: the buyer's money held in UnionWallet. The row now **names the buyer** ("paid by buyer u5 into UnionWallet").
  - `seller`: released to a seller, not sent yet. `union`: UnionWallet's own money (the 3%, union stores, PixelTickets).
  - **new `paid_to_seller`**: money sent out of UnionWallet to the seller, with the payout reference.
  - **new `refunded_to_buyer`**: money given back to the buyer (denied and refunded, or refunded in WooCommerce).
- **So the trail of each sale reads:** buyer → UnionWallet (held) → seller's account (97%) + UnionWallet (3%) → sent to the seller; or
  buyer → UnionWallet (held) → back to the buyer. For every sale, all its rows add up to exactly the sale's amount.
- **Held money is only counted while the store shows it as paid.** If an order was refunded in WooCommerce or Stripe, the held amount
  follows it down, so the record can never "hold" money that already left.
- **The no-overspend guards.** Before anything moves, the server checks that UnionWallet really has it:
  - **Release to the seller** and **refund to the buyer** need: the order still paid in the store's copy of WooCommerce (not refunded),
    this sale's held amount in the ledger at least the whole sale, and UnionWallet's total held money at least the whole sale.
  - **Payout sent** needs: the ledger owing this seller this sale's 97%, and the seller's total owed at least that much.
  - If any check fails, **nothing moves**: the answer says why (409), the try is written to `StoreActionLog` (kind `money-blocked`,
    state failed, kept 27 years; Admin Hub → Store → Problems tab), and user id 1 gets **one** priority umiMail per problem
    ("Blocked: release for sale #N (UnionWallet doesn't hold the money)").
- **Money check on the admin page** (Admin Hub → Store → Seller payouts, top box, and `GET /api/store/admin/wallet` → `money_check`): sent
  to sellers so far, given back to buyers so far, and a green "all N sales add up, and no account is below zero", or in red the sales that
  don't add up and any account below zero.
- **Tests:** `v306-everything.test.mjs` refunds a sale behind the store's back and shortens UnionWallet's record, and checks that release,
  refund and payout are all blocked, logged and mailed once each; then that the real release, payout and deny write the buyer and seller
  into the trail, each sale adds up to its amount, nothing is left held and the money check is green.
- **Undo:** remove the `checkCanRelease` / `checkCanRefund` / `checkCanPayout` lines in `server/store/routes.ts`. The extra ledger rows can
  stay (older code ignores accounts it doesn't know).

### 21.031 Error tracing: two new Traffic pages, and the big "everything" test

Salem's round 4 answer A (2026-12-15): pages in the Traffic window, for the logged-in user id 1, showing where every error happened, so
"we can find exactly where certain errors occurred", plus a big new test.

- **Where:** uHub → **Traffic** → page 18 **Error traces** and page 19 **Error trace detail** (`includes/uhub/src/features/hub/ErrorTracesPage.tsx`).
  User id 1 only (`uhub-api/server/error-trace.ts`: `GET /api/monitor/traces`, `GET /api/monitor/traces/:id`, `POST /api/monitor/traces/seen`;
  guests get 401, everyone else 403).
- **What each trace holds:**
  - **Where in the code:** file and line in our source (for example `server/store/routes.ts:150`) and the function. The server now writes
    source maps (`tsconfig.server.json`), so lines point at the `.ts` file, not the built one. For errors in the uHub page itself: the
    built file and line the browser gave.
  - **Which request:** method and route (`GET /api/store/my-sales`), status, how long it took, and a **request id**. Every answer now
    carries that id in an `X-Request-Id` header, so a member's error can be matched to its trace (search for it on page 18).
  - **Who:** the member's user id (or guest), the area of the site, and the browser kind ("Chrome on Android"). Browser errors stay
    anonymous, as the beacon always was.
  - **Which fields were sent:** the names only (for example `query: email, note`), never what was typed.
  - **The stack:** our own lines first, then the library lines, with **secrets and personal data taken out** before anything is written:
    log-in tokens, passwords, keys, cookies, card and bank numbers, email addresses, phone numbers and internet addresses become `[token]`,
    `[hidden]`, `[key]`, `[number]`, `[email]`, `[phone]`, `[ip]`.
- **What gets traced:** API answers of 500 or more, errors thrown inside a request, `console.error` during a request or outside one,
  crashes (written before Node stops), and the uHub page's own script errors (sent with the beacon, now with their stack). A 404 or a
  refused log-in is not an error and is not traced. At most 120 traces a minute, kept **90 days** like the other error logs (the
  "Errors + logs" page lists the new `error_traces` table). The old "Errors + logs" page (page 3) keeps working as before.
- **Page 18** groups the same error at the same place ("12 times, 3 members, last at …"), lists files with the most errors and every error
  newest first, with filters (days, kind, search by message, route, file or request id). Press a row to open its trace; "Mark seen"
  clears the red. **Page 19** opens one trace in full: the one pressed last, or any trace by its number or request id.
- **The big test `v306-everything.test.mjs`** (2 tests): the cleaner takes out every kind of secret and keeps file:line and dates; the
  site's main doors answer without a 500 and carry a request id; the pages are user id 1 only; a full sale with its umiMails; the photo
  limits; the money guards (21.030); then a real server error (a table taken away under the running server) lands on page 18 with the
  route, status 500, user id 4, `server/store/routes.ts` and its line, found by its request id, with the field names but no email or phone;
  a browser error with an email and a log-in token in it is traced without either; a 404 is not traced; only user id 1 can mark seen.
- **Undo:** remove the `Error traces` lines from `HEALTH_PAGES` (`HealthPages.tsx`) and `PAGE_TITLES` (`TrafficModal.tsx`), and the
  `recordTrace` / `addErrorTraceRoutes` lines from `server/monitor.ts`. The `error_traces` table in `logs.sqlite` can stay.

### 21.000 The plan, written before V3.06 (kept for history)


*Written 2026-12-14, after 13.057 (Salem L), before V3.06 was built; each step starts on Salem's go-ahead, one at a time, tested in the preview first,
with lag measured (goal 0.33–0.50 s per click). The quests are in Quests Part 2; this section puts them in order.*

**Where things stand (checked 2026-12-14).**
- Products, prices and pictures live in the uHub's own database (`MainHubUpgradeV001ForProducts`, with a WooCommerce **SKU** field already
  in the product forms). The Main Cart (`internal-cart.ts`, `MainCartView.tsx`, `/api/products/cart`) works; only its Checkout is switched off.
- Production WordPress has WooCommerce, inside the **anonymous** WordPress volume (README 13.000 warning #3). **The preview WordPress has no
  WooCommerce** (only the default plugins), so step 1 installs it there in test mode.
- No webhooks exist anywhere. Million-Pixel still gives every new account 1,000 free PixelTickets (only the user-1 gate stops spending).
- No mail plugin: WordPress can't send order emails yet (Quest 73).
- Many `page001.uminion.com` links are dead today (Quest 15).

**Decisions Salem makes first (each changes what gets built).**
1. **How checkout works:** Idea A "uHub bridge" (recommended: products synced to WooCommerce by SKU, checkout in a panel inside the uHub through
   WooCommerce's Store API, nobody leaves the page), Idea B (a free marketplace plugin such as Dokan Lite), or Idea C (WooCommerce's own
   checkout page in a pop-over; the quickest first step of A). Details in Quest 16.
2. **Payment company:** WooCommerce Stripe or PayPal Payments (both free plugins); test mode first.
3. **Seller money:** the Union receives everything and admin 1 releases each seller's share by hand at first (Idea A), or a marketplace
   plugin / Stripe Connect later. Ask an accountant/lawyer before real money moves for other sellers.
4. **PixelTickets:** pack sizes and prices; what happens to the 1,000 free tickets already saved (reset to 0 with a backup, or a launch gift);
   refunds after tickets are spent.
5. **Mail:** which SMTP plugin (FluentSMTP recommended) and mail service (Brevo, SES, Postmark…), entered by Salem in WordPress only.

**Order of work.**
| Step | What | Quests | Why this order |
|---|---|---|---|
| 0 | Safety net: automatic backups of the databases + uploads; production WordPress on a **named** volume; payment keys only in the VPS env | 20, 41, 27 (pull forward from later parts, Salem to OK) | real orders and money must never be lost; WooCommerce itself lives in the anonymous volume today |
| 1 | Preview: restore the preview from the `…before_proddata` backup volumes (the production copy goes away), install WooCommerce + the chosen payment plugin in **test mode** | — | a clean, safe place to build; no real data, no real money |
| 2 | Remove every `page001` (links, names, saved database links) | 15 | cart and picture links are dead today; every later step builds on correct links |
| 3 | Mail: SMTP plugin + service, SPF/DKIM/DMARC | 73 | order emails must arrive before the first order |
| 4 | Catalog: uhub-api creates/updates the WooCommerce product for each uHub product (by SKU; read/write key in the env, never in React); stores #01–#30 = categories; move stores + Main Cart out of the hub file into their own folder | 16 (steps 1–3) | one source of truth for price and stock |
| 5 | Checkout: Main Cart → WooCommerce cart by SKU → checkout panel inside the uHub (Store API); per-product "buy now"; switch Checkout on | 16 (step 4) | members buy without leaving the page; lag goal applies to opening the panel |
| 6 | Webhooks: signed "order paid / refunded" → uhub-api, each order recorded once (idempotent); seller told what sold; admin 1 releases payouts in the Admin Hub | 16 (steps 5–6) | the base PixelTickets and seller notices need |
| 7 | PixelTickets: products for ticket packs, credited by the webhook exactly once; new balances start at 0; decide the old free tickets; remove the user-1 gate; send the canvas as a picture instead of every pixel | 17 | dangerous until 6 is proven |
| 8 | Pictures + caching: bring in the 440 store photos (preview), nginx caching / brotli, cache store lists | 47, 5, 11 | speed once the shop is real |

**How each step is tested.** API walk-through + headless browser (desktop + phone) like 13.056/13.057, test-mode payments only (Stripe/PayPal
test cards), a webhook sent twice must credit once, a refund must undo it, lag table for every new click (fail over 0.75 s). Salem then tests
in the preview with a throwaway account, and pushes.

**Done when:** a member can buy from any store and from the Main Cart without leaving the uHub, the order email arrives, the seller sees the
sale, admin 1 can release the payout, PixelTickets are only ever bought, and a full backup exists from before the first real order.

---

## 22. Security sweep, UnionRadio clean-up, polish and speed (four batches, 2026-12-16)

*Four batches Salem asked for on 2026-12-16 (branch picked by Salem at the end): **1** security sweep (Quests 52, 71, 70, 30, 55 and the
code parts of 121; Quest 26 moved to the optional quests), **2** UnionRadio (79, 135, 114, 82), **3** polish (120, 87, 75, 63, plus a
password for each private chat room), **4** speed (Quest 5 code side, written options for Quest 88). Each entry is one patch: what changed,
files, how it was checked, and how to undo it. Entries continue 22.0NN. Security details are kept short on purpose (the repo is public).
Every later update lives here too: v3.6.01 miniPatch (22.021–22.027), Part 8 quests (22.028), v3.6.02 and v3.6.03 (22.029–22.030), the
picture fix (22.031), and optional Quest 152 (22.032).*

**Jump to:** [22.001 Map](#22001-how-to-read-section-22-and-the-map) ·
[22.002 Start-up file](#22002-one-start-up-file-for-these-batches) ·
[22.003 Anonymity](#22003-quest-30-anonymous-really-is-anonymous) ·
[22.004 Routes](#22004-quests-71--55-every-route-read-for-who-may-call-it-and-what-it-returns) ·
[22.005 Logs](#22005-quest-121-item-7-no-typed-names-in-the-log-in-logs) ·
[22.006 Private files](#22006-quest-52-private-files-can-never-be-downloaded) ·
[22.007 Squeezed answers](#22007-quest-55-json-answers-are-squeezed) ·
[22.008 Secret scan](#22008-quest-70-no-keys-in-the-repo-now-or-in-its-history) ·
[22.009 Quest 26](#22009-quest-26-moved-what-batch-1-left-for-salem) ·
[22.010 Old code deleted](#22010-quest-114-the-commented-out-old-code-is-deleted) ·
[22.011 Legacy radio](#22011-quests-82--79-legacy-unionradio-removed-everywhere) ·
[22.012 Recordings](#22012-quest-135-recordings-from-phones-and-computers) ·
[22.013 Email or phone](#22013-quest-87-email-or-phone-at-sign-up-and-the-nudge) ·
[22.014 Alerts](#22014-quest-75-more-alerts-chosen-in-the-admin-hub) ·
[22.015 Room passwords](#22015-a-password-for-each-private-chat-room-salem-2026-12-16) ·
[22.016 Privacy page](#22016-quest-63-the-privacy-page-lists-what-the-browser-keeps) ·
[22.017 Accessibility](#22017-quest-120-accessibility-fixes) ·
[22.018 Caching](#22018-quest-5-code-side-caching) ·
[22.019 Quest 88 options](#22019-quest-88-room-for-more-visitors-at-once-written-options-nothing-changed) ·
[22.020 Tests + Salem steps](#22020-tests-and-steps-only-salem-can-do) ·
**v3.6.01 miniPatch:** [22.021 Send the rest](#22021-v3601-minipatch-send-the-rest-to-woocommerce-2026_-skus) ·
[22.022 WooCommerce editor](#22022-the-woocommerce-item-editor-in-the-admin-hub) ·
[22.023 Pictures](#22023-missing-woocommerce-pictures-copied-from-the-uhub) ·
[22.024 Alerts button](#22024-admin-hub-alerts-button) ·
[22.025 Anonymous Ppl](#22025-quest-149-anonymous-people-leave-users-online-anonymous-ppl-n) ·
[22.026 Emoji cache](#22026-emoji-pictures-kept-24-hours) ·
[22.027 Tests + Salem steps](#22027-v3601-minipatch-quest-moves-tests-and-steps-only-salem-can-do) ·
[22.028 Secondary Optional Quests](#22028-secondary-optional-quests-part-8-of-the-quests-file) ·
[22.029 Phone record button](#22029-the-big-platinum-share-a-thought-record-button-on-phones-front-page-button-version) ·
[22.030 Front-page mic for everyone + AnonymousRecording N](#22030-front-page-mic-for-everyone-admin-hub-switch-and-anonymousrecording-n) ·
[22.031 Fix WooCommerce pictures + comma SKUs](#22031-fix-woocommerce-pictures-broken-and-missing-pictures-and-skus-with-commas) ·
[22.032 Quest 152 volume-button votes](#22032-optional-quest-152-volume-buttons-vote-in-the-apps) ·
[22.033 v3.6.5 lilFix: ON AIR above mute, site starts unmuted](#22033-v365-lilfix-on-air-above-the-mute-button-on-phones-and-the-site-starts-unmuted) ·
[22.034 v3.6.6 adminHelp + uA radio mod](#22034-v366-adminhelp-and-ua-the-unionradio15-moderator) ·
[22.035 Same picture button: unlinked products + twins](#22035-fix-woocommerce-pictures-also-fixes-products-not-linked-to-the-uhub-and-the-twins-send-the-rest-made) ·
[22.036 uA answers, Chatroom 3 picker, 14px admin text](#22036-ua-answers-chatroom-3-room-picker-and-14px-text-in-the-admin-hub-and-traffic) ·
[22.037 Million-Pixel: 0 tickets for all, ticket products by name](#22037-million-pixel-0-tickets-for-everyone-and-salems-ticket-products-counted-by-name) ·
[22.038 My Inventory, the pixel popup, Traffic page 20](#22038-my-inventory-the-million-pixel-popup-and-traffic-page-20)
[22.039 Members' items reach WooCommerce by themselves; uA gets Traffic, not UmiMatch](#22039-members-items-reach-woocommerce-by-themselves-ua-gets-traffic-not-umimatch) ·
[22.040 Coloured PixelTickets, user id 3's tickets, the money trail](#22040-coloured-pixeltickets-user-id-3s-tickets-and-the-money-trail) ·
[22.041 TheGardenBux (button 14), Black tickets for +10 marks](#22041-thegardenbux-button-14-black-tickets-for-every-10-mark) ·
[22.059 v3.07.01 LIVE: desktop mute button back on the avatar corner](#22059-v30701-live-desktop-mute-button-back-on-the-avatars-top-left-corner) ·
[22.061 miniPatch: only Through the Union goes to WooCommerce](#22061-minipatch-only-through-the-union-goes-to-woocommerce-v30702) ·
[22.062 minarureeePatch: buy without logging in (guest checkout)](#22062-minarureeepatch-anyone-can-buy-without-logging-in-guest-checkout-v30703) ·
[22.063 User id 1 picks any store; checkout details forgotten on logout](#22063-user-id-1-adds-to-the-store-they-pick-and-checkout-details-are-forgotten-on-logout-v30704-titleupdate)

### 22.001 How to read section 22, and the map

| Area | Files |
|---|---|
| Start-up database steps | `uhub-api/scripts/init-sweep-batches.cjs` (called from `init-data.cjs`) |
| Anonymity + owner checks | `user-chatrooms.ts`, `chat.ts`, `broadcasts.ts`, `unionradio.ts`, `social-posts.ts`, `umimail.ts`, `products.ts`, `site-bans.ts`, `auth.ts` |
| Private files never served | `uhub-api/server/private-paths.ts`, `apache-uminion-security.conf` |
| Squeezed answers + caching | `uhub-api/server/compress-answers.ts`, `public-read-cache.ts`, `static-serve.ts` (`UPLOAD_CACHE`), `index.ts` |
| Secret scan | `uhub-api/scripts/secret-scan.mjs`, `.github/workflows/secret-scan.yml`; preview secret in the git-ignored `.env` (`local-preview/launch.ps1`) |
| Radio uploads | `uhub-api/server/media-signature.ts`, `unionradio.ts`, `UnionRadioView.tsx` |
| Alerts | `uhub-api/server/alert-settings.ts`, `monitor-extras.ts`, `monitor.ts`; browser `features/profile/AlertSettingsPage.tsx`; WordPress `inc/uminion-security.php` (list route) |
| Chat room passwords | `uhub-api/server/chatroom-lock.ts`, `chat.ts`; browser `features/store/StoreAdminPanel.tsx` (Switches), chat modal |
| Privacy page | `app-web/privacy-policy.html` |
| Tests | `uhub-api/tests/security-sweep.test.mjs`, `radio-recordings.test.mjs`, `sweep-batch3.test.mjs`, `sweep-batch4.test.mjs` |

No protected PHP file was changed (front-page.php, functions.php, inc/uminion-traffic.php and the two local-preview PHP files), and no
`docker-compose.yml` line. **Undo all of section 22:** `git revert` its commit; the database steps only add a column and remove legacy rows (22.011).

### 22.002 One start-up file for these batches

- **What:** `uhub-api/scripts/init-sweep-batches.cjs`, called at the end of `init-data.cjs`, holds every database change of section 22: the
  `user_chatroom_bans.banned_anonymously` column (22.003) and the legacy UnionRadio removal (22.011). Each step is safe to run again.
- **Undo:** remove the call in `init-data.cjs`. The extra column is ignored by older code.

### 22.003 Quest 30: "Anonymous" really is anonymous

- **Chat:** a ban made from an anonymous message never shows who was banned (`banned_anonymously`); the room owner lets them back in by the
  ban's own number. Every refusal on an anonymous message reads the same, so the answer can't hint at who wrote it.
- **UnionRadio / unionTV:** anonymous shows and episodes no longer carry the account in favorites, showcase, broadcast and episode answers
  (`maskBroadcast`, `shownEpisode`); only the poster and user id 1 see who it is. Notices about anonymous episodes name no host, and a
  followed host's anonymous episodes are not put on the "followed" shelf.
- **World Feed:** anonymous episodes never appear under their poster's name; logged-out visitors see only members who allow public viewing.
- **Still open (new Quest 149):** the chat's "Users Online" list still shows usernames. Salem decides.
- **Checked:** `security-sweep.test.mjs`. **Undo:** revert the 22.003 lines (each is marked).

### 22.004 Quests 71 + 55: every route read for who may call it and what it returns

- **How:** every route file in `uhub-api/server/` was read for its login check, owner check and what its answer holds.
- **Fixed:** a product the top admin deleted (or WooCommerce deleted) can no longer be "restored" by its seller; trashed products are no
  longer in the all-stores list; a log-in refused because of a chat ban now says so only after the right password; a deleted account's old token joins
  chat as a visitor; a PermaBanned account can't open a chat connection; if the ban check itself fails, the request goes on as logged out
  (it used to go on as the member).
- **Checked:** `security-sweep.test.mjs` and the existing V3.06 tests. **Undo:** revert the 22.004 lines.

### 22.005 Quest 121 item 7: no typed names in the log-in logs

- Log-in and sign-up log lines no longer carry what was typed in the name box (a password typed in the wrong box would have landed in the logs).
- **Undo:** put the old `console.log` lines back in `auth.ts`.

### 22.006 Quest 52: private files can never be downloaded

- **What:** databases, backups, logs, keys, archives, `.env` and hidden files are refused under `/data` and `/api/uploads` by the API itself
  (`server/private-paths.ts`), whatever folder they land in, and again by Apache before the request reaches the API. Apache also refuses
  any `.php` under the theme and upload folders (they only run inside WordPress). WordPress's own pages are not affected.
- **Public paths (the written list the quest asked for):** `/data/{broadcast-images, profile-images, uploads, originals}` (pictures),
  `/api/uploads/...` (members' media), `/includesUserPictures/`, `/EmojisForUminionWebsite/`, the uHub `dist/` files, `app-web/` pages and
  WordPress. Everything else under `/data` answers 404.
- **Checked:** `security-sweep.test.mjs` asks for each private kind and gets 404. **VPS:** the Apache part applies after the next rebuild.
- **Undo:** remove `refusePrivatePaths` from `index.ts` and the two 22.006 blocks in `apache-uminion-security.conf`.

### 22.007 Quest 55: JSON answers are squeezed

- **What:** JSON answers of 1 KB or more are sent squeezed (brotli, else gzip; about 5–8 times smaller), with `Vary: Accept-Encoding`.
  Never squeezed: log-in, account and webhook answers, answers that set a cookie, and empty answers. This keeps secret tokens out of
  squeezed answers (the BREACH risk the quest named).
- **Checked:** `security-sweep.test.mjs`. **Undo:** remove the `compressJsonAnswers` line in `index.ts`.

### 22.008 Quest 70: no keys in the repo, now or in its history

- **What:** `uhub-api/scripts/secret-scan.mjs` looks in every tracked file (`node scripts/secret-scan.mjs`) and in the whole history
  (`--history`). It prints only where something is, never the value. GitHub runs it on every push (`.github/workflows/secret-scan.yml`).
- **Found:** 0 live keys. One 2025 commit holds the database passwords tutorials use as defaults (new Quest 150: Salem confirms production
  never used them).
- **Preview secret:** the preview's sign-in secret is no longer written in `docker-compose.preview.yml`. `local-preview/launch.ps1` writes
  a random one into a git-ignored `.env` the first time; Compose refuses to start the preview without it.
- **Undo:** delete the workflow; put the old `JWT_SECRET` line back in `docker-compose.preview.yml`.

### 22.009 Quest 26 moved; what batch 1 left for Salem

- Quest 26 (admin roles by username) moved to Part 7 of the Quests file, as Salem asked. ~~Until it is done, the reserved names must all be
  registered in production (the quest's "immediate check").~~ (out of date, 22.027: Salem holds all those names; Quest 26 is only an optional tidy-up.)
- Quest 121 is done in code; HSTS at nginx and turning the CSP on for real (after reading its reports) are VPS steps (22.020).

### 22.010 Quest 114: the commented-out old code is deleted

- **Deleted:** every "OUT OF DATE, COMMENTED OUT … To be DELETED" block, the 24 old `includes/*.php` files, `UnionRadioPlayer.tsx`,
  `RadioMiniBar.tsx`, the old Create Broadcast view, the old radio routes and `local-preview/seed-legacy-unionradio.cjs`.
- **Kept on purpose:** the UnionPolitic candidate blocks (Part 6 will use them) and the hub's Filter-button marker a test checks.
- **Note:** production mounts `/root/private-includes` over `includes/`, so the live `includes/*.php` there are untouched; Apache already
  refuses them (21.015).
- **Two old tests** matched text inside the deleted commented-out blocks; they now check the live code (`round5-13058`, `unionradio`).
- **Undo:** `git revert` (the files come back from the previous commit).

### 22.011 Quests 82 + 79: legacy UnionRadio removed everywhere

- **What:** a start-up step (22.002) deletes legacy episodes and broadcasts with their linked rows, drops the `legacy` columns and removes
  the `uploads/legacy-unionradio` folder; every legacy filter, badge and stat is gone from the code. A search for the legacy mark finds
  nothing. Quest 79 had nothing left to build.
- **Production:** never had legacy rows (they were preview-only, 13.053); the start log says how many rows the step removed (expect 0).
- **Undo:** none needed for production; for the preview, restore from the backup volumes.

### 22.012 Quest 135: recordings from phones and computers

- **Accepted now:** sound `.mp3 .m4a .aac .wav .ogg .opus .webm .flac .aif .aiff .caf .amr .3gp .3g2 .wma .mp4 .mov`; video `.mp4 .mov
  .m4v .webm .mkv .3gp` (iPhone Voice Memos and video, Android recorders, Samsung, Windows, Mac).
- **Safety:** the file's first bytes must match its ending (`server/media-signature.ts`), and ffmpeg still re-makes every file (sound →
  `.m4a`, video → MP4), so an original is never served as it came. A refused file gets a message naming what is allowed.
- **Checked:** `radio-recordings.test.mjs`. **Salem:** try one real file from an iPhone and an Android phone in the preview.
- **Undo:** shorten the lists in `media-signature.ts` and remove the `matchesSignature` check in `unionradio.ts`.

### 22.013 Quest 87: email or phone at sign-up, and the nudge

- **Sign-up** needs an email or a phone (the form checks first, the server always). The form says why, with a link to the privacy page.
- **Settings → Account security:** members with neither see "Add an email or phone so you can get back in if you forget your password" in
  both boxes; it goes away once one is saved.
- **Checked:** `v306-account-mail.test.mjs` (sign-up with neither → refused; no other member can read them).
- **Undo:** remove the 22.013 check in `auth.ts`.

### 22.014 Quest 75: more alerts, chosen in the Admin Hub

- **Where:** Admin Hub → Site settings → **Page 4: Alerts** (user id 1 only). Saved in `SiteSettings` under its own key, never in the
  public settings answer.
- **The alerts:** site checks (on, as before), and, off until Salem switches them on: many failed log-ins in an hour, disk fuller than a
  limit, memory, newest backup older than N days, a burst of server errors, a jump in reports, the MemeBox post queue running late. Each has
  its own limit and goes to the admin address, the list, or both.
- **Addresses, quiet hours, cap:** up to 10 addresses; quiet hours in New York time (opening mails wait until they end; "OK again" mails are
  skipped); at most N mails per problem per day.
- **How mail is sent:** the API asks WordPress to send. The admin address uses the existing route; the list uses a new route in
  `inc/uminion-security.php` that answers only from inside Docker and fetches the mail with a one-time code.
- **Checked:** `sweep-batch3.test.mjs` (with a stand-in WordPress): access rules, wrong values refused, addresses never public, an alert
  mails the admin and the list once, a used code is refused, switching off closes it, quiet hours. **Needs first:** WordPress must be able
  to send mail (Quest 73).
- **Undo:** remove `alertSettingsRouter` from `index.ts` and the `runAlertRules` call in `monitor.ts`; the site-check alerts work as before.

### 22.015 A password for each private chat room (Salem, 2026-12-16)

- **What Salem asked:** "i should be able to choose password for all the rooms #01-#30 that have private rooms."
- **Where:** Admin Hub → Store → Switches: pick "All rooms" (the shared password) or one store #01–#30, type the password, Save. A room with
  its own password is marked "(own password)"; "Use the shared password" removes a room's own one.
- **How it checks:** a room's own password first, else the shared one (else the old default until a shared one is saved). Opening one room
  never opens another room that has its own password. Passwords are stored only as hashes.
- **Checked:** `sweep-batch3.test.mjs`. **Undo:** revert `chatroom-lock.ts`, `chat.ts`, the chat modal and the Switches block; saved
  per-room hashes are then ignored.

### 22.016 Quest 63: the privacy page lists what the browser keeps

- Added "What we keep in your browser" (the log-in cookie, World Feed visitor cookie, anonymous-poster cookie, WordPress/WooCommerce
  cookies, saved choices, the tab id, the app's offline files) and "Other websites your browser contacts" (map tiles and town lookup,
  two code/picture hosts, Stripe, social links). Linked from Sign up and Settings → Account security.
- **Still Salem's call:** a check by someone qualified. **Undo:** revert `app-web/privacy-policy.html`.

### 22.017 Quest 120: accessibility fixes

- Names a screen reader can say on the chat colour buttons, Close buttons and picture arrows; dead arrows hidden from screen readers and
  Tab; carousels and the header ticker stop moving when the visitor's system asks for less motion; the Traffic button says when alerts are open.
- **Found, not fixed yet:** hand-made windows (Site settings and others) don't keep Tab inside or close on Escape (new Quest 151); a contrast
  check and a real screen-reader walk-through need a person; front-page.php is protected.
- **Undo:** revert the 22.017 lines.

### 22.018 Quest 5 (code side): caching

- **Uploads and originals** (`/api/uploads`, `/data/originals`, `/data/uploads`, `/data/broadcast-images`): kept a year, "immutable" (every
  file name is unique and never reused). Profile pictures and the photo library stay as they were (no-store where deliberate).
- **Public lists** (store products, UnionNews#14 images, home buttons, site pages): the visitor's own browser keeps them 60 seconds
  (`private`, never a shared cache), then asks again; an unchanged answer is a tiny 304, squeezed or not. After an admin edit, a visitor may
  see the old list for up to a minute.
- **Checked:** `sweep-batch4.test.mjs`. **Left for the VPS:** nginx/Apache cache rules, and the emoji cache length (Salem picks).
- **Undo:** remove `publicReadCache` from `index.ts`; put the old `maxAge` values back in `static-serve.ts` and `index.ts`.

### 22.019 Quest 88: room for more visitors at once (written options, nothing changed)

Every open uHub keeps one live connection. Through Apache's prefork workers, about 150 open uHubs can use up every worker (13.047).
1. **Raise Apache's spare and maximum workers** (`mpm_prefork`: more `MinSpareServers` / `MaxSpareServers` and a higher
   `MaxRequestWorkers`, within the VPS's memory). Quick, but each worker costs memory, and live connections still hold workers.
2. **Let nginx send `/api` and `/socket.io` straight to uhub-api**, skipping Apache. The bigger win: live connections no longer hold
   Apache workers at all. Needs WebSocket upgrade headers in that nginx block and the same security headers Apache adds today.
3. **Both** (recommended): option 2 for the app, option 1 as headroom for WordPress and WooCommerce.
- **Measure** before and after with the 13.047 load test, and aim for 200 open uHubs staying smooth (Quest 88's "done when").

### 22.020 Tests and steps only Salem can do

- **Tests:** the full API suite passed twice, **173/173** both times (164 before section 22, plus 9 new: `security-sweep` 4,
  `radio-recordings` 2, `sweep-batch3` 1, `sweep-batch4` 2). The type check is clean, the API and the uHub were rebuilt, and the secret scan
  finds no live keys. Not tested here: real phone recordings (Salem, 22.012) and real alert mail (needs Quest 73).
- **Steps only Salem can do:**
  1. Run `local-preview/launch.ps1` once (it writes the preview's secret into `.env`), then check the preview.
  2. Push, then rebuild on the VPS so the new Apache rules (22.006) and the WordPress list route (22.014) apply.
  3. After the deploy, read the uhub-api start log: the legacy step should report 0 rows removed (22.011).
  4. Admin Hub → Store → Switches: set a new shared chat password and any per-room passwords (22.015).
  5. Admin Hub → Site settings → Page 4: choose the alerts and addresses once WordPress can send mail (Quest 73) (22.014).
  6. nginx on the VPS: HSTS, and the cache and Quest 88 choices (22.018, 22.019). Turn the CSP on for real after reading its reports.
  7. ~~Confirm the reserved admin names are registered in production (Quest 26) and the old default database passwords are not used (Quest 150).~~
     (out of date, 22.027: the names are Salem's; Quest 150 moved to just before the firewall quest and is done together with Claude then.)

### 22.021 v3.6.01 miniPatch: Send the rest to WooCommerce (2026_ SKUs)

*Salem, 2026-12-16: "gives each product with no SKU a new one and creates it in WooCommerce", with SKUs that start with `2026_` "that way i know
every SKU prefixed with 2026 would be one i have to recheck and fix any prices or pics or names or slugs". Commit "v3.6.01 miniPatch".*

- **Where:** Admin Hub → Site + traffic → Store → SKU report (and the WooCommerce items tab), logged in as user id 1 only. A box shows what it would do
  now (new, joined, sent with their own SKU, pictures to copy, and the first few), then **Send the rest to WooCommerce** runs in the background
  with a progress line, a summary and a list of problems.
- **What it does, in order:** reads WooCommerce fresh (Sync); then for every uHub product not in the trash and not yet in WooCommerce:
  1. **No SKU and exactly one WooCommerce product with the same name** (case, dashes, punctuation and extra spaces ignored), where no other uHub
     product has that name and the WooCommerce one is linked to nothing: the two are **joined** instead of making a twin. The uHub product takes the
     WooCommerce SKU, or, when the WooCommerce product has none, both get the new `2026_` SKU (WordPress route `product-set-sku`, only on a
     product with no SKU). This is the "link matching names" idea, done only where it can't be a guess.
  2. **No SKU otherwise:** a new SKU `2026_` + the name in CamelCase (letters and numbers only, e.g. `2026_SisterUnion06Tee`), with `_2`, `_3` …
     when taken by any uHub or WooCommerce product, then created in WooCommerce as before (`product-upsert`, marked made by the uHub).
  3. **A SKU WooCommerce doesn't know yet:** sent as it is (it keeps its SKU).
  Then reads WooCommerce again and copies missing pictures (22.023). Every run is logged first (`StoreActionLog`, kind `send-rest`), and each
  product push is logged as before. Running it twice does nothing new.
- **Files:** `uhub-api/server/store/woo-editor.ts` (new: `makeNewSku`, `nameKey`, `startSendRest`, `sendRestPreview`), `catalog.ts` (`saveWooItem`
  shared by the sync and the editor), `store/routes.ts` (`GET`/`POST /api/store/admin/send-rest`, `POST /api/store/admin/fill-pictures`, all
  `userOne`), `inc/uminion-store-bridge.php` (`product-set-sku`), browser `features/store/WooItemsEditor.tsx` (`SendRestBox`) + `StoreAdminPanel.tsx`.
- **Checked:** `minipatch-36001.test.mjs` part 1 (a stand-in WooCommerce): members are refused; the preview counts; joins both ways; `_2` for a
  repeated name; a name two WooCommerce products share is not joined; the trash is left alone; every WordPress call carries a one-time code.
- **Undo:** remove the two `send-rest` routes and `SendRestBox`. SKUs already given stay (each is a normal SKU; Salem can rename it in the editor).

### 22.022 The WooCommerce item editor in the Admin Hub

*Salem: "let me also have the ability to edit names pics sku items url-slugs descriptions price and shipping from that same admin hub … whatever i
modify as admin; gets modified on the real woocommerce products list too."*

- **Where:** Admin Hub → Store → **WooCommerce items** (user id 1 only). A searchable list (name or SKU) with filters: SKU starts with 2026, no
  picture, no SKU, not linked to the uHub. **Edit** reads the product live from WooCommerce and shows: name, SKU, URL slug, price and sale price,
  weight, length, width, height and shipping class (WooCommerce's own units and classes), short description, description, and the pictures
  (make main, remove, a new main picture, up to 5 more gallery pictures, or "use the uHub product's picture").
- **Saving** changes WooCommerce itself (WordPress route `product-edit`), for any product, also one made in WooCommerce (it is the admin's own
  edit; the uHub's automatic pushes still never overwrite those). Then the linked uHub product follows: name, SKU, price (the regular price),
  description (as plain text) and the new main picture. The old main picture stays in the gallery; removing a picture never deletes the file.
  A product with variations keeps its prices in WooCommerce (the editor says so).
- **Checks (both sides):** a SKU is 2–64 letters, numbers, dots, dashes or underscores and used by no other uHub or WooCommerce product; a slug is
  lower-case letters, numbers and dashes (WordPress makes it unique); prices and sizes are numbers; the sale price is lower than the price.
  Pictures go through `safe-picture.ts` (JPG/PNG/GIF/WebP, 15 MB, re-saved), are kept under `/api/uploads`, and WordPress fetches them inside Docker.
- **Files:** `woo-editor.ts` (`wooItems`, `wooItemDetail`, `editProblem`, `editWooItem`), `store/routes.ts` (`/api/store/admin/woo-items…`, user
  id 1), `inc/uminion-store-bridge.php` (`product-get`, `product-edit`), `WooItemsEditor.tsx`, `StoreAdminPanel.tsx` (tab), and
  `tests/upload-inventory.test.mjs` (now also reads `server/store/`, with the two shipping-photo routes and this one listed).
- **Checked:** `minipatch-36001.test.mjs` part 2: list, filters and search; refused edits (bad SKU, a SKU another product has, sale ≥ price,
  bad slug, a member); a saved edit with a real uploaded picture reaches WooCommerce, the copy in `WooProducts` and the linked uHub product.
- **Undo:** remove the tab and the `woo-items` routes, and the two `case` lines in the PHP switch. Nothing is stored that needs cleaning.

### 22.023 Missing WooCommerce pictures copied from the uHub

*Salem: "if theres missing pics from that woocommerce store but theres a pic in unionStore or userStore just add it in".*

- A linked WooCommerce product (not a variation) with no picture, whose uHub product has one, gets it (WordPress route `product-picture`, which
  never replaces a picture and skips one Salem removed in the editor). Runs at the end of Send the rest, and alone with **Copy missing pictures only**.
- (out of date, 22.031: in Salem's first live run most pictures failed, because file names with spaces or commas were refused and WordPress's
  `download_url` never fetches from `http://uhub-api:4001`; fixed there, and missing **or broken** pictures are now also handled.)
- **Pictures WordPress now takes** (was `/api/uploads/<file>` only): `/api/uploads/…` and `/data/uploads|originals/…` (fetched from the uHub inside
  Docker), `/includesUserPictures/…`, `/StoreProductsAndImagery/…` and `/wp-content/uploads/…` (read on the WordPress server, never outside that
  folder; a picture already in the media library is reused), and the same on `uminion.com` addresses. Pictures on other websites are never
  fetched and are listed as problems. Each picture enters the media library once (`_uhub_image_source`).
- **Checked:** a stand-in PHP run of `uminion_store_picture_source` refused `..`, `%2e%2e`, a link pointing out of the folder, other websites and
  non-pictures (`php -l` clean); `minipatch-36001.test.mjs` checks the copy and that only picture-less products are asked.
- **Undo:** remove `fillMissingPictures` from `startSendRest` and the `product-picture` case.

### 22.024 Admin Hub Alerts button

*Salem: "add … to admin hub as a button that opens up all the alert toggles so as a logged in admin user id 1 i can just choose the alerts".*

- Admin Hub → Site + traffic → **Alerts** (red, user id 1 only) opens every alert switch in its own window: the same page as Site settings →
  page 4 (22.014), so both places save the same settings. File: `features/profile/AdminHub.tsx`. **Undo:** remove the button and the window.

### 22.025 Quest 149: anonymous people leave Users Online, "Anonymous Ppl: N"

*Salem: "if someone clicks that they want to post anonymously; they should be removed from that list in chat; but there should be a new user tally
called 'Anonymous Ppl: ___'".*

- A member with **Post Anonymously?** on, and every logged-out visitor, is left out of a room's Users Online list. The list ends with
  **Anonymous Ppl: N**, the running count of anonymous people in that room, updated for everyone as people come, go or switch.
- **How:** the browser tells the server when the switch changes (socket event `chatAnonymous`, sent again after a reconnect); an older page that
  only says it when posting is handled too. The server sends the named list (`updateUserList`) and the count (`updateAnonymousCount`).
- **Files:** `uhub-api/server/chat.ts` (`sendRoomPeople`, `setPostsAnonymously`), `features/uminion/MainUhubFeatureV001ForChatModal.tsx`.
- **Checked:** `minipatch-36001.test.mjs` part 3 (two real Socket.IO connections): a visitor is counted, not named; a member who switches on
  leaves the list and is counted; switching off brings the name back; posting anonymously counts too.
- **Undo:** in `chat.ts`, make `sendRoomPeople` send every person again and drop the count; remove the count line in the chat window.

### 22.026 Emoji pictures kept 24 hours

- Salem chose 24 hours (was 7 days with the other site pictures): `apache-uhub-proxy.conf` sends `max-age=86400` for `/EmojisForUminionWebsite/`
  and `/uhub/dist/EmojisForUminionWebsite/`. The privacy page (`app-web/privacy-policy.html`, "Saved copies of site files") now lists the emoji
  pictures (24 hours) and the 1-minute lists (22.018). Applies after the VPS rebuild. **Undo:** put `EmojisForUminionWebsite` back in the 7-day line.

### 22.027 v3.6.01 miniPatch: quest moves, tests and steps only Salem can do

- **Quests:** 149 done (22.025). 150 (old default database passwords in the git history) moved to just before Quest 36, the firewall quest, with
  plain words; Claude walks through it with Salem then. Quest 26 is an optional tidy-up only (Salem holds every admin name); its old "immediate
  check" is struck out here and in the Quests file. Quest 5: the emoji length is settled (22.026).
- **Tests:** the full API suite passed twice, **174/174** both times (173 before, plus `minipatch-36001` 1, which drives a running API, a
  stand-in WooCommerce and two chat connections; `upload-inventory` now also reads the store folder). Type checks clean, the API and the uHub
  rebuilt, `php -l` clean, the secret scan finds no live keys. Not tested here: a real WordPress/WooCommerce (no Docker here), so the PHP routes
  are checked by syntax and by the stand-in; Salem's first Send the rest run is the real check (step 2).
- **Steps only Salem can do:**
  1. Push (when Salem says so), then rebuild on the VPS: the WordPress store file (22.021–22.023) and the Apache emoji line (22.026) apply then.
  2. Admin Hub → Store → SKU report: look at the preview box, then press **Send the rest to WooCommerce** once.
  3. Admin Hub → Store → WooCommerce items → "SKU starts with 2026": recheck price, picture, name and URL slug of each, and save.
  4. Admin Hub → Site + traffic → **Alerts**: choose the alerts (mail needs Quest 73).

### 22.028 Secondary Optional Quests (Part 8 of the Quests file)

- **What (Salem, 2026-12-16):** the 11 quests that can only be finished with Salem on the VPS, in WordPress or Hostinger, or in an outside
  account moved into a new category, **Part 8: Secondary Optional Quests**: 73 (WordPress mail), 11 (LiteSpeed/CDN), 88 (room for more
  visitors), 51 (`/data` follow-up), 134 (visitor address), 86 (volumes and databases), 49 (database settings file), 27 (VPS env), 36
  (firewall), 118 (app store accounts and builds) and 43 (private folder, still the very last quest). Each keeps its full text, number and
  status, plus a "Moved to Part 8" line; its old place keeps a struck-out "was here" line. The old "Part 8: The very last quest" heading became
  the new part. Part 4 (Security) now starts with Quest 121 and ends with Quest 150; Part 5 (Apps) holds no open quest for now.
- **Files:** `Quests-To-Tackle-On-Before-3rd-Birthday.md`, `CLAUDE.md`, this entry. No code changed.
- **Undo:** `git revert` this commit (it only moves text).

### 22.029 The big platinum Share-A-Thought record button on phones ("front page button version")

- **What (Salem, 2026-12-16, with two screenshots):** in Salem's white circle at the top of the phone layout (the account row, between
  "Uminion Union" / Log In and the sound button) there is a big platinum button with UnionRadio's own record emoji (the green microphone
  with the red dot, `GreenEmoji025RadioRecord.svg`, the one on UnionRadio's "Record" button).
  1. Tap: the browser asks for the microphone, then recording starts by itself (the button pulses red and counts the time).
  2. Tap the same button again to stop; it stops by itself at 10:00.
  3. Two choices appear under the row: **Repeat?** (throws that take away and records a new one at once) or **Put it LIVE ON AIR!!**
     (it goes in the Share-A-Thought queue through the same upload route and checks as UnionRadio's form, and airs on the talk channel
     first come, first served). Shorter than 7 seconds: "Put it LIVE ON AIR!!" is greyed out and the "Min Upload Time" toast shows.
- **Always:** no title (the usual untitled name, "Anonymous's thoughts"), no description, 18+, anonymous. The server enforces these itself
  when the upload says `postedFrom = frontpage` (whatever else the request says), refuses anything but a Share-A-Thought from it, and keeps
  the usual limits (7 s to 10 min, 10 waiting per member, the shared queue cap). ~~Logged-out visitors: only when Admin Hub → Site settings
  lets visitors use Share-A-Thought (the same switch as the form); otherwise the tap opens Log In.~~ (out of date, 22.030: everyone by default,
  with its own Admin Hub switch; the untitled name is now "AnonymousRecording N".)
- **Marked:** new column `UserBroadcastEpisodes.posted_from` = `'frontpage'` (empty for every other upload), added at start-up by
  `scripts/init-sweep-batches.cjs`; the UnionRadio log line says "front page button" and the media diagnostics row records `button: frontpage`.
- **Files:** `includes/uhub/src/features/unionradio/FrontPageThoughtButton.tsx` (new), one line in the phone header of
  `MainUhubFeatureV001ForMyProfileModal.tsx` (move that ONE line to move the button), `index.css` (22.029 block: the account row gets a 4th
  column), `uhub-api/server/unionradio.ts` + `unionradio-rules.ts` (`FRONT_PAGE_SOURCE`), `db-types.ts` + `schema-expected.ts`,
  `scripts/init-sweep-batches.cjs`, test `uhub-api/tests/front-page-thought.test.mjs`, rebuilt `dist/` (uHub and API).
- **Tests:** full API suite 177/177, run twice (174 before + 3 in `front-page-thought`, which drives a running API with real 8 s and 3 s
  recordings); secret scan clean. Not tested here: a real phone's microphone prompt (no phone in this environment).
- **Commit:** "v3.6.02 PatchForUmiRadio_on_FP" (Salem's name).
- **Undo:** `git revert` this commit. The `posted_from` column can stay (older code ignores it).

### 22.030 Front-page mic for everyone, Admin Hub switch, and "AnonymousRecording N"

- **What (Salem's answers to the 22.029 questions, 2026-12-17):**
  1. Everyone can use the phone's front-page record button, logged-out visitors too. New Admin Hub switch: **Site settings → Posting →
     "Only Logged in Users can use: the front page microphone"**. Off (the start) = everyone; on = only logged-in members (a visitor's tap
     then opens Log In, and the server answers 401). It is separate from the Share-a-Thought form's own switch, which stays as it was.
     Setting `frontPageMicNeedsLogin` (false by default) in `uhub-api/server/site-settings.ts` + `includes/uhub/src/lib/site-settings.ts`;
     like every site setting only user id 1 can change it. Visitors are kept as anonymous visitors (`AnonymousPosters`, at most 30 a day per
     connection, bannable from Reports), the same as other logged-out posts.
  2. These posts are named **"AnonymousRecording N"**, N counting up (1, 2, 3, ...). The last N is kept in the `SiteSettings` table under
     the key `frontPageRecordingCounter` (not a setting: never sent to browsers, refused by the Admin Hub's save), so a deleted recording
     never frees its number. With no counter yet it starts after the front-page recordings already saved. Counted inside the upload's own
     transaction. The card and the tile also show **"Recorded <date and time> · 👍 N · 👎 N"** (the listener's own time zone;
     `FrontPageStamp` in `features/unionradio/radio-ui.tsx`). The button's queue message names the recording.
  3. Phones only: unchanged.
- **Files:** `uhub-api/server/site-settings.ts`, `unionradio.ts` (switch, `nextFrontPageNumber`, episodes now carry `created_at` (UTC with Z)
  and `posted_from`), `unionradio-rules.ts` (`FRONT_PAGE_NAME`, `FRONT_PAGE_COUNTER_KEY`); browser `lib/site-settings.ts`, `lib/radio-engine.ts`
  (type), `FrontPageThoughtButton.tsx`, `radio-ui.tsx`, `SiteSettingsPanel.tsx`; test `front-page-thought.test.mjs` (now 4 tests: a visitor
  posts, numbers 1-2-3, the switch blocks visitors and only user id 1 can flip it, the counter never reaches browsers); rebuilt `dist/`.
- **Tests:** full API suite 178/178, run twice; secret scan clean.
- **Commit:** "v3.6.03 miniMiniPatch" (Salem's name). The switch stays user id 1 only (Salem: "nope; not yet").
- **Undo:** `git revert` this commit. The `frontPageRecordingCounter` row can stay (nothing else reads it); recordings keep their names.

### 22.031 Fix WooCommerce pictures: broken and missing pictures, and SKUs with commas

*Salem (2026-12-17): "Almost alllll of the woocommerce products that came from our uminion.com website is missing their woocommerce pictures.
Alllll the links say broken for image … check the same items; and update in; a picture from union site to woocommerce products for each confirmed
product and woocommerce connection".*

- **Why the pictures did not arrive (found in the code; Salem's first Send the rest run on 2026-12-16 matched it):**
  1. Most uHub product pictures are old uploads saved as `/api/uploads/<time>-<the member's own file name>`, so their names hold spaces, commas
     (`iArt06,505…`), `#`, brackets and so on. The bridge only took letters, numbers, `.`, `_` and `-`, so they ended as "picture file was not found".
  2. Every `/api/uploads` picture that did pass would still have failed: WordPress's `download_url()` refuses private addresses and any port other
     than 80/443/8080, and the uHub inside Docker is `http://uhub-api:4001`. That is the "WordPress could not fetch the picture" line.
  3. A WooCommerce product whose picture file is gone (or with WooCommerce's own stand-in picture file gone) shows a broken picture, and the old
     copy step counted it as "has a picture", so it was never fixed.
- **Fix in `wp-content/themes/astra-child/inc/uminion-store-bridge.php`** (not a protected file):
  - Picture names may now hold any letters except `..`, a backslash and control characters (the folder check with `realpath` still keeps local
    files inside their folder; other websites are still never fetched). Also taken now: `/data/broadcast-images|profile-images/…`, the old
    WordPress folders `/uploads/…` and `/uploadsSecondary/…`, `/defaultUminionUassets/…`, `/EmojisForUminionWebsite/…`, `/uhub/dist/…`, an address
    saved without its first slash, and `localhost` addresses (only their path is used). A `#` inside a file name is kept.
  - The uHub picture is downloaded with `wp_remote_get` on the fixed inside-Docker address (redirects off): the original first, then the original
    kept in `/data/originals/`, then the small WebP copy (1200 px). Pictures over 20 MB use their small copy (a giant `/StoreProductsAndImagery`
    PNG uses its `/includesUserPictures` WebP twin). The reason for a failure (for example "the uHub answered 404") is passed back.
  - A picture already in the media library is reused only if its file is still there (`uminion_store_attachment_ok`).
  - New route **`picture-sync`** (one product, `mode` `check` or `fix`): working main picture = left alone; no picture = the uHub picture is
    added; broken picture = replaced by the uHub picture, or taken off when the uHub picture can't be copied either (the shop then shows
    WooCommerce's stand-in picture instead of a broken one, and the next run tries again); a picture removed on purpose in the editor = left
    alone; gallery pictures whose file is gone are taken out of the gallery. `check` changes nothing and says whether the uHub picture can be copied.
  - New route **`picture-placeholder`**: if WooCommerce's own stand-in picture file is gone, it is put back from WooCommerce's plugin folder
    (only that file; nothing else changes).
  - `product-picture` (Send the rest's last step) now uses the same rules, so a broken picture counts as missing there too.
  - **SKUs with commas** are allowed (`UMINION_STORE_SKU_PATTERN`): the 17 "Bad SKU" Sister Union products go to WooCommerce on the next Send
    the rest. Same rule in `uhub-api/server/store/catalog.ts` (`SKU_PATTERN`, `SKU_RULE`), `features/store/SkuField.tsx` and the editor's SKU box.
- **Admin Hub → Store → WooCommerce items → "Fix WooCommerce pictures"** (user id 1 only; `uhub-api/server/store/picture-sync.ts`, routes
  `GET/POST /api/store/admin/picture-sync`, box `PictureSyncBox` in `features/store/WooItemsEditor.tsx`): goes through every linked uHub ↔
  WooCommerce product (one SKU = one product; not variations, not trashed in WooCommerce). **Check only** reports, per product, fine / no picture /
  broken / removed on purpose and whether a fix could copy the uHub picture, and changes nothing. **Fix WooCommerce pictures** does it and lists
  each product's result with the reason when it could not. It runs in the background with progress, never at the same time as Send the rest,
  updates the uHub's copy of WooCommerce, and is logged first in `StoreActionLog` (kind `picture-sync`). Money never moves here.
- **Still for Salem to pick:** SisterUnion#06 and #07 share the SKU `iArt06,505.07.03A`; one of the two needs another SKU (one SKU = one product).
- **Tests:** `uhub-api/tests/store-pictures-22031.test.mjs` (3 tests): the real bridge file run by PHP with stand-in WordPress functions
  (`tests/fixtures/store-bridge-pictures-harness.php`, 51 checks: names, download order, check/fix, reuse, giant PNG twin, stand-in picture,
  comma SKUs); the same SKU rule in all three places; Check only and Fix against a running API and a stand-in WordPress.
  Full API suite 181/181, run twice; secret scan clean; uHub page rebuilt (`dist/`). Commit "v3.06.04 lilPatch".
- **Steps for Salem after the push and the VPS rebuild:** Admin Hub → Store → WooCommerce items → **Check only** (read the list), then
  **Fix WooCommerce pictures**, then **Send the rest to WooCommerce** once more for the 17 comma-SKU products (their pictures come with them).
  Anything still listed as "could not copy" names its reason; a "the uHub answered 404" means the uHub no longer has that file.
- **Undo:** `git revert` this commit. Pictures already added stay in WooCommerce's media library (remove them there if wanted).

### 22.032 Optional Quest 152: volume buttons vote in the apps

- **What:** Salem asked (2026-12-17) for an optional quest: in the Apple and Android apps, one press of the phone's volume buttons votes on
  what is playing (volume up = upvote, volume down = downvote, to be confirmed by Salem). Added as Quest 152 at the end of Part 7 (Optional
  Extras) in `Quests-To-Tackle-On-Before-3rd-Birthday.md`, with what it builds on (Quest 118), the code it would touch, what to look into
  (holding the button still changes the volume, Apple's rules) and what Salem decides. Text only, no code.
- **Undo:** `git revert` this commit.

### 22.033 v3.6.5 lilFix: ON AIR above the mute button on phones, and the site starts unmuted

- **What (Salem, 2026-12-17, after testing the front-page mic on a phone: "It works"):**
  - **A.** On phones, "ON AIR" used to appear beside the mute button and push the platinum record button to the left. Now it appears
    ABOVE the mute button, and the mute button moves down under it (`index.css`, 22.033 block: `.uhub-mobile-sound` is a column on phones;
    the chip is 22 px tall there).
  - **B.** The site starts UNMUTED. Mute is only for people who press it (the site-wide mute was getting in the way of the radio).
    `lib/media-sound.ts` `siteSound.muted` now starts `false`; it is still not saved, so every visit starts unmuted.
    Kept from 13.059 (Salem B.2.1): an airing Go-Live! / unionTV#15 video still starts by itself in the takeover spots, MUTED (browsers only
    start a video by itself when it is muted). That mute is now the radio engine's own (`setMutedWatch` in `lib/radio-engine.ts`: the player
    is muted while the site is muted OR while such a video plays by itself). It ends when the person asks for sound: the phone/desktop
    Unmute button, "🔇 Tap for sound", Listen, a pick, or the site speaker switched back on (`soundOn()`). While it runs the speaker buttons
    show as muted.
- **Files:** `includes/uhub/src/index.css`, `lib/media-sound.ts`, `lib/radio-engine.ts`, `features/unionradio/radio-takeover.tsx`,
  `radio-video.tsx`, `features/hub/hub-buttons.tsx`; tests `uhub-api/tests/phone-sound-22033.test.mjs` (new) and `meme-media.test.mjs`
  (now expects an unmuted start); rebuilt `includes/uhub/dist/`.
- **Tests:** full API suite 183/183, run twice (181 before + 2 new); secret scan clean. Not seen here: a real phone (no phone in this environment).
- **Commit:** "v3.6.5 lilFix" (Salem's name); the same push carries Quest 152 (22.032).
- **Undo:** `git revert` this commit (the site then starts muted again and ON AIR sits beside the mute button).

### 22.034 v3.6.6 adminHelp, and uA the UnionRadio#15 moderator

- **What (Salem, 2026-12-17: A and C; "For c, i said high high admin, not high admin"):**
  - **A. adminHelp** (Admin Hub → teal "adminHelp", first button for every admin). Page after page: for each Admin Hub button, Store tab
    and Traffic page it says where it is, what it does, what it collects and the steps in order; the last pages are "Fixes, step by step"
    (broken WooCommerce pictures: WooCommerce items → Check only → Fix WooCommerce pictures → Send the rest again; a bad UnionRadio entry;
    an alert). Search box, Next/Previous, page list. Each admin sees only pages for buttons they have.
    Pages: `includes/uhub/src/features/admin-help/admin-help-pages.ts` (add one per new button: put its exact label in `covers`);
    window `AdminHelp.tsx`. `uhub-api/tests/admin-help-22034.test.mjs` FAILS when an Admin Hub button, Store tab or Traffic page has no page.
  - **C. User id 10 ("uA")** is a high-high admin (`is_high_high_admin = 1`) that is also LIMITED (`is_limited_admin = 1`): only the Traffic
    button (pages 1–16, all it offers) and Admin Hub → purple "UnionRadio#15 moderation" (+ adminHelp). New switches on `users`:
    `is_traffic_viewer`, `is_radio_moderator`, `is_limited_admin`, `is_banned_from_unionradio` (all 0/1, flip by hand in uhub-sqlite-web).
    The start-up step (`scripts/init-sweep-batches.cjs`, `grantLimitedAdmins`) sets uA's four switches ONCE, only when user id 10's username
    is exactly `uA` and it is not a top admin (if not, nobody gets them: set them by hand).
    `uhub-api/server/admin-roles.ts` works out each admin's powers (30 s cache); a limited admin gets NO high-high powers (no products in
    stores 1–30, no `/api/products/high-high-admin/…`), and `/api/auth/me` reports `is_high_high_admin: 0`, `can_view_traffic`,
    `is_radio_moderator`, `is_limited_admin` so the browser shows the right buttons. Everything is checked on the server.
  - **UnionRadio#15 moderation** (`features/unionradio/RadioModerationPanel.tsx`, server `uhub-api/server/radio-moderation.ts`, `/api/radio-mod/…`):
    tabs Flagged (👎 − 👍 = 5 or more, i.e. score −5 and lower = the site's existing "hidden" line; each entry also marks −10 = automatic
    report and −30 = deleted by listeners), Reported (open reports, no reporter names), Removed, Look up by ID, Bans (Lift ban), Log.
    Each entry: play, Delete (kept in DeletedContent, undoable), and for LOGGED-IN members only "Ban the member + delete" / "Ban only".
    Anonymous entries (posted anonymously, the front-page button, logged-out visitors) can be deleted but never lead to a ban, and their
    poster is never sent to uA (not in the lists, the log, or Traffic pages 15–16: `hideAnonymousPosters` in `unionradio-stats.ts`).
    Admin accounts and yourself can't be banned. Every delete / ban / lifted ban is in the new table `RadioModerationLog` and the radio log.
    The ban (`site-bans.ts` `radioBanned`, text "You've been banned from sharing on UnionRadio#15. Please Contact an Admin if you think this
    is Wrong or a Mistake.") stops uploads/recordings/Go-Live!, new broadcasts and episodes, votes and comments; listening still works.
  - **Traffic for uA:** `/api/monitor/*` now allows anyone with the Traffic button (`monitor.ts` `topAdminOnly` → `canViewTraffic`); pages
    17–19 (Store sales, Error traces) stay user id 1's. The Reports list on page 15 is the top admin's only (it shows who reported).
    Page 15's "Delete by ID" for uA goes through the moderator delete (logged). The three WordPress numbers (page 1, Databases/Servers,
    Store + email) come from a NEW route `/?rest_route=/uminion/v1/traffic-viewer&part=traffic|health|store-health` in
    `wp-content/themes/astra-child/inc/uminion-security.php` (allows `can_view_traffic = 1`; reuses the same functions). The protected
    `inc/uminion-traffic.php` is NOT changed. The browser falls back to the old routes if the new one is missing (`lib/traffic-viewer.ts`).
- **Files:** uhub-api `server/admin-roles.ts` (new), `server/radio-moderation.ts` (new), `auth.ts`, `products.ts`, `monitor.ts`, `site-bans.ts`,
  `unionradio.ts`, `broadcasts.ts`, `unionradio-stats.ts`, `index.ts`, `db-types.ts`, `schema-expected.ts`, `scripts/init-sweep-batches.cjs`;
  browser `features/admin-help/` (new), `features/unionradio/RadioModerationPanel.tsx` (new), `lib/traffic-viewer.ts` (new),
  `features/profile/AdminHub.tsx`, `MainUhubFeatureV001ForMyProfileModal.tsx`, `features/hub/TrafficModal.tsx`, `HealthPages.tsx`,
  `hooks/useAuth.tsx`; WordPress `inc/uminion-security.php`; tests `admin-roles-22034.test.mjs` and `admin-help-22034.test.mjs` (new);
  rebuilt `includes/uhub/dist/` and `uhub-api/dist/`.
- **Tests:** full API suite 189/189, run twice; secret scan clean.
- **Salem, on the VPS:** nothing to do by hand; the deploy's start-up step gives uA the switches (check: Traffic → page 14 shows no
  missing columns; uA logs in and sees the Admin Hub with three buttons).
- **Commit:** "v3.6.6 adminHelp + uA radio mod" (Salem's name).
- **Undo:** `git revert` this commit. The four `users` columns and `RadioModerationLog` stay (harmless); to take uA's powers away without
  a revert, set user 10's `is_traffic_viewer`, `is_radio_moderator`, `is_limited_admin` and `is_high_high_admin` to 0 in uhub-sqlite-web.
  Anyone banned stays banned until `is_banned_from_unionradio` is set back to 0 (or "Lift ban").

### 22.035 Fix WooCommerce pictures also fixes products not linked to the uHub, and the twins Send the rest made

*Salem (2026-12-17), after the first live Fix (added 341, broken replaced 73, could not copy 1, linked 415), sent the products still without a
picture (Samira's Wares shoes/suits/pouches, Zeena's Stickers "Vote Nov 3rd", Sister Union posters #00 #02 #03 #05 #07 #13 #25, UnionDrive#16,
T-shirt 2026_TShirt) and asked: "can we make sure the woocommerce button fixes it like the last one? Id like it to be same button", and on the
twins: "I dont want twice; i want original but with picture fixed and duplicates not in there".*

- **Why they were left:** 22.031 only looked at WooCommerce products LINKED to a uHub product (same SKU). These are WooCommerce products made in
  WooCommerce under a slightly different name (for example `Samira&#8217;s Wares: … &ndash; Size 10.50` or `Poster- Sister Union #13 …`), so
  nothing linked them. For many of them Send the rest had then made a second WooCommerce product (a 2026_ SKU) for the same uHub product: a twin.
- **Same button, more work** (Admin Hub → Store → WooCommerce items → Check only / Fix WooCommerce pictures; `uhub-api/server/store/picture-sync.ts`):
  1. **Careful name match** (`uhub-api/server/store/picture-match.ts`, new): every WooCommerce product with no uHub link (not variations,
     PixelTickets or trashed) is matched to a uHub product by name, strict first: HTML signs decoded (`&amp;`, `&#8217;`, `&ndash;`), accents,
     capitals, dashes and quotes made the same, `10.50` = `10.5`, a shop name in front (`Samira's Wares:`) dropped, then without spaces and
     signs, then without the word "Poster" in front, then the same words in another order (`2025Classic(A4)` = `2025 Classic (A4)`). A match
     counts only when exactly ONE uHub product fits at that step (or several with the very same picture). Otherwise it is **unclear** or
     **no match**: nothing is copied, and the list shows the uHub products that fit or the closest uHub name (never used).
  2. **Pictures:** a clear match with a missing or broken WooCommerce picture gets the uHub picture, exactly like 22.031 (a working picture is
     never replaced; one removed on purpose stays removed). A broken picture with no clear match is left as it is (not taken off).
  3. **Twins** (new bridge route `duplicate-merge`): when the matched uHub product is linked to a 2026_ copy that the uHub made
     (`_uhub_managed`), the **original is kept**: the copy's SKU is freed and the copy goes to **WooCommerce's Trash** (restorable from
     Products → Trash; WordPress empties the Trash after 30 days; nothing is deleted for good here); the original keeps its SKU (or takes the
     copy's 2026_ SKU when it had none), gets `_uhub_product_id` and the copy's seller, and the uHub product is linked to it, then gets its
     picture. Never touched: a copy with **orders** (WooCommerce's order lines or the uHub's `StoreOrderLines`) or **reviews**, a copy made in
     WooCommerce, a copy whose SKU does not start with 2026_, a copy with variations, or a uHub product that more than one WooCommerce product
     matches. Those are listed as "twin left alone" / "maybe a twin" with the reason. If WooCommerce refuses the SKU, the copy is put back exactly.
     The copy remembers what it was (`_uhub_deleted_sku`, `_uhub_duplicate_of`).
  4. **Links:** when the matched uHub product has no WooCommerce product of its own (for example a comma SKU that never went over), the two
     are linked like Send the rest's joins (the uHub product takes the WooCommerce SKU; if WooCommerce has none, the WooCommerce product gets
     the uHub SKU or a new 2026_ one), so the next Send the rest makes no twin of it.
  5. **Small copies:** a WooCommerce picture whose file is fine but whose small shop copies are gone (they show as broken in the shop) now
     counts as `sizes-missing`; Fix makes the small copies again (nothing replaced).
- **Check only** changes nothing and lists, per product: `[twin]` (what the fix will do, or why it stays), `[link]` (with the SKU), `[not linked]`
  (the match and how it was found, unclear matches, no match + closest name, "the uHub product has no picture"). The box's summary counts them.
  **Fix** does it; every merge and link is logged first in `StoreActionLog` (kinds `duplicate-merge`, `picture-join`), the whole run as
  `picture-sync`. Only user id 1, only when the button is pressed. Money never moves.
- **Files:** `uhub-api/server/store/picture-match.ts` (new), `picture-sync.ts`; `wp-content/themes/astra-child/inc/uminion-store-bridge.php`
  (route `duplicate-merge`, `sizes-missing` / `sizes-remade`, `leave_main`; not a protected file); `includes/uhub/src/features/store/WooItemsEditor.tsx`
  (`PictureSyncBox` texts and lines); adminHelp pages `store-woo` and `fix-pictures`; tests `uhub-api/tests/store-pictures-22035.test.mjs` (new)
  and `tests/fixtures/store-bridge-pictures-harness.php` (+32 checks: twins, rollback, orders/reviews/not-2026/made-in-WooCommerce refused,
  small copies, leave_main); rebuilt `includes/uhub/dist/` and `uhub-api/dist/`.
- **Tests:** full API suite 192/192, run twice; secret scan clean.
- **Commit:** "v3.6.7 miniminiminiPatch" (Salem's name).
- **Steps for Salem after the push and the VPS rebuild:** WooCommerce items → **Check only**; read the `[twin]`, `[link]` and `[not linked]` lines
  (the twin lines say which copy goes to the Trash). Then **Fix WooCommerce pictures**, then **Send the rest** if it shows anything new, then
  **Check only** once more. For an unclear or unmatched product, make its name the same as the uHub product's in the WooCommerce editor (or add
  the picture by hand) and press Fix again.
- **Undo:** `git revert` this commit. A twin moved to the Trash: WooCommerce → Products → Trash → Restore, then give it back its SKU from
  `_uhub_deleted_sku` and run "Sync now" (the uHub product follows the SKU). Pictures already added stay in the media library.

### 22.036 uA answers, Chatroom 3 room picker, and 14px text in the Admin Hub and Traffic

2026-12-17. Salem's answers to the four questions after 22.034, plus B and C. Branch `V3.06-TeenyTinyUpgrade`, on top of 22.035.

- **1. A ban also covers anonymous posts by logged-in members** (`uhub-api/server/radio-moderation.ts`). An anonymous entry made by a
  logged-in member now shows "Ban whoever posted it" in Admin Hub → UnionRadio#15 moderation. The ban reaches that member, but the
  moderator still never learns who it was: the answer, the Bans tab ("A member who posted anonymously") and the Log say no name, and that
  ban is lifted by its log line (`POST /api/radio-mod/bans/by-log/:logId/lift`). A named entry of the same member does not show "banned"
  for a ban made only from anonymous entries (`openlyBannedIds`), so the two cannot be matched up. Logged-out visitors (no account) still
  cannot be banned here, only deleted. Admins and other moderators behind an anonymous entry: "This entry cannot lead to a ban."
- **2. uA reads the Reports list** on Traffic → page 15 (`GET /api/friends/admin/reports` now lets UnionRadio moderators read; `friends.ts`
  `maskAnonymousReport`). Every report, all groups; anything posted anonymously shows "Anonymous" (no account number, no visitor number,
  no host). The buttons on a report stay the top admins' (server refuses uA's `POST /admin/reports/:id/action`; the panel shows none).
- **3. uA only watches Traffic.** Check now, Mark as looked at, Clean up now, I made a backup today, Check health and Check everything now
  are hidden for uA (`HealthPages.tsx` `useTopAdmin`) and refused by the server (`monitor.ts` `topAdminOnly`: anything but GET needs a top
  admin, except UnionRadio's delete-by-ID, which radio moderators keep and which is logged in `RadioModerationLog`).
- **4. uA keeps lifting bans** (no change).
- **B. Chatroom 3 room picker** (Admin Hub → Store → Switches): the room list, its options and the password box were dark text on a dark
  box. Now white on dark grey with a grey border and a light placeholder (`StoreAdminPanel.tsx`), and every typing box and picker in the
  Admin Hub and Traffic reads white on dark unless it sets its own colours (`index.css`).
- **C. 14px text in the Admin Hub and Traffic only** (`index.css` `.uhub-admin-text14`): every small text class (`text-xs`, `text-sm`,
  `text-[8px]`–`text-[13px]`) and every typing box, table cell and label inside the Admin Hub (and every window it opens: adminHelp,
  UnionRadio#15 moderation, Store, Reports, Site settings, Alerts, carousel editors) and the Traffic window is 14px. Bigger headings stay
  bigger; nothing outside those windows changes. The Admin Hub wrapper uses Tailwind's `contents`, so the layout is the same; rows wrap on phones.
- **adminHelp** updated: Who can do what, Reports, UnionRadio#15 moderation (anonymous bans), Store → Switches (Chatroom 3 steps), Traffic
  pages 3, 6 and 15, and the UnionRadio fix steps.
- **Tests:** `admin-roles-22034.test.mjs` (anonymous member ban + hidden lift, reports read-only and masked, Traffic buttons refused for uA),
  new `admin-text-22036.test.mjs`. Full API suite 195/195, run twice; secret scan clean.
- **Commit:** "v3.6.8 Miiiiniiiiipatch" (Salem's name).
- **Undo:** `git revert` this commit, then `npm run build` in `includes/uhub` and `npx tsc --project tsconfig.server.json` in `uhub-api`.
  No database change (the log's `was_anonymous` column already existed). A hidden ban can also be lifted by hand: `users.is_banned_from_unionradio` → 0.

### 22.037 Million-Pixel: 0 tickets for everyone, and Salem's ticket products counted by name

2026-12-17. Salem: "its 0 tickets even for first 300 accounts till i test it. Then reimplement later. But keep the board closed; however
you seem to have the fix; so fix it please". Branch `V3.06-TeenyTinyUpgrade`, on top of 22.036.

- **The first-300 gift is taken back** (`uhub-api/scripts/init-sweep-batches.cjs`, `takeBackFirst300Gift`, runs once: marker
  `v369-first300-gift-taken-back`). Every account that got the 21.010 gift gives back exactly that 1 PixelTicket, with one ledger row each
  (`PixelTicketLedger`, ref `gift-removed:first300:<id>`; delta 0 if the ticket was already used). Tickets someone bought stay theirs, and a
  balance never goes below 0. The start log says how many accounts and tickets ("22.037: the first-300 PixelTicket gift was taken back from N
  account(s)"), which is the production check.
- **The gift never runs again** (`uhub-api/scripts/init-v306.cjs`): a copy that never had the 21.010 step only has its old free 1,000 wiped,
  and nobody is given a ticket. Bringing the gift back, on Salem's word, is new **Quest 153** (Part 2, after Quest 17).
- **Salem's ticket products now count** (the fix): "Pro- 1 BlackTicket = 1 PixelTicket" … "Pro- 1 DoubleDiamondTicket = 1,000 PixelTickets"
  have no SKU and no `_uhub_pixeltickets`, so they were not seen as packs (no Buy buttons, and a purchase would have added nothing). Now a
  product whose **name ends in "= N PixelTicket(s)"** counts as N tickets, after the SKU (`PIXELTICKETS-<N>`) and the meta, which still win.
  The rule is strict: one "=", N from 1 to 1,000,000, commas only as thousands ("1,000"). It is the same in WordPress
  (`inc/uminion-store-bridge.php`, `uminion_store_pixeltickets_of` + `uminion_store_pixeltickets_from_name`) and in the uHub
  (`uhub-api/server/store/catalog.ts`, `PIXELTICKET_NAME`, `pixelticketsFromName`, `pixelticketsOf`; `orders.ts` for order lines).
  **Only a product made in WooCommerce counts by name:** never a variation, and never one the uHub made or a member sells
  (`_uhub_managed`, `_uhub_product_id`, `_uhub_seller_user_id`; in the uHub a linked uHub product or a seller), so a member can never sell a
  cheap item named "= 1,000 PixelTickets" and get tickets. **Why a name rule and not writing `_uhub_pixeltickets` onto the products:** it
  changes nothing in WooCommerce, works the moment the files are deployed, and both sides read the same rule; a written meta would need a new
  write route and a button press, and would silently go stale if Salem renamed a pack.
- **Board still closed:** the open switch and the `userId !== 1` gate are untouched; painting is still refused to members.
- **adminHelp:** Store → Problems + Switches gains "Sell a PixelTickets pack". **Quest 17** notes this.
- **Salem's steps after the deploy:** Admin Hub → Store → **Sync now** (or wait up to an hour). Million-Pixel#23 then shows "Buy PixelTickets"
  with the nine packs, for logged-in members on the website (not in the phone apps). Test one purchase while logged in to the uHub.
- **Tests:** new `million-pixel-22037.test.mjs` (the name rule; the gift taken back once with bought tickets kept; a running API with a pretend
  WordPress: nine packs shown, 2 × 250 + 1,000 credited once even nudged three times, the seller's look-alike stays a sale, refund takes all
  back once, the board still closed), `v306-store-flow.test.mjs` now expects 0 at the start, and the PHP harness checks the bridge rule.
  Full API suite 198/198, run twice; secret scan clean.
- **Commit:** ~~"v3.6.9 TITLE-PENDING"~~ (out of date: Salem's rule since 2026-12-17, no commit until Salem says push with a title; 22.037 and
  22.038 go out together in that one commit; 22.041: it is "MinininininininiUpgrade").
- **Undo:** `git revert` that commit, then `npm run build` in `includes/uhub` and `npx tsc --project tsconfig.server.json` in `uhub-api`.
  The tickets already taken back stay taken back (the ledger rows stay); to give them back, do Quest 153.

### 22.038 My Inventory, the Million-Pixel popup, and Traffic page 20

2026-12-17. Salem's test, in their words: log in, go to the Million-Pixel board, click a pixel; "The pixel will tell me that its empty and
costs (howMuch?) or not empty, and costs (howMuch?)"; see "my inventory of items (primarily, right now, only my pixel tickets)", which "is
tied to my log in home button"; buy one pixel, another, some on top of others, and check the layers. Branch `V3.06-TeenyTinyUpgrade`, on top
of 22.037, ~~**not committed**~~ (out of date: goes into the commit "MinininininininiUpgrade" with 22.041).

**Inventory needs easy way to add items, so other 10,000 buttons can add items to inventory** (Salem, word for word). How it works now:

- **One door in:** `uhub-api/server/inventory.ts` `addInventoryItem(userId, { kind, itemKey, delta, ref, reason, source })`, server-side
  only, called where a purchase or reward is CONFIRMED (never because a browser says so). `ref` is unique per purchase (a WooCommerce line is
  `wc:<order>:<line>`, its refund `wc-refund:<order>:<line>`), so a payment nudged three times still counts once; a quantity never goes
  below 0. PixelTickets are the first kind and keep their own tables (`MillionPixelUserTickets` = balance, `PixelTicketLedger` = every
  change); every other kind goes into the new `UserInventoryItems` (balance) + `UserInventoryLedger` (every change, ref UNIQUE), made in
  `scripts/init-sweep-batches.cjs`. `creditPixelTickets` moved into `inventory.ts` (still exported from `store/orders.ts`).
- **A new item from another of the 10,000 buttons, in three steps:** (1) add its kind to `INVENTORY_KINDS` in `server/inventory.ts` (name,
  what it is for, which button uses it) and to `ITEM_LOOK` in `includes/uhub/src/lib/inventory.ts` (which custom button "Use" opens);
  (2) call `addInventoryItem` from the server route that confirms the purchase or reward; (3) nothing else: it shows in Home → My Inventory.
  An eItem or eProduct sold in WooCommerce would be one more `line.kind` in `store/orders.ts` `deliverPaidOrder`, next to the PixelTickets one.
- **Read side:** `GET /api/inventory` (logged in) = the member's items + their last 15 changes. Browser: `lib/inventory.ts` (one shared copy,
  `useInventory`, `refreshInventory`), so painting a pixel updates Home and a purchase updates the board.
- **Home → My Inventory** (`features/hub/HomeModal.tsx` → `features/inventory/InventoryPanel.tsx`): was a placeholder ("Custom features
  you've purchased appear here", never connected). Now it lists PixelTickets with the number, what they are for, a **Use** button that opens
  Million-Pixel#23 (custom button 4), and "Recent changes" (bought from order #…, refunded, painted pixel (x, y) layer N).
- **Tickets land only after the payment is stored** (already so since 21.010, now tested end to end): Stripe confirms the payment to
  WooCommerce, WooCommerce marks the order processing and nudges the uHub, the uHub reads the order again from WordPress (it never trusts the
  nudge), saves it as paid in `StoreOrders`, logs the step first in `StoreActionLog`, and only then adds the tickets, once per line, with a
  `PixelTicketLedger` row. The new test nudges an UNPAID order and checks that nothing lands.
- **The pixel popup** (`features/profile/MillionPixelView.tsx`, `server/million-pixel.ts` GET `/api/million-pixel/pixels/:x/:y`): says
  **Empty** or **Taken** ("by you" when the last coat is yours) or **Full: 10 of 10 coats**; "Painting it costs N PixelTickets (layer L of
  10)"; how many you have and will have left, or how many more you need; the colours of the layers already under it; the button reads
  "Paint for N PixelTickets". After painting: "Painted pixel (x, y), layer L: N used, M left." The board's "Layers: Live, 1–10" buttons
  show each layer of the whole board. The ticket number at the top comes from the same inventory as Home.
- **What a PixelTicket is worth (unchanged):** tickets are one balance. Packs add 1, 5, 10, 25, 50, 100, 250, 500 or 1,000. Coats 1 to 10 of a
  pixel cost 1, 2, 4, 8, 16, 32, 64, 128, 256, 512 (1,023 for all ten); then the pixel is full. A 1,000 pack on an empty pixel leaves 999:
  nothing to break down, nothing wasted.
- **Logged for Traffic and analytics:** new **Traffic page 20 "Million-Pixel"** (user id 1 only, it names buyers and painters;
  `uhub-api/server/million-pixel-stats.ts`, `GET /api/monitor/million-pixel`; `features/hub/MillionPixelTrafficPage.tsx`). For 24 hours, 7, 30,
  90 days and a year: packs sold + paid, tickets bought / refunded / spent, buyers, coats (on empty pixels / on top), painters, pixel looks
  (empty / taken / full), refused paints and why (board closed, not enough tickets, pixel full, too fast, bad input), the board's buttons;
  plus the layers, packs sold, members with tickets, every ticket change (who, +/−, why) and the newest coats. Kept for good in
  database.sqlite (ledger, `MillionPixelHistory`, store orders); looks, refusals and clicks as daily counts in logs.sqlite (400 days, no
  accounts; browser kind `pixel`, `lib/site-monitor.ts` `trackMillionPixel`, only the names in `MILLION_PIXEL_ACTIONS`).
- **Unchanged:** the board is still closed to everyone but user id 1 (the `userId !== 1` gate and the switch are untouched), and the limit of
  10 paints in 10 seconds stays.
- **adminHelp:** new "Traffic 20: Million-Pixel" page; Store → Problems + Switches gains "Test the board as a member".
- **Tests:** new `million-pixel-inventory-22038.test.mjs` (addInventoryItem once per ref, never below 0, unknown kinds refused, a new kind
  works; and Salem's test against a running API with a pretend WordPress: an unpaid order adds nothing, the paid one adds 1,000 once, the
  popup says empty / cost 1 / layer 1, then taken by you / cost 2, 1,000 → 999 → 997, layers 1 and 2 show, coats 3–9, the 10th refused at
  489 tickets, a second pack, the pixel full, 1,023 spent in all, Traffic page 20's numbers, user id 1 only).
- **Undo:** `git revert` the commit that holds it, then rebuild both (`npm run build` in `includes/uhub`, `npm run build` in `uhub-api`).
  The two new tables can stay (nothing else reads them).

### 22.039 Members' items reach WooCommerce by themselves; uA gets Traffic, not UmiMatch

Salem (2026-12-17): "Lets say a user adds wares to their userStore. Does it get added to our woocommerce? It should. Do i have to
click sync now or not? They dont get released funds till admin user id 1 approves it." / "Lets remove everything umimatch related for
user id 10. The heart button is disabled and the stuff dont launch. The banner for unimatch is doesnt show up." / "uA is complete,
anything traffic related except umimatch he can see."

- **Members' items (already so since 21.007):** a new item is sent to WooCommerce the moment the member saves it (`products.ts` →
  `pushLater(pushProduct)`, category `member-stores`, with the seller's user id so the money goes to escrow); edits, Trash, restore and
  delete follow too. Nobody has to press Sync now. Sync now copies the other way (WooCommerce → uHub).
- **New: a failed send is sent again by itself.** When WordPress could not take the item right then (busy, restarting), the item kept the
  problem (`woo_error`) and waited for "Send the rest". Now every catalog sync (each hour, and Admin Hub → Store → Sync now) runs
  `resendFailedPushes()` (`server/store/catalog.ts`): items whose own send failed, not linked, not in the Trash, with a SKU, at most 25 a
  run, never one whose WooCommerce product was deleted there on purpose. The sync's log line counts them (`resent`). Old items that were
  never sent at all (made before V3.06) still go with "Send the rest". Seller money is unchanged: released only by user id 1.
- **uA (user id 10) has no UmiMatch:** `includes/uhub/src/lib/umimatch-access.ts` (`hasNoUmiMatch`, = `users.is_limited_admin`): the heart
  (button 3) is greyed out, button 3 never opens UmiMatch (from the grid, a banner or anywhere), banners that open button 3 are left
  out (`useManagedCarouselItems`), the phone's UmiMatch button shows "Coming Soon", and `BroadcastView` never draws UmiMatch for them.
  Server: `admin-roles.ts` `hasNoUmiMatch`; every `/api/umimatch` request is refused (`umimatchOff: true`; `/profile` answers "not signed
  up", so Settings offers nothing) and `/api/monitor/umimatch` too. Start-up (`init-sweep-batches.cjs`) takes a limited admin's UmiMatch
  profile out (`is_enrolled = 0`, like "remove" in Settings; rows kept).
- **Traffic:** every admin with the Traffic button now sees every page; a limited admin (uA) sees all but page 12 UmiMatch
  (`TrafficModal.tsx` page list). Pages 17 Store sales, 18–19 Error traces and 20 Million-Pixel were user id 1's only; they now use
  `trafficWatchers()` (`admin-roles.ts`): watch only, so "mark seen" on error traces stays with the top admins. Salem holds every top-admin
  account, so those see them too. adminHelp updated (Who can do what, Store, pages 12, 17–20).
- **Tests:** `tests/store-member-wares-22039.test.mjs` (the browser checks; a member's item reaches a pretend WooCommerce at once, a send
  during a WordPress restart fails and Sync now sends it, a Trash item and one deleted in WooCommerce are left alone, no money moved; uA's
  old UmiMatch profile taken out at start-up) and `tests/admin-roles-22034.test.mjs` (uA reads pages 17–20, cannot mark traces seen, gets
  no UmiMatch page and no UmiMatch).
- ~~**Not committed**~~ (out of date: goes into the commit "MinininininininiUpgrade" with 22.041).
- **Undo:** `git revert` the commit that holds it, then rebuild both (`npm run build` in `includes/uhub` and in `uhub-api`). To give uA
  UmiMatch back sooner: make `hasNoUmiMatch` return false in both `admin-roles.ts` and `lib/umimatch-access.ts`, rebuild; uA signs up
  for UmiMatch again in the usual way.

### 22.040 Coloured PixelTickets, user id 3's tickets and the money trail

Salem (2026-12-17): "id like to see the packs kept by color; so four black becomes one purple when it gains one more black. Always
piling up to highest … A pixelTicket equals one blackTicket" / "Give user id 3 "Salem" and/or "uSalem" (same user) 1 ticket of each so
i can test them correctly" / "in the logs we are careful about tracking where each pixelTicket came from and went because that does
represent money … Only bought tickets go into inventory. Only bought tickets get logged into database first; and from the database once
purchase went through that number is updated in that users account's inventory once confirmed that purchase went through." / "Lets make
sure the traffic page keeps track of how many total pixels there are of each and who has the top 10pixelTickets each."

- **Colours (display only):** the database still keeps ONE number per member (`MillionPixelUserTickets`). It is shown as coloured tickets,
  always piled up into the biggest: Double Diamond 1,000, Diamond 500, Gold 250, Silver 100, Sapphire 50, Ruby 25, Emerald 10, Purple 5,
  Black 1 (1 PixelTicket = 1 Black; 6 = 1 Purple + 1 Black, never 6 Black). Browser: `includes/uhub/src/lib/pixel-ticket-colours.ts` +
  `features/inventory/TicketColourChips.tsx`; server copy `uhub-api/server/pixel-ticket-colours.ts` (the test checks both lists match).
  Shown in Home → My Inventory (chips under the number; every recent change in colours too), the Million-Pixel header, the buy-pack
  buttons, and the pixel popup ("Cost:" and "Left after:" in colours, e.g. the 6th coat = 32 = 1 Ruby, 1 Purple, 2 Black).
  `GET /api/inventory` also gives `colours` / `coloursText` for PixelTickets.
- **User id 3's tickets:** at start-up, once, user id 1 gives user id 3 1,941 PixelTickets (one of each colour), only if that account's
  username is uSalem or Salem (`scripts/init-sweep-batches.cjs` `grantSalemTickets`). Salem (2026-12-17): "Add it to the count. Make the
  count see these extra coming in from here but these are real." They are ordinary tickets in every total (balance, inventory, page 20's
  colours, top 10s, held total, "Tickets in"). The ledger row only says where they came in from: `source = 'admin-grant'`, ref
  `admin-grant:22040:user3`, reason "given by user id 1: one ticket of each colour". Page 20 shows "Given" next to "Bought". It never runs
  twice, even after the tickets are spent.
- **Money trail:** every `PixelTicketLedger` row now has `source` (purchase, refund, spend, gift, gift-removed, admin-grant) and
  `balance_after` (old rows filled in once at start-up). `creditPixelTickets` (`server/inventory.ts`, the inventory's one door) ADDS tickets
  only for a WooCommerce order line already stored as paid (`StoreOrders.is_paid = 1`, written by `store/orders.ts` after re-reading the
  order from WordPress), of kind pixeltickets, for exactly quantity × tickets per pack, to that order's buyer (or, for an order bought
  logged out, to the account user id 1 credits). Anything else is refused with a reason. Taking back (refund, paint) records what was
  really taken, so the ledger always adds up to the balance. The order of events is unchanged: the order and its lines are saved in the
  database first, the store action is logged first (`StoreActionLog`), then the tickets are added.
- **Traffic page 20 (new boxes):** PixelTickets of each colour (members' balances piled into colours, added up, with how many members hold
  each), Top 10 PixelTicket holders (with their colours), Top 10 holders of each colour, Where every PixelTicket came from and went (all
  time, by source), "Tickets in" = bought + given per period, and the **Ticket check**: every member's ledger must add up to their balance (and the last `balance_after` must
  match), every bought row must point at a paid order line worth exactly that many tickets for that buyer; anything else is listed in red.
  The ledger list shows each row's source and the balance after it. adminHelp t20 explains how to read it.
- **Board:** still closed (the `userId !== 1` gate is unchanged).
- **Tests:** `tests/million-pixel-colours-22040.test.mjs` (colours, both lists, user id 3's 1,941 once and only for uSalem/Salem, real and in the totals, refused credits:
  unpaid order, more than the line is worth, a non-ticket line, another member's order, anything that isn't a purchase; refund recorded as
  really taken; page 20 colours, top 10s, sources; tampering caught). `million-pixel-inventory-22038.test.mjs` now stores a paid order
  before adding tickets.
- ~~**Not committed**~~ (out of date: goes into the commit "MinininininininiUpgrade" with 22.041).
- **Undo:** `git revert` the commit, rebuild both. The two new ledger columns can stay (nothing else reads them). To take user id 3's 1,941
  back by hand: uhub-sqlite-web → MillionPixelUserTickets → user_id 3 → lower `total_pixeltickets` by what is left of the 1,941, and add a
  `PixelTicketLedger` row (user_id 3, delta = minus that amount, ref `admin-grant-removed:22040:user3`, source `admin-grant`,
  balance_after = the new balance), so the Ticket check stays green.

### 22.041 TheGardenBux (button 14): Black tickets for every +10 mark

Salem (2026-12-17): "when a logged in admin user id 1 logs in, id like that button to change into a bumbleeBee-icon' with a green gradient
background … something similar to a memebox, where people can upload a post full of pics or videos (max of 30). And others can upvote or
downvote … "Share your Garden & Self: Gardening for upvotes! For every 10 upvotes? Win a BlackTicket for the MillionPixelBoard!" … for every
+10Total points … +1 black ticket at 10, +1 black ticket at 20 … (once; each time) … each logged in user can only ever win 100 total black
tickets like this … limit how many people can sign up to 50,000 per day." Then: rename to "TheGardenBux"; own posts can be voted on and start
with the owner's upvote (+1); marks count per post; −5 / −10 / −30 like the other votes, reports to user id 1 only; user id 1 can give +10,
remove a post, ban someone from the event or PermaBan; log it all for Traffic; "we will "move the wrench button" from button 14 and make it
replace "button 24""; the backend must show "which tickets were bought, which tickets come from TheGardenBux"; and a switch "Bux From
TheGardenBux Being Given Out: Yes or no?".

- **Button 14 (page 1):** user id 1 sees a yellow bumblebee 🐝 on a green gradient (`.uhub-gardenbux-button` in `index.css`); a click opens
  TheGardenBux. Everyone else still sees the wrench, which opens GitHub (`CustomButtonGrid.tsx`, `custom-button-actions.ts`).
- ~~**Only user id 1 for now:**~~ (out of date, 22.042: one switch opens it with Million-Pixel#23, and the wrench is button 24) the server refuses everyone else until SecretSettings `gardenbux_open` = `yes`. When Salem approves, Quest 154:
  set that key, show the bee to every member on button 14, and **move the wrench (GitHub link) to replace button 24**.
- **The window** (`includes/uhub/src/features/gardenbux/GardenBuxModal.tsx`, lazy): the title and caption, a post of 1–30 pictures and/or
  videos (JPG, PNG, GIF, MP4, MOV; checked and cleaned like the MemeBox, `sanitizeUploadedMedia`, stored in `uploads/gardenbux`) with an
  optional caption, the posts newest first with green thumbs, the score, the tickets each post earned, Report, "N of 100" Black tickets, and
  the paused / banned notices. 10 posts an hour and 60 votes a minute per member.
- **Votes:** every post starts at +1 (the owner's own 👍, a real vote row they can take back). Members may vote on their own posts.
  Score = 👍 − 👎 + user id 1's boosts.
- **Black tickets** (`uhub-api/server/gardenbux.ts` `payMarks`): the first time a post's score reaches +10, +20, +30 … its owner gets 1
  Black ticket (1 PixelTicket) and a umiMail ("You earned a BlackTicket for the MillionPixelBoard!", saved). Each mark pays once, ever
  (`GardenBuxRewards` UNIQUE(post_id, mark)); falling back and climbing again pays nothing; −9 back to +1 pays nothing. At most 100 per
  member. The reward row and the ticket go in ONE transaction through the inventory's door (`creditPixelTicketsIn`), which only accepts a
  'gardenbux' ticket that matches its reward row (same post, mark, member, exactly 1).
- **Bought vs TheGardenBux:** ledger rows have `source = 'gardenbux'`, ref `gardenbux:<post>:<mark>`, reason "TheGardenBux: post #N reached
  +M (1 Black ticket)". Bought tickets stay `source = 'purchase'`. Traffic page 20 shows "From TheGardenBux" next to "Bought", a TheGardenBux
  column per period, and its Ticket check checks these rows too.
- **One post at a time** (Salem 2026-12-18): the window shows one post, with ‹ Previous / Next post › and "Post N of M"; it moves on by itself
  like MemeBox posts, hidden ones too (6 s for a picture post, 16 s for a post with a video or GIF), and waits while the pointer is over the post, a video plays, a post is being
  shared or the admin panel is open. After the last post it loads 10 older ones, and after the oldest it starts again at the newest.
- **−5 / −10 / −30:** at −5 (5 more 👎 than 👍, boosts count as 👍) the post is **only hidden** (Salem 2026-12-18): it shows as "This post
  was hidden by members … Click to show it", and a member can tap it to show it, tap Next post, or let it move on by itself. No report and no
  umiMail at −5. At −10 it is marked for moderation: reported once to
  user id 1 (a `GardenBuxReports` row + umiMail; nobody else sees TheGardenBux reports); at −30 it is removed into DeletedContent. A post user
  id 1 brought back is never removed by itself again (`keptByAdmin`).
- **User id 1's tools** (on every post): +10 (pays any mark it passes, at once), Remove, Ban from TheGardenBux (can't post, vote or win; their
  posts stay up), PermaBan (whole site). Every action, and every −30 removal, goes in `GardenBuxAdminLog` and has **Undo** (once; an undo is
  logged too and can't itself be undone). Undo of +10 takes the 10 points off but keeps a ticket already given. Undo of PermaBan lifts it only
  if the member wasn't PermaBanned before. User id 1 can never be banned.
- **Pause switch:** Admin Hub → Site settings → page 3, "Bux From TheGardenBux Being Given Out: Yes or No?" (`gardenBuxGivingTickets`, on by
  default). No = no tickets; posts and votes keep working. A mark reached while paused is paid at that post's next vote or +10 after Yes.
- **Sign-ups:** at most 50,000 new accounts per day, site-wide, the day starting at **midnight Eastern time** (Salem 2026-12-18: "midnight
  est time"; America/New_York, so it follows daylight saving: 05:00 UTC in winter, 04:00 UTC in summer; `auth.ts` `SIGNUPS_PER_DAY_SITE`,
  `easternDayStart`, `signupCapReached`); past it,
  sign-up answers "So many people joined today that sign-ups are paused for a little while. Please try again tomorrow."
- **Traffic page 21 "TheGardenBux"** (every Traffic viewer, watch only; `features/hub/GardenBuxTrafficPage.tsx`, server
  `server/gardenbux-stats.ts` `GET /api/monitor/gardenbux`): posts, posters, Black tickets and winners per period, votes and button clicks
  (beacon kind `garden`), totals, tickets from TheGardenBux next to bought ones, top 10 winners and posts, the last 50 tickets, the admin log,
  and a ticket check (every reward has exactly one ledger row of 1 ticket; nobody over 100). adminHelp pages `gardenbux`, `gardenbux-switch`, `t21`.
- **Also:** My stuff lists and deletes a member's TheGardenBux posts; account erase removes `uploads/gardenbux/` files; tables in
  `scripts/init-sweep-batches.cjs` (`createGardenBuxTables`) + `db-types.ts`; the upload route is in `STREAMED_UPLOAD_PATHS` and
  `tests/upload-inventory.test.mjs`.
- **Tests:** `tests/gardenbux-22041.test.mjs` (a real server with a throwaway database, deleted at the end): closed gate, 1–30 files, fake
  pictures refused, +1 start and own votes, marks once, pause and resume, +10 and its undo, the 100 limit, ban / PermaBan and their undos,
  reports to user id 1 only, −5 only hides (no report), −10 / −30 and undo, the ledger sources, Traffic pages 21 and 20, the beacon, the sign-up
  cap from midnight Eastern (winter, summer and both daylight-saving days), the one-post-at-a-time window, refused fake
  'gardenbux' credits.
- **Commit:** "MinininininininiUpgrade", together with 22.037 to 22.040 (made and pushed only on Salem's word).
- **Undo:** `git revert` the commit, rebuild both. The GardenBux tables can stay (nothing else reads them). To stop the tickets without a
  revert, switch "Bux From TheGardenBux Being Given Out" to No.

### 22.042 v3.6.9 soooooTINYYYYYYPatch: Million-Pixel layout, one switch for the palm tree and the bee, wrench to button 24

Salem tested Million-Pixel#23 and TheGardenBux (2026-12-18) and sent a marked-up picture of the board.

- **Bug fixed, "the palm tree did not turn on for everyone":** Admin Hub → Store → Switches → Million-Pixel "Open" did open the board on the
  server, but the buttons never asked the server, so the palm tree (button 4) stayed greyed for everyone but user id 1. New public answer
  `GET /api/features-open` (`uhub-api/server/million-pixel.ts`; logged out too; only two yes/no values; 120 a minute per address) →
  `{ millionPixel, gardenBux }`. The uHub reads it at start, every 2 minutes and right after user id 1 flips the switch
  (`includes/uhub/src/lib/features-open.ts`: `useFeaturesOpen`, `featuresOpenNow`, `mayUseMillionPixel`, `mayUseGardenBux`). It is a quiet route (totals only, no raw log rows; `monitor.ts` `QUIET_ROUTES`).
- **One switch opens both:** the switch's PUT writes both SecretSettings keys, `million_pixel_open` and `gardenbux_open`, in one transaction;
  `gardenbux.ts` `gardenBuxOpen()` is yes when either key is yes. Open: every visitor gets the palm tree (logged-out visitors can look; painting
  still needs an account and tickets), every logged-in member gets the bee. Closed: only user id 1, both. The Switches tab now says
  "Million-Pixel board + TheGardenBux" with "Open both to everyone" / "Close both". The server still checks every paint, post and vote itself;
  the `userId !== 1` paint gate line stays. This finishes **Quest 154**.
- **Wrench → button 24:** the wrench and its GitHub link moved from page 1 button 14 to button 24 (button page 2, `CustomButtonGrid.tsx`
  `buttonFace`, `custom-button-actions.ts`). Button 14 is the 🐝 for everyone: lit on the green gradient when open (user id 1 always), greyed
  out and not clickable until then.
- **Palm tree on bright yellow:** `.uhub-millionpixel-button` in `index.css` (a yellow gradient like the bee's green one, dark green palm),
  whenever the palm tree can be used. While the board is open in the middle the button keeps its plain yellow skull, as before.
- **Million-Pixel#23 layout** (`features/profile/MillionPixelView.tsx`), from Salem's picture:
  - pink → the layers (Live, 1–10) are a **column to the left** of the board;
  - yellow → the pixel box is **right** of the board (wraps under it on a narrow screen), with **Find a pixel**: type x and y (0–999) and press
    Check; it says "available", "taken (… of 10 coats), but you can paint over it" or "full", opens that pixel's box and rings it on the board;
  - a nicer **colour picker** (`PixelColourPicker.tsx`): 24 round swatches, a rainbow swatch for any colour (the device's own picker), a colour
    code box, and a big preview;
  - blue → the "Buy PixelTickets" text links are gone; **below the board** each pack is a **stack of cash in its ticket colour**
    (`MillionPixelCashStack.tsx`, a small drawing because an emoji can't be recoloured exactly; Black, Purple, Emerald, Ruby, Sapphire, Silver,
    Gold, Diamond, Double Diamond) with its colour name, tickets and price; still hidden in the apps, still opens the store page;
  - "buy a pack above" now says "buy a pack below the board". Buying is unchanged: tickets are added only for a paid order line.
  - Traffic page 20 counts two more clicks: `find pixel`, `pick swatch` (`million-pixel-stats.ts`).
- **TheGardenBux window** (`GardenBuxModal.tsx`): the title and caption are centred, the 🐝 stays top-left, the close X is green (green border,
  dark green fill, light text) instead of grey, and the text is 14px (`.uhub-gardenbux-text14`, the same rules as the Admin Hub's 14px).
- **adminHelp:** Store → Problems + Switches (how to open both) and the board test steps; TheGardenBux page.
- **Tests:** `tests/million-pixel-22042.test.mjs` (a real server with a throwaway database, deleted at the end): closed = user id 1 only (public
  answer no/no, members refused on both, only user id 1 may flip), open = both keys yes, everyone in, opening gives nobody tickets (402, no
  ledger row), the coordinates (1000, −1, 1.5, letters refused; 999,999 empty), a coat lands in layer 1 and the lookup says taken, closed again,
  the old `gardenbux_open` key alone still opens only TheGardenBux; plus source checks of the layout, buttons, yellow gradient and header.
  `gardenbux-22041.test.mjs` updated for button 14/24.
- **Not checked in a real browser** (no browser here): how the three columns look at each screen width, the cash stack drawings, the colour
  picker on a phone.
- **Commit:** "v3.6.9 soooooTINYYYYYYPatch" (Salem's title and go-ahead).
- **Undo:** `git revert` the commit and rebuild both. Without a revert: Store → Switches → "Close both" puts both buttons back to user id 1
  only; to keep TheGardenBux closed while the board is open, point `gardenBuxOpen()` back at `gardenbux_open` alone.

### 22.043 v3.6.10 reeeeealllytiiinyfix: Main Cart Checkout opens the side panel, cash stacks pay in it, new product close-up

Salem tested the store (2026-12-18): Main Cart → Checkout showed the "not allowed" cursor; a Million-Pixel cash stack opened a new tab; the
product close-up was two panels.

- **Why Checkout seemed blocked (two causes):**
  1. `index.css` still had the grey look from before WooCommerce was connected (`.uhub-root button.uhub-cart-checkout` with
     `cursor: not-allowed`), so the working button looked switched off. Now it is orange; grey and "not allowed" only while the cart is empty.
  2. The right-side checkout panel (`features/store/CheckoutPanel.tsx`) was drawn straight into `<body>`, outside `.uhub-root`, where the
     uHub's Tailwind classes don't work (`important: '.uhub-root'`). Pressing Checkout drew it with no styles at the very bottom of the page,
     out of sight, so nothing seemed to happen. It now goes into `uhubPortalRoot()` (`lib/uhub-portal.ts`, the same box as the popovers).
     Its shipping choices were `<label>`s, which front-page.php's old `label { opacity: .4; font-size: 24px … }` would fade inside the uHub
     (Quest 89), so they are buttons with a radio dot now.
  Also: `MainCartView.tsx` now calls `openCheckout()` with nothing (it passed the click event along).
- **The two items in Salem's cart** were "Send the rest" copies (SKUs `2026_NewLondonConnecticut`, `2026_PortOrfordOregon`, sold by
  uStorytellingSalem). The panel now tells such items apart: a product moved to WooCommerce's Trash says "Removed from the store, so it can't
  be bought. Remove it to check out the rest."; a draft says it isn't for sale right now; when nothing in the cart can be bought, a line says
  so. The rest of the cart still checks out. `/api/store/woo-info` (`server/store/catalog.ts` `wooInfoFor`) also finds a uHub product by the
  WooCommerce product it is linked to (`wc_product_id`) when its SKU no longer matches, so the panel can give the real reason instead of
  "no matching SKU".
- **Cash stacks pay right here** (`MillionPixelView.tsx`): each stack is a button that calls `openQuickBuy` (`lib/woo-cart.ts`): the panel
  empties the WooCommerce cart, adds only that pack, and opens WooCommerce's checkout page inside the panel (Stripe). The Main Cart is left
  as it is, a quick buy has no "Back to cart", and after "order received" the panel says the PixelTickets are added once the payment is
  confirmed; the board looks the tickets up again after 4, 15 and 45 seconds (`ORDER_PLACED_EVENT`). If the pack can't be added, the panel
  says why, with Try again and the store page as a fallback. Tickets still come only from a paid order line (unchanged). Only published packs
  are offered (`million-pixel.ts` inventory answer). Still hidden in the apps.
- **Product close-up, one layout for every product** (`MainUhubFeatureV001ForProductDetailModal.tsx`, the only close-up window): title on top;
  picture in the middle with the description on its right (nothing at all when there is no description, never "No description available.");
  then one row: Add to cart (left), Payment Method (middle), price (right). On a phone the description goes under the picture and the payment
  box drops under the cart button and price. Contact Seller stays for members' own products only.
- **Payment method on Union products:** the poster in Salem's picture said "Purchase through user's website" with a uminion.com link because
  that is what was saved on the product when it was entered (the products table's `payment_method` / `payment_url`), from before the uHub had
  its own checkout. Union-owned products (main store, stores 01–30, the Union's carousel items) are sold through WooCommerce and paid in the
  side panel, so they now always show "Through the Union: add to cart, then pay here by card (Stripe)" and no outside link. The saved value is
  left as it is. Members' own products keep the method the member chose.
- **Tests:** new `tests/checkout-panel-22043.test.mjs` (a real server with a throwaway database, deleted at the end: found by link when the SKU
  differs, a trashed product comes back as trash and not purchasable, nothing linked = nothing found, only published packs offered and no
  tickets given; plus source checks of the panel, the quick buy, the cash stacks and the close-up order). `product-images.test.mjs` updated
  (old grey Checkout check struck out).
- **Not checked in a real browser** (no browser here): the panel sliding in over the Main Cart, WooCommerce's checkout page inside it, a real
  pack payment end to end, and the close-up on a phone.
- **Commit:** "v3.6.10 reeeeealllytiiinyfix" (Salem's title and go-ahead).
- **Undo:** `git revert` the commit and rebuild both. Smaller: in `CheckoutPanel.tsx` put `document.body` back for `uhubPortalRoot()` (the panel
  disappears again); in `MillionPixelView.tsx` put the struck-out `<a href={pack.permalink} target="_blank">` back for the new-tab stacks.

### 22.044 v3.6.11 ittybittylittlePatchhh: pixel toast + paint history, close-up Checkout, TheGardenBux edit/comments, admin tools in the Admin Hub, blue checkout panel

Salem's A–G message of 2026-12-18.

- **A. Toast after painting + the paint history** (`MillionPixelView.tsx`, `lib/uhub-toast.ts`, `lib/colour-names.ts`, `server/million-pixel.ts`,
  `scripts/init-sweep-batches.cjs`): after a pixel is painted a black toast says "Congratulations! You claimed pixel (x, y) on layer N and
  coloured it Red (#EF4444).", with a swatch of the colour, for 6 seconds. `showUhubToast` now takes `{ tone: 'black' | 'orange', swatch, title,
  ms }` (orange stays the default) and builds its text without innerHTML. New table **MillionPixelPaintLog**: one row per coat of paint, written
  in the same transaction as the paint: who (id + username at that moment), pixel x/y, layer, colour, the colour it covered, tickets spent and
  when (UTC). Two triggers refuse any UPDATE or DELETE, so the history can always rebuild the board. Old coats from `MillionPixelHistory` are
  copied in once (`from_history = 1`, marker `v3611-paint-log-from-history`). User id 1 reads it at `GET /api/million-pixel/admin/paint-log`
  (`?x=&y=` for one pixel's coats, otherwise the newest 200, `?before=` for older).
- **B. Product close-up** (`MainUhubFeatureV001ForProductDetailModal.tsx`): the long Payment Method bar is replaced by a **Checkout** button. Title on
  top, picture in the middle, and under the picture one row: the description up to the halfway mark (4 lines; "Read more" only when the text is
  longer, "Show less" closes it; nothing when there is no description), then Add to cart, then Checkout, then the price. Checkout puts the item
  in the Main Cart (without adding a second one if it is already there: `ensure: true` in `/api/products/cart/add`) and opens the side panel
  (`checkoutNow` in `lib/internal-cart.ts`). Contact Seller is unchanged.
- **C. TheGardenBux** (`features/gardenbux/GardenBuxModal.tsx`, `server/gardenbux.ts`): the window is now drawn into `uhubPortalRoot()` over the
  whole screen and its X is bigger (40px, green with a yellow ring), so it is always in view top right. The poster sees **Edit** on their own
  post: the description (up to 500 characters, now shown below the pictures), the order of the pictures/videos (arrows), Save, Cancel and
  **Delete post** (into DeletedContent; Black tickets it already won stay). "Edited" shows in light grey bottom right only once a post was really
  changed (`GardenBuxPosts.edited_at`; saving with no change does not set it). **Comments** like the MemeBox: everyone who may use TheGardenBux
  reads and writes them (500 characters, 60 an hour), votes 👍/👎 (−5 hides like everywhere), and deletes their own (user id 1 any); tables
  `GardenBuxComments` + `GardenBuxCommentVotes`, soft-delete kind `gardenbuxcomment`, and a removed post keeps its comments in its DeletedContent
  copy. Routes: `POST /api/gardenbux/posts/:id/edit`, `POST /api/gardenbux/posts/:id/delete`, `GET|POST /api/gardenbux/posts/:id/comments`,
  `POST /api/gardenbux/comments/:id/vote`, `POST /api/gardenbux/comments/:id/delete`.
- **D. Admin tools moved to the Admin Hub** (`features/gardenbux/GardenBuxAdminPanel.tsx`, `AdminHub.tsx`): Admin Hub → Members + reports →
  **🐝 TheGardenBux** (user id 1). Tab "All posts (newest first)" lists every post, 20 at a time with Load older, with its pictures/videos, score,
  votes, tickets and comments, and +10, Remove, Ban, PermaBan; tabs Reports (Handled), Bans and Log (Undo). New route
  `GET /api/gardenbux/admin/posts?before=`. The bee window has no admin buttons any more. The −10 and report umiMails now point to the Admin Hub.
  adminHelp page `gardenbux-admin`.
- **E. Everything checks out in the side panel; the panel is blue** (`features/hub/carousels.tsx`, `server/products.ts`, `CheckoutPanel.tsx`,
  `index.css`): a right-side carousel item for sale (its button shows a price) now puts itself in the cart and opens the side panel from both its
  title and its price, instead of opening its website in a new tab. A carousel item whose link is a uminion.com product page now finds its SKU
  by that page (`skuForCarouselWebsite`: `?add-to-cart=` SKU or WooCommerce id, else the product page address matched to the catalog copy), so the
  panel can sell it; carts that already hold such an item get the SKU filled in when the cart is read. The stores window and members' items
  already used the close-up, which now has Checkout. The panel's grey, orange and yellow are replaced by the calm blues of the "You're offline"
  page (#1f5f82 → #0f3550 background, #2f6f94 lines, #0b2a40 boxes, #2477a6 Checkout button; the chosen shipping dot is a soft yellow).
- **F. "Choose files"** in TheGardenBux: the browser's grey file box is hidden; a green "Choose files" button opens it and the chosen file names
  show next to it. The caption box border is green (it went orange-red when typing).
- **G. Thank-you screen**: in the centre of the panel, green "Thank-YOU, for supporting our Union!", then "Your PixelTickets are added as soon as the
  payment is confirmed! A receipt is on its way to your UmiMail." For other things it names them ("Your Poster- UnionLegal#23 (2026) is added …",
  two names, or "Your 3 items are added …").
- **Tests:** new `tests/ittybitty-22044.test.mjs` (real server on throwaway databases, deleted at the end: paint log rows + both triggers + user-1
  route; edit/reorder/"Edited"/500 limit/comments/votes/own delete/admin list newest first and refused for others; carousel SKU from a product page
  and `ensure` keeping the quantity; source checks for A–G; the thank-you wording). Updated (old lines struck out): `checkout-panel-22043`
  (close-up order), `gardenbux-22041` (admin buttons now in the admin panel), `million-pixel-22042` (bigger X).
- **Not checked in a real browser** (no browser here): the toast, the close-up row on a phone, the blue panel and its done screen, the
  TheGardenBux Edit/comments/X on a phone, and a real payment from a carousel item.
- **Commit:** "v3.6.11 ittybittylittlePatchhh" (Salem's title and go-ahead).
- **Undo:** `git revert` the commit and rebuild both. The new tables are harmless if left (MillionPixelPaintLog refuses deletes by design: to
  drop it, `DROP TRIGGER MillionPixelPaintLog_no_delete; DROP TABLE MillionPixelPaintLog;`). Smaller: put the struck-out lines back in
  `GardenBuxModal.tsx` for the admin buttons, or in `CheckoutPanel.tsx` for the old colours and text.

### 22.045 v3.6.12 laaaaastPotentialPatch: the seller under the close-up's title, +cart next to every far-right eye button

Salem, 2026-12-18, two pictures (the close-up of "Poster- The North American Hosts -WorldCupSpecial Collective"; the far-right UnionSAM#20
Union Store list and the Users' Stores tiles, each with a white eye button).

- **A. Who sells it**: under the close-up's title, right-aligned, "-<username>" for a member's product (the username as stored, with its "u")
  or "-UnionStore" for the main store, stores 01–30 and the Union's carousel items. Most lists already carry the name (`creator_username`,
  `seller_username`, `store_owner_username`, the cart's `seller_name`); when one doesn't, the close-up asks the new public
  `GET /api/products/<id>/seller` once (answer `{ seller, union }`, names only; a product in the Trash or unknown = 404) and remembers it for
  the visit (`useSellerName` in `MainUhubFeatureV001ForProductDetailModal.tsx`).
- **B. +cart button**: a small white plus-and-cart button (`features/store/QuickAddToCartButton.tsx`) just LEFT of the eye button on every far-right
  Union Store row and every Users' Stores tile, the same 28 px box as the eye (`.uhub-store-quick-add` only trims its padding so both icons fit).
  One press adds that item to the Main Cart (`addToMainCart`, the same as the close-up's Add to cart; logged-out visitors get the log-in screen);
  it never opens the close-up. On the tiles the eye stays at the bottom-right corner and the +cart sits right next to it (`right-8`).
- **Tests:** new `tests/last-potential-22045.test.mjs` (real server on throwaway databases, deleted at the end: the seller route for the main
  store, a store 01–30 product, a member's product, the Trash and a bad id; source checks for the seller line and both +cart placements).
- **Not checked in a real browser** (no browser here): the seller line on a phone, and the +cart next to the eye on the list and on the tiles
  (that nothing else moved, and that a press adds to the cart without opening the close-up).
- **Commit:** "v3.6.12 laaaaastPotentialPatch" (Salem's title and go-ahead).
- **Undo:** `git revert` the commit and rebuild both. Smaller: delete the two `<QuickAddToCartButton …/>` lines in
  `MainUhubFeatureV001ForMyProfileModal.tsx`, or the `data-product-detail-seller` line in the close-up; the seller route is harmless if left.

### 22.046 v3.6.13 teeeeenyTiiiinyLastOneProbablyPatch: close-up row lined up with the picture, whole-cart Checkout, picture comments, README section 23

Salem, 2026-12-19.

- **A. Product close-up**: Salem's picture showed Add to cart, Checkout and the price "almost like they were thrown in there". The picture and
  the buy row now share ONE column (`data-product-detail-column`, `sm:w-2/3`), so the row starts and ends exactly where the picture's box does:
  Add to cart at its bottom-left (one line below it), Checkout right next to Add to cart, the price at its bottom-right (`ml-auto`). The row
  never wraps (`flex-nowrap`); on a phone the buttons are a little smaller (h-10, text-xl price) so it still fits on one line. The labels are
  always "Add to cart" and "Checkout" (logged out, pressing either opens the log-in screen; the tooltip says so). The description moved under
  that line, as wide as the picture ("Read more" only when it is long); no description = nothing shown.
- **Checkout on a close-up pays for the whole cart** (Salem's answer: "When an item gets added to cart? Its added to cart. When they click
  checkout? All items in their cart; are being checked out; unless they remove an item"). This was already how it worked (`checkoutNow` adds the
  item once, then `openCheckout()` with no quick buy = the whole Main Cart); the code comments and the tooltip now say so.
- **TheGardenBux comments with a picture** (Salem: "comments and pictures (jpgs pngs jpegs and whatever apple and android upload as default
  pics) are fine. Make sure they're sanitized."): each comment may carry one picture: JPG, PNG, WebP, or a phone's own HEIC/HEIF (iPhones save
  HEIC; Android saves JPG, some HEIF). Text, a picture, or both.
  - Browser: a green "Picture" button next to Post (`data-gardenbux-comment-add-picture`), the chosen file's name with an X to remove it; with a
    picture the comment is sent as a form (`body` + `picture`), without one as before (JSON). The picture shows under the comment (the small
    WebP copy; a tap opens the original, like a post's pictures).
  - Server: `POST /api/gardenbux/posts/:id/comments` reads the one `picture` field (site-wide express-fileupload, signed-in only, temp files),
    refuses two, and stores it through `safe-picture.ts` with `PHONE_PICTURE_EXTENSIONS` (15 MB). New in `safe-picture.ts`: a `.heic`/`.heif`
    file must really start like HEIF (its `ftyp` box brand), is turned into a JPG by **heic-convert** (new dependency, ISC licence; sharp's own
    build can't read iPhone HEIC), and then goes through the same clean-up as every picture (sharp reads it and writes it out again, dropping
    camera data and GPS position; the name is made by the server). Stored in `uploads/gardenbux-comments/`, new column
    `GardenBuxComments.picture_url` (start-up step in `init-sweep-batches.cjs`). The text is cleaned as before (control characters out, 500
    characters, shown as text, never as HTML). Added to `tests/upload-inventory.test.mjs`.
- **README section 23** (below): three step-by-step guides for future coders and AI agents: the checkout inside the side panel, how a bought item
  reaches the buyer's inventory, and the whole money path from the buyer to UnionWallet to the seller.
- **Tests:** new `tests/teeny-tiny-22046.test.mjs` (real server on throwaway databases, deleted at the end: text + PNG comment with its hidden
  picture data dropped, an iPhone HEIC comment stored as a 48 × 32 JPG, refused: a fake PNG, a fake HEIC, a broken HEIC, an SVG, two pictures,
  an empty comment, with nothing saved or left behind; text-only JSON comments unchanged; source checks for the lined-up row, the whole-cart
  Checkout and the Picture button). Fixture `tests/fixtures/phone-picture-22046.heic` (a tiny made-up HEIC). Updated, old lines struck out:
  `checkout-panel-22043`, `ittybitty-22044`, `product-images`.
- **Not checked in a real browser** (no browser here): the close-up row on a phone and a computer, and a comment with a picture straight from an
  iPhone and an Android phone.
- **Commit:** "v3.6.13 teeeeenyTiiiinyLastOneProbablyPatch" (Salem's title and go-ahead).
- **Undo:** `git revert` the commit, rebuild both, and `npm ci` in `uhub-api` (takes heic-convert out again). The new column is harmless if left.
  Smaller: put the struck-out block back in `MainUhubFeatureV001ForProductDetailModal.tsx` for the old row.

### 22.047 SellerAccount + Withdraw, close-up description, Million-Pixel Option 2, Log Out, apps guide (v3.6.14 okayOkayOkayOneeeeMoreeee)

Salem, 2026-12-19, in order: "if i send a seller their $100, that their SellerAccount info would show it got $100 approved to cash out. (And
however much, before shipped, would be: "Bought&NotYetShipped" …) Once their money is in their SellerAccount? They should be able to click
withdraw …"; "withdraw requests should not come to me first. I already approved the money going to the sellerAccount when i approve pictures.
Thats the check."; "$100.00 is the smallest widthdrawl / Limit of 1 a week …"; "Remove venmo and cashapp then. … I dont like venmo and
cashapp."; then A–G: description beside the close-up's picture, Million-Pixel Option 1 / Option 2, Log Out goes to Broadcasts, the apps guide,
"no send by hand. Just area that says stripe connect and await for it", crypto commented out but ready, "have it come out of the sellers
withdrawl. Never have the union pay anything without my permission."

- **SellerAccount** (top of Home → My Store → Sales Section, `features/store/SellerAccountPanel.tsx`, `GET /api/store/seller-account`):
  Bought&NotYetShipped · Shipped, waiting for approval · **Approved to cash out** · On its way · Paid out. **Bought&NotYetShipped and Shipped,
  waiting for approval now come from the ledger** (Salem E): each sale counts only as far as `WalletLedger` `union_held` rows for that sale
  (`escrow_id`) really hold the buyer's payment, as the seller's 97% of it; `held_in_union_wallet_cents` is the buyers' whole payments for both.
  "Approved to cash out" = the seller's `seller` ledger account (the lower of the sales and the ledger) minus withdrawals on their way.
- **Withdraw** (`server/store/withdrawals.ts`, `POST /api/store/seller-account/withdraw`): $100.00 or more (`MIN_WITHDRAW_CENTS`), once a week per
  seller (`WITHDRAWALS_PER_WEEK`; cancelled / returned ones don't count), to a **bank account or debit card through Stripe Connect**. Held at once,
  one press = one withdrawal (`request_key`), logged first, oldest released sale paid first (`SellerEscrow.paid_out_cents`,
  `SellerWithdrawalAllocations`), ledger `seller` → `paid_to_seller`, `moneyCheck()` still true. **It is OFF until Stripe Connect is set up**
  (Salem E): `WITHDRAW_READY.stripeConnect = false` refuses every withdrawal with "Withdrawals open once The unionHouse finishes connecting
  Stripe…", and the seller's screen shows a "Withdraw with Stripe Connect" box with the Withdraw button disabled (code comment: "make withdrawl
  button undisabled when this part is ready"). Nothing is sent by hand: the "Mark sent" / "Return to seller" buttons and their routes are switched
  off (Stripe's webhook will call `completeWithdrawal` / `returnWithdrawal`). Stripe's fees come out of the seller's amount (`fee_cents`, Salem G).
  Venmo, Cash App and the PayPal Payouts code from the first draft are gone.
- **Crypto (Tether)** is **ready but commented out and off** (Salem F): `server/store/crypto-options.ts` (Tether on Tron / Ethereum, address
  format + checksum checks, its own Keccak-256) stays and is tested; every line that would use it is commented out and marked `CRYPTO` in
  `withdrawals.ts`, `SellerAccountPanel.tsx`, `site-settings.ts`, `lib/site-settings.ts` and `SiteSettingsPanel.tsx`. README 23.4 says how it
  would work and what to put back. adminHelp page `withdraw-crypto-switch` explains it.
- **A. Product close-up:** the description sits BESIDE the picture, in the empty space on its right, right under the "-<seller>" line
  (`data-product-detail-description-side`, up to 16 lines before Read more); on a phone it goes under the buy row.
- **B. Million-Pixel#23:** "Buy PixelTickets (pay right here):" → "Option 1: Get PixelTickets to paint the MillionPixelBoard:" (tiles unchanged),
  then a new category **Option 2** with Salem's words and the real bright green bee button: it presses button 14 through the hub's
  `activateCustomButton()` (new `features/custom-buttons/press-button-event.ts`, only button 1:14 allowed), so it opens TheGardenBux exactly like
  the grid; logged out → "Please log in to share in TheGardenBux and earn free PixelTickets." The paragraph after the bee starts on its own line.
  Option 2 shows for visitors too (Option 1 only shows to members, as before).
- **C. Log Out** now does what the Broadcast button does (UnionNews#14, front section) as a visitor; Settings and Friends are never drawn while
  logged out. The account isn't touched: a member signed up for UmiMatch stays signed up and sees their matches after logging back in.
- **D.** New README section 24: the Android and iPhone apps, step by step.
- **Schema** (`init-sweep-batches.cjs`): `SellerEscrow.paid_out_cents`; `SellerWithdrawals` (method `bank` / `card` / `crypto`, `crypto_asset`,
  `crypto_network`, `crypto_address`, `fee_cents`; states `queued` / `sending` / `sent` / `returned` / `cancelled`); `SellerWithdrawalAllocations`.
- **Tests:** `tests/seller-withdraw-22047.test.mjs` (real server: numbers from the ledger, an unsettled sale not counted, Withdraw refused until
  Stripe, Venmo / Cash App / PayPal / crypto refused, no hand-send routes; a separate process switches Stripe Connect on and checks $100, once a
  week, held, one press = one, cancel / return free the week, two racing withdrawals, oldest sale first, ledger moved, `moneyCheck()` true,
  logged first; crypto address checks; screen and Option 2 / Log Out / close-up source checks). Updated: `admin-help-22034`, `checkout-panel-22043`,
  `teeny-tiny-22046` (the description moved beside the picture).
- **Round 4: unionDollars, and the seller pays every cost** (Salem, 2026-12-19: "Lets have the money then appear as a useable inventory item known
  as: "unionDollars"…"; "Its sellers responsibility to cover." "The 3% to union goes last." "If theyre in the negative they gotta pay it off with
  roundedDown pixelTickets' worth amount… Its not automatic and log every unionDollar…"; "Make sure the stripe is connected has a comment to
  connect to unionDollars"). Full guide: 23.5 (money path) and 23.6 (unionDollars).
  - **Split** (`server/store/seller-split.ts`, used by `orders.ts` `saleSplitOf`): sales tax and the line's share of Stripe's card fee come off
    first, seller gets 97% of what is left (rounded down), the Union's 3% is what remains. Stripe's real fee comes from WooCommerce
    (`inc/uminion-store-bridge.php` now sends `stripe_fee` = order meta `_stripe_fee`; not a protected file); unknown → 2.9% + 30¢ estimate,
    replaced by the real fee while the sale is held (`refreshHeldSplits`). New ledger accounts `sales_tax`, `card_fee`, `seller_debt`.
  - **unionDollars** = the seller's `seller` ledger account (`server/store/union-dollars.ts`): shown as "$X unionDollars" in Home → My Inventory,
    the SellerAccount box "Approved: unionDollars" and `GET /api/uniondollars`. Paper copy `UnionDollarLog` (append-only by triggers, written in
    the same transaction as every `seller` ledger row via `logUnionDollars` / `ledgerRow` in `wallet.ts`; `moneyCheck()` checks it matches).
  - **Spend on PixelTickets**: Million-Pixel Option 1 ~~"Pay with: Card / unionDollars"~~ (22.049: asked on the click) → `POST /api/uniondollars/pixeltickets`.
  - **Owing**: a denied / refunded sale's card fee is the seller's (`seller_debt`); while owing, new items, restores, cart adds of their items and
    Withdraw are refused. Pay off by hand: `POST /api/store/seller-account/pay-debt` with unionDollars (rounded down to whole dollars) or
    PixelTickets ($2 packs, through the quick-buy checkout; `SellerDebtPayoffs`). ~~Rounded down, the rounded-off cents written off; the tickets
    are the payment~~ (22.048: rounded UP with a roundingUpPenaltyFee; the tickets go into the inventory too).
  - **Withdraw** pays out from unionDollars only; "CONNECT TO unionDollars" comments in `withdrawals.ts` and `SellerAccountPanel.tsx`; 23.6 has
    the step-by-step joining guide. Buying members' items with unionDollars is not built (Salem 22.049: PixelTickets only for now; 23.6 "Connecting unionDollars to anything else later").
  - User id 1 can read anyone's log: `GET /api/store/admin/uniondollars/<userId>`. Privacy page: new section "Selling, unionDollars and fees".
  - **Schema:** `StoreOrders.card_fee_cents`; `SellerEscrow.tax_cents`, `card_fee_cents`, `card_fee_source`; tables `UnionDollarLog` (+ triggers
    `UnionDollarLog_no_update` / `_no_delete`, opening rows for any existing balance) and `SellerDebtPayoffs`.
  - **Tests:** new `tests/union-dollars-22047.test.mjs` (the scenarios in Salem's read-back: $100 sale, small sale with the fee estimate, sale
    with tax, denied sale → owing → paused → payoff with rounding, PixelTickets with unionDollars, log matches the ledger, log rows can't be edited).
  - **Undo round 4:** in `orders.ts` put back the struck-out `SELLER_SHARE` split line (97% of gross); remove the `ledgerRow` / `logUnionDollars`
    calls and the `sales_tax` / `card_fee` / `seller_debt` targets in `wallet.ts`; remove the four unionDollars routes in `store/routes.ts`, the
    `debtOf` checks in `products.ts` and `withdrawals.ts`, and the unionDollars toggle in `MillionPixelView.tsx`. The new columns and tables are
    harmless if left (the log's triggers only stop edits).
- **Not checked in a real browser** (none here).
- **Undo:** remove the `<SellerAccountPanel />` line in `SalesSection.tsx` and the withdrawals routes in `store/routes.ts`; put back the
  struck-out per-sale payout buttons. A, B, C: put back the struck-out lines in the close-up, `MillionPixelView.tsx` and the hub (the Log Out
  effect and the two `if (!user)` lines). The new column and tables are harmless if left.

### 22.048 Copies of every store umiMail, clearer money words, debts round up, payoff tickets into the inventory (v3.6.14 okayOkayOkayOneeeeMoreeee)

Salem, 2026-12-19, after the $100 walk-through: "Sounds good" to fixing the screen and umiMail words; "Lets make sure the database that tracks
these logs also tracks any umiMails we sent to these individuals more specifically like their receipts from purchases made. So that way we can
double check if we sent them the right tax percentage or wrong numbers or so; just by checking in the database what their emailed receipt
contents said."; then "debts should be rounded up with a roondingUpPenaltyFee being the reason for rounding up when going to debt. The rounding
up being to reach wholeNumber." and payoff PixelTickets into the seller's inventory: "of course."

- **Copies of store umiMails** (`server/store/store-mail.ts`, table `StoreMailRecords`): every store file now imports `sendSystemNotice` from
  `store-mail.ts`, which sends the umiMail exactly as before and keeps one row per person: `kind` (receipt, sale, paid, shipped, approved,
  denied, refund, refund-part, payment-failed, pixeltickets, ship-reminder, ship-late, debt-payoff, withdrawal, withdrawal-sent, …), the subject
  and text as the umiMail holds them, `wc_order_id` / `escrow_id` / `withdrawal_id` / `payoff_id`, and `amounts_json` (the numbers it was
  built from; a receipt keeps total, items, shipping, tax, "tax_percent_of_items_and_shipping" and every line with its own tax). Append-only
  (triggers), kept 27 years. Read it in uhub-sqlite-web, or `GET /api/store/admin/mail-records?user=&order=&sale=` (user id 1 only).
- **Words:** Admin Hub → Store → Seller payouts shows "Sale = tax + card fee + seller (97%, unionDollars) + UnionWallet (3%)"; the Release box
  lists tax and card fee; a released sale reads "Released: in the seller's unionDollars"; the "Paid", "Shipped", "Approved", "Not approved" and
  "Refund" umiMails show the tax, card fee, 97% and 3% and say unionDollars; a refund or denial tells the seller the card fee they owe.
  adminHelp `store-payouts` updated (no more "send the money yourself").
- **Debts round UP** (`roundUpDollars`, `ticketsFor`, `PENALTY_NAME = 'roundingUpPenaltyFee'` in `union-dollars.ts`): unionDollars payoff =
  next whole dollar; PixelTickets payoff = whole $2 packs. The extra goes to `union` with the reason roundingUpPenaltyFee
  (`SellerDebtPayoffs.rounding_penalty_cents`). The Union no longer writes anything off.
- **Payoff PixelTickets go into the seller's inventory** (`orders.ts` no longer skips crediting them).
- An order that comes through with no total still pays the card fee (`saleSplitOf` treats the line as the order).
- Privacy page and the Terms text to paste (23.6) updated. README 23.5 / 23.6 updated.
- **Tests:** `union-dollars-22047` (round up: $2.33 → $3.00 with 67¢ fee, $2.14 → 2 packs with $1.86 fee, tickets in the inventory, receipt and
  payoff copies kept word for word, copies can't be edited or deleted, no store file skips `store-mail.ts`), `v306-store-flow` (split with
  tax + estimated fee; sale / shipped / approved / receipt copies match what was sent; only user id 1 reads them).
- **Not checked in a real browser** (none here).
- **Undo:** put back the struck-out `import { sendSystemNotice } from '../umimail.js'` lines in `store/orders.ts`, `routes.ts`,
  `union-dollars.ts`, `withdrawals.ts` (the table can stay); put back the struck-out `roundDownDollars` / write-off lines and the `continue`
  in `orders.ts`'s PixelTickets payoff branch; put back the struck-out words.

### 22.049 unionDollars for PixelTickets only, asked on the click (v3.6.15 ONEMOREEEE)

Salem, 2026-12-19: "Users can only use unionDollars for pixelTickets for now. When they click em; they get asked if they wanna use unionDollars
(if they have enough in their inventory to even be asked. If they dont have enough for that pixelTicket; it defaults to checkout of sidebar)";
"We'll build pay with uniondollars for anything else another time. Just make sure readme explains how to create such connections"; mixing with
a card and Union Store items: "nope. Not yet."; the payment method and its functions.php line: "add it as a comment inside the readme".

- **Million-Pixel#23 → Option 1** (`MillionPixelView.tsx`): the "Pay with: Card / unionDollars" switch is gone. Clicking a pack whose price the
  member's unionDollars cover asks "Use $X of your unionDollars for …? OK = pay with unionDollars, Cancel = pay by card instead". Not enough
  unionDollars (or logged out) → no question, straight to the side-panel checkout, as before. A line above the packs says how many
  unionDollars they have. The server is unchanged: PixelTickets are still the only thing unionDollars can buy.
- **README 23.6** "Connecting unionDollars to anything else later": the rules, the WooCommerce payment method step by step, the one
  `functions.php` line as a comment (not added to `functions.php`; it's protected), refunds, mixing with a card, tests.
- **Tests:** `union-dollars-22047` checks the click question, the fallback to the side panel and that no switch is left.
- **Undo:** put back the struck-out switch and `payWith` lines in `MillionPixelView.tsx`.

### 22.050 Share buttons (product close-up, Million-Pixel) and the first 1,000 members' welcome PixelTickets (miniSharePatch)

Salem, 2026-12-20: "Add each close up product, UNDERNEATH the x at the top right that closes the close up product modal, there should be a share
button. That way i can share individual products to ppl. And when they click that share link; it brings em up to the close up product."; "Lets
make sure undenewth the layer "10" button, inside millionpixels, that theres also a share button that brings folks to millionPixel."; "Lets also
give first 1,000ppl who signup to our website uminion, to also be given 3 blacktickets each. With a umiMail that goes out to them "Welcome To The
Uminion Union! You have been given 3BlackTickets to use on the MillionPixelBoard as a "WelcomeWelcome!""; "At the end of that umiMail message,
after the last sentence, there should be a button that when clicked, clicks the millionpixelButton so they are brought to the millionpixelboard".

- **Product close-up Share** (`MainUhubFeatureV001ForProductDetailModal.tsx`, `data-product-detail-share`): a small Share button right under the X
  at the top right. On a phone it opens the phone's own share sheet; elsewhere it copies the link ("Link copied…"). The link is the site's address +
  `?uhubproduct=<product id>` (or `?uhubproduct=c<id>` for a header/footer carousel item), for example `https://www.uminion.com/?uhubproduct=123`.
  **Never `?product=`**: WordPress/WooCommerce owns that one and would open its own product page instead. Opening the link: `App.tsx` reads it,
  opens the uHub and cleans the address bar; the hub asks the new public route `GET /api/products/shared/<key>` (`products.ts`: the close-up's
  fields + seller name; never a trashed product; carousel page pictures are not products) and opens that close-up. A product that is gone shows
  "That product is no longer for sale." Helper: `includes/uhub/src/lib/product-share.ts`.
- **Million-Pixel Share** (`MillionPixelView.tsx`, `data-pixel-share`): right under the layer "10" button. Its link is `/?uhubopen=millionpixel`:
  the uHub opens on Million-Pixel#23 exactly like the palm-tree button, and only when Million-Pixel is open to that visitor (otherwise "Million-Pixel
  opens to everyone soon.").
- **Welcome gift** (`uhub-api/server/welcome-gift.ts`, table `WelcomeGifts`): the **first 1,000 accounts ever made, in sign-up order (user id
  order), including the accounts that existed before this patch**, get 3 Black PixelTickets once. An account's place = how many accounts have an
  id at or below its own; a deleted account keeps its place but gets nothing. New accounts get it right after sign-up (`auth.ts`); accounts that
  existed before get it when the API starts (`index.ts`), once. Ledger ref `welcome:first1000:<id>`, source `welcome`; `inventory.ts` refuses that
  ref unless the same transaction holds the member's WelcomeGifts row (exactly 3). Traffic page 20 lists the source and its Ticket check checks
  every welcome row. Numbers: `WELCOME_GIFT_PLACES` / `WELCOME_GIFT_TICKETS`. The old first-300 gift stays taken back (Quest 153 is marked done
  this way). The Million-Pixel board itself still opens only by user id 1's switch; the tickets wait in their inventory until then.
- **Welcome umiMail:** subject "Welcome To The Uminion Union!", body exactly Salem's sentence, saved, link `/?uhubopen=millionpixel`. The umiMail
  screen (`UmiMailPanel.tsx`) shows that link as a yellow "Go to the MillionPixelBoard" button after the last sentence; it opens Million-Pixel#23
  in the open uHub like the palm-tree button (`OPEN_PLACE_EVENT`), without reloading.
- **Tests:** `tests/product-share-22050.test.mjs` (real server: shared product route for member / Union / carousel / trashed / bad keys; 1,002
  accounts: the first 1,000 minus a deleted one get 3 tickets + the exact umiMail, #1,001 nothing, never twice, a made-up welcome ref refused;
  source checks for both Share buttons, the umiMail button and the sign-up hook).
- **Not checked in a real browser** (none here).
- **Undo:** remove the Share buttons (`data-product-detail-share`, `data-pixel-share`), the two `useEffect`s in `App.tsx` and the hub's
  shared-product / open-place steps; remove the `void giveWelcomeGift(...)` line in `auth.ts` and the start-up line in `index.ts` (already-given
  tickets stay, as they are in the ledger); the `/shared/:key` route can stay.

### 22.051 Upload sizes: 2 GB per file for members on MemeBox and TheGardenBux, no size cap for uSalem (user id 3) on MemeBox (2026-12-20)

Salem: "Lets also make it so users when they upload to memebox or gardenbux that limit is 2gb. But when user id 3 Salem does it (was it user id 3,
the uSalem individual) should get unlimited gb for memebox uploads".

- **uSalem is user id 3** (`UNLIMITED_MEME_USER_ID = 3` in `meme-upload.ts`; the 22.040 ticket step also checks id 3 = uSalem / Salem).
- **What was already true:** members' videos could be 2 GB each on both (13.059, `MAX_MEMBER_VIDEO_SIZE`), pictures 15 MB each.
- **What changed:**
  - `meme-upload.ts`: user 3's MemeBox limit `MAX_MEME_FILE_SIZE` was 50 GB, now `Infinity` (no cap; still no file-count limit). The "too big"
    answer now says "Each file can be up to 2 GB." (`sizeWords`) instead of a byte count. `memes.ts` no longer says "50GB".
  - `apache-uminion-security.conf`: **TheGardenBux posts were held to 64 MB by Apache**, so its 2 GB videos could never arrive. `/api/gardenbux/posts`
    joins the MemeBox and UnionRadio upload addresses that have no Apache limit (uhub-api checks the size itself). Needs the WordPress image rebuilt
    (the normal deploy does it).
  - Browser: MemeBox and TheGardenBux now refuse a too-big file the moment it is picked ("Each file can be up to 2 GB." / "Pictures can be up to
    15 MB."), instead of sending it and failing at the end. User 3 has no size check on MemeBox.
- **Kept as is:** pictures (JPG, PNG, GIF) stay at 15 MB for everyone, user 3 included, because every picture is re-saved and a huge one would
  stall the server. TheGardenBux stays 2 GB for user 3 too (unlimited was asked for MemeBox only).
- **What still limits a very big upload (outside this code):**
  - **nginx on the VPS** (`/etc/nginx/sites-available/uminion`, not in this repository): `client_max_body_size` must be at least 2G (or `0` for
    no limit, needed for uSalem's unlimited uploads), and `proxy_read_timeout` / `proxy_send_timeout` long enough for a big file (for example
    3600s). `proxy_request_buffering off` stops nginx from saving the whole file to its own disk first. Only Salem can check these on the server.
  - **Disk space:** an upload is written to the container's temporary folder first, then moved into the data volume (briefly using the space
    twice when they are on different disks). With no cap, the VPS disk is the only limit for uSalem.
  - **Time:** an upload that stops sending for 60 seconds is cut off (`req.setTimeout(60000)`); Express itself has no time limit
    (`requestTimeout = 0`), Apache's `ProxyTimeout` is 24 hours. MOV files are rewrapped as MP4 after arriving, which takes longer for big files.
- **Tests:** `tests/upload-limits-22051.test.mjs` (id 3, the limits, Apache line, browser checks, a real upload past a small limit refused with the
  new words and temp folder cleaned, an uncapped reader takes a big file); `meme-media.test.mjs` picker test now checks 2 GB / 15 MB / user 3;
  `v306-infrastructure.test.mjs` Apache line updated.
- **Not checked in a real browser** (none here), and no real 2 GB file was sent.
- **Undo:** set `MAX_MEME_FILE_SIZE` back to `50 * 1024 * 1024 * 1024` (and the "50GB" check in `memes.ts`); remove `gardenbux/posts|` from the
  `LocationMatch` line in `apache-uminion-security.conf` and the test line; remove the size checks in `TheMemeBoxImplementation001.jsx`
  (`MAX_FILE_SIZE` / `MAX_PICTURE_SIZE`) and `GardenBuxModal.tsx` (`gardenBuxTooBig`); rebuild `dist/`.

### 22.052 Share button on every MemeBox and TheGardenBux post; the link opens that exact post (2026-12-20)

Salem: "Lets make sure all the individual memebox posts and gardenbux posts also have their own share buttons in the very bottom right of
their posts. So this way if someone wants to share with someone a share link from one of them, if someone clicks that share link; it takes
em directly to that memebox post or gardenbux post not some random one".

- **The button:** "Share" at the very bottom right of every post, in all six MemeBoxes and in TheGardenBux (next to "Edited" when a post was
  edited). Like the product close-up's Share (22.050): the phone's share sheet, otherwise the link is copied ("Link copied…").
  `includes/uhub/src/lib/post-share.ts`. The sample posts shown when there are no posts have no Share.
- **The links:** `https://www.uminion.com/?uhubmeme=<post id>` and `?uhubgarden=<post id>` (`App.tsx` reads them, opens the uHub, cleans the address).
  - **MemeBox:** the hub shows UnionNews#14; the first MemeBox asks `GET /api/memes/posts/shared/<id>` (public, like the feeds) and starts on that
    post. It stays on it (no moving on by itself) until the viewer presses Next/Previous or swipes; then the MemeBox works as before.
  - **TheGardenBux:** the hub opens TheGardenBux; it asks `GET /api/gardenbux/posts?first=<id>` and starts on that post, which also stays until the
    viewer moves on.
- **What someone sees:**
  - A **removed or deleted** post: "That MemeBox post was removed." / "That TheGardenBux post was removed.", then the normal posts.
  - A post **hidden by votes** (5 more 👎 than 👍): the usual "Hidden by viewers" box with "Show anyway" / tap to show.
  - **Logged out:** MemeBox posts open for everyone. TheGardenBux needs a login: "Log in to see this TheGardenBux post." and the log-in window;
    right after logging in, TheGardenBux opens on that post.
  - **TheGardenBux not open to them yet** (it opens with the Million-Pixel switch): "TheGardenBux opens to everyone soon."
- **Traffic:** MemeBox clicks count "share"; TheGardenBux counts "share link" ("share" already means posting).
- **Tests:** `tests/post-share-22052.test.mjs` (real server: the shared MemeBox post for visitors and members, 400/404, gone after delete; TheGardenBux
  `?first=` for user id 1, logged out 401, missing/deleted answers null, closed 403; source checks for both buttons, the links and the pinning).
- **Not checked in a real browser** (none here).
- **Undo:** remove the Share rows (`data-meme-share`, `data-gardenbux-share-row`), the `?uhubmeme`/`?uhubgarden` effect in `App.tsx`, the shared-post
  effect in the hub, the shared-post parts of the MemeBox's first load and of GardenBuxModal's `load()`, and `lib/post-share.ts`; the
  `/api/memes/posts/shared/:id` route and the `?first=` answer can stay.

### 22.053 Share on every uHome-Hub chatroom, an X on a shared MemeBox post, and README section 25 (v3.6.16 yesYesYesOneMorePatch, 2026-12-20)

Salem: "lets also make sure the bottom right of each individual chatroom of uHome-Hub (even user created ones from uHub chat 10) has a share
button that leads back to that specific chatroom." Also asked whether a shared post has an X at the top right in matching colours.

- **Chatrooms:** "Share" at the very bottom right of every chat window (`MainUhubFeatureV001ForChatModal.tsx`, under the message box), for the
  room on screen: `?uhubchat=<page>-<room>` (page 1–30, room 1–7; page 10 rooms 1–3) or `?uhubchat=u<id>` for a member-made room (page 10's
  "+ User Created Chatrooms"). The hub opens that page's chat window; the window goes to the room (`openTab`, split out of `handleTabClick`) and,
  for a member room, asks the new `GET /api/chatrooms/:id` (the list shows only the 200 most active rooms). Edge cases in README 25.3.
- **X on a shared MemeBox post:** a green-on-black X at its top right ("Shared with you"); it moves the MemeBox on, like Next. TheGardenBux already
  had its big X top right (22.044). The MemeBox keeps the shared post 10 s after first showing it, in case it is drawn twice.
- **README section 25:** every Share button, its link, what opens, the edge cases and how to add a new one.
- **Tests:** `tests/chat-share-22053.test.mjs` (link patterns, only real rooms; real server for one member room: visitor, maker, banned, 400/404,
  removed; source checks; README 25). `ittybitty-22044.test.mjs` "Edited" check follows its new place beside Share (22.052).
- **Not checked in a real browser** (none here).
- **Undo:** remove `data-chat-share-row`, the shared-chat effect in the chat window and the hub, `?uhubchat` in `App.tsx`, the chat part of
  `lib/post-share.ts`, `data-meme-shared-bar`; the `/api/chatrooms/:id` route can stay.

### 22.054 MemeBox close-up: X at the top right, Random between Prev Post and Next Post, Share emoji at the far right (2026-12-20)

Salem (with a photo of a MemeBox post opened by clicking it): "There shouldnt be the word close just an x and the x button should be in top
right. And between next post and prev post should be a random button. While all the way to far right would be a share button just emoji no word".

- **Why Share was missing there:** 22.052 put Share on the small MemeBox card (bottom right, under the vote buttons). Clicking a post opens its
  close-up (`renderZoomModal` in `TheMemeBoxImplementation001.jsx`), a different view, which had no Share. v3.6.16 is live (merged to `main` in PR #315).
- **The close-up now:** a round ✕ at the top right (no word); bottom row Prev Post · 🎲 Random · Next Post, and the Share emoji (no word) at the far
  right. Random jumps to any other post at random (loads more first when the MemeBox holds only one; never the post on screen).
- **Every way a post opens has Share as an emoji only:** the small card (was "Share" with the word), the close-up, and the favourites close-up
  (far right of its footer). The sample posts shown when there are none have no Share.
- **A shared link** (`?uhubmeme=<id>`) now opens that post's close-up; ~~the "Shared with you" bar with its own X (22.053)~~ is gone. Closing the
  close-up leaves the MemeBox on that post until the viewer moves on.
- **Traffic:** MemeBox clicks count "random".
- **Tests:** `tests/memebox-closeup-22054.test.mjs` (source checks: no "✕ Close", X top right, order Prev · Random · Next · Share, Share without a
  word everywhere, shared link opens the close-up); `chat-share-22053.test.mjs` follows the change.
- **Not checked in a real browser** (none here).
- **Undo:** put the "✕ Close" button back in the close-up's bottom row and remove `data-meme-closeup-x`, `data-meme-random`, `data-meme-closeup-share`,
  `data-meme-favorite-share`, `zoomRandomPost`, `sharePostById`; give the card's Share its word again.

### 22.055 Million-Pixel Option 2 in one tidy line, and the Share under layer 10 fits its column (2026-12-20)

Salem (with a photo of Million-Pixel#23): "I asked you to make this option 2 get free pixel tickets pretty. … this is ugly. Lets remove bold of
Sharing in TheGardenBux here: and after the button, instead of a new line, have the words continue unbolded after the button".

- **Option 2** (`GardenBuxOption` in `features/profile/MillionPixelView.tsx`) is now one paragraph: only "Option 2: Get FREE PixelTickets to paint the
  MillionPixelBoard;" is bold white; "by Sharing in TheGardenBux Here:" is plain, the bee button sits in the line, and "something Green for the Earth, …
  You get free PixelTickets for every +10 upvotes you get." carries straight on after it. The stray quote marks are gone.
- **The bee** always shows TheGardenBux's bright green (`uhub-gardenbux-button`), a little smaller (24 px tall) to sit in the text line. Before, it was
  see-through and dim while TheGardenBux is closed to the viewer, so only the emoji's own orange-brown showed. Pressing it while closed still says so.
- **Share under layer 10** showed only "hare" at the left edge: the icon plus the word "Share" was wider than the layer column and spilled out. It is
  now the icon alone (like the other emoji-only Share buttons), still right under the layer 10 button.
- **Tests:** `tests/million-pixel-option2-22055.test.mjs`; `seller-withdraw-22047.test.mjs` follows the new wording.
- **Not checked in a real browser** (none here).
- **Undo:** put back the two paragraphs (bold heading + bee, then the text) and the dim closed look; give the Share button its word back.

### 22.056 Traffic shows the room left on the server; README section 26 = growing past one server (v3.6.18 minisculeeeePatch, 2026-12-20)

Salem: "Make sure the traffic logs also shares with me how much database room there still is. And that the readme lays out instructions in a
section for how my code can be upgraded for handling different servers, load balancers, database expansions with redundancy and sharding".
(Salem also dropped the separate place for user id 3's MemeBox posts: "it already grows fine".)

- **Room left** (Traffic → page 6 Databases, top card, **user id 1 only**; uA and other Traffic viewers don't see it, the route answers 403):
  free and used space on each disk the site writes to (the data volume with the databases + uploads, and the logs volume when it is a disk of its
  own), how many days the free space lasts at the last 30 days' speed, each SQLite database's size (with its WAL), and each uploads folder's size
  and file count (memes, gardenbux, uniontv, …; counted every 6 hours with the total, never on a page load). MySQL's size stays on the same page.
  `GET /api/monitor/room-left` in `monitor.ts` (`userOneOnly`, `diskGrowth()`, `disksInUse()`, `uploadFolders`); card `RoomLeftCard` in `HealthPages.tsx`.
- **README section 26:** today's layout, then step by step: bigger VPS + real backups, files to object storage, load balancer + more API copies
  (what must leave memory first: Socket.IO, rate limits, caches, timers), the uHub data to PostgreSQL/MySQL, redundancy (replicas, failover,
  Litestream), sharding, and a checklist.
- **Tests:** `tests/room-left-22056.test.mjs` (real server: user id 1 gets disks, databases and uploads folders with real sizes; a top admin who is
  not user id 1 and a visitor are refused; README 26 headings).
- **Not checked in a real browser** (none here).
- **Undo:** remove the route, `RoomLeftCard` and its line in `DatabasesPage`; README 26 can stay.


### 22.057 Ready for the app stores: privacy page matches the code, MemeBox Report button, blocked posters hidden (uncommitted, 2026-12-20)

Salem: "Id like to move towards app creation next. Is everything for privacy policy and app updated? Are we able to start making an android
app and apple app from all this?" The full review (what is ready, what is Salem's, what the stores may refuse) is README **24.5**.

- **Privacy page** (`app-web/privacy-policy.html`) brought up to the code: TheGardenBux posts and picture comments, 2 GB uploads and that pictures
  and videos are re-saved without hidden details (sharp / ffmpeg `-map_metadata -1`), UmiMatch (18+: city + a spot rounded to ~1.7 miles, voice
  notes erased after 7 days; **the old line "Your location is not stored." was wrong for UmiMatch**), PixelTickets records and the Million-Pixel
  paint record (members see colours, not painters), share links, usage counts, reports, error records never hold what you typed, and what a block
  does.
- **MemeBox Report button** (red flag, bottom left of the close-up, logged-in members): opens the same Report window as chat (`ReportDialog`,
  "Also block" ticked). Server: `context: 'meme'` in `/api/friends/report` (`REPORT_CONTEXTS`, friends.ts) finds the poster itself from the post
  and keeps a copy (post number, title, time); Admin Hub → Reports → MemeBox already had a place for it (auto-reports at 10 net 👎).
- **Blocked posters' MemeBox posts are hidden** for the member who blocked them (`hideBlockedAuthors` in memes.ts, viral + user-submitted
  feeds; others and visitors still see them). Apple 1.2 asks for both a report button and blocking.
- **Inside the apps**, the checkout's refusal for PixelTickets now says "PixelTickets aren't sold inside the app yet." (Salem added "yet"; was
  "can be bought on www.uminion.com", which Apple 3.1.1 doesn't allow outside the US).
- **Salem's answers (same day):** the whole site is **18+** (privacy page "Children" rewritten; README 21.021 and 24.2 store notes say 18 and
  over); the **Community rules** (zero tolerance, report + block, reports handled within 24 hours) are in the sign-up box members tick
  (`AuthModal.tsx` `termsText`, "COMMUNITY RULES:>", last updated 12/20/26) and go on the Terms page by hand (24.6 A3); **README 24.6 =
  every step from zero to live in both stores**; store pictures made from the app icon: `apps/uminion-app/resources/store/play-icon-512.png`
  and `play-feature-graphic-1024x500.png`.
- **Tests:** `tests/app-review-22057.test.mjs` (real server: report a meme with block → report row names the poster, poster hidden in the
  blocker's feed only, own post can't be reported, admin sees it under MemeBox; Report button, app wording and privacy page lines).
- **Not checked in a real browser** (none here).
- **Undo:** remove `'meme'` from `REPORT_CONTEXTS` and its branch, `hideBlockedAuthors` and its two calls, the flag button + `reportTarget` in
  the MemeBox, put back the old privacy lines and the old `termsText` from git, and delete `resources/store/`.

### 22.058 v3.7 UpgradingMiniFeature: a real app (phone notifications, the phone's share menu, the camera), switched on by Salem's keys (2026-12-20)

Salem: "Lets also go ahead and upgrade our code to accomodate this ("Just a website" …) so its an app app". Apple refuses apps that only
show a website (guideline 4.2); these are the things only an installed app does.

- **Phone notifications** (`uhub-api/server/push.ts`, no new server dependency): a member's phone buzzes for a umiMail from a member or a
  notice to 20 people or fewer (`umimail-queue.ts`, never site-wide announcements), a message from a friend (`friends.ts`, never the words),
  and a reply to their message in a chat room (`chat.ts` `notifyChatReply`, not across a block). Android goes through Firebase Cloud
  Messaging (HTTP v1, service account), iPhone straight to Apple (APNs, .p8 key, HTTP/2). Tables `PushDevices` (one row per phone that said
  yes; a dead address or signing out removes it; account delete removes all) and `PushPreferences` (three switches, all on by default).
  Routes `/api/push/devices` (POST/DELETE), `/api/push/preferences` (GET/PUT), `/api/push/admin/status` (user id 1). Keys: files in
  `DATA_DIRECTORY/push-keys/` (picked up within a minute) or environment variables; steps in **README 24.7**. Without keys nothing is sent.
- **In the app** (`lib/native-push.ts`): after signing in it asks once; tapping a notification opens umiMail (Settings), the friend's
  messages, or the chat room (`?uhubchat=`); signing out removes this phone first (`useAuth` logout). **Settings → Phone notifications**
  (`PhoneNotificationsPanel.tsx`, app only): three switches + "Turn on for this phone".
- **The phone's share menu** (`nativeShare` in `lib/native-app.ts`, plugin @capacitor/share): every Share button (products, posts, chat rooms,
  Million-Pixel, UnionRadio) uses it inside the app (Android's app view has no web share).
- **Camera** (`components/CameraButtons.tsx`, app only): "Take photo" / "Record video" in the MemeBox upload, TheGardenBux upload, and
  "Take photo" in the Sales Section's shipping photos.
- **App shell** (`apps/uminion-app`): plugins @capacitor/push-notifications + @capacitor/share (synced with `npx cap sync`, Node 24),
  Android `POST_NOTIFICATIONS`, iPhone `App.entitlements` (aps-environment) + `CODE_SIGN_ENTITLEMENTS` + the token hand-off in
  `AppDelegate.swift`, notifications shown while the app is open (`capacitor.config.json` plugins), the Android build writes
  `google-services.json` from the GitHub secret `UMINION_ANDROID_GOOGLE_SERVICES_JSON` (git-ignored). A new app build is needed for these.
- **Privacy page, store forms, review notes** updated (notification address, Firebase/Apple, camera buttons; 24.6 B7, C7).
- **PixelTickets stay out of the apps** for now (Salem: "until its up and then do payment system").
- **Tests:** `tests/push-22058.test.mjs` (a real API with a fake Google and a fake Apple: signatures checked with the public keys, the right
  phone, the right "open" data, no DM words, switches, dead phones forgotten, only the owner removes a phone; keys dropped into
  `push-keys/` switch it on without a restart; the folder is never served; app shell and browser pieces).
- **Not checked on a real phone or in a real browser** (none here); a real notification needs Salem's keys and a new app build.
- **Undo:** remove `app.use(pushRouter)` and the three `notifyPhonesLater` calls (the tables can stay); remove `syncPhonePush` /
  `forgetThisPhone` calls and `<PhoneNotificationsPanel />`, `<CameraButtons />`, the `nativeShare` lines; `npm uninstall
  @capacitor/push-notifications @capacitor/share` in apps/uminion-app and `npx cap sync`; remove the entitlement lines.

### 22.059 v3.07.01 LIVE: desktop mute button back on the avatar's top-left corner

- **What (Salem, with a screenshot; first made 2026-12-17 as "22.037", kept aside while the newer code was pulled, re-applied here as 22.059
  because 22.037 is the Million-Pixel entry):** on a wide desktop screen the mute/unmute button had drifted left, away from the big U avatar,
  into the empty space beside it. It belongs on the avatar's top-left corner, opposite the X. Desktop only; phones unchanged.
- **Why it drifted:** since 13.056 it was placed at `left-2` of the whole top-right section (`MainUhubFeatureV001ForMyProfileSettingsTopRightSection`,
  one fifth of the screen wide). The avatar sits at that section's right end, so the wider the screen, the further apart they were.
- **Fix:** `includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx`: a small `relative` wrapper (`data-avatar-corner-anchor`)
  around the avatar; the button (`data-unmute-corner`, still `!isMobile` only) sits on that wrapper's top-left corner, half outside it
  (`left-0 top-0 -translate-x-1/2`). It stays outside the avatar's own click area, so pressing it never opens Log In / the profile.
  The old line is kept struck out. Rebuilt `includes/uhub/dist/`.
- **Checked (preview on the v3.7 code, headless browser, 2026-12-22):** 2160×1160 and 1366×768: the button's centre is on the avatar's top-left
  corner, left of the X, no phone sound row, pressing it does not open Log In; click answers in 56 / 158 ms, longest freeze 0.27 / 0.38 s.
  390×844 phone: no corner button, the phone sound button still in the account row, longest freeze 0.19 s. No page errors.
- **Commit:** "v3.07.01 LIVE" (Salem's title).
- **Undo:** `git revert` this commit (the button goes back to `absolute left-2 top-0` of the section), then `npm run build` in `includes/uhub`.

### 22.060 The 10,000 buttons, one React file each, in 11 folders (2026-12-22; committed in v3.07.02 miniPatch)

Salem: "i want there to be seperate react file for all 10,000 buttons. Each button should have its own react file. They should be in a folder
called 10,000buttons, and in that folder there should be 11 folders, broken up into button 1-1,000 and then 1,001 to 2,000 then 2,001 to
3,000 and so on ... They should all still work as is; but by doing it this way; we'll have more control over what goes into each individual
button since itd be its own react page".

- **Files:** `includes/uhub/src/features/custom-buttons/10,000buttons/` holds 11 folders: `1-1000`, `1001-2000`, … `9001-10000`, and
  `10001-11000`, which holds buttons 10,001–10,012 (page 715's extra buttons; 10,011 is the Beta Button). One file per button,
  `Button00001.tsx` … `Button10012.tsx` (10,012 files). Its first lines say which page it is on and what it does today. Each folder has a list
  file (`Buttons1to1000.ts` …) and `10,000buttons/README.md` explains how to change one button.
- **Still works as is:** every file returns `defaultButton`, the drawing the shared grid has always made, and presses still run the shared
  rules. The grid (`CustomButtonGrid.tsx`) hands each drawing to its button's file through `OwnButton` (`own-button.tsx`), Friends (1),
  Code (2) and Settings (7) included; a button file may also export `press(ctx, page)` for its own job, which `runCustomButton` asks first,
  after the switched-off rules (none has one yet).
- **Speed:** the files load as 11 small bundles (about 11 KB each over the network), one per folder, only when a page of that folder is on
  screen and the browser is idle; until then the shared drawing shows, so nothing changes or waits. The main bundle grew by about 2 KB.
- **Maker:** `node scripts/make-10000-buttons.cjs` (from `includes/uhub`) writes missing button files and the 11 lists; it never overwrites a
  button file that exists.
- **Tests:** `tests/ten-thousand-buttons-22060.test.mjs` (11 folders, 10,012 files, each in its thousand, every page button has a file,
  sample files return the shared drawing, lists and loaders match, grid and actions go through the files, the script keeps files, one bundle
  per folder in `dist/chunks`).
- **Not checked in a real browser** (none here).
- **Undo:** in `CustomButtonGrid.tsx` remove the `OwnButton` wrappers and `useOwnButtonsFor` (keep `renderSharedButton`'s button), in
  `custom-button-actions.ts` remove the `ownButtonPress` lines, then delete `own-button.tsx`, `10,000buttons/` and the script.

### 22.061 miniPatch: only Through the Union goes to WooCommerce (v3.07.02)

- **What (Salem, 2026-12-23):** "Only when someone clicks through the union payment option; does it get added to woocommerce and goes through
  our whole thing. Thats why we get 3%. The other options of cash website and venmo is not done through us; and therefore does not get the 3%
  nor is it sold through woocommerce." Asked back: SKU required only for Through the Union: "yes". Old member items already in WooCommerce:
  "no; keep as is" (not drafted). Also: "i cant read what i write cause the font is the same color as background" (Add Product description).
- **The rule in code:** `goesThroughUnion()` in `uhub-api/server/store/catalog.ts` = the Union's own stores (main 0, stores 01–30) always, a
  member's item only with `payment_method = 'through_union'`. Browser twin: `sellsThroughUnion()` in `includes/uhub/src/lib/internal-cart.ts`.
  This updates 22.039 ("members' items reach WooCommerce by themselves"): now only their Through-the-Union items do.
- **Server:**
  - `pushProduct` sends nothing for an own-sale item (woo_status `not-union`; one already in WooCommerce stays there untouched).
    `resendFailedPushes` and "Send the rest" (`woo-editor.ts` `makePlan`) skip own-sale items. `pushProductStatus` never RE-publishes one
    (restore), and does nothing for one that never went to WooCommerce. `linkBySku` still links any SKU match (keep as is) and calls an
    unmatched own-sale item `not-union` instead of `missing`; the SKU report leaves them out of "uHub products with no WooCommerce match".
  - `products.ts` POST: a member's Through-the-Union item needs a SKU (400 otherwise, none made up); cash / website / Venmo items need none
    (kept only if given). Union stores still get one made up when blank and are saved as `through_union`. Only the four known payment
    words are saved (`PAYMENT_METHODS`). The push happens only for Through-the-Union items.
  - PATCH: switching a member's item TO Through the Union needs a SKU (given now or already on it). Switching AWAY from Through the Union
    sets its WooCommerce copy to draft (hidden, kept), so it can't be bought through the Union while the seller takes cash. Editing an old
    own-sale item that is already in WooCommerce changes nothing there.
  - `/api/products/cart/add` refuses a member's own-sale item (409, plain words); `/api/products/cart` marks one already in a cart as
    `own_sale`, and the checkout panel and Main Cart say it is paid to the seller directly (the rest still checks out).
- **Browser:**
  - Add Product and Edit Product: "Through the Union" is clickable (was "Coming Soon", disabled) with a one-line note (97% after costs as
    unionDollars, needs a SKU). The SKU box shows under the payment methods only when Through the Union is picked (always for top and
    high-high admins, whose stores are the Union's). A blank SKU is never sent over an existing one.
  - Every `Textarea` (`components/ui/textarea.tsx`) now types in white with a white caret, like `Input` (no Tailwind Preflight = no colour).
  - Product close-up: an own-sale item shows how to pay the seller (cash, their website with a "Seller's website" button that opens their
    link in a new tab, or Venmo / Cash App) and the price, in place of Add to cart and Checkout. Contact Seller stays as before.
  - No cart buttons on own-sale items: the +cart left of the eye, the Users' Stores tiles, the store tiles in the stores window and the
    Everything list.
- **Regional stores 1–30 and the main store:** unchanged (always through the Union).
- **Test:** `tests/minipatch-22061.test.mjs`.
- **Not checked in a real browser** (none here).
- **Undo:** remove the `goesThroughUnion` checks in `catalog.ts`, `woo-editor.ts` and `products.ts` (POST back to the `makeSku` line and an
  unconditional `pushLater(() => pushProduct(...))`, PATCH back to one unconditional push, cart/add without the 409), put the disabled radio
  and the always-shown `SkuField` back in both product windows, remove the `style` line in `textarea.tsx`, the `sellsThroughUnion` checks in
  the close-up, `QuickAddToCartButton.tsx`, `QuadrantsModal.tsx`, `EverythingProductsList.tsx`, the hub file and `CheckoutPanel.tsx`, then
  rebuild `dist/`.

### 22.062 minarureeePatch: anyone can buy without logging in (guest checkout) (v3.07.03)

- **What (Salem, 2026-12-23):** "Every every every potential customer that wants to buy anything (except pixel tickets) must be able to
  purchase and checkout without logging in." Tracking a guest order by email and not in the uHub: "thats fine". Refunds to a guest's card:
  "this is fine if it gets to it". An age box at checkout: "nope. Thats unnecessary." And: "Build this so random ppl can buy stuff from our
  website without logging in or seeing each others purchases or make purchases under others accounts. And if they add stuff to cart; it
  still works; and when they checkout with cart items; its only the stuff in their cart their checking out and only theyre stuff that they
  can see."
- **How a guest's cart stays theirs:** a logged-out visitor's Main Cart (the "guest cart") is kept only in their own browser
  (`includes/uhub/src/lib/guest-cart.ts`, localStorage key `uhub-guest-cart-v1`, at most 50 different items). The server never stores it, so
  nobody else can read, change or check it out, and it never lands in an account by itself. Its lines have negative ids (-1, -2, …); every
  cart action (`removeFromMainCart`, `setSavedForLater`, `setCartLineQuantity`, `setMainCartQuantity`) sees a negative id and works on the
  browser list; positive ids are a member's saved lines on the server, still behind the login and the owner check (403 for anyone else).
- **Server (`uhub-api/server/products.ts`):** new `POST /api/products/cart/preview` (no login, 120 a minute per visitor address) turns a
  guest's list into cart lines with the same shape as `GET /api/products/cart` (shared `cartEntryFromRow`). It stores nothing, takes only
  negative keys, reads only the products it was sent (never a saved cart, even with a login cookie), and sends only what the public store
  lists show. Both carts now mark `paused` lines (the seller owes from a refunded sale), since a guest add skips the server's add-time check.
  `/cart/add`, `GET /cart`, PATCH and DELETE are unchanged (login only).
- **Browser:**
  - Add to cart, the +cart buttons, the close-up Checkout and carousel Checkout work logged out (each item is checked by the preview first:
    still for sale, Through the Union, seller not paused). "Log in to add to cart / check out / view your cart" labels are gone.
  - The Main Cart opens for everyone; logged out it says "No account needed to buy. Your receipt and order updates go to the email you type
    at checkout. PixelTickets need you to be logged in."
  - The checkout panel works logged out: it copies only that visitor's ready lines into this browser's own WooCommerce cart (emptied first,
    as before) and opens WooCommerce's checkout. The thank-you words for a guest say the receipt goes to the email typed at checkout.
  - Logging in or out closes the Main Cart and the checkout panel, so one person's cart never stays on screen for the next.
  - **Guest logs in later:** nothing is merged by itself (on a shared computer the list may be someone else's). Their Main Cart shows
    "N items were added on this browser before logging in" with **Add to my cart** (moves them in, saved-for-later stays saved, then empties
    the browser list) and **Clear them**. Logging out shows the guest list again if it wasn't moved or cleared.
- **PixelTickets stay members only:** the panel refuses a PixelTicket line for a guest ("PixelTickets go into your uHub account, so please log
  in to buy them"), a Million-Pixel quick buy asks to log in, and the bridge (`wp-content/themes/astra-child/inc/uminion-store-bridge.php`)
  now also refuses adding a PixelTicket product to the WooCommerce cart without a uHub login (`woocommerce_add_to_cart_validation`), on top
  of the checkout check that was already there.
- **WooCommerce:** the bridge keeps "Allow customers to place orders without an account" on (`pre_option_woocommerce_enable_guest_checkout`
  → yes), whatever the settings page says. uHub accounts are not WordPress accounts, so members already reached WooCommerce as guests; an
  order is tied to a uHub account only through that account's own login cookie, checked by uhub-api (`uminion_store_tag_order`), so nobody
  can buy under someone else's account. A guest order has no `_uhub_user_id`; WooCommerce emails the receipt and order updates to the email
  they type. The uHub keeps no guest email or address.
- **Guest orders through the rest of the store (no change needed):** `deliverPaidOrder` already handled an order with no account: seller
  escrow, the seller's 97% after tax and card fee as unionDollars, the Union's 3% last, the seller's sale umiMail, user id 1's "Paid" umiMail
  and every `StoreActionLog` row run the same. Only the buyer's receipt umiMail is skipped (WooCommerce emails it). A denied sale still
  refunds the guest's card through WooCommerce. Wording: user id 1's umiMail now says "bought as a guest (no uHub account; WooCommerce has
  their email and sent their receipt)", and Traffic → Store sales says "guest" (was "logged out"). The Union pays nothing new.
- **Tests:** `tests/guest-checkout-22062.test.mjs` (real server: the preview, nothing stored, member carts private; source checks).
  `product-images.test.mjs`'s Main Cart helper test is updated (old one struck out as out of date); the PHP harness got an `add_filter` stand-in.
- **Not checked in a real browser** (none here), and not against the live WooCommerce: a real guest order (Stripe in the panel), the
  WooCommerce emails to a guest, and a refund to a guest's card.
- **Undo:** delete `lib/guest-cart.ts`; in `lib/internal-cart.ts` put back `requestLogin(); return false;` for logged-out visitors in
  `addToMainCart` / `checkoutNow` and the old `useMainCart(enabled)`; remove the guest branches in `woo-cart.ts`, `MainCartView.tsx` and
  `CheckoutPanel.tsx` (back to "Please log in to check out."), put back `if (!user) onOpenAuthModal('login')` in the hub's `showMainCart` and
  the "Log in to …" labels; remove the `/cart/preview` route, `markPausedSellers` and `cartEntryFromRow` (inline it back) in `products.ts`;
  remove the two filters in the bridge; rebuild `dist/`.

### 22.063 User id 1 adds to the store they pick, and checkout details are forgotten on logout (v3.07.04 TitleUpdate)

- **What (Salem, 2026-12-23):** "As a logged in user id 1 admin; when i added a new product, and chose store 16, it went to store 00. I had to
  manually change the entry from store 00 to store 16. Lets make sure when user id 1 puts in store 00 it goes to 00 or if they put in 16 it goes
  to 16 or if they put in store 18 it goes to store 18." And, asked whether to clear WooCommerce's remembered checkout name and address when
  someone logs out (the next person on a shared device could see them): "yes".
- **Store pick (`uhub-api/server/products.ts` POST):** user id 1 (exactly id 1, a top admin) gets the store they pick: 00 = main store
  (`store_type 'main'`), 01–30 = that regional store (`'store'`); anything else is refused (400). Nothing picked = main store 00, as before.
  The other top admins still always add to 00, and high-high admins still pick 01–30 (unchanged). PATCH: moving a Union item between
  stores now also sets its kind to match the number (00 = main, 01–30 = regional), so the Admin products list labels it right.
- **Add Product window (`MainUhubFeatureV001ForAddProductModal.tsx`):** for user id 1 the store list starts with "Store #00 (main store)".
  Editing an item in store 00 no longer loses the 00 (`store_id || ''` treated 0 as empty).
- **Checkout details forgotten on logout:** the uHub's logout (`hooks/useAuth.tsx`) now calls `lib/forget-checkout.ts`, which drops the
  checkout panel's remembered country / ZIP (`uhub-checkout-address`) and POSTs to the bridge's new `/?rest_route=/uminion/v1/forget-checkout`
  (`inc/uminion-store-bridge.php`). That route deletes only the caller's own WooCommerce session (`WC()->session->destroy_session()`: the
  remembered name, email, address and the WooCommerce cart) and clears its cookie. No login needed, it returns nothing about the session,
  and it refuses other websites (Origin must be this site). The uHub's guest cart (22.062) is left alone. The browser's own saved
  addresses (autofill) are the browser's, not the site's, and can't be cleared from here.
- **Test:** `tests/store-pick-and-forget-22063.test.mjs` (real server: stores 16, 00, 18, 30, 07 for user id 1; other admins unchanged; source checks).
- **Not checked in a real browser** (none here), and not against the live WooCommerce.
- **Undo:** remove the `pickedStore` branch in the POST and the `store_type` line in the PATCH (`products.ts`), the store 00 option and the
  `store_id` edit line in the Add Product window, the `forgetCheckoutDetails()` call in `useAuth.tsx`, `lib/forget-checkout.ts` and the
  forget-checkout route in the bridge; rebuild `dist/`.

### 22.082 Chatrooms #01–#30, round 2: today-only rooms, a working midnight archive, room clocks, light green dots, chatroom 7 motions and new looks (2026-12-30)

(Numbered 22.082 to follow the umiRO branch's entries 22.064–22.081, which are not on this branch. Built on the umiRO branch and moved onto
this job-board branch as "PatchPatch".)

- **What (Salem A–I, 2026-12-30):**
  - **A/C (today only + midnight):** each room shows only the newest 10 messages of *its own* today; "View More?" adds the rest of today 50 at
    a time. Every 60 s `sweepChatDays()` (`uhub-api/server/chat.ts`) moves every message older than the room's local midnight into
    `ChatArchiveMessages` (with the username) and tells open windows (`messagesCleared`). **Bug fixed:** `chat_reset_schedule` was never filled,
    so the old midnight archive never ran; that is why chatroom 10 showed days-old messages.
  - **D/G (archive):** "Earlier days" (it was unreachable: `showArchive` was never set) reads `ChatArchiveMessages` 50 at a time, newest day
    first, with day dividers and real names (it showed everyone as Anonymous). Old `chat_message_archives` blobs are copied into rows once
    (marker `chat-archive-blobs-v1`). A reply to yesterday's message no longer says "removed".
  - **E (room clocks):** `uhub-api/server/chat-days.ts` `pageTimeZone()`: pages 1–4 Eastern, 5–6 Central, 7 Mountain, 8 Pacific, 9–30 Eastern
    (IANA zones, so daylight saving is right). Times are now sent with a `Z` (they showed off by the time-zone offset).
  - **F (green dots):** `server/chat-dots.ts` keeps only the newest message time per page in memory and sends one tiny `chatPageActivity`
    note per page at most every 3 s, only to open uHubs that asked (`watchChatDots`). A member's "last opened" is one row per page
    (`ChatPageReads`, ≤ 30 per member, rows of deleted members removed at start-up); guests keep theirs in the browser
    (`uhub-chat-reads-v1`). `chatroom_unread_status` is emptied at every start and no longer written. Opening a page clears its dot; the open
    chat no longer lights its own dot. The old global "new message" broadcast to every visitor is gone.
  - **H (chatroom 7 motions):** `server/chat-motions.ts` + browser `features/uminion/ChatMotionsPanel.tsx`. Make a Motion from 12:01 am on the
    25th until the 30th ends (Salem's answer: it closes when voting begins, since a motion made on the 31st can't get its two checks;
    ~~until 11:59 pm on the 31st~~), only in months with a 31st, in the page's own time zone; logged in, not anonymous; title ≤ 24,
    text ≤ 10,000; numbers start at 301 per page ("[Motion 301]"). Two other members tick the green checks (the maker can't, one member can't
    tick both); on the 31st "Time To Vote!" (✓/✗, changeable all day, tally hidden except for user id 1; the maker may vote on their own
    motion once, and that vote can't be changed: Salem "Yes. Once."); results replace the buttons after
    11:59 pm; nothing carries over. Page #10 has no motions. Talking-banned or chat-banned members can't tick or vote. At most 3 motions per member per
    month in each page's chatroom 7 (Salem: "3 please per chatroom 7 per months"; `MOTIONS_PER_MEMBER_PER_CYCLE`, checked before the send count). Admin Hub → Members → 🗳 Motions (user id 1): who
    voted (never how), makers/seconders/thirders, most motions, most passed, failed motions, by month and year.
  - **I (looks):** title alone in the header; tab row only on page #10, every other page has "☰ < CH N >" centred above the room description;
    under the message box: Make a Motion · Post Anonymously? · More options (3–25, disabled); the "<" arrow is gone. Bottom-left "A" shows or
    hides Size+, Size−, T (text colour, every chat text incl. the description and "No messages yet today"), palette (background) and B
    (next background picture). All colours are metallic gradients like UnionRadio's gold/platinum (`features/uminion/chat-look.ts`); choices
    are kept per browser (`uhub-chat-look-v1`).
  - **I.6 (Admin Hub → Pictures → 💬 Chatrooms, user id 1):** page and room titles, background pictures for area 1 (chat, a list: a random one
    each time the chat opens), 2 (header), 3 (right panel), 4 (footer), "merge all 4" / "merge only 1 and 3". `server/chat-looks.ts`,
    table `ChatroomLooks`, uploads in `uploads/chatroom-backgrounds` (through `safe-picture.ts`). **One-time seed** (marker
    `chatroom-backgrounds-v1`): each page's area-1 list starts with its own store's product pictures (store #N → page N, merged "all").
    It never runs again, so a picture you delete stays deleted after every deploy.
- **Also fixed:** `mark-as-read` used a wrong room name; the shared link to room 7 didn't ask for login (now 2, 4, 5, 6, 7);
  `roomHasMessages` read every row (now 1).
- **New tables (init `uhub-api/scripts/init-chatrooms.cjs`, required at the end of `init-sweep-batches.cjs`):** `ChatInitMarkers`,
  `ChatArchiveMessages`, `ChatPageReads`, `ChatMotions`, `ChatMotionVotes`, `ChatroomLooks`; columns `messages.motion_number`,
  `messages.motion_title`; index `messages_room_time`. `db-types.ts` + `schema-expected.ts` updated.
- **New routes:** `GET /api/chat/unread-status`, `POST /api/chat/mark-as-read` (both replaced the old ones), `GET /api/chat/page-activity`,
  `GET /api/chat/motions/:page`, `POST /api/chat/motions/:id/approve`, `POST /api/chat/motions/:id/vote`, `GET /api/admin/motions`,
  `GET /api/chatroom-looks/:page`, `GET /api/admin/chatroom-looks`, `PUT /api/admin/chatroom-looks/:page`,
  `POST /api/admin/chatroom-looks/picture` (in `tests/upload-inventory.test.mjs`).
- **B (sending limit, Salem's answer):** "nobdy should be able to send more than 3 messages per minute. After 3; within one minute; they have
  to wait one minute." `makeChatSendLimiter` (`server/chat-days.ts`): the 3rd message inside a minute starts a one-minute wait, counted per
  member (all their tabs), per connection, and per internet address for logged-out visitors; refused tries (wrong room, too long, bans, the
  motion cap) cost nothing and never make the wait longer. The window shows "Wait 42s" on Send and puts a refused message back in the box.
  A loose flood guard (20 tries per 10 s per connection) runs before the checks. ~~5 per 10 s per connection and 30 a minute per member~~
  (21.002, out of date). Tests can shorten the minute with `UMINION_CHAT_SEND_WAIT_MS` (only when `NODE_ENV=test`).
- **Tests:** new `uhub-api/tests/chatrooms-22082.test.mjs` (clock rules incl. daylight saving; a live API at three fake times: midnight
  archive with names, Pacific day, 10/50 paging, archive pages, dots, every motion refusal, the 3-motion cap, checks, voting, the maker's
  single vote, no motions on the 31st, 3 messages a minute for members and visitors, results, admin log, picture checks, seed not re-run).
  Whole suite 297/297 on the umiRO branch; 273/273 on this job-board branch with PatchPatch applied. The chat window was also rendered on the server for pages 3, 7 and 10 (no crash; switcher,
  page-10 tabs, A button and footer buttons present). No real browser was available, so the look itself wasn't seen.
- **Undo:** `git revert` the commit, then rebuild both `dist/` folders. The new tables can stay (nothing reads them after the revert); to drop
  them, stop uhub-api and in `database.sqlite` run `DROP TABLE ChatInitMarkers, ChatArchiveMessages, ChatPageReads, ChatMotions,
  ChatMotionVotes, ChatroomLooks;` one table at a time. Archived messages live in `ChatArchiveMessages`, so copy that table out first if you
  want to keep them.

### 22.083 MiiiiniPatchUpdate: the chatrooms' third batch (Salem's 26-point list, 2026-12-31)

(Built on top of PatchPatch (22.082) on the job-board branch. The full guide is the new **README section 32**; this entry lists what changed
and how to undo it.)

- **What (Salem's first list, in order):**
  1. A name and purpose for each of the 210 rooms (Admin Hub → 💬 Chatrooms; `ChatroomLooks.room_descriptions`): 32.2.
  2. @mentions → a phone notification with its own switch (`chat_mentions`): 32.4.
  3. Follow a room → one short phone note or umiMail at most once an hour ("12 new messages in #28 Sports, Chatroom 1"): 32.7.
  4. One picture per message (members, `safe-picture.ts`, 15 MB, hidden by thumbs): 32.5.
  5. Traffic → page 23 Chat (counts only): 32.16.
  6. Guests: one message every 5 minutes, 1,000 characters, no pictures, no links: 32.3.
  7. Translate in A (Chrome's translator, else the browser's own Translate): 32.14.
  8. Side threads ("3 replies", moved into the archive with their message): 32.5.
  9. Safe link previews (https, public addresses only, fetched once): 32.5.
  10. Passed-motions wall, user id 1 only, with the steps to make it public (`PASSED_WALL_PUBLIC`): 32.10.
  11. Guest nudge after the first message, with Sign Up: 32.3.
  12. /roll and /flip as server lines nobody can fake: 32.4.
  13. One-tap report reasons (spam, hate, scam, personal info, other): 32.8.
  14. "This is public, send anyway?" before a phone number, email or address: 32.4.
  15. Raid lock (members-only 15 min / 3 hrs, two buttons): 32.9.
  16. Hold-for-check words, edited by user id 1: 32.4.
  17. Copy-paste guard (3 rooms in 2 minutes → 100 seconds): 32.4.
  18. Pile-on limit (10 thumbs-down a day on the same person): 32.8.
  19. Member history in reports (user id 1 only): 32.8.
  20. One appeal per ban (login shows only the appeal; umiMail conversation; Unban or Keep PermaBan; all umiMail sanitized): 32.11.
  21. A options: easy font, contrast, keys, big buttons, low data: 32.14.
  22. Phone and app: swipe, reply from the notification (iPhone; Android = Quest 227), delivered buzz, draft keeper, sending later, share
      into a room, pull for earlier messages, tablet split view: 32.15, 32.17.
  23. Nightly archive copy into `backups/`: 32.6.
  24. Earlier days kept 7 days, with the steps to change it (`CHAT_ARCHIVE_KEEP_DAYS`): 32.6.
  25. Big-night load test script, preview only: 32.18.
  26. Member-room invite links with an end date: 32.12.
- **Salem's second list** went into the Quests file as "Part 7, continued: Chatroom ideas to tackle later", Quests 200–226 (+ 227 for
  Android's notification Reply), placed before Part 8 so Quest 43 stays last.
- **New server files:** `chat-extras.ts`, `chat-previews.ts`, `chat-safety.ts`, `ban-appeals.ts`, `chat-stats.ts`; init
  `scripts/init-chat-extras.cjs`; `scripts/chat-load-test.mjs`. **Changed:** `chat.ts`, `chat-looks.ts`, `push.ts`, `friends.ts`,
  `site-bans.ts`, `auth.ts`, `umimail-queue.ts`, `user-chatrooms.ts`, `monitor.ts`, `index.ts`, `db-types.ts` (+ `schema-expected.ts`).
- **New browser files:** `features/uminion/chat-helpers.ts`, `features/profile/ChatSafetyAdminPanel.tsx`, `PassedMotionsPanel.tsx`,
  `BanAppealsPanel.tsx`, `features/auth/BanAppealView.tsx`, `features/hub/ChatTrafficPage.tsx`. **Changed:** the chat window, `chat-look.ts`,
  `ChatroomsAdminPanel.tsx`, `AdminHub.tsx`, `ReportDialog.tsx`, `FriendReportsPanel.tsx`, `AuthModal.tsx`, `PhoneNotificationsPanel.tsx`,
  `lib/native-push.ts`, `lib/post-share.ts`, `App.tsx`, the hub file (invite links), `TrafficModal.tsx`, `HealthPages.tsx`, `index.css`,
  `admin-help-pages.ts`. **Apps:** `app-web/uminion.webmanifest` (`share_target`), Android `AndroidManifest.xml` + `MainActivity.java`, iOS
  `AppDelegate.swift`.
- **New routes:** `POST /api/chat/picture` (in `tests/upload-inventory.test.mjs`), `GET|POST /api/chat/follows`,
  `POST /api/chat/notification-reply`, `GET /api/admin/chat-safety`, `POST /api/admin/chat-safety/raid-lock`,
  `POST|DELETE /api/admin/chat-safety/hold-words`, `POST /api/admin/chat-safety/held/:id/release|delete`, `GET /api/admin/motions/passed`,
  `GET /api/chat/passed-motions` (404 until `PASSED_WALL_PUBLIC`), `POST /api/chatrooms/:id/private`, `GET|POST /api/chatrooms/:id/invites`,
  `POST /api/chatrooms/invites/:token/revoke|join`, `GET|POST /api/ban-appeal`, `POST /api/ban-appeal/reply`, `GET /api/admin/ban-appeals`,
  `POST /api/admin/ban-appeals/:id/answer|unban|keep`, `GET /api/monitor/chat`. Socket events: `loadThread` → `loadedThread`, `threadCount`,
  `messagePreview`, `roomRules`, `roomRaidLocked`, `messageHeld`, `guestNudge`; `sendMessage` takes `pictureId` and `threadParentId`.
- **Not done here:** Android's notification Reply (native code, Quest 227); no app was compiled; no real browser was available, so the new
  window parts were checked by build and tests, not by eye.
- **Tests:** new `uhub-api/tests/chatrooms-22083.test.mjs`; updated `push-22058.test.mjs` (two new switches), `upload-inventory.test.mjs`
  (the picture route), `chatrooms-22082.test.mjs` (keeps its sample days past the 7-day clean-up).
- **Undo:** `git revert` the commit, then rebuild both `dist/` folders. The new tables and columns can stay (nothing reads them after the
  revert). To drop them, stop uhub-api and in `database.sqlite` drop, one at a time: `ChatRoomFollows`, `ChatPictures`, `LinkPreviews`,
  `ChatRaidLocks`, `ChatHoldWords`, `ChatHeldMessages`, `ChatDownvoteLog`, `ChatDailyStats`, `BanAppeals`, `user_chatroom_members`,
  `ChatroomInvites`, `ChatReplyTokens`. Before reverting, set `users.ban_appeal_blocked` back to 0 for anyone whose appeal was closed if they
  should be able to receive umiMail again (after the revert that column is ignored anyway).

### 22.084 SmallPatchVeryVerySmall: followed rooms send umiMail to everyone with two switches; Easy font = OpenDyslexic (Salem, 2026-12-31)

- **What:** Salem's answer: "app users should get the umimail too. No at most once a day. They can have a toggle in their users settings to
  turn off push notifications and another to turn off umiMail notifications too." A followed room's note (still at most one an hour per room)
  now goes as a phone notification AND a umiMail; the once-a-day umiMail limit is gone (`FOLLOW_MAIL_EVERY_MS` struck out).
- **Where:** `uhub-api/server/chat-extras.ts` (`followSettingsFor`, `runFollowNotices`, `GET|PUT /api/chat/follows/settings`), new table
  `ChatFollowSettings` (`scripts/init-chat-extras.cjs`, `db-types.ts`), new `includes/uhub/src/features/profile/FollowedRoomsPanel.tsx` in
  Settings (website and app). README 32.7 updated. Test: `chatrooms-22083.test.mjs` (follows part).
- **Easy font = OpenDyslexic** (Salem: "lets use opendyslexic"): `includes/uhub/src/assets/fonts/opendyslexic/` (two woff2 files from the
  `@fontsource/opendyslexic` 6.0.1 package, copied not installed, + `OFL.txt` + README), `features/uminion/open-dyslexic.ts` (FontFace,
  loaded on first use, files inside its chunk), `src/fonts.d.ts`, the chat window's effect, `index.css` (`"OpenDyslexic"` first). README 32.14.
- **Share links and Translate:** Salem said both are fine as built (no change).
- **Privacy policy and terms** (Salem: "Make sure privacy notice and terms of use mentions anything that needs to be mentioned like this
  opendyslexic download"): `app-web/privacy-policy.html` (served at /privacy-policy.html, linked from the Log In window) now covers the chat
  rooms of 22.082–22.084: messages, pictures, side threads, votes, follows, motions and votes, green-dot read times, 7-day earlier days + 14
  nightly copies, held messages, link previews (read by our server only), @mention and follow notifications + the reply key, report reasons +
  member history + the pile-on count, ban appeals, the 2-hour appeal key, chat items kept in the browser (look, drafts, unsent messages), the
  OpenDyslexic download from our own site, Chrome's built-in translator, sharing into the chat, the Traffic chat counts, and the two follow
  switches. The sign-up terms (`termsText` in `AuthModal.tsx`) got a CHAT ROOMS paragraph (limits, slow mode, hold words, raid lock, appeals,
  previews, Translate) and "Last Updated: 12/31/26". **Not changed:** the Terms of Use & Service page (button 9999) is text an admin saves in
  the uHub (`/api/site-pages/terms`), not in the code; ~~the same CHAT ROOMS paragraph can be pasted there~~ (Salem: "Modify it in button
  9999 too", see the next point). ~~the front page's terms tooltip
  … needs Salem's OK~~ Salem: "Edit front-page.php too": the front page's "Terms of Service & Privacy Policy" tooltip (`front-page.php`,
  the `showTooltip(elem, "…")` text, only that string changed) ends with the same CHAT ROOMS paragraph and "Last Updated: 12/31/26".
- **Terms of Use & Service page (button 9999):** its text lives in the database: `UhubManagedCarouselItems`, the row with `slot = 'page-terms'`
  (`description` = the page's HTML, `title` '1'/'0' = shown or hidden, `price` = "Last Updated"; read and saved by `/api/site-pages/terms` in
  `server/broadcasts.ts`). There is no seed text in the code. A one-time start-up step, `addChatRoomsToTermsPage` in
  `scripts/init-chat-extras.cjs`, adds the same CHAT ROOMS paragraph (and "Last Updated: 12/31/26") to the END of whatever an admin saved,
  sets "Last Updated" to December 31, 2026 and logs `[INIT] Terms page (button 9999): …`. It never replaces or removes the admin's text, never
  changes whether the page is shown, skips it if the paragraph is already there, and runs only once (marker `terms-chat-rooms-v1` in
  `ChatInitMarkers`), so an admin may later edit or remove the paragraph in the uHub's editor and it won't come back. A database with no
  Terms page yet gets a hidden page holding only this paragraph, for an admin to finish and switch on. To run it again: delete that marker row
  and restart the API.
- **One buzz, not two** (Salem: "Skip it works"): a follow note's umiMail no longer sends the umiMail phone notification
  (`QueuedMail.noPhone` → new column `UmiMailQueue.no_phone`, `sendSystemNotice` 7th argument), so the follow note's own buzz is the only one.
- **Undo:** revert these lines (and delete the font folder, `open-dyslexic.ts` and `src/fonts.d.ts`); the `ChatFollowSettings` table can stay (nothing reads it after the revert).

### 22.085 chaaaangeMini: every orange button gets the orange version of the UnionRadio gold, with its shine (Salem, 2026-12-31)

- **What:** Salem: "I really like the gold platinum color gradient in uminionRadio button background … upgrade the orange uHub buttons with a
  similar orange gradient" and, after the list of 37, "Lets upgrade all of em to the shine version". Every orange button now has a diagonal
  orange stripe (dark burnt orange, orange, bright tangerine, pale peach, orange, dark orange; bottom left → top right), an orange edge,
  dark text and the white shine sliding across every 2.8 s, exactly like the UnionRadio gold (13.056). Less motion on the device = no shine.
  Hover a little brighter, pressed a little darker, a disabled button faded; an empty cart's Checkout stays grey.
- **How:** one class, `.uhub-orange-shine` (colours in the CSS variable `--uhub-orange-shine`), in the 22.085 block at the end of
  `includes/uhub/src/index.css`. The older `.uhub-orange-gradient` (Save in Edit Br. & Ep. Imagery, the UnionRadio tab you're on, umiMail's
  Compose and Send) now looks the same. Pause / Listen take it only while pressed (`.uhub-radio-pause-button:active`), the small video control
  only on hover (`.uhub-orange-shine-hover`), the Main Cart's Checkout through `.uhub-cart-checkout:not(:disabled)`, and the browser's own
  "Choose file" button gets the stripe with a gentle moving sheen (`.uhub-orange-shine-file`; a browser button can't hold the sliding shine).
- **The 37 places** (the numbers Salem saw): 1–2 Sign Up (computer, phone), 3 the Log In window's button, 4 Admin Hub, 5 the profile-picture
  pencils, 6 Users' Stores "+", 7 Add Product in a store, 8 Add/Update Product + Create Store, 9 Update Product, 10 Send Message to the
  seller, 11 Checkout, 12–13 Create Post (Broadcasts, Home), 14 Post (comments), 15 Submit (profile post edit), 16 Choose file + Save
  (picture editor), 17 Save Caption, 18 Log in to share (UnionWaterfall#11), 19 My Broadcasts, 20 the upload button, 21 Send (radio
  comments), 22 radio switches when on, 23 the Episode choice, 24 calendar days with shows, 25 Pause/Listen while pressed, 26 the video
  control on hover, 27 the older orange gradients, 28 the chat room you're in, 29 Traffic (Admin Hub), 30 the Admin Hub category you're on,
  31 Site settings page tabs + Save, 32 the Store admin tab you're on, 33 Chat safety "Members-only 15 min" (the 3-hour one is red and stays
  red), 34 Send in Draft uminionMail, 35 Save/Update on About + Terms, 36 Back on the UmiMatch map, 37 the front page's header buttons
  (`front-page.php`, the `.header-center-container button` rule; Salem's "all of em" after the list that said it needs his OK).
- **Not changed:** orange dots, counts, progress bars, panel-resize strips and the highlighted search result are not buttons.
- **Test:** `uhub-api/tests/orange-shine-22085.test.mjs`. **Undo:** delete the 22.085 block in `index.css` and the `uhub-orange-shine*`
  class names (the old Tailwind orange classes are still next to each one), restore the struck-out lines, and revert the `front-page.php`
  rule; rebuild `includes/uhub`.


## 23. How the store works, step by step: side-panel checkout, bought items into the inventory, and the money path (2026-12-19)

Written for whoever works on the store next, person or AI agent. Salem asked for "very highly detailed explanations … so future coders and ai
agents know how to replicate it", from point A to Z. Everything here describes what the code does today; anything not built yet is marked
**NOT BUILT YET**. File names are from the repo root. When the code and this section disagree, the code wins: fix this section.

The one rule under all three guides: **WooCommerce is the source of truth for products, prices, carts, orders and payment (Stripe).** The uHub
(the React app plus `uhub-api`) keeps a copy and reacts to orders, but it never computes a price and never believes a browser, a nudge or a
webhook about money: it always re-reads the order from WordPress first.

### 23.1 Checkout inside the right-side panel (WooCommerce in an iframe)

> 22.062: anyone can check out, logged in or not (PixelTickets need a login). A logged-out visitor's cart lives only in their browser; see
> [22.062](#22062-minarureeepatch-anyone-can-buy-without-logging-in-guest-checkout-v30703).

What the buyer sees: they press Checkout (in the Main Cart, on a product close-up, on a carousel item for sale, or a Million-Pixel cash stack).
A blue panel slides in from the right with everything in their cart, then WooCommerce's own checkout page opens inside that panel, they pay
with Stripe there, and the panel says "Thank-YOU, for supporting our Union!". They never leave the page and no new tab opens.

**The pieces**

| Piece | File | Job |
| --- | --- | --- |
| Main Cart (the person's list) | `uhub-api/server/products.ts` (`/api/products/cart…`), table `MainHubUpgradeV001ForInternalCart`; browser `includes/uhub/src/lib/internal-cart.ts` | What the member chose. Lives in the uHub database. |
| Open the panel | `includes/uhub/src/lib/woo-cart.ts` (`openCheckout`, `openQuickBuy`) | Fires the browser event `uhub-open-checkout`. |
| The panel | `includes/uhub/src/features/store/CheckoutPanel.tsx` | Copies the Main Cart into the WooCommerce cart, shows WooCommerce's numbers, then shows WooCommerce's checkout page in an iframe. |
| uHub product → WooCommerce product | `GET /api/store/woo-info` (`uhub-api/server/store/routes.ts`, catalog in `store/catalog.ts`) | Matches by SKU (one SKU = one product, any case). |
| WooCommerce cart | WooCommerce Store API `/wp-json/wc/store/v1` (same website, same cookies) | Prices, tax, shipping, total, stock. |
| Page inside the panel | `wp-content/themes/astra-child/inc/uminion-store-bridge.php` (the `wp_head` block "checkout inside the uHub's side panel") | Hides the site header/footer in the frame and tells the panel when the order is placed. |
| Frame permission | `apache-uminion-security.conf` (`X-Frame-Options SAMEORIGIN`), `uhub-api/server/index.ts` (`X-Frame-Options SAMEORIGIN`, CSP `frame-ancestors 'self'`) | Lets our own page show our own checkout in a frame; nobody else's page can. |

**Step by step**

1. **Something calls `openCheckout()`** (whole Main Cart) or `openQuickBuy({ wcId, name, quantity })` (one WooCommerce product only, used by
   the Million-Pixel cash stacks; the Main Cart is left alone). The close-up's Checkout first adds its item to the Main Cart once
   (`checkoutNow`: `POST /api/products/cart/add` with `ensure: true`, so an item already there keeps its quantity), then calls `openCheckout()`.
2. **The panel opens** (`CheckoutPanel.tsx`, listening for `uhub-open-checkout`). It is drawn with `createPortal` into `uhubPortalRoot()` (a
   `.uhub-root` box at the end of `<body>`). This matters: the uHub's Tailwind classes only work inside `.uhub-root`
   (`tailwind.config important: '.uhub-root'`); portaled straight into `<body>`, the panel was drawn unstyled and out of sight (22.043).
3. **Which WooCommerce product is each cart line?** The panel asks `GET /api/store/woo-info?products=…&skus=…`. The answer gives, per line,
   the WooCommerce id, type (simple or variable, with its variations), status, price, whether it can be bought, and how many PixelTickets it is
   worth. A line with no SKU match, a product in WooCommerce's Trash, a draft, or a sold-out product is shown with the reason, and the rest of
   the cart still checks out. A variable product (size, colour) asks the buyer to choose an option first.
4. **The Main Cart is copied into the WooCommerce cart** through WooCommerce's own Store API, from the browser, on the same website, so the
   buyer's WooCommerce session cookie is used: `GET /cart` (gets the Store API's `Nonce` header, sent back on every later call), `DELETE
   /cart/items` (empty it), then `POST /cart/add-item {id, quantity}` for each ready line. Only lines that changed are copied again (a
   signature of `[wcId, quantity]`). Quantity +/- and Remove change both carts (`/cart/update-item`, `/cart/remove-item` and the Main Cart's
   own route). A postcode asks WooCommerce for shipping (`/cart/update-customer`, `/cart/select-shipping-rate`). Every number shown (items,
   shipping, tax, total) is WooCommerce's; the panel computes nothing about money.
5. **Pay:** the panel shows `<iframe src="/checkout/" allow="payment *">`. That is WooCommerce's normal checkout page, with Stripe's card form.
   Because the frame is the same website, it shares the WooCommerce cart from step 4. In the frame, the theme's script sees it is inside a frame
   (`window.top !== window.self`), adds the class `uhub-in-panel` to `<html>`, and the CSS hides the site header, footer and admin bar so only
   the checkout shows.
6. **Who is buying:** while WooCommerce creates the order, `uminion_store_tag_order()` reads the buyer's uHub login cookie (`token`), asks
   `uhub-api` `GET /api/auth/me` who that is, and saves the uHub user id on the order as `_uhub_user_id`. A cart with PixelTickets can't be
   paid while logged out of the uHub (both WooCommerce checkout paths refuse it with a clear message), because the tickets need an account.
7. **Order placed:** WooCommerce opens its "order received" page in the frame. Two signals tell the panel (whichever comes first; the panel
   handles it once): the theme's script posts `{ type: 'uminion-order-received' }` to the parent window with our own origin, and the panel's
   `onLoad` reads the frame's address (`/order-received/`). A bank's own check page (3-D Secure) on another site can't be read, so the panel
   simply keeps waiting.
8. **Thank you:** the panel switches to its centred done screen ("Thank-YOU, for supporting our Union!" and what was bought, `boughtPhrase`),
   fires `uhub-order-placed` (Million-Pixel reloads its tickets), and removes the bought lines from the Main Cart (a quick buy touches nothing).
   The panel does NOT add tickets or mark anything paid: that happens on the server (23.2) once the payment is confirmed.

**To reuse it for something new to sell**

1. Make the product in WooCommerce with a SKU (or have the uHub send it: Admin Hub → Store → Send the rest / the items editor). The uHub's copy
   arrives with the next catalog sync (hourly, on a product nudge, or Store → Sync now).
2. To sell it through the cart: add it to the Main Cart (`addToMainCart({ id })` for a uHub product) and call `openCheckout()`. To sell one
   thing at once without the cart: `openQuickBuy({ wcId, name, quantity: 1 })`.
3. Keep the panel inside `uhubPortalRoot()`, keep `X-Frame-Options SAMEORIGIN` / `frame-ancestors 'self'` (DENY would break the panel; a wider
   value would let other sites frame our checkout), and never open `/checkout/` in a new tab (Salem: everything pays in the panel).
4. What it does after payment (deliver tickets, hold seller money, …) is decided on the server from the paid order: see 23.2.

### 23.2 From payment to inventory (example: buying an Emerald ticket)

Background: PixelTickets are ONE number per member in the database. The colours are only how that number is shown (22.040, greedy, from
Double Diamond 1,000 down to Black 1; Emerald is worth 10). So "buying an Emerald ticket" means buying a WooCommerce product worth 10
PixelTickets, for example one named "Pro- 1 EmeraldTicket = 10 PixelTickets".

**Step by step**

1. **The product says how many tickets it holds**, checked in this order (`uminion_store_pixeltickets_of()` in the bridge PHP, and
   `store/catalog.ts` + `store/orders.ts` in `uhub-api`): the product meta `_uhub_pixeltickets`, else a SKU like `PIXELTICKETS-10`, else a name
   that ENDS in "= 10 PixelTickets" (22.037). Never a variation, never a uHub-made or member seller's product, so a seller can't sell tickets.
2. **The buyer pays in the side panel** (23.1). Stripe confirms the payment to WooCommerce, and WooCommerce marks the order `processing`
   (or `completed`). The order carries the buyer's uHub id (`_uhub_user_id`, step 6 of 23.1).
3. **WordPress nudges the uHub** (`uminion_store_nudge()` in the bridge PHP): on `woocommerce_payment_complete`, `woocommerce_order_status_changed`
   and `woocommerce_order_refunded` it sends `{type: 'order.paid', id}` to `uhub-api` `POST /api/store/internal/event`, inside Docker only,
   without waiting for an answer. The route refuses anything that came through the public website (it carries `X-Forwarded-For`). The nudge is
   only a hint: "order 123 changed, come and look".
   - Optional second door: a WooCommerce webhook (WooCommerce → Settings → Advanced → Webhooks) to `https://www.uminion.com/api/store/webhooks`,
     signed with `WOOCOMMERCE_WEBHOOK_SECRET` (checked with HMAC-SHA256 in `storeWebhookHandler`, `store/routes.ts`). Also only a hint.
   - Safety net: every hour (`store/index.ts`, first look 2.5 minutes after start) `reconcileOrders()` asks WordPress for every order changed
     since the last look (`orders-changed`), so a lost nudge is caught within the hour, and it retries delivery steps that failed.
4. **The uHub reads the order itself** (`syncOrder()` in `store/orders.ts`), a couple of seconds after the nudge (several nudges for the same
   order collapse into one look). It calls WordPress's private store route `order` (`wpStore('order', {id})`, `store/wp-bridge.ts`): the call
   carries a one-time code that WordPress checks back with `uhub-api` (`/api/store/internal/verify`: once, for that route, 2 minutes); both
   doors work inside Docker only. WordPress answers with the order: status, paid or not, buyer's uHub id, totals, and each line (SKU, quantity,
   totals, refunds, tickets per item, linked uHub product, seller).
5. **The copy is saved**: `StoreOrders` (one row per order) and `StoreOrderLines` (one per line). Each line gets a kind: `pixeltickets` (worth
   tickets), `seller` (a member's product, see 23.3) or `union` (a Union store product). Shipping is shared between lines by price.
6. **Only a PAID order goes on** (`deliverPaidOrder()`): paid = WooCommerce says paid, or status `processing` / `completed`. First the purchase
   is logged in `StoreActionLog` (kept 27 years). Every step below has its own unique key, so it runs once however many nudges arrive.
7. **The tickets are added** (`onceAction('pixeltickets:<order>:<line>')` → `addInventoryItem(buyer, { kind: 'pixeltickets', delta: quantity ×
   tickets per item, ref: 'wc:<order>:<line>', source: 'woocommerce' })` in `uhub-api/server/inventory.ts`). Before adding, `inventory.ts`
   checks again (`checkBoughtTickets`) that this ref is a line of an order already stored as PAID, for exactly that amount, for that buyer;
   anything else is refused. The balance (`MillionPixelUserTickets`) and a ledger row (`PixelTicketLedger`, with `source` and `balance_after`)
   are written in one transaction. An order bought while logged out has no account: it is logged, and user id 1 can credit it in
   Admin Hub → Store (`/api/store/admin/credit-pixeltickets`, once per line).
8. **The buyer is told**: a priority umiMail ("10 PixelTickets added"), and a receipt umiMail for the whole order. User id 1 gets a umiMail
   saying what UnionWallet now holds.
9. **Both databases learn it was delivered**: the uHub writes an order note and `_uhub_delivered = 1` back to WooCommerce (`order-note`
   route), and sets `StoreOrders.delivered_at`. If that fails, the hourly check tries again (deliveries are retried; payments never are).
10. **The buyer sees it**: Home → My Inventory and the Million-Pixel board read `GET /api/inventory` (`inventoryFor()`), which now shows 10
    more PixelTickets, drawn as one Emerald chip (`TicketColourChips.tsx`). The board also reloads its tickets when the panel says
    "order placed".
11. **A refund** (whole or part, in WooCommerce): the refund nudge brings the uHub back to the order; `handleRefunds()` takes the refunded
    tickets back once (`ref: 'wc-refund:<order>:<line>'`, never below 0, the ledger records what was really taken).

**To add a new kind of item that people can buy** (for example an eItem):

1. Add the kind to `INVENTORY_KINDS` in `uhub-api/server/inventory.ts` (name, unit, what it is for, which button uses it) and to `ITEM_LOOK`
   in `includes/uhub/src/lib/inventory.ts` (which button "Use" opens).
2. Decide how a WooCommerce product says it is that item (a meta field like `_uhub_pixeltickets`, a SKU pattern, or a name rule), and read it
   in both places that read tickets today: `uminion_store_item()` / `uminion_store_order()` in the bridge PHP (so the order line carries it),
   and `syncOrder()` in `store/orders.ts` (so the line gets its own `kind`).
3. In `deliverPaidOrder()`, for that kind, call `addInventoryItem(buyer, { kind: 'eitem', itemKey, delta, ref: 'wc:<order>:<line>', reason,
   source: 'woocommerce' })` inside `onceAction(...)`, exactly like the tickets. Never add items anywhere a browser can ask for it.
4. In `handleRefunds()`, the same call with a negative delta and `ref: 'wc-refund:<order>:<line>'`.
5. Add a test like `tests/million-pixel-inventory-22038.test.mjs` (a paid order adds once; an unpaid order or a second nudge adds nothing; a
   refund takes back once).

### 23.3 The money path: buyer → UnionWallet → seller (and back to the buyer if a sale is denied)

Who holds what: user id 1 is "The unionHouse" to sellers and buyers, and holds UnionWallet. Every cent is a row in `WalletLedger`
(`uhub-api/server/store/wallet.ts`); rows are never edited, a balance is the sum of its rows. The accounts:

- `union_held`: UnionWallet holding a member's sale until user id 1 releases or denies it (the row names the buyer)
- `union`: UnionWallet's own money (Union stores 01–30, PixelTickets, and the 3% of every released member sale)
- `seller`: what the Union owes one seller (+97% when released, back to 0 when the payout is sent)
- `paid_to_seller`: money sent out to the seller
- `refunded_to_buyer`: money given back to the buyer

For every sale, `union_held + seller + union + paid_to_seller + refunded_to_buyer` = the sale's whole amount (`moneyCheck()`). Nobody types
amounts into the ledger: after every change, `settleEscrowLedger()` works out from the sale's state what each account SHOULD hold for that sale
and adds one row for the difference (running it twice adds nothing). Before any money moves out, a guard checks that UnionWallet really holds
it (`checkCanRelease`, `checkCanRefund`, `checkCanPayout`); a failed check moves nothing, logs `money-blocked` and umiMails user id 1 once.

**Step by step**

1. **The buyer pays** for a member's product in the side panel (23.1). Stripe pays the money into the Union's own Stripe account, through
   WooCommerce. (Union store products and PixelTickets go the same way; that money is all UnionWallet's.)
2. **The uHub reads the paid order** (23.2 steps 3–6). The line is a member's product (`store_type = 'user'`, linked by the WooCommerce meta
   `_uhub_product_id` / `_uhub_seller_user_id` or by SKU), so its kind is `seller`.
3. **The money is held** (`deliverPaidOrder()`, `onceAction('escrow:<order>:<line>')`): one `SellerEscrow` row with `gross_cents` = the line +
   its tax + its share of shipping, ~~`seller_cents` = 97% of that (rounded down), `union_cents` = the rest (3%)~~ (22.047 round 4: tax and Stripe's card fee come off
   first, then `seller_cents` = 97% of what is left, `union_cents` = the 3% that remains; 23.5 step 2), state `awaiting_shipment`. The
   ledger puts the gross in `union_held`.
4. **Everyone is told**: the seller gets a priority umiMail ("You made a sale: ship it by <date>"): their 97%, that The unionHouse holds the
   money, and the steps. The buyer gets a receipt saying the money is held until the seller shows it was shipped. User id 1 gets a umiMail
   saying what UnionWallet now holds and what goes to which seller once released.
5. **The seller ships** within 7 days. In uHub → Home → My Store → Sales Section they see the address (read from WooCommerce when they open it,
   never stored by the uHub: `/api/store/my-sales/:id/ship-to`). They press "I shipped it" and attach 1 to 5 photos of the shipped item (JPG or
   PNG, 15 MB each, through `safe-picture.ts`; carrier and tracking are optional) (`/api/store/my-sales/:id/photos` and `…/shipped`).
   The photos go to the private folder `store-proofs` (never served publicly; only the seller and user id 1 can open them through
   `/api/store/proof/:id`). State → `shipped_proof_submitted`.
   - Late: after 5 days the seller gets one reminder; after 7 days the seller is told it is late and user id 1 is told they may deny it
     (`remindLateShipping()`, hourly). Nothing is refunded by itself: user id 1 decides.
6. **User id 1 is told**: a umiMail "Shipped: sale #N" with a link to the first photo; all photos are in Admin Hub → Store → Seller payouts.
7. **User id 1 decides**, in Admin Hub → Store → Seller payouts:
   - **Release** (`POST /api/store/admin/escrow/:id/approve`, user id 1 only): only a sale marked shipped with a photo. The request must carry
     the EXACT `seller_cents` shown (a mismatch moves nothing). The guard checks UnionWallet holds it; the action is logged first; state →
     `admin_approved`. The ledger moves the gross out of `union_held`: 97% to `seller` (owed to that seller) and 3% to `union`. The seller gets a
     umiMail ("Approved: $X is now in your seller account").
   - **Deny** (`…/deny`): the buyer gets the sale's whole amount back (item + tax + shipping share). Logged first; then the uHub asks WordPress
     to refund that line through the order's own payment method (`refund-line` route → `wc_create_refund(... 'refund_payment' => true)`, Stripe
     sends it back to the card). Done → state `denied`, the ledger moves the gross to `refunded_to_buyer`, seller and buyer get umiMails. If the
     refund fails, the sale stays denied with the error and user id 1 can press "Refund again" or refund it by hand in WooCommerce → Orders.
     The server never retries a refund by itself.
8. **The seller cashes out themselves** (22.047, below in 23.4): the released 97% is in their SellerAccount (~~"Approved to cash out"~~
   22.047 round 4: "Approved: unionDollars", 23.6); they press
   Withdraw, pick an amount ($100.00 or more, once a week) and their bank account or debit card, and Stripe Connect sends it (no approval step,
   nothing sent by hand; Stripe's fee comes out of their amount). Until Stripe Connect is set up the Withdraw button is disabled (23.4). ~~Today user id 1 sends it by hand and records it per sale~~ (22.047: the old per-sale way, described in the rest of this step,
   is switched off in the Admin Hub and refused by the server while a withdrawal is on its way). The old way: user id 1 sends the seller's 97%
   OUTSIDE the site (a bank transfer, a Stripe transfer, …), then records it in Seller payouts with its reference (`…/payout` with `outcome: 'sent'` and `reference`). The guard checks the money is owed and
   held; the payout is logged first (`payout:<sale>:<n>`, never recorded twice); state → `payout_sent`; the ledger moves it from `seller` to
   `paid_to_seller`; the seller gets a umiMail "Payment sent: $X" with the reference. If a transfer failed, user id 1 records `outcome:
   'failed'` (state `payout_failed`, the seller is told), and records a new payout when it is sent again. A payout is never retried by the
   server.
9. **What the seller sees**: Home → My Store → Sales Section shows the SellerAccount (Bought&NotYetShipped, Shipped waiting for approval,
   Approved to cash out, On its way, Paid out; `sellerAccount()` in `withdrawals.ts`) and each sale's state.
10. **Traffic → Store sales** and Admin Hub → Store show the totals, every action (`StoreActionLog`) and the money check, for user id 1.

~~**NOT BUILT YET**: the seller pressing "Withdraw" …; saving bank or payout details; automatic payouts through Stripe~~ (22.047: Withdraw is built
with no approval step and waits for Stripe Connect (23.4); bank and card numbers are still never stored, on purpose).
Every way out must keep the same rules: money leaves only from the seller's own `seller` account, through a check that it is really there,
logged first, never sent twice or retried by itself, and the ledger adds up for every sale (`moneyCheck()`). See 23.4.

**Rules that keep it safe** (also in CLAUDE.md "Rules that bite"): never trust a nudge, webhook or browser about money (always re-read the order
from WordPress); never move money without the guard; log first, then act; one key per action so nothing happens twice; never retry a payment,
refund or payout by itself; never store the buyer's address; every cent in `WalletLedger`.

### 23.4 Every way a seller can withdraw: what is built, how it was set up, and how to set up the rest

The seller presses Withdraw in Home → My Store → SellerAccount (22.047). The money is already theirs (user id 1 approved the shipping photos), so
nothing needs anyone's approval. **A withdrawal is paid from the seller's unionDollars** (23.6; joining steps in 23.6 "Joining unionDollars to
Withdraw"). Salem's rules: **$100.00 is the smallest withdrawal, once a week per seller, no Venmo, no Cash App, nothing sent
by hand, and fees come out of the seller's withdrawal (the Union never pays anything without Salem's permission).**

| Way | State today | What is kept on the site |
| --- | --- | --- |
| Bank account (Stripe Connect) | Built, **waiting for Stripe Connect**: the Withdraw button is disabled until it is set up | nothing (Stripe keeps it) |
| Debit card (Stripe Connect) | Built, **waiting for Stripe Connect**: same | nothing (Stripe keeps it) |
| Tether (USDT) on Tron or Ethereum | **Ready, commented out, off** ("Crypto: ready, not switched on" below) | would keep the public wallet address |
| Venmo, Cash App | Taken out (Salem, 2026-12-19: "I dont like venmo and cashapp") | — |

#### Changing the limits ($100.00 smallest, once a week)

Both are two lines at the top of `uhub-api/server/store/withdrawals.ts`:
```
export const MIN_WITHDRAW_CENTS = 10_000;   // $100.00, the smallest withdrawal
export const WITHDRAWALS_PER_WEEK = 1;      // per seller, in any 7 days (cancelled / returned ones don't count)
```
1. Change the number (cents: $50.00 = `5_000`, $250.00 = `25_000`; per week: `2` = twice in any 7 days). Ask Claude to do it if you like.
2. Change the matching numbers in `uhub-api/tests/seller-withdraw-22047.test.mjs` (`10000`, `WITHDRAWALS_PER_WEEK = 1`), run the tests.
3. Rebuild the API (`npm run build` in `uhub-api`), commit, push, deploy. The Withdraw screen reads both numbers from the server, so it changes by
   itself; nothing in the front end needs rebuilding.
"A week" is any 7 days after the seller's last withdrawal that was waiting or sent (not a calendar week). The screen tells them the exact day and
time their next one can start. A cancelled or returned withdrawal never uses up their week.

#### Bank account and debit card through Stripe Connect (waiting; then the Withdraw button turns on)

What is built (22.047): the SellerAccount, the Withdraw form, every money rule (held at once, $100, once a week, oldest sale first, ledger,
`moneyCheck()`, logged first, one press = one withdrawal) and a `fee_cents` column for Stripe's fee. What is NOT built yet: the Stripe sending
itself. Until it is, `WITHDRAW_READY.stripeConnect = false` in `withdrawals.ts` refuses every withdrawal, and the seller sees "Withdraw with
Stripe Connect … open once The unionHouse finishes connecting Stripe" with the Withdraw button disabled (the code comment there says "make
withdrawl button undisabled when this part is ready").

**Step by step to turn it on:**
1. In the Union's Stripe dashboard (the one WooCommerce already uses): **Connect** → Get started → choose **Express** accounts (Stripe hosts each
   seller's sign-up and keeps their bank and card details, so the site never sees them) and the **platform** profile: the Union pays sellers;
   sellers don't take payments themselves.
2. Fill in Stripe's platform questions (what the site does, where sellers are: US) and wait for Stripe to allow transfers to connected accounts.
3. Connect → Settings → your name and logo (sellers see them on Stripe's sign-up page).
4. Developers → API keys: copy the **secret key** (test mode first: `sk_test_…`). Developers → Webhooks → add
   `https://www.uminion.com/api/store/stripe-connect-webhook` with the events `account.updated`, `transfer.created`, `transfer.reversed` and
   `payout.failed`; copy its signing secret (`whsec_…`).
5. On the VPS, add two lines to `docker-compose.yml` under `uhub-api:` → `environment:`, right below the line `PORT: 4001` (never next to the
   `JWT_SECRET` line, and never in the repo, which is public): `STRIPE_CONNECT_SECRET_KEY: <sk_…>` and `STRIPE_CONNECT_WEBHOOK_SECRET: <whsec_…>`.
   Then `docker compose up -d uhub-api` (restarts the API only). These are local edits like the JWT_SECRET one; `git stash` / `stash pop` keeps them.
6. Tell Claude it is set up. The code then gets:
   - a "Connect your bank or card" button in the SellerAccount that opens Stripe's own page (the uHub stores only the seller's Stripe account id
     `acct_…`);
   - the webhook route (signature checked) that marks a seller ready when Stripe says payouts are allowed;
   - in `requestWithdrawal()`, one Stripe Transfer per withdrawal from the Union's Stripe balance to the seller's account (idempotency key
     `uminion-withdrawal-<id>`, never retried by itself), **with Stripe's fees taken out of the seller's amount** and saved in `fee_cents`;
     `completeWithdrawal()` when Stripe confirms, `returnWithdrawal()` when it fails (money back in the SellerAccount);
   - **then `WITHDRAW_READY.stripeConnect` becomes `true`**: that one line turns the server on, and the browser's Withdraw button lights up by
     itself because it reads `withdraw_ready` from the server. The test `seller-withdraw-22047` gets its "refused until Stripe" lines updated.
7. Test in Stripe's test mode: a test seller connects through Stripe's page, withdraws $100, the transfer shows in Stripe, the SellerAccount
   shows it under Paid out with Stripe's fee, and Traffic → Store sales still shows the money check as OK. Then switch to the live keys.

Stripe's fees on payouts (Express accounts, check Stripe's current price page): a fee per payout (a percentage plus a few cents), a small monthly
fee per seller who was paid that month, and an extra percentage for an instant payout to a debit card. Following Salem's rule, all of them come
out of that seller's withdrawal, and the seller sees the fee before and after.

#### Crypto: ready, not switched on — heres how its ready for implemention if we want to implement it like so

(Salem F: "Comment out all the crypto part … explain how it works in read me … So that way we can discover other options and atleast have this
crypto path ready while keeping it off.") Nothing about crypto shows anywhere on the site today. This is how it would work:

- **Coins and networks:** `uhub-api/server/store/crypto-options.ts` (live, tested, used by nothing yet): Tether (USDT) on Tron (TRC-20) and
  Ethereum (ERC-20). A Tron address must start with T, be 34 characters and pass its base58 checksum; an Ethereum address must be `0x` + 40 hex
  and, with mixed case, pass its EIP-55 checksum. Transaction ids: Tron 64 hex, Ethereum `0x` + 64 hex.
- **The seller** would pick Crypto wallet → coin → network, paste their address twice (both must match and pass the check), and confirm "Send $X
  as Tether on Tron to T…?". Only the public address is kept (it can receive, never spend). The site never holds a wallet, private key or seed phrase.
- **Sending:** 1 USDT = $1.00. The Union sends from its own wallet (an exchange account with an address allow-list, or a hardware wallet). **The
  network fee comes out of the seller's withdrawal** (Salem G): the seller receives the amount minus the fee, and both are shown. Today that send
  would be by hand, which Salem doesn't want, so before switching crypto on, pick a provider that can send by itself (a custody/exchange API with
  per-withdrawal limits), built the same way as Stripe: one key per withdrawal, never retried by itself, logged first.
- **The lines to put back** (all marked `CRYPTO`): the import and `cryptoOpen()` in `withdrawals.ts`; `'crypto'` in `WITHDRAW_METHODS`; the
  commented block in `requestWithdrawal()`; the `methods` / `crypto` lines in `sellerAccount()`; the transaction-id check in
  `completeWithdrawal()`; `withdrawCryptoOpen: false` in `server/site-settings.ts` and `includes/uhub/src/lib/site-settings.ts`; the toggle in
  `SiteSettingsPanel.tsx` (Admin Hub → Site + traffic → Site settings, page 3, user id 1 only); and the Tether boxes in `SellerAccountPanel.tsx`
  (coin and network pickers, two address boxes with "The two addresses are not the same", the warning "A wrong address or network loses the money
  for good", and a confirm before sending). The database columns (`crypto_asset`, `crypto_network`, `crypto_address`) already exist.
- **Check before switching on** (Salem's calls): fees per network (Tron usually about a dollar or a few; Ethereum several dollars or more when
  busy); coins sent to a wrong address or on the wrong network are usually lost for good (the checks catch typos and wrong formats, not a seller
  pasting someone else's real address); records (each transaction id with its withdrawal number and the dollar value that day); legal and tax rules
  (money-transmission and know-your-customer rules, seller tax forms, gains or losses if a coin's price moves); ask an accountant or lawyer first.
  Tether is tied to the dollar but run by a private company, not a bank or the government.
- **Adding another coin or network later:** add it to `CRYPTO_ASSETS` in `crypto-options.ts` (for example USDC on Ethereum and Polygon, both
  `address: 'evm'`); a network with a different address style (Bitcoin, Solana …) needs its own format + checksum + transaction-id check written
  there first, never without a real checksum; add one good and one mistyped address to the crypto test; a coin not worth $1.00 also needs a price
  looked up at send time instead of "1 coin = $1.00".

### 23.5 The whole money path in one list: from purchase to the seller's withdrawal

(Rewritten in 22.047 round 4. Salem, 2026-12-19: "Its sellers responsibility to cover." "Seller covers all costs like so." "The 3% to union
goes last." "Union doesnt pay. Its just a middle man.")

1. **Buyer pays** in the side panel (23.1). Stripe takes its card fee and puts the rest in the Union's Stripe balance. WooCommerce records the
   order and Stripe's real fee for it (order meta `_stripe_fee`, sent to the uHub as `stripe_fee` by `inc/uminion-store-bridge.php`).
2. **The uHub reads the paid order from WordPress** (never trusting the nudge itself) and, for a member's item, writes one `SellerEscrow` row
   with the split from `server/store/seller-split.ts` `splitSale()`:
   - gross = item + its tax + its shipping share (what the buyer paid for that line)
   - minus the line's **sales tax** (`tax_cents`, kept in the ledger account `sales_tax`, never the seller's or the Union's)
   - minus the line's share of **Stripe's card fee** (`card_fee_cents`, rounded UP; ledger account `card_fee`). Stripe's real fee when
     WooCommerce has it (`card_fee_source = 'stripe'`); otherwise an estimate of 2.9% + 30¢ per order (`'estimate'`), replaced by the real
     fee while the sale is still held (`refreshHeldSplits()` in `orders.ts`)
   - = base; **seller = 97% of base, rounded down** (`seller_cents`); **Union = what is left** (`union_cents`, the 3%, worked out last)
   - if tax + fee were ever more than the sale, seller and Union get 0 and the difference is owed by the seller (`seller_debt`)
3. **Bought&NotYetShipped**: the ledger writes the gross into `union_held` with that sale's `escrow_id` (and the buyer's id). The seller's
   SellerAccount shows their share of what that row holds.
4. **Seller ships** and adds 1–5 photos → "Shipped, waiting for approval" (still `union_held`).
5. **User id 1 checks the photos** and releases the EXACT seller amount shown (or denies, step 8). Release moves the `union_held` rows:
   tax → `sales_tax`, fee → `card_fee`, seller amount → `seller` (that seller), Union's 3% → `union`. **The seller amount is now unionDollars**
   (23.6) and one `UnionDollarLog` row "approved" is written in the same step.
6. **Approved: unionDollars** = the seller's `seller` ledger balance; "available" = that minus withdrawals on their way.
7. **Use or withdraw**: spend unionDollars on PixelTickets now (23.6), or Withdraw once Stripe Connect is on (23.4): $100+, once a week,
   Stripe's payout fee comes out of the seller's amount (`fee_cents`); ledger `seller` → `paid_to_seller`; log row "withdrawn".
8. **Denied or refunded sale**: the buyer gets the whole gross back through Stripe (`refunded_to_buyer`). Stripe keeps its card fee on refunds,
   so that fee is the **seller's** to pay: ledger `card_fee` + fee and `seller_debt` − fee. While they owe anything, the seller can't put items
   up, restore items or have their items added to carts, and can't withdraw. They pay it off by hand (23.6). A partial refund works the split out
   again on what is left (the whole card fee stays on the seller's side).

Every step is logged first in `StoreActionLog`; every sale's ledger rows add up to its gross; the `UnionDollarLog` total for each seller must
equal their `seller` ledger total (`moneyCheck()`, shown in Traffic → Store sales).

~~**What the Union pays or absorbs in today's code**~~ (22.047 round 4: Stripe's card fee and sales tax now come out of the seller's side before
the 3%, and a denied sale's card fee is the seller's debt. Salem: "Union doesnt pay.") **What the Union still absorbs:**
- ~~**The cents left by rounding down a payoff.**~~ (22.048: payoffs round UP; the extra is the seller's roundingUpPenaltyFee, so the Union
  absorbs nothing here.)
- **Free PixelTickets** (no money): TheGardenBux's Black tickets and the 1,941 tickets given to user id 3.
- Union stores 01–30 and PixelTickets are the Union's own sales, so their Stripe fee is the Union's normal cost of selling.

### 23.6 unionDollars: what they are, the paper-copy log, using them, paying off what a seller owes, and joining them to Withdraw

(Salem, 2026-12-19: "Lets have the money then appear as a useable inventory item known as: "unionDollars". So if it shows as $100, it still
shows as $100; but as $100 unionDollars" … "when they click "withdraw" itd be "from whatever amount of unionDollars" they have; that would be
equal to 1 us dollar for 1 unionDollar" … "if they wish to use any of their inventory unionDollars … on pixelTickets or other future items;
theyll be able to.")

**What they are.** 1 unionDollar = 1 US dollar. A seller's unionDollars ARE their `seller` account in `WalletLedger` (stored in cents). There
is no second balance to keep in step: the inventory (Home → My Inventory, item `uniondollars`, computed in `server/inventory.ts`), the
SellerAccount box "Approved: unionDollars" and `GET /api/uniondollars` all read the same ledger sum. Code: `server/store/union-dollars.ts`.

**The paper-copy log** (Salem: "log every unionDollar from how it arrived from approval to used where so we paper copy logs"). Table
`UnionDollarLog`: one row for every change, written in the same transaction as the ledger row (`logUnionDollars` / `ledgerRow` in `wallet.ts`),
with `kind` (`opening`, `approved`, `spent`, `withdrawn`, `debt-payoff`), what it was for, the sale / order / withdrawal it belongs to, and the
balance after. Triggers refuse every UPDATE and DELETE, so rows are never edited. `moneyCheck()` fails (`union_dollars_off`) if a seller's log
total ever differs from their ledger total. The seller sees their last 30 rows in the SellerAccount; user id 1 can read anyone's with
`GET /api/store/admin/uniondollars/<userId>`.

**Using them on PixelTickets** (built). ~~Million-Pixel#23 → Option 1 → "Pay with: Card / unionDollars"~~ (22.049, Salem: no switch) Million-Pixel#23 → Option 1: clicking a
pack asks "Use $X of your unionDollars for …?" only when the member's unionDollars cover that pack; OK pays with them, Cancel (or not
enough unionDollars) opens the normal side-panel checkout. Paying with them goes through (`POST /api/uniondollars/pixeltickets`, `spendOnPixelTickets`). The pack's price comes from WooCommerce (published,
purchasable). One transaction: ledger `seller` − price, `union` + price (the Union sold the tickets), log row "spent", tickets added with ref
`uniondollars:<user>:<key>` and ledger source `uniondollars`. `inventory.ts` refuses that ref unless the same transaction already holds the
matching log row, so tickets can't be added this way without the unionDollars really being taken. One `request_key` = one buy; logged first.

**Owing and paying it off** (built; Salem: "They cant sell anymore till its paid off … Its not automatic"). Owing = minus the `seller_debt`
ledger sum (`debtOf`). While owing, `products.ts` refuses new member items and restores, cart/add refuses the seller's items (409 "This
seller's items are paused…"), and Withdraw refuses. The SellerAccount shows a "You owe" box with two buttons (`POST
/api/store/seller-account/pay-debt`):
~~Rounded DOWN, the leftover cents written off by the Union; PixelTickets bought for a payoff not added to inventory.~~ (22.048, Salem: "debts
should be rounded up with a roondingUpPenaltyFee being the reason for rounding up when going to debt. The rounding up being to reach
wholeNumber." and payoff tickets go into the inventory: "of course.")
- **Pay with unionDollars**: takes the owed amount rounded UP to the next whole dollar ($2.14 → $3.00; $2.00 stays $2.00; 33¢ → $1.00). Ledger:
  `seller` − $3.00 (log row "debt-payoff"), `seller_debt` + $2.14, `union` + 86¢ with the reason **roundingUpPenaltyFee**.
- **Pay with PixelTickets**: opens the quick-buy checkout for whole 1-ticket packs ($2 each) covering the owed amount, rounded UP ($2.14 → 2
  packs = $4.00; at most 99). When the paid order arrives the payoff is applied once (`applyDebtPayoffFromOrder`): `seller_debt` + $2.14, and
  of the $4.00 ticket sale, $2.14 counts as the payoff and $1.86 is labelled roundingUpPenaltyFee. **The tickets also go into the seller's
  inventory**, like any bought tickets. `SellerDebtPayoffs.rounding_penalty_cents` keeps the fee.
Either way the debt ends at exactly 0, the Union absorbs nothing, and the SellerAccount shows the fee before they press.

**Changing the rounding:** `roundUpDollars` and `ticketsFor` at the top of `union-dollars.ts` (name of the fee: `PENALTY_NAME`); update
`union-dollars-22047.test.mjs`.

#### Joining unionDollars to Withdraw with Stripe Connect, step by step (for future coders and AI agents)

The pieces are already joined in the code; these steps keep them joined when Stripe Connect is switched on (23.4). Search for the comment
**"CONNECT TO unionDollars"** in `withdrawals.ts` and `SellerAccountPanel.tsx`.

1. **The amount comes from unionDollars only.** `requestWithdrawal()` checks `unionDollarsOf(userId).available` (inside its transaction) and
   refuses more than that, refuses while `debtOf(userId) > 0`, and keeps $100 smallest / once a week. Never read a sale total from anywhere else.
2. **Hold it at once.** The withdrawal row in state `queued` already lowers "available" (`onTheWay`), so the seller can't spend the same
   unionDollars on PixelTickets while it is on its way.
3. **Send it.** In `requestWithdrawal()` (or a worker right after it), make one Stripe Transfer from the Union's Stripe balance to the seller's
   connected account: amount = the withdrawal amount minus Stripe's payout fee (the seller pays it, Salem's rule), idempotency key
   `uminion-withdrawal-<id>`, logged first in `StoreActionLog`, never retried by itself. Save the fee in `fee_cents`.
4. **When Stripe confirms** (webhook `/api/store/stripe-connect-webhook`, signature checked): call `completeWithdrawal(id)`. It moves the money
   `seller` → `paid_to_seller` with `ledgerRow(... kind 'withdrawn')`, which writes the `UnionDollarLog` row in the same transaction, and fills
   the oldest released sales first. **Never write to `WalletLedger` `seller` without going through `ledgerRow` / `moveTo`**, or the log and
   `moneyCheck()` go out of step.
5. **When Stripe fails or reverses it:** `returnWithdrawal(id)`; nothing left the `seller` account, so the unionDollars are usable again.
6. **Turn it on:** `WITHDRAW_READY.stripeConnect = true` in `withdrawals.ts`; the seller's Withdraw button lights up by itself (it reads
   `withdraw_ready`). Update the "refused until Stripe" lines in `seller-withdraw-22047.test.mjs`.
7. **Check:** in test mode, withdraw $100 of unionDollars; the SellerAccount shows $100 less, the log shows "withdrawn −$100.00", Paid out shows
   it with Stripe's fee, and Traffic → Store sales shows the money check OK.

#### Connecting unionDollars to anything else later (members' items, Union Store, mixing with a card): NOT built, step by step

~~#### Buying members' items with unionDollars (NEXT, not built)~~ (22.049, Salem, 2026-12-19: "Users can only use unionDollars for
pixelTickets for now." … "We'll build pay with uniondollars for anything else another time. Just make sure readme explains how to create such
connections when its time to connect unionDollars for other stuff." Mixing unionDollars and a card on one cart, and Union Store items 01–30:
"nope. Not yet. Only pixelTickets can unionDollars be used on for now. Everything else is regular checkout." The payment method and its
functions.php line: "add it as a comment inside the readme for when we integrate it for unionDollars".)

**Today:** unionDollars pay for PixelTickets only (`POST /api/uniondollars/pixeltickets`, `spendOnPixelTickets` in `union-dollars.ts`).
Everything else goes through the normal side-panel checkout with a card. Nothing below exists in the code yet.

**The rules every new connection must keep** (the same as the PixelTickets one):
- The amount leaves only the buyer's own `seller` ledger account (their unionDollars), checked inside ONE transaction against
  `unionDollarsOf(userId, trx).available` (withdrawals on their way already count as used).
- Every `seller` row goes through `ledgerRow(...)` / `moveTo(...)` in `wallet.ts`, so the `UnionDollarLog` row is written in the same
  transaction (kind `spent`, with what it bought and the order id). Never insert into `WalletLedger` `seller` any other way.
- Logged first in `StoreActionLog`; one `request_key` (or one WooCommerce order id) = one payment, never twice, never retried by itself.
- `moneyCheck()` must stay true; the umiMail goes through `store/store-mail.ts` so its copy is kept.
- A refund goes back as unionDollars (log row kind `refund`), never to a card.

**Step by step: "Pay with unionDollars" at the WooCommerce checkout** (members' items first; Union Store items are the same steps with the
whole line going to `union` instead of escrow):
1. New file `wp-content/themes/astra-child/inc/uminion-uniondollars-gateway.php`: a WooCommerce payment method (a class extending
   `WC_Payment_Gateway`, id `uminion_uniondollars`, title "Pay with unionDollars"). `is_available()` is true only when the shopper is logged
   in to the uHub and uhub-api says their unionDollars cover the cart total (ask `GET /api/uniondollars` through the store bridge with the
   member's uHub id; never trust a number from the browser).
2. Register it in that same file:
   ```php
   add_filter('woocommerce_payment_gateways', function ($gateways) { $gateways[] = 'Uminion_UnionDollars_Gateway'; return $gateways; });
   ```
3. **Switch it on in `functions.php` (protected: only with Salem's OK).** This is the one line to add, next to the other `require_once` lines
   of the child theme's `inc/` files (never near the enqueue code or the template header):
   ```php
   // 22.049 (for later, Salem's OK needed): unionDollars as a WooCommerce payment method. README 23.6 "Connecting unionDollars to anything else later".
   // require_once get_stylesheet_directory() . '/inc/uminion-uniondollars-gateway.php';
   ```
   Until then the file can sit in the repo and nothing loads it.
4. `process_payment($order_id)` in the gateway calls uhub-api inside Docker (the store bridge's one-time code, like the order nudge):
   `POST /api/store/internal/uniondollars/pay-order` with only the order id. uhub-api re-reads the order from WordPress (never trusting the
   call's body), then in one transaction: buyer's `seller` − total (log `spent`, order id), and for each member line `union_held` + its gross
   (the normal escrow: ship, photos, release). For Union Store lines the money goes to `union`. Logged first, key `ud-order:<order id>`.
   If there isn't enough, nothing moves and the gateway answers "not enough unionDollars" (the order stays unpaid).
5. WordPress marks the order paid; the normal delivery (`deliverPaidOrder`) runs. There is no Stripe card fee on such an order, so
   `card_fee` is 0 for its lines (set `card_fee_source = 'uniondollars'`).
6. Refunds: `handleRefunds` sees `payment_method = uminion_uniondollars` and gives the refund back as unionDollars (kind `refund`), not to a card.
7. **Mixing unionDollars and a card on one cart** (only if Salem says so later): WooCommerce pays an order with one method. Either split it into
   two orders (the unionDollars part and the card part), or take unionDollars as a store credit (a negative fee line "unionDollars used: −$X")
   held for 30 minutes and given back if the card payment fails. Both need their own tests; the store-credit way is simpler for buyers.
8. **Tests** (copy `tests/union-dollars-22047.test.mjs`): a buyer with too little is refused and nothing moves; two "Place order" presses pay
   once; the seller's escrow is made with `card_fee = 0`; a refund comes back as unionDollars; `moneyCheck()` true; the umiMail copy is kept.
9. README: a new 22.0NN entry, and change "Today" above.

#### Terms text to paste (the Terms page lives in the database; user id 1 edits it in the uHub)

> **Selling, unionDollars and fees.** When you sell an item through the uminion stores, The unionHouse holds the buyer's payment until you show
> it was shipped. Sales tax and the card processor's fee come out of the sale first; you receive 97% of what is left, and The unionHouse keeps
> 3%. Your share arrives as unionDollars (1 unionDollar = 1 US dollar), which you can spend on the site or withdraw to your bank account or debit
> card once withdrawals are open (smallest withdrawal $100, once a week; the payout fee comes out of your withdrawal). If a sale is denied or
> refunded, the buyer gets everything back and you owe the card processor's fee that was kept; you can't sell or withdraw until you pay it off
> in your SellerAccount. A payoff is rounded up to the whole dollar (or to whole PixelTicket packs); the extra is a roundingUpPenaltyFee, and
> PixelTickets bought to pay it off go into your inventory. Every unionDollar you receive, spend or withdraw is recorded and kept, and so is a
> copy of every store umiMail we send you (receipts, sale, shipping, approval, refund, payoff and withdrawal notices).

## 24. The Android and iPhone apps, step by step (2026-12-19)

(Salem D: "update in the readme step by step instructions on how to implement this as an app for android and apple … Id like to move towards it
now as the main new focus.") The apps are already built as a thin shell (21.017): `apps/uminion-app/` (Capacitor 9, app id `com.uminion.app`,
name "Uminion"). It opens https://www.uminion.com/?source=app inside the app and adds `UminionApp/1.0` to its browser name, so the site knows it is
inside the app (`includes/uhub/src/lib/native-app.ts`). **Because the app shows the live website, every website update reaches the apps at once;
a new app build is only needed when the shell itself changes** (icon, name, permissions, version number). Store rules that shape it are in 21.021.

### 24.1 What you need first (one time)
1. **Google Play Console** account (play.google.com/console, one-time fee) and **Apple Developer Program** (developer.apple.com/programs, yearly
   fee), both in the Union's name. An organisation needs a D-U-N-S number (free from Dun & Bradstreet; Apple links to it). This takes days, so
   start here.
2. A **reviewer test account** on the site: a normal member account (not an admin) for Google's and Apple's reviewers.
3. The store pages the forms ask for already exist: https://www.uminion.com/privacy-policy.html and https://www.uminion.com/delete-account.html.

### 24.2 Android (no computer needed: GitHub builds it)
1. **Make the upload key once.** On any computer with Java (or ask someone you trust to do it with you):
   `keytool -genkeypair -v -keystore uminion-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias uminion`.
   Keep the file and both passwords in your password manager; never put them in the repo (it is public).
2. **Give GitHub the key.** github.com → the repository → Settings → Secrets and variables → Actions → New repository secret, four times:
   `UMINION_ANDROID_KEYSTORE_BASE64` (the .jks file turned into text: `base64 -w0 uminion-upload.jks`), `UMINION_ANDROID_KEYSTORE_PASSWORD`,
   `UMINION_ANDROID_KEY_ALIAS` (`uminion`), `UMINION_ANDROID_KEY_PASSWORD`.
3. **Build it.** github.com → Actions → "Build the Android app (manual)" → Run workflow (pick the branch) → wait about 10 minutes → open the run →
   Artifacts → download `uminion-android`. Inside: a `.aab` (for Google Play) and a debug `.apk` (to install on an Android phone and try).
4. **Try it on a phone:** send the `.apk` to an Android phone, open it, allow "install unknown apps" for that once. Log in, play UnionRadio, open
   the stores and Million-Pixel (Option 1's packs are hidden inside the app on purpose: digital goods must be bought on the website, 21.021).
5. **Create the app in Play Console:** Create app → name "Uminion", app, free. Fill in: App access (the reviewer account), Ads (no), Content
   rating questionnaire (answer honestly; the +18 areas mean Mature/18+), Target audience (~~13 and over, or 18+~~ 18 and over only, 22.057), Data safety (21.021 lists the
   answers), Data deletion (the delete-account page; leftovers are erased 30 days later, purchase records kept for tax law).
6. **Store listing:** short and full description, the icon (`apps/uminion-app/resources/icon.png`), at least two phone screenshots, and a
   feature graphic (1024 × 500).
7. **Upload:** Testing → Internal testing → Create release → upload the `.aab` → add your own Google account as a tester → install it from the
   Play Store link. Google signs the final app for you (Play App Signing) the first time.
8. **Go public:** once internal testing looks right, Production → Create release (the same `.aab` or a new one) → Send for review. New personal
   developer accounts must first run a closed test with a number of testers for some days; Play Console says exactly what it wants.
9. **Every later app build:** raise `versionCode` by 1 (and `versionName` if you like) in `apps/uminion-app/android/app/build.gradle`, then repeat
   steps 3 and 7. Website changes need no new build.

### 24.3 iPhone (needs a Mac, or a cloud Mac service)
Apple only builds iPhone apps on a Mac with Xcode. Without a Mac, use a **cloud Mac build service** such as Codemagic (works from a web page, connects to
GitHub and to App Store Connect); a rented Mac or a friend's Mac also works.
1. **App Store Connect** (appstoreconnect.apple.com) → Apps → + → New App: platform iOS, name "Uminion", bundle id `com.uminion.app` (register it
   first in developer.apple.com → Certificates, Identifiers & Profiles → Identifiers), SKU `uminion-app`.
2. **With Codemagic:** sign in with GitHub → add the repository → choose "Capacitor/iOS" (or a custom workflow) with the project folder
   `apps/uminion-app` → in Codemagic's settings connect App Store Connect with an **App Store Connect API key** (App Store Connect → Users and
   Access → Integrations → App Store Connect API → + → role App Manager; download the key once and give it to Codemagic, never the repo) → let it
   handle signing automatically → the build steps are `npm ci`, `npx cap sync ios`, then build and sign `ios/App/App.xcodeproj` (scheme `App`) →
   publish to App Store Connect. Codemagic's free monthly minutes are usually enough for a first build.
3. **With a Mac instead:** install Xcode from the App Store and Node.js; in `apps/uminion-app` run `npm ci` and `npx cap sync ios`; open
   `ios/App/App.xcodeproj` in Xcode; Signing & Capabilities → pick the Union's team; Product → Archive → Distribute App → App Store Connect → Upload.
4. **TestFlight:** in App Store Connect → the app → TestFlight, add yourself as a tester and install it with the TestFlight app on your iPhone. Check
   the same things as on Android (log in, UnionRadio, stores, recordings, camera for Go-Live!).
5. **App Store page:** description, keywords, support URL (https://www.uminion.com), privacy policy URL, iPhone screenshots in the sizes App Store Connect asks for,
   App Privacy answers (21.021), age rating (expect 17+ with the +18 areas), the reviewer account, and in the review notes say what the app adds
   beyond the website (camera and microphone for Go-Live! and recordings, maps, member community), because Apple refuses apps that are "just a
   website" (guideline 4.2; 21.021).
6. **Submit for review.** Apple's answer usually comes within a few days. If they ask for changes, they say which guideline.
7. **Every later app build:** raise the version in Xcode (or Codemagic's build number setting), build, upload, submit. Website changes need no new build.

### 24.4 What would make the apps stronger next (ideas, not quests)
Push notifications for umiMail and UnionRadio live shows (Quest 65), saving episodes to listen offline (Quest 130), and the volume buttons voting
on what is playing (Quest 152). Each one also helps Apple see the app as more than a website.

### 24.5 Store review: what is ready, what is Salem's, and what the stores may refuse (2026-12-20, 22.057)
**Ready in the code:** the app shell (`apps/uminion-app`, Android + iOS folders, app id `com.uminion.app`), the Android build on GitHub
(Actions → "Build the Android app (manual)"), the privacy page and the delete-account page (both at www.uminion.com), Delete My Account inside the
app (Settings), Report + Block on chat, direct messages, profiles, World Feed, comments, MemeBox (22.057), TheGardenBux, UnionRadio#15 and UmiMatch,
an 18+ gate on UmiMatch, and no PixelTicket buying inside the apps.

**Salem's own steps (only the account owner can do them):** the Google Play Console account and the Apple Developer Program (with a D-U-N-S
number for the Union), the Android upload key (24.2 step 1) and the four GitHub secrets, a Mac or a cloud Mac service (Codemagic) for iPhone,
store listings (descriptions, screenshots, the icon), the Data safety (Google) and App Privacy (Apple) forms from the privacy page and 21.021, the
age rating questionnaires, and a normal (not admin) reviewer account.

**What the stores may refuse, and what to do:**
1. **Ages: settled 18+** (Salem, 2026-12-20: "Whole website should say in privacy page 18+"). The privacy page ("Children") and the sign-up box
   (`features/auth/AuthModal.tsx` `termsText`, "you agree (that you are 18+ …)") both say 18. Store forms: Apple age rating 18+, Google Target
   audience 18 and over only, content rating answered honestly (dating, mature content).
2. **Terms with a zero-tolerance line (Apple 1.2).** Apple wants the Terms members agree to at sign-up to say objectionable content and abusive
   members aren't tolerated. Text to paste into the Terms page (user id 1 edits it in the uHub):
   > **Community rules.** There is no tolerance for objectionable content or abusive members on Uminion: no hate, harassment, threats, sexual
   > content involving minors, spam or scams. You can report any post, message or member and block anyone. The admin reviews reports within 24
   > hours, removes content that breaks these rules and can ban the member who posted it.
   Apple also expects reports to be acted on within 24 hours. **Done in the code (22.057):** the same rules are in the sign-up box members tick
   (`termsText`, "COMMUNITY RULES:>"). The Terms page itself (uHub button 9999, page 715) lives in the uHub database: paste it there (24.6 step A3).
3. **"Just a website" (Apple 4.2, the biggest Apple risk).** Apple can refuse an app that only shows a website, because people could open the
   same site in Safari. Our app shows the live site, so the reviewer may say "this is a website, not an app". What helps: telling them in the
   review notes what the app does that Safari can't do as well (recording with the camera and microphone for UnionRadio and Go-Live!, maps,
   the member community), and, the strongest fix, phone notifications (Quest 65: a new umiMail or a live show makes the phone buzz). If Apple
   refuses under 4.2, we add notifications and send it again; Google rarely refuses for this. **Built in v3.7 (22.058):** phone notifications
   (umiMail, friends' messages, chat replies; members choose in Settings → Phone notifications), the phone's own share menu, and Take photo /
   Record video straight from the camera. Notifications start once Salem adds the keys (24.7).
4. **Digital items (Apple 3.1.1, Google Payments policy).** PixelTickets are digital, so the apps don't sell them (packs hidden, checkout
   refuses them with "PixelTickets aren't sold inside the app yet.", and since 22.057 no "buy it on the website" line). Physical store items with Stripe are allowed. Tickets bought on the website
   can be used in the app; Apple's rule 3.1.3(b) says such items should also be buyable in the app, so a strict reviewer may ask for it. Options:
   (a) keep as is and explain in the review notes that the app sells no digital items (simplest, no fees); (b) add Apple and Google in-app
   purchases for PixelTicket packs (they keep 15–30%; needs a plugin such as RevenueCat and server checks before tickets are added); (c) in the
   US only, a link out to the website's checkout (Apple's US rules allow it since 2025; Google has its own US programme). unionDollars spending
   stays on PixelTickets only (Salem), so it is hidden in the apps too.
5. **UmiMatch (dating):** 18+ gate, report and block exist. The age rating questions about dating and mature content must be answered yes.

### 24.6 Everything, from zero to live in both stores, step by step (2026-12-20, 22.057)
(Salem: "What are the step by step instructions for entirety of getting these up on app stores. Step by step without missing anything.")
This replaces nothing above; it puts every step in order. Only the account owner can do these steps. Allow 2–4 weeks in total: account checks
take days, Google's closed test takes 14 days for a new personal account, and each review takes 1–7 days.

**A. Get ready (once)**
1. **Decide whose name the apps go under.** As an **organisation** (the Union) the stores show the Union's name, but you need a legal
   organisation and a free **D-U-N-S number** (request it from Dun & Bradstreet; Apple has a lookup page that links to it; it can take up to
   2 weeks). As an **individual** the stores show your own legal name, and no D-U-N-S is needed. Use the same choice for both stores.
2. **Make a store reviewer account** on www.uminion.com: a normal member account (not an admin), with a profile picture, one MemeBox post and
   one chat message, so reviewers can see reporting and blocking. Save its username and password in your password manager.
3. **Put the Community rules on the Terms page** (Apple checks for them). Log in to www.uminion.com as your top admin (user id 1) → open the uHub
   → under the 10,000 buttons, type **715** in the "Page __ of 715" box → press **Button 9999** (Terms of Use & Service) → **Update?** → paste
   the Community rules paragraph from 24.5 item 2 → **Save?** → make sure the button next to it says **Enabled** (green), so everyone can open
   the page. (The same rules are already in the sign-up box.)
4. **Check the two store pages open on a phone:** https://www.uminion.com/privacy-policy.html and https://www.uminion.com/delete-account.html.
   They go live when this update is pushed and deployed.
5. **Pick a public contact email** for the store pages (both stores show it to everyone) and the support web address
   (https://www.uminion.com).
6. **Ready-made pictures** (in the repository, `apps/uminion-app/resources/`): `icon.png` (1024 × 1024, Apple), `store/play-icon-512.png`
   (512 × 512, Google), `store/play-feature-graphic-1024x500.png` (Google's banner). **Screenshots** you take yourself, below.
7. **Write the descriptions once** (both stores use them): an app name ("Uminion"), a short line of up to 30 characters for Apple's subtitle
   and up to 80 for Google's short description (for example "Your Union's radio, stores, MemeBox and chat"), and a longer description of what
   members can do (UnionRadio#15, unionTV, Go-Live!, the stores, MemeBox, TheGardenBux, chat rooms, UmiMatch for adults, the Pantry Finder).

**B. Android: Google Play** (do 24.7 part A first, so the first Android build already has phone notifications)
1. **Make the Google Play developer account:** play.google.com/console → sign up with a Google account you will keep → choose organisation or
   personal (A1) → pay the one-time US $25 fee → verify your identity (photo ID) and phone number when asked. Wait for the approval email.
2. **Make the upload key (once, from your phone, through the VPS):** Hostinger → your VPS → Browser terminal, then type:
   `docker run --rm -it -v /root/appkey:/k eclipse-temurin:21 keytool -genkeypair -v -keystore /k/uminion-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias uminion`
   It asks for a password (type it twice; use a long one from your password manager), then name and organisation questions (any honest
   answers), then "yes". Then type `base64 -w0 /root/appkey/uminion-upload.jks` and copy the long line it prints into a secure note in your
   password manager, together with the password and the word `uminion` (the alias). **That note is the key and its only backup:** losing it
   means asking Google for a new upload key. Then delete the file from the VPS: `rm -r /root/appkey`.
3. **Give GitHub the key:** github.com → the repository → Settings → Secrets and variables → Actions → **New repository secret**, four times:
   `UMINION_ANDROID_KEYSTORE_BASE64` = the long line; `UMINION_ANDROID_KEYSTORE_PASSWORD` = the password; `UMINION_ANDROID_KEY_ALIAS` =
   `uminion`; `UMINION_ANDROID_KEY_PASSWORD` = the same password (keytool uses one password for both unless you gave two).
4. **Build the app:** github.com → the repository → **Actions** → "Build the Android app (manual)" → **Run workflow** → pick `main` → wait
   about 10 minutes for the green tick → open the run → **Artifacts** → download `uminion-android`. Inside: a `.aab` (for Google Play) and a
   `.apk` (to try on a phone).
5. **Try it on an Android phone:** open the `.apk`, allow "install unknown apps" once, then check: log in, sign up shows the Community rules,
   UnionRadio plays, a recording works (microphone permission), Go-Live! (camera permission), the stores and a checkout with Stripe, MemeBox
   Report, Settings → Delete My Account opens. Take **at least 2 phone screenshots** (4–8 is better) while you are in it.
6. **Create the app:** Play Console → **Create app** → name "Uminion", default language, App (not game), Free, tick the declarations → Create.
7. **Fill in "App content"** (Play Console → Policy → App content; each item has a Start button):
   - **Privacy policy:** https://www.uminion.com/privacy-policy.html
   - **App access:** "All or some functionality is restricted" → add the reviewer account's username and password (A2) and say "Log in from
     the top of the page".
   - **Ads:** No ads.
   - **Content rating:** start the questionnaire, category Social/Communication; answer honestly: members talk and share pictures and videos,
     there is a dating area for adults, some areas are marked 18+, members can buy physical items. It gives the rating automatically.
   - **Target audience and content:** **18 and over only**.
   - **News app:** No. **Government app:** No. **Health:** none. **Financial features:** none (sellers' withdrawals are switched off; answer
     again if they are switched on later).
   - **Data safety:** use the answers in README 21.021 together with the privacy page: you collect account details (username, email, phone if
     given), what members post (messages, photos, videos, audio), purchase history, approximate location for UmiMatch, app activity counts,
     crash/error records, and **Device or other IDs** (the phone's notification address, for app functionality, since v3.7); data is sent
     over HTTPS (encrypted in transit); people can ask for deletion; payment details go to Stripe.
   - **Data deletion:** https://www.uminion.com/delete-account.html; account deletion also works inside the app (Settings → Delete My Account).
   - **Advertising ID:** No.
8. **Store listing** (Play Console → Grow users → Store presence → Main store listing): name, short and full description (A7), the 512 icon,
   the feature graphic, the phone screenshots, category **Social**, the contact email (A5) and website. Save.
9. **Countries:** Production → Countries/regions → add the countries you want (for example United States only at first).
10. **Internal test first (quick, no review):** Test and release → Testing → **Internal testing** → Testers → create a list with your own
    Google account → Create new release → upload the `.aab` → accept **Play App Signing** when asked (Google keeps the final signing key) →
    release name "1.0" → Save → Review → Start rollout. Open the tester link on your Android phone and install it from the Play Store.
11. **Closed test (needed for a NEW personal account):** Google requires personal accounts made after November 2023 to run a closed test with
    **at least 12 testers who stay opted in for 14 days in a row** before you can go to Production. (An organisation account skips this.)
    Testing → **Closed testing** → create a track → add testers by email (12 or more people with Android phones and Google accounts; members
    of the Union are fine) → upload the same `.aab` → send it for review → share the opt-in link with the testers and ask them to install it
    and keep it for 14 days. Play Console shows a counter.
12. **Apply for Production:** when Play Console says you can (Dashboard → "Apply for production"), answer its short questions about the test,
    then Production → **Create new release** → add the `.aab` (or a newer one) → release notes ("First release") → **Send for review**.
    Review usually takes 1–7 days. When approved, it goes live (you can choose "managed publishing" to press the button yourself).

**C. iPhone: Apple App Store** (do 24.7 part B after step C3, before the first build)
1. **Join the Apple Developer Program:** developer.apple.com/programs → **Enroll** → sign in with an Apple ID that has two-factor sign-in on →
   organisation (with D-U-N-S) or individual (A1) → pay US $99 a year. Wait for the approval email (a day to two weeks; organisations get a
   phone call to check).
2. **Agreements:** appstoreconnect.apple.com → **Business** (Agreements, Tax and Banking) → make sure the Free Apps agreement is active. (Banking
   and tax forms are only needed if the app itself ever sells something through Apple.)
3. **Register the app's ID:** developer.apple.com → Account → Certificates, Identifiers & Profiles → **Identifiers** → + → App IDs → App →
   description "Uminion", Bundle ID **Explicit** `com.uminion.app` → Continue → Register.
4. **Create the app record:** App Store Connect → **Apps** → + → New App → iOS, name "Uminion" (if taken, "Uminion Union"), primary language,
   bundle ID `com.uminion.app`, SKU `uminion-app`, Full access → Create.
5. **Build it without a Mac, with Codemagic** (codemagic.io; free minutes each month are usually enough):
   1. App Store Connect → Users and Access → **Integrations** → App Store Connect API → **+** → name "Codemagic", access **App Manager** →
      Generate → **Download API Key** (it downloads once only) and note the **Issuer ID** and **Key ID** shown on that page.
   2. codemagic.io → sign up with GitHub → **Add application** → the repository → type **Ionic Capacitor** (or "Other").
   3. Codemagic → Teams/Personal settings → **Integrations** → Developer Portal → **Connect** → paste the Issuer ID and Key ID and upload the
      key file. (Never put that key in the repository: it is public.)
   4. In the app's workflow settings: project path `apps/uminion-app`; build for **iOS**; a "pre-build" script of `npm ci` and
      `npx cap sync ios`; Xcode project `ios/App/App.xcodeproj`, scheme `App`; **Code signing → Automatic**, bundle ID `com.uminion.app`,
      distribution **App Store**; Xcode version **latest** (Apple refuses uploads made with old versions); **Distribution → App Store
      Connect → Publish**, with "Submit to TestFlight" ticked; build number set automatically.
   5. **Start new build.** About 15–25 minutes later the build shows in App Store Connect → the app → **TestFlight** (Apple checks it first,
      usually within an hour).
   (With a Mac instead: install Xcode and Node.js; in `apps/uminion-app` run `npm ci` and `npx cap sync ios`; open `ios/App/App.xcodeproj`;
   Signing & Capabilities → your team; Product → Archive → Distribute App → App Store Connect → Upload.)
6. **Try it with TestFlight:** App Store Connect → TestFlight → Internal Testing → + → add yourself → install the **TestFlight** app on your
   iPhone → open the invite → install Uminion. Check the same list as B5 and take screenshots: Apple needs screenshots from a **6.9-inch
   iPhone** (iPhone 16/17 Pro Max or Plus size; 1320 × 2868 or 1290 × 2796) and, because the app also runs on iPads, from a **13-inch iPad**
   (2064 × 2752 or 2048 × 2732). Without those phones, Codemagic or a friend's device can take them; or ask me to make the app iPhone-only, so
   iPad screenshots aren't needed.
7. **Fill in the App Store page** (App Store Connect → the app → the "1.0 Prepare for Submission" page and the left menu):
   - **Screenshots**, **subtitle**, **description**, **keywords** (for example: union, radio, community, memes, chat, store), **support URL**
     https://www.uminion.com, **marketing URL** (optional), **copyright** (for example "2026 Uminion Union").
   - **App Information:** category **Social Networking**, content rights "Yes, I have the rights" (the app shows your own site).
   - **Age Rating:** answer the questions honestly (user-generated content: yes; dating: yes; mature or suggestive themes: yes, in 18+
     areas). Expect **18+**.
   - **App Privacy:** privacy policy URL https://www.uminion.com/privacy-policy.html; then "Get Started" and tick the same kinds of data as
     Google's Data safety (B7): contact info (email, phone), user content (messages, photos, videos, audio), purchases, coarse location
     (UmiMatch), usage data, diagnostics and **Identifiers → Device ID** (the phone's notification address, since v3.7); all **linked to
     the user**, **not used for tracking**.
   - **Pricing and Availability:** Free; the countries you want.
   - **App Review Information:** the reviewer account (A2), your name, phone and email for Apple to reach you, and these **review notes**:
     "Uminion is a members' community app for a union. Members get phone notifications for umiMail, messages from friends and replies in
     chat rooms (each switchable in Settings → Phone notifications), record and listen to UnionRadio#15 shows (microphone), go live with
     video (camera), take photos and videos straight from the camera for MemeBox and TheGardenBux posts, share posts through the phone's own
     share menu, chat in rooms, find food pantries on a map, and buy physical union merchandise (paid with Stripe; no digital items are sold
     in the app). Every post, message and member can be reported (flag button) and blocked; reports
     reach the admin, who acts within 24 hours. The dating area (UmiMatch) and the whole app are for adults 18+. Accounts can be deleted in
     Settings → Delete My Account."
   - **Build:** in the "Build" box press + and pick the TestFlight build.
   - **Version release:** manual or automatic after approval.
8. **Submit:** **Add for Review** → **Submit to App Review**. The answer usually comes within 1–3 days by email.

**D. If a store refuses the app**
1. Read the message in Play Console (Policy status / Inbox) or App Store Connect (**App Review** / Resolution Center). It names the rule.
2. Send it to me word for word; most fixes are in the website (no new app build), some need a new build (then B4/C5 again with a higher
   version number).
3. Reply in the same place saying what changed, and send it again. If you think they misunderstood, you can reply with an explanation
   instead; Apple also has an appeal form (developer.apple.com/contact/app-store, "Appeal an App Review decision").
4. Likely ones and their fixes: Apple 4.2 "just a website" (24.5 item 3: phone notifications); a missing or broken reviewer login (check A2
   still works); screenshots that don't match the app; Data safety / App Privacy answers that don't match the privacy page.

**E. Updates later**
1. **Website changes reach both apps at once.** Push and deploy as usual; no new app build and no review.
2. **A new app build** is only needed when the app shell changes (name, icon, permissions, a new phone feature like notifications):
   - Android: raise `versionCode` by 1 (and `versionName`, for example "1.1") in `apps/uminion-app/android/app/build.gradle`, push, then B4 →
     Play Console → Production (or a test track) → Create new release → upload → Send for review.
   - iPhone: raise `MARKETING_VERSION` (for example 1.1) in Xcode or Codemagic's settings (the build number rises by itself), C5 → in App
     Store Connect press + next to "iOS App" to make version 1.1 → pick the build → Submit for Review.
3. **Yearly:** renew the Apple Developer Program (US $99), and answer Google's yearly target-version notice (raise `targetSdkVersion` in
   `apps/uminion-app/android/variables.gradle` when Google asks; it is 37 today).
4. **When the site starts collecting something new,** update the privacy page, Google's Data safety and Apple's App Privacy the same day.

### 24.7 Phone notifications: the keys only Salem can make (2026-12-20, 22.058, v3.7)
The code is ready (README 22.058). Notifications start the moment these keys are in place: no code change, no restart (the server looks for
them every minute). Keys are passwords for sending notifications: **never put them in GitHub** (the repository is public), except the one
file in A3, which is meant to sit inside the app.

**A. Android (Google's Firebase), about 10 minutes**
1. Go to **console.firebase.google.com** and sign in with the same Google account as the Play Console → **Create a project** → name
   "Uminion" → turn Google Analytics **off** → Create project.
2. On the project's page press **Add app** → the Android robot → Android package name **com.uminion.app**, nickname "Uminion" →
   **Register app** → **Download google-services.json** → press Next / Continue to the end (the code steps are already done).
3. Open the downloaded file on your phone (Files app; if it won't open, rename it to end in `.txt`), **Select All → Copy**. Then
   github.com → the repository → Settings → Secrets and variables → Actions → **New repository secret** → Name
   `UMINION_ANDROID_GOOGLE_SERVICES_JSON` → paste → **Add secret**. Every Android build from now on includes it.
4. Back in Firebase: the gear next to "Project Overview" → **Project settings** → **Service accounts** → **Generate new private key** →
   Generate key. A second file downloads (a long name ending in `.json`). **This one is secret.**
5. Put it on the server: Hostinger → your VPS → **Browser terminal**, type this line and press Enter:
   `docker exec -i $(docker ps --format '{{.Names}}' | grep -m1 uhub-api) sh -c 'mkdir -p /app/data/push-keys && cat > /app/data/push-keys/firebase-service-account.json' <<'EOF'`
   then paste the whole text of that second file, press Enter, type `EOF` and press Enter.
6. Delete the downloaded secret file from your phone (or keep it only in your password manager).

**B. iPhone (Apple's push service), about 10 minutes**
1. developer.apple.com → Account → Certificates, Identifiers & Profiles → **Identifiers** → `com.uminion.app` → tick **Push Notifications**
   → Save.
2. **Keys** → **+** → name "Uminion push" → tick **Apple Push Notifications service (APNs)** → Configure: environment **Sandbox &
   Production**, key restriction **Team Scoped (All Topics)** → Save → Continue → **Register** → **Download** (Apple lets you download it
   only once). The file is called `AuthKey_` + the **Key ID** + `.p8`. Write down the Key ID (also shown on the page) and your **Team ID**
   (Account → Membership details).
3. Open the key file's text on your phone: in the Files app, long-press it → Rename → add `.txt` to the end → open → Select All → Copy.
4. Put it on the server (Browser terminal). In the first line, replace `XXXXXXXXXX` with your Key ID, keeping Apple's file name:
   `docker exec -i $(docker ps --format '{{.Names}}' | grep -m1 uhub-api) sh -c 'mkdir -p /app/data/push-keys && cat > /app/data/push-keys/AuthKey_XXXXXXXXXX.p8' <<'EOF'`
   paste the key text, press Enter, type `EOF`, Enter. Then the Team ID (replace `YOURTEAMID`):
   `docker exec -i $(docker ps --format '{{.Names}}' | grep -m1 uhub-api) sh -c 'cat > /app/data/push-keys/apple-team-id.txt' <<'EOF'`
   then type your Team ID, Enter, `EOF`, Enter.
5. Delete the key file from your phone (or keep it only in your password manager).

**C. Check it works**
1. Signed in on www.uminion.com as user id 1, open **https://www.uminion.com/api/push/admin/status**. It shows `"ready": {"android": true,
   "ios": true}` once both sets of keys are in, how many phones signed up, and how many notifications went out.
2. Install the app (B5 or C6 in 24.6), sign in, answer **Allow** when it asks about notifications, then from another account send yourself a
   umiMail: the phone buzzes. Settings → Phone notifications has the three switches.
3. To check the files are there: `docker exec $(docker ps --format '{{.Names}}' | grep -m1 uhub-api) ls -l /app/data/push-keys`.

**If a key is ever exposed:** Firebase → Service accounts → delete that key and generate a new one; Apple → Keys → revoke it and make a new
one; then repeat A5 or B4 with the new file. The keys live on the data volume, so deploys keep them.

## 25. Share buttons and their links: what each one shares, the link it makes, and what opens (2026-12-20)

(Salem: "Make sure the readmes explain the sharebuttons and their paths and how theyre used so future coding ai aigents and coders can read it
and know it.") Every Share button on the site works the same way, so a new one should copy it.

### 25.1 How every Share button works

1. **The button** builds a link to the site's own front page plus one query word, for example `https://www.uminion.com/?uhubmeme=123`
   (`window.location.origin`, so the preview makes `http://localhost:4002/...` links).
2. **Pressing it** opens the phone's own share sheet (`navigator.share`). Where there is none (most computers) the link is copied, and a short
   notice says "Link copied…". Both live in `shareProduct()` / `shareLink()` in `includes/uhub/src/lib/product-share.ts`; every other share helper
   calls `shareLink()`.
3. **Opening the link:** `includes/uhub/src/App.tsx` reads the query word once when the page loads (one `useEffect` per kind), remembers what it
   points at in a small module-level "pending" value, opens the uHub (`openHub()`, which a PermaBanned visitor never gets) and removes the word from
   the address bar (`history.replaceState`), so a reload doesn't open it again.
4. **The uHub** (`features/profile/MainUhubFeatureV001ForMyProfileModal.tsx`) switches to the right screen when it opens; the feature itself then
   takes the pending value and shows the exact item. Nothing about the item is trusted from the link: the item is always fetched from the server,
   which answers 404 when it was removed and refuses what the visitor may not see.
5. **Never use `?product=`** (WooCommerce owns it and would open its own product page) or any other word WordPress or WooCommerce already uses.

### 25.2 Every Share button today

| Share button (where it sits) | Link | What opens | Code |
|---|---|---|---|
| Product close-up, under the X top right | `?uhubproduct=<product id>` or `?uhubproduct=c<carousel item id>` | that product's close-up | `lib/product-share.ts`, `GET /api/products/shared/:key` (products.ts) |
| Million-Pixel#23, under the layer 10 button, icon only (22.055) (also the welcome umiMail's button) | `?uhubopen=millionpixel` | Million-Pixel#23, like the palm-tree button | `lib/product-share.ts` (`placeShareLink`, `OPEN_PLACE_EVENT`) |
| Every MemeBox post: the small card (bottom right), the close-up opened by clicking a post (far right of Prev · Random · Next) and the favourites close-up; emoji only (22.054) | `?uhubmeme=<post id>` | UnionNews#14; the first MemeBox opens that post's close-up | `lib/post-share.ts`, `GET /api/memes/posts/shared/:id` (memes.ts) |
| Every TheGardenBux post, very bottom right (beside "Edited") | `?uhubgarden=<post id>` | TheGardenBux, on that post | `lib/post-share.ts`, `GET /api/gardenbux/posts?first=<id>` (gardenbux.ts) |
| Every uHome-Hub chatroom, very bottom right (under the message box) | `?uhubchat=<page>-<room>` (page 1–30, room 1–7; page 10 has rooms 1–3) or `?uhubchat=u<member room id>` | that Sister Union page's chat window, on that room | `lib/post-share.ts`, `GET /api/chatrooms/:id` (user-chatrooms.ts) |
| UnionRadio#15 episodes and broadcasts | `?unionradio=e<episode id>` or `?unionradio=b<broadcast id>` | UnionRadio#15 with that item on top | `features/unionradio/radio-share.ts` (13.056) |
| A member's profile (ShareProfileButton) | `?openProfile=<username>` | that member's profile | `features/profile/ShareProfileButton.tsx` |

### 25.3 What someone sees in the edge cases

- **MemeBox post:** anyone can open it, logged in or not. It opens in the post's close-up (22.054): the ✕ at its top right closes it, and Prev
  Post · Random · Next Post move on. After closing, the small card stays on that post (it doesn't move on by itself) until they press Next /
  Previous or swipe. A removed post: "That
  MemeBox post was removed." A post hidden by votes (5 more 👎 than 👍) shows the usual "Hidden by viewers" box with "Show anyway". The MemeBox can
  be drawn twice while the uHub settles, so it keeps the shared post for 10 seconds after first showing it (`clearSharedPost('meme', 10000)`).
- **TheGardenBux post:** needs a login. A visitor sees "Log in to see this TheGardenBux post." and the log-in window; right after logging in,
  TheGardenBux opens on that post. Before the Million-Pixel switch opens it to members: "TheGardenBux opens to everyone soon." A removed or
  deleted post: "That TheGardenBux post was removed." Hidden posts show "tap to show". The window's own big X (top right) closes it.
- **Chatroom:** Chatroom 1 opens for everyone. Chatrooms 2, 4, 5, 6 and member-made rooms need a login: the window opens on that room with
  "You must be logged in to access this chatroom." plus "Log in to join this chatroom." and the log-in window; after logging in the room works at
  once. Chatroom 3 still asks for its password. A removed member room: "That chat room was removed."; a member banned from it: "You were banned
  from that chat room." The member-made room list itself has no Share (only a room you are in).
- **Product:** a product no longer for sale: "That product is no longer for sale."
- **Million-Pixel#23:** while it is closed to the visitor: "Million-Pixel opens to everyone soon."

### 25.4 Adding a new Share button

1. Pick a new query word starting with `uhub` (check WordPress/WooCommerce don't use it) and a strict pattern for its value (only digits, or a
   letter plus digits), so nothing else can be passed in.
2. Add `xShareLink()`, `readSharedXFromUrl()`, and a peek/take pair to `lib/post-share.ts` (or a file of its own) and build the button with
   `shareLink(link, title)`. Show the result with `shareResultText()`.
3. In `App.tsx` read it in the same `useEffect` as `?uhubmeme` (or a new one), call `openHub()` and delete the word from the address.
4. In the hub or the feature: when open, take the pending value, fetch the item from the server, show it, and say plainly when it is gone or
   needs a login. Never show anything from the link without the server's answer.
5. Add the link to the table above, a test (see `tests/post-share-22052.test.mjs`, `tests/chat-share-22053.test.mjs`), and the README section 22
   entry for the change.

## 26. Growing past one server: more servers, load balancers, bigger databases, redundancy and sharding (2026-12-20)

(Salem: "the readme lays out instructions in a section for how my code can be upgraded for handling different servers, load balancers, database
expansions with redundancy and sharding, so that way we can handle such upgrades in the future.") Written for future coders and AI agents.
Read 26.1 first: it says how the site is built today, because every step after it starts from there. Do the steps in order; each one is useful
on its own, and none needs the next. Watch Traffic → page 6 "Room left" and page 9 "Growth + capacity" to know WHEN a step is needed.

### 26.1 How it works today (one VPS)

- **One Hostinger VPS** (README 14–15) runs Docker Compose stack `uminionclassicv001`. Host **nginx** takes HTTPS for uminion.com and sends it to
  **Apache + WordPress** (container `wordpress`, published on 127.0.0.1:4002). Apache proxies `/api`, `/socket.io`, `/data` to **uhub-api**
  (Node, port 4001) and `/pantry-api` to **pantry-api** (port 4000) (`apache-uhub-proxy.conf`).
- **Databases:**
  - **MySQL** `uminiondb` in the shared container `container_uminionmysql`: WordPress + WooCommerce (products, orders, Stripe). Already a real
    database server, so it is the easiest part to grow.
  - **SQLite files** in the `uhub_data` volume, opened directly by uhub-api: `database.sqlite` (accounts and most data), `memebox.sqlite`
    (MemeBox, attaches `database.sqlite` as `accounts`), `usersAddedProfileAndCoverImages.sqlite`; `logs.sqlite` in its own `uhub_logs` volume;
    pantry-api has its own `database.sqlite`. SQLite = one file, one writer at a time, on the local disk. Fast and simple, but only ONE server
    can write to each file.
- **Files:** pictures, videos and recordings in `DATA_DIRECTORY/uploads/…` (memes, gardenbux, uniontv, …) on the same volume, served by
  uhub-api (`static-serve.ts`, cached a year). WordPress media is in the `uminion_wordpress_site` volume.
- **Kept in uhub-api's memory** (lost on restart, NOT shared between two copies): Socket.IO rooms (chat, UnionRadio live, UmiMatch), rate
  limits (`makeRateLimiter` in `request-guards.ts`), short caches (bans 30 s, public lists 60 s), presence counts, the Chatroom 3 unlocks.
- **Timers inside uhub-api** (`setInterval`): store sync (hourly), MemeBox big-upload queue, umiMail queue, account purge, soft-delete clean-up,
  UnionRadio scheduler, site checks + alerts (every 5 min), log clean-up. Two copies of uhub-api would run every one of them twice.
- **Logins** are a JWT cookie checked in `auth-middleware.ts` (plus `token_version` in `users`), so any server with the same `JWT_SECRET` can
  check a login. That part already works with many servers.

### 26.2 Step 1: a bigger VPS and real backups (no code change)

1. Upgrade the VPS plan (more CPU, memory, disk) in Hostinger. Nothing in the code changes; `up -d` brings everything back.
2. Automatic backups (Quest 20): every night copy each SQLite file with `sqlite3 <file> ".backup <copy>"` (never a plain copy while it runs),
   `mysqldump` uminiondb, and the uploads folders, to a different place (another server or object storage). Keep 7 daily + 4 weekly.
   Traffic page 6 "Backups" shows how old the last one is.
3. Test a restore on the preview once a month (README 16). A backup that was never restored is a guess.
This is the step for "Room left" warnings: more disk first.

### 26.3 Step 2: pictures and videos off the server's own disk (object storage)

Files are the part that grows fastest (Room left → Uploads). Move them to S3-compatible object storage (for example Hostinger Object
Storage, Backblaze B2, Cloudflare R2 or AWS S3):
1. Write one small module (say `server/file-store.ts`) with `save(folder, name, path)`, `remove(folder, name)` and `urlFor(folder, name)`,
   first backed by the local disk exactly as today. Change every place that writes into `uploads/` to use it: `memes.ts`, `gardenbux.ts`,
   `meme-upload.ts` (`storeMemeUpload`), `unionradio.ts`, `safe-picture.ts`, `picture-assets.ts`, `user-photos-db.ts`, the shipping photos in
   `server/store/`. Tests first, behaviour unchanged.
2. Add an S3 backend to the same module (keys only in the VPS environment, never in the repo). New files go there; `urlFor` gives a public
   CDN address. Old addresses (`/api/uploads/...`) keep working through `static-serve.ts` until a one-time script has copied every old file and
   rewritten the stored addresses (backup first, count before and after, like 13.016).
3. Once nothing reads the local folder, the API servers hold no files, which Step 4 needs.

### 26.4 Step 3: a load balancer in front, and the API as more than one copy

A load balancer spreads visitors over several copies of a server. nginx can already do it (`upstream` block), or Hostinger/Cloudflare's.
Before uhub-api can run as two copies, these must move out of memory (26.1):
1. **Socket.IO:** add the Redis adapter (`@socket.io/redis-adapter`) and a Redis server, so a chat message sent to copy A reaches people on copy
   B. Turn on sticky sessions in the load balancer (`ip_hash` in nginx), because Socket.IO's polling start needs the same copy each time.
2. **Rate limits, ban cache, presence, Chatroom 3 unlocks:** store them in Redis (with expiry) instead of a `Map`.
3. **Timers:** run them in ONE place only. Simplest: an environment switch `UHUB_RUN_JOBS=1` on exactly one copy (each `setInterval` checks it),
   or a separate `uhub-worker` container from the same image that runs only the jobs.
4. **SQLite:** still one writer. Until Step 4, all copies must reach the same files on ONE machine, so this step means several copies on one
   bigger server (more CPU cores), not several servers. Never put SQLite files on a network share (NFS/SMB): it corrupts them.
5. nginx: `upstream uhub { ip_hash; server 127.0.0.1:4001; server 127.0.0.1:4011; }`, and give Apache's proxy the upstream instead of one address.

### 26.5 Step 4: the uHub data in a real database server (PostgreSQL or MySQL)

This is what allows several servers and real redundancy for the uHub's own data.
1. Kysely (all queries in `server/`) supports PostgreSQL and MySQL, so most queries stay. What needs work: raw `sql\`…\`` pieces written for
   SQLite (`random()`, `datetime('now')`, `INSERT OR IGNORE`, `PRAGMA`, `ATTACH … AS accounts`, triggers in `meme-db.ts`, `init-data.cjs` and
   `init-sweep-batches.cjs`), and the cross-file joins (`withSchema('accounts')`) that become plain joins in one database.
2. Order: make `db-types.ts` the schema for the new server; write migrations from `init-data.cjs` + `init-sweep-batches.cjs`; run the whole test
   suite against the new server (the tests build throwaway databases, so they need a throwaway PostgreSQL/MySQL); copy the data with a script
   that counts every table before and after; switch with a short maintenance window; keep the SQLite files as the backup.
3. Money tables (`WalletLedger`, `UnionDollarLog`, `StoreActionLog`, `StoreMailRecords`, `PixelTicketLedger`) move first-class: same append-only
   rules, `moneyCheck()` must pass on the copy before the switch.
4. `logs.sqlite` can stay SQLite on each server (each server keeps its own logs) or move too.

### 26.6 Redundancy: replicas, backups and failover

- **MySQL / PostgreSQL replicas:** one primary takes writes, one or more replicas copy it live and answer reads. If the primary dies, a replica is
  promoted (failover). Managed databases (Hostinger, DigitalOcean, AWS RDS) do this for you; that is the easiest road.
- **Reads to replicas:** give Kysely two connections (writer + reader) and send only reads that can be a second old to the reader (feeds,
  MemeBox, store lists). Anything about money, logins or right-after-write reads stays on the writer.
- **Until Step 4 (SQLite):** redundancy = frequent backups, or Litestream (streams each SQLite file's changes to object storage every second;
  a lost server is rebuilt from it). Litestream needs no code change, only a sidecar container per SQLite file.
- **WordPress:** two WordPress containers behind the load balancer need a shared `wp-content/uploads` (object storage plugin) and the same
  MySQL. Logins there are cookies, so they work across copies.
- **Two servers in two places** (two data centres) is the last step: replicas in both, the load balancer or DNS sends visitors to the healthy one.

### 26.7 Sharding (only when one database server is too small)

Sharding = splitting ONE kind of data over several database servers by a key, so each holds part of it. It is the last resort; a bigger database
server and replicas carry a site far beyond today's size. If it is ever needed:
1. Pick the key per table: `user_id` for members' own things (profiles, inventory, umiMail, UmiMatch), `post_id` for MemeBox/TheGardenBux,
   `room` for chat messages. Money tables are NOT sharded (they must stay in one place for `moneyCheck()`).
2. Add a small router (`server/shards.ts`): `dbFor(userId)` → the Kysely connection for that shard (for example `userId % N`, or a lookup table
   so a member can be moved). Every query that touches a sharded table asks `dbFor(...)` instead of using `db`.
3. Queries across members (feeds, Traffic totals, leaderboards) ask every shard and merge, or read from a summary table filled by a job.
4. Start with the table that is biggest on Traffic page 6 (the database table sizes), not with everything.

### 26.8 Checklist before any of these steps

- Take a backup and restore it on the preview first (README 16). Test on the preview, never first on production.
- Keep the deploy-survival rule (CLAUDE.md: `docker-compose.yml` lines 13–15 and 63 stay as they are) and put new secrets only in the VPS
  environment.
- Add each new server, port and database to Traffic page 14 (`db-health.ts` `portsList()`) and README 14–15, and a README 22 entry with undo steps.
- Measure before and after (Traffic pages 3, 6, 9; the lag goal is 0.33–0.50 s per click).

## 32. uHome-Hub chatrooms: how everything works (chatrooms #01–#30, rooms 1–7; 2026-12-31)

This section is the guide to the uHome-Hub chat rooms after the MiiiiniPatchUpdate batch (entry 22.083; earlier rounds: 22.082 "PatchPatch").
Start here before changing any chat code. Numbered 32 so it never meets the umiRO branch's sections 27–31. Everything below names its file.
Rules that hold everywhere: a member's own words decide nothing about other members; every chat number shown to admins is a count, never
what anyone wrote; user id 1 checks are exact id 1; the "u" in front of every username stays.

### 32.1 Where things live

| Part | Server (`uhub-api/server/`) | Browser (`includes/uhub/src/`) |
|---|---|---|
| Rooms, sending, threads, archive move | `chat.ts` (Socket.IO handlers, `saveAndSend`, `sweepChatDays`) | `features/uminion/MainUhubFeatureV001ForChatModal.tsx` |
| Room clocks, the 3-a-minute limiter, motion calendar | `chat-days.ts` | `features/uminion/ChatMotionsPanel.tsx` |
| Guests, copy-paste guard, /roll /flip, mentions, follows, pictures, reply keys, 7-day clean-up, nightly copy, counts | `chat-extras.ts` | `features/uminion/chat-helpers.ts` (personal-info warning, drafts, "sending…", translate, share/invite links) |
| Safe link previews | `chat-previews.ts` | (the preview card in the chat window) |
| Raid lock, hold words, held messages, passed-motions wall, invite links | `chat-safety.ts` | `features/profile/ChatSafetyAdminPanel.tsx`, `PassedMotionsPanel.tsx` |
| One appeal per ban | `ban-appeals.ts` (+ `auth.ts` login, `site-bans.ts`, `umimail-queue.ts`) | `features/auth/BanAppealView.tsx`, `features/profile/BanAppealsPanel.tsx` |
| Traffic → Chat (page 23) | `chat-stats.ts` | `features/hub/ChatTrafficPage.tsx` |
| Room names, purposes, backgrounds | `chat-looks.ts` | `features/profile/ChatroomsAdminPanel.tsx`, `features/uminion/chat-look.ts` |
| Report reasons + member history | `friends.ts` (`/report`, `/admin/reports`, `memberHistories`) | `features/friends/ReportDialog.tsx`, `FriendReportsPanel.tsx` |
| Phone notifications | `push.ts` (kinds `chat_mentions`, `chat_follows`; `CHAT_REPLY` category) | `lib/native-push.ts`, `features/profile/PhoneNotificationsPanel.tsx` |

Tables (made by `uhub-api/scripts/init-chat-extras.cjs`, called at the end of `init-chatrooms.cjs`, all "add only when missing"):
`ChatRoomFollows`, `ChatPictures`, `LinkPreviews`, `ChatRaidLocks`, `ChatHoldWords`, `ChatHeldMessages`, `ChatDownvoteLog`, `ChatDailyStats`,
`BanAppeals`, `user_chatroom_members`, `ChatroomInvites`, `ChatReplyTokens`; new columns `messages`/`ChatArchiveMessages` `.picture_url`,
`.thread_parent_id`, `.system_kind`, `.preview_url`; `ChatroomLooks.room_descriptions`; `reports.reason_kind`; `users.permabanned_at`,
`users.ban_appeal_blocked`; `user_chatrooms.is_private`; `PushPreferences.chat_mentions`, `.chat_follows`. After changing `db-types.ts`, run
`node scripts/schema-list.cjs` (the build does it) and add the column in the init script too.

### 32.2 A name and a purpose for each of the 210 rooms

Admin Hub → Pictures + carousels → 💬 Chatrooms (user id 1): pick a page, and under each Chatroom 1–7 type its **name** (top left while it is
open) and its **purpose** (the right panel, up to 300 characters, e.g. "Buy, Sell, Trade" in #24 UnionMarket). A purpose replaces the
built-in line, which still shows under it in small letters (who may come in). Saved in `ChatroomLooks.room_titles` / `.room_descriptions`
(JSON `{"1": "…"}`), read by everyone from `GET /api/chatroom-looks/:page`. Page #10 has 3 rooms plus member-made rooms.

### 32.3 Guests (logged-out visitors) in chatroom 1

Only chatroom 1 lets logged-out visitors in (2, 4, 5, 6, 7 need a login; 3 needs its password). Guests write in **slow mode**: one message
every 5 minutes (`GUEST_WAIT_MS`, counted per connection AND per internet address, so a new tab doesn't skip it), at most 1,000 characters
(`GUEST_MAX_CHARS`, half of 2,000), **no pictures and no links** (`hasLink` catches https://, www. and name.com forms). After a guest's first
message they get one gentle line with a Sign Up button: they are free to keep chatting anonymously as much as they want, but their next
message can only be sent once every 5+ minutes. A refused message goes back in their box.

### 32.4 Sending: limits, guards and server lines

- **3 messages a minute** for everyone, then a one-minute wait (22.082, `makeChatSendLimiter`).
- **Copy-paste guard:** the same text (ignoring case and spaces, 6+ characters) in 3 different rooms within 2 minutes → that sender can't post
  anywhere for 100 seconds (`makeCopyPasteGuard`, members by account, guests by address).
- **Hold-for-check words:** a message with a word on user id 1's list waits in `ChatHeldMessages` instead of showing; the writer is told it
  waits for a quick look. Plain words match whole words ("scam" holds "SCAM!" but not "scampi"); phrases match anywhere. User id 1 gets one
  umiMail at most every 10 minutes and handles them in Admin Hub → 🛡 Chat safety (Let it through / Delete; handled ones kept 30 days).
- **Personal-info warning (browser):** before sending, a message that looks like a phone number, an email address (not an @umiMail.com one) or
  a street address asks "This is public, send anyway?" (`looksPersonal` in `chat-helpers.ts`).
- **/roll and /flip:** `/roll` (a d6), `/roll d20`, `/roll 3d6` (up to 10 dice of up to 1,000 sides) and `/flip`. The SERVER rolls with
  `crypto.randomInt` and saves the line with `messages.system_kind = 'roll' | 'flip'`; the window draws it as a yellow pill. A member typing
  "🎲 rolled a d20: 20" gets an ordinary message (no `system_kind`), so a real roll can't be faked. Add a new command in
  `parseDiceCommand` (chat-extras.ts) and give it its own `system_kind`.
- **@mentions:** "@uName" tags up to 5 members per message; each gets a phone notification (switch "Someone tags me", `chat_mentions`),
  never across a block, never for an invite-only room they can't enter, never from a guest.

### 32.5 Pictures, side threads and safe link previews

- **Pictures:** members only, one per message. The picture is uploaded first (`POST /api/chat/picture`, field `picture`, JPG/PNG/WebP/HEIC,
  15 MB, re-saved by `safe-picture.ts`, 30 an hour) and can be used once, by the member who uploaded it, within an hour. It is hidden with the
  message when thumbs hide it. Files: `uploads/chat-pictures/`.
- **Side threads:** "Reply in thread" (message menu) or "3 replies" (under a message) opens the thread in the right panel. Thread replies
  (`messages.thread_parent_id`) never show in the room itself. At midnight a thread moves into the archive WITH its message, even replies
  written after midnight (`archiveRoomBefore`). An earlier day's thread opens read-only from Earlier days.
- **Safe link previews:** the first https:// address in a member's message gets a card (title, site, small picture). `chat-previews.ts`:
  https and port 443 only, no login part, no number-hosts; every DNS answer must be a public address and the connection is pinned to it; at most
  3 redirects (each checked); 5 seconds and 512 KB; the picture is re-saved by sharp as a 240-px WebP in `uploads/link-previews/` (readers'
  browsers never contact the other site). Each address is fetched once (`LinkPreviews`, 30 days, failures too). Low-data mode hides them.

### 32.6 Earlier days: kept 7 days, copied every night

- Each room shows only its own today; at the room's midnight its messages move into `ChatArchiveMessages` (22.082).
- **Kept 7 days:** once an hour `purgeOldChat()` deletes archived messages older than `CHAT_ARCHIVE_KEEP_DAYS` days (by when they were
  written). It also clears used reply keys, unused picture records, 30-day-old previews, old pile-on counts and 400-day-old counts.
- **How to change how long earlier days are kept:** open `uhub-api/server/chat-extras.ts`, find
  `export const CHAT_ARCHIVE_KEEP_DAYS = testOr('UMINION_CHAT_ARCHIVE_KEEP_DAYS', 7);` and change the `7` (for example `30`). Rebuild the
  API (`npm run build` in `uhub-api`), commit `dist/`, deploy. Messages already removed don't come back (the nightly copies below have them).
  Making the number bigger keeps more from then on; smaller removes the older ones within the hour. (`UMINION_CHAT_ARCHIVE_KEEP_DAYS` works only
  in tests, `NODE_ENV=test`.) Also update this paragraph and the privacy page if the time changes a lot.
- **Nightly copy:** after 3 am Eastern, once a night, every archived message is written as gzipped JSON lines to
  `DATA_DIRECTORY/backups/chat-archive-YYYY-MM-DD.json.gz` (the backups folder Traffic → Growth already watches). The newest 14 copies are kept
  (`CHAT_BACKUP_COPIES`). The `backups` folder is never served (`private-paths.ts`). To read one: `zcat chat-archive-2026-12-31.json.gz | head`.

### 32.7 Follow a room, and notifications

- **Follow** (bell beside Share): members follow up to 50 rooms. Every minute the sweeper checks follows; a room with new messages from others
  since the last note gets one short note at most **once an hour**: "12 new messages in #28 Sports, Chatroom 1" (the room's own name from
  32.2 when set). ~~With a phone (the app), it is a phone notification; without one, a umiMail at most once a day per room.~~ (22.084, Salem:)
  every follower gets BOTH a phone notification (in the app) and a umiMail, with no once-a-day limit, each with its own switch in
  **Settings → Followed chat rooms** (`FollowedRoomsPanel.tsx`; `GET|PUT /api/chat/follows/settings`): "Phone notifications" is
  `PushPreferences.chat_follows` (the same switch as Phone notifications → "A chat room I follow…"), "umiMail notices" is
  `ChatFollowSettings.mail_on`. Both start on; with both off nothing is sent. Nobody is told while they are in the room. Unfollow with the
  same button. ~~Note: a new umiMail also buzzes the phone… two buzzes for one note~~ (Salem: "Skip it"): a follow note's umiMail is queued
  with `UmiMailQueue.no_phone = 1` (`sendSystemNotice(…, noPhone)`), so it never buzzes; the only buzz for a followed room is its own
  "Phone notifications" switch. To change how often a room may send a note, change
  `FOLLOW_NOTICE_EVERY_MS` in `uhub-api/server/chat-extras.ts`.
- **Reply from the notification:** reply and mention notifications carry a one-use key (`ChatReplyTokens`, 24 hours, that room only). On iPhone
  the notification has a Reply box (category `CHAT_REPLY`, registered in `AppDelegate.swift`); the words go to
  `POST /api/chat/notification-reply` and are posted as that member with every usual check (bans, 3 a minute, copy-paste, hold words; never
  anonymous; not for password rooms). Android needs native code first: Quest 227.

### 32.8 Reports: one-tap reasons, member history, the pile-on limit

- **Report reasons:** the Report window has Spam · Hate · Scam · Personal info · Other; one tap is enough (Other needs a few words). Saved in
  `reports.reason_kind`; Admin Hub → Reports can show one reason at a time.
- **Member history (user id 1 only):** each report shows the reported member's past reports (by status), automatic reports, messages hidden by
  thumbs today, removals, chat and World Feed bans, talking bans, PermaBans and the last 10 admin actions with dates (`memberHistories`). The
  server sends it to user id 1 only.
- **Pile-on limit:** one member can give the same person at most 10 thumbs-down a day (`DOWNVOTES_PER_PERSON_PER_DAY`, `ChatDownvoteLog`;
  anonymous posts count by their anonymous name that day). Thumbs-up and taking a vote back are never limited.

### 32.9 Raid lock

Admin Hub → Members + reports → 🛡 Chat safety (user id 1): pick a page and a room, then **Members-only 15 min** or **Members-only 3 hrs**
(`RAID_LOCK_MINUTES`). Meanwhile guests can't join that room and guests already inside can't write; members carry on. "Open again" ends it.
Saved in `ChatRaidLocks`, so a restart keeps it.

### 32.10 The passed-motions wall (user id 1 only for now) and how to make it public

**Today:** Admin Hub → Members + reports → 🏛 Passed motions (user id 1) lists every motion that passed (`ChatMotions.result = 'passed'`),
grouped by Sister Union page, newest first: number, title, month ("December 2026"), votes for/against, maker, and the full text on tap.
Server: `GET /api/admin/motions/passed` in `chat-safety.ts` (user id 1 only). Browser: `features/profile/PassedMotionsPanel.tsx`, a
stand-alone component that only needs a list.

**To show it to everyone later (for a future coder or AI agent), in this order:**
1. In `uhub-api/server/chat-safety.ts` set `export const PASSED_WALL_PUBLIC = true;`. The public route `GET /api/chat/passed-motions` then
   answers anyone (no login needed; 60-second private cache) with the same list. While it is `false` the route answers 404 so nothing leaks early.
2. In the chat window (`MainUhubFeatureV001ForChatModal.tsx`), add a button in chatroom 7's right panel (next to `ChatMotionsPanel`) that
   opens `<PassedMotionsPanel source="/api/chat/passed-motions" onClose={…} />` (lazy-load it like the Admin Hub does). The component already
   takes `source`; its text "Only you see this for now" should be changed for the public view.
3. Optionally filter it to the page being viewed (the panel already has a page picker; set it from `modalNumber`).
4. Keep the Admin Hub button (user id 1 still uses it), update the adminHelp page `passed-motions`, this section, the privacy page if needed,
   and `tests/chatrooms-22083.test.mjs` (it checks the public route is 404 while the switch is off; change that check to 200).
Motions themselves: README 22.082 (made 25th–30th in months with a 31st, two approvals, voting on the 31st, 3 per member per month per page).

### 32.11 One appeal per ban

1. **Log in:** a PermaBanned member who types the right password gets no login cookie. `auth.ts` answers 403 with
   `{ permabanned: true, appeal: { token } }`; the Log In window shows only `BanAppealView` (their one chance to appeal). The token is a
   2-hour key with purpose `ban-appeal` that opens only `/api/ban-appeal…` (allowed through for PermaBanned people by `site-bans.ts`
   `ALWAYS_ALLOWED`). A wrong password still says only "Invalid username or password".
2. **One appeal per ban:** up to 1,000 characters, at least 10, cleaned (control characters and `<` `>` removed), saved in `BanAppeals` and sent
   to user id 1 by umiMail (from the member). The key of a ban is its start time `users.permabanned_at` (set when the PermaBan switch turns
   on through Reports, UmiMatch or TheGardenBux; a ban typed by hand into the database has the key `before-appeals`). A new ban later = a new appeal.
3. **The conversation:** Admin Hub → Members + reports → ⚖ Ban appeals (user id 1). **Answer** sends a umiMail (kept 3 years) and shows in the
   member's appeal panel the next time they log in; after each answer they may reply once (also by umiMail to user 1).
4. **The end:** **Unban** lifts the PermaBan (`is_permabanned` 0, `permabanned_at` cleared) and tells them by umiMail. **Keep PermaBan** sends
   a last umiMail, closes the appeal and sets `users.ban_appeal_blocked = 1`: from then on that account can't log in at all (no appeal panel)
   and gets and sends no umiMail (`umimail-queue.ts` drops it both ways). Undo by hand: set `ban_appeal_blocked` to 0 in uhub-sqlite-web.
5. **All umiMail is sanitized:** every umiMail, from any part of the site, passes `queueUmiMail`, which removes control characters and `<` `>`
   from the subject, body and link (`sanitizeMailText`). umiMail has no attachments today; if one is ever added it must go through
   `safe-picture.ts` (pictures) or be refused.

### 32.12 Member-room invite links

On page #10 → "+ User Created Chatrooms", a room's maker presses **Invite links**: a link that works for 1 hour, 1 day or 7 days
(`/?uhubinvite=<token>`, copied to the clipboard; at most 20 working links per room). Making a link turns the room **invite-only** (the maker
can switch that off): only the maker, user id 1 and people who came in by a link (`user_chatroom_members`) can open it; others see a lock in
the room list. A signed-in member who opens a link is let in and page #10's chat opens on that room; a logged-out one is asked to log in first
(the link waits for that visit). "End link" stops a link early; a room's ban still wins over a link.

### 32.13 Admin Hub chat tools (user id 1)

💬 Chatrooms (names, purposes, backgrounds: 32.2), 🗳 Motions (22.082), 🛡 Chat safety (raid lock 32.9, hold words + held messages 32.4),
🏛 Passed motions (32.10), ⚖ Ban appeals (32.11), Reports (reasons + history: 32.8). Each has its adminHelp page
(`features/admin-help/admin-help-pages.ts`; `tests/admin-help-22034.test.mjs` fails if a new button has none).

### 32.14 The "A" options (bottom left of the chat)

Size+ · Size− · T · palette · B (22.082), then **Translate** (Chrome's built-in translator when the browser has it, Chrome 138+ on computers;
otherwise a line says where the browser's own Translate button is: Chrome/Edge right-click → Translate, Safari aA → Translate; the window is
marked `translate="yes"`), **Easy font** (~~Verdana/Tahoma with extra spacing, nothing downloaded~~ 22.084, Salem: **OpenDyslexic**, kept on the site itself in `includes/uhub/src/assets/fonts/opendyslexic/` under its SIL Open Font License (`OFL.txt`), Latin letters, regular + bold; `features/uminion/open-dyslexic.ts` loads it as its own small chunk the first time a member turns Easy font on, so nobody else downloads it; Verdana/Tahoma stand in until it loads and for other letters), **Contrast** (plain
white on black, pictures off), **Keys** (computers: Alt+← / Alt+→ change rooms, Esc closes a thread, / jumps to the message box), **Big
buttons** (phones: 44-px tap areas), **Low data** (no background pictures, no link previews). Kept per browser (`uhub-chat-look-v1`).
CSS in `includes/uhub/src/index.css` (data-chat-easy-font / -contrast / -big-taps).

### 32.15 Phones, tablets and the app

Swipe left/right on the messages to change rooms (pages other than #10); pull down at the top to load earlier messages of today; a light
vibration when your own message went out; the **draft keeper** (each room's unsent text stays in this browser for 7 days); **sending later**:
messages typed with no connection show as "sending…" and go out when the connection is back (3 a minute, like any message; kept a day);
**share into a room**: the phone's share menu lists Uminion (installed web app: `share_target` in `app-web/uminion.webmanifest`; Android app:
the `SEND` intent in `AndroidManifest.xml` + `MainActivity.java`), the hub opens and the next chat room's box holds the text; nothing is sent
until the member presses Send. **Tablet split view:** tablets in landscape get the room list on the left and the chat on the right.

### 32.16 Traffic → page 23 "Chat"

Every Traffic viewer (watch only): messages per day for 14 days (guests' share, pictures), the time until a room's first messages show (server
side, join → messages sent; goal 0.33–0.50 s), busiest hours (each room's own clock), the busiest rooms, messages per room per day for the 10
busiest, and the Sister Union rooms (of 210) with nothing in a week. From `ChatDailyStats` (counts only, kept 400 days; never text or names).

### 32.17 Native app steps (Salem, when building the apps)

- **iPhone:** `AppDelegate.swift` registers the notification category `CHAT_REPLY` with a text Reply action (`UNTextInputNotificationAction`).
  Rebuild in Xcode (`npx cap sync ios`, then Product → Archive) as in README 24. Nothing else to set.
- **Android:** share into a room works after a rebuild (`npx cap sync android`, then build in Android Studio, README 24). Reply from the
  notification needs a small native service first (Quest 227).
- Neither app could be compiled in the session that wrote this; the web parts are tested.

### 32.18 Big-night load test (preview only)

`node uhub-api/scripts/chat-load-test.mjs --url http://localhost:4002 --connections 1000 --seconds 120 --send 0.1` opens up to 5,000 guest
connections over the 30 pages' chatroom 1, measures how fast each room shows its first messages (median, 95th, worst) and, with `--send`, has
that share send one message each (slow mode applies). It **refuses any address that is not this computer**, so it can't hit uminion.com.
Needs `npm run build` in uhub-api and `npm ci` in includes/uhub (socket.io-client). Its guest messages start with "load test"; they move into
the archive at midnight like any others.

### 32.19 Tests and undo

`uhub-api/tests/chatrooms-22083.test.mjs` (rules, database helpers, a running API through every feature above, wiring). Undo: README 22.083.
