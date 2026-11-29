# Goodluck website reference

Technical reference for the Goodluck website: what it is, how the parts connect, and where the code
for each part lives. Loaded on demand by the `update` skill when implementing a change.

Project knowledge for the Goodluck website: what it is, how the parts connect, and where the code
for each part lives.

All paths below are relative to `apps/web/` unless they start with `packages/`, start with a
slash, or say otherwise.

---

## 1. What this project is

Goodluck Education & Migration is an education and migration consultancy. It helps people study
abroad: choosing a country and a course, applying to a university or college, preparing visa
paperwork, and coaching for the IELTS and PTE English tests.

There are three offices:

| Office | City | Role |
| --- | --- | --- |
| Australia | Melbourne | Head office |
| Nepal | Butwal | Second main office |
| Philippines | Cebu | Smaller office |

The company details, including these three, are in `src/config/site.ts`.

This repository holds **one application** that does two jobs.

**The public website** is what a prospective student sees. It explains the services, the study
destinations, the partner institutions and courses, the test preparation classes, and the team.
It carries news articles, events, and success stories from past clients. Four forms on it turn a
visitor into a lead: a general enquiry, a consultation booking, an event registration, and a
test preparation registration.

**The admin panel** at `/admin` is what staff use. It is a CMS, which means a content management
system: a set of screens that let staff change records, photos and page content without a
developer touching the code. Staff also read and manage the enquiries and bookings that come in
through the public forms.

Nobody signs up on the public site. There are no student accounts. The only people who log in are
Goodluck staff, into the admin panel. Accounts are made by an admin under Users; visitors can
never register.

---

## 2. How the whole system fits together

```text
Visitor
   ↓
Website (the pages they see in a browser)
   ↓
Next.js (the framework that builds and serves those pages)
   ↓
Feature queries and application logic
   ↓
Cloudflare D1 (the database)
```

**Next.js** is the web framework. It builds the HTML for a page and sends it to the browser. It is
also what routes a URL like `/services` to the file that renders it. The site runs as a Cloudflare
Worker, built with OpenNext (`@opennextjs/cloudflare`). The Worker is configured in
`apps/web/wrangler.jsonc`.

**D1** is the database: Cloudflare's SQLite. Tables of rows, like a very strict set of spreadsheets
that can reference each other. The Worker reaches it through the `DB` binding.

The old stack (Neon Postgres, Cloudinary, Vercel) has been removed. Nothing in the code uses it.

Cloudflare services sit alongside the application, plus Resend for email:

```text
                      ┌── R2 (MEDIA) → original uploaded files and the media catalog
                      │
                      ├── Images (IMAGES) → resizing and re-encoding on request
                      │
Website/Application ──┼── Stream (STREAM) → video processing and playback
                      │
                      ├── D1 (DB) → the application database
                      │
                      └── Resend → transactional email
```

**R2** stores the originals of images and videos that staff upload, through the `MEDIA` bucket
binding (bucket `goodluck-media`). A catalog manifest per asset sits beside each original.
**Images** resizes and re-encodes an image per request, so uploading a 4 MB photo does not mean
visitors download 4 MB. **Stream** processes uploaded video and serves it as HLS.
Every media URL points at the site's own `/media/...` route, which reads these bindings.
Code: `src/lib/integrations/media-storage.ts`, `media-upload.ts`, `media-response.ts`,
`src/lib/utils/media-url.ts`, `src/app/media/[...path]/route.ts`.

**Resend** sends email. "Transactional" means email triggered by something a person just did, like
a booking confirmation, as opposed to marketing mail.
Code: `src/lib/email/`.

**D1** is the database. The application talks to it through Drizzle's D1 driver over the `DB`
binding, resolved per request from the Cloudflare context. Code: `packages/db/src/client.ts`,
`src/lib/database/index.ts`.

Deploy, secrets and migration detail is in `docs/cloudflare.md`.

Two smaller services:

**Cloudflare Turnstile** is a bot check on the public forms. It replaces a CAPTCHA and usually
shows the visitor nothing. Code: `src/lib/security/turnstile.ts`.

**Google Tag Manager** carries the analytics tag. The container id is a `gtm_id` row in the
settings table, falling back to `NEXT_PUBLIC_GTM_ID`. Code: `src/components/shared/analytics.tsx`,
`src/lib/integrations/analytics.ts`.

---

## 3. Repository map

At the top of the repository:

```text
goodluck/
├── CLAUDE.md            working rules for agents
├── docs/                setup and owner notes (`cloudflare.md` is the real setup)
├── .agents/skills/      agent skills, including `update` (the /update skill)
├── .github/workflows/   CI and the skills check (no deploy, migrate or backup workflow)
├── designs/             design references
├── extras/              briefs, source assets, notes. Not part of the build.
├── apps/web/            the Next.js application, workspace package `web`
└── packages/db/         `@goodluck/db`: schema, client, migrations
```

Inside `apps/web/`:

```text
apps/web/
├── public/          static files served as-is (images, video, fonts, icons)
├── src/app/         every URL the site answers
├── src/assets/      files imported by code rather than served directly (the Inter Display fonts)
├── src/components/  UI shared across features
├── src/config/      constants shared across features: company details, asset paths, labels
├── src/db/          the two key/value table readers
├── src/features/    one folder per business area
├── src/lib/         cross-cutting code: auth, email, security, SEO, utilities, integrations
├── src/styles/      global CSS and font declarations
└── tests/           the test suite, mirroring the structure of src
```

Inside `packages/db/`:

```text
packages/db/
├── src/client.ts      the Drizzle client over the D1 binding
├── src/schema/        every table in TypeScript
├── migrations-d1/     SQL that changes the database structure, applied with wrangler d1
└── drizzle.config.ts  Drizzle Kit configuration
```

### `src/app/`

Every URL. A folder becomes a URL segment, and a `page.tsx` inside it renders that URL.

- `src/app/(site)/` is the public website. `(site)` in brackets is a route group: it organises
  files without appearing in the URL, so `(site)/services/page.tsx` serves `/services`.
- `src/app/admin/` is the CMS.
- `src/app/api/` holds endpoints that return data rather than a page. This is where the public
  forms post to.

**Look here** to find which file answers a URL, or to change what a page renders.
**Do not** put database queries or business rules here. A page file should read like a list of
what it fetches and what it renders. The fetching itself belongs in a feature.

### `src/features/`

The bulk of the application, one folder per business area: `services`, `destinations`,
`institutions`, `courses`, `test-prep`, `posts` (news), `events`, `team`, `testimonials`
(success stories and reviews), `partners`, `offices`, `pages`, `leads` (enquiries and
consultations), `media`, `settings`, `site-text`, `search`, `sitemap`, `users`.

Inside a feature, the same file names recur and each means the same thing:

| File | What it holds |
| --- | --- |
| `queries.ts` | reads for the public site. Published rows only. |
| `admin-queries.ts` | reads for the admin, including drafts, with filters and paging |
| `actions.ts` | writes. Server actions the admin forms submit to. |
| `validators.ts` | the rules a submitted form must satisfy, as Zod schemas |
| `components/` | React components for that feature, public and admin |

**Look here** for anything about one business area.
**Do not** import one feature's `actions.ts` from another feature. Sharing goes through `queries`
or through `src/lib/`.

### `src/components/`

UI with no business area of its own.

- `components/ui/` are the primitives: buttons, dropdown, animation wrapper, marquee.
- `components/shared/` are larger public pieces: hero, FAQ accordion, pagination, Turnstile widget.
- `components/layout/` are the frames: public nav and footer, admin sidebar and topbar.
- The `admin/` subfolders inside `ui/` and `shared/` are the admin-only versions.

**Look here** to change something that appears on many pages.
**Do not** put anything that knows about services, courses or enquiries in here. If a component
needs a business rule, the rule belongs in the feature and the component takes it as a prop.

### `src/lib/`

Code used across features.

| Folder | What it does |
| --- | --- |
| `lib/auth/` | login, sessions, the permission matrix |
| `lib/email/` | sending, templates, who each message goes to |
| `lib/security/` | bot check, rate limiting, HTML sanitising, audit log |
| `lib/seo/` | page metadata, structured data, redirects |
| `lib/utils/` | dates, slugs, CSV, media URLs, request helpers |
| `lib/integrations/` | R2, Images and Stream media handling, analytics |
| `lib/validators/` | validation pieces shared by several features |

### `packages/db/` and `src/db/`

`packages/db/src/schema/` describes every table in TypeScript and `packages/db/src/client.ts` opens
the connection. The app imports them as `@goodluck/db/schema` and `@goodluck/db`.
`src/db/settings.ts` and `src/db/ui-strings.ts` read the two key/value tables and stay in the app
because they go through the Next data cache.

The SQL migrations live in `packages/db/migrations-d1/`.

### `src/config/`

Values with no database row behind them, shared by many files: the company name and addresses
(`site.ts`), paths to static images (`assets.ts`), display labels for enum values
(`content-meta.ts`, `course-meta.ts`). Anything read by one place lives next to that place.

### `docs/` (repo root)

Setup and owner notes: local and production setup, Turnstile, Resend, Google, daily admin use,
domain, first login, recovery. `docs/cloudflare.md` covers Workers, D1, R2, Images, Stream, secrets
and deploy. Written for a non-technical owner, so trust the code over these files when they
disagree.

---

## 4. Public website

Every public page lives under `src/app/(site)/`. Almost every one of them also loads the site text
table, so a heading or button label can be reworded without a deploy
(`src/features/site-text/queries.ts`). Note: there is no admin screen for site text; overriding a
value is a developer row change.

**Homepage**: the shop window. Hero, partner logos, destinations, services, reviews, success
stories, the offices orbit, news, upcoming events, FAQs.
Route: `src/app/(site)/page.tsx`
Feature code: pulls from a dozen features at once
Data: D1, in one batch of parallel queries

**About**: the company, its mission and values, its founders, its social responsibility work,
and careers.
Routes: `src/app/(site)/about/page.tsx`, `about/message-from-co-founders/`,
`about/corporate-social-responsibility/`, `about/careers/`, `about/offices/`, `about/team/`
Feature: `src/features/pages/` (`getAboutContent`)
Data: the `pages` table, which stores this content as editable JSON blocks

**Company profile**: standalone page.
Route: `src/app/(site)/company-profile/page.tsx`
Feature: `src/features/pages/`

**Offices**: addresses, phones, opening hours, maps, and a page per office.
Routes: `src/app/(site)/offices/[slug]/page.tsx`
Feature: `src/features/offices/`
Data: the `offices` table

**Team**: staff grid filtered by office, and a page per person.
Routes: `src/app/(site)/about/team/page.tsx`, `src/app/(site)/team/[slug]/page.tsx`
Feature: `src/features/team/`
Data: the `team_members` table

**Destinations (study abroad)**: one page per country: why study there, costs, visa notes, FAQs.
Routes: `src/app/(site)/destinations/page.tsx`, `destinations/[destination]/page.tsx`
Feature: `src/features/destinations/`
Data: `destinations` and `destination_faqs`

**Services**: what Goodluck does: education counselling, visa guidance, scholarships, test prep.
Each service has an intro, steps, facts, a document list and FAQs.
Routes: `src/app/(site)/services/page.tsx`, `services/[slug]/page.tsx`
Feature: `src/features/services/`
Data: `services` and `service_faqs`, plus a few labels held in `ui_strings`

**Institutions and courses**: partner universities and colleges, and their courses with filters
for level, destination and field.
Routes: `src/app/(site)/institutions/`, `src/app/(site)/courses/`
Features: `src/features/institutions/`, `src/features/courses/`
Data: `institutions`, `institution_images`, `courses`, `course_categories`

**Test preparation**: IELTS and PTE courses, and the class batches people can register for.
Routes: `src/app/(site)/test-preparation/page.tsx`, `test-preparation/[slug]/page.tsx`,
`test-preparation/batches/page.tsx`
Feature: `src/features/test-prep/`
Data: `test_prep_courses`, `test_prep_batches`, `test_prep_registrations`

**News**: articles, with category and tag listings.
Routes: `src/app/(site)/news/`, `news/[slug]/`, `news/category/[slug]/`, `news/tag/[slug]/`
Feature: `src/features/posts/`
Data: `posts`, `post_categories`, `tags`, `post_tags`

**Events**: seminars, fairs, webinars and workshops, with registration and seat limits.
Routes: `src/app/(site)/events/page.tsx`, `events/[slug]/page.tsx`
Feature: `src/features/events/`
Data: `events`, `event_registrations`

**Success stories and testimonials**: client quotes and outcomes, on the homepage and their own
page. These ARE in the admin, under Success stories and Client reviews.
Route: `src/app/(site)/success-stories/page.tsx`
Feature: `src/features/testimonials/`
Data: `success_stories` and `reviews` tables

**Contact**: office cards, the general enquiry form, and FAQs.
Route: `src/app/(site)/contact/page.tsx`
Feature: `src/features/leads/` for the form, `src/features/offices/` for the cards

**Consultation booking**: pick an office, a service, a date and a time.
Route: `src/app/(site)/contact/book-consultation/page.tsx`
Feature: `src/features/leads/`
Data: writes to `consultations`

**Search**: one search box across courses, institutions, news, destinations, services and events.
Route: `src/app/(site)/search/page.tsx`
Feature: `src/features/search/`

**FAQ, legal pages, 404**: `src/app/(site)/faq/page.tsx`, `legal/[slug]/page.tsx`,
`not-found.tsx`. The catch-all at `[...slug]/page.tsx` exists so an unmatched URL renders the
styled 404 with the site's nav and footer.

**Preview**: `src/app/(site)/preview/` renders a draft that is not published yet, for an admin
checking their work. These routes are always rendered fresh and are marked no-index.

---

## 5. Admin / CMS

Sign in at `/admin/login` with an email and a password of at least twelve characters. Five wrong
attempts in fifteen minutes and it stops accepting tries for a while.

The menu is defined in `src/components/layout/admin/admin-nav.ts` and each row appears only if
your role is allowed to read that kind of record. This is the complete menu; there is nothing
else. In particular there are NO admin screens for destinations, services, offices, site text,
redirects, audit log or help: those rows are changed by a developer.

| Group | Screens |
| --- | --- |
| Enquiries | Enquiries, Consultations |
| Content | Team, Partners, Success stories, Client reviews, News, Events, Institutions, Courses, Test preparation |
| Media | Images, Videos |
| Admin | Company profile, Settings, Users |

Homepage content is not one screen. It is assembled from the features it shows: change a service
in the database, a partner logo in Partners, the hero image and Google rating in Settings, and
the headings in the site text rows. The public UI is approved and frozen, so check `CLAUDE.md`
before changing how anything looks.

### What happens when you save

```text
Administrator edits a record and clicks save
        ↓
Admin screen posts to a server action
        ↓
The action checks the session, checks permissions, validates the fields, cleans any HTML
        ↓
Row is written to D1 and an audit entry is recorded
        ↓
revalidatePath() marks the affected public pages stale
        ↓
The next visitor to those pages gets the new version
```

The server actions are the `actions.ts` file in each feature, for example
`src/features/services/actions.ts`. Every one of them follows the same order: `requireActor()`
from `src/lib/auth/session.ts`, then `requirePermission()` from `src/lib/auth/rbac.ts`, then the
Zod schema from that feature's `validators.ts`, then `sanitize()` from
`src/lib/security/sanitize.ts` for any rich text, then the write, then `writeAudit()` from
`src/lib/security/audit.ts`, then `revalidatePath()`.

A record is Draft, Published or Archived. There is no scheduling and no cron: to go live, a
record is published by hand.

---

## 6. Understanding CMS data

Two kinds of content sit on this site, and the difference is why some things are editable in the
admin and others are not.

**CMS-managed content** lives in the database AND has an admin screen. Staff change it and the
site follows.

Examples: office phone numbers and opening hours (shown, not edited, in admin), staff bios and
photos, partner logos, success stories, reviews, news articles, events, institutions, courses,
test prep batches, the hero image, the Google rating, and media library files.

**Developer-managed content** lives in the database but has NO admin screen, so only a developer
can change the row: services, destinations, offices, site text values, settings rows (except the
Google rating), redirects.

**Application content** lives in the code and needs a developer and a deploy to change.

Examples:

- Company constants: the legal name, founding year, main email, canonical domain, and the
  fallback office list. `src/config/site.ts`
- Static artwork: the sky and meadow behind the hero, background textures, icons, arrows, flags.
  `src/config/assets.ts`, files in `public/images/`
- Enum labels: how the value `education_fair` is displayed as "Education fair".
  `src/config/content-meta.ts`, `src/config/course-meta.ts`
- Page structure: which sections appear on the homepage and in what order. `src/app/(site)/page.tsx`
- The set of site text keys. Changing a value behind a key is a row change; adding a new key is a
  code change, because something has to read it.

The dividing line is this: **anything staff can change in the admin is in the database with a
screen. Anything that changes the shape of a page is in the code.**

One case sits deliberately between the two. Every call to `t("home.hero.cta", "Book a
consultation")` carries its own English fallback. The database only needs a row when someone wants
to override the wording, and clearing that row falls back to the code rather than showing a blank.
See `src/features/site-text/queries.ts`.

The office list is the other in-between case. The `offices` table drives the contact cards,
office pages, form routing and email routing. The array in `src/config/site.ts` mirrors that
table and is read directly by `/about` and by the team grid's office tabs.

---

## 7. Database explained simply

The database stores the information the site manages. It is Cloudflare D1, which is SQLite, reached through Drizzle.

The structure is declared in TypeScript rather than SQL, in `packages/db/src/schema/`. Each file groups
related tables:

| File | Tables |
| --- | --- |
| `core.ts` | `users`, `sessions`, `accounts`, `verifications`, `offices`, `media_assets` |
| `people.ts` | `team_members`, `partners` |
| `content.ts` | `pages`, `ui_strings`, `success_stories`, `reviews` |
| `destinations.ts` | `destinations`, `destination_faqs`, `services`, `service_faqs` |
| `institutions.ts` | `institutions`, `institution_images`, `courses`, `course_categories` |
| `test-prep.ts` | `test_prep_courses`, `test_prep_batches`, `test_prep_registrations` |
| `editorial.ts` | `posts`, `post_categories`, `tags`, `post_tags`, `events`, `event_registrations` |
| `leads.ts` | `enquiries`, `consultations` |
| `system.ts` | `settings`, `redirects`, `audit_log` |
| `enums.ts` | the fixed value lists: statuses, roles, categories, levels |

Most content tables share three sets of columns, defined once in `core.ts` and spread into each
table: `base` (id, created and updated timestamps, who created and updated it), `publishing`
(status, published date, sort order) and `seo` (title, description, social image, no-index flag,
canonical URL).

Some relationships worth picturing:

```text
Office
  ├── team members
  ├── media assets
  ├── events
  └── enquiries and consultations routed to it

Service                    Destination                Institution
  └── service FAQs           └── destination FAQs       ├── gallery images
                                                        └── courses

Post ── category            IELTS/PTE course           Event
  └── tags (many to many)     └── batches                └── registrations
                                     └── registrations
```

Two tables are simple key/value stores rather than content:

- `settings` holds one row per setting: the hero image id, the Google rating, the analytics
  container id, the notification email for each office. Read through `src/db/settings.ts`. Only
  the Google rating has an admin screen; the rest are developer rows.
- `ui_strings` holds one row per piece of interface text. Developers add keys and values; there
  is no admin screen. Read through `src/db/ui-strings.ts`.

**Client**: `packages/db/src/client.ts` exports `createDatabase(binding)`, which wraps a D1 binding in
Drizzle. The app's `db` export in `src/lib/database/index.ts` resolves the `DB` binding from the
Cloudflare context and every query goes through it.

**Migrations**: a migration is a versioned change to the database structure, checked into the
repository so every copy of the database can be brought to the same shape. They are generated from
the schema by Drizzle Kit and live in `packages/db/migrations-d1/`. Configuration:
`packages/db/drizzle.config.ts`. There is NO automatic migration on deploy: the local database is
migrated with `pnpm db:migrate:dev` (`wrangler d1 migrations apply DB --local`) and production by
hand with `pnpm db:migrate:prod` (`--remote`). Detail is in `docs/cloudflare.md`.

**Local database**: a local D1 database that Wrangler keeps on disk, created by
`pnpm db:migrate:dev`. There is no connection string to set.

**Production database**: the D1 database `goodluck`, bound as `DB` in `apps/web/wrangler.jsonc`.
Never run `pnpm db:migrate:prod` to try something out.

**Recovery**: there is no backup schedule and no cron. D1 Time Travel is the recovery option.

---

## 8. How a page gets its data

```text
Page (a server component)
  ↓
Feature query
  ↓
D1
  ↓
Rows returned and mapped into the shape the components want
  ↓
Server component renders
  ↓
HTML
  ↓
Visitor
```

A **server component** is a React component that runs on the server only. It can read the database
directly, and its code is never sent to the browser. Most pages here are server components. The
handful that need to react to clicks or typing are marked `"use client"` and are sent to the
browser: forms, the FAQ accordion, the office context, the animation wrappers.

### Example: the homepage

`src/app/(site)/page.tsx` starts all its queries at once inside a single `Promise.all`, because
none of them depends on another. Each is a feature query, for example `listServices()` from
`src/features/services/queries.ts`. Each returns rows already shaped for the components. The page
then passes those objects straight into `<Hero>`, `<Services>` and the rest. `<Reviews>` and
`<Stories>` take no rows: they read `src/features/testimonials/queries.ts` themselves.

### Example: a service page

`src/app/(site)/services/[slug]/page.tsx` serves `/services/visa-guidance` and every other
service. `generateStaticParams` lists the published slugs at build time so each one gets a
prebuilt page. The page then calls into `src/features/services/queries.ts` for that service's row,
its FAQs and its artwork, joining `media_assets` to turn an image id into a URL.

Note the join. Content tables never store an image URL. They store an id pointing at
`media_assets`, and the query turns that into a URL through `mediaUrl()`.

---

## 9. Caching and performance

The site does not query the database for every visitor. It should not: most visitors see exactly
the same page as the previous one, and a page built once and reused is far faster than one built
on demand. OpenNext keeps the stored pages in the `NEXT_INC_CACHE_R2_BUCKET` R2 bucket
(`goodluck-cache`), with Durable Objects for the revalidation queue and tag cache
(`open-next.config.ts`).

**ISR**, Incremental Static Regeneration, is the Next.js mechanism that makes this work. The
page is generated once, kept, and served from that copy. After a set time it is regenerated in the
background. Visitors always get the stored copy immediately; nobody waits for a rebuild.

```text
Visitor
   ↓
Stored page
   ↓
No database request
```

```text
The stored copy has gone stale, or an admin saved a change
        ↓
Next.js regenerates it in the background
        ↓
D1 is queried
        ↓
New page
        ↓
Stored, and served from then on
```

**Current behaviour.** `src/app/(site)/layout.tsx` sets `export const revalidate = 300`, which
applies to every public page under it: five minutes. A few pages restate the same 300
explicitly.

Nine dynamic routes prebuild their pages with `generateStaticParams`: services, destinations,
news, news categories, events, offices, team, test preparation and legal pages.

The homepage is regenerated when its stored copy is more than five minutes old and someone asks
for it, or immediately after an admin save that calls `revalidatePath("/")`.

**What an admin change does.** A server action calls `revalidatePath()` with the paths its record
appears on, so the change does not wait out the five minutes.

**What is never cached.** The whole admin panel is marked `force-dynamic`, because a CMS showing a
five-minute-old list would be wrong. So are the form endpoints, the preview routes, the CSV
exports and the health check.

**React `cache()`** appears throughout the feature queries. It memoises a function **for the
duration of one render**. The homepage and the layout both call `listOffices()`; `cache()` is why
that is one query rather than two. It is not a persistent cache. It does not survive the request,
it saves nothing between visitors, and it is not what keeps the database quiet. ISR is.

**Why keeping the public site cacheable matters.** Reading a cookie or a header on the server
turns a page dynamic, and a dynamic page queries the database on every single request. This is
exactly why the office selection is resolved in the browser rather than from a cookie on the
server. See `src/features/offices/components/office.tsx`.

---

## 10. Performance decisions already made

Each of these is in the code now.

**Images are resized before delivery.** Every image URL is a `/media/image/<id>?mode=original&width=<w>`
request, with `quality` and `format` where a caller sets them. The `/media` route reads the
original from R2 and resizes it with the Images binding, to the width this particular slot needs.
It answers AVIF or WebP when the browser's `Accept` header allows, and only allowed widths are
served (anything else is a 400). A thumbnail asks for 96 or 240 pixels wide, a card for 640 or 960,
the hero for 1920.
`src/lib/utils/media-url.ts`, `src/app/media/[...path]/route.ts`

**Images below the fold are lazy-loaded**, so a visitor who never scrolls never downloads them.
The hero images are the opposite: marked `fetchPriority="high"` so they start immediately.

**The desktop-only meadow is never downloaded on mobile.** The hero uses a `<picture>` element
with a `min-width: 1200px` source, so a phone fetches a 1×1 placeholder instead of a large image
it would not show.
`src/components/shared/hero.tsx`

**Pages fetch columns, not rows.** The homepage news cards select the title, date, category,
excerpt and banner. They never select `body_html`, which is the largest column in the table.
`src/features/posts/queries.ts`

**Independent queries run together.** The homepage awaits one `Promise.all` of its queries
rather than sequential awaits. Every D1 query is a trip to the database, so that is the difference
between one round trip's latency and many.

**Search queries run together.** Each table's search is its own query, and `search()` awaits them
in one `Promise.all`.
`src/features/search/queries.ts`

**Only the font weights actually used are loaded.** Two weights of Inter Display, self-hosted
because it is not on Google Fonts, and one weight of Bricolage Grotesque.
`src/styles/fonts.ts`

**Heavy server-only packages are not bundled per route.** nanoid and zod are listed in
`serverExternalPackages`, so each route chunk does not get its own copy. Drizzle stays bundled
(external ESM breaks on the Workers runtime). sanitize-html stays bundled too, because it is
CommonJS and needs an ESM-only dependency.
`next.config.ts`

**Redirects do not put a query in front of the site.** There is no middleware file: the redirect
table is loaded once and held in memory for five minutes, with one refresh in flight at a
time and the previous map kept if a refresh fails.
`src/lib/seo/redirects.ts`

**Static assets under `/images` and `/brand` are cached for an hour and then revalidated.**
`next.config.ts`

---

## 11. Email system

Resend is the service that delivers the site's email. The application posts a JSON message to
Resend's API and Resend does the rest.

```text
Visitor submits a form
      ↓
Validate the submission (schema, bot check, rate limit)
      ↓
Save the row to D1
      ↓
Send the emails through Resend
```

**The order matters, and it is the most important rule in this system: the row is saved before any
email is attempted, and a failed send never fails the request.** A lead that reached the database
is a lead the staff can still work, even if the mail provider is having a bad day. This is what
`sendEmailQuietly()` enforces: it catches every failure, logs the subject and the reason, and
returns `false`. `sendEmail()`, which throws, is used only where the caller genuinely needs to
know, such as the admin password reset.

The failure log deliberately records the subject line and the reason only, never the message body,
because the body carries what the enquirer wrote about their own situation.

### The four flows

| Flow | Endpoint | Who gets email |
| --- | --- | --- |
| General enquiry | `src/app/api/enquiries/route.ts` | office staff, and an acknowledgement to the enquirer |
| Consultation booking | `src/app/api/consultations/route.ts` | office staff, and a confirmation to the visitor |
| Event registration | `src/app/api/events/[id]/register/route.ts` | the registrant, and a notice to staff |
| IELTS/PTE registration | `src/app/api/test-prep/register/route.ts` | the registrant, and a notice to staff |

There is a fifth message that is not a lead: the admin password reset, sent from
`src/lib/auth/index.ts`.

### Where the code is

**Sending**: `src/lib/email/index.ts`. Plain `fetch` to `https://api.resend.com/emails`, not the
Resend SDK. The plain-text alternative is derived from the HTML so the two versions cannot drift
apart.

**Templates**: `src/lib/email/templates.ts`. Every value interpolated into a template goes through
`esc()`, which turns `<`, `>`, `&`, `"` and `'` into HTML entities. Half of these values were typed
into a public form, so a name of `<img onerror=...>` must reach a staff inbox as text, not as
markup.

**Recipients**: `src/lib/email/recipients.ts`. Staff mail is routed by office: a Nepal-office
submission goes to the `notify_email_np` setting, everything else to `notify_email_au`, falling
back to the company address if neither is set. Both are developer rows in the settings table;
there is no admin screen for them.

**Configuration**: `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in the environment, never in the code.
The from address must be on a domain verified with Resend, or Resend answers 403 and nothing sends.

**Tests**: `tests/lib/email.test.ts`, `tests/lib/email-templates.test.ts`,
`tests/db/submission-email.test.ts`. Resend is mocked. The suite never sends real mail.

---

## 12. Authentication and permissions

The admin area requires you to sign in. Different administrators see different things depending on
their role and which office they belong to. The public site requires no account at all.

**Authentication** is proving who you are. Here that is an email address and a password of at
least twelve characters, handled by Better Auth. There are no social logins. Nobody can create
their own account: sign-up over HTTP is blocked outright, and accounts are created by an admin
from `admin/users`. A deactivated account is refused at the moment a session is created.
`src/lib/auth/index.ts`

**A session** is the record that keeps you signed in after you close the tab. It is a random token
in a cookie, matched against a row in the `sessions` table. Sessions last a week from last use and
are refreshed at most once a day.

**RBAC**, role-based access control, decides what each administrator may do. There are two
roles:

| Role | Roughly |
| --- | --- |
| `admin` | everything, including users |
| `member` | everything except users |

The complete matrix of role × entity × action is in `src/lib/auth/rbac.ts`, and that file is the
only place in the application that decides who may do what. Nothing else should carry its own
version of these rules.

**Office scoping.** An admin, and a member with no office, sees every record. A member with an
office sees records belonging to that office plus records that belong to no office. Two functions do this: `scopedWhere()` adds the
office condition to a list query, and `requireOwnership()` checks a single record before it is
changed. `requireOwnership()` checks the row that came back from the database, never the office id
that came in with the form.

**How a request is protected.** Two layers, deliberately:

1. `src/app/admin/(dashboard)/layout.tsx` calls `requireActor()`, which looks the token up in the
   database and confirms the account is still active and the session has not expired. Signed-out
   visits to `/admin` end at the login page.
2. Each page calls `allow()` (`src/lib/auth/guard.ts`) and each server action calls
   `requirePermission()` (`src/lib/auth/rbac.ts`) for the specific thing being done.

There is no middleware file. Route protection lives in the layout and in each page and action,
because middleware would run on every single request including public pages.

**An import boundary worth respecting.** `src/lib/auth/session.ts` deliberately does not import
`src/lib/auth/index.ts`. Importing it would pull the entire Better Auth server into every admin
route chunk. Only `src/app/api/auth/[...all]/route.ts` builds the full auth object. `session.ts`
does its own token lookup instead, which is safe because the token is a random secret matched
against a row: a forged one matches nothing.

**Every write is recorded.** `writeAudit()` (`src/lib/security/audit.ts`) logs who did what to
which record, including logins and failed logins, into the `audit_log` table. There is no admin
screen for it; read the table directly.

---

## 13. Forms and submissions

Four public forms. All four follow the same path:

```text
Visitor submits the form
        ↓
Schema validation (Zod). Bad input stops here with a 400 and per-field messages.
        ↓
Turnstile bot check. Honeypot field checked.
        ↓
Rate limit: at most 3 submissions per hour from one IP for that form
        ↓
Write the row to D1
        ↓
Send the emails, failures swallowed
        ↓
Answer the browser
```

The form components are client components that `fetch()` the endpoint and render the result in
place. The endpoints are all `force-dynamic`, since a cached form endpoint would be meaningless.

**General enquiry**
Form: `src/features/leads/components/forms.tsx` (`EnquiryForm`)
Endpoint: `src/app/api/enquiries/route.ts`
Validation: `src/features/leads/validators.ts` (`enquirySchema`)
Table: `enquiries`

**Consultation booking**
Form: `src/features/leads/components/forms.tsx` (`BookingForm`)
Endpoint: `src/app/api/consultations/route.ts`
Validation: `src/features/leads/validators.ts` (`consultationSchema`)
Table: `consultations`. The requested time is stored as a plain date and time, and displayed in
that office's own timezone.

**Event registration**
Form: `src/features/events/components/registration-form.tsx`
Endpoint: `src/app/api/events/[id]/register/route.ts`
Validation: `src/features/events/validators.ts`
Table: `event_registrations`. Seats are checked before insert and re-counted after, and a unique
index on `(event_id, lower(email))` blocks a duplicate registration.

**IELTS/PTE registration**
Endpoint: `src/app/api/test-prep/register/route.ts`
Validation: `src/features/test-prep/validators.ts`, seat rules in `src/features/test-prep/seats.ts`
Table: `test_prep_registrations`. The seat is claimed by a conditional `UPDATE` on the batch, so
two people cannot take the last one.

### Shared protections

- **Honeypot**: a hidden field named `company_website`. A real person never fills it in. When it
  comes back filled, the endpoint answers as if everything succeeded and either records the row as
  spam or writes nothing, so the bot learns nothing.
- **Turnstile**: `src/lib/security/turnstile.ts`. With no secret key configured it passes in
  development and **fails closed in production**, rather than quietly letting everything through.
- **Rate limiting**: `src/lib/security/rate-limit.ts`. Counted from the submission rows themselves
  against a hashed IP (`MAX_PER_HOUR = 3`), so there is no separate store to keep in sync.
- **IP hashing**: raw IP addresses are never stored. `hashIp()` in `src/lib/utils/request.ts`
  hashes with `IP_HASH_SALT`.
- **Reference codes**: enquiries and consultations get a human-quotable code, `ENQ-…` and `CON-…`.

Submissions are read in the admin at `admin/enquiries` and `admin/consultations`, with CSV export
through `src/app/api/admin/export/[entity]/route.ts`.

---

## 14. Media and images

```text
Staff upload an image or video in the admin
        ↓
Original in R2, catalog manifest beside it (video also goes to Stream)
        ↓
media_assets row
        ↓
/media/... route (R2 + Images + Stream) or /public (files that ship with the code)
        ↓
Browser
```

Every image the CMS knows about has a row in `media_assets`. Content tables never store a URL,
only an id pointing at that row. The row's `kind` column says where the file actually is:

- `kind = "r2"`: uploaded through the admin. The row holds the asset's public id (for example
  `goodluck/general/<uuid>`), and the URL is `/media/image/<id>?mode=original&width=<width>`.
  The public id sits in the column named `cloudinary_public_id` (`cloudinaryPublicId` in code).
  The name is a leftover from the old stack. It now holds the R2 asset id.
- `kind = "cloudinary"`: still allowed by the enum, but nothing writes it any more. A row with a
  `cloudinaryPublicId` is served the same way as an `r2` row, because `mediaUrl()` checks the
  column, not `kind`.
- `kind = "static"`: a file in `public/`, with a row in the table so the picker can offer it. The row holds a path such as `/images/hero/sky-v2.webp`.

`mediaUrl(row, width)` in `src/lib/utils/media-url.ts` is the one function that turns a row into a
URL. It is the reason the kinds can coexist: callers pass the row and the width they need and
do not care which kind it is.

**Uploads** are chunked and go straight into R2, in three steps under `src/app/api/admin/media/`.
`sign` checks the session, the same-origin header and the `media` permission, validates the
request and opens an R2 multipart upload. `upload/[id]` takes the 8 MB parts (`PUT`), completes the
upload (`POST`) and reports video progress (`GET`). Images are checked with the Images binding
(`images.info`), and the format must match the declared type. Videos are handed to Stream, and the
asset becomes available once Stream reports it ready. Accepted types are JPEG, PNG, WebP and AVIF
images, and MP4 and WebM videos, up to 30 GB. After the upload, the `recordUpload` server action
writes the `media_assets` row. Code: `src/lib/integrations/media-upload.ts`,
`src/features/media/actions.ts`.

**Delivery** is `src/app/media/[...path]/route.ts`. It looks the asset up by its manifest in R2,
resizes images with the Images binding, redirects video requests to the Stream HLS or poster URL,
and answers range requests for originals.

**The media library** at `admin/images` and `admin/videos` lists everything, filters by folder, type and kind, and
flags images with no alt text. Deleting is blocked while an asset is in use, and the refusal names
what is using it (`findUsage()` in `src/features/media/queries.ts`). A delete removes the R2
original, the manifest and any Stream video, then the row (`destroyAsset()`). Images embedded in rich text
are referenced by URL rather than by id, so those are found by searching the HTML.

**Static assets that are not CMS-managed** are the page furniture: the hero sky and meadow,
background textures, arrows, icons, flags, the brand logo. They are referenced from
`src/config/assets.ts` and served from `public/`, cached for an hour and then revalidated.

**Before adding another image mechanism**, read `src/lib/utils/media-url.ts`, the `media_assets`
part of `packages/db/src/schema/core.ts`, and `src/lib/integrations/media-storage.ts`. There is one
path from a stored image to a rendered URL and it already handles every kind, both a fixed width
and the format negotiation. Note also that the Content Security Policy in `next.config.ts` only
permits images from the site itself, `*.cloudflarestream.com` (video posters) and the analytics
hosts. Another image host would be blocked in the browser with no visible error.
`mediaIdentity()` still recognises old `res.cloudinary.com` URLs and maps them to a `/media/...`
id, so stored text with such links keeps working once the same id exists in R2.

---

## 15. Office system

Goodluck runs three offices: Melbourne in Australia, Butwal in Nepal, and Cebu in the Philippines.
The site adapts to which one a visitor is dealing with, and the admin restricts each administrator
to their own.

**Office records** live in the `offices` table: address, phone, WhatsApp, email, timezone, opening
hours, map links, and a profile. Each has a public page at `/offices/<slug>`. Read through
`src/features/offices/queries.ts`. There is no admin screen for offices; the rows are changed by
a developer.

**How the public site picks an office.** A visitor's choice is stored in a `gem_office` cookie for
a year. With no cookie, the browser's own timezone decides: an `Asia/Kathmandu` clock gets Nepal,
everything else gets Australia. Only a code that matches a published office is accepted, so a
tampered cookie cannot decide what the header shows.
`src/features/offices/cookie.ts`, `src/features/offices/components/office.tsx`

This resolution happens **in the browser, not on the server**, and that is deliberate. Reading a
cookie on the server would make every public page dynamic and put a database query in front of
every visit. The server always renders "au" first and the browser corrects it. See section 9.

What follows the selection: the footer contact block, the office contact cards, the team grid's
starting tab, the events list, and the office preselected in the booking form.

**Office-specific data.** Team members, events, media and leads each carry an office id. Services
carry an `office_scope` of `both`, `au` or `np`: a service with no office of its own is shared, one
pinned to an office belongs to that office alone.

**Office permissions in the admin.** A member with an office set sees records for that office plus
records belonging to no office, enforced by `scopedWhere()` and `requireOwnership()` in
`src/lib/auth/rbac.ts`.

**Office-based email routing.** A submission tied to the Nepal office notifies the
`notify_email_np` address, everything else notifies `notify_email_au`.
`src/lib/email/recipients.ts`

**Note on the Philippines.** It is a full office in the `offices` table and on the public site, so
a member can be pinned to it like any other office.

---

## 16. Where to make common changes

| I need to change... | Start here |
| --- | --- |
| A public page's layout or sections | `src/app/(site)/<route>/page.tsx` |
| Homepage sections | `src/app/(site)/page.tsx`, then the feature each section comes from |
| Service content or its queries | `src/features/services/` (no admin screen; developer row changes) |
| Destination content | `src/features/destinations/` (no admin screen; developer row changes) |
| News | `src/features/posts/` |
| Events and registration rules | `src/features/events/` |
| Courses and institutions | `src/features/courses/`, `src/features/institutions/` |
| IELTS/PTE courses, batches, seats | `src/features/test-prep/` |
| Success stories, client reviews | `src/features/testimonials/` |
| Enquiries and consultations | `src/features/leads/` |
| Offices | `src/features/offices/` (no admin screen; developer row changes) |
| Site text values | `src/features/site-text/` (no admin screen; developer row changes) |
| Redirects | the `redirects` table (no admin screen; rows go in by hand) |
| Email sending, wording or routing | `src/lib/email/` |
| Database structure | `packages/db/src/schema/`, then `packages/db/migrations/` |
| Shared UI | `src/components/ui/`, `src/components/shared/` |
| Nav or footer | `src/components/layout/` |
| Form validation | the feature's `validators.ts`, or `src/lib/validators/` for shared pieces |
| Authentication and sessions | `src/lib/auth/` |
| Who may do what | `src/lib/auth/rbac.ts` |
| Company name, address, canonical URL | `src/config/site.ts` |
| Static image paths | `src/config/assets.ts` |
| Page titles and structured data | `src/lib/seo/` |
| Security headers and CSP | `next.config.ts` |

### The usual path for each kind of change

**Add a CMS field to existing content**: add the column in `packages/db/src/schema/<file>.ts`, generate a
migration with Drizzle Kit into `packages/db/migrations/`, add the field to the feature's `validators.ts`,
handle it in `actions.ts`, add the input to the feature's editor component, then select it in
`queries.ts` and render it. Six files, in that order.

**Add a new admin screen**: add the page under `src/app/admin/(dashboard)/`, add its entity to the
matrix in `src/lib/auth/rbac.ts`, add a row to `src/components/layout/admin/admin-nav.ts`, and write the reads in
`admin-queries.ts` and the writes in `actions.ts`.

**Change a public page**: the page file under `src/app/(site)/`. If the change needs different
data, change the feature's `queries.ts`, not the page. The public UI is approved and frozen, so
check `CLAUDE.md` before changing how anything looks.

**Change a form**: the field goes in three places: the schema in the feature's `validators.ts`,
the input in the form component, and the insert in the API route. Add a test alongside the
existing ones in `tests/`.

**Change an email**: wording and layout in `src/lib/email/templates.ts`, who receives it in
`src/lib/email/recipients.ts`, delivery itself in `src/lib/email/index.ts`. Any new interpolated
value must go through `esc()`.

**Change image handling**: `src/lib/utils/media-url.ts` for how a URL is built,
`src/lib/integrations/media-storage.ts` and `media-upload.ts` for storage and upload,
`src/app/api/admin/media/` for the upload endpoints, `src/app/media/[...path]/route.ts` for
delivery. Check the CSP in `next.config.ts` if a new host is involved.

**Change database structure**: always schema first, then a generated migration. Never hand-edit a
migration that has already been applied, and never change the database directly. Migrations are
in `packages/db/migrations-d1/`. Production is migrated by hand with `pnpm db:migrate:prod`; there
is no workflow that does it.

---

## 17. Important rules and boundaries

Short list. Each of these can cause a real problem.

**Do not make a public page dynamic without a reason.** Reading cookies or headers on the server,
or setting `force-dynamic`, removes that page from ISR and puts a database query on every request.
This is why office selection is resolved in the browser.

**Do not bypass the database layer.** Every query goes through the `db` client in
`src/lib/database/index.ts` (built on `packages/db/src/client.ts`) and lives in a feature's `queries.ts` or `admin-queries.ts`.

**Do not put business logic in shared UI components.** `src/components/` must not know what a
service or an enquiry is. Pass what it needs as props.

**Do not write permission checks anywhere but `src/lib/auth/rbac.ts`.** Every action calls
`requirePermission()`; every ownership check uses the row from the database, never an id from a
form.

**Do not skip validation.** Every public endpoint and every server action parses its input with a
Zod schema before touching the database.

**Do not render user HTML without sanitising it.** Rich text goes through `sanitize()`
(`src/lib/security/sanitize.ts`) on the way in. Values interpolated into email HTML go through
`esc()` (`src/lib/email/templates.ts`).

**Do not expose server-only secrets to the browser.** Only `NEXT_PUBLIC_`-prefixed variables reach
client code, and that prefix is a decision, not a formality. `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`, `IP_HASH_SALT` and `BETTER_AUTH_SECRET`
must stay server-side.

**Do not change database structure without a migration.** Schema first, generated migration
second, and never hand-edit one that has already run.

**Do not import `src/lib/auth/index.ts` from a page or a server action.** Use
`src/lib/auth/session.ts`. See section 12.

---

## 18. Important gotchas

Non-obvious things that are easy to break.

**The auth import boundary**
What can go wrong: importing `lib/auth/index.ts` outside `api/auth/[...all]`.
Why: it pulls the entire Better Auth server into every route chunk that touches it.
Instead: use `requireActor()` from `src/lib/auth/session.ts`.

**Office selection is client-side on purpose**
What can go wrong: "simplifying" it by reading the `gem_office` cookie in a server component.
Why: every public page becomes dynamic and hits the database on every request.
Instead: leave it in `src/features/offices/components/office.tsx`. The server snapshot is always
"au" so the first client render matches the HTML.

**React `cache()` is not a cache between requests**
What can go wrong: relying on it to keep the database quiet.
Why: it memoises for one render only.
Instead: ISR is what does that. See section 9.

**Event seats are re-counted after insert**
What can go wrong: deleting the re-count in `src/app/api/events/[id]/register/route.ts` as
redundant.
Why: the check before the insert is a read and races with a simultaneous registration.
Instead: leave it. If the insert tipped the event over capacity, the row is deleted and the
registration refused. Test prep solves the same problem differently, with a conditional `UPDATE`
that claims the seat.

**Three tables must stay in one schema module**
What can go wrong: splitting `users`, `offices` and `media_assets` out of `packages/db/src/schema/core.ts`.
Why: they reference each other, and TypeScript cannot infer a table type across a file cycle.
Instead: keep them together. The comment at the top of the file says so.

**A content table stores an image id, not a URL**
What can go wrong: selecting `static_path` directly from a joined `media_assets` row.
Why: that silently ignores uploaded rows, whose path is null, and the image renders blank.
Instead: select `kind`, `staticPath` and `cloudinaryPublicId` together and call `mediaUrl()`.

**Turnstile fails closed in production**
What can go wrong: deploying without `TURNSTILE_SECRET_KEY`.
Why: with no secret in production, `verifyTurnstile()` returns false and every submission is
refused. Locally, it passes.
Instead: make sure the variable is set in the hosting environment.

**`cloudinary_public_id` holds the R2 asset id**
What can go wrong: reading the column name and assuming a Cloudinary file is behind it.
Why: uploads write `kind = "r2"` and put the R2 public id in `cloudinary_public_id`. The name was
kept so the schema did not change.
Instead: treat it as the asset id, and use `mediaUrl()` to get a URL.

**`redirects` has a table but no admin screen**
What can go wrong: looking for the screen because `src/lib/seo/redirects.ts` serves redirects
from the table.
Why: the table and the serving code exist, but there is no page under
`src/app/admin/(dashboard)/`. Rows go in by hand.

---

## 19. Production setup

```text
Cloudflare Worker (OpenNext)
   ↓
The Next.js application
   ↓
D1 (DB)
```

External services:

```text
R2 (MEDIA)    → uploaded originals, media catalog, ISR cache bucket
Images        → resizing on request
Stream        → video processing and playback
Resend        → email
Cloudflare    → Turnstile bot checks
Google Tag Manager → analytics
```

The Worker, its routes (`goodluck.services/*`), and every binding are in `apps/web/wrangler.jsonc`.
Bindings: `DB` (D1), `MEDIA` and `NEXT_INC_CACHE_R2_BUCKET` (R2), `IMAGES`, `STREAM`, `ASSETS`,
`WORKER_SELF_REFERENCE`, and two Durable Objects for the OpenNext cache queue and tag cache.

**Deployment.** Deploys are run by hand, there is no deploy workflow:
`pnpm deploy:cloudflare -- --secrets-file <private worker-secrets.json>`. The script
`apps/web/scripts/cloudflare/deploy.mjs` is pinned to the `goodluck` Worker and its account, and
refuses a secrets file that is missing a runtime value or holds anything extra. Secrets and deploy
detail are in `docs/cloudflare.md`.

**Database.** D1 database `goodluck`. Schema changes are applied BY HAND, not by the deploy and not
by any workflow: run `pnpm db:migrate:prod`. If code needs the new structure, migrate before
deploying the code.

**CI.** `.github/workflows/ci.yml` runs on every pull request: `pnpm db:migrate:dev`, a CI seed
script, typecheck, lint, tests and `pnpm build:cloudflare`. It needs no database secret, because
it uses a local D1 database. `.github/workflows/skills.yml` checks the agent skills.

**Backups.** There is no backup workflow and no schedule. D1 Time Travel is the recovery option.
Retention depends on the account plan. See `docs/cloudflare.md` before touching live data.

**Environment variables.** The runtime takes eight values and one optional one. Production values
go in the private secrets file given to the deploy, never in a file in the repository. Local values
go in `apps/web/.env.local`. `.env.example` is the annotated list. The database and media need no
variable, they use the `DB`, `MEDIA`, `IMAGES` and `STREAM` bindings.

| Variable | Purpose |
| --- | --- |
| `BETTER_AUTH_SECRET` | signs auth material |
| `BETTER_AUTH_URL`, `NEXT_PUBLIC_SITE_URL` | the site's own origin, both required |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | email. The from domain must be verified with Resend. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | the bot check |
| `IP_HASH_SALT` | hashes IPs for rate limiting. Changing it resets rate limits. |
| `NEXT_PUBLIC_GTM_ID` | optional. Analytics container. A `gtm_id` settings row overrides it. |

**Caching in production.** Public pages are ISR at five minutes, plus immediate revalidation when
an admin saves. The stored pages live in an R2 bucket through OpenNext. Static files under `/images` and `/brand` are cached for an hour and then
revalidated, because their names stay the same when the file behind one is replaced and an
immutable header would hide the replacement for a year. The admin, the form endpoints and the
exports are never cached.

**Security headers** are set for every response in `next.config.ts`: a Content Security Policy,
HSTS, `X-Content-Type-Options`, `X-Frame-Options`, a referrer policy and a permissions policy. The
CSP is restrictive. Adding a new script, font, image or API host means editing it, or the browser
blocks the request with no visible error.

**How content reaches production.** Staff edit at `/admin` on the live site and it writes to the
production D1 database. Content does not travel through the repository and a content change
needs no deploy.

**Health check.** `GET /api/health` runs `select 1` and answers 200 or 503. It never returns the
driver's error message.

---

## 20. Development and verification

```bash
pnpm install     # install dependencies. pnpm only, never npm or yarn.
pnpm dev         # start the local development server on :3000
pnpm typecheck   # check every type without building. The fastest useful check.
pnpm lint        # check code style and catch common mistakes
pnpm test        # run the test suite once (Vitest)
pnpm build       # produce the Next.js production build, including prerendered pages
pnpm build:cloudflare    # build the Worker bundle, as CI does
pnpm preview:cloudflare  # run the built Worker locally
pnpm db:migrate:dev      # create or update the local D1 database
```

All of these run from the repository root and delegate to the right package.

The local database is a local D1 database created by `pnpm db:migrate:dev`. Run it before `pnpm dev`
on a fresh checkout. `apps/web/.env.local` holds the other runtime values, copied from
`.env.example`.

**Before considering a change complete**, run `pnpm typecheck`, `pnpm lint` and `pnpm test`. These
are the three CI runs on every pull request, so a failure here is a failure there. `pnpm build` is
slower and is only needed when you have changed something that affects the build itself: route
configuration, `generateStaticParams`, `next.config.ts`.

Tests live in `tests/`, mirroring `src/`. The database tests build a disposable local D1
database from `packages/db/migrations-d1/` for each run (`tests/db/fixture.ts`), so nothing is
set up by hand and nothing touches production. The suite never calls a real external service:
Resend and Turnstile are mocked.

Read `CLAUDE.md` before committing. It covers commit format, comment policy, and what not to
change.

---

## 21. Glossary

**CMS**: content management system. Screens that let staff change website content without
touching source code. Here, everything under `/admin`.

**Server component**: a React component that runs only on the server. It can read the database
directly and its code is never sent to the browser. Most pages here are server components.

**Client component**: a component marked `"use client"`, sent to the browser so it can respond to
clicks and typing. The forms, the FAQ accordion and the animations.

**Server action**: a function marked `"use server"` that a form submits to directly. It runs on
the server. Every admin save goes through one.

**API route**: a URL that returns data rather than a page. The four public forms post to API
routes under `src/app/api/`.

**ISR**: Incremental Static Regeneration. A Next.js mechanism that generates a page once, serves
that copy to everyone, and refreshes it in the background after a set time. Five minutes here.

**Revalidation**: telling Next.js that a stored page is out of date so it will be regenerated.
`revalidatePath("/services")` after an admin saves a service.

**Migration**: a versioned, checked-in change to the database structure, so every copy of the
database can be brought to the same shape.

**RBAC**: role-based access control. Which role may do what to which kind of record.
`src/lib/auth/rbac.ts`.

**Slug**: the URL-safe name of a record. `visa-guidance` in `/services/visa-guidance`.

**D1**: Cloudflare's SQLite database, reached through the `DB` binding.

**R2**: Cloudflare's object storage. Holds uploaded originals, the media catalog and the page cache.

**Binding**: a named connection from the Worker to a Cloudflare resource, declared in
`apps/web/wrangler.jsonc` (`DB`, `MEDIA`, `IMAGES`, `STREAM`).

**Resend**: the service that delivers the site's email.

**Turnstile**: Cloudflare's bot check on the public forms. Usually invisible to the visitor.

**Drizzle**: the library that lets the database schema be written in TypeScript and turns
TypeScript into SQL queries.

**Zod**: the library used to declare what a valid form submission looks like.

**Honeypot**: a hidden form field a real person never fills in. When it comes back filled, the
submission is from a bot.

**Audit log**: the record of who changed what in the admin. The `audit_log` table; there is no
admin screen for it.
