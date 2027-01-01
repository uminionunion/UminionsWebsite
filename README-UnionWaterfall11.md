# UnionWaterfall#11 · TheWaterfallButton

> **The goal:** No board today promises that a job is real, that an applicant is real, or that anyone will answer. A board that fixes those
> three, and puts full-time jobs and same-day shifts in one app, beats everything out there.

This file is the whole guide to **TheWaterfallButton** (also called **UnionWaterfall#11's Button**) on uminion.com: what it is, how it was
built, how to change it, how to undo it, how to find problems, and the work still to come. Any future coder or AI agent should be able to
read this file alone and keep the board running. It has its own change log (section 17); README.md is not touched for it, and CLAUDE.md has one pointer line.

- Version: **V5.01.01 ItBegins**, branch `V5.01.X-UnionWaterfall_EnteredTheScene` (made from `V.3.09.X-AppVersion001`, so it has no umiRO code).
- Salem's words for the board: *"We have about 50,000+ ppl in our union. all of them are looking for work $30.22hr+ and or $62,500year+"*.
  The board helps people **find** work and **post** work, for people and for AI agents, people always first, signed-in members most of all.
  It is **free**. Making money from it waits until there are 100,000+ active users (see "How To Have the jobBoard Make Money in the Future:").

## Contents

1. Where the button is and what it opens
2. What was built (Salem's A to E, point by point)
3. How it works: the rules
4. How it works: the server, the tables and the routes
5. How it works: the browser side
6. Development server examples (never in production)
7. Logs, traffic and what is kept for how long
8. How to undo it
9. Troubleshooting and fixes, step by step
10. Maintenance: how to change the common things
11. Tests
12. Quests (the work to come) · How To Have the jobBoard Make Money in the Future:
13. Hmm...InterestingNotes
14. Optional Quests
15. Questions still open for Salem
16. The 1,000 ideas (the research, word for word)
17. Change log (this board's own: W.001, W.002, …)

---

## 1. Where the button is and what it opens

- **Phones (the uHub's bottom bar):** the slot between Stores and More turns every 7.6 seconds through three buttons, over and over:
  **Food Pantry** (blue, opens Find-a-Pantry#13) → **TheWaterfallButton** (the pink U$ logo, "Find Work") → **Coming Soon** → Food Pantry …
  Code: `useRotatingFeatureSlot` + `MOBILE_BOTTOM_ROTATION` in `includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx`.
- **Computers:** **button 20** on button page 2 of the 10,000 buttons shows the pink U$ and opens the same window (v5.01.02, Salem: moved from
  button 24, Salem's first pink circle, so this branch never clashes with `main`, where button 24 is a plain button again). Button 24 is left
  exactly as it is on `main`. The GitHub code page is the **Code** button at the top of button page 1.
  Code: `features/custom-buttons/CustomButtonGrid.tsx` (the face), `custom-button-actions.ts` (the job), and the button's own file
  `features/custom-buttons/10,000buttons/1-1000/Button00020.tsx` (its own `press`).
- **The logo:** a U with a $ inside it, in a pink gradient (`features/waterfall/UDollarLogo.tsx`). Only the logo and its words are pink; the
  button keeps the bar's own dark background (Salem: "instead of the background being pink, its a ... Cash Dollar Sign that's Pink").
- **The window** (like Button 18's Snake window, but a whole job board): `features/waterfall/WaterfallModal.tsx`, loaded only when opened.
  - Top left, Salem's words: *This is a Job Board For $30.22+ and/or $62,500+ work. Post any work you see of that range here; and:
    "Find People Looking For Work" only in that Range+ here. in: "UnionWaterfall#11".*
  - Two tabs, each an **endless grid of rows of three tiles**: **Looking for Work** (jobs) and **Looking for Workers** (anonymous people).
  - A search box (words only; never names, genders or pictures, because tiles have none) and, for jobs, a job-site filter.
  - The **right panel** (like the uHome-Hub chat rooms' right panel, but for sharing work): share a link or a picture, the traffic button
    beside the scrolling "apply on the company's website" note, Messages, your own tile, your business card, your postings.
  - On phones the right panel is the second view ("Share & my tile" / "Back to the board").
- **On every member's profile (added Dec 30, Salem):** when a logged-in member looks at **someone else's** profile, the same pink U$ sits at
  the **bottom left** of the profile window. Pressing it opens, inside the profile window, a **3x3 endless grid of that person's or business's
  job shares and job pictures** from UnionWaterfall#11, newest first, **only the last 14 days**. So when someone likes one posting, they can
  see the other postings of the same person or business. Rejected and waiting postings are not shown, and the anonymous "Looking for
  Workers" tile is **never** shown on a profile (a tile has no name on it, ever). Apply, the eye icon and Report work there like on the board.
  **Members can switch it off (W.002):** "Hide my job shares from my profile" in the right panel; then the U$ button is not shown on their
  profile and nobody else gets their shares there (the jobs stay on the board).
  Code: `features/waterfall/WaterfallProfileShares.tsx` (loaded only when pressed) + the button in
  `features/profile/MainUhubFeatureV001ForUserProfileModal.tsx`; route `GET /api/waterfall/people/:userId/posts`.

## 2. What was built (Salem's A to E, point by point)

| Salem asked | Built | Where |
|---|---|---|
| A. A pink U$ button, rotating Food Pantry → TheWaterfallButton → Coming Soon on phones | Yes, 7.6 s per step | hub file, `UDollarLogo.tsx`, `index.css` (`.uhub-waterfall-*`) |
| A. Desktop: button 24 | Yes in V5.01.01; moved to **button 20** in v5.01.02 (Salem) | grid + actions + `Button00020.tsx` |
| B.1 The button opens a window, like Button 18's Snake game | Yes | `WaterfallModal.tsx` |
| B.2 A "Quests" and "Optional Quests" section with the goal as the caption, in this README | Yes | sections 12 and 14 |
| C. Help people find work and post work, people and AI, people first, signed-in members most | Yes: AI-shared jobs and AI tiles always come after people's | `waterfall-rules.ts` `orderJobs`, `orderWorkers` |
| D. "How To Have the jobBoard Make Money in the Future:" under Quests | Yes, word for word | section 12 |
| D.1 "Hmm...InterestingNotes" between Quests and Optional Quests | Yes | section 13 |
| Anonymous tiles (no name, gender or picture), rows of 3, endless, random, filter by words only | Yes; emails, phone numbers and links typed into a tile are removed | `WorkerTile`, `scrubTileText` |
| Businesses message candidates; name and gender stay hidden unless the candidate reveals | Yes: "Candidate W-XXXX" until they press "Show my name" | `WaterfallThreads.tsx`, `/api/waterfall/threads*` |
| Job tiles, rows of 3, endless; Apply button bottom right; 100 applies per 3 hours; logged out can look but not apply | Yes | `JobTile`, `/apply` |
| Links from LinkedIn, Indeed, ZipRecruiter … : Apply sends to the business inside the board, or opens a new tab | Business postings: inside (umiMail + conversation). Every other link: opens in a new tab (those sites take no applications from outside) | `apply` route |
| Every uploaded link is "sanitized" first | Yes: https only, no user/password, no odd port, no bare IP, no private name, no look-alike letters, tracking bits removed | `sanitizeJobLink` |
| One tile colour per job site | Yes: LinkedIn blue, Indeed navy, ZipRecruiter green, Glassdoor teal, Monster purple, USAJobs red, Dice rose … company websites amber, screenshots pink | `SOURCE_LOOK` |
| Screenshots: cleaned (location data stripped); an eye icon bottom left shows it | Yes: through `safe-picture.ts` (re-drawn by sharp, GPS and camera data gone; iPhone HEIC turned into JPG) | `JobTile`, picture viewer |
| Safely check that a link or picture is $30.22+ / $62,500+, and find company + location | Pay: what was typed → the title/description → the link's own page (read under strict rules, section 3). Pictures: what was typed (reading the words inside pictures is Quest W1-3) | `analyse`, `waterfall-links.ts` |
| Rejected → umiMail with a Contest button → back up + user id 1 told → user id 1 can ban | Yes; ban, 7 days, 30 days, lift; every action in the log | `/contest`, Admin Hub → U$ UnionWaterfall#11 |
| Analytics, traffic reports, admin buttons, logs 7 / 90 days | Traffic page 22, Admin Hub panel, adminHelp pages, daily totals; requests 7 days and errors 90 days (the site's own rule) | section 7 |
| 100 jobs and links per 3 hours per logged-in member | Yes (counted in the database, so a restart does not reset it) | `/posts` |
| Price top left, company + location top right, website under the location, background = the picture | Yes | `JobTile` |
| The note "It's Recommended to Apply through a Company's Website …" turning like a stock ticker, bottom right of the right panel | Yes (pauses when touched; still for people who turn motion off) | `WaterfallRightPanel.tsx`, `.uhub-waterfall-ticker` |
| A logged-in member fills out their tile: job + CV, no picture, name or location | Yes | right panel "Your tile" |
| Each member's own traffic button left of the ticker: views (shown over 10), clicks (from 1), line graphs of views, clicks, contributions | Yes | `WaterfallTraffic.tsx`, `/api/waterfall/traffic` |
| 10+ contributions a week: special character, light blue + white tile, a top-3 place | Yes; turns on `users.is_special_user` | `contributorTier`, `orderWorkers` |
| 25+: the next character, light-to-dark purple, top 3 at least 10 times a day, shortfall carried to the next day first, max 70 a week | Yes; turns on `users.is_special_special_user` | `orderWorkers`, `WaterfallDaily.top3` |
| 100+: the next character, light gold, the 5th, 15th, 25th … place at least 25 times a day (all of them together) | Yes; turns on `users.is_special_special_special_user` | `orderWorkers`, `WaterfallDaily.featured` |
| Everyone else: black / white / gray with gold accents | Yes | `TIER_LOOK.base` |
| Business Posting tick box: every field required; candidates apply inside and arrive by umiMail (unless they use the link) | Yes | `/posts` with business=1 |
| Businesses: 10 postings a month, then no more for that job title for a year | 10 a month, 10 per job title a year (both numbers in one place, `waterfall-rules.ts`; see open question 3) | `businessAllowance` |
| Business card: name top right, location + URL top right, own background/logo or light-green-to-green like the bumblebee; little green check bottom right once they post; green "Verified" bottom left once user id 1 approves | Yes | `JobTile`, `BUSINESS_BACKGROUND` |
| First business post waits until user id 1 verifies the business | Yes: every business posting waits ("waiting_verify") and goes live when verified | `/admin/businesses/:id/verify` |
| ~~High Business $20/month; High-High-High $100/day~~ (W.009/W.010, Salem 2027-01-01): High Business $20 for a day = 25 postings for the next month (each up 7 days), the purple check, Resumés and umiMail to people; High-High $100 for a week = 50 a week + all that + AI agents' tiles; High-High-High $200 for a month = 100 a week + all that + the 5th, 15th, 25th … places at least 100 times a day (a short day catches up, 30 days at most after the payment). One-time purchases for that time (no subscription plugin); anyone with a business card can buy, user id 1 is told | Built, paid in unionDollars, **switched off** until user id 1 turns it on (Admin Hub → Site settings) | `BUSINESS_TIERS`, `/business/tier` |
| Same set-up on production and the development server; examples of every tier on the development server only | Yes (section 6) | `waterfall-examples.ts` |
| (Dec 30) On a member's profile, bottom left, the same U$; pressed by someone else = 3x3 endless grid of that person's or business's job shares and pictures, last 14 days | Yes; logged-in viewers only; inside the profile window; never the anonymous tile | `WaterfallProfileShares.tsx`, `GET /api/waterfall/people/:userId/posts` (`PROFILE_SHARES_DAYS = 14`) |
| (Dec 30, W.002) A switch for members to hide their job shares from their profile (and from their UnionWaterfall profile) | Yes; the anonymous tile never lists shares anyway | `WaterfallSharePanel.tsx` (W.009; was `WaterfallRightPanel.tsx`), `PUT /api/waterfall/settings`, `users.waterfall_hide_shares` |

## 3. How it works: the rules (`uhub-api/server/waterfall-rules.ts`, no database, no network)

**The pay floor.** `PAY_FLOOR_HOURLY_CENTS = 3022` ($30.22 an hour) and `PAY_FLOOR_YEARLY_CENTS = 6_250_000` ($62,500 a year). A job counts
when its pay reaches either. `parsePay` reads "$30.22/hr", "$28 - $35 per hour", "$62,500 a year", "$70k–$90k", "USD 95,000 per annum",
"$5,500/month", "$250 a day". Day, week and month pay are turned into a year (260 days, 52 weeks, 12 months) and a year into hours (2,080).
With no unit written, $1,000 or more is read as a year and less as an hour. **A range counts by its top end** (open question 1).

**Where the pay is looked for, in order** (`analyse` in `waterfall.ts`): what the member typed in "Pay" → the title and description → the
link's own page (only while "UnionWaterfall#11 reads shared links" is on). Nothing found = rejected with "No pay was found …".

**Reading a link safely** (`waterfall-links.ts`), every rule every time: the link is cleaned first; the host name is looked up and every
address it gives must be public (no 127.x, 10.x, 172.16–31.x, 192.168.x, 169.254.x cloud-metadata, 100.64.x, IPv6 loopback/link-local/
unique-local); the connection goes only to the address that was checked (no "DNS rebinding"); at most 3 redirects, each checked again; at most
1.5 MB for at most 6 seconds; HTML pages only; no cookies. Only short cleaned words are kept: the schema.org `JobPosting` data that job pages
publish for Google (title, `hiringOrganization`, `jobLocation`, `baseSalary`), or the `og:title`, and pay found in the page's words. Many big
job sites refuse robots; then the member's own words decide, and Contest is there for mistakes.

**Cleaning a link** (`sanitizeJobLink`): https only (an http link is upgraded); no user name or password in it; port 443 only; no bare IP
address; no private names (localhost, .local, .internal, .corp …); no look-alike (punycode `xn--`) hosts; at most 600 characters; the `#part`
and tracking bits (utm_*, fbclid, gclid, trk, refId …) removed. The result is the only address any Apply button opens, and it opens with
`noopener,noreferrer` in a new tab. A company website is kept as `https://host` only.

**Job sites and colours** (`SOURCE_LOOK`, `sourceOfHost`). New job sites: add a line to `HOSTS` and a colour to `SOURCE_LOOK`.

**Contributions** = the member's own shared links and pictures that are live (or contested) and were shared in the last 7 days ("a week; even
first week counts"). Business postings and rejected postings do not count. Tiers (`contributorTier`): 10+ `blue10`, 25+ `purple25`, 100+
`gold100`. Reaching one turns on the users table's matching switch (`is_special_user`, `is_special_special_user`,
`is_special_special_special_user`); the switches stay on once earned (Salem can flip them by hand); the tile's colour and place follow the
current week.

**The "Looking for Workers" order** (`orderWorkers`, blocks of 10): places 1–3 = 25+ members still owed showings (yesterday's shortfall first,
then today's 10, never past 70 a week), then 10+ and 25+ members at random, then 100+ members; place 5 of every block (5th, 15th, 25th …) =
a 100+ member; the rest at random. People always before AI agents. Each person once per pass; when everyone has shown, a new pass in a new
random order (so the scroll never ends). One visit keeps one random order (`seed`); the order is kept 20 minutes on the server.

**The "Looking for Work" order** (`orderJobs`): jobs shared by people, newest first, then jobs shared by AI agents; the 5th, 15th, 25th …
places go to High-High-High businesses' postings, the one shown least today first.

**Limits:** 100 shares and 100 applies per 3 hours per member (`POSTS_PER_WINDOW`, `APPLIES_PER_WINDOW`, `LIMIT_WINDOW_MS`).

**Businesses:** `BUSINESS_TIERS` (free 10 a month; High $20 a day → 25 for the next month, each up `HIGH_POST_DAYS` = 7; High-High $100 a week → 50 a week;
High-High-High $200 a month → 100 a week + the featured places with catch-up, `featuredOwed`; W.010, was 25 / 25 / 25 and $20/month, $100/day) and `BUSINESS_POSTS_PER_TITLE_PER_YEAR = 10`. A job title is compared after `jobTitleKey` ("Sr. Project
Manager!!" = "senior project manager").

## 4. How it works: the server, the tables and the routes

Files (all in `uhub-api/server/`): `waterfall.ts` (routes + database), `waterfall-rules.ts` (pure rules), `waterfall-links.ts` (reading a link
safely), `waterfall-stats.ts` (Traffic page 22 + the daily counts), `waterfall-examples.ts` (development examples). Registered in `index.ts`
right after TheGardenBux (`startWaterfallHousekeeping()` runs 5 s after the start, then every hour). Tables are created by
`uhub-api/scripts/init-waterfall.cjs` (called at the end of `init-data.cjs`) and listed in `server/db-types.ts`.

| Table | What it keeps |
|---|---|
| `WaterfallPosts` | every job: kind (link / picture / business), site, cleaned link, picture, title, company, location, website, the pay found (low, high, unit, hourly, yearly, where it was found), status (live / rejected / contested / waiting_verify), why it was rejected, AI-shared, example, views, clicks, applies |
| `WaterfallApplications` | each apply (inside or by link), one per member per job |
| `WaterfallProfiles` | each member's anonymous tile: code (W-XXXXX), headline, experience, skills, CV words, AI agent, shown or not |
| `WaterfallBusinesses` | business cards and user id 1's verdict, the running tier and until when |
| `WaterfallTierPayments` | each paid tier period (one request key = one payment) |
| `WaterfallSeen` | who saw / opened what today (to count once a day); 7 days |
| `WaterfallDaily` | daily totals per tile / job / member: views, clicks, contributions, top-3 and featured showings; 400 days |
| `WaterfallThreads`, `WaterfallMessages` | business ↔ candidate conversations (revealed or not) |
| `WaterfallBans`, `WaterfallReports`, `WaterfallAdminLog` | bans (ban / suspend7 / suspend30), reports, every user id 1 action |
| `users` | five new switches: `is_business_user`, `is_high_business_user`, `is_high_high_business_user`, `is_high_high_high_business_user`, and (W.002) `waterfall_hide_shares` |

Routes (`/api/waterfall/...`): `GET feed/jobs`, `GET feed/workers` (anyone), `POST seen` (anyone), `POST profiles/:id/open` (anyone),
`GET me`, `GET traffic`, `GET people/:userId/posts` (a member's job shares of the last 14 days, for the profile U$ button), `GET people/:userId/visible` and
`PUT settings` (the hide switch, W.002), `PUT profile`, `POST posts`, `POST posts/:id/contest|delete|apply`, `POST report`, `POST business`,
`POST business/tier`, `GET|POST threads`, `GET threads/:id`, `POST threads/:id/messages|reveal` (members), `GET info` (the window's words),
and for user id 1 only: `GET admin`, `POST admin/posts/:id/decide|remove`, `POST admin/businesses/:id/verify`, `POST admin/users/:id/ban`,
`POST admin/bans/:id/lift`, `POST admin/reports/:id/handled`, `POST admin/examples` (development only). Traffic: `GET /api/monitor/waterfall`.

Pictures: `uploads/waterfall/` in the data folder, through `safe-picture.ts` (15 MB, JPG/PNG/WebP/HEIC; re-drawn by sharp; GPS and camera data
gone). Both upload routes are in `tests/upload-inventory.test.mjs`. Removed postings go to `DeletedContent` (kind `waterfall`) like every
deletion on the site; flip `is_deleted` to 0 there to bring one back. umiMails: rejection (with Contest), contest accepted / not, business
verified / not, new candidate, new message; user id 1 gets contested postings, businesses to verify and reports.

Money: paid tiers use `ledgerRow` from `store/wallet.ts` (the member's `seller` account down, the `union` account up, the UnionDollarLog paper
copy written in the same transaction), checked against `unionDollarsOf(...).available`. Off unless Site settings → "UnionWaterfall#11 paid
business tiers" is on. The Union pays nothing either way.

## 5. How it works: the browser side (`includes/uhub/src/features/waterfall/`)

`WaterfallModal.tsx` (the window, the endless scroll with `IntersectionObserver`, the "seen" counter: a tile on screen for a second counts once a
day), `WaterfallTiles.tsx` (`JobTile`, `WorkerTile`), ~~`WaterfallRightPanel.tsx`~~ `WaterfallSharePanel.tsx` (W.009: the left side), `WaterfallUnionSpot.tsx`
(W.009: the right side, the member's roles), `waterfall-look.ts` (W.009: the readable looks), `WaterfallSharesSetting.tsx` (W.011: Settings →
"Hide my job shares from my profile", on by default), `WaterfallTraffic.tsx` (line graphs), `WaterfallThreads.tsx`
(Messages), `WaterfallProfileShares.tsx` (the profile U$ grid, rendered inside the profile's own window because the profile is a dialog
that blocks clicks outside it), `WaterfallAdminPanel.tsx` (Admin Hub → U$ UnionWaterfall#11), `UDollarLogo.tsx`, `waterfall-api.ts` (types, the tier colours
`TIER_LOOK`, `BUSINESS_BACKGROUND`). Also: `features/hub/WaterfallTrafficPage.tsx` (Traffic page 22), the umiMail Contest button
(`features/umimail/UmiMailPanel.tsx`), adminHelp pages (`features/admin-help/admin-help-pages.ts`), Site settings toggles
(`features/profile/SiteSettingsPanel.tsx`), the beacon `trackWaterfall` (`lib/site-monitor.ts`). After changing anything here run
`npm.cmd run build` in `includes/uhub` and commit `dist/` (Docker does not run Vite).

## 6. Development server examples (never in production)

On any server whose `UMINION_ENVIRONMENT` is not `production`, about 17 example jobs (one per job site, a screenshot, an AI-shared one, a
contested one, verified businesses with and without a background picture, a High business and the High-High-High one at the 5th place) and
16 example tiles (every tier, two AI agents) are added once, 5 seconds after the start. They are marked `is_example = 1`, have no owner, and
say "Example" on the tile. Nobody can apply to or message them. Because they have no owner, they never show in anyone's profile U$ grid:
to see that grid on the development server, share a job with one account and open that account's profile from another. Admin Hub → U$ UnionWaterfall#11 → "Put the examples back" / "Remove the
examples". **Production:** never added (the housekeeping and the route both check), and every feed hides rows marked `is_example` there.

## 7. Logs, traffic and what is kept for how long

- Traffic → page 22 "UnionWaterfall#11" (every Traffic viewer, watch only): by period, totals, live jobs per site, why postings were rejected,
  the week's top contributors, what the server saw, the admin log.
- logs.sqlite (the site's monitor): metric `waterfall` (posts, rejected, contested, applies, opens, refusals …) and `waterfall_click` (the
  window's buttons). Raw requests 7 days, errors 90 days, monthly totals kept (the site's rule, README 13.044).
- Errors: every route failure goes to the console and to `error_traces` (`recordTrace`, area "UnionWaterfall#11 …", Traffic pages 18–19).
- `WaterfallSeen` 7 days; `WaterfallDaily` 400 days; postings, applies, tiles, businesses, payments, conversations, bans, reports and the
  admin log are kept (like the store records).

## 8. How to undo it

- **Hide the button only** (keep everything else): in the hub file set `MOBILE_BOTTOM_ROTATION` back to `['pantry', 'soon']`, and in
  `custom-button-actions.ts` / `CustomButtonGrid.tsx` delete the two "button 20" lines each, and put `Button00020.tsx` back to plain (as its neighbours). Rebuild
  `includes/uhub` and commit `dist/`.
- **Take it all out:** revert the commit "V5.01.01 ItBegins". The tables stay in the database and are ignored by older code; drop them by hand
  (uhub-sqlite-web) only if you are sure: the twelve `Waterfall*` tables and, optionally, the four `is_*business_user` columns (SQLite keeps
  unused columns harmlessly). Pictures are in `uploads/waterfall/`.
- **Take away only the profile U$ button:** delete the button and the `WaterfallProfileSharesGrid` lines at the end of
  `MainUhubFeatureV001ForUserProfileModal.tsx` (they are marked "V5.01.01 (Salem, Dec 30)"); the route can stay. Rebuild and commit `dist/`.
- **Turn off one part:** Site settings → "UnionWaterfall#11 reads shared links" (off = only typed words are checked) and "… paid business
  tiers" (off by default).

## 9. Troubleshooting and fixes, step by step

- **"Every link I share is rejected for no pay":** the site most likely refuses robots, so only the typed pay counts. Type the pay. If it is
  really there, press Contest. Check Site settings → "reads shared links" is on. The Admin Hub shows "pay found in" (typed / title / link).
- **A posting never shows:** check its status in "My postings": rejected (Contest), contested (shows with "Under review"), waiting for the
  business to be verified (Admin Hub → Businesses → Verify).
- **"You can share up to 100 jobs …":** the 3-hour limit; it counts from the database, so it frees up as old ones pass 3 hours.
- **A member can't post:** Admin Hub → U$ UnionWaterfall#11 → Bans → Lift.
- **Examples are missing on the development server:** Admin Hub → "Put the examples back". If they show in production, something set
  `UMINION_ENVIRONMENT` wrong: the feeds still hide them there, but check the Compose file (Quest 40 guard).
- **Buy tier says "not open yet":** Site settings → "UnionWaterfall#11 paid business tiers" is off (the start).
- **The window opens behind the sign-in window:** pressing Log in / Sign up inside it closes it and opens it again once signed in.
- **Errors:** Traffic → pages 18–19 (Error traces), search for "UnionWaterfall#11".

## 10. Maintenance: how to change the common things

- The pay floor, limits, tier numbers, prices, colours per site: `uhub-api/server/waterfall-rules.ts` (one place) and the tile colours in
  `includes/uhub/src/features/waterfall/waterfall-api.ts` (`TIER_LOOK`). Change the words that mention them in the window and this file too.
- The rotation speed: `MOBILE_BOTTOM_ANVIL_ROTATE_MS` (7,600 ms) in the hub file.
- A new table or column: `scripts/init-waterfall.cjs` (add only when missing) + `server/db-types.ts`, then run
  `node scripts/schema-list.cjs` (the schema guard, README 13.046).
- New examples: `waterfall-examples.ts` (raise the `MARK` name to add them again on servers that already had them).

## 11. Tests

`uhub-api/tests/waterfall-v501.test.mjs` (build both first). It checks the pay reader and floor, link cleaning and private addresses, the tiers
and the grids' order, and then on a real throwaway server: examples, posting, rejection + umiMail Contest, contest → admin, limits, bans,
tiles (scrubbed, anonymous), seen / clicks / traffic, businesses (verify, waiting, 10 per title, inside apply, anonymous candidate, Reveal),
paid tiers (off, then once per key, ledger + paper copy), the profile U$ grid (logged in only, 14 days, newest first, never rejected
postings or the anonymous tile, pages of 27), the hide switch (W.002), Traffic page 22, and a production server with no examples. Older tests that expected
the wrench on button 24 now say what `main` says about it (button 24 is a plain button), and `banner-actions` checks that a banner to button 20
opens the board (`banner-actions`, `gardenbux-22041`, `million-pixel-22042`, `mobile-dashboard`); `upload-inventory`
lists the two new upload routes; `admin-help-22034` (22 Traffic pages) and `round4-13056` (the quiet seen beacon) know about page 22.
Whole suite on Dec 30: 270 of 270 passed.

---

## 12. Quests

> *No board today promises that a job is real, that an applicant is real, or that anyone will answer. A board that fixes those three, and puts
> full-time jobs and same-day shifts in one app, beats everything out there.*

The work to come, in batches that build on this foundation, in priority order. The numbers in brackets are the ideas in section 16 (they never
change). Quest IDs (W1-1 …) are permanent; do one batch at a time, after Salem gives the go-ahead. Mark a quest done here with its change-log
entry number (section 17: W.003, W.004 …).

### Batch W1 · Real jobs (trust first)
- **W1-1 Live-job check + "last confirmed open"** [1, 2, 91]: recheck every shared link once a day with the safe reader (section 3); hide a job
  the moment its page is gone; show "last confirmed open" on every tile.
- **W1-2 Read the words inside screenshots** (Salem's ask): find the pay, company and location in a picture automatically (text reading in a
  background worker on our own server; the picture never leaves it), so picture postings need no typed pay.
- **W1-3 Scam warnings built in** [4, 5, 43, 786, 798]: flag postings and messages that ask for bank details, an SSN, a payment, or a move to
  text / WhatsApp / Telegram; never allow a posting that charges applicants.
- **W1-4 Duplicate killer** [39]: one listing when several members share the same job; the first sharer gets the contribution, later ones a
  "seen it too" count.
- **W1-5 Pay honesty labels** [8, 9]: "pay from the employer's page" vs "pay typed by a member", on every tile.
- **W1-6 Stronger business checks** [3, 44, 46]: a work email at the business's own domain before the card goes to user id 1.

### Batch W2 · Nobody gets ghosted (business postings)
- **W2-1 Status tracker on every inside apply** [11, 79]: received, reviewed, shortlisted or not, hired or not, shown to the candidate.
- **W2-2 Auto-close loop** [12]: when a business closes a posting, everyone still waiting gets a polite "this role is closed" umiMail.
- **W2-3 Response score on every business card** [7, 80]: share of candidates who got any answer, and "you'll usually hear back in X days".
- **W2-4 No new postings while candidates sit untouched** for more than X days [13].

### Batch W3 · Applying fast and fair
- **W3-1 One tap, tile attached** [14, 69]: an inside apply carries the candidate's tile and CV words (already), plus saved answers [213].
- **W3-2 "Genuinely interested" signal + daily apply allowance** [21, 64, 66] (the 100 per 3 hours is the first step).
- **W3-3 Two-sided interest before contact** [20], **hide this company for good** [99], **cover letters off by default** [194].
- **W3-4 "Why was I rejected?" + human review** for every automated step [61, 62] (Contest is the first version).

### Batch W4 · Better anonymous tiles (Looking for Workers)
- **W4-1 Credential wallet + license badges** [78, 89]: licences and certificates checked once, shown as badges (never a name).
- **W4-2 Weekly availability** [162] and **language level badges** [738].
- **W4-3 Short skills checks / work samples** [65] that prove who can do the job.
- **W4-4 "Employers apply to you" offers with pay** [74]: a business sends an offer with the pay range to a tile; the candidate answers anonymously.
- **W4-5 Blind first look made a rule** [68]: nothing that can show a name, gender or face, ever; a scanner for tiles that try.

### Batch W5 · Finding work faster
- **W5-1 Job alerts by umiMail and phone notification** (search words + site), and a weekly "work paying $30.22+ near you" digest [899].
- **W5-2 Saved-job folders** [753] and **share a job to a friend** [752] (with the site's Share button rules, README 25).
- **W5-3 Filters by employer type and hiring speed** [101, 106], union / non-union label [580].
- **W5-4 Commute-time search** [93] (only with a place the member types; never their phone's location without asking).

### Batch W6 · Safe conversations
- **W6-1 Keep chats on the board** [43]: warn when someone asks to move to text, WhatsApp or Telegram.
- **W6-2 Block and report from any message** [224], **export a conversation** [238], **scheduled send** for businesses [237].

### Batch W7 · Admin, fraud and data
- **W7-1 Fraud review queue with risk scores** [963] and **fraud ring detection** [787] (same device / wording across accounts).
- **W7-2 Picture moderation** for screenshots, logos and backgrounds [824].
- **W7-3 Weekly email to user id 1** with three numbers to act on [956]; a monthly CSV export of the Traffic page.

### Batch W8 · Same-day shifts in the same board (the second half of the goal)
- **W8-1 Shift postings** next to full-time jobs [22], with **clear cancel rules** [29] and **a favorites bench** [25].
- **W8-2 Reliability score** [23] and **fair deactivation with a real appeal** [56, 57].
- **W8-3 Same-day pay** [26] (only once Salem decides how money moves; never by hand).

### Batch W9 · Reach
- **W9-1 Google for Jobs markup** on public job pages [36], **public ATS import** (Greenhouse and the like) [37].
- **W9-2 Referral button on every job** [84], **QR code at a business's door** for its jobs [205].

### Batch W10 · Phones and access
- **W10-1 Accessible to WCAG AA**, screen-reader tested, with a "need help applying?" button [60].
- **W10-2 Spanish and more languages** [726–739], **voice search** [126], **offline saved jobs** [741].

### How To Have the jobBoard Make Money in the Future:

*(Salem: not until 100,000+ active users. The business tiers are already built and switched off; everything else here is notes.)*

How boards make money

Indeed: 3 free posts a month, then employers pay per click or per started application. New accounts get a $75 credit.
LinkedIn: one free job at a time, then pay per view. Recruiter seats run about $170 a month up to $15,000 a year. Seekers pay for Premium.
ZipRecruiter: a subscription per job ($16 to $24 a day, or $299 to $719 a month). One post goes out to 100+ boards.
Niche boards: flat fees, like $299 a post at Remote OK and We Work Remotely, or $399 at Dice. Idealist prices by who posts ($145 nonprofits, $195 businesses).
Shift apps (Instawork, Bluecrew, Veryable, Traba): bill the business an hourly markup of about 35 to 45%, plus a hire fee that shrinks the more hours a worker has done.
Freelance markets: Fiverr takes 20% from sellers and holds the money 14 days. Upwork makes freelancers pay small "Connects" to bid, which cuts spam.

Who's winning and losing

Indeed and LinkedIn dominate and are racing to add AI helpers for both sides.
Monster and CareerBuilder went bankrupt in 2025 and sold for about $28 million. Glassdoor was folded into Indeed.
Hired and Vettery grew too fast on one-off hire fees and were absorbed.
HiringCafe is the new upstart. Employers can't post there: it reads company career pages directly and rechecks daily that each job is still open.
Incredible Health flips it: hospitals apply to nurses.

What is built for later (W.001): `BUSINESS_TIERS` in `waterfall-rules.ts` (High Business $20 a month = 25 postings a month;
High-High Business $100 a week = 25 a week; High-High-High Business $100 a day = the 5th, 15th, 25th … places, at least 100 times a day),
paid in unionDollars, OFF until Site settings → "UnionWaterfall#11 paid business tiers". Ideas for later: [31, 32, 33, 34, 35, 58, 75, 81, 82,
83, 92] and section 16 "Money model and pricing (866 to 891)". Members (people looking for work) never pay [35].

## 13. Hmm...InterestingNotes

- *Incredible Health flips it: hospitals apply to nurses.*
- Salem, brainstorming out loud (word for word): *"I love the idea of our signed in people; names&gender redacted, lists what they've done and for
  how long and a few notes about where theyve worked with how many years recently" so that way companies that sign up as businesses looking to
  hire; can message these folk directly. and if they respond; the name and gender still stays redacted unless that individual wishes to reveal
  themselves. but the goal is to be able to go through the whole hiring process without knowing name and gender and i like this idea of
  companies looking through CVs of sorts without names and without pictures and without genders just briefs about who they are similar to
  tiles (spotifyTiles; that uminionEverything knows about) but in rows of 3 and columns of 3 and its an endless scroll downs howing different
  categories and fields of ppl showing up in random; unless a filter search was turned on with keywords like only project managers or only
  nurses and then those only would appear. cant filter with gender or names or if they have provided pics.*
  → Built in V5.01.01 as "Looking for Workers" + Messages with "Show my name". Next: W4 (badges, offers with pay) and W2 (no ghosting).
- The "i already have all the people" plan: 50,000+ members sharing $30.22+ work they find, businesses hiring for free, picking people without
  seeing names or genders. That is the edge over Indeed and LinkedIn, so the free parts must stay free.
- AI agents look for work too now: they are welcome on both tabs, always after people, and marked "AI".

## 14. Optional Quests

- **O-1 AI career coach for members** [16] and **AI hiring helper for businesses** [17] (with the AI rules in [40, 61, 62, 63]).
- **O-2 Anonymous company reviews** with private employment checks [47, 48].
- **O-3 Community feed for workers** [88] and **resume swap** between members [400].
- **O-4 Scam loss promise** [813] (needs Salem's OK: the Union never pays without it) and **shared fraud signals** with other boards [814].
- **O-5 Referral bonuses paid through us** [85] (money: Salem first).
- **O-6 Photo portfolio of past work** for trades [87] (pictures of the work only, never of the person, so tiles stay anonymous).
- **O-7 SOC 2 audit, breach plan, accessibility report** [986, 987, 985] when big employers ask.
- **O-8 Volume buttons / quick actions in the apps** for Apply and Save.

## 15. Questions still open for Salem

1. **Ranges:** a posting of "$25–$35/hr" counts today because its top end reaches $30.22. Should the low end decide instead?
2. **Tiers each week:** the tile's colour and place follow the last 7 days; the users table's special switches stay on once earned. Right?
3. **Business limits:** 10 postings a month, and 10 per job title in a year, for every tier. Should the paid tiers get more per job title?
4. ~~**High-High-High ($100/day)**~~ Answered Jan 1 (Salem, W.010): 25 a month, 50 a week, 100 a week; $20 a day, $100 a week, $200 a month.
5. **The phone button's words:** the pink U$ says "Find Work". Another word?
6. **Button 24** was the wrench (GitHub link); the GitHub page is still the "Code" button on button page 1. Fine?
7. **LinkedIn, Indeed, ZipRecruiter** take no applications from other websites, so Apply opens their page in a new tab; only business postings
   on our board receive the member's tile. Fine?
8. **Pictures:** until W1-2, a screenshot needs the pay typed in, or it is rejected (with Contest).
9. **Who can write to people looking for work:** verified businesses only (members can open and read tiles). Fine?
10. **Logged-out visitors** can browse both tabs (not post, apply or message). Fine?
11. ~~**Profile U$ grid:** should members get a switch to hide their shares from their profile?~~ Answered Dec 30 (Salem: yes): built as W.002.

---

## 16. The 1,000 ideas (the research, word for word)

From the Claude Doc "JobSearchBoard research: ideas and understandings" (research Dec 27–28, 2026). The summary first, then every idea.

##### Summary

The biggest opening is trust: no board today guarantees that a job is real, that an applicant is real, or that anyone will answer. A board that fixes those three, and puts full-time jobs and same-day shifts in one app, would beat every board studied here. Research ran Dec 27, 11 AM to midnight ET; 92 ideas are listed below.

###### The ten strongest ideas

1. **Only live jobs:** recheck every job against the employer’s own site or ATS daily and show “last confirmed open”. Ideas 1, 2 and 91; fixes ghost jobs, the top complaint of 39% of seekers.
2. **Nobody gets ghosted:** four required status updates on every application (received, reviewed, shortlisted, decided), fed by ATS status sync, and a public response score per employer. Ideas 7, 11, 12 and 79; copied from USAJobs’ federal rule.
3. **Pay on every post, nationwide.** Idea 8; 61% of seekers skip posts without pay, and 15 states already require it.
4. **Verified employers and verified posters, with all chats kept on the platform.** Ideas 3, 5, 43 and 44; LinkedIn says 90% of scam messages try to move off-platform.
5. **Jobs and same-day shifts in one account,** with reliability scores, favorite-worker benches and same-day pay. Ideas 22 to 26; no board does both well.
6. **Employers pay for results, seekers never pay.** Free posting, charge per application, per hire or when both sides connect, plus a flat-price option. Ideas 31 to 35; avoids the click-fraud and paywall complaints.
7. **Stop the AI application flood:** daily apply limits, an “interested” signal, detection of bulk AI applications, and short skills checks over polished resumes. Ideas 21 and 64 to 66; LinkedIn was getting 11,000 applications a minute.
8. **Explain every automated rejection and offer a human review.** Ideas 40, 61 and 62; required in Colorado and California from Jan 1, 2027, so build it in from day one.
9. **One-minute phone apply with a reusable profile and credential wallet.** Ideas 14, 69 and 78; long mobile forms halve completed applications for hourly workers.
10. **Referrals built in:** a refer button and “referred by” flag on every job. Idea 84; referred candidates are hired about 9 times as often as cold applicants.

###### Key understandings

- **How boards make money:** general boards sell visibility (pay per click or per started application at Indeed and LinkedIn, per-day subscriptions at ZipRecruiter); shift apps bill an hourly markup of about 35 to 45%; niche boards charge flat fees ($299 to $399 a post); freelance markets take a cut from both sides (Fiverr 20% from sellers).
- **Who’s winning and losing:** Indeed and LinkedIn dominate and are racing to add AI agents; Monster and CareerBuilder went bankrupt in 2025 and Glassdoor was folded into Indeed; Hired and Vettery were absorbed after, by one account, expanding too fast on one-off fees.
- **The plumbing decides reach:** most jobs arrive by ATS feed or API, Google for Jobs reads JobPosting markup for free traffic, and status sync back from the ATS is what makes ending ghosting possible.
- **The law is moving fast:** pay ranges in 15 states, AI hiring notices in NYC now and Colorado and California in 2027, FCRA rules if we score workers, and a federal two-factor test for contractor versus employee.
- **Shift work runs on reliability:** fill rate, no-show backups, ratings, and same-day pay are what businesses and workers choose on; sudden deactivation without a reason is workers’ top complaint.

##### Ideas list we can implement

Each line is one idea and what inspired it. The list grows every research round; numbers stay fixed so we can refer to them.

###### Trust: real jobs, real people

1. **Live-job check:** recheck every job against the employer’s own career page or ATS daily and hide it the moment it’s gone. Inspired by HiringCafe’s crawler; fixes ghost jobs.
2. **“Last confirmed open” date on every job:** show when we last saw it live, not just when it was posted. Fixes ghost jobs (39.3% of seekers’ top problem, iHire 2026).
3. **Verified employer badge:** check business registration, domain email and a real person before a company can post. Fixes fake recruiters on LinkedIn and ZipRecruiter (FTC data).
4. **Never charge applicants, ever, and ban any post that does.** Google’s own rule; kills a whole class of scams.
5. **Scam warnings built in:** flag posts that ask for bank details, SSN, payment, or a move to text or WhatsApp. Fixes the FTC’s top job-scam patterns.
6. **Verified applicant badge for employers:** ID-checked seekers, to answer the 23.6% of employers getting fake applicants (iHire 2026).
7. **Employer response score on every company page:** percent of applicants who got any answer, and how fast. Fixes ghosting (53% ghosted, Criteria 2026).

###### Pay and honesty

8. **Pay range required on every post, nationwide,** not just in the 15 states that demand it. 60.7% of seekers skip posts without pay (iHire 2026); also keeps us inside Maine’s third-party rule.
9. **Only employer-given pay shown as pay;** our estimates labeled as estimates. Mirrors Google’s baseSalary rule.
10. **Show the real all-in cost for gig shifts to the business, and the real take-home to the worker.** Inspired by Instawork’s all-in rate and TaskRabbit’s “tips and expenses go 100% to the worker”.

###### Ending ghosting

11. **Application status tracker for every applicant** (received, viewed, interviewing, rejected, hired) fed by ATS status sync. Inspired by Indeed’s Disposition Sync API.
12. **Auto-close loop:** when a job fills or closes, everyone still waiting gets a polite “this role is closed” message automatically.
13. **Employers can’t post a new job while they have applicants untouched for more than X days.** My own idea; turns the response score into a rule.

###### Matching and applying

14. **One profile, one-tap apply everywhere,** with the profile sent straight into the employer’s ATS. Inspired by Indeed Apply and LinkedIn Easy Apply.
15. **Cap screener questions at a small number** (Indeed sees drop-off above 20). Keeps applying fast.
16. **AI career coach for seekers** that learns skills, commute, schedule and pay wants. Inspired by Indeed Career Scout.
17. **AI hiring helper for employers** that suggests better titles, pay and benefits from market data. Inspired by Indeed Talent Scout and LinkedIn Hiring Pro.
18. **Employer ratings train the matcher:** thumbs up or down on applicants improves the next matches. Inspired by ZipRecruiter.
19. **“Invite to apply”:** matching pushes great-fit seekers to the employer, and vice versa. Inspired by ZipRecruiter.
20. **Two-sided interest before contact:** employer and seeker both say yes, then they connect. Inspired by HiringCafe’s planned Talent Network; cuts spam both ways.
21. **Paid or limited “bids” to stop spam applications:** a small daily apply allowance, like Upwork’s Connects. Fixes employers’ flood of unqualified applicants (55.7%).

###### Shift and gig work inside the same board

22. **One account for full-time jobs and same-day shifts.** No board does both well; Indeed Flex and Instawork are separate apps.
23. **Reliability score for shift workers** (show rate, on-time, completion). Inspired by Veryable and Instawork.
24. **Top-worker tier** with earlier access to shifts and higher pay. Inspired by Instawork Top Pro.
25. **Favorites bench:** businesses save workers they liked and offer them shifts first. Inspired by Qwick “Build Your Bench” and Veryable labor pools.
26. **Same-day pay** to debit card after a shift. Inspired by Instapay, Shiftsmart and Bluecrew On Demand Pay.
27. **Shift-to-hire path** with a hire fee that shrinks as hours grow, free after a set number. Inspired by Qwick and Instawork.
28. **GPS-verified clock in and out.** Inspired by Shiftsmart.
29. **Clear cancel rules for both sides** (for example, free cancel with 24 hours’ notice; late cancels cost a minimum). Inspired by Instawork and Veryable.
30. **Paid sick leave that builds per shift.** Inspired by Bluecrew; a selling point to workers.

###### Money model

31. **Free posting for small employers, pay only for results** (per application or per hire), never per click. Fixes the click-fraud worry of pay per click.
32. **Flat-price option** for small businesses who hate bidding. Inspired by We Work Remotely’s $299 per post.
33. **Charge when both sides connect,** not before. Inspired by HiringCafe’s plan.
34. **Shift work earns a published markup,** stated up front to the business. Veryable publishes 35%.
35. **No paywall for job seekers.** FlexJobs charges seekers, and many complain; we stay free for workers.

###### Reach and plumbing

36. **Google for Jobs markup on every job from day one,** with Indexing API updates. Free traffic.
37. **Read jobs directly from public ATS APIs** like Greenhouse’s, so employers don’t have to retype them.
38. **Ship our own Apply API and status sync** so ATS vendors can plug in, the way Indeed does.
39. **Duplicate killer:** merge the same job posted by an employer, agency and aggregator into one listing. Fixes the mess Indeed’s 2026 feed policy targets.

###### Compliance by design

40. **Built-in NYC-style AI notices:** tell applicants when AI screens them, offer a human alternative, and publish bias audit results. Inspired by NYC Local Law 144.
41. **Treat any worker score we sell as an FCRA report:** consent first, show the worker their data, and let them dispute it. Inspired by the CFPB circular and the Eightfold lawsuit.
42. **Worker-type picker per shift** that follows the federal two-factor test and state ABC tests. Inspired by the 2026 DOL proposal.

###### Added Dec 27, round 2

43. **Keep every chat on our platform and warn when someone asks to move to text, WhatsApp or Telegram.** LinkedIn says 90% of reported scam messages try to move off-platform.
44. **Verify the person who posts, not just the company:** posting rights tied to a verified identity and a verified work email at that company. Inspired by LinkedIn’s recruiter and job-poster verification.
45. **Coworker vouching for work history,** so fake resumes are harder. Inspired by LinkedIn’s Sept 2026 vouching.
46. **Companies can remove people who falsely claim to work there.** Inspired by LinkedIn’s verified Company Pages.
47. **Company reviews with real anonymity:** we verify employment privately, never show names, and say so plainly. Fixes the 2024 Glassdoor real-name backlash.
48. **One review per person per company per year, and ban paid or pressured reviews,** with a public alert on companies that inflate. Copied from Glassdoor’s rules.
49. **“Connect with the hiring manager” for free,** with a monthly limit to stop spam. Fixes LinkedIn charging seekers for InMail.
50. **Show seekers how they stack up** (“strong fit”, “stretch”) free, not behind a paywall. LinkedIn sells this in Premium.
51. **Short recorded intro, done once, attached to every application.** Inspired by Wellfound’s single AI interview; saves seekers repeating themselves.
52. **Show equity and bonus alongside pay** when the job has them. Inspired by Wellfound.
53. **Private job search by default,** so a current boss can’t see it. Inspired by Wellfound.
54. **Employer’s own worker pool gets shifts first, then our marketplace, then their agencies,** all on one screen and one invoice. Inspired by Indeed Flex.
55. **Employer approves each booking before it’s final** (or turns on auto-approve). Inspired by Indeed Flex.
56. **Fair deactivation for workers:** written reason, evidence, 14 days’ notice for non-safety issues, and a real appeal with a person. Fixes gig workers’ top complaint; matches Seattle’s rules.
57. **Never deactivate for low ratings alone or for turning down shifts.** Follows Seattle’s law and keeps workers free to choose.
58. **Flat-price plans next to pay-per-result,** like Dice’s $399 single job, for employers who want a fixed bill.

###### Added Dec 27, round 3

59. **Wording checker on every job post** that flags age-coded phrases (“recent grad”, “digital native”) and other biased words before it goes live. Inspired by AARP’s findings; protects employers and seekers.
60. **Accessible from day one:** every page and the apply flow tested with screen readers to WCAG AA, plus a “need help applying?” button that reaches a person. Fixes ADA suits over job portals.
61. **“Why was I rejected?” built in:** when any automated step rejects someone, they get a plain-language reason and a button for human review. Matches Colorado SB 26-189 and California’s 2027 rules everywhere.
62. **AI opt-out for applicants:** choose “a human reviews me first” on any job. Matches California’s opt-out rule.
63. **Three-year record of every automated hiring decision** for audits. Required in Colorado from 2027.
64. **Limit applications per day per seeker** and show the employer a “genuinely interested” signal. Fixes the AI auto-apply flood (11,000 a minute on LinkedIn).
65. **Skills proof over AI-polished resumes:** short skills checks or work samples that show who can actually do the job. Answers LinkedIn’s CEO’s “sea of applicants” problem.
66. **Detect bulk AI-generated applications** (identical cover letters, impossible apply speeds) and rank them lower. Fixes the employer flood.
67. **Standard skills list behind every profile and job** (map to O*NET) so matching works on skills, not keywords. Inspired by Textkernel.
68. **Blind first look option for employers:** hide name, photo, age clues until the shortlist. Inspired by parsing anonymization.

###### Added Dec 28, round 4

69. **Phone-first apply in under a minute** for hourly jobs: name, phone, profile, done. Glassdoor found long mobile forms cut completed applications by half.
70. **Paid backup workers on standby for big shifts,** sent automatically when someone no-shows. Inspired by Traba’s 24/7 ops team.
71. **Supervisor rating after every shift feeds matching.** Inspired by Traba and Instawork.
72. **Photo timesheets checked by AI** for missing or wrong hours before payroll. Inspired by Traba’s computer vision.
73. **“Bring your own workers” software plan:** businesses manage their own staff in our app for a small fee. Inspired by Traba’s 15% software-only option.
74. **“Employers apply to you” mode for skilled seekers** in short supply (nurses, trades, drivers): build a profile once, let employers send offers with pay. Inspired by Incredible Health.
75. **Never depend only on one-off placement fees;** mix subscriptions and per-result fees so money keeps coming in a slow market. The lesson from Hired and Vettery.
76. **Grow one city and one job type at a time** before expanding. Also from Hired and Vettery’s over-expansion.
77. **Remote I-9 by live video built in** for W-2 shift workers, so they can start the same day. Inspired by USCIS’s remote procedure and Indeed Flex.
78. **Credential wallet:** licenses, certificates (forklift, food handler, RN) verified once and shown on every application. Inspired by Incredible Health’s credential screening and Indeed Flex’s “certifications on file”.

###### Added Dec 28, round 5

79. **Four required status updates on every application,** the federal standard: received, reviewed, shortlisted or not, hired or not. Employers who skip them lose ranking. Inspired by USAJobs.
80. **“You’ll usually hear back in X days” on every job,** based on that employer’s real history. Inspired by OPM’s 15 to 30 day guidance.
81. **Lower prices for nonprofits, free volunteer listings.** Inspired by Idealist’s pricing by organization type.
82. **Charge recruiters and staffing agencies differently from direct employers,** and label which is which on every post. Inspired by Idealist; tells seekers who they’re dealing with.
83. **Searchable talent directory as a cheap add-on** for small employers. Inspired by Remote OK’s $249-a-year directory.

###### Added Dec 28, round 6

84. **Referral button on every job:** anyone can refer a friend, and the employer sees “referred by” at the top. Referred candidates are hired about 9 times more often than cold applicants (Lever study).
85. **Optional referral bonuses paid through us,** set by the employer, so workers earn for helping friends get hired. Inspired by referral retention data.
86. **“Who do I know there?” on every company page** once a seeker connects contacts by choice. Inspired by LinkedIn’s network effect.
87. **Photo portfolio of past work on worker profiles** for trades and shift work (a finished wall, a plated dish). Inspired by go2work.
88. **Community feed for workers to share tips and work** so the board isn’t only visited when job hunting. Inspired by Trade Hounds and go2work.
89. **License check built into the trade profile** (electrician, plumber, CDL) with a verified badge. Inspired by go2work’s license validation.
90. **Pay freelancers fast:** a short hold, far below Fiverr’s 14 days, with an instant option. Fixes a common freelancer complaint.
91. **Pull in jobs from employers’ own career sites, like an aggregator, but only after the live-job check (idea 1),** so seekers get breadth without ghost jobs.
92. **Paid placement clearly labeled “Sponsored” and never allowed to outrank a much better match.** Fixes aggregators ranking partly by bids.

###### Search and finding jobs (93 to 127)

93. **Commute-time search:** filter by real travel time by car, bus, bike or on foot, not by miles. Fixes the “10 miles away” job that takes 90 minutes by bus.
94. **Transit at shift times:** show only jobs reachable by public transit at the actual start and end times, including late-night service. Night-shift workers without cars get stranded today.
95. **Search by schedule shape:** “weekdays 9 to 2”, “nights only”, “weekends only”. Parents and students search by when, not what.
96. **Exact hours-per-week filter** (for example 20 to 29 hours) for people protecting a benefit or a second job.
97. **Plain-language search:** “warehouse job near me that pays weekly, no weekends” turns into filters automatically. Inspired by AI search on Indeed.
98. **Alerts that never repeat:** saved-search digests show only jobs you haven’t seen. Fixes alert emails resending the same jobs.
99. **Hide this company or jobs like this, for good.** Fixes seeing the same employer that already rejected you.
100. **Seen and applied markers** grey out jobs you opened or applied to, across phone and computer.
101. **Filter by employer type:** family-owned, public company, nonprofit, co-op, government, franchise.
102. **Search by the perk that matters:** tuition help, onsite childcare, free meals, uniform provided, tools provided.
103. **Pay heat map:** a map view that shades neighborhoods by typical pay for the job you searched.
104. **Jobs on my route:** enter home and a second stop (school, daycare) and see jobs along the way.
105. **Start-date filter:** “can start this week” versus “starts in three months”.
106. **Filter by hiring speed:** employers who usually hire within a week, from their real history on the board.
107. **“No degree needed” filter confirmed by the employer,** plus “degree or equal experience”. Inspired by states and big employers dropping degree rules.
108. **Background-check policy filter:** “fair chance employer”, “no credit check”.
109. **Drug-test policy filter,** for example no cannabis test where it’s legal.
110. **Filter by hiring style:** “one interview”, “walk-ins welcome”, “no video interview”.
111. **Working-language filter:** jobs where the team works in Spanish or another language, and jobs that pay extra for being bilingual.
112. **Physical demands filter:** lifting limits, standing all day, seated work. Inspired by O*NET work-context data.
113. **Work environment filter:** indoor, outdoor, refrigerated, hot, noisy.
114. **“Similar jobs that pay more”** button on every listing.
115. **Search inside one company:** all its openings across locations, grouped, with the closest location first.
116. **Sort by take-home after commute cost:** subtract estimated gas or fare from pay. A $1 raise that costs $40 a week in gas isn’t a raise.
117. **Advanced search for power users:** exact phrases, exclude words, OR, saved with a name.
118. **Job-title synonyms:** “CNA” finds “certified nursing assistant”, “forklift” finds “PIT operator”. Inspired by O*NET alternate titles.
119. **Real title shown beside creative titles:** “Customer Happiness Ninja (customer service rep)”.
120. **New versus reposted kept apart** in the freshness filter, so a reposted old job doesn’t pose as new.
121. **Honest applicant count:** “fewer than 10 applied” or “200+ applied”, so seekers know their odds.
122. **Pipeline label required:** employers must mark posts that collect resumes with no current opening. Fixes talent-pool posts that look like real jobs.
123. **Promote-from-within filter:** share of the company’s roles filled by internal moves, from employer data.
124. **Editor collections:** “jobs that train you from zero”, “jobs with pensions”, “jobs with set schedules”.
125. **Incognito search:** searches not saved and not used for suggestions, plus clear-history.
126. **Voice search** for people whose hands are busy or who don’t like typing on a phone.
127. **Snap a “Now hiring” sign:** take a photo of a sign in a window and get that business’s posting and apply link.

###### Job posts and company pages (128 to 157)

128. **Structured post builder:** duties, schedule, pay, place and requirements go in fields, not a wall of text.
129. **“A day in this job”** section on every post: what a normal shift looks like hour by hour.
130. **Must-have versus nice-to-have split,** with a cap on must-haves. Long wish lists scare off qualified people, especially women (the well-known HP finding).
131. **Reading-level checker** that nudges posts toward plain English.
132. **Post length meter** that flags posts too long to read on a phone.
133. **Real photos of the workplace** (the actual floor, the break room), no stock photos.
134. **Uniform photo:** a picture of exactly what you’d wear on the job.
135. **Meet your manager card:** name, photo and a short note from the person you’d report to.
136. **Team snapshot:** team size and the roles you’d work with.
137. **Schedule notice statement:** how far ahead schedules are posted and how often they change. Inspired by fair workweek laws in NYC, Seattle and Chicago.
138. **Typical tenure in this role,** so seekers can spot revolving doors.
139. **Why the job is open:** new role, growth, or replacing someone.
140. **Hiring steps map** on each post: each step, who you meet, how long it usually takes.
141. **Total pay calculator** on each post that adds the employer’s health premium share and retirement match to wages.
142. **Cost-to-worker disclosure:** required uniforms, shoes, tools or licenses, and who pays for them.
143. **Getting there box:** parking cost, nearest bus or train stop, bike storage.
144. **Shift differentials spelled out:** extra pay for nights, weekends and holidays.
145. **Base versus typical tips** shown separately for tipped jobs.
146. **Overtime facts:** how often it’s offered and whether it’s mandatory.
147. **Commission explained plainly** with typical first-year earnings, and a clear “commission only” flag.
148. **Probation and benefits start date** shown on the post.
149. **Office-days detail** for hybrid jobs: how many days, which office, any relocation.
150. **Travel required** as a percent of time.
151. **Company news strip:** recent layoffs (from public WARN notices), funding and openings or closures, on the company page.
152. **Ownership change flag:** the company was recently bought, merged or taken over by a private equity firm.
153. **Company Q&A:** seekers ask, verified current employees answer.
154. **Employee-checked benefits:** workers confirm whether each listed benefit is real.
155. **Post templates by job type** with fair defaults pre-filled (pay range, schedule fields).
156. **Number of openings shown:** hiring one person or twenty.
157. **Phone preview before publishing:** employers see exactly how the post looks to a seeker on a phone.

###### Seeker profiles (158 to 190)

158. **Turn any resume into a profile,** including a phone photo of a paper resume.
159. **Build a profile by chatting,** no resume needed: answer a few questions and the profile writes itself. For hourly workers who never made a resume.
160. **Several profile versions** for different job types (one for warehouse, one for office), each sent to the right jobs.
161. **Profile strength meter that explains why:** “adding your availability gets you 3 times more shift offers”.
162. **Weekly availability calendar** on the profile that employers can see.
163. **Dealbreakers up front:** no nights, longest commute, minimum hours, shown to employers before they reach out.
164. **Private pay floor:** seekers set a minimum; they’re only shown and contacted for jobs above it, and employers never see the number.
165. **Career-break entries** with simple reasons (caregiving, health, study, travel) so gaps aren’t blank. Inspired by LinkedIn’s career breaks.
166. **Short and long profile views:** employers see a 10-second card first, then open the full profile.
167. **Voice note “about me”** for people who speak better than they write.
168. **Gig and self-employment count as experience:** delivery driving, rideshare, an Etsy shop, cleaning clients.
169. **Volunteer and unpaid work** listed as real experience.
170. **Duties-to-results helper:** turns “responsible for stocking” into “kept 40 aisles stocked on overnight shift”, only from what the seeker says.
171. **References on file with consent,** collected by a short form so employers don’t chase phone calls.
172. **Work authorization stated once,** shown only to employers who must ask.
173. **Field-by-field visibility:** hide current employer, last name or photo until the seeker chooses to share.
174. **Download a clean resume** generated from the profile, in a format ATS software reads well.
175. **Portfolio previews** for GitHub, Behance, Dribbble and personal sites.
176. **“Open to” chips:** relocation, part time, contract, temp-to-hire.
177. **“Need a job by” date** so employers know who’s urgent.
178. **Pause mode:** keep the account but stop all outreach while happily employed.
179. **Name pronunciation and pronouns,** both optional.
180. **Education without dates** option, to reduce age guessing.
181. **Import from a LinkedIn data export file,** so nobody retypes their history.
182. **Profile version history** so a seeker can undo changes.
183. **Work-style chips the seeker picks** (team or solo, fast-paced or steady), never a personality score.
184. **Earned badges from real shifts:** “120 hours as line cook on this board”, created by completed work, not self-claimed.
185. **Driver’s license and own-car flags** for jobs that need them.
186. **Own equipment list:** own tools, own laptop, own truck, own clippers.
187. **No salary-history field anywhere,** since many states ban asking for it.
188. **Fresh-profile nudge** every 90 days to update.
189. **Two-line pitch drafted from the profile,** editable, used as the opener on applications.
190. **Free profile views insight:** how many employers looked this week and for which job titles. LinkedIn sells “who viewed” in Premium.

###### Applying (191 to 215)

191. **Apply basket:** save jobs, review them together, then send each with its own short note.
192. **Autosave across devices:** start an application on the phone, finish on a computer.
193. **Match highlighter:** shows which of your skills match this post and which to lead with, without inventing any.
194. **Cover letters off by default;** employers must give a reason to require one.
195. **Knockout questions shown before you start,** so nobody spends 20 minutes then fails the first filter.
196. **“Am I a fit?” preview:** a checklist of the post’s must-haves against your profile.
197. **Withdraw button** that tells the employer politely.
198. **Seeker job-hunt notebook:** notes, contacts and follow-up reminders for each application.
199. **Share a shortlist** of jobs with a partner or parent to get their advice.
200. **Already-applied warning** for the same role or a near-twin at the same company.
201. **Apply by text message:** text a code from a sign or flyer to start applying.
202. **Referral code field** on the application for codes friends share.
203. **Caseworker apply with consent:** a job coach or workforce counselor applies for a client who approves each one.
204. **Apply together:** two friends or a couple apply as a pair for matching shifts.
205. **QR code at the business door** that opens that location’s jobs.
206. **Application receipt** with a copy of everything you sent.
207. **Take a test once, share it many times:** typing, Excel or safety scores reused across employers with consent.
208. **Time-to-apply estimate** on each post (“about 3 minutes”).
209. **Long-form warning:** tells you when Apply leads to an outside form and how long it usually takes.
210. **Typo check** on written answers before you send.
211. **“Tell me when they hire”:** follow a company with no fitting opening and hear first when one opens.
212. **Job fair badge scan:** an employer scans a seeker’s QR code at a fair and gets their profile, with the seeker’s consent.
213. **Saved answers library** for common questions like “why this job?”.
214. **“Keep me for future roles”** checkbox when a seeker is turned down.
215. **Accommodation request on any application,** sent privately to the person who handles it, never to the screener.

###### Messaging (216 to 240)

216. **Kind message templates for employers:** specific, warm rejections and next-step notes they can send in one tap.
217. **Read receipts are optional** on both sides.
218. **Typical reply time shown in the chat** (“usually replies within a day”).
219. **Smart replies** for quick scheduling answers (“Tuesday works”, “Can we do later?”).
220. **Two-way chat translation** with the original text one tap away.
221. **Voice messages in chat** for workers on the move.
222. **Masked phone calls** through the platform so neither side shares a real number, like rideshare apps do.
223. **One thread per application,** with every message, file and status change in one place.
224. **Block and report from any message** in one tap.
225. **Hiring-team inbox:** several teammates share a candidate thread and leave notes the candidate never sees.
226. **Limits on mass messages:** recruiters can’t blast hundreds of identical messages; each needs a personal line.
227. **Quiet hours:** no messages to seekers late at night unless they turn that on.
228. **Pinned key facts** at the top of each thread: the job, the pay and the next step.
229. **Attachment scanning** for malware before a file opens.
230. **Day-of crew chat:** a group chat for everyone on a shift plus the supervisor, closed after the shift.
231. **One-tap “not interested”** that sends a polite reply for the seeker.
232. **Employer FAQ bot in chat** that answers parking, dress code and start-time questions from the post itself.
233. **48-hour nudges** to employers with unanswered candidate messages.
234. **Text-message fallback** for people without data or the app.
235. **Reply by email** and it lands in the chat thread.
236. **First recruiter message must name the job and the pay.** Fixes vague “exciting opportunity” outreach.
237. **Scheduled send** so employers can write at night and deliver in the morning.
238. **Export a conversation** as a file for the seeker’s records.
239. **Do-not-contact list:** seekers can stop one recruiter or agency from reaching them again.
240. **Thank-you note helper** after an interview, written from the seeker’s own notes.

###### Interviews and scheduling (241 to 272)

241. **Self-scheduling links** tied to the hiring team’s real calendars.
242. **Interview reminders with directions** and the name of the person to ask for.
243. **One-tap reschedule,** with the first reschedule never held against anyone.
244. **Automatic prep packet:** format, length, who you’ll meet and what to bring.
245. **Browser video room** with nothing to download.
246. **A phone-call option always offered** in place of video.
247. **Candidates rate the interview experience,** and the results show on the company page.
248. **Structured interview kits:** the same questions and scoring guide for every candidate in a role. Research shows structured interviews predict job success better.
249. **AI interview notes only with the candidate’s consent,** shared with them too.
250. **Panel time finder** that finds one slot across four busy interviewers.
251. **Automatic time zones** so nobody joins an hour early.
252. **Report an employer no-show:** if the interviewer never appears, it counts against the employer’s response score.
253. **Paid work samples:** any take-home task longer than two hours must be paid through us. Fixes unpaid “homework” complaints.
254. **Time cap on take-home tasks,** shown before the candidate starts.
255. **What-to-wear guide** for interviews, by job type.
256. **AI mock interviews by voice** with feedback.
257. **Virtual job fair booths** with timed slots for each employer.
258. **Same-day hiring events** for hourly roles: show up, interview and leave with an offer.
259. **Interview travel paid through us** for onsite interviews the employer covers.
260. **QR check-in at the front desk** that alerts the interviewer.
261. **Scorecards due within 24 hours,** with reminders to interviewers.
262. **Debrief board** that puts every interviewer’s scorecard side by side.
263. **Real interview questions shared by past candidates** for each company.
264. **Calendar sync for seekers** (Google, Outlook, Apple).
265. **Before-work and after-work slots** for people who already have a job.
266. **Interview length shown up front,** with a hard stop.
267. **Interview slots before posting:** a post can’t go live until the manager has blocked time to interview.
268. **Background check progress** shown to the candidate step by step.
269. **Drug-test site booking** near the candidate, with open times.
270. **Paid working interviews** booked through the shift system.
271. **Interviewer etiquette nudges:** start on time, introduce yourself, explain next steps.
272. **Round-count promise:** if an employer adds more interview rounds than the post said, the candidate is told and it counts against the employer’s score.

###### Offers and negotiation (273 to 297)

273. **Digital offer letters** that the candidate reviews and signs themselves in the app.
274. **Offer comparison** side by side: total pay, commute, benefits, schedule.
275. **Market check on every offer:** how it compares with local pay for the same job.
276. **Negotiation coach** with plain scripts for asking for more.
277. **Counteroffers inside the app,** so the back-and-forth is written down.
278. **Minimum time to decide** (for example three business days), ending “exploding” offers.
279. **Rescinded offers tracked** and shown on the company page.
280. **Accepting one offer can close your other applications politely,** if the seeker chooses.
281. **Sign-on bonus fine print in plain words:** when it’s paid and when it must be paid back.
282. **Non-compete flag:** highlights non-compete and non-solicit clauses and explains the state’s limits plainly.
283. **Benefits preview inside the offer:** plans, costs and enrollment dates.
284. **Standard relocation fields:** moving cost, temporary housing, travel.
285. **Equity explainer:** vesting, strike price and what shares might be worth under a few outcomes.
286. **“Still on for Monday?” check-ins** between offer and start, so neither side gets ghosted.
287. **Offer below the posted range gets flagged** to the candidate and counts against the employer.
288. **Contingency tracker:** background check, references and drug test, each with its status.
289. **Kind decline templates** for turning down an offer.
290. **Salary expectations asked only after the range is shown,** never first.
291. **Paycheck preview:** estimated take-home after taxes for each offer.
292. **Part-time to full-time terms** written into the offer when promised.
293. **Anonymous decline reasons** shared with employers so they learn why candidates say no.
294. **Verbal offer log:** the seeker writes down what was said and the employer confirms it in the app.
295. **References only at the offer stage** setting, so a current boss isn’t called early.
296. **Background-check adverse-action flow:** before an offer is pulled over a report, the candidate gets a copy and time to respond, as the FCRA requires.
297. **Offer deadline reminders** to the candidate a day before it expires.

###### Onboarding and first days (298 to 319)

298. **New-hire forms in the app,** filled in by the worker: W-4, state tax form, direct deposit, handbook receipt.
299. **Day-one checklist:** where to go, where to park, what to wear, who to ask for.
300. **First-week schedule shared before day one.**
301. **Buddy intro:** the new hire gets a message from a coworker who’ll show them around.
302. **Uniform and equipment sizes collected** before the start date.
303. **Paid pre-start safety training** videos, tracked so the worker gets paid for the time.
304. **30, 60 and 90-day check-ins** with new hires, with early warnings to the employer.
305. **New-hire retention dashboard** for employers: who’s still there at 30, 90 and 180 days.
306. **Shared onboarding progress bar** so both sides see what’s done and what’s left.
307. **Team welcome prompts** that ask teammates to say hello before day one.
308. **Payroll handoff:** push the new hire into the employer’s payroll (Gusto, ADP, Paychex) without retyping.
309. **Equipment shipping tracker** for remote hires waiting on a laptop.
310. **Employer setup checklist** for accounts, badges and keys before day one.
311. **Photo ID badge made before day one,** so a new hire walks in ready.
312. **$1 test deposit** during onboarding, so the first real paycheck isn’t held up by a typo in bank details.
313. **Site notes per location:** which entrance, where the lockers are, how to get a badge.
314. **Early-quit reasons** gathered from people who leave in the first 90 days, shared with the employer anonymously.
315. **First paycheck explainer** for first-time workers: what each deduction means.
316. **90-day mentor match** with someone outside the new hire’s own team.
317. **Probation review reminders** for managers, so nobody passes or fails by forgetting.
318. **State new-hire notices built in,** like New York’s wage notice, filled and delivered automatically.
319. **“Job as described” score:** at 30 days, new hires say whether the job matched the post, and the score shows on future posts.

###### Worker pay and money (320 to 347)

320. **Earnings dashboard** across every job and shift on the board, by week and month.
321. **Tax set-aside pot for 1099 workers** that saves a chosen percent of each payout.
322. **Every 1099 and W-2 in one place** at tax time.
323. **Mileage tracker** for driving between gigs, for tax deductions.
324. **Pay stub explainer** that labels each deduction in plain words.
325. **Wage check:** compares hours clocked with hours paid and flags any shortfall.
326. **On-time pay guarantee for shifts:** if a business pays late, we pay the worker and collect from the business.
327. **Digital tips** from guests and customers straight to shift workers, such as event staff.
328. **Overtime alert:** warns a business when a worker nears 40 hours there across shifts, and tells the worker their overtime rights.
329. **Local minimum wage check** that blocks posts paying below the city or state minimum.
330. **Raise reminder:** tells a worker when people with their tenure in that role usually get a raise.
331. **Tip pooling rules** shown on restaurant and bar jobs.
332. **Payout choices for unbanked workers:** pay card or cash pickup, not only a bank account.
333. **Free bank account through a partner** for workers who don’t have one.
334. **Bonus and surge rules shown plainly** before a worker accepts.
335. **Rate history per business,** so workers see whether a business’s shift pay has risen or fallen.
336. **Earnings goal planner:** “I need $600 this week” suggests the shifts that get there.
337. **Expense reimbursement in the app** for parking, materials or travel the job requires.
338. **Split payouts:** part to savings, part to checking, set once.
339. **Holiday pay calendar** showing which upcoming shifts pay holiday rates.
340. **Pick your payout schedule:** daily, weekly or every two weeks.
341. **Instant income letter** for landlords and lenders, generated from platform earnings with consent. Gig workers struggle to prove income.
342. **Pay dispute button** with a 48-hour answer target.
343. **Hours counter toward thresholds:** shows how close a worker is to hours that unlock benefits or full-time status.
344. **Pay equity check for employers** that flags gaps between people in the same role.
345. **Cost-of-living comparison** when a job is in another city.
346. **Free financial coaching** through nonprofit partners.
347. **Payment speed on the company page:** average days from finished shift or invoice to money in hand.

###### Benefits (348 to 367)

348. **Portable benefits account:** businesses add a set amount per hour worked into an account the worker owns and keeps. Inspired by state portable-benefits pilots.
349. **Health plan guide for gig workers:** marketplace plans and subsidy estimates explained.
350. **Group dental and vision discounts** for workers on the board.
351. **Retirement account for gig workers** with automatic contributions from each payout.
352. **Public benefits finder** alongside the job search (food help, childcare help, utility help).
353. **Benefits cliff calculator:** shows when a raise or more hours would cost a benefit, and the real net change. Inspired by the Atlanta Fed’s CLIFF tools.
354. **Benefits benchmark for employers:** what similar local employers offer.
355. **Pre-tax transit passes** offered through employers who use the board.
356. **Backup childcare partner** for shift workers when care falls through.
357. **Per-shift accident coverage** for independent workers injured on the job, like delivery apps offer.
358. **Counseling and support line** for platform workers.
359. **Discounted legal help plan** for wage disputes and tenant issues.
360. **Benefits glossary** in plain words: deductible, HSA, vesting, waiting period.
361. **Pooled health plans for small businesses** through a partner, so a 6-person shop can offer coverage.
362. **Free telehealth visits** for active workers.
363. **Hardship fund:** small emergency grants for workers, paid from a slice of fees.
364. **Parental leave on the company page:** weeks offered and how many are paid.
365. **Worker discounts:** phone plans, work boots, tools.
366. **Safety gear stipend** after a set number of shifts (for example steel-toe boots).
367. **When-a-job-ends guide:** how to keep health coverage and what to do next.

###### Reviews and reputation (368 to 395)

368. **Location-level ratings for chains:** one store or warehouse can be great while another is awful.
369. **Department and manager-level ratings** shown once enough people rate them.
370. **Review prompts at calm moments** (90 days in, at a work anniversary, at exit) so ratings aren’t only from angry days.
371. **One public employer reply per review,** with a no-retaliation pledge the employer must accept.
372. **Workers rate the business after every shift,** and other workers see the results.
373. **Hourly-work rating categories:** schedule fairness, breaks honored, pay on time, safety, respect.
374. **AI review summaries** with real quotes for each theme.
375. **Rating trend line,** so a company that improved isn’t buried by five-year-old reviews.
376. **Separate scores for staff and shift workers** at the same company.
377. **“Worked here through us” badge** on reviews from people who did shifts or got hired on the board.
378. **Pay reports checked against pay stubs,** marked as verified.
379. **Private unsafe-conditions report** that reaches our safety team, with OSHA contact info.
380. **Business endorsements for shift workers:** a short written note from a business, shown on the worker’s profile.
381. **“Would recommend to a friend” score** for each employer.
382. **Retaliation watch:** if a worker’s shifts drop sharply right after they post a review, our team looks into it.
383. **Fake review detection:** bursts of five-star reviews from brand-new accounts get held.
384. **Published review rules:** negative reviews are never removed for being negative, plus a yearly report on removals.
385. **Earned awards only:** “Top employer” based on response rate, pay honesty and ratings, never sold.
386. **Filter reviews by job type,** so a warehouse worker reads warehouse reviews.
387. **Anonymous exit surveys** pooled into insights for the employer.
388. **Separate ratings for staffing agencies and recruiters.**
389. **“Was this helpful?” votes** that lift the most useful reviews.
390. **Embeddable rating badge** for an employer’s own career site that always shows the real, current score.
391. **How the employer treats people on the way out:** a rating for notice, layoffs, final pay and references.
392. **Minimum number of reviews before any score shows,** so no reviewer can be singled out.
393. **Season tags on reviews,** so you can read what the holiday rush was really like.
394. **“We fixed this” updates:** employers can answer a theme with what changed, and current workers vote on whether it’s true.
395. **Candidate conduct notes:** employers can mark only factual things like an interview no-show, never opinions about the person.

###### Community and networking (396 to 423)

396. **Groups by trade and city,** like “Phoenix line cooks”.
397. **Mentor matching:** experienced workers volunteer to guide newcomers in their field.
398. **Ask-a-pro Q&A** with upvotes.
399. **Local events calendar:** job fairs, trade nights, open houses.
400. **Resume swap:** members review each other’s resumes.
401. **Job-search accountability groups** with weekly goals.
402. **Gear reviews by workers:** the best boots for 12-hour shifts, the knives cooks trust.
403. **“I got the job” wall** to celebrate hires.
404. **Layoff support rooms:** when a company lays people off, a private space for them with leads and help.
405. **Company alumni networks** for former employees.
406. **Neutral directory of worker centers and unions** by area.
407. **Carpool board** for coworkers headed to the same site.
408. **Shift swap board** between workers at the same business, with manager approval.
409. **Paid community moderators** drawn from the workforce itself.
410. **Ask-me-anything sessions** with hiring managers.
411. **Hyperlocal board** for small neighborhood shops that would never use a big job site.
412. **Worker journey stories:** how someone went from one job to a better one.
413. **Study circles** for people preparing for the same certificate.
414. **Mock interview swaps** between members preparing for similar jobs.
415. **Helpful-answer points** that show on a member’s profile.
416. **Member job leads** (“the bakery on 5th is hiring”), checked before they show.
417. **Seasonal worker groups** for harvest, holiday retail and summer camps.
418. **Identity groups:** women in trades, first-generation professionals, LGBTQ+ workers and others.
419. **Ride-to-interview volunteers** from the community for people without a car.
420. **Workplace rights threads by state,** answered by vetted experts.
421. **Career book and podcast club.**
422. **Polls** like “what’s fair pay for a CDL driver in Dallas?”.
423. **Group volunteer days** organized by members to build experience together.

###### Learning and upskilling (424 to 455)

424. **Free short courses for jobs in demand nearby.**
425. **Skills gap view:** pick a dream job and see what’s missing and the fastest way to close it.
426. **Train-to-hire programs:** employers pay for training, then hire those who finish.
427. **Apprenticeship listings** using the US Labor Department’s registered apprenticeship data.
428. **Paid shadow shifts** to learn a job beside someone who knows it.
429. **Digital badges for finished training** in the open standard so they work anywhere.
430. **Certificate prep with test booking:** forklift, ServSafe, OSHA 10.
431. **Public training money finder:** shows whether a course can be paid for by federal workforce funds (WIOA).
432. **Learning hours shown on the profile.**
433. **Course reviews with job outcomes:** “62% got a related job within 3 months”.
434. **Employer-trusted courses:** courses that named employers say they accept for hiring.
435. **Five-minute lessons** sized for a break.
436. **People-skills modules:** customer service, handling conflict, giving updates.
437. **Computer basics:** email, files, spreadsheets, video calls.
438. **English for work lessons** for specific jobs (kitchen English, warehouse English).
439. **Upskilling store for employers** to buy training for their current staff.
440. **Career ladders:** from dishwasher to kitchen manager, the usual steps, time and pay at each.
441. **Learning streaks and gentle reminders.**
442. **Credit for prior learning:** turn work experience into credits at partner colleges.
443. **Library partnerships** so seekers use paid course libraries free with a library card.
444. **Live classes by working pros.**
445. **Placement checks** so learners start at the right level.
446. **Training stipends** paid by employers for finishing courses.
447. **Learning plan with dates** lined up with when the seeker wants to apply.
448. **Course suggestions from rejection reasons:** turned down for missing Excel, here’s a short Excel course.
449. **Approved-provider flag** on courses from the state’s eligible training provider list.
450. **Teach a skill and earn:** workers can run short paid lessons for others.
451. **Job simulations on the phone** (a forklift or register sim) to try a job before applying.
452. **Career videos by real workers,** not employers, showing what jobs are like.
453. **Interest explorer** for people unsure what to do, built on O*NET’s free interest profiler.
454. **Certificate expiry reminders** with renewal courses.
455. **Training payoff estimate:** typical local pay before and after a certificate.

###### Shift and gig workers (456 to 497)

456. **Workers can propose a higher rate** for a shift, and the business accepts or passes. Inspired by TaskRabbit, where taskers set their own rates.
457. **Split shifts flagged clearly,** with the unpaid gap in the middle shown.
458. **Recurring shifts:** the same worker at the same time every week.
459. **Waitlist for full shifts** that fills automatically when someone cancels.
460. **Meal and rest break reminders** to worker and supervisor, by state rules (California is strict).
461. **Complete shift details required:** exact tasks, dress code, physical demands, whether food is provided.
462. **“I’m on my way” confirmation** two hours before start, to cut no-shows.
463. **Read-only shift calendar for family,** so a partner or parent can see when the worker is on.
464. **Shifts ranked by travel time,** not straight-line distance.
465. **Walk-to-car escort flag:** late shifts where the business offers someone to walk workers to the parking lot.
466. **Minimum shift length** (for example 4 hours) so the trip is worth it.
467. **Sent-home-early pay:** a minimum payment when a business ends a shift early, like California’s reporting-time pay.
468. **Extend-shift requests in the app,** only with the worker’s yes and the rate shown.
469. **On-shift incident report** with photos, sent to the business and the insurer.
470. **Heat safety alerts** on outdoor shifts, with water and rest rules. Inspired by Cal/OSHA heat rules.
471. **“Trained here” tags:** a business marks a worker as trained on its systems, so later shifts skip training.
472. **Import shifts from other apps** into one calendar, so workers who use several apps don’t double-book.
473. **Double-booking guard** across a worker’s own shifts.
474. **Rest-gap guard:** warns about close-then-open shifts with under 10 hours between. Inspired by fair workweek “clopening” rules.
475. **Emergency pass:** a couple of no-penalty cancellations a quarter for real emergencies.
476. **Business cancellation rate** shown to workers: how often a business cancels shifts at the last minute.
477. **Uniform loaner flag:** the business provides the uniform on site.
478. **Parking or fare covered** per shift when the business offers it.
479. **Day planner for two short shifts** close together, with the route between them.
480. **Crew booking:** a business books a group of workers who like working together.
481. **Lead worker role:** an experienced worker leads a crew for higher pay.
482. **Private feedback within 24 hours** of a shift, with a tip on what to improve.
483. **Scores that recover:** old misses fade, and a worker’s reliability score climbs back with good shifts.
484. **Streak bonuses set by businesses:** extra pay for workers who take five shifts in a row with them.
485. **Damage and liability cover** for businesses included in every booking.
486. **Setup call for first-time businesses** so their first shift post is clear and fills.
487. **Weekly hours cap across the platform** for safety and fatigue.
488. **Weather policy on every outdoor shift:** what happens and who gets paid if it’s called off.
489. **Photo match at arrival:** the supervisor sees the worker’s in-app photo and knows who to expect.
490. **Finished-work photo** for task gigs like cleaning, to settle disputes.
491. **Employee or contractor label** shown on every shift, so workers know which rights apply.
492. **True hourly earnings** that count unpaid travel and waiting. Inspired by gig-driver tools like Gridwise.
493. **Waiting-time pay** when a worker waits more than 15 minutes past start because the business isn’t ready.
494. **Event staffing in one post:** 30 servers, 4 bartenders and 2 leads for one wedding, each with its role.
495. **Unlock harder roles by doing shifts:** 20 dishwasher shifts plus a short training unlock prep cook shifts.
496. **Holiday staffing planner** that forecasts a business’s busy weeks and pre-books workers.
497. **Worker-chosen days off** that the app never asks them to fill.

###### Small employers (498 to 529)

498. **Post a job in 60 seconds** by talking or texting.
499. **One form, many places:** our board plus Google and local community boards.
500. **Swipe inbox for owners:** yes or no on applicants from a phone.
501. **Voice memo notes for owners:** talk your thoughts on a candidate after an interview instead of typing.
502. **Free simple applicant tracker** for businesses with under 10 staff.
503. **Multi-location accounts** with separate permissions for each store manager.
504. **Share to the owner’s own social pages** with a clean preview.
505. **Print-ready storefront flyer** with a QR code to apply.
506. **Nearby talent alerts:** tells an owner when strong candidates sign up nearby, before they even post.
507. **Seasonal rehire:** invite last summer’s staff back in one tap.
508. **New location hiring plan:** roles, dates and a hiring event for a store opening, in one plan.
509. **Employee handbook builder** with the policies the business’s state requires.
510. **Hiring checklist by state:** required posters, forms and notices.
511. **Automatic new-hire reporting** to the state, which most states require within about 20 days.
512. **Hiring coach chat for owners:** how to interview and what’s legal to ask.
513. **Illegal-question warning** in interview notes (age, children, religion).
514. **Post performance report:** views, apply rate and what to change if applicants are low.
515. **Boost button with a clear price** and the expected extra applicants.
516. **Neighbor sharing with consent:** a good candidate one café couldn’t hire can be shown to the café next door.
517. **Teen worker helper:** work permit and hour limits for under-18 workers by state, checked before scheduling.
518. **First-hire payroll setup** through a partner.
519. **Workers’ comp quotes** through a partner.
520. **Pause the plan in slow months** without losing data.
521. **Franchise mode:** the brand sets templates, each franchise location posts locally.
522. **Hiring by text for owners:** manage applicants entirely by text message, no app needed.
523. **Owner away reply:** pauses new applications and tells candidates when the owner will be back.
524. **Two-minute phone screen script** for owners.
525. **Rating improvement guide** for owners with low scores.
526. **Hiring cost export** for the accountant at tax time.
527. **Work Opportunity Tax Credit screener,** optional for applicants, that tells owners when a hire may qualify for the federal credit.
528. **Urgent call-out alerts** to the owner’s phone with a one-tap fill.
529. **Owners’ circle:** small business owners share hiring tips.

###### Recruiters and staffing agencies (530 to 553)

530. **Recruiter seats priced far below LinkedIn Recruiter,** with a monthly search allowance.
531. **Search only people who chose to be found,** by skills, availability and pay floor.
532. **Talent folders** for each search project.
533. **Pipeline board** with drag-and-drop stages.
534. **Submission timestamps** that settle “who submitted this candidate first” disputes.
535. **Right-to-represent consent:** before an agency sends a candidate anywhere, the candidate approves it, with the client named.
536. **Agency scorecards for employers:** fill rate, time to fill and 90-day retention for each agency they use.
537. **Hard-to-fill marketplace:** an employer posts a tough role and vetted agencies offer their fee.
538. **Split-fee network** where recruiters share placements and fees.
539. **Follow-up sequences that stop themselves** the moment a candidate replies or says no.
540. **Silver medalists resurfaced:** past finalists shown first when a similar role opens.
541. **Outreach analytics** for each recruiter: reply rate and what wording works.
542. **Two-way sync with agency software** like Bullhorn.
543. **Client interview scheduling** handled by the recruiter in one place.
544. **Agency license check** in states that require employment agencies to be licensed.
545. **Placement guarantee tracking** that handles refunds if a hire leaves within 90 days.
546. **Temp timesheets and client billing** for staffing agencies.
547. **Redeployment:** when a temp assignment ends, the next one is lined up before the last day.
548. **“Roles I’m working on” page** for each recruiter, so candidates can reach out to them.
549. **Standard intake form** where recruiter and hiring manager agree on the role before searching.
550. **Seekers pick specialist recruiters** for their field and invite them in.
551. **Bill rate and pay rate shown side by side** to employers for agency temps.
552. **High-volume hiring kit:** group interviews and bulk offers for 100-plus hires.
553. **Recruiter track record page:** verified placements by field and year.

###### Students and early career (554 to 577)

554. **School email check** to confirm student status.
555. **Paid internships by default,** with unpaid ones allowed only where the law permits and clearly flagged.
556. **Class schedule import:** see only jobs that fit around classes.
557. **Federal Work-Study filter.**
558. **Break-season jobs:** summer and winter break work.
559. **First-job profile** built from school projects, clubs, sports and chores.
560. **Parent or guardian consent flow** for 16 and 17-year-olds, with work permit help.
561. **Career center dashboard** for schools, showing where their students land.
562. **Micro-internships:** short paid projects of 10 to 40 hours. Inspired by Parker Dewey.
563. **Rotation and graduate program listings** in one place.
564. **Gap-year jobs** for students taking a year off between school stages.
565. **“What grads from my major do”** with typical pay, from the College Scorecard.
566. **Student loan help filter:** employers that help repay loans.
567. **Exam weeks blocked ahead of time** so employers don’t schedule finals week.
568. **Co-op listings** that carry school credit.
569. **Coursework to skills translator:** maps classes to skills employers look for.
570. **Return offer tracker** for interns.
571. **High school career pathways:** career and technical programs and youth apprenticeships.
572. **City summer youth jobs** listed in one place.
573. **On-campus jobs beside off-campus ones** in one search.
574. **OPT and CPT-friendly employers** filter for international students, with the rules linked from official sources.
575. **Internship reviews by students.**
576. **Low early-talent pricing** for campus hiring.
577. **New-grad roles timed to graduation date.**

###### Skilled trades (578 to 601)

578. **Post by project:** a six-week commercial build with crew size and dates.
579. **Per diem and travel pay fields** for traveling trades.
580. **Union or non-union label,** plus a prevailing wage flag for public works jobs.
581. **Certified payroll help** for prevailing wage jobs.
582. **Required tools list** and any tool allowance on each job.
583. **Apprentice hours tracker** toward journeyman status.
584. **Safety card checks:** OSHA 30, NCCER and similar.
585. **Subcontractor marketplace:** general contractors find small subs with insurance checked.
586. **Insurance certificate check** for independent tradespeople.
587. **Remote site details:** camps, fly-in rotations, travel days.
588. **Stored drug and DOT test status** for CDL drivers, shared with consent.
589. **CDL fields:** endorsements (hazmat, tanker), route type (over-the-road, regional, local) and home time.
590. **Equipment hours by machine:** excavator, crane, loader.
591. **Trade wage calculator** by region and experience.
592. **Trade school to job pipelines** with partner schools.
593. **Winter work finder** for construction workers in slow months.
594. **Contractor safety record** on company pages, from public OSHA inspection data.
595. **Schedule type fields:** 4x10s, 5x8s, 6x10s, overtime-heavy.
596. **Piece rate explained** (per sheet, per square) with a typical hourly equal.
597. **Helper roles with a clear path** into the trade.
598. **Tool rental partners** for new tradespeople who can’t buy everything at once.
599. **Union hall calls** posted alongside open jobs.
600. **Short-term housing help** near far-off job sites.
601. **Service tech details:** company van provided, number of stops per day, take-home vehicle.

###### Healthcare (602 to 625)

602. **Nurse license checked against official sources** like Nursys and state boards, automatically.
603. **Compact license map:** shows which states a nurse can work in under the Nurse Licensure Compact.
604. **Healthcare schedule types:** per diem, PRN, travel contracts, block scheduling.
605. **Travel contract breakdown:** hourly, housing and meal stipends, taxable versus tax-free, guaranteed hours.
606. **Nurse-to-patient ratio** stated for each unit.
607. **Unit details:** unit type, bed count, charting system (Epic, Oracle Cerner).
608. **Float expectations** spelled out.
609. **Orientation length** for new nurses on each unit.
610. **Health records checklist** (shots, TB test) kept privately and shared only with consent.
611. **Home care matching** on the client’s needs, language and schedule.
612. **Home health route planning** with mileage pay.
613. **Aide-to-nurse pathways** with tuition help (CNA or MA to LPN to RN).
614. **Facility credential packet** built automatically for each placement.
615. **Malpractice coverage made clear** for contract clinicians.
616. **Fatigue-aware scheduling:** limits on back-to-back 12-hour shifts.
617. **Shortage-area flag** for rural jobs, with loan repayment programs like the National Health Service Corps.
618. **Allied health filters:** respiratory, radiology, lab, therapy.
619. **Locum tenens** gigs for physicians and advanced practice clinicians.
620. **Years by specialty** (ICU, ER, OR) as structured profile fields.
621. **Self-scheduling units flagged:** hospital units where nurses pick their own shifts.
622. **Mandatory overtime policy** disclosed by hospitals.
623. **Workplace violence prevention plan** noted on the post, which California now requires most employers to have.
624. **Internal transfer board** connection for big health systems.
625. **Federal exclusion list check** (OIG) for healthcare hires, run for the facility.

###### Remote work (626 to 649)

626. **Where they can hire:** the states or countries an employer can legally pay in, so “remote” doesn’t secretly mean “only Texas”.
627. **Time-zone overlap filter:** for example “must overlap four hours with Eastern”.
628. **Meeting load label:** how many hours of meetings a week.
629. **Home office and internet stipends** stated.
630. **Remote promotion rate:** the share of promotions that go to remote staff versus office staff.
631. **Public company handbook link,** like GitLab’s.
632. **Work-from-anywhere label** and travel policy.
633. **Team map** showing where colleagues live.
634. **Pay policy label:** location-based pay or the same pay everywhere.
635. **Entry-level remote filter,** since most remote roles want years of experience.
636. **Remote new-hire cohorts** that start together.
637. **Laptop provided or bring your own.**
638. **Internet speed requirement** stated.
639. **Monitoring software disclosure:** keystroke tracking, screenshots or webcam checks, stated on the post.
640. **Remote-first score** from employee reviews.
641. **Office-return warning:** companies that changed their remote policy recently.
642. **Hire abroad** through an employer-of-record partner.
643. **Core hours** stated.
644. **Team meetups:** how often and whether travel is paid.
645. **Local remote-worker meetups** to fight isolation.
646. **State registration helper** for employers hiring their first worker in a new state.
647. **Fractional and part-time remote roles,** like a fractional CFO.
648. **After-hours contact policy** stated.
649. **Support-shift times in the worker’s own zone** for remote customer service jobs.

###### Older workers (650 to 663)

650. **Age-friendly employer badge,** backed by the AARP Employer Pledge.
651. **Encore careers:** part-time and consulting roles for retirees.
652. **Social Security earnings limit tracker** for people working before full retirement age.
653. **Phased retirement roles:** same employer, fewer days.
654. **Medicare and work explainer** in plain words.
655. **Show only the last 15 years** of experience, by choice.
656. **Retiree rehire:** companies invite their own retirees back for short projects.
657. **Seasonal roles for retirees:** parks, tax season, holiday retail.
658. **Job-share roles:** two people share one full-time job.
659. **Report age bias** in a post or interview, routed to the trust team with EEOC information.
660. **Board and advisory roles** listing.
661. **Bridge jobs:** lower-stress roles matched from a long career history.
662. **Senior community service jobs** (the federal SCSEP program) listed.
663. **Age mix stat** on the company page: share of workers over 50, reported by the employer.

###### People with disabilities (664 to 677)

664. **Disability-confident badge** backed by evidence such as the Disability Equality Index.
665. **Job coach access** for supported employment.
666. **Carved roles:** employers post jobs shaped around one person’s strengths (customized employment).
667. **Work-incentive counseling** for SSI and SSDI recipients.
668. **Ticket to Work partner** status so seekers keep support.
669. **Accommodation cost library** for employers, based on the Job Accommodation Network’s data that most cost little or nothing.
670. **Interview format choice:** written answers or extra time.
671. **Neurodivergent hiring programs** listed in one place.
672. **Private voluntary self-ID,** kept apart from hiring decisions.
673. **Accessible site details:** step-free entry, accessible restroom, quiet room.
674. **Service animal and assistive technology welcome** flags.
675. **Interpreter booking:** ASL interpreters for interviews, paid by the employer, booked in the app.
676. **Disability employee groups** shown on the company page.
677. **We test the employer’s own application flow** for accessibility and show the result.

###### Veterans and military families (678 to 689)

678. **Military skills translator:** turn a military job code into matching civilian jobs, using the O*NET crosswalk.
679. **Veteran status confirmed without uploading a DD-214,** through the VA’s confirmation service with consent.
680. **SkillBridge internships** for service members in their last months, through the Defense Department program.
681. **Military spouse jobs:** portable roles and help moving a professional license after a move.
682. **Veteran-friendly badge** backed by evidence like the HIRE Vets Medallion.
683. **Security clearance field** (level, active or not), shown only to employers that need it.
684. **GI Bill-approved training and apprenticeships** filter.
685. **Veterans’ preference explained** for government jobs.
686. **Next duty station alerts:** jobs near a military family’s next base before they move.
687. **Guard and Reserve-friendly employers** that support drill and deployment.
688. **Transition planner** that starts a year before separation.
689. **Veteran hiring benchmark helper** for federal contractors.

###### Re-entry after incarceration (690 to 701)

690. **No conviction question before an offer,** by default and wherever ban-the-box laws apply.
691. **Record-clearing help:** partners who check eligibility for expungement or Clean Slate relief.
692. **Federal Bonding Program info** for employers: free bonds when hiring people with records.
693. **Re-entry partners** who share jobs with people about to be released.
694. **Fresh-start profile** that shows certificates and skills earned inside.
695. **Getting ID help:** how to get a state ID and documents needed to work.
696. **Case-by-case review flow** for employers instead of blanket bans, following EEOC guidance.
697. **Pre-release video interviews.**
698. **Parole-friendly schedules** that leave room for check-ins.
699. **Bus pass partners** for the first weeks of work.
700. **Fair-chance results:** stories and retention data from employers who hire people with records.
701. **Start with short shifts** to build references fast.

###### Career changers (702 to 715)

702. **Transferable skills translator:** teacher to instructional designer, server to sales, with matching roles.
703. **Common pivots with real stories** from people who made the same move.
704. **Pay dip estimate:** how much a switch might cost at first and how long until pay recovers.
705. **Night-class friendly jobs:** schedules that leave evenings free for retraining.
706. **“Career changers welcome” tag** from employers.
707. **Bridge roles** that make a big jump into two smaller steps.
708. **Fifteen-minute chat requests** with people in the target field, limited so nobody is swamped.
709. **Starter projects** to build a portfolio in a new field.
710. **Old titles reworded for the new field** so recruiters understand them.
711. **Mid-career apprenticeships** for adults.
712. **Savings runway planner** for the switch.
713. **Career change coaches** to book by the session.
714. **Hybrid role finder:** jobs that use both fields, like nurse plus tech in clinical informatics.
715. **“People hired into this role recently had”** skills comparison.

###### Parents and caregivers (716 to 725)

716. **Returnships** for people coming back after caregiving.
717. **School-hours jobs** matched to the local school calendar.
718. **Adoption and fertility benefits** shown on the company page.
719. **Snow-day policy:** whether parents can work from home when schools close.
720. **Caregiver emergency policy** stated on the company page.
721. **Caregiver hours bank:** bank extra hours in good weeks to take time off in hard weeks, where the employer offers it.
722. **Lactation space info** at the workplace, which the federal PUMP Act requires.
723. **Elder care resources** for workers caring for parents.
724. **Shared-custody schedules:** alternating-week availability that matches a 50/50 custody plan.
725. **Phased return after leave:** a template schedule employers can offer parents coming back.

###### Immigrants and many languages (726 to 739)

726. **Whole app in many languages:** Spanish, Chinese, Vietnamese, Tagalog, Arabic, Haitian Creole and more.
727. **Foreign degree evaluation help** and what it equals in the US.
728. **License pathways** for nurses, doctors and engineers trained abroad.
729. **Visa sponsorship filter** with each employer’s real sponsorship history from public Labor Department data.
730. **Help verifying jobs held abroad,** so foreign work history counts.
731. **Post translation for employers,** reviewed before it goes live.
732. **English classes paid by the employer,** shown on the post.
733. **Refugee employment partners.**
734. **Low-fee payouts to family abroad.**
735. **Know-your-rights guides** about pay and safety in many languages.
736. **Names and addresses from any country** fit in the profile.
737. **Work permit explainer** with links to official government pages.
738. **Language level badges** using the common A1 to C2 scale.
739. **Foreign driver’s license conversion info** by state, from official sources.

###### Mobile app (740 to 763)

740. **Works on old phones and slow networks.**
741. **Offline mode** for saved jobs and the profile.
742. **Alerts only for strong matches,** with a daily cap the user sets.
743. **Lock-screen shift countdown** with directions.
744. **Home-screen widget** with new shifts nearby.
745. **Phone wallet pass** for shift check-in and site badge.
746. **One-tap directions** to the job site.
747. **Face or fingerprint login.**
748. **Data saver mode** with no images.
749. **Swipe browsing mode** for quick job flipping.
750. **Smartwatch shift reminders.**
751. **Camera scan for certificates** and documents.
752. **Share a job to a friend** by text or WhatsApp with one tap.
753. **Saved-job folders on the phone:** dream jobs, backup jobs, shifts.
754. **“Hiring near me now”** while walking around a neighborhood.
755. **Web app with no install** for phones with no space.
756. **Dark mode.**
757. **Thirty-second first-run tour.**
758. **Small app size** as a hard target.
759. **“Available today” toggle** that tells businesses you can take a shift now.
760. **Pick up where you left off:** the app reopens on the last job you looked at.
761. **Shared family phone support:** several profiles on one phone, each with a PIN.
762. **Free-data deals with carriers** so using the app doesn’t eat a prepaid plan.
763. **Distinct vibration for urgent shift offers.**

###### Accessibility and ease of use (764 to 781)

764. **Large-text mode** with a simpler layout.
765. **Read-aloud** for every job post.
766. **Easy-read versions of posts** with short sentences and icons, for people with intellectual disabilities.
767. **Keyboard-only use** everywhere.
768. **Captions on every video,** generated automatically and editable.
769. **Color-blind safe statuses** that use icons, not color alone.
770. **Dyslexia-friendly font** option.
771. **Reduce motion** setting.
772. **Layouts that work with screen magnifiers.**
773. **No timeouts that wipe a half-finished form.**
774. **Dictate answers** on applications.
775. **Sign language video summaries** of key pages.
776. **One question per screen mode** for an easier apply flow.
777. **Accessibility feedback channel** with a promised reply time.
778. **No picture puzzles to prove you’re human;** use quieter bot defenses, since those puzzles block blind users.
779. **High-contrast mode.**
780. **Switch and voice-control support** for people who can’t use a touchscreen.
781. **Paid testing panel of disabled users** who try every new feature first.

###### Trust, safety and fraud (782 to 817)

782. **Domain age and look-alike check:** new or copycat domains (like “amaz0n-careers”) can’t post.
783. **Brand protection:** only the verified owner can post under a well-known company name.
784. **Copied-post detection:** scammers who copy a real company’s post word for word get caught.
785. **“Is this real?” button** on every job, answered by a person within an hour.
786. **Scam lessons** with real examples, refreshed monthly.
787. **Fraud ring detection** that links accounts by device, payment and repeated wording.
788. **Contact details hidden by default:** employers see a seeker’s phone and email only when the seeker shares them.
789. **Liveness checks in video interviews** to catch deepfake or stand-in candidates, a growing problem in remote hiring.
790. **Remote-hire location red flags:** shipping address and work location that don’t match what was claimed.
791. **Escrow for freelance gigs:** money held until the work is delivered.
792. **Chargeback protection** for businesses that pay through us.
793. **Two-step login and new-device alerts** to stop account takeovers.
794. **Bank change cooling period:** a waiting period and alert when payout details change, which stops payroll diversion scams.
795. **Too-good-to-be-true pay flag:** entry-level jobs paying far above the local market get a second look.
796. **New employer limits:** a few posts at first, more as trust builds.
797. **Safety signal on each job card:** green, yellow or red, summing up our trust checks.
798. **Scam report count** on each employer page, with how many were resolved.
799. **In-person interview safety tips:** meet at the business, tell a friend.
800. **Interview address check:** an interview must be at the business address on file; homes and hotel rooms get flagged.
801. **On-shift help button** that reaches our safety team and shows emergency numbers.
802. **Harassment reports for shift workers** with protection from losing shifts, and businesses suspended after a pattern.
803. **Share-my-location during in-home gigs** with a trusted contact.
804. **Verified clients only** for gigs inside someone’s home.
805. **Pyramid and recruit-to-earn schemes** labeled or banned.
806. **Ban “package reshipping” and “payment processing” jobs,** classic money-mule scams.
807. **Anti-scraping shield** for seeker profiles.
808. **Home address removed automatically** from resumes employers see.
809. **Career-page code check:** employers prove they own a company by adding our code to its career page.
810. **Bug bounty** that pays security researchers to report weaknesses.
811. **One person, one seeker account:** duplicates are merged or blocked so limits and reviews can’t be gamed.
812. **Phone number reputation check** on employer contact numbers.
813. **Scam loss promise:** if a scam on our board costs a seeker money, we pay them back up to a set amount.
814. **Shared fraud signals** with other job boards.
815. **Confirmed scams reported to the FTC and police** through a standard pipeline.
816. **Changed-post alerts:** if pay or details change after people apply, every applicant is told.
817. **Empty-recruiter flag:** accounts that send lots of outreach but never hire get reviewed.

###### Moderation (818 to 833)

818. **AI pre-screen plus human check** for risky post types.
819. **Posting rules page** with clear do and don’t examples.
820. **Appeals for removed posts** answered within 48 hours.
821. **Strike system** for reviews and forums with clear steps.
822. **Harassment filter in chat** that warns the sender before a message goes.
823. **“Citizens only” check:** flags citizenship requirements that the law doesn’t allow, following Justice Department guidance.
824. **Photo moderation** for profile and workplace pictures.
825. **Spam link blocking** in posts and messages.
826. **Native-speaker moderators** for every supported language.
827. **Trusted flaggers** such as workforce agencies, whose reports jump the queue.
828. **No silent limits:** users are told when their content is limited and why.
829. **Escalation ladder** for repeat-offender employers: warning, limits, then a ban.
830. **Names of private people removed from reviews** to stop targeting.
831. **Care for our own moderators:** rotation and counseling.
832. **Published moderation response times.**
833. **Personal mute words** and topic filters for community spaces.

###### AI features (834 to 865)

834. **“Why am I seeing this job?”** in plain words: which parts of your profile made the match.
835. **Steer the matcher:** tell it “less retail, more office” and watch results shift.
836. **Contradiction checker** inside posts, like “entry level” next to “5 years required”.
837. **Applicant fit summary for employers:** three lines against the must-haves, each linked to the evidence.
838. **No-show risk used only to send extra reminders,** never to rank or penalize anyone.
839. **Staffing forecast** for businesses from their sales, the weather and local events.
840. **Resume readability check:** shows what hiring software may misread, like tables, columns and images.
841. **Requirements from duties:** writes the requirements from what the job actually does, dropping degrees it doesn’t need.
842. **Jargon explainer** that defines terms like “KPI” or “stakeholder” on tap.
843. **Open door for seekers’ own AI assistants:** a labeled, rate-limited way for personal AI agents to search and apply honestly, instead of scraping.
844. **Rate suggestion for shifts:** the pay most likely to fill a shift in time.
845. **Fair rotation:** shift offers spread so the same few workers don’t get everything.
846. **“Where people like you went next”:** common next jobs and pay for people with similar histories.
847. **Five-line company brief** from reviews, pay data and news.
848. **Auto-made short video** of each job for social feeds.
849. **Schedule optimizer** that mixes a business’s own staff and shift workers and keeps overtime down.
850. **Job search by text conversation** with an AI helper.
851. **Outreach drafts for recruiters** from the candidate’s profile, edited before sending.
852. **Automatic title testing:** tries two post titles and keeps the one that draws better applicants.
853. **Optional AI phone screen** for hourly roles, always with a human option.
854. **Predicted time to fill** shown to the employer when posting.
855. **Local demand alerts:** “demand for your skill rose 20% near you this month”.
856. **Illegal pay practice detector** in posts: unpaid training, uniform costs that push pay below minimum wage.
857. **Published model cards** for every AI we use: what it does, what data it uses, how it’s tested.
858. **Seekers choose whether their data trains our models.**
859. **AI answers always cite the sentence** in the post they came from, so it never invents job facts.
860. **Hidden skills suggestions** drawn from work history, added only when the seeker confirms them.
861. **Turnover hot spots by team** for employers, never predictions about one person.
862. **Generic-message warning:** tells a seeker when their note to an employer reads like a form letter.
863. **Team lift-outs:** matches groups laid off together with employers hiring whole teams.
864. **Mood watch on shift feedback:** early warning to a business when worker comments turn negative.
865. **Internal candidates first:** suggests current staff who could fill an opening before it goes public.

###### Money model and pricing (866 to 891)

866. **Sponsored free hiring:** cities or foundations pay so tiny businesses in low-income areas hire for free.
867. **Pay per booked interview** as another option.
868. **First-year business credits:** new businesses get free hiring credits in their first year.
869. **Season price lock,** so a small business’s costs never jump in its busy months.
870. **Unlimited yearly posting plans** for mid-size companies.
871. **Enterprise license** with API access and single sign-on.
872. **Premium company pages** with video and custom sections.
873. **Job credits that never expire** for small businesses.
874. **Lower prices in low-cost areas.**
875. **Industry bundles,** like a restaurant pack of posts plus shift fill.
876. **Booth fees** for virtual and live hiring events.
877. **Card revenue from an optional worker pay card,** never fees charged to workers.
878. **Commission from training providers** on courses booked through us.
879. **Background checks resold** with the markup shown.
880. **Labor market data subscription:** pooled, anonymous trends for employers, cities and researchers.
881. **White-label boards** for trade associations, cities and local newspapers.
882. **Disclosed partner fees** from benefits and insurance partners.
883. **Fee cap per hire** for small businesses.
884. **Money back** if no qualified applicants arrive in 14 days.
885. **Per-location billing for chains:** each store pays only for its own hires.
886. **Usage pricing for API partners** by jobs synced.
887. **Revenue share with workforce boards** that bring in employers.
888. **Fully public pricing,** with no “contact sales” for core plans.
889. **Net-30 invoices** for established businesses, card payment for new ones.
890. **Seasonal hiring pass** for the holiday rush.
891. **Cost-per-hire report** for each employer, compared with their other sources.

###### Growth and marketing (892 to 917)

892. **A page for every job title and city** with real local pay, built to rank on Google.
893. **Company hiring pages that rank** for “[company] hiring”, with live openings and the response score.
894. **Seeker invite rewards:** both get a bonus once the friend finishes a first shift.
895. **Employer referral credits.**
896. **City launch playbook:** sign 50 local employers before opening to seekers.
897. **Street teams** visiting local businesses in a launch city.
898. **Campus ambassadors.**
899. **Weekly city newsletter** like “jobs paying $20 or more near you”.
900. **Hiring manager podcast:** short episodes on what managers look for.
901. **Bus shelter and transit ads** near hiring hot spots.
902. **WhatsApp channels per city** for new job drops.
903. **Employer case studies** with real numbers.
904. **Free tools that draw traffic:** resume builder, pay calculator, rights checker.
905. **Live public counter** on the home page: jobs filled and applicants answered this week.
906. **Yearly “State of hourly work” report** for the press.
907. **Win-back messages** to quiet seekers with fresh local jobs.
908. **The promise as the tagline:** “Every job real. Every applicant answered.”
909. **Launch waitlist** with priority for early employers in a new city.
910. **Profile completion rewards** paid as shift credits or perks.
911. **Career creator partnerships** on social media.
912. **Paid search only in launch cities,** turned off once people find us on their own.
913. **Local youth sports sponsorships** in launch cities.
914. **Referral program for accountants and payroll firms** that recommend us to their clients.
915. **Seasonal campaigns:** holiday hiring, summer teen jobs, tax season.
916. **Landing pages in other languages.**
917. **Monthly satisfaction scores** for seekers and employers, published.

###### Partnerships (918 to 937)

918. **Send our jobs to state job banks** through the National Labor Exchange.
919. **Bank small business programs** that refer their business customers to us.
920. **Chambers of commerce:** member businesses get setup help.
921. **Workforce nonprofits as launch partners,** like Goodwill and Year Up.
922. **Churches and community centers** as sign-up points with volunteers.
923. **Local TV and radio job segments** featuring the week’s top local jobs.
924. **Bring your ratings with you:** workers import their ratings and shift history from other gig apps.
925. **Listings in payroll app stores** for distribution.
926. **Restaurant and retail checkout systems** (Toast, Square) so owners post from the system they already use.
927. **Property managers** share jobs at apartment complexes with residents.
928. **Shared float pools** across nearby hospitals.
929. **Industry associations** for credentials like ServSafe.
930. **Military transition offices** on bases.
931. **High school counselors** as a channel.
932. **Low-cost pre-employment physicals** through clinic partners.
933. **Car repair loan partners** for workers whose car breaks down.
934. **Shelters and housing programs:** profiles that work without a fixed address, for people experiencing homelessness.
935. **Listed in ATS vendor marketplaces** like Workday’s.
936. **University research partners** who study fair hiring with our anonymous data.
937. **Disaster recovery hiring:** work with states to post cleanup and rebuild jobs fast after storms.

###### Data and analytics (938 to 959)

938. **Hiring funnel for employers:** where candidates drop out of their process.
939. **Time-to-fill and time-to-hire** by role and location.
940. **Source of hire tracking** across every source, not only us.
941. **Pay competitiveness view:** an employer’s pay against the local market.
942. **Pay trend over time** for each job title in each city.
943. **Public ghost job index** by company and industry.
944. **Public response-rate rankings** by industry.
945. **Local labor maps** for city planners.
946. **Applicant pool diversity** from voluntary self-ID, pooled, with EEO-1 help.
947. **Offer acceptance rate** by role.
948. **Hiring manager scorecard:** how fast each manager reviews, interviews and decides.
949. **Shift fill and no-show trends** for each business.
950. **What people nearby search for,** so employers learn local demand.
951. **Commute pattern data:** where workers come from for each area, to help employers pick new sites.
952. **Internal experiment platform** for testing changes safely.
953. **North-star metric:** hires that last 90 days, tracked across the company.
954. **Feed quality monitors:** missing pay, broken links, stale jobs from each source.
955. **Privacy-safe public stats** using techniques that hide any one person.
956. **Weekly employer email** with three insights they can act on.
957. **Personal search stats for seekers:** apply-to-interview rate and what might help.
958. **Industry benchmark reports** for employers.
959. **Worker earnings growth:** are workers earning more a year after joining? Tracked as a company goal.

###### Admin and internal tools (960 to 973)

960. **Support console** with a user’s full context, every look logged.
961. **Least-access rules** for staff viewing user data.
962. **Bulk job import tool** with checks for ops staff.
963. **Fraud review queue** with risk scores and one-click actions.
964. **Payout operations board:** failed payouts and retries.
965. **Feature switches** to roll features out city by city.
966. **Skills and title list editor.**
967. **Price testing panel** by city.
968. **Employer verification workbench** for documents and calls.
969. **Public status page** for uptime.
970. **Support response times and satisfaction tracking.**
971. **Saved support replies** in every language.
972. **Ops alerts for shifts still unfilled two hours out,** so staff can step in, as Traba does.
973. **Audit trail** of every admin action.

###### Compliance and privacy (974 to 988)

974. **Privacy dashboard:** see, download or delete everything we store, as California law allows.
975. **Automatic deletion** of old applications after a set time unless the law says keep them.
976. **Per-employer consent** before a profile is shared.
977. **No age or marital status questions** in applications; collected only at onboarding if needed.
978. **Reports for federal contractors** (EEO-1 and OFCCP exports).
979. **State-by-state post rules engine,** like Washington’s requirement to describe benefits.
980. **Fair workweek compliance** for employers in covered cities, including pay for late schedule changes.
981. **Biometric consent and retention rules** for any face or fingerprint feature, following Illinois’s BIPA.
982. **No selling seeker data,** and minimal ad tracking.
983. **Age gate:** no accounts for children under the working age.
984. **Text message consent records,** as the TCPA requires.
985. **Published accessibility conformance report** for big buyers.
986. **SOC 2 audit** for enterprise trust.
987. **Breach response plan** with fast notice to affected users.
988. **Required federal contractor statements** (EEO and pay transparency nondiscrimination) added to posts automatically.

###### Plumbing and APIs (989 to 1,000)

989. **Webhooks:** employers’ systems get notified on every application event.
990. **HR Open Standards support** for jobs and applications.
991. **Standard job feed import** from any ATS with a mapping tool.
992. **Sign in with Google or Apple.**
993. **Background check providers via API,** with candidate consent.
994. **Assessment vendor results** flowing back into the profile with consent.
995. **Embeddable jobs widget** for employers’ own sites.
996. **Hosted career pages** on the employer’s own domain.
997. **Portable profile export** in a standard format to take to any other board.
998. **HR system connections** (BambooHR, Rippling) for onboarding and headcount.
999. **Developer sandbox** with fake data.
1000. **Public developer docs and SDKs** so anyone can build on the board.

---

## 17. Change log (this board's own: W.001, W.002, …)

Salem (Dec 30): the job board has its own README, so its change log lives here, not in README.md section 13 or CLAUDE.md's change log.
Those two shared files are left alone, apart from one pointer bullet in CLAUDE.md's "Architecture in one screen", so that merging this
branch with `main` has as little as possible to clash. Add the next entry as W.003, W.004 … at the top, with how to undo it.

### Shared files this board still touches (for merging with `main`)

Everything else is in the board's own files (`waterfall*.ts`, `features/waterfall/`, `init-waterfall.cjs`, this README, its test). These
shared files need a few lines each, because the board has to be reachable and has to live inside the site's own systems:

| Shared file | Why | Lines |
|---|---|---|
| `CLAUDE.md` | one pointer to this README, so every new Claude session knows where the board lives | 2 |
| `app-web/privacy-policy.html` | the privacy page must say what the board collects (tiles, shares, pictures, messages) | ~7 |
| `CustomButtonGrid.tsx`, `custom-button-actions.ts`, `Button00020.tsx` | button 20 shows the U$ and opens the board (button 24 lines are now word for word `main`'s) | ~10 |
| `MainUhubFeatureV001ForMyProfileModal.tsx` | the phones' bottom rotation and opening the window | ~30 |
| `MainUhubFeatureV001ForUserProfileModal.tsx` | the profile U$ button | ~30 |
| `MainUhubFeatureV001ForSettingsView.tsx`, `CustomButtonGrid.tsx`, `features/auth/AuthModal.tsx` | W.011: the hide-shares setting, the page-arrow fix, the terms' UNIONWATERFALL#11 part | 2 / ~15 / 1 |
| `AdminHub.tsx`, `TrafficModal.tsx`, `HealthPages.tsx`, `admin-help-pages.ts`, `SiteSettingsPanel.tsx`, `UmiMailPanel.tsx` | Admin Hub panel, Traffic page 22, adminHelp, two Site settings switches, the umiMail Contest button | a few each |
| `index.css`, `lib/site-monitor.ts`, `lib/site-settings.ts` | the pink button styles, the click counter, the two settings | a few each |
| `uhub-api/server/index.ts`, `monitor.ts`, `site-settings.ts`, `soft-delete.ts`, `db-types.ts` (+ `schema-expected.ts`, made from it), `scripts/init-data.cjs` | start the board's routes, count its traffic, its settings, removals into DeletedContent, its tables in the schema guard | a few each |
| 7 older tests | they checked the old button 24 / Traffic page count / quiet routes / upload list | a few each |

A test merge with `main` (Dec 31, after v5.01.03) leaves **four** files for git to ask about, `dist/` aside. In each, the answer is to keep
both sides' lines:
- `uhub-api/tests/mobile-dashboard.test.mjs`, the phone-footer test: `main` rewrote it for its own new bottom-left button while this board
  turns the bottom slot (there since v5.01.02).
- `CLAUDE.md`, `README.md` and `AdminHub.tsx`: the chatroom patch (W.004) adds its 22.082 lines and its `'chatrooms' | 'motions'` panels in the
  same places where `main` added its own newer lines.

~~After v5.01.02 only the mobile-dashboard test clashed~~ (out of date, W.004). Button 24 is still word for word `main`'s and the board is still
on button 20. `dist/` always differs and is rebuilt after a merge.

### W.012 v5.01.12 OneMorePatch: photo dumps from the Picture / screenshot button (Jan 1, 2027)

- **Salem:** "allow logged in users to upload up to 10 pictures at a time; each picture when shared like this; goes up as individual postings
  without adding optional company location or anything like that cause its a photo dump … only staying up 7 days at a time."
- The Picture / screenshot button (and the camera) now takes up to 10 pictures (`PHOTO_DUMP_MAX`; more are cut to the first 10 with a note).
  One picture works as before (typed fields, pay check). Two or more = a photo dump: the typed fields and the business tick hide, and
  "Share N pictures" sends each picture as its OWN request to `POST /api/waterfall/posts` with `photoDump=1`, so each is its own tile and no
  upload is ever bigger than one picture (Apache's 64 MB limit stays as it is).
- The server stores only the picture (cleaned by `safe-picture.ts`; anything typed is ignored), goes live without the pay check (the pay is in
  the picture), sets `ends_at` 7 days out (`PHOTO_DUMP_DAYS`; the same hourly sweep as W.010 takes it down) and marks `WaterfallPosts.photo_dump = 1`.
  Each picture counts as one share (the 100 per 3 hours limit and the weekly contributor tiers). A link with `photoDump` is refused.
- **Tests:** `waterfall-v501.test.mjs` (three dump pictures = three live postings with nothing typed, 7 days, refusals, gone after 7 days) and
  `waterfall-v509.test.mjs` (the window pieces; the browser's 10 and 7 match the server's).
- **How to undo:** revert the commit and rebuild `includes/uhub` (`dist/`). The `photo_dump` column can stay. To send dump pictures through the
  pay check instead, delete the `photoDump` block in the posts route.

### W.011 v5.01.11 MinatureeeePatch: Salem's A–O list on the v5.01.10 window (Jan 1, 2027)

- **A:** "Post any work you see of that range here:*" and "Find Ppl Looking For Work In That Range+" sit right of the logo, under the title.
- **B:** the "Pictures are cleaned…" note is gone from the window; the sign-up terms (`AuthModal.tsx`, new UNIONWATERFALL#11 part, "Last
  Updated: 1/1/27") and the privacy page say it instead (the privacy page also names the new "where you would like to work"). The front page's terms tooltip (`front-page.php`, protected) does not have it yet.
- **C:** every hint in the share form starts "(Optional:)", and "(Required:)" once "I'm a Business Posting" is ticked.
- **D:** "N shares / applies left in these 3 hours" shows only when fewer than 10 are left. **E:** the ticker is the label's pink.
- **F:** Messages moved under the X (top right), as small as "Add a role", with a green tick while a message waits unread; opening the
  conversation clears it (`WaterfallThreads.business_read_at` / `worker_read_at`; `threadsWithNews` now counts unread conversations).
- **G:** "Hide my job shares from my profile" is on by default and lives in Settings (`WaterfallSharesSetting.tsx`; `users.waterfall_show_shares`,
  0 = hidden; ~~`waterfall_hide_shares`~~ is no longer read; `GET /api/waterfall/settings`). Everyone starts hidden, existing members too.
- **10,000 buttons:** the page arrows (the ⏮ ⏭ buttons in the grid and the phone arrows) sometimes did nothing: they started from the hub's page,
  which catches up 200 ms after scrolling stops, so a press soon after scrolling asked for the page already shown. They now start from the page
  on screen and always scroll there (`useCustomButtonPager` → `goTo` / `step` in `CustomButtonGrid.tsx`; two lines in the hub file).
- **H:** "Hiring? Your Business Card:" sits at the bottom left, after My postings, and opens upward.
- **I, J:** "Your unionSpot in:" / "Looking for Work" on two lines; the note reads "No picture, name, or gender; just what you do and have done…"
  without the tile code and tier. Each role now has "Desired Location To Work:" (Town/City/State, cleaned like every tile word) and "Looking For:"
  Remote / Hybrid / On-Scene (none, one or all); on the tile both show below the degrees ("Location: …", "Looking for: Remote · On-Scene") and
  search finds the location (`WaterfallRoles.desired_location`, `work_modes`).
- **K, L:** Notes are one big box with the bullets inside it: Enter starts the next note ("• "), Shift+Enter a new line inside it; its hint reads
  "Notes (Max: 7; to get a Hirer to look at your Resumé). Pro-Tip: Shift+Enter = a new line. Enter = New Note." The "n/7 notes · n characters
  left" line shows only from the 6th note or with 200 characters or fewer left.
- **M:** Upload Resumé is right of Months in its tile. **N:** "Wage Multipliers:" and "Add a role" look like the "Looking for Workers" tab.
  **O:** only "I'm an AI agent looking for work" stays by its tick.
- **Tests:** `waterfall-v509.test.mjs` (a W.011 test: every piece above, the notes box's bullets, the page arrows) and `waterfall-v501.test.mjs`
  (shares hidden by default, the unread tick, location and work modes on the tile).
- **How to undo:** revert the commit and rebuild `includes/uhub` (`dist/`). The new columns can stay. To show members' shares by default again,
  read `waterfall_hide_shares` in `sharesHidden` as before.

### W.010 v5.01.10 oneMoreSmallPatch: Salem's packages (Jan 1, 2027)

Salem's answer to the W.009 read-back (Jan 1, 01:42 UTC): "Daily weekly monthly works for packages. 25 a month 50 a week 100 a week is best."
- **High Business, $20 for one day:** 25 postings for the next month, each up 7 days at most (`HIGH_POST_DAYS`, `WaterfallPosts.ends_at`; the
  feed hides it at once and the hourly clean-up marks it "ended"), a purple check by the business's name on its postings, Resumés and umiMail to
  people (~~Resumés from High-High~~; `RESUME_MIN_TIER = 'high'`).
- **High-High Business, $100 for a week:** 50 postings a week, everything in High, and AI agents' tiles (`AI_TILES_MIN_TIER = 'high_high'`).
- **High-High-High Business, $200 for a month:** 100 postings a week, everything in High-High, and its postings in the 5th, 15th, 25th … places at
  least 100 times a day. A day that falls short carries over to the next day; after the month the business keeps its places only while showings
  are still owed, for 30 days at most per payment (`featuredOwed`, `featuredBusinesses`). The business owed the most goes first (`orderJobs`).
- **Anyone with a business card can buy** (Salem: "technically i cant stop people from buying any"), before user id 1 approves it; the privileges
  start at once and its waiting postings go live. User id 1 gets a umiMail and sees it in Admin Hub → U$ UnionWaterfall#11 → Packages (marked
  "Bought BEFORE you approved the business"), with Approve it, Pull back approval (the privileges stop), Refund (the exact unionDollars go back
  once, in the ledger and UnionDollarLog, and the package's time comes off; `POST /api/waterfall/admin/tier-payments/:id/refund`), Suspend and
  Ban. A business user id 1 refused cannot buy. New columns: `WaterfallTierPayments.approved_when_bought`, `refunded_at`. Paid packages still open
  only when user id 1 switches them on (Site settings).
- **The approval umiMail** lists the three packages with what each gives. **The business card** shows them the same way, before approval too.
- **Tests:** `waterfall-v509.test.mjs` (the numbers, `featuredOwed`, catch-up order, the window pieces) and `waterfall-v501.test.mjs` (High
  opens Resumés but not AI agents, buying before approval, user id 1 told, Packages list, refund once, pulled back = no buying, a High posting ends
  after 7 days).
- **How to undo:** revert the commit and rebuild `includes/uhub` (`dist/`). The three new columns can stay.

### W.009 v5.01.09 SOOOSMALLPATCH: roles as tiles, the Min, Resumés, umiMail to tiles, AI agents' tiles, a readable window (Jan 1, 2027)

Salem's A–J list (with the umiRO window as the model), and Salem's answers on Jan 1: High $20 a day, High-High $100 a week, High-High-High $200 a
month, one-time purchases (no WooCommerce subscription plugin), tiles up 30 days, yearly base $62,500 (changeable in the Admin Hub).
- **Readable (A, D, H, I):** every box and button in the window has its own dark background (`index.css`, W.009 block, scoped to
  `[data-waterfall-window]`), hints and small notes are bright gray (#d1d5db, like umiRO's rates line), labels and typed words white, text bigger.
- **Header like umiRO's (B, C):** the small "UnionWaterfall#11" label with the U$ logo under it, then one big line "This is a Job Board for
  $30.22+ and/or $62,500+ work"; under it "Post any work you see of that range here:*" and, right, the big "Find Ppl Looking For Work In That
  Range+". The "*" opens Salem's words, with "___" filled in by how tiles are ordered (blocks of 10; places 1–3 for 10+ sharers, 25+ get 10
  top-3 showings a day; the 5th for 100+; the rest random; AI agents after people; 30 days after the switch, longer with a streak).
- **Plain X (G)** like umiRO's; **"Looking for Work?" (F)** switch left of it, off by default: on = the right side opens and the member's tiles show
  for 30 days (`PUT /api/waterfall/looking`, `WaterfallProfiles.looking` / `looking_until`); a week of 10+ shares keeps them up after that
  (`listedNow`); off = out at once. Saving a tile while on starts the 30 days again.
- **Left / right (E):** "Share work you found" (with traffic, Messages, the hide switch, the business card and its packages, My postings) moved to
  the left (`WaterfallSharePanel.tsx`); the right is "Your unionSpot in "Looking for Work"" (`WaterfallUnionSpot.tsx`). Phones: three views.
- **Roles = tiles:** up to 3 per member (`WaterfallRoles`; old one-tile profiles became role 1 once, `init-waterfall.cjs`). Each: Role?, Years +
  Months, Notes (7 bullets, 2,400 characters; Enter = new bullet, Shift+Enter = new line), Upload Resumé, "Wage Multipliers:" (Trade/Trades with
  "How many Trades?" and "Which Trade?" + years/months; Associates/Bachelors/Masters/PhD/PhD+ with "Degree/Field of Study?" and up to 7 "Another
  Degree?"; Main Language: English; Multilingual? Which Languages?), "Add a role", pink "Save my Tile". Kind of place, Skills and CV are gone.
  Routes: `PUT /api/waterfall/roles`, `POST /api/waterfall/roles/:id/open` (the whole tile). Search finds Roles first, then Notes.
- **The Min:** base ($30.22/hr and $62,500/yr; Admin Hub → U$ UnionWaterfall#11 → Min, `WaterfallSettings`) × the highest of trade 2x, Associates
  1.5x, Bachelors 3x, Masters 4x, PhD 5x, PhD+ 6x, then +10% per extra trade, +15% × rank per extra degree, +5% per full 50 months in the role,
  added together once (`roleMinimum`). Example: Bachelors + 100 months = base × 3 × 1.10.
- **Tile layout:** Role top left, Notes under it; top right the Resumé button (locked: "Only for Businesses. Apply to be a Business Today:" with a
  button that opens the business card), the mail button and, on AI agents' tiles, the robot; right side "Min" then one line per multiplier; "…"
  opens the whole tile (closed by a click outside or the X); no multipliers = the Notes fill the tile.
- **Resumés:** one PDF or picture per role, 5 MB (PDF checked by its first bytes, pictures re-saved by `safe-picture.ts`), kept in
  `DATA_DIRECTORY/waterfall-resumes` (never served by `/data` or `/api/uploads`). Opened by the member, or by a business user id 1 verified with
  High-High or High-High-High running (`resumeAccess`, `RESUME_MIN_TIER`), with no-sniff and sandbox headers. Every business look is logged
  (`WaterfallResumeLog`), shown to user id 1 only (Admin Hub → U$ UnionWaterfall#11 → Resumés).
- **umiMail from a business (mail button):** free for those businesses: "Hi; My name is: ___ I'm with: ___ I saw your unionTile; would you be
  interested in: ___" (`POST /api/waterfall/roles/:id/mail`, logged too).
- **AI agents' tiles:** shown only to those businesses (and to the agent itself); the robot umiMail costs 100 unionTokens from the business's
  uminion inventory into the uminionUnionTokenWallet (user id 1 only; `UnionTokenLog` + `WaterfallAiMails`, one `request_key` = one payment). Not
  enough tokens: nothing is taken and the side-panel checkout opens with the pack that covers it. The agent's email and phone are never shown.
- **Approved businesses:** verifying one also sends "You've Been Approved! Please Pick Your Package:" with the three ranks (`packageText`).
  Packages stay one-time purchases in unionDollars, switched off until user id 1 turns paid tiers on.
- **Also:** Traffic page 22 counts roles, members Looking, Resumé opens and AI umiMail tokens; adminHelp updated; examples are now roles (v2).
- **Tests:** `waterfall-v509.test.mjs` (new) + `waterfall-v501.test.mjs` (end to end: roles, the switch, Resumés, access, umiMail, AI tokens,
  the log, the Min editor); upload inventory lists the Resumé route.
- **How to undo:** revert the commit and rebuild `includes/uhub` (`dist/`). The new tables (`WaterfallRoles`, `WaterfallResumeLog`,
  `WaterfallAiMails`, `WaterfallSettings`) and columns (`looking`, `looking_until`, `roles_migrated`) can stay; the old code never reads them.
  Resumé files are in `DATA_DIRECTORY/waterfall-resumes` (delete that folder to remove them).

### W.008 v5.01.08 Blend: main's newest code blended into the job board branch (Dec 31)

- **Why:** GitHub said "Can't automatically merge" for a pull request from this branch into `main`, because both had changed the same files.
  Salem chose to blend `main` into this branch (title "Blend"), keeping both sides, so the pull request can merge.
- **What:** a merge of `main` (4db2c1d4) into this branch. Every clash kept both sides: CLAUDE.md and README.md (both change logs, `main`'s
  sections 27–31 then this branch's section 32), the sign-up terms and the front page terms tooltip (`main`'s paragraph and this branch's
  CHAT ROOMS paragraph; the tooltip's end keeps "Last Updated: 12/31/26"), the privacy page (both, dated December 31), the Admin Hub (both
  sets of buttons and panels) and the phones' menu test (`main`'s Front Page / Home slot and this board's Find a Pantry / TheWaterfallButton /
  Coming Soon slot, side by side). Both dist folders were rebuilt rather than merged by hand.
- **Quests file:** `main` moved `Quests-To-Tackle-On-Before-3rd-Birthday.md` into README.md section 27 and deleted the file; this branch had
  added Quests 200–227 to it. The file is kept here with this branch's version, so nothing is lost; those quests can be moved into section 27 later.
- **Two numbering notes:** both sides used README.md entry numbers 22.082–22.086 for different work; both sets are kept as they are.
- **Job board:** unchanged (button 20 on page 2, the phones' rotation, its tests all pass).
- **Tests:** whole suite 328 of 328; secret scan clean.

### W.007 v5.01.07 chaaaangeMini: every orange button gets the orange shine (Dec 31)

- **What:** the main channel's next small patch (README.md entry 22.085), meant to be committed as "v5.01.07 chaaaangeMini" right after
  W.006. Every orange button in the uHub, the Admin Hub and the stores now has the orange version of the UnionRadio gold with its sliding
  shine: one class, `.uhub-orange-shine`, in the 22.085 block at the end of `includes/uhub/src/index.css`. On the job board this is the
  "Log in to share" button in `WaterfallRightPanel.tsx`; the job board's own green and pink buttons are unchanged.
- **Checked:** the 4 pieces match the main channel's list (sizes and fingerprints); with them the source is exactly the main channel's
  f78682cd, apart from this README. Both dist folders rebuilt.
- **Front page (Salem's OK, Dec 31):** the front page's header buttons get the same orange shine in `front-page.php`, one of the protected
  files; Salem said yes ("Yes, push it"). Only the `.header-center-container button` style changed.
- **Tests:** new `orange-shine-22085.test.mjs`; `waterfall-v501.test.mjs` still passes. Whole suite: 281 of 281.

### W.006 v5.01.06 SmallPatchVeryVerySmall: followed rooms, OpenDyslexic and the terms (Dec 31)

- **What:** the main channel's small follow-up to W.005 (README.md entry 22.084), meant to be committed as "v5.01.06 SmallPatchVeryVerySmall"
  right after v5.01.05, once Salem says so. It came in 5 pieces plus 2 font files; each matched its listed size and fingerprint, and the files
  they make match the main channel's copy exactly. Nothing in the job board's own files changed.
- **What it brings:** a followed room's note now goes as a phone notification and a umiMail for everyone, with two switches in Settings →
  Followed chat rooms, and the umiMail no longer buzzes the phone a second time. The chat's Easy font becomes OpenDyslexic, kept on the site
  itself under its SIL Open Font License and downloaded only by members who turn it on. The privacy page and the sign-up terms cover the new
  chat pieces, and a one-time start-up step adds the same chat rooms paragraph to the end of the saved Terms page (button 9999) without
  replacing anything an admin wrote (marker `terms-chat-rooms-v1`).
- **Front page tooltip (Salem's OK, Dec 31):** the same chat rooms paragraph and "Last Updated: 12/31/26" are added to the front page's
  terms tooltip in `front-page.php`, one of the protected files. Salem said yes to it ("Yes to both"); only that tooltip text changed.
- **Merging with `main`:** two more files ask to be merged, `app-web/privacy-policy.html` and `AuthModal.tsx` (the sign-up terms), because
  `main` changed the same lines. Keep both sides' text.
- **Undo:** revert its commit, then rebuild both `dist/` folders. The new `ChatFollowSettings` table can stay. The Terms page paragraph stays
  in the saved page after a revert; an admin can remove it in the uHub's editor.
- **Tests:** `waterfall-v501.test.mjs` still passes. Whole suite: 277 of 277.

### W.005 v5.01.05 MiiiiniPatchUpdate: the chatrooms' third batch on this branch (Dec 31)

- **What:** the main channel's next chatroom patch (README.md entry 22.083 and section 32), meant to be committed as "v5.01.05
  MiiiiniPatchUpdate" once Salem says so. It came in 26 pieces; each matched its listed size and fingerprint, and the files they make match
  the main channel's copy exactly. Nothing in the job board's own files changed.
- **What it brings** (full notes in README.md 22.083 and section 32): names and purposes for every room, @mentions and room follows, one
  picture per message, side threads, safe link previews, a slower pace and a Sign Up nudge for guests, /roll and /flip, one-tap report reasons
  with member history, a personal-info warning, raid lock, hold words, a copy-paste guard, a daily thumbs-down limit per person, one appeal
  per ban, more reading options, phone pieces (notification Reply on iPhone, drafts, share target), a 7-day archive with a nightly copy,
  invite links for member-made rooms, and Traffic page 23 (Chat). Quests 200 to 227 are added to the Quests file.
- **Merging with `main`:** the same four files as W.004 ask to be merged (keep both sides' lines), plus one more:
  `main` has deleted `Quests-To-Tackle-On-Before-3rd-Birthday.md`, while this patch adds Quests 200 to 227 to it. Salem decides whether the
  file stays or the new quests move to wherever `main` keeps its quests now.
- **Undo:** revert its commit, then rebuild both `dist/` folders. README.md 22.083 says what to do with its new tables and columns.
- **Tests:** new `chatrooms-22083.test.mjs`; `waterfall-v501.test.mjs` still passes. Whole suite: 277 of 277.

### W.004 v5.01.03 PatchPatch: the chatroom fixes on this branch (Dec 31, commit 8af55d09)

- **Salem:** said to push the main channel's chatroom fixes (rooms #01–#30, README.md entry 22.082) on this branch as "v5.01.03 PatchPatch".
  The main channel sent the patch in 19 pieces. Each matched its listed size and fingerprint, and the files they made matched the main
  channel's copy exactly. Nothing in the job board's own files changed.
- **What it brings** (full notes in README.md 22.082): each room shows only its own today, older messages move into an archive that keeps
  names, every page runs on its own clock, the green new-message dots are lighter, chatroom 7 gets motions and votes, members can send 3
  messages a minute, the chat has new looks, and the Admin Hub gets 💬 Chatrooms and 🗳 Motions.
- **Merging with `main`:** the patch adds lines to `CLAUDE.md`, `README.md` and `AdminHub.tsx`, so these three now clash with `main` too (see
  "Shared files" above). Keep both sides' lines.
- **Undo:** `git revert 8af55d09`, then rebuild both `dist/` folders. README.md 22.082 says how to drop its new tables if wanted.
- **Tests:** new `chatrooms-22082.test.mjs`; `waterfall-v501.test.mjs` still passes. Whole suite: 273 of 273.

### W.003 v5.01.02 LittlePatch: button 24 → button 20 (Dec 30)

- **Salem:** "Lets move it from button 24 to button 20 for now then so theres no issue." Button 20 on page 2 was a plain button on this branch
  and on `main`. Now: `CustomButtonGrid.tsx` (face + title for page 2 slot 20), `custom-button-actions.ts` (page 2 button 20 opens the board),
  `Button00020.tsx` (its own `press`). Button 24's lines in the grid, the actions and `Button00024.tsx` are word for word `main`'s (a plain
  button), and so are the button 24 lines of `banner-actions`, `gardenbux-22041`, `million-pixel-22042` and `mobile-dashboard`.
- **Fewer clashes:** the board's lines in the hub file and `AdminHub.tsx` moved off the lines `main` changed (the Admin Hub panel has its own
  open state instead of a new entry in the shared panel list). The phone rotation is unchanged.
- **Undo:** put the "button 20" lines back on 24 as in W.001 (or remove them to have no desktop button). Rebuild `includes/uhub`, commit `dist/`.
- **Tests:** `waterfall-v501.test.mjs` checks button 20 and that button 24 is left alone; `banner-actions` checks a banner to 20 opens the board.
  Whole suite: 270 of 270.

### W.002 Hide-my-job-shares switch + the notes moved here (Dec 30, committed with W.003 in v5.01.02 LittlePatch)

- **The switch (Salem: "members should have a toggle switch to hide their job shares from their profile"):** in TheWaterfallButton's right
  panel, above "Your tile", **"Hide my job shares from my profile"** (`WaterfallRightPanel.tsx`, `role="switch"`). On: the U$ button is not
  shown on that member's profile (`GET /api/waterfall/people/:userId/visible` answers false), and the grid route answers
  `{ hidden: true, jobs: [] }` to everyone else. The member still sees their own. The jobs stay on the board itself; only the profile hides
  them. Saved in `users.waterfall_hide_shares` (0/1, added by `init-waterfall.cjs`), set by `PUT /api/waterfall/settings { hideShares }`,
  shown in `GET /api/waterfall/me` as `hideShares`. **The anonymous tile ("Your tile", the CV profile made in TheWaterfallButton) never lists
  job shares at all**, switch on or off, because listing them there would tie a nameless tile to a member.
- **Notes moved:** README.md section 32 and the CLAUDE.md change-log line from W.001 were taken out; their words are below (W.001).
- **Undo:** delete the switch block in `WaterfallRightPanel.tsx`, the `waterfallSharesVisible` lines in
  `MainUhubFeatureV001ForUserProfileModal.tsx`, and the `sharesHidden` / `settings` / `visible` pieces in `waterfall.ts`; the column can stay
  (ignored). Rebuild `includes/uhub` and commit `dist/`.
- **Tests:** `waterfall-v501.test.mjs` (switch off by default, 400 on a bad body, 401 logged out, hidden for others, own still visible, board
  unchanged, back on).

### W.001 V5.01.01 ItBegins (Dec 29–30, commit dc215148, branch `V5.01.X-UnionWaterfall_EnteredTheScene`, made from `V.3.09.X-AppVersion001`)

Salem: build "TheWaterfallButton" that launches a window that "helps people find work. and helps people post work", for $30.22+/hr and/or
$62,500+/yr work, people first, AI agents welcome, free. Built:

- **The button:** the pink U$ logo (`features/waterfall/UDollarLogo.tsx`). Phones: the bottom-bar slot now turns Food Pantry → TheWaterfallButton
  ("Find Work") → Coming Soon (`MOBILE_BOTTOM_ROTATION` in the hub file). Computers: button 24 on button page 2 (was the GitHub wrench; the GitHub
  code page is still the "Code" button on page 1), in `CustomButtonGrid.tsx`, `custom-button-actions.ts` and `Button00024.tsx`.
- **The window** (`features/waterfall/WaterfallModal.tsx`): Salem's words top left; tabs "Looking for Work" / "Looking for Workers", each an
  endless grid of rows of three; search by words; the right panel (share a link or picture, the traffic button beside the scrolling
  "apply on the company's website" note, Messages, your anonymous tile, your business card, your postings).
- **Server** (`uhub-api/server/waterfall*.ts`, tables in `scripts/init-waterfall.cjs`): the pay floor and reader, link cleaning, safe link reading
  (public addresses only, pinned, 3 redirects, 1.5 MB, 6 s), rejection → umiMail with Contest → back up + user id 1 decides + ban / 7 / 30 days;
  100 shares and 100 applies per 3 hours; contributions (10+ / 25+ / 100+ a week: blue / purple / gold tiles, top-3 and 5th-place showings, the
  users table's special switches); businesses (card, verification by user id 1, waiting postings, 10 a month, 10 per job title a year, inside
  applies, anonymous candidates with "Show my name"); paid business tiers in unionDollars, **switched off** (Site settings); examples of every
  tier on the development server only.
- **Admin + logs:** Admin Hub → "U$ UnionWaterfall#11" (contested, businesses, reports, bans, recently rejected, log, examples), Traffic page 22,
  adminHelp pages, two Site settings switches, the umiMail Contest button, error traces.
- **Profile U$ button (Salem, Dec 30):** bottom left of someone else's profile (`MainUhubFeatureV001ForUserProfileModal.tsx`), opens a 3x3 endless grid
  of that member's (person or business) job shares and pictures from the last 14 days (`features/waterfall/WaterfallProfileShares.tsx`,
  `GET /api/waterfall/people/:userId/posts`, logged-in viewers only, never the anonymous tile).
- **Tests:** `uhub-api/tests/waterfall-v501.test.mjs`; four older tests now expect the U$ on button 24 instead of the wrench; `upload-inventory`,
  `admin-help-22034` and `round4-13056` know about the new routes and Traffic page 22. Whole suite: 270 of 270 passed.
- **Pay floor detail:** an hourly pay is held to $30.22/hr and a yearly pay to $62,500/yr ($30.21/hr fails even though it tops $62,500 over
  2,080 hours); a daily, weekly or monthly pay may meet either.

**Undo:** revert the commit "V5.01.01 ItBegins" (the `Waterfall*` tables and the four `is_*business_user` columns stay, ignored, until dropped
by hand). To hide only the button: put the `~~ ~~` commented wrench lines back and set `MOBILE_BOTTOM_ROTATION` to `['pantry', 'soon']`, then
rebuild `includes/uhub` and commit `dist/`. Details: section 8 above.
