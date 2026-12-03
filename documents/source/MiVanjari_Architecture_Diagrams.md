# MiVanjari – Architecture Diagrams (editable Mermaid source)

Paste any block into https://mermaid.live or any Mermaid-aware editor. All diagrams reflect the code in the repository as of 3 Dec 2026, including the matrimony lifecycle release (diagrams 14-17).

## 1. Overall system architecture
```mermaid
flowchart TB
  U[Member / Visitor] -->|HTTPS| CF[Cloudflare edge]
  CF --> S
  subgraph RS[Render web service - Node 22, Singapore]
    S[Express: React build + /api/v1 + /socket.io]
  end
  S -->|Prisma, TLS, pooled 6543| DB[(Supabase PostgreSQL)]
  S --> CLD[Cloudinary]
  S --> BRV[Brevo email]
  S --> RZP[Razorpay]
  S --> GG[Google tokeninfo - optional]
  S --> OM[Open-Meteo geocoder]
  UR[UptimeRobot] -->|/api/v1/health| S
```

## 2. Frontend – backend – database
```mermaid
flowchart TB
  subgraph Browser
    P[React pages] --> Q[TanStack Query]
    Q --> A[axios lib/api.js<br/>Bearer token from memory]
    P --> ZS[Zustand auth store]
    P --> SC[socket.io-client]
  end
  A -->|REST JSON| MW
  SC -->|WebSocket + token| SK[sockets/index.js]
  subgraph Express
    MW[Helmet, CORS, rate limit] --> AU[requireAuth / privacyGate / membership]
    AU --> VZ[Zod validate]
    VZ --> RT[module routes] --> SV[services] --> PR[Prisma]
    SK --> SV
  end
  PR --> DB[(PostgreSQL)]
```

## 3. Registration and login flow (email code)
```mermaid
sequenceDiagram
  actor M as Member
  participant F as React AuthModal
  participant B as Express /auth
  participant D as PostgreSQL
  participant E as Brevo
  M->>F: enter email
  F->>B: POST /auth/send-otp
  B->>B: rate limit 5/h per email, 20/h per IP
  B->>D: invalidate old codes, store bcrypt(code) 10 min
  B->>E: send 6-digit code
  M->>F: type code
  F->>B: POST /auth/verify-otp
  B->>D: compare hash, max 5 attempts
  B->>D: find or create User, store hashed refresh token
  B-->>F: accessToken (15 min) + httpOnly cookie mv_rt (30 d)
  F->>F: token kept in memory only
```

## 4. Matrimony profile creation flow
```mermaid
flowchart TB
  A[3-step form<br/>React Hook Form + Zod] --> B[POST /users/me/profile]
  B --> C[requireAuth]
  C --> D[validate profileSchema]
  D --> E[assertMatrimonyReady]
  E --> F[(Profile row)]
  F --> G[POST /users/me/photos]
  G --> H[Multer temp file]
  H --> I[sharp: strip EXIF, WebP 1400px, blur copy]
  I --> J[Cloudinary]
  J --> K[(ProfilePhoto url + blurUrl)]
  K --> L[Profile visible per privacy rules]
```

## 5. Profile search flow
```mermaid
flowchart TB
  U[Member opens Matches] --> M{Membership active?<br/>requireMatrimonyAccess}
  M -- no --> PW[Paywall shown]
  M -- yes --> Q[GET /matrimonial/browse?filters]
  Q --> V[Zod browseQuery]
  V --> S[svc.browse: filters, blocked ids excluded,<br/>unpaid members not listed]
  S --> C[toProfileCard per row<br/>locked vs full]
  C --> R[Paged JSON -> infinite scroll]
```

## 6. Vendor registration and listing flow
```mermaid
flowchart TB
  P[Provider fills ServiceForm] --> A[POST /services]
  A --> V[validate + auth]
  V --> D[(ServiceProvider status=PENDING)]
  D --> N[Admin notified]
  N --> AD{Admin review}
  AD -- approve --> L[APPROVED: public listing + owner notification]
  AD -- reject --> X[REJECTED + notification]
  L --> C[Customers search, enquiry chat, reviews]
```

## 7. Admin approval flow
```mermaid
flowchart TB
  L["admin login page"] --> O[email code] --> PW[bcrypt admin password] --> S[admin session 12h, adm=1 in JWT]
  S --> G[adminGate: staff + adminSession]
  G --> Q[Queues: services, achievements, reports, members, payments]
  Q --> ACT[approve / reject / ban / verify / refund / delete]
  ACT --> AUD[(AuditLog)]
  ACT --> NT[user notification]
```

## 8. API communication flow
```mermaid
sequenceDiagram
  participant UI as React
  participant AX as axios interceptor
  participant API as Express /api/v1
  UI->>AX: request
  AX->>API: Authorization Bearer access token
  API-->>AX: 401 TOKEN_EXPIRED
  AX->>API: POST /auth/refresh (cookie mv_rt)
  API-->>AX: new access token + rotated cookie
  AX->>API: retry original request
  API-->>UI: JSON data
```

## 9. Database ER diagram (three parts)

**9a. Identity, profiles, social, chat**
```mermaid
erDiagram
  User ||--o| Profile : has
  User ||--o{ RefreshToken : owns
  Profile ||--o{ ProfilePhoto : has
  Profile ||--o{ FamilyContact : lists
  User ||--o{ Follow : sends
  User ||--o{ Conversation : participates
  Conversation ||--o{ Message : contains
  User ||--o{ Shortlist : saves
  User ||--o{ ProfileView : views
  User ||--o{ Notification : receives
  User ||--o{ Report : files
  User {
    string id PK
    string phone UK
    string email UK
    enum role
    bool isBanned
  }
  Profile {
    string id PK
    string userId FK
    string fullName
    enum accountType
    bool isMatrimonial
    bool showPhone
  }
  Follow {
    string id PK
    string senderId FK
    string receiverId FK
    enum status
    bool approvedByOwner
  }
```

**9b. Directories and community**
```mermaid
erDiagram
  User ||--o{ ServiceProvider : registers
  ServiceCategory ||--o{ ServiceProvider : groups
  ServiceCategory ||--o{ ServiceSubcategory : has
  ServiceProvider ||--o{ ServicePackage : offers
  ServiceProvider ||--o{ ServiceReview : receives
  User ||--o{ Business : registers
  User ||--o{ Achievement : submits
  User ||--o{ Post : writes
  Post ||--o{ PostLike : liked
  User ||--o{ RashiRecord : calculates
```

**9c. Payments and standalone tables**
```mermaid
erDiagram
  User ||--o{ Payment : makes
  Payment ||--o| Membership : grants
  User ||--o{ Membership : holds
  Payment {
    string id PK
    string userId FK
    int amountPaise
    enum status
    string orderId UK
    string paymentId UK
  }
  Membership {
    string id PK
    string userId FK
    datetime startsAt
    datetime expiresAt
    string paymentId FK
  }
  AuditLog {
    string id PK
    string action
    string actorId
  }
  AppSetting {
    string key PK
    string value
  }
```
Standalone tables: `OtpCode`, `HistoryEntry`, `MuhuratDate`, `Package`, `AppSetting`, `AuditLog`.

## 10. Production deployment flow
```mermaid
flowchart TB
  D[Developer] --> L[Local dev npm run dev] --> G[git push GitHub]
  G --> B[Render build: npm ci, vite build,<br/>prisma generate, migrate deploy, db:starter]
  B --> S[npm start -w backend]
  S --> H{/api/v1/health}
  H -- ok --> LIVE[mivanjari.com live]
  DNS[Hostinger DNS A + CNAME] --> TLS[Cloudflare/Render TLS] --> LIVE
```

## 11. Authentication and authorization flow
```mermaid
flowchart TB
  R[Request] --> T{Bearer token valid?}
  T -- no --> U401[401]
  T -- yes --> BN{user banned?}
  BN -- yes --> U401
  BN -- no --> RL{route type}
  RL -- member data --> OWN[scope by req.user.id]
  RL -- matrimony --> MS{membership active?} -- no --> P402[paywall error]
  RL -- profile detail --> PG[privacyGate: blocked? public? accepted follow?]
  RL -- /admin --> AG{staff AND adminSession?} -- no --> F403[403 + audit entry]
  AG -- yes --> RR{requireRole ADMIN / MODERATOR}
```

## 12. File upload and storage flow
```mermaid
flowchart TB
  B[Browser compresses image] --> M[Multer: image/* only -> temp disk]
  M --> SH[sharp: rotate, strip metadata, WebP, blur copy]
  SH --> C[Cloudinary upload_stream]
  C --> DB[(url, blurUrl, storageKey)]
  M --> CL[cleanupTempUploads removes temp file]
  DEL[Delete photo / account] --> CD[cloudinary destroy]
```

## 13. Backup and recovery flow (current manual process + recommendation)
```mermaid
flowchart TB
  S[(Supabase PostgreSQL)] -->|pg_dump -Fc via DIRECT_URL| F[.dump file]
  F --> ST[Encrypted offsite storage - RECOMMENDED]
  ST --> R[pg_restore into NEW database]
  R --> V[Verify row counts + login test]
  V --> SW[Switch DATABASE_URL on Render]
  CLD[(Cloudinary)] -.photos stay in Cloudinary; export separately.-> ST
```

## 14. "We Found Our Match" – confirmation flow (added 3 Dec 2026)
```mermaid
sequenceDiagram
  actor A as Member A (either side)
  actor B as Member B
  participant API as Express /match
  participant DB as PostgreSQL
  A->>API: POST /match/requests
  API->>DB: validate, lock profiles, create PENDING request
  API-->>B: in-app notification (after commit)
  B->>API: POST /match/requests/:id/accept
  API->>DB: one transaction
  Note over API,DB: claim request, re-check both ACTIVE,<br/>create MatchRelationship, both profiles MATCHED,<br/>close other pending requests,<br/>create private WeddingStory + 2 consent rows,<br/>write LifecycleAudit
  API-->>A: notification: story ready to review
  API-->>B: story ready to review
```

## 15. Matrimony profile lifecycle
```mermaid
flowchart TB
  AC[ACTIVE] -->|member pauses| PA[PAUSED]
  AC -->|member deactivates| IN[INACTIVE]
  PA -->|resume| AC
  IN -->|resume| AC
  AC -->|both confirm| MA[MATCHED]
  MA -->|couple updates| EN[ENGAGED]
  MA -->|couple updates| MR[MARRIED]
  EN -->|couple updates| MR
  MA -.admin reversal with reason.-> AC
  EN -.admin reversal with reason.-> AC
  MR -.admin reversal with reason.-> AC
  PEND[open request: shown as MATCH_CONFIRMATION_PENDING, profile stays ACTIVE] -.-> AC
```

## 16. Wedding Story: consent, review and publication
```mermaid
flowchart TB
  M[Match confirmed] --> S[Story created privately<br/>AWAITING_CONSENT<br/>uses existing profile photos]
  S --> C1{Bride consents?}
  S --> C2{Groom consents?}
  C1 -- yes --> BOTH
  C2 -- yes --> BOTH{Both GRANTED?}
  BOTH -- no --> S
  BOTH -- yes --> R[PENDING_REVIEW]
  R --> AD{Admin}
  AD -- approve --> P[PUBLISHED<br/>shown in carousel]
  AD -- reject with note --> RJ[REJECTED]
  P -- admin unpublish --> UP[UNPUBLISHED]
  P -- either member withdraws consent --> S
  R -- edit by one member: partner asked again --> S
```

## 17. ER diagram – lifecycle tables
```mermaid
erDiagram
  Profile ||--o{ MatchRequest : "initiates / receives"
  MatchRequest ||--o| MatchRelationship : "accepted into"
  Profile ||--o{ MatchRelationship : "bride / groom"
  MatchRelationship ||--o| WeddingStory : has
  WeddingStory ||--o{ WeddingStoryPhoto : "optional extras"
  WeddingStory ||--o{ WeddingStoryConsent : "one per member"
  User ||--o{ WeddingStoryConsent : gives
  MatchRequest {
    string id PK
    string initiatorProfileId FK
    string receiverProfileId FK
    enum status
  }
  MatchRelationship {
    string id PK
    string requestId FK,UK
    string brideProfileId FK
    string groomProfileId FK
    enum stage
  }
  WeddingStory {
    string id PK
    string relationshipId FK,UK
    enum status
    string body
  }
  WeddingStoryConsent {
    string id PK
    string storyId FK
    string userId FK
    enum status
    string version
  }
  LifecycleAudit {
    string id PK
    string action
    string previousStatus
    string newStatus
  }
```
Standalone: `LifecycleAudit` (append-only history of every lifecycle change).
