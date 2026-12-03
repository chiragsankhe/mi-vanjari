# MiVanjari – Technical Architecture, Security, Deployment & Project Documentation

**Website:** https://mivanjari.com · **Prepared:** 3 December 2026 (revised after the matrimony lifecycle release) · **Author of the platform:** Chirag Sankhe

> **How this document was produced.** Every statement below was checked against the repository (`D:\mi vanjari`), its configuration files, the live site's HTTP headers and `/api/v1/health` endpoint, and `npm audit` output on 3 December 2026. File paths are given as evidence. Where something could not be verified from the repository (for example Supabase dashboard settings), it says **"Not verifiable from code"**. No secret values appear here.

**Status legend:** ✅ Implemented · 🟡 Partially implemented · 🗓 Planned · ❌ Not implemented · ❔ Not verifiable from code

---

# 1. Executive summary

MiVanjari (मी वंजारी – "I am Vanjari") is a community platform for the Vanjari community of Palghar district, Maharashtra. It combines **matrimony**, **wedding-service listings**, a **business directory**, an **achievers** showcase, **astrology tools** (Rashi, Kundali matching, Panchang, Muhurat), a **community feed**, **live chat** and a **history timeline**, with an **admin panel**.

**Architecture in one sentence.** A React single-page app is built to static files and served by one Node.js/Express server, which exposes a REST API plus a Socket.io chat channel and talks to a PostgreSQL database (hosted on Supabase) through the Prisma ORM; photos live on Cloudinary, login codes are emailed through Brevo, and payments (not yet live) go through Razorpay. The whole thing runs as **one Render web service** behind Cloudflare at `mivanjari.com`.

**Important correction to a common assumption.** MiVanjari does **not** use Supabase Auth, Supabase Storage, Supabase client libraries or Row Level Security. Supabase is used purely as a managed PostgreSQL server. All authentication and authorization are implemented in the Express backend. (Evidence: `backend/package.json` has no `@supabase/*` package; `backend/prisma/schema.prisma` datasource; `docs/DEPLOY.md` §1.)

**Headline findings (details in §9 and the Security Audit report)**

| # | Finding | Severity |
|---|---|---|
| 1 | ~~Privacy page vs locked cards~~ **Fixed 3 Dec 2026**: locked private cards now return first name, age range, city, gotra and the blurred photo, as the Privacy page promises (`privacy.service.js`). | Resolved |
| 2 | Only three static pages exist (Privacy, Safety, Contact). There is **no Terms & Conditions, Cookie, Refund/Cancellation or Listing policy**, and **no consent is recorded at sign-up**. Razorpay onboarding and Indian law expect these before taking money. | High |
| 3 | `npm audit` reports 14 vulnerabilities (13 high) in direct dependencies (nodemailer, prisma, sharp, socket.io-client, zod, react-router-dom) and their transitive packages. Upgrade and re-test. | High |
| 4 | ~~Upload limits~~ **Fixed 3 Dec 2026**: 15 MB per photo, 10 photos per request and per profile, 120-megapixel decompression cap (`upload.js`, `users.service.js`, `storage.js`). Per-user upload rate limiting is still a possible hardening step. | Resolved |
| 5 | No general automated test suite. One integration script covers the new matrimony lifecycle (`backend/scripts/lifecycle-smoke-test.js`, 34 checks). | Medium |
| 6 | Backups are manual (`pg_dump` monthly, per `docs/DEPLOY.md`); no automated or tested restore is evidenced for production. | Medium |
| 7 | Business listings publish immediately (`status` defaults to `APPROVED`) with no pre-moderation. | Low |

**Strengths verified in code:** passwordless email-OTP login with hashed codes and attempt limits; short-lived in-memory access token plus rotating `httpOnly` refresh cookie with reuse detection; separate admin login (email code + bcrypt password, 12-hour session, audit log); Zod input validation; Prisma parameterized queries (no raw SQL except `SELECT 1`); Helmet security headers with a strict CSP; layered rate limits; server-side privacy rules for follow/phone/family contacts; EXIF stripping and blurred copies for photos; Razorpay HMAC signature verification with server-side amount and a re-check against Razorpay.

---

# 2. Project inventory (what exists in the repository)

## 2.1 Folder structure

```
mi vanjari/                         npm workspaces monorepo (package.json: "backend", "frontend")
├── backend/                        Node.js 20+/22, Express 4, ESM
│   ├── prisma/
│   │   ├── schema.prisma           36 models + 17 enums (PostgreSQL)
│   │   ├── migrations/             19 versioned SQL migrations (2026-11-07 → 2026-11-19)
│   │   ├── seed.js                 demo data (dev only; refuses production)
│   │   ├── starter.js              safe production starter content (categories, history, muhurat)
│   │   └── reference-data.js / history-data.js
│   ├── scripts/                    create-db.js, prisma.js wrapper, update-history.js
│   └── src/
│       ├── server.js               HTTP server + Socket.io bootstrap + keep-alive
│       ├── app.js                  Express app: Helmet/CSP, CORS, compression, logging, static site
│       ├── routes.js               /api/v1 route map + /health
│       ├── config/                 env.js (Zod-validated env), load-env.js
│       ├── lib/                    prisma, jwt, logger (pino), mailer (Brevo/SMTP), razorpay, storage (sharp+Cloudinary)
│       ├── middleware/             auth, privacy, membership, rateLimit, upload, validate, error
│       ├── modules/<feature>/      auth, users, matrimonial, follow, chat, notifications, services,
│       │                           business, achievers, astrology, community, history, payments, admin
│       ├── services/               otp, audit, membership, notification, privacy, settings, sample-content,
│       │                           astrology/ (engine, chart, panchang, tables, places, lookup, interpret, daily)
│       └── sockets/                Socket.io (auth, rooms, typing, read receipts, presence)
├── frontend/                       React 18 + Vite 6 + Tailwind CSS v4
│   ├── index.html, vite.config.js, public/ (images, robots.txt, sitemap.xml)
│   └── src/
│       ├── App.jsx, main.jsx       routes (lazy-loaded), guards, error boundary
│       ├── pages/                  achievers, admin, astrology, auth, business, chat, community,
│       │                           matrimonial, misc (legal/info), profile, services, Home
│       ├── components/             ui kit, layout, auth modal, profile forms, membership/paywall, chat, astrology, history film
│       ├── store/ (Zustand)        auth.js (session), ui.js (language, login dialog)
│       ├── lib/                    api.js (axios + refresh), socket.js, queryClient.js, image.js …
│       └── i18n/                   Marathi + English strings
├── docs/                           DEPLOY.md, DEPLOY-VERCEL-RAILWAY.md, launch banners, payment previews, OCI report
├── deploy/oci/                     Oracle Cloud scripts (migration abandoned — not in use)
├── render.yaml                     Render Blueprint (the production deployment)
├── railway.json, vercel.json       alternative deployment configs (not in use)
└── backups/                        local DB dump + uploads copy (git-ignored; contains personal data)
```

## 2.2 Counts (verified)

| Item | Value | Evidence |
|---|---|---|
| Tracked files | 257 | `git ls-files` |
| Commits | 63 (first 10 Nov 2026) | `git log` |
| DB models / enums | 36 / 17 | `schema.prisma` |
| Migrations | 19 | `backend/prisma/migrations/` |
| API modules | 16 (+ `/health`) | `backend/src/routes.js` |
| Automated tests | **1 integration script** (lifecycle, 34 checks); no general suite | `backend/scripts/lifecycle-smoke-test.js`; no test script in any `package.json` |

---

# 3. Business overview

| Aspect | Description |
|---|---|
| **Objective** | One trusted, privacy-first online home for the Vanjari samaj spread across cities, states and countries. |
| **Problem solved** | Matrimonial search inside the community is scattered across WhatsApp groups; community businesses and wedding vendors are hard to find; elders' history and youth achievements are not documented. |
| **Target audience** | Vanjari families (grooms, brides, parents), community business owners, wedding service providers (photographers, caterers, halls, pandits, etc.), students/professionals. |
| **Main users** | Member (USER), Moderator (MODERATOR), Admin (ADMIN) — `Role` enum in the schema. |
| **Business model** | Matrimony membership **₹501 per year** (fee, validity and start date editable in Admin → Settings; default start 1 Jan 2027 per README). Other modules are free. Razorpay charges ~2% per payment (`docs/DEPLOY.md`). |
| **Current status** | Live at https://mivanjari.com (health check returned `ok:true, db:true` on 3 Dec 2026). **Razorpay live keys are pending** — until they are set, production refuses payments (`payments.service.js` `providerMode()` → `off`). |
| **Future scope** | See §14. |

---

# 4. Modules — purpose, flow, implementation, status

Every module follows the same technical pattern: React page → axios call (`frontend/src/lib/api.js`) → Express route (`backend/src/modules/<x>/<x>.routes.js`) → Zod validation (`middleware/validate.js`) → Prisma query → JSON response → TanStack Query cache → UI.

## 4.1 Matrimony module — ✅ Implemented

| Capability | Status | Evidence |
|---|---|---|
| Registration & login (email code, Google, SMS optional) | ✅ | `modules/auth/*`, `AuthModal.jsx` |
| Profile creation (3-step onboarding) | ✅ | `pages/auth/Onboarding.jsx`, `users.routes.js` `POST /users/me/profile` |
| Personal, education, occupation, family, lifestyle, astrology fields | ✅ | `Profile` model (≈90 fields), `profile/ProfileForm.jsx` |
| Family contacts (call-the-family model) | ✅ | `FamilyContact` model, `FamilyContactsSection.jsx` |
| Partner preferences (age, education, location, occupation) | ✅ | `Profile.pref*` fields |
| Browse, search, filters, infinite scroll | ✅ | `GET /matrimonial/browse`, `pages/matrimonial/Browse.jsx` |
| Match % (preferences + Ashtakoota guna) | ✅ | `matrimonial.service.js`, `services/astrology/*` |
| Interest / request | ✅ | Implemented as **Follow request** (accept / decline / block): `modules/follow/*` |
| Shortlist, "who viewed me" | ✅ (membership-gated) | `/matrimonial/shortlist`, `/viewers` |
| Chat between connected members | ✅ | `modules/chat`, `sockets/index.js` |
| Profile approval / moderation | 🟡 | Admin can verify, ban, edit; profiles are **not** held for approval before going live. `isVerified` badge exists. |
| Marriage success stories → **Wedding Stories** | ✅ | See §4.1a: automatic private story after a mutual match, consent, admin approval, carousel (`modules/stories`, `components/stories/*`) |
| "We Found Our Match" mutual confirmation and profile lifecycle | ✅ | See §4.1a (`modules/match`, `services/lifecycle.service.js`) |
| Paid annual membership (₹501) | 🟡 | Code complete; live Razorpay keys pending |

**Privacy rules (single source of truth: `services/privacy.service.js`)**: blocked → invisible; PUBLIC account → full profile; PRIVATE → locked card until follow accepted; phone and family numbers shown only to owner-approved connections (`ownerApproved()`), otherwise masked.

## 4.1a Matrimony lifecycle and Wedding Stories — ✅ Implemented (3 Dec 2026, live)

**Purpose.** Lets two members confirm "We Found Our Match ❤️", takes both out of matchmaking without touching their accounts, and turns the match into a standard, consent-based Wedding Story that an admin approves before it appears in the Matrimony hero carousel.

**Lifecycle statuses** (`Profile.matrimonyStatus`, separate from the account and from `isActive`): `ACTIVE`, `MATCH_CONFIRMATION_PENDING` (shown to the user while a request is open; never stored, and it hides nobody), `MATCHED`, `ENGAGED`, `MARRIED`, `PAUSED`, `INACTIVE`. Members may only move among ACTIVE / PAUSED / INACTIVE; the couple may move MATCHED → ENGAGED → MARRIED; every other change needs an admin correction.

| Capability | Status | Evidence |
|---|---|---|
| Send / accept / reject / withdraw a match confirmation; works from either side | ✅ | `modules/match/match.service.js`, `match.routes.js` |
| Independent confirmation: the sender cannot confirm for the receiver; checks self-match, duplicates, conflicting pending requests, existing matches, deleted/banned/demo profiles, bride+groom genders, blocked users, private profiles need an accepted connection | ✅ | `createRequest`, `respond` |
| One database transaction on acceptance: claim request, lock both profiles, verify both are still ACTIVE, create `MatchRelationship`, set both to MATCHED, cancel other pending match requests and interest (follow) requests, create the private `WeddingStory` with two consent rows, write audit rows. Any failure rolls everything back; two simultaneous accepts: exactly one wins | ✅ | `accept()`; tested |
| Notifications after the commit (in-app); a failed notification never rolls back data | ✅ | `notifyAfterCommit` |
| Matched/engaged/married/paused/inactive profiles removed from search, showcase, shortlist; new follow (interest) requests, family-contact requests, shortlisting and Kundali checks refused on the server | ✅ | `lifecycle.service.js` `assertMatchmakingAllowed`, `matrimonial.service.js`, `follow.service.js` |
| Old profile links show "❤️ Already Found Their Perfect Match!" and no details | ✅ | `matrimonial.service.js` `detail()`, `ProfileDetail.jsx` |
| Existing conversations, accepted connections and messages preserved; login and all other modules unaffected | ✅ | no deletes; tested |
| Automatic private Wedding Story using existing profile photos by reference (no copies); optional extra photos (max 8) | ✅ | `stories.service.js`; `WeddingStoryPhoto` |
| Separate consent per member (status, timestamp, version, revocation time); one consent cannot publish; editing re-asks the partner; revoking takes the story down | ✅ | `WeddingStoryConsent`, `setConsent` |
| Admin approval required; approve / reject (note) / unpublish (note) | ✅ | `admin/lifecycle.routes.js` |
| One standard story page and one reusable Three.js scene (heart and petals; lazy-loaded; respects reduced-motion; static fallback without WebGL) | ✅ | `components/stories/WeddingStory.jsx`, `StoryScene.jsx` |
| Public carousel on Matrimony page and Home (only PUBLISHED stories with every consent GRANTED; paged; empty state) | ✅ | `StoriesCarousel.jsx`; double-checked in `PUBLIC_WHERE` |
| Couple dashboard card: status, incoming/outgoing requests, partner, engaged/married updates, correction request, pause/resume | ✅ | `MatchPanel.jsx`, `MyStory.jsx` |
| Admin "Matrimony lifecycle" tab: profiles by status, requests, couples, stories, corrections, history; audited reversal and stage correction (reason required, both members notified) | ✅ | `AdminLifecycle.jsx`, `lifecycle.routes.js` |
| Audit trail: actor, role, action, previous/new status, reason, profile and user ids, time | ✅ | `LifecycleAudit`, `recordLifecycle()` |
| Automated end-to-end test of the above (34 checks) | ✅ | `backend/scripts/lifecycle-smoke-test.js` |
| Admin screens and the consent/edit screens clicked through in a browser | 🟡 | verified: match request, accept, dashboard, private story preview, old-link notice, public story and carousel; admin approval screens not yet exercised in a browser |
| Rollback | 🟡 | manual SQL provided at the end of migration `20261203090006_matrimony_lifecycle_wedding_stories` |

**Design decisions to know.** A pending request does not hide either profile. A rejected request changes nothing. Notifications use the existing in-app system (no email). "Interest request" is the existing Follow request; "contact request" is the existing family-contact request. The closed follow requests have no reason column, so the reason is stored in the lifecycle audit and the notification text. Sending a match confirmation needs an active matrimony membership; answering one does not.

## 4.2 Wedding services / vendor directory — ✅ Implemented

Models: `ServiceCategory`, `ServiceSubcategory`, `ServiceProvider`, `ServicePackage` (provider-managed packages with photos, includes, duration, price), `ServiceReview` (1–5 stars, one per user), `Package` (admin-curated combo packages). Providers register through `ServiceForm.jsx` → `POST /services`; listings start as `PENDING` and go live after admin approval (`ListingStatus`). Customers can search by category, message the owner via enquiry chat, and review. Providers may suggest new categories (hidden until admin approves — `isApproved`).

## 4.3 Business showcase — ✅ Implemented (🟡 moderation)

`Business` model (name, category, description, phone + extra phones with contact names, WhatsApp, website, location, Google Maps link, photos). Search by category/location. **Listings are `APPROVED` immediately** (`business.routes.js`) — no pre-approval; admins can edit/remove and users can report.

## 4.4 Achievers — ✅ Implemented

`Achievement` (ACADEMIC | PROFESSIONAL; photo, grade/percentage/year or role/company). Submitted by members, shown after admin verification (`isVerified`), notification on approval.

## 4.5 Rashi / Kundali / Panchang / Muhurat — ✅ Implemented, **no external astrology API**

Calculated locally by `astronomy-engine` plus an in-repo engine: Moon sign (Chandra Rashi) with Lahiri ayanamsa, Nakshatra, Lagna, Ashtakoota 36-guna matching, daily Panchang, Muhurat dates (admin-maintained, seeded dates are **indicative**). Birthplace → coordinates uses a curated list (`services/astrology/places.js`) and falls back to the free **Open-Meteo Geocoding API** (`lookup.js`) with no key. Limitation: unknown places fall back to Palghar coordinates, which shifts Lagna slightly far from Palghar; results are not a substitute for a pandit's reading.

## 4.6 Community, history film, notifications — ✅ Implemented

Community updates (posts, likes, reports), member directory (phone shown only if member opts in via `phoneInDirectory`), history timeline (admin-managed images and videos ≤ 300 MB), animated history film drawn in the browser (`components/history/film/*`), live and stored notifications.

## 4.7 Admin panel — ✅ Implemented

`/admin/login` (email code + admin password). Pages: dashboard stats, Members (search, verify, ban, change role, grant/revoke membership, reset admin password, delete account), Payments (list, totals, CSV export, refunds), Settings (fee, validity, start date, sample content), Security (blocked attempts, admin logins, full audit log), plus moderation of services, achievements, reports, history, muhurat and packages (`modules/admin/*`, `pages/admin/*`). Moderators get moderation routes only (`requireRole('ADMIN','MODERATOR')`).

---

# 5. Technology stack (verified from `package.json` files)

| Technology | Version | What / why | Where used | Limitations |
|---|---|---|---|---|
| **React** | 18.3 | UI library; component model, fast updates | `frontend/src` | Client-rendered: SEO relies on `index.html` meta + `sitemap.xml` |
| **Vite** | 6.4 | Dev server and production bundler (code-splitting) | `frontend/vite.config.js` | Build step needed on every deploy |
| **Tailwind CSS** | 4.1 | Utility-first styling, design tokens in `index.css` | whole UI | — |
| **React Router** | 6.30 | Client-side routing | `App.jsx` | has `npm audit` advisory |
| **TanStack Query** | 5.90 | Server-state cache, infinite lists | `lib/queryClient.js`, pages | — |
| **Zustand** | 5 | Small global state (session, UI) | `store/*` | — |
| **React Hook Form + Zod** | 7.63 / 3.25 | Forms and validation | profile/listing forms | Zod has an advisory (memory on oversized input) |
| **Axios** | 1.12 | HTTP client with refresh-token interceptor | `lib/api.js` | — |
| **Motion** | 12 | Animations | UI | — |
| **Socket.io (client+server)** | 4.8 | Real-time chat over WebSocket | `sockets/*`, `lib/socket.js` | Single instance only (in-memory rooms) |
| **Node.js** | ≥ 20 (Render uses 22) | Server runtime | backend | — |
| **Express** | 4.22 | HTTP framework | `backend/src/app.js` | — |
| **Prisma ORM** | 6.19.3 | Typed DB access, migrations | `lib/prisma.js`, `prisma/` | advisory via transitive packages |
| **PostgreSQL** | via Supabase (version not verifiable from code; local dev PG 18) | Relational database | — | Free tier 500 MB |
| **jsonwebtoken** | 9 | Access tokens (HS256, 15 min) | `lib/jwt.js` | — |
| **bcryptjs** | 3 | Hash OTP codes (cost 8) and admin passwords (cost 12) | `auth.service.js`, `otp.service.js` | Pure-JS, slower than native |
| **Helmet** | 8 | Security headers + CSP | `app.js` | — |
| **express-rate-limit** | 7.5 | Rate limits (memory store) | `middleware/rateLimit.js` | Resets on restart; single instance |
| **cors, cookie-parser, compression** | — | CORS allow-list, cookies, gzip | `app.js` | — |
| **Multer** | 2 | Multipart uploads to temp disk | `middleware/upload.js` | — |
| **sharp** | 0.34 | Re-encode to WebP ≤1400 px, strip EXIF, make blur copy | `lib/storage.js` | has advisory; native binary |
| **Cloudinary SDK** | 2.11 | Image/video hosting + CDN | `lib/storage.js` | free 25 credits/month |
| **Nodemailer / Brevo HTTP API** | 6.10 | Email (Brevo preferred, SMTP fallback) | `lib/mailer.js` | nodemailer has advisory |
| **Pino / pino-http** | 9 / 10 | Structured logs (headers and tokens excluded) | `lib/logger.js`, `app.js` | — |
| **astronomy-engine** | 2.1.19 | Planetary positions for Rashi/Kundali | `services/astrology/*` | — |
| **Zod** | 3.25 | Request and env validation | `middleware/validate.js`, `config/env.js` | — |
| **html-to-image** | 1.11 | Shareable cards/downloads in browser | `ShareCards.jsx` | — |

**Not used (verified absent):** TypeScript, Supabase client/Auth/Storage, Redis, a job queue, GraphQL, SMS (code exists but disabled without MSG91 keys), Google Maps API (only plain Maps links/embeds).

---

# 6. Architecture

## 6.1 Overall system

```mermaid
flowchart TB
  U[Visitor / Member<br/>browser or phone] -->|HTTPS| CF[Cloudflare edge<br/>TLS + DNS]
  subgraph RS[Render web service - Node 22, Singapore]
    S[Express app<br/>static React build + /api/v1 + /socket.io]
  end
  CF --> S
  S -->|Prisma over TLS<br/>pooled :6543| DB[(Supabase PostgreSQL<br/>Singapore)]
  S -->|HTTPS API| CLD[Cloudinary<br/>photos and videos]
  S -->|HTTPS API| BRV[Brevo<br/>login-code email]
  S -->|HTTPS API + webhook| RZP[Razorpay<br/>payments]
  S -->|HTTPS| GG[Google tokeninfo<br/>optional sign-in]
  S -->|HTTPS| OM[Open-Meteo geocoder<br/>birthplace search]
  UR[UptimeRobot] -->|GET /api/v1/health every 5 min| S
```

## 6.2 Frontend architecture ✅

- **SPA** built by Vite into `frontend/dist`; every page is lazy-loaded (`App.jsx`); manual chunks for react, data libs and motion.
- **Routing/guards:** React Router; `AdminGate` for admin pages; paywall component for membership-locked features.
- **State:** TanStack Query for server data; Zustand for session. **The access token is kept in memory only**, never in `localStorage` (`store/auth.js`). `localStorage` holds only language preference and a pending-login hint (email/redirect).
- **API layer:** `lib/api.js` axios instance with `withCredentials`, `Authorization: Bearer` header from memory, and a single de-duplicated refresh call on `401`.
- **Forms:** React Hook Form + Zod; server messages surfaced by `lib/formErrors.js`.
- **Images:** compressed in the browser before upload (`lib/image.js`), uploaded in batches of 4, shown whole (`FitImage`, `AutoImage`).
- **i18n:** Marathi/English (`i18n/strings.js`). **Responsive:** mobile-first, bottom navigation on phones.
- **Real-time:** `lib/socket.js` connects with the access token.

## 6.3 Backend architecture ✅

A single Express app (`app.js`) with this middleware order: trust-proxy → Helmet/CSP → CORS → gzip → **Razorpay webhook (raw body)** → JSON parser (1 MB) → cookies → temp-upload cleanup → pino logging → `/uploads` static → `/api/v1` (global rate limit + routes) → built website + SPA fallback → 404 → error handler.

Each feature module has `routes.js` (+ service/schema). Controllers are thin; business logic sits in `*.service.js`. Errors are `ApiError` objects converted to `{ error: { code, message } }` by `middleware/error.js` (production hides internals). Config is validated at start-up by Zod (`config/env.js`); in production the server **refuses to start** without email, Cloudinary and sender configuration.

## 6.4 Database architecture ✅

PostgreSQL, accessed only through Prisma. Pooled connection (`DATABASE_URL`, port 6543, pgbouncer) for the app; direct connection (`DIRECT_URL`, 5432) for migrations. IDs are CUID strings. Cascading deletes remove a user's data when the account is deleted; `Payment.userId` becomes `NULL` instead (financial records are kept).

### Table inventory (36 models)

| Group | Tables | Key constraints / indexes |
|---|---|---|
| Identity | `User`, `OtpCode`, `RefreshToken` | `User.phone` and `User.email` unique; `RefreshToken.tokenHash` unique, indexed by user and family; `OtpCode` index (identifier, createdAt) |
| Profile | `Profile`, `FamilyContact`, `ProfilePhoto`, `ProfileView`, `Shortlist` | `Profile.userId` unique 1-1; indexes on (isMatrimonial,isActive,gender), city, fullName; `ProfileView` and `Shortlist` unique pairs |
| Social | `Follow`, `Report` | `Follow` unique (sender,receiver), indexes on status; `Report` index (status,createdAt) |
| Chat | `Conversation`, `Message` | `Conversation` unique (participant1,participant2), participant1 is always the smaller id; message index (conversation, createdAt) |
| Services | `ServiceCategory`, `ServiceSubcategory`, `ServiceProvider`, `ServicePackage`, `Package`, `ServiceReview` | unique slug/key (prevents duplicate categories), `ServiceReview` unique (provider,user) |
| Business / Achievers | `Business`, `Achievement` | indexes on category/location and type/verified/year |
| Community | `Post`, `PostLike`, `HistoryEntry` | `PostLike` composite PK (post,user) |
| Astrology | `RashiRecord`, `MuhuratDate` | `MuhuratDate` unique (date,type) |
| Matrimony lifecycle | `MatchRequest`, `MatchRelationship`, `WeddingStory`, `WeddingStoryPhoto`, `WeddingStoryConsent`, `LifecycleAudit` (+ `Profile.matrimonyStatus`) | partial unique indexes: one pending request per sender and per pair; one open match per bride and per groom; `WeddingStoryConsent` unique (story,user); append-only audit |
| Notifications | `Notification` | index (user,isRead,createdAt) |
| Money / admin | `Payment`, `Membership`, `AppSetting`, `AuditLog` | `Payment.receipt/orderId/paymentId` unique (blocks replays); indexes on status/time |

Full ER diagram: see the **Architecture Diagrams** file (diagram 9).

**CRUD in practice:** *Insert* — `prisma.<model>.create` after Zod validation. *Fetch* — `findMany` with `select`/`include`, pagination via `paginate()` (`utils/http.js`) and infinite scroll on the client. *Update* — `update` scoped by `userId` from the verified token (users can only edit their own rows). *Delete* — hard delete with cascades; photos removed from Cloudinary best-effort (`deleteAccount()` in `users.service.js`).

## 6.5 Complete request flow — example: *a member creates a matrimony profile*

1. Member completes the 3-step form (`Onboarding.jsx`, React Hook Form + Zod, client-side checks).
2. Browser sends `POST /api/v1/users/me/profile` with JSON and `Authorization: Bearer <access token>` (`lib/api.js`).
3. Cloudflare → Render → Express: Helmet, CORS, global rate limiter (1000 req / 15 min / IP).
4. `requireAuth` verifies the JWT, loads the user (rejects banned users), stamps `lastActiveAt`.
5. `validate({ body: profileSchema })` re-validates **on the server** (client checks are never trusted); unknown fields are stripped.
6. `users.createProfile()` runs business rules (e.g. `assertMatrimonyReady` when `isMatrimonial`) and `prisma.profile.create` — parameterized SQL over TLS to Supabase.
7. Photos: `POST /users/me/photos` → Multer to temp disk → sharp strips EXIF, resizes ≤1400 px WebP, creates a 48 px blurred copy → both uploaded to Cloudinary → URLs and `storageKey` saved in `ProfilePhoto`.
8. Response returns the session user; TanStack Query refreshes caches; profile appears in the UI.
9. **Display later:** another member opens `GET /matrimonial/:userId` → `privacyGate` resolves follow/block relationship → `toProfileDetail()` decides what fields are returned (locked vs full, masked vs visible phone). The server never sends data the viewer may not see.

---

# 7. API inventory

Summarised here; full per-endpoint tables are in **MiVanjari_API_Documentation**.

## 7.1 Internal REST API (`/api/v1`, JSON, ✅)

| Module | Representative endpoints | Auth |
|---|---|---|
| Health | `GET /health` (DB ping) | none |
| Auth | `POST /auth/send-otp`, `/verify-otp`, `/google`, `/refresh`, `/logout`, `/logout-all`, `/admin/send-otp`, `/admin/login`, `GET /auth/config` | public / cookie |
| Users | `GET/PUT /users/me`, `POST /users/me/profile`, photos CRUD, `DELETE /users/me` | Bearer |
| Matrimonial | `GET /matrimonial/browse`, `/featured`, `/:userId`, shortlist, viewers, kundali, request-family-contact | Bearer (+ membership for most) |
| Match | `GET /match/me`, `/match/with/:userId`, `POST /match/requests`, `/requests/:id/accept|reject|cancel`, `PUT /match/status`, `/match/stage`, `POST /match/correction` | Bearer + Profile |
| Stories | `GET /stories/published`, `/published/:id` (public); `GET/PUT /stories/mine`, `PUT /mine/consent`, photos | public / Bearer |
| Follow | requests, accept/decline, block/unblock, followers/following | Bearer |
| Chat | conversations, open, messages, read (+ Socket.io events) | Bearer |
| Services / Business / Achievers / Community / History / Notifications / Astrology | list, detail, create, update, delete, reports, rashi/kundali/panchang/muhurat | mixed (public reads, Bearer writes) |
| Payments | `POST /payments/order`, `/verify`, `/fail`, `GET /mine`, `POST /payments/webhook` | Bearer / HMAC |
| Admin | `/admin/*`, `/admin/manage/*` | Bearer + admin session |

## 7.2 External services

| Service | Provider | Purpose | Cost | Key needed | Evidence | Status |
|---|---|---|---|---|---|---|
| Managed PostgreSQL | Supabase | database | Free tier (500 MB per `docs/DEPLOY.md`) | connection string | `schema.prisma` | ✅ |
| Image/video hosting + CDN | Cloudinary | photos & videos | Free tier 25 credits/month | key + secret | `lib/storage.js` | ✅ |
| Transactional email | Brevo | login codes, admin alerts | Free 300 emails/day | API key | `lib/mailer.js` | ✅ |
| Payments | Razorpay | ₹501 membership | No monthly fee; ~2% per transaction | key id/secret/webhook secret | `lib/razorpay.js` | 🟡 keys pending |
| Google Sign-In | Google | "Continue with Google" (`oauth2.googleapis.com/tokeninfo`) | Free | public Client ID | `auth.service.js` | 🟡 optional, switches on when `GOOGLE_CLIENT_ID` set |
| SMS OTP | MSG91 | login by mobile | Paid per SMS (~₹0.2–0.25) | auth key + DLT template | `otp.service.js` | 🟡 code present, disabled |
| Geocoding | Open-Meteo | birthplace search fallback | Free, no key (fair-use limits apply) | none | `astrology/lookup.js` | ✅ |
| Fonts | Google Fonts | typography | Free | none | CSP, `index.html` | ✅ |
| Sample photos / avatars | Unsplash, DiceBear | only for admin "sample content" | Free | none | `services/sample-content.js` | ✅ optional |
| Uptime keep-alive | UptimeRobot | pings `/health` | Free | account | `docs/DEPLOY.md` §7 | ❔ external, not in code |
| Maps | Google Maps **links/embeds only** | location display | Free (no API key) | none | `LocationCard.jsx`, CSP frame-src | ✅ |

**Not used:** any paid or free astrology API, any SMS gateway in production, Google Maps JavaScript/Places API, Supabase APIs.

### Free-tier guide

| Service | Genuinely free? | Limit that matters | After the limit | Alternatives (suggestions only — **not integrated**) |
|---|---|---|---|---|
| Render free web service | Free tier | 512 MB RAM, 0.1 CPU, sleeps after 15 min idle (mitigated by UptimeRobot and an in-app self-ping) | Slow cold starts; upgrade to Starter (~$7/mo) | Railway, Fly.io, a VPS |
| Supabase free DB | Free tier | 500 MB; project can pause when inactive (mitigated by `/health` DB query) | Writes fail when full; upgrade to Pro | Neon, self-hosted PostgreSQL |
| Cloudinary | Free tier | 25 credits/month | Uploads/delivery throttled until upgrade | Cloudflare R2, S3 |
| Brevo | Free tier | 300 emails/day (each login = 1 email) | Login codes stop after the daily quota | AWS SES, Resend |
| Open-Meteo | Free for non-commercial use | fair-use rate limits | Fallback to built-in place list | Nominatim, paid geocoder |
| Razorpay | No setup fee | ~2% per payment | n/a | Cashfree, PayU |

> ⚠ Open-Meteo's free API is licensed for **non-commercial** use. MiVanjari charges a membership fee, so the client should confirm licensing or switch to a commercial geocoder if the fallback is used heavily. (Licence terms are the provider's; verify on their site before relying on this.)

---

# 8. Security — implemented controls (verified)

| Area | Implemented control | Evidence |
|---|---|---|
| Login | Passwordless 6-digit code (crypto-random), stored as bcrypt hash, expires in ≥10 min, max 5 wrong attempts, previous codes invalidated | `services/otp.service.js` |
| Rate limits | Send-code: 5/hour per email, 20/hour per IP; verify: 30/15 min; writes 60/min; places 60/min; admin login 10/15 min; global 1000/15 min | `middleware/rateLimit.js` |
| Session | 15-min HS256 JWT in memory; 30-day opaque refresh token in `httpOnly`, `Secure` (prod), `SameSite=Lax`, path-scoped cookie; only an HMAC-SHA256 hash stored; rotation + reuse detection kills the token family; 20 s grace for multi-tab; logout and logout-all | `lib/jwt.js`, `auth.service.js`, `auth.routes.js` |
| Admin | Email must be in `ADMIN_EMAILS` or staff; code + bcrypt(12) password (≥10 chars, letter+digit); 12 h session; alert email on each login; blocked attempts logged; non-staff hitting `/admin` are logged; moderators lack admin routes | `auth.service.js`, `admin.guard.js` |
| Authorization | `requireAuth`, `requireRole`, `requireProfile`, `requireMatrimonyAccess`, `privacyGate`; ownership via `userId` from token; banned users rejected on every request and socket connect | `middleware/*`, `sockets/index.js` |
| Input | Zod schemas on body/query/params; 1 MB JSON limit; Prisma (no string-built SQL) | `middleware/validate.js`, grep for raw SQL |
| Headers | Helmet; CSP (`default-src 'self'`, scripts only self + Razorpay + Google), HSTS, nosniff, `frame-ancestors 'self'`, `x-powered-by` off — confirmed on the live site | `app.js`, live `curl -I` |
| XSS | React escapes output; no `dangerouslySetInnerHTML` found; rich About text is rendered through `RichText.jsx` components | grep |
| CORS | allow-list from `CORS_ORIGIN` + own origin; credentials enabled | `app.js`, `config/env.js` |
| Uploads | sharp re-encodes (strips EXIF/GPS, kills embedded payloads); random file names; temp files deleted after request | `lib/storage.js`, `upload.js` |
| Payments | Server sets amount; HMAC checkout signature; re-fetch from Razorpay; conditional update inside a transaction makes double-credit impossible; webhook signature verified; unique receipt/order/payment IDs | `payments.service.js`, `lib/razorpay.js` |
| Audit | Admin mutations and security events written to `AuditLog` (secrets omitted) | `audit.service.js` |
| Logging | pino with headers/cookies excluded | `app.js` |
| TLS | HTTPS + HSTS via Cloudflare/Render | live headers |

**Not security controls (do not present as such):** screenshot/copy deterrence (README says itself it only discourages); HTTPS alone; Supabase hosting alone.

*(Full risk table: see Security Audit report.)*

---

# 9. Security audit summary

| # | Area | Finding | Risk | Recommended fix |
|---|---|---|---|---|
| 1 | Privacy | ✅ **Resolved 3 Dec 2026** — locked private card now shows first name, age range, city, gotra and blurred photo (`toProfileCard`) | ~~High~~ Closed | Keep a regression test on the locked payload |
| 2 | Legal | No Terms, Cookie, Refund, Listing policy; no stored consent | **High** | Draft with a lawyer; add `termsVersion/acceptedAt` to `User`; checkbox at sign-up |
| 3 | Dependencies | `npm audit`: 14 advisories (13 high) — nodemailer, prisma, sharp, socket.io-client, zod, react-router-dom, ws/engine.io | **High** | `npm audit`, upgrade in a branch, run smoke tests, redeploy |
| 4 | Uploads | ✅ **Resolved 3 Dec 2026** — 15 MB per file, 10 files per request, 10 photos per profile, 120 MP pixel cap. MIME is still client-declared, but sharp re-encodes every file (non-images fail) | ~~Medium~~ Closed | Optional: per-user upload rate limit |
| 5 | Testing | No automated tests | **Medium** | Add API tests for auth, privacy gate, payments |
| 6 | Backup | Manual `pg_dump` only; restore never evidenced for production; local `backups/` folder holds a real dump | **Medium** | Schedule weekly dump to encrypted storage; run a restore drill; confirm Supabase plan backups |
| 7 | Rate limits | Memory store; resets on deploy; single process only | **Low** | Acceptable now; use Redis store before scaling out |
| 8 | Moderation | Business listings auto-approved | **Low** | Add `PENDING` default or report-driven takedown SLA |
| 9 | Enumeration | `/auth/send-otp` reveals "suspended" for banned emails | **Low** | Return generic response |
| 10 | Secrets in repo | Admin email and Cloudinary cloud name are in `render.yaml` / docs (not secrets, but identifying) | **Informational** | Keep repo private; confirm `.env` never committed (it is git-ignored) |
| 11 | Database | Supabase RLS and Data API state ❔ not verifiable from code (docs say Data API off); app connects with a privileged role | **Informational** | Keep Data API off; enable RLS as defence in depth |
| 12 | Keep-alive | Reliance on free tiers + external pinger | **Informational** | Move to paid Render Starter before marketing push |

---

# 10. Deployment — how MiVanjari goes live

## 10.1 Domain and DNS

A **domain** is the human name (`mivanjari.com`) that DNS translates to a server address. Registrar: **Hostinger** (`docs/DEPLOY.md`). Records: an **A** record for `@` pointing at the IP Render shows; a **CNAME** for `www` pointing at `mi-vanjari.onrender.com`. DNS changes take 10–60 minutes (propagation). HTTPS certificates are issued automatically; the live response shows `Server: cloudflare`, so traffic passes through Cloudflare's edge before reaching Render. ❔ Whether Cloudflare is configured by the owner or by Render's infrastructure is not determinable from code.

## 10.2 Hosting map

| Layer | Provider | Evidence |
|---|---|---|
| Frontend + Backend + chat | **Render** free web service, Singapore, Node 22, auto-deploy from GitHub `chiragsankhe/mi-vanjari` | `render.yaml` |
| Database | **Supabase** PostgreSQL, Singapore | `docs/DEPLOY.md` |
| Images/videos | **Cloudinary** | `lib/storage.js` |
| Email | **Brevo** | `lib/mailer.js` |
| Monitoring | **UptimeRobot** (5-minute ping) | `docs/DEPLOY.md` |

Alternatives prepared but **not in use**: Vercel + Railway (`vercel.json`, `railway.json`) and Oracle Cloud (`deploy/oci/`, migration abandoned).

## 10.3 Production flow

```mermaid
flowchart TB
  D[Developer<br/>local PC] -->|npm run dev| L[Local test<br/>Vite :5173 + API :4000]
  L -->|git push| G[GitHub repo]
  G -->|webhook autoDeploy| B[Render build<br/>npm ci, vite build,<br/>prisma generate + migrate deploy,<br/>db:starter]
  B --> S[Render starts<br/>npm start -w backend]
  S --> H{Health check<br/>/api/v1/health}
  H -->|OK| LIVE[Live site]
  DNS[Hostinger DNS<br/>A + CNAME] --> CF[Cloudflare + TLS] --> LIVE
```

## 10.4 Commands (verified in `package.json` / `render.yaml`)

| Purpose | Command |
|---|---|
| Install | `npm install` (local) · `npm ci --include=dev` (Render) |
| Local run | `npm run dev` (API :4000 + web :5173) |
| Local database | `npm run db:setup` (creates DB, migrates, seeds demo data — **never on production**) |
| Build site | `npm run build` |
| Production DB steps | `npm run db:generate -w backend` → `npm run db:deploy -w backend` (migrate deploy) → `npm run db:starter -w backend` |
| Start | `npm start -w backend` |
| Health | `https://mivanjari.com/api/v1/health` → `{"ok":true,"db":true,…}` |

**Environment variables** (names only; values live in the Render dashboard — `render.yaml`): `NODE_ENV`, `DATABASE_URL`, `DIRECT_URL`, `PUBLIC_API_URL`, `CORS_ORIGIN`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (Render generates), `COOKIE_SAMESITE`, `TRUST_PROXY=3`, `ADMIN_EMAILS`, `BREVO_API_KEY`, `MAIL_FROM`, `GOOGLE_CLIENT_ID`, `MSG91_*`, `CLOUDINARY_*`, `RAZORPAY_*`.

## 10.5 After deployment

| Task | How |
|---|---|
| Publish an update | `git add . && git commit -m "…" && git push` → Render rebuilds (~5 min) |
| Database change | edit `schema.prisma` → `npm run db:migrate` locally → commit migration → applied automatically during the Render build |
| Roll back | Render dashboard → service → **Deploys** → redeploy a previous deploy (code only; DB migrations are not reversed — write forward-fix migrations) |
| Backup | `pg_dump "<DIRECT_URL>" --no-owner -Fc -f mivanjari-backup.dump` (monthly per docs; recommend weekly) |
| Restore | `pg_restore --no-owner -d "<target url>" mivanjari-backup.dump` into a **new** database first and verify |
| Logs | Render dashboard → **Logs**; pino JSON lines |
| Monitor | UptimeRobot on `/api/v1/health`; check Admin → Security for audit events |
| Troubleshoot | Startup logs list the missing environment variable; `ip` in `/health` must equal your own IP, else change `TRUST_PROXY` |

---

# 11. Legal, privacy and data protection review

| Document | Exists? | What it covers | Linked in UI? | Accepted at sign-up? | Acceptance stored? | Version/date stored? | Missing |
|---|---|---|---|---|---|---|---|
| Privacy Policy | 🟡 `/info/privacy` | what is collected, visibility rules, photos, messages, user controls | Yes (`Info.jsx`) | ❌ | ❌ | ❌ | retention, processors list (Supabase, Cloudinary, Brevo, Razorpay), grievance officer, children, cross-border transfer, **accuracy fix (finding 1)** |
| Terms & Conditions / User Agreement | ❌ | — | — | ❌ | ❌ | ❌ | everything |
| Cookie Policy | ❌ | — (cookies used: `mv_rt` refresh cookie; `localStorage` language/pending-login) | — | ❌ | ❌ | ❌ | notice (strictly-necessary cookies only) |
| Matrimony disclaimer | 🟡 `/info/safety` | safety tips; no liability statement | Yes | ❌ | ❌ | ❌ | platform-not-responsible, no verification guarantee |
| Vendor / Business listing terms | ❌ | — | — | ❌ | ❌ | ❌ | everything |
| Content upload policy | ❌ | — | — | ❌ | ❌ | ❌ | licence to display, prohibited content, ownership |
| Account deletion policy | 🟡 | Privacy page says deletion removes "all associated data"; code hard-deletes with cascades but **keeps Payment rows** (`userId` → null) | Yes | n/a | n/a | n/a | state payment-record retention |
| Refund & cancellation | ❌ | refunds are possible from Admin → Payments | — | ❌ | ❌ | ❌ | **required before live payments** |
| Data retention | ❌ | — | — | — | — | — | periods for OTP, audit logs, messages, deleted-account backups |

**Who owns uploaded content?** Not stated anywhere — ❌ gap. **Who can view personal information?** Per the privacy service: owner; owner-approved connections for phone/family numbers; logged-in members for non-locked profiles. **Complaints / fake profiles:** members can report (`POST /community/reports`); admins review in the reports queue; admins can ban, verify, delete. There is no published response-time commitment. **Vendors/businesses:** services go through approval; businesses do not.

> This section is a technical observation, **not legal advice**. Compliance with the Digital Personal Data Protection Act 2023 (consent notice, purpose, grievance redressal, children's data, breach notification), the IT Act 2000 and the IT Rules (intermediary due diligence, grievance officer, takedown timelines), and consumer-protection rules for paid services must be assessed by a qualified Indian lawyer before the paid launch. Nothing here should be presented to the client as "legally compliant".

---

# 12. Testing, validation, warranty

## 12.1 What exists today

No general automated test suite (❌). The matrimony lifecycle has one integration script (`backend/scripts/lifecycle-smoke-test.js`, 34 checks, runs only against a local database). Everything else is manually verified. `npm run lint` (ESLint) exists for the frontend.

## 12.2 Recommended test layers

| Layer | What to do | Tools |
|---|---|---|
| Functional/UAT | Run the per-module checklist in the **Validation Checklist (xlsx)** on real phones | manual |
| API | Script login → profile → browse → follow → chat → payment (test mode) | Postman / Bruno / Vitest + supertest |
| Authorization | Try every endpoint with no token, another user's token, a non-admin token, a banned user's token | Postman |
| Privacy | Verify locked/private profile payloads contain no phone/family numbers/extra photos | API response diff |
| Security | OWASP ZAP baseline scan on a staging copy, `npm audit`, header check | ZAP, securityheaders.com |
| Performance | 50–200 concurrent browse requests, upload 20 photos on slow 4G | k6, Lighthouse |
| Compatibility | Chrome, Safari iOS, Samsung Internet, Firefox; 360 px–1440 px | BrowserStack / devices |
| Production smoke | `/health`, login, upload, chat, payment (₹1 test with live keys then refund) | manual |

**Defect handling:** log in a tracker with ID, module, steps, expected/actual, severity (Critical: data loss/security/payment; High: feature unusable; Medium: workaround exists; Low: cosmetic), owner, fix commit, retest result, closure date.

## 12.3 Validation period and warranty

**No agreement or warranty document exists in the repository.** No warranty period is claimed here. Recommended structure to agree in writing:

| Stage | Meaning | Suggested content |
|---|---|---|
| Software testing | Developer proves it works | defect list closed |
| UAT | Client tests against the checklist | fixed window (e.g. 14 days) |
| Client acceptance | Signed approval | list of accepted scope |
| Go-live approval | Written OK to launch | includes legal pages and payment keys |
| Warranty | Free fixing of defects **in accepted scope** | start = go-live date; length = to be negotiated; end = date written in contract |
| Maintenance | Paid ongoing support | updates, monitoring, backups, dependency upgrades |
| Paid enhancements | New features | separate quote |
| Third-party charges | Render, Supabase, Cloudinary, Brevo, Razorpay fees, domain renewal | paid by client; agree who holds the accounts |

---

# 13. Performance, scalability and maintenance

| Topic | Current state (verified) |
|---|---|
| Indexes | Present on matrimony filters, city, name, follows, messages, notifications, payments (see schema) — no query plans measured |
| Pagination | Implemented (`paginate`, infinite scroll) |
| Images | WebP ≤1400 px, blurred 48 px copy; Cloudinary CDN delivery |
| Caching | Hashed build assets cached 1 year; HTML no-cache; TanStack Query client cache; **no server cache, no Redis** |
| CDN | Cloudinary for images; Cloudflare in front of the site |
| Concurrency | One Node process; in-memory rate limits and Socket.io rooms |
| Backups / DR | Manual dumps; no tested restore |
| Measured performance | **None recorded** — no load test has been run; no performance claims are made |

| Users | What will likely be needed (recommendations, not measurements) |
|---|---|
| ~100 | Current free stack is plausible; keep UptimeRobot; take weekly backups |
| ~1,000 | Upgrade Render to Starter (no sleeping, more CPU/RAM); watch Supabase 500 MB and Brevo 300/day; enforce upload caps |
| ~10,000 | Paid Supabase (backups/PITR, more storage); Cloudinary paid; transactional email domain with SPF/DKIM; error tracking (Sentry); load-test browse queries; add search indexes if slow |
| 50,000+ | Multiple app instances ⇒ Redis for rate limits, Socket.io Redis adapter, sticky sessions; read replica; background job queue; WAF; formal SLA/monitoring |

---

# 14. Future scope (suggestions)

Terms/Privacy/Refund pages with versioned consent; profile approval queue; Wedding Stories list page and sharing cards; automated backups and restore drills; SMS login (MSG91 code is ready); automated tests and CI; error monitoring; email domain authentication; mobile app (API already supports bearer tokens); multi-language expansion; vendor subscription plans.

---

# 15. Conclusion

MiVanjari is a coherent, working, security-conscious monolith whose design choices (one deployable, Prisma-managed PostgreSQL, server-enforced privacy, passwordless login) are appropriate for a community launch. The gaps that matter before taking money are **legal documents and consent, dependency upgrades, the private-profile legal pages, backups and a general test suite**. Each is small compared with what is already built.
