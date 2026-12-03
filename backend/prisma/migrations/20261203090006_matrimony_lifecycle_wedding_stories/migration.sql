-- CreateEnum
CREATE TYPE "MatrimonyStatus" AS ENUM ('ACTIVE', 'MATCH_CONFIRMATION_PENDING', 'MATCHED', 'ENGAGED', 'MARRIED', 'PAUSED', 'INACTIVE');

-- CreateEnum
CREATE TYPE "MatchRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MatchStage" AS ENUM ('MATCHED', 'ENGAGED', 'MARRIED', 'CLOSED');

-- CreateEnum
CREATE TYPE "StoryStatus" AS ENUM ('AWAITING_CONSENT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'UNPUBLISHED');

-- CreateEnum
CREATE TYPE "ConsentStatus" AS ENUM ('PENDING', 'GRANTED', 'DECLINED', 'REVOKED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'MATCH_REQUEST';
ALTER TYPE "NotificationType" ADD VALUE 'MATCH_UPDATE';
ALTER TYPE "NotificationType" ADD VALUE 'STORY_UPDATE';

-- DropIndex
DROP INDEX "Profile_isMatrimonial_isActive_gender_idx";

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "matrimonyStatus" "MatrimonyStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "matrimonyStatusChangedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MatchRequest" (
    "id" TEXT NOT NULL,
    "initiatorProfileId" TEXT NOT NULL,
    "receiverProfileId" TEXT NOT NULL,
    "initiatorUserId" TEXT NOT NULL,
    "receiverUserId" TEXT NOT NULL,
    "status" "MatchRequestStatus" NOT NULL DEFAULT 'PENDING',
    "initiatorConfirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receiverConfirmedAt" TIMESTAMP(3),
    "respondedAt" TIMESTAMP(3),
    "closeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MatchRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchRelationship" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "brideProfileId" TEXT NOT NULL,
    "groomProfileId" TEXT NOT NULL,
    "stage" "MatchStage" NOT NULL DEFAULT 'MATCHED',
    "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "engagedAt" TIMESTAMP(3),
    "marriedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "closedReason" TEXT,
    "closedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MatchRelationship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeddingStory" (
    "id" TEXT NOT NULL,
    "relationshipId" TEXT NOT NULL,
    "brideProfileId" TEXT NOT NULL,
    "groomProfileId" TEXT NOT NULL,
    "brideName" TEXT NOT NULL,
    "groomName" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'We Found Our Match ❤️',
    "body" TEXT,
    "weddingDate" DATE,
    "matchedAt" TIMESTAMP(3) NOT NULL,
    "status" "StoryStatus" NOT NULL DEFAULT 'AWAITING_CONSENT',
    "adminNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeddingStory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeddingStoryPhoto" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "uploadedByUserId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'OTHER',
    "url" TEXT NOT NULL,
    "blurUrl" TEXT NOT NULL,
    "storageKey" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeddingStoryPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeddingStoryConsent" (
    "id" TEXT NOT NULL,
    "storyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "ConsentStatus" NOT NULL DEFAULT 'PENDING',
    "version" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WeddingStoryConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LifecycleAudit" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "previousStatus" TEXT,
    "newStatus" TEXT,
    "reason" TEXT,
    "profileIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "userIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LifecycleAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MatchRequest_receiverUserId_status_idx" ON "MatchRequest"("receiverUserId", "status");

-- CreateIndex
CREATE INDEX "MatchRequest_initiatorUserId_status_idx" ON "MatchRequest"("initiatorUserId", "status");

-- CreateIndex
CREATE INDEX "MatchRequest_status_createdAt_idx" ON "MatchRequest"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MatchRelationship_requestId_key" ON "MatchRelationship"("requestId");

-- CreateIndex
CREATE INDEX "MatchRelationship_brideProfileId_idx" ON "MatchRelationship"("brideProfileId");

-- CreateIndex
CREATE INDEX "MatchRelationship_groomProfileId_idx" ON "MatchRelationship"("groomProfileId");

-- CreateIndex
CREATE INDEX "MatchRelationship_stage_confirmedAt_idx" ON "MatchRelationship"("stage", "confirmedAt");

-- CreateIndex
CREATE UNIQUE INDEX "WeddingStory_relationshipId_key" ON "WeddingStory"("relationshipId");

-- CreateIndex
CREATE INDEX "WeddingStory_status_publishedAt_idx" ON "WeddingStory"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "WeddingStoryPhoto_storyId_sortOrder_idx" ON "WeddingStoryPhoto"("storyId", "sortOrder");

-- CreateIndex
CREATE INDEX "WeddingStoryConsent_userId_idx" ON "WeddingStoryConsent"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "WeddingStoryConsent_storyId_userId_key" ON "WeddingStoryConsent"("storyId", "userId");

-- CreateIndex
CREATE INDEX "LifecycleAudit_entityType_entityId_createdAt_idx" ON "LifecycleAudit"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "LifecycleAudit_createdAt_idx" ON "LifecycleAudit"("createdAt");

-- CreateIndex
CREATE INDEX "Profile_isMatrimonial_isActive_matrimonyStatus_gender_idx" ON "Profile"("isMatrimonial", "isActive", "matrimonyStatus", "gender");

-- AddForeignKey
ALTER TABLE "MatchRequest" ADD CONSTRAINT "MatchRequest_initiatorProfileId_fkey" FOREIGN KEY ("initiatorProfileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchRequest" ADD CONSTRAINT "MatchRequest_receiverProfileId_fkey" FOREIGN KEY ("receiverProfileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchRelationship" ADD CONSTRAINT "MatchRelationship_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "MatchRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchRelationship" ADD CONSTRAINT "MatchRelationship_brideProfileId_fkey" FOREIGN KEY ("brideProfileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchRelationship" ADD CONSTRAINT "MatchRelationship_groomProfileId_fkey" FOREIGN KEY ("groomProfileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeddingStory" ADD CONSTRAINT "WeddingStory_relationshipId_fkey" FOREIGN KEY ("relationshipId") REFERENCES "MatchRelationship"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeddingStory" ADD CONSTRAINT "WeddingStory_brideProfileId_fkey" FOREIGN KEY ("brideProfileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeddingStory" ADD CONSTRAINT "WeddingStory_groomProfileId_fkey" FOREIGN KEY ("groomProfileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeddingStoryPhoto" ADD CONSTRAINT "WeddingStoryPhoto_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "WeddingStory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeddingStoryConsent" ADD CONSTRAINT "WeddingStoryConsent_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "WeddingStory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeddingStoryConsent" ADD CONSTRAINT "WeddingStoryConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────────────────────
-- Integrity rules Prisma cannot express (partial unique indexes)
-- ─────────────────────────────────────────────────────────────────────────────
-- A member can have only one open request they sent.
CREATE UNIQUE INDEX "MatchRequest_one_pending_per_sender" ON "MatchRequest"("initiatorUserId") WHERE "status" = 'PENDING';
-- No two open requests between the same two members, in either direction.
CREATE UNIQUE INDEX "MatchRequest_one_pending_per_pair" ON "MatchRequest"(LEAST("initiatorUserId", "receiverUserId"), GREATEST("initiatorUserId", "receiverUserId")) WHERE "status" = 'PENDING';
-- A profile can belong to only one open (not CLOSED) match relationship.
CREATE UNIQUE INDEX "MatchRelationship_one_open_bride" ON "MatchRelationship"("brideProfileId") WHERE "stage" <> 'CLOSED';
CREATE UNIQUE INDEX "MatchRelationship_one_open_groom" ON "MatchRelationship"("groomProfileId") WHERE "stage" <> 'CLOSED';
-- A bride and a groom cannot be the same profile.
ALTER TABLE "MatchRelationship" ADD CONSTRAINT "MatchRelationship_distinct_profiles" CHECK ("brideProfileId" <> "groomProfileId");
ALTER TABLE "MatchRequest" ADD CONSTRAINT "MatchRequest_no_self_request" CHECK ("initiatorUserId" <> "receiverUserId");

-- ROLLBACK PLAN (run manually, only if this release is withdrawn; this deletes match/story data):
--   DROP TABLE "LifecycleAudit", "WeddingStoryConsent", "WeddingStoryPhoto", "WeddingStory", "MatchRelationship", "MatchRequest";
--   ALTER TABLE "Profile" DROP COLUMN "matrimonyStatus", DROP COLUMN "matrimonyStatusChangedAt";
--   DROP TYPE "MatrimonyStatus", "MatchRequestStatus", "MatchStage", "StoryStatus", "ConsentStatus";
--   (enum values added to "NotificationType" cannot be dropped; they are harmless if left)
--   DELETE FROM "_prisma_migrations" WHERE migration_name = '20261203090006_matrimony_lifecycle_wedding_stories';
