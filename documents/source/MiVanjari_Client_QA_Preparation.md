# MiVanjari – Client Q&A Preparation (80 questions)

Each item: **Say** (short spoken answer) · **Detail** (technical) · **In MiVanjari** (real example/evidence) · **Next** (likely follow-up) · **Reply**. Honest "not implemented" answers are marked ⚠.

# Category 1 – Project Overview

### Q1. What is MiVanjari?
- **Say:** A community platform for the Vanjari samaj of Palghar: matrimony, wedding services, businesses, achievers, astrology and chat in one place.
- **Detail:** One web application (React front end, Node/Express API, PostgreSQL) available at mivanjari.com in Marathi and English.
- **In MiVanjari:** Modules are mounted in `backend/src/routes.js` — auth, users, matrimonial, follow, chat, services, business, achievers, astrology, community, history, payments, admin.
- **Next:** Is it only for matrimony?
- **Reply:** No. Matrimony is the paid module; the directories, achievers, astrology and community are free.

### Q2. What problem does it solve?
- **Say:** It replaces scattered WhatsApp groups with one trusted, privacy-controlled place for matches and community services.
- **Detail:** Privacy rules are enforced by the server, so private profiles stay private even if someone calls the API directly.
- **In MiVanjari:** `services/privacy.service.js`.
- **Next:** What makes it better than a general matrimony site?
- **Reply:** It is community-specific (gotra, devak, kuldaivat, Marathi), has family-contact flow and built-in Kundali matching, and costs ₹501/year.

### Q3. Who are the users?
- **Say:** Members, moderators and admins.
- **Detail:** `Role` enum USER / MODERATOR / ADMIN; members choose intents (matrimony, community, business, services).
- **In MiVanjari:** `schema.prisma` `Role`, `Intent`.
- **Next:** Can vendors have separate accounts?
- **Reply:** No separate type; any member can list a service or business under the same login.

### Q4. What are the main modules?
- **Say:** Matrimony, wedding services, business directory, achievers, astrology, community, history, admin.
- **Detail:** See main document §4 for status of each.
- **In MiVanjari:** frontend `pages/*` folders mirror backend modules.
- **Next:** What is not built?
- **Reply:** ⚠ A pre-publication approval queue for profiles and businesses. (Marriage success stories now exist as Wedding Stories.)

### Q5. What is the business model?
- **Say:** Matrimony membership ₹501 per year; everything else is free.
- **Detail:** Fee, validity days and start date are database settings (`AppSetting`), editable in Admin → Settings.
- **In MiVanjari:** `services/settings.service.js` (default 501 / 365).
- **Next:** When does payment start?
- **Reply:** Configured start date (README: 1 Jan 2027); Razorpay live keys are still pending.

### Q6. What is the current status?
- **Say:** Live and healthy; payments not yet switched on.
- **Detail:** `/api/v1/health` returned `ok:true, db:true` on 3 Dec 2026.
- **In MiVanjari:** production refuses payment without Razorpay keys (`providerMode()`).
- **Next:** What must happen before launch of payments?
- **Reply:** Razorpay KYC and keys, legal pages with consent, refund policy, test payment.

### Q7. Which languages are supported?
- **Say:** Marathi and English with a switch.
- **Detail:** String tables per language; choice stored in `localStorage`.
- **In MiVanjari:** `frontend/src/i18n/strings.js`, `store/ui.js`.
- **Next:** Hindi?
- **Reply:** Not present; adding a language means adding one string table.

### Q8. Does it have a mobile app?
- **Say:** No — it is a mobile-first website.
- **Detail:** The API uses bearer tokens and accepts a refresh token in the body, so a native app is possible later.
- **In MiVanjari:** `auth.routes.js` refresh route comment "native clients".
- **Next:** Is it installable?
- **Reply:** ❔ No PWA manifest or service worker was verified in the code reviewed.

# Category 2 – Technology

### Q9. Why React?
- **Say:** Mature, fast, huge ecosystem, easy to hire for.
- **Detail:** Component model suits forms, lists and dialogs; React 18 with lazy-loaded routes.
- **In MiVanjari:** `App.jsx` lazy routes.
- **Next:** SEO?
- **Reply:** Client-rendered, so SEO relies on meta tags and sitemap; server rendering would be a future change if organic search becomes key.

### Q10. What is Vite?
- **Say:** The tool that runs the dev site instantly and builds the optimized production files.
- **Detail:** ESM dev server + Rollup production build with code splitting.
- **In MiVanjari:** `frontend/vite.config.js`; `npm run build` → `frontend/dist`.
- **Next:** Why not Next.js?
- **Reply:** A single deployable SPA served by Express was simpler and cheaper to host.

### Q11. Why Node.js and Express?
- **Say:** One language (JavaScript) across front and back end; excellent for real-time chat.
- **Detail:** Express is minimal; structure is added by modules; Socket.io shares the same HTTP server.
- **In MiVanjari:** `server.js` creates one `http` server for Express and Socket.io.
- **Next:** Performance limits?
- **Reply:** Fine for thousands of users on one instance; beyond that add instances plus Redis.

### Q12. Why PostgreSQL?
- **Say:** Reliable relational database, strong constraints and indexing, free to start.
- **Detail:** Matrimony data is highly relational with many filters.
- **In MiVanjari:** `schema.prisma` 36 models.
- **Next:** Why Supabase?
- **Reply:** Managed Postgres with a free tier in Singapore. We use only the database, not Supabase Auth, Storage or RLS.

### Q13. Is Supabase Auth used?
- **Say:** No. Authentication is custom in our backend.
- **Detail:** Email-code login, JWT access tokens, rotating refresh cookies.
- **In MiVanjari:** `modules/auth`, no `@supabase/*` dependency.
- **Next:** Why custom?
- **Reply:** Full control of admin login, privacy rules and Indian sign-in options. Trade-off: we own the security upkeep.

### Q14. What is Prisma?
- **Say:** A library that talks to the database safely using typed models.
- **Detail:** Generates queries (parameterized) and manages migrations.
- **In MiVanjari:** `backend/prisma/migrations/` 19 migrations.
- **Next:** Can we leave Prisma?
- **Reply:** Data stays in standard PostgreSQL; only the query layer would need rewriting.

### Q15. What is a REST API?
- **Say:** A set of web addresses where the app asks for or changes data using standard HTTP verbs.
- **Detail:** GET reads, POST creates, PUT updates, DELETE removes; JSON responses.
- **In MiVanjari:** `GET /api/v1/matrimonial/browse`, `POST /api/v1/users/me/profile`.
- **Next:** Is there API documentation?
- **Reply:** Yes, the API Documentation PDF; no Swagger/OpenAPI file yet.

### Q16. Why this architecture (one server)?
- **Say:** Simplest thing that works and is cheap to run: one deploy, no CORS problems, cookies work on every browser.
- **Detail:** Express serves the built site, API and chat from one origin.
- **In MiVanjari:** `app.js` static + SPA fallback; `render.yaml`.
- **Next:** Doesn't that limit scaling?
- **Reply:** The front end can be moved to a CDN any time (Vercel config already prepared); the API scales by adding instances with Redis.

### Q17. Is TypeScript used?
- **Say:** No, plain JavaScript with Zod validation.
- **Detail:** Zod gives runtime type checking at the edges.
- **In MiVanjari:** no `.ts` files.
- **Next:** Will you migrate?
- **Reply:** Possible incrementally; recommended if the team grows.

### Q18. How are styles done?
- **Say:** Tailwind CSS v4 with design tokens.
- **Detail:** Colours and fonts in an `@theme` block in `index.css`.
- **In MiVanjari:** `frontend/src/index.css`.
- **Next:** Can branding be changed quickly?
- **Reply:** Yes — edit tokens in one place.

### Q19. What is Socket.io for?
- **Say:** Real-time chat, typing indicators, read receipts, online status.
- **Detail:** WebSocket with fallback; each connection is authenticated with the access token.
- **In MiVanjari:** `backend/src/sockets/index.js`.
- **Next:** What if sockets fail?
- **Reply:** A REST message endpoint exists as a fallback.

# Category 3 – Frontend and Backend

### Q20. How does the frontend talk to the backend?
- **Say:** Through JSON requests to `/api/v1` using one shared axios client.
- **Detail:** Token in memory is attached automatically; on a 401 the client refreshes once and retries.
- **In MiVanjari:** `frontend/src/lib/api.js`.
- **Next:** Where is the token stored?
- **Reply:** Memory only; the long-lived refresh token is an httpOnly cookie JavaScript cannot read.

### Q21. What happens when a user submits a form?
- **Say:** Checked in the browser, sent to the API, checked again on the server, saved, then the screen updates.
- **Detail:** React Hook Form + Zod → axios → `validate()` middleware → service → Prisma.
- **In MiVanjari:** profile creation flow (main doc §6.5).
- **Next:** Why validate twice?
- **Reply:** Browser checks are for convenience; only server checks are trustworthy.

### Q22. How is data displayed?
- **Say:** Server returns JSON; TanStack Query caches it; React renders it.
- **Detail:** Infinite scroll uses paged queries.
- **In MiVanjari:** `hooks/index.js`, `utils/http.js paginate`.
- **Next:** Is data cached on the server?
- **Reply:** ⚠ No server cache yet; images are cached by Cloudinary's CDN.

### Q23. How does error handling work?
- **Say:** Every error becomes a clean JSON message and a friendly toast.
- **Detail:** Central `errorHandler`; production hides internals; unknown errors logged with pino.
- **In MiVanjari:** `middleware/error.js`, `lib/formErrors.js`.
- **Next:** Is there error monitoring?
- **Reply:** ⚠ Logs only; Sentry-style alerting is recommended.

### Q24. How are protected pages handled?
- **Say:** The front end hides them, but the real protection is on the server.
- **Detail:** Guards in `App.jsx`/`AdminGate`; API checks token, role, membership and privacy.
- **In MiVanjari:** `middleware/auth.js`, `admin.guard.js`.
- **Next:** Can a user bypass the UI?
- **Reply:** They can try, but the API still returns 401/403.

### Q25. Is it responsive?
- **Say:** Yes, designed mobile-first with a bottom navigation on phones.
- **Detail:** Tailwind breakpoints; compact cards on phones.
- **In MiVanjari:** git log "Mobile-first listing pages".
- **Next:** Which browsers were tested?
- **Reply:** ⚠ No formal cross-browser test log exists; the checklist covers this.

### Q26. How are images handled in the UI?
- **Say:** Shrunk in the browser, uploaded in small batches, shown whole without cropping.
- **Detail:** `compressImages`, batches of 4, `FitImage`.
- **In MiVanjari:** `lib/image.js`, `lib/api.js`.
- **Next:** Max photos?
- **Reply:** ✅ 10 photos per profile and 10 per upload, enforced on the server since 3 Dec 2026 (audit S-04, closed).

### Q27. How does language switching work?
- **Say:** Instant, without reload.
- **Detail:** Zustand store + `useT()` hook.
- **In MiVanjari:** `i18n/useT.js`.
- **Next:** Are listings translated?
- **Reply:** No; user-entered content stays as typed.

# Category 4 – Database

### Q28. Where is user information stored?
- **Say:** In PostgreSQL on Supabase in Singapore.
- **Detail:** `User` (identity) and `Profile` (details), one-to-one.
- **In MiVanjari:** `schema.prisma` lines for `User`, `Profile`.
- **Next:** Is it encrypted?
- **Reply:** Traffic is TLS. Disk encryption is the provider's feature ❔ not verifiable from code.

### Q29. How are tables connected?
- **Say:** With IDs: each profile row points to its user, each photo to its profile, and so on.
- **Detail:** Foreign keys with `onDelete: Cascade`.
- **In MiVanjari:** ER diagram (Diagrams file #9).
- **Next:** What happens on delete?
- **Reply:** Everything owned by the user is deleted; payments are kept with the user link cleared.

### Q30. What are primary and foreign keys?
- **Say:** A primary key uniquely identifies a row; a foreign key points to another table's primary key.
- **Detail:** IDs are CUID strings.
- **In MiVanjari:** `Profile.id` PK, `Profile.userId` FK unique.
- **Next:** Why not auto-number IDs?
- **Reply:** CUIDs are hard to guess, which protects against enumeration.

### Q31. How do you prevent duplicate records?
- **Say:** Database unique constraints.
- **Detail:** Unique email/phone, unique follow pair, unique review per user, unique category key.
- **In MiVanjari:** `@@unique([senderId, receiverId])`; `Payment.orderId @unique`.
- **Next:** What does the user see?
- **Reply:** A friendly "already exists" error (Prisma P2002 mapped to 409).

### Q32. How is the database backed up?
- **Say:** Manually with `pg_dump` today; automation is recommended.
- **Detail:** Command in `docs/DEPLOY.md`; Supabase plan backups ❔ unverified.
- **In MiVanjari:** `backups/` holds a local dump (git-ignored).
- **Next:** Has a restore been tested?
- **Reply:** ⚠ Not evidenced; we recommend a restore drill (Security S-06).

### Q33. How are schema changes made safely?
- **Say:** Versioned migration files applied automatically on deploy.
- **Detail:** `prisma migrate deploy` in the Render build.
- **In MiVanjari:** `render.yaml` buildCommand.
- **Next:** Can a migration be undone?
- **Reply:** Prisma has no auto-rollback; we write a corrective migration or restore a backup.

### Q34. Are there indexes?
- **Say:** Yes on the columns used for filtering and sorting.
- **Detail:** e.g. (isMatrimonial, isActive, gender), city, follow status.
- **In MiVanjari:** `@@index` in `schema.prisma`.
- **Next:** Has query speed been measured?
- **Reply:** ⚠ No benchmark yet.

### Q35. How much data fits?
- **Say:** About 500 MB on the free database.
- **Detail:** Photos are on Cloudinary, not in the DB.
- **In MiVanjari:** `docs/DEPLOY.md`.
- **Next:** What happens when full?
- **Reply:** Writes fail; upgrade the plan before it happens and monitor usage.

### Q36. Is there any sample/demo data in production?
- **Say:** Only starter content (categories, history, muhurat); optional clearly-tagged sample profiles from Admin.
- **Detail:** Seed refuses to run in production.
- **In MiVanjari:** `prisma/starter.js`, `isDemo` flag.
- **Next:** Can members message sample profiles?
- **Reply:** No; they are tagged "Sample" and cannot be messaged or followed.

# Category 5 – APIs

### Q37. Which external APIs are used?
- **Say:** Brevo (email), Cloudinary (photos), Razorpay (payments), Open-Meteo (place search), optionally Google sign-in and MSG91 SMS.
- **Detail:** Full table in API Documentation §3.
- **In MiVanjari:** `lib/mailer.js`, `lib/storage.js`, `lib/razorpay.js`.
- **Next:** Any astrology API?
- **Reply:** No. Rashi, Kundali and Panchang are calculated in our own code with `astronomy-engine`.

### Q38. Which are free?
- **Say:** Free tiers: Brevo, Cloudinary, Supabase, Render; Google sign-in and Open-Meteo are free; Razorpay charges per payment.
- **Detail:** "Free" means free within limits.
- **In MiVanjari:** Free-tier table in main doc §7.2.
- **Next:** Who pays when limits are crossed?
- **Reply:** The account holder of each service — agree this in the contract.

### Q39. What happens when API limits are exceeded?
- **Say:** That feature degrades; e.g. emails stop at 300/day so new logins fail until the next day.
- **Detail:** Place search falls back to a built-in list; uploads would fail if Cloudinary quota ends.
- **In MiVanjari:** `astrology/lookup.js` fallback.
- **Next:** How do we avoid it?
- **Reply:** Monitor usage, upgrade plans, cap uploads.

### Q40. How are API keys protected?
- **Say:** They live only in server environment variables, never in the code or browser.
- **Detail:** `.env` is git-ignored; Render holds production values; `config/env.js` validates them.
- **In MiVanjari:** `.gitignore`, `render.yaml` `sync: false`.
- **Next:** What is exposed to the browser?
- **Reply:** Only the Google client ID and Razorpay key ID, which are designed to be public.

### Q41. Why Razorpay?
- **Say:** Common Indian gateway supporting UPI, cards and netbanking.
- **Detail:** Server creates the order and fixes the amount; browser pays; server verifies.
- **In MiVanjari:** `payments.service.js`.
- **Next:** Can a user pay less by editing the page?
- **Reply:** No — amount comes from server settings and is re-checked with Razorpay.

### Q42. What if the browser closes during payment?
- **Say:** The webhook still activates the membership.
- **Detail:** Signed `payment.captured` event; processing is idempotent.
- **In MiVanjari:** `handleWebhook`, `markPaid` transaction.
- **Next:** What if both arrive together?
- **Reply:** A conditional database update ensures it is credited only once.

### Q43. How does email login work and why Brevo?
- **Say:** A 6-digit code is emailed; Brevo is free up to 300/day and works over HTTPS on hosts that block SMTP.
- **Detail:** SMTP fallback exists.
- **In MiVanjari:** `lib/mailer.js`.
- **Next:** Spam folder?
- **Reply:** Authenticate the domain (SPF/DKIM) in Brevo — recommended in the deploy guide §8.

### Q44. Is SMS login available?
- **Say:** Coded but switched off; needs MSG91 and DLT registration.
- **Detail:** Paid per SMS.
- **In MiVanjari:** `otp.service.js`.
- **Next:** Why off?
- **Reply:** Email login is free and enough for launch.

### Q45. Are Google Maps APIs used?
- **Say:** No API; only plain map links and embeds.
- **Detail:** Owner pastes a Google Maps link.
- **In MiVanjari:** `LocationCard.jsx`.
- **Next:** Any cost?
- **Reply:** None.

# Category 6 – Security

### Q46. How is user authentication handled?
- **Say:** Email code, then a short-lived token and a protected refresh cookie.
- **Detail:** Codes hashed, 5 attempts, expire; refresh tokens rotate and reuse is detected.
- **In MiVanjari:** `otp.service.js`, `auth.service.js`.
- **Next:** Passwords?
- **Reply:** Members have none, so none can leak. Admins also have a bcrypt password.

### Q47. How is admin access protected?
- **Say:** Email code plus admin password, limited to listed emails, 12-hour session, audit trail.
- **Detail:** Admin token carries `adm:1`; normal member login gets no admin powers even with ADMIN role.
- **In MiVanjari:** `admin.guard.js`, `isAdminSession`.
- **Next:** Is there two-factor?
- **Reply:** Effectively yes: email code + password.

### Q48. How do you prevent SQL injection?
- **Say:** We never build SQL strings; Prisma sends parameterized queries.
- **Detail:** The only raw SQL is a constant `SELECT 1`.
- **In MiVanjari:** grep result in the audit.
- **Next:** Other injections?
- **Reply:** Zod validation and output escaping reduce them; no known issue.

### Q49. What is XSS and are we protected?
- **Say:** Attackers injecting scripts into pages; React escapes output and CSP blocks foreign scripts.
- **Detail:** No `dangerouslySetInnerHTML`.
- **In MiVanjari:** CSP in `app.js`, live headers.
- **Next:** Rich text?
- **Reply:** About text formatting is rendered by React components, not raw HTML.

### Q50. How is personal information protected?
- **Say:** The server only sends what the viewer is allowed to see; phones are masked unless approved.
- **Detail:** `ownerApproved()` for phone and family numbers.
- **In MiVanjari:** `privacy.service.js`.
- **Next:** Any weakness?
- **Reply:** ✅ The earlier mismatch (locked cards showed name and main photo) was fixed on 3 Dec 2026: locked cards now show first name, age range, city, gotra and a blurred photo (S-01, closed).

### Q51. How are uploaded images secured?
- **Say:** Every image is re-encoded, stripping location data and hidden code.
- **Detail:** sharp → WebP; blurred copy; random names.
- **In MiVanjari:** `lib/storage.js`.
- **Next:** File size limits?
- **Reply:** ✅ 15 MB per photo, 10 per profile, and a pixel cap against decompression bombs (S-04, closed).

### Q52. Is the application OWASP compliant?
- **Say:** We follow OWASP practices, but "compliance" isn't certified without an independent test.
- **Detail:** Mapping in the Security Audit §3.
- **In MiVanjari:** no Critical finding; 3 High.
- **Next:** Will you run a pen test?
- **Reply:** Recommended before scaling.

### Q53. Is HTTPS enough?
- **Say:** No; it protects data in transit only.
- **Detail:** App-level controls matter just as much.
- **In MiVanjari:** HSTS plus all controls in §8.
- **Next:** Is data encrypted at rest?
- **Reply:** Provider-level ❔ confirm with Supabase/Cloudinary.

### Q54. What about brute-force attacks?
- **Say:** Rate limits and attempt counters.
- **Detail:** 5 codes/hour/email, 5 tries per code, 30 verifies/15 min/IP.
- **In MiVanjari:** `rateLimit.js`.
- **Next:** CAPTCHA?
- **Reply:** ⚠ None.

### Q55. How do you handle dependency vulnerabilities?
- **Say:** We run `npm audit`; it currently reports 14 and we plan upgrades.
- **Detail:** Mostly in direct libraries.
- **In MiVanjari:** audit on 3 Dec 2026.
- **Next:** Is the live site at risk?
- **Reply:** Exploitability per advisory has not yet been assessed; upgrading is the fix.

### Q56. How are fake profiles handled?
- **Say:** Members report them; admins review, verify, ban or delete.
- **Detail:** `Report` model and admin queue; verified tick.
- **In MiVanjari:** `community.routes.js` `/reports`, `admin.routes.js`.
- **Next:** Response time?
- **Reply:** ⚠ No published SLA.

### Q57. Can members block others?
- **Say:** Yes; the blocked person cannot see or contact them.
- **Detail:** `BLOCKED` follow status hides profile both ways.
- **In MiVanjari:** `getRelationship`.
- **Next:** Does blocking notify?
- **Reply:** No notification is sent.

### Q58. Are screenshots prevented?
- **Say:** Only discouraged.
- **Detail:** Blur on tab switch, copy blocked, watermark.
- **In MiVanjari:** README says so itself.
- **Next:** Why include it?
- **Reply:** Deterrent; we do not claim it is a control.

### Q59. How is the admin activity tracked?
- **Say:** Every admin change and blocked access attempt is logged.
- **Detail:** `AuditLog` with actor, action, IP, user agent.
- **In MiVanjari:** `audit.service.js`; Admin → Security.
- **Next:** Can logs be edited?
- **Reply:** No UI to edit; DB access could — restrict it.

### Q60. What if a member's phone is stolen?
- **Say:** They can "log out of all devices".
- **Detail:** Revokes all refresh tokens.
- **In MiVanjari:** `POST /auth/logout-all`.
- **Next:** Access token lifetime?
- **Reply:** 15 minutes.

# Category 7 – Deployment

### Q61. Where is the website hosted?
- **Say:** On Render (Singapore) with the database on Supabase.
- **Detail:** One web service runs site, API and chat.
- **In MiVanjari:** `render.yaml`.
- **Next:** Why free hosting?
- **Reply:** To launch at ₹0; upgrade path is one click (Starter ~$7/month).

### Q62. How does the domain connect?
- **Say:** DNS records at Hostinger point mivanjari.com to Render.
- **Detail:** A record for root, CNAME for www; propagation 10–60 min.
- **In MiVanjari:** `docs/DEPLOY.md` §5.
- **Next:** Who owns the domain?
- **Reply:** ❔ Registrar account owner — confirm and document.

### Q63. What is SSL/TLS?
- **Say:** Encryption between browser and server — the padlock.
- **Detail:** Certificates are issued automatically; HSTS forces HTTPS.
- **In MiVanjari:** live header `strict-transport-security`.
- **Next:** Renewal?
- **Reply:** Automatic by the platform.

### Q64. How do you publish a new version?
- **Say:** Push to GitHub; Render rebuilds and deploys.
- **Detail:** ~5 minutes; database migrations run during build.
- **In MiVanjari:** `autoDeploy: true`.
- **Next:** Downtime?
- **Reply:** ❔ Render swaps instances after health check; brief interruption possible on free plan.

### Q65. What if the server goes down?
- **Say:** UptimeRobot emails the owner; Render restarts crashed services.
- **Detail:** Health endpoint also checks the database.
- **In MiVanjari:** `/api/v1/health`.
- **Next:** Is there a standby?
- **Reply:** ⚠ No; single instance.

### Q66. How do you roll back a bad deploy?
- **Say:** Redeploy the previous successful deploy in Render.
- **Detail:** Code only; database changes need a forward fix.
- **In MiVanjari:** Render dashboard → Deploys.
- **Next:** Data loss?
- **Reply:** Avoid by taking a backup before risky migrations.

### Q67. Where are logs?
- **Say:** In Render's Logs tab.
- **Detail:** pino JSON lines, no tokens.
- **In MiVanjari:** `lib/logger.js`.
- **Next:** Retention?
- **Reply:** ❔ per Render plan.

### Q68. Why did you drop the Oracle Cloud plan?
- **Say:** Not needed for launch; Render+Supabase is simpler.
- **Detail:** Report exists in `docs/oci-migration`.
- **In MiVanjari:** memory note 29 Nov 2026.
- **Next:** Could we move later?
- **Reply:** Yes, scripts in `deploy/oci` are ready but unused.

# Category 8 – Maintenance and Business

### Q69. Who maintains the website?
- **Say:** The developer under an agreed maintenance plan.
- **Detail:** No contract exists in the repo.
- **In MiVanjari:** none found.
- **Next:** What is covered?
- **Reply:** To be defined: bug fixes, upgrades, monitoring, backups.

### Q70. What is the warranty period?
- **Say:** None has been defined yet; we propose one in writing.
- **Detail:** Warranty starts at go-live, covers defects in accepted scope.
- **In MiVanjari:** main doc §12.3.
- **Next:** How long?
- **Reply:** Negotiated; typical range is 1–3 months.

### Q71. What happens after warranty expires?
- **Say:** Maintenance becomes paid; changes are quoted.
- **Detail:** Define SLA and response times.
- **In MiVanjari:** n/a.
- **Next:** Can another developer take over?
- **Reply:** Yes: code is modular, documented, in Git.

### Q72. Who pays third-party services?
- **Say:** The client, ideally in accounts they own.
- **Detail:** Render, Supabase, Cloudinary, Brevo, domain, Razorpay fees.
- **In MiVanjari:** `docs/DEPLOY.md` table.
- **Next:** Current monthly cost?
- **Reply:** ₹0 on free tiers; Razorpay ~2% per payment.

### Q73. What if storage or DB limits are exceeded?
- **Say:** Upgrade the plan; before that, monitor and cap uploads.
- **Detail:** Supabase 500 MB, Cloudinary 25 credits.
- **In MiVanjari:** audit S-04, S-16.
- **Next:** How soon will it happen?
- **Reply:** Not measured; depends on photos per member.

### Q74. How will the application scale?
- **Say:** Vertical first (bigger plan), then horizontal with Redis.
- **Detail:** See main doc §13 for 100 / 1,000 / 10,000 / 50,000.
- **In MiVanjari:** in-memory rate limits and sockets today.
- **Next:** Has it been load tested?
- **Reply:** ⚠ No.

### Q75. Who owns the content members upload?
- **Say:** Not defined yet; a Terms document must say so.
- **Detail:** Typical: member keeps ownership and grants the platform a licence to display it.
- **In MiVanjari:** ❌ no Terms.
- **Next:** What happens on deletion?
- **Reply:** Profile and photos are deleted; payment records stay.

### Q75a. What happens when two members find each other on MiVanjari?
- **Say:** One taps "We Found Our Match", the other confirms. Both leave matchmaking, keep their accounts, and get a private Wedding Story.
- **Detail:** Either side can start; only the other person can accept. Acceptance is one database transaction that marks both profiles MATCHED, closes other pending requests, and creates the story. Search, suggestions and new requests are blocked on the server, and old profile links show "Already Found Their Perfect Match".
- **In MiVanjari:** `modules/match/match.service.js`, `services/lifecycle.service.js`.
- **Next:** Are chats deleted?
- **Reply:** No. Conversations, accepted connections and messages are kept; login and every other module continue.

### Q75b. How do Wedding Stories get published?
- **Say:** Never automatically: each of the two members must agree separately, then an admin approves.
- **Detail:** The story reuses the profile photos already uploaded (no duplicate files). Consent is stored per person with time and wording version. Editing re-asks the partner; withdrawing consent takes the story down at once. One standard page and one Three.js animation are used for every couple.
- **In MiVanjari:** `modules/stories`, `components/stories/*`, `admin/lifecycle.routes.js`.
- **Next:** Can an admin undo a match?
- **Reply:** Yes, but only ADMIN, with a written reason; it is audited and both members are notified.

### Q76. Are legal policies in place?
- **Say:** Privacy and Safety pages exist; Terms, Cookie and Refund do not yet.
- **Detail:** No consent is stored.
- **In MiVanjari:** `pages/misc/Info.jsx`.
- **Next:** Are we DPDP compliant?
- **Reply:** Not verified; get legal review.

### Q77. How are refunds handled?
- **Say:** Admin can refund from the payment screen via Razorpay.
- **Detail:** Webhook updates status to REFUNDED.
- **In MiVanjari:** `POST /admin/payments/:id/refund`.
- **Next:** Is there a policy?
- **Reply:** ⚠ Not yet published.

### Q78. How is quality verified?
- **Say:** Manual checklists today; automated tests recommended.
- **Detail:** Checklist xlsx covers each module.
- **In MiVanjari:** 0 test files.
- **Next:** When will tests exist?
- **Reply:** Proposed in the first maintenance sprint.

### Q79. What is on the roadmap?
- **Say:** Legal and consent, security hardening, backups, tests, success stories, SMS login.
- **Detail:** See main doc §14.
- **In MiVanjari:** audit remediation order.
- **Next:** Priorities?
- **Reply:** Legal and privacy first.

### Q80. What are the biggest risks today?
- **Say:** Missing legal pages, the privacy-text mismatch, outdated dependencies, no tested backups.
- **Detail:** All have clear fixes.
- **In MiVanjari:** Security Audit findings S-01…S-06.
- **Next:** How long to fix?
- **Reply:** ❔ Depends on legal drafting; technical items are days, not weeks.
