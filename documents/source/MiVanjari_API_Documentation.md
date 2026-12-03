# MiVanjari – API Documentation

**Base URL:** `https://mivanjari.com/api/v1` (local: `http://localhost:4000/api/v1`) · **Format:** JSON (multipart for uploads) · **Prepared:** 3 Dec 2026
Evidence for every row: `backend/src/modules/<module>/<module>.routes.js` and `backend/src/routes.js`.

## 1. Conventions

| Item | Value |
|---|---|
| Authentication | `Authorization: Bearer <accessToken>` (15-minute JWT). Refresh token is an `httpOnly` cookie `mv_rt` scoped to `/api/v1/auth`. |
| Success | `200/201` with JSON body |
| Error shape | `{ "error": { "code": "VALIDATION|UNAUTHORIZED|FORBIDDEN|NOT_FOUND|CONFLICT|RATE_LIMITED|INTERNAL…", "message": "…", "details": [ { "field", "message" } ] } }` (`middleware/error.js`) |
| Validation | Zod schemas on body/query/params; unknown fields stripped (`middleware/validate.js`) |
| Rate limits | Global 1000/15 min/IP; send-code 5/h per email and 20/h per IP; verify 30/15 min; writes 60/min; places 60/min; admin login 10/15 min (`middleware/rateLimit.js`). Responses `429 RATE_LIMITED`; draft-7 `RateLimit-*` headers. |
| Body size | JSON 1 MB; images: 15 MB each, up to 10 per request; videos 300 MB (admin only) |

Auth legend: **Public** · **Optional** (works anonymous, richer when logged in) · **Bearer** · **Bearer+Profile** (needs a created profile) · **Bearer+Member** (needs active matrimony membership or staff) · **Admin session** (Bearer with admin-login token) · **HMAC** (signature verified).

## 2. Internal endpoints

### 2.1 System
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | Public | `{ok, db, time, ip}`; runs `SELECT 1` (503 if DB down). Used by UptimeRobot. |

### 2.2 Auth (`modules/auth`)
| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| POST | `/auth/send-otp` | Public (limited) | `{email}` (or `{phone}`) | `{message}` (dev only: `devOtp`) |
| POST | `/auth/verify-otp` | Public (limited) | `{email, otp:"6 digits"}` | `{accessToken, user, isNewUser}` + cookie |
| GET | `/auth/config` | Public | — | `{google, sms, email}` which sign-in methods are on |
| POST | `/auth/google` | Public (limited) | `{credential}` Google ID token | same as verify-otp |
| POST | `/auth/refresh` | Cookie | — | `{accessToken, user}`; rotates cookie; reuse of revoked token kills the family |
| POST | `/auth/logout` | Cookie | — | `{message}` revokes token family |
| POST | `/auth/logout-all` | Bearer | — | revokes all devices |
| POST | `/auth/admin/send-otp` | Public (limited) | `{email}` | only admin emails get a code; denied attempts audited |
| POST | `/auth/admin/login` | Public (limited) | `{email, otp, password}` or `{email, otp, newPassword}` (first time) | `{accessToken, user}`; 12 h cookie |

### 2.3 Users & profile (`modules/users`, all Bearer)
| Method | Path | Purpose |
|---|---|---|
| GET | `/users/me` | session user + profile + unread counters |
| POST | `/users/me/profile` | create profile (`profileSchema`) |
| PUT | `/users/me` | update profile |
| PUT | `/users/me/intents` | choose MATRIMONY / COMMUNITY / BUSINESS / SERVICES |
| PUT | `/users/me/settings` | privacy toggles (account type, show phone, hide profile, directory phone) |
| GET | `/users/me/stats` | followers, following, views, posts |
| POST | `/users/me/photos` | multipart field `photos` → re-encoded and stored |
| PUT | `/users/me/photos/order` · `/:photoId/primary` | arrange / set main photo |
| DELETE | `/users/me/photos/:photoId` | delete photo (Cloudinary destroy) |
| DELETE | `/users/me` | permanently delete account and data |

### 2.4 Matrimonial (`modules/matrimonial`)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/matrimonial/featured` | Optional | featured cards for the home page |
| GET | `/matrimonial/browse` | Bearer+Profile+Member | filtered, paged list (`browseQuery`); excludes blocked users |
| GET | `/matrimonial/shortlist`, POST `/shortlist/:userId` | Bearer+Member | list / toggle ♥ |
| GET | `/matrimonial/viewers` | Bearer+Member | who viewed me |
| GET | `/matrimonial/:userId` | Bearer + privacyGate | profile detail (locked/full, masked/visible phone) |
| POST | `/matrimonial/:userId/request-family-contact` | Bearer+Profile | ask owner to share family numbers |
| GET | `/matrimonial/:userId/kundali` | Bearer+Member+privacyGate | Guna Milan with that profile |

Behaviour added 3 Dec 2026: `browse`, `featured` and `shortlist` list only profiles whose `matrimonyStatus` is ACTIVE; `GET /matrimonial/:userId` returns `{ matchedNotice: true, headline, message }` for a matched, engaged or married member (and an "unavailable" notice for a paused one unless connected); `POST /follow/:id`, `request-family-contact`, shortlist-add and `kundali` return `403 PROFILE_MATCHED | PROFILE_UNAVAILABLE | SELF_MATCHED | SELF_UNAVAILABLE`.

### 2.4a Match confirmation (`modules/match`, Bearer + Profile)
| Method | Path | Purpose |
|---|---|---|
| GET | `/match/me` | my status, open incoming/outgoing requests, couple, story summary |
| GET | `/match/with/:userId` | can I send "We Found Our Match" to this member? (and any open request) |
| POST | `/match/requests` `{ targetUserId }` | send; needs active matrimony membership; 409 `PENDING_EXISTS`, `REVERSE_PENDING`, `TARGET_BUSY`, `ALREADY_MATCHED`, `NOT_AVAILABLE`; 403 `CONNECT_FIRST` |
| POST | `/match/requests/:id/accept` | receiver only; one transaction; creates the couple and the private story |
| POST | `/match/requests/:id/reject` | receiver only; nothing else changes |
| POST | `/match/requests/:id/cancel` | sender only, while pending |
| PUT | `/match/status` `{ status: ACTIVE\|PAUSED\|INACTIVE }` | voluntary; refused once matched |
| PUT | `/match/stage` `{ stage: ENGAGED\|MARRIED, weddingDate? }` | the couple records progress |
| POST | `/match/correction` `{ reason, details? }` | asks admins to review; stored as a `Report` of type MATCH |

### 2.4b Wedding Stories (`modules/stories`)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/stories/published?page&limit` | Public | carousel list: names, first photos, excerpt, dates (only PUBLISHED with all consents granted) |
| GET | `/stories/published/:id` | Public | full standard story |
| GET | `/stories/mine` | Bearer+Profile | private preview, consent state, photos |
| PUT | `/stories/mine` `{ body?, weddingDate? }` | Bearer+Profile | edit; partner is asked to consent again |
| PUT | `/stories/mine/consent` `{ grant }` | Bearer+Profile | my own decision; grant, decline or withdraw |
| POST / DELETE | `/stories/mine/photos[/:photoId]` | Bearer+Profile | optional extra photos (max 8; delete only your own) |

### 2.5 Follow, chat, notifications (all Bearer)
| Method | Path | Purpose |
|---|---|---|
| POST/DELETE | `/follow/:targetUserId` | follow request (writeLimiter + profile) / unfollow |
| GET | `/follow/requests`, `/requests/sent`, `/followers`, `/following`, `/blocked`, `/status/:targetUserId` | lists and status |
| PUT | `/follow/:followId/accept` · `/decline` | respond |
| POST/DELETE | `/follow/block/:targetUserId` | block / unblock |
| DELETE | `/follow/followers/:userId` | remove a follower |
| GET | `/chat/conversations`, `/chat/:id`, `/chat/:id/messages` | read |
| POST | `/chat/open/:userId`, `/chat/open-listing`, `/chat/:receiverUserId/message` | start/send (REST fallback) |
| PUT | `/chat/:conversationId/read` | mark read |
| GET/PUT/DELETE | `/notifications`, `/unread`, `/read-all`, `/:id/read`, `/:id` | notifications |

**Socket.io** (`/socket.io`, auth via `handshake.auth.token`): client→server `join_room, leave_room, send_message, typing, mark_read`; server→client `new_message, message_read, typing_indicator, notification, follow_request, follow_accepted, presence, app_error`. (`sockets/index.js`)

### 2.6 Directory modules
| Module | Endpoints | Auth |
|---|---|---|
| Services | GET `/services/categories`, `/combos`, `/featured`, `/provider/:id`, `/:categorySlug` · POST `/services`, `/upload`, `/categories`, `/categories/:id/subcategories`, `/provider/:id/packages`, `/provider/:id/reviews` · PUT `/:id`, `/packages/:pid` · DELETE `/:id`, `/packages/:pid` · GET `/mine` | reads Public/Optional; writes Bearer (owner or admin session) |
| Business | GET `/business/categories`, `/`, `/:id`(Optional) · GET `/mine` · POST `/`, `/upload` · PUT/DELETE `/:id` | reads Public; writes Bearer (owner or admin session) |
| Achievers | GET `/achievers`, `/years` · GET `/mine` · POST `/`, `/upload` · DELETE `/:id` | reads Public; writes Bearer |
| Community | GET `/community/stats`, `/posts`(Optional), `/members`(Bearer) · POST `/posts`(Bearer+Profile+writeLimiter), `/posts/:id/like`, `/reports`(writeLimiter) · DELETE `/posts/:id` | mixed |
| History | GET `/history` | Public |
| Astrology | GET `/astrology/rashis`, `/places`(limited), `/panchang`, `/muhurat`, `/muhurat/day`, `/muhurat/month` · POST `/rashi`(Optional), `/kundali`, `/match` | Public/Optional |

### 2.7 Payments (`modules/payments`)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/payments/plan` | Optional | fee, validity, start date, mode |
| POST | `/payments/order` | Bearer+Profile+writeLimiter | creates Razorpay order; **amount comes from server settings only** |
| POST | `/payments/verify` | Bearer | `{orderId, paymentId, signature}` → HMAC check + re-fetch from Razorpay + atomic mark-paid |
| POST | `/payments/failed` | Bearer | record cancellation |
| POST | `/payments/test-complete` | Bearer | **development only** simulated checkout (404 in production) |
| GET | `/payments/mine` | Bearer | my receipts |
| POST | `/payments/webhook` | HMAC (`RAZORPAY_WEBHOOK_SECRET`) | events `payment.captured`, `payment.failed`, `refund.processed`; raw body, mounted before JSON parser |

### 2.8 Admin (`/admin/*`, Admin session; `mod` routes also allow MODERATOR)
Stats, services review (`/services`, `PUT /services/:id`), achievements, reports (`GET /reports`, `PUT /reports/:id`), history (CRUD + image/video upload), muhurat, combo packages, users (`GET/PUT/DELETE /users/:id`, membership grant/revoke, reset admin password), payments (`GET /payments`, `/payments/export` CSV, `POST /payments/:id/refund`), revenue, settings (`GET/PUT /settings`), sample content, audit log (`GET /audit`). Every mutating call is written to `AuditLog`.

**Matrimony lifecycle (`/admin/lifecycle/*`, added 3 Dec 2026).** `GET /summary`, `/profiles?status`, `/requests?status`, `/matches?stage`, `/matches/:id` (couple, request, consents, corrections, history), `/history`, `/corrections`, `/stories?status`; `POST /matches/:id/reverse` and `/matches/:id/stage` (ADMIN only, reason of at least 10 characters, audited, both members notified); `POST /corrections/:id/dismiss`; `POST /stories/:id/approve|reject|unpublish` (reject and unpublish need a note). Every change writes a `LifecycleAudit` row with previous status, new status, reason and actor.

## 3. External APIs called by the server

| API | Provider | Purpose | Method / endpoint | Auth | Free? | Where | On failure |
|---|---|---|---|---|---|---|---|
| Transactional email | Brevo | login & admin codes, alerts | `POST https://api.brevo.com/v3/smtp/email` | `api-key` header | Free tier 300/day | `lib/mailer.js` | send error propagates (user sees "could not send") |
| Orders / payment fetch / refunds | Razorpay | membership payments | `https://api.razorpay.com/v1/…` | HTTP Basic key id:secret | no monthly fee, ~2% per txn | `lib/razorpay.js` | `PAYMENTS_OFF` 503 when keys missing in production |
| ID-token check | Google | optional Google sign-in | `GET https://oauth2.googleapis.com/tokeninfo?id_token=` | none (public client id compared to `aud`) | Free | `auth.service.js` | 502 `GOOGLE_UNREACHABLE` |
| SMS OTP | MSG91 | optional mobile login | `POST https://control.msg91.com/api/v5/otp` | `authkey` header | Paid per SMS | `services/otp.service.js` | 502 `OTP_SEND_FAILED`; disabled unless keys set |
| Media upload | Cloudinary | images (`upload_stream`), videos, delete (`destroy`) | Cloudinary SDK | key+secret | Free tier 25 credits/mo | `lib/storage.js` | upload error → 500; deletion is best-effort |
| Geocoding | Open-Meteo | birthplace search | `GET https://geocoding-api.open-meteo.com/v1/search?name=…&countryCode=IN` | none | Free (non-commercial licence — verify) | `astrology/lookup.js` | falls back to built-in place list |

**Browser-side third parties:** Razorpay Checkout script (`checkout.razorpay.com`), Google Identity Services (`accounts.google.com/gsi`), Google Fonts, Google Maps embeds/links (no API key), WhatsApp `wa.me` links. All must stay in the CSP allow-list (`app.js`).

## 4. Calling the API (examples)

```bash
# 1. request a code
curl -X POST https://mivanjari.com/api/v1/auth/send-otp -H "Content-Type: application/json" -d '{"email":"you@example.com"}'
# 2. verify (saves cookie)
curl -c jar.txt -X POST https://mivanjari.com/api/v1/auth/verify-otp -H "Content-Type: application/json" -d '{"email":"you@example.com","otp":"123456"}'
# 3. call a protected route
curl https://mivanjari.com/api/v1/users/me -H "Authorization: Bearer <accessToken>"
```
