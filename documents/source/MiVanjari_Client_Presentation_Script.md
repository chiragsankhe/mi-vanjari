# MiVanjari – Client Presentation Script (12–14 minutes)

*Speak slowly. Bracketed text is a stage direction. Times are approximate. Every claim below is verified in the repository; the "honest gaps" are deliberate — technical clients trust you more when you name them.*

## 1. Introduction (1 min)
Good morning. I am Chirag Sankhe, and I built MiVanjari — mivanjari.com. Today I will walk you through what it is, how it is built, how it is secured, how it goes live, and what remains to be done before we start charging members. I will keep the language simple, and I am happy to go deeper on any point.

## 2. Business objective (1 min)
The Vanjari community of Palghar is now spread across cities, states and countries. Finding a partner, a trusted wedding vendor or a community business still happens mostly on WhatsApp. MiVanjari gives the samaj one trusted, privacy-first place for all of that, in Marathi and English. Matrimony is the paid part — ₹501 a year. Everything else is free.

## 3. Main modules (1.5 min)
[Show home page]
There are eight areas. **Matrimony:** detailed profiles, filters, a follow-request system, family contacts, shortlist, and match percentage. **Wedding services:** vendors list packages with photos, customers enquire and review; every vendor listing is approved by an admin. **Business directory** for community businesses. **Achievers** for academic and professional success. **Astrology:** Rashi, Kundali matching, Panchang and Muhurat — calculated by our own code, with no outside astrology service. **Community feed**, **history timeline and film**, and a full **admin panel**.

## 3a. New: finding a match and the Wedding Story (1 min)
When two members agree they have found each other, one taps "We Found Our Match" and the other confirms — nobody can confirm for someone else. Both profiles then leave search and suggestions, but their accounts, chats and every other feature stay as they are. A private Wedding Story is created automatically from the photos they already uploaded. Each person decides separately whether it may go public, and an admin approves it before it appears in the carousel. Either person can withdraw consent at any time.

## 4. Technology stack (1.5 min)
The front end is React with Vite and Tailwind. The back end is Node.js with Express. The database is PostgreSQL, accessed through Prisma. Chat uses Socket.io. Photos are stored on Cloudinary, login emails go through Brevo, and payments will use Razorpay. One point of clarity: although the database is hosted on Supabase, we do not use Supabase's login or storage features. Supabase is simply our managed PostgreSQL server; all logic is in our own backend.

## 5. Architecture (1.5 min)
[Show diagram 1]
The React app is built into static files. One Node server serves those files, the API and the chat on the same address. That keeps hosting simple and makes login cookies work on every phone. The server talks to PostgreSQL over an encrypted connection, and to Cloudinary, Brevo and Razorpay through their APIs.

## 6. Frontend–backend–database connection (1.5 min)
[Show diagram 4]
Take creating a matrimony profile. The member fills three steps in the browser; the browser checks the form. It sends the data to our API with a short-lived token. The server verifies the token, validates the data again — because browser checks can be bypassed — applies business rules, and saves it using parameterized queries. Photos are re-encoded: location data is stripped, and a blurred copy is made. Later, when someone opens that profile, the server decides exactly which fields that viewer may see. The browser never receives data it is not entitled to.

## 7. API integrations (1 min)
Six external services are actually called: Brevo, Cloudinary, Razorpay, Open-Meteo for birthplace search, and optionally Google sign-in and MSG91 SMS. All are free-tier or pay-per-use. Free means free within limits: for example Brevo allows 300 emails a day, and every login uses one email. We will need to monitor these limits and upgrade as members grow.

## 8. Security (2 min)
Members log in with a six-digit code sent to their email — no passwords to leak. Codes are hashed, expire, and allow five attempts. After login, a fifteen-minute token lives only in memory, and a long-lived token sits in a cookie that JavaScript cannot read; it rotates on each use, and reuse of an old one is treated as theft. Admins need an emailed code plus a strong password, and every admin action is logged. The server checks permissions on every request, uses parameterized queries, validates all input, sets strict security headers, and rate-limits abuse. Payments are verified with signatures, the amount is fixed by the server, and money can only be credited once.
**Honest gaps:** our audit found no critical issue. Two items we found — the privacy text not matching what locked profiles showed, and missing photo size limits — are already fixed. Two high-priority items remain: the legal pages and recorded consent are missing, and some libraries need upgrading. I will not call the platform "fully secure" — I will call it well-designed with a clear fix list, and I recommend an independent penetration test.

## 9. Deployment and live website (1.5 min)
[Show diagram 10]
I push code to GitHub; Render builds the site, applies database changes and starts the server automatically. The domain is registered at Hostinger and its DNS points to Render; the padlock certificate is automatic. A monitor checks the health address every five minutes. Today this costs ₹0 a month on free tiers; Render's paid plan removes sleeping and adds speed, and I recommend it before a big marketing push.

## 10. Testing and validation (1 min)
Today testing is mostly manual; the new match-and-story feature has an automated 34-check script. I have prepared a module-by-module validation checklist for user acceptance testing. Automated tests are not yet written; they are the first item I propose after launch. I suggest we agree in writing: a test window, a sign-off, a warranty start date and length for fixing defects, then a paid maintenance plan.

## 11. Maintenance and future scope (1 min)
Before accepting payments we need Terms, Privacy and Refund policies reviewed by a lawyer, with consent stored; then Razorpay keys. After that: backups with a tested restore, automated tests, error monitoring, profile approval, success stories, SMS login and a mobile app. To grow: from about a thousand users we upgrade hosting; at ten thousand, the paid database; beyond that we add Redis and multiple servers.
Thank you — I welcome your questions.

---

# Glossary (55 terms)

| # | Term | Simple meaning | Example in MiVanjari |
|---|---|---|---|
| 1 | API | Doorway through which programs ask each other for data | `/api/v1/matrimonial/browse` |
| 2 | REST | Style of API using web addresses and verbs | GET to read, POST to create |
| 3 | Endpoint | One specific API address | `POST /auth/send-otp` |
| 4 | Frontend | What the user sees in the browser | React app |
| 5 | Backend | The server logic behind the scenes | Express app |
| 6 | Database | Organised storage of data | PostgreSQL |
| 7 | PostgreSQL | A reliable relational database | all tables |
| 8 | Supabase | Company hosting PostgreSQL for us | database in Singapore |
| 9 | ORM | Tool that lets code talk to the database safely | Prisma |
| 10 | Prisma | The ORM we use | `schema.prisma` |
| 11 | Migration | A versioned database change | 19 folders in `prisma/migrations` |
| 12 | Primary key | Unique ID of a row | `User.id` |
| 13 | Foreign key | ID pointing to another table | `Profile.userId` |
| 14 | Index | Shortcut that speeds up searches | on city, gender |
| 15 | Constraint | Rule the database enforces | unique email |
| 16 | Cascade delete | Deleting a parent removes its children | delete account removes profile |
| 17 | React | Library for building the user interface | all pages |
| 18 | Component | Reusable piece of UI | profile card |
| 19 | SPA | Single-page app: loads once, then swaps content | whole site |
| 20 | Vite | Build tool | `npm run build` |
| 21 | Tailwind CSS | Styling by small utility classes | `index.css` |
| 22 | Node.js | JavaScript on the server | runtime |
| 23 | Express | Web framework for Node | `app.js` |
| 24 | Middleware | Step each request passes through | auth, rate limit |
| 25 | Zod | Library that checks data shape | `validate()` |
| 26 | Validation | Checking input is acceptable | 10-digit phone |
| 27 | Sanitization | Cleaning input of harmful content | React escaping |
| 28 | Authentication | Proving who you are | email code |
| 29 | Authorization | Deciding what you may do | admin vs member |
| 30 | OTP | One-time password | 6-digit email code |
| 31 | JWT | Signed token proving identity | 15-minute access token |
| 32 | Refresh token | Long-lived token to get new access tokens | `mv_rt` cookie |
| 33 | Cookie | Small data stored by the browser | refresh cookie |
| 34 | httpOnly | Cookie JavaScript cannot read | blocks theft via XSS |
| 35 | bcrypt | Slow, safe password/code hashing | admin password |
| 36 | Hash | One-way scrambled fingerprint | stored code hash |
| 37 | Rate limiting | Cap on requests per time | 5 codes/hour |
| 38 | Brute force | Guessing repeatedly | guessing OTP |
| 39 | CORS | Browser rule about which sites may call an API | allow-list |
| 40 | CSP | Header listing allowed script sources | blocks foreign scripts |
| 41 | HSTS | Header forcing HTTPS | live header |
| 42 | XSS | Injecting scripts into a page | prevented by escaping |
| 43 | SQL injection | Smuggling SQL via input | prevented by Prisma |
| 44 | CSRF | Tricking a browser into an unwanted request | SameSite cookie + bearer token |
| 45 | OWASP Top 10 | List of most common web risks | audit framework |
| 46 | RLS | Database row-level permissions | not used |
| 47 | WebSocket / Socket.io | Two-way live connection | chat |
| 48 | CDN | Global network delivering files fast | Cloudinary, Cloudflare |
| 49 | DNS | Phone book mapping names to addresses | mivanjari.com |
| 50 | A record / CNAME | DNS entries pointing to an IP / another name | root and `www` |
| 51 | SSL/TLS | Encryption of web traffic | padlock |
| 52 | Webhook | Provider calls your server when something happens | Razorpay payment event |
| 53 | HMAC | Signed message proving authenticity | payment signature |
| 54 | Idempotent | Safe to repeat without double effect | payment credited once |
| 55 | UAT | Client testing to accept the product | validation checklist |
| 56 | CI/CD | Automatic test and deploy pipeline | not yet (auto-deploy only) |
| 57 | Environment variable | Setting kept outside the code | `DATABASE_URL` |
| 58 | Free tier | Free usage up to a limit | Brevo 300/day |
