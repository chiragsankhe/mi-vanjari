import { prisma } from '../lib/prisma.js';
import { logger } from '../lib/logger.js';
import { notify } from './notification.service.js';
import { ApiError } from '../utils/http.js';

/**
 * Matrimony lifecycle — shared rules (single source of truth).
 *
 *  ACTIVE                 available for matchmaking (also while a match request is open: a pending request hides nobody)
 *  MATCHED / ENGAGED / MARRIED   both members confirmed — out of matchmaking, account untouched
 *  PAUSED / INACTIVE      the member stopped matchmaking themselves
 *
 * The status lives on Profile.matrimonyStatus. It never touches User/login, community, business or any other module.
 */

/** Statuses that mean "found their life partner". */
export const PARTNERED = ['MATCHED', 'ENGAGED', 'MARRIED'];

/** Prisma filter: profiles that may appear in search, suggestions and showcases. */
export const AVAILABLE_FOR_MATCHMAKING = { matrimonyStatus: 'ACTIVE' };

/** Consent wording stored with every consent decision. Bump the version when the text changes. */
export const CONSENT_VERSION = 'story-consent-v1';
export const CONSENT_TEXT =
  'I agree that my name, my profile photographs and our story text may be shown publicly on MiVanjari (home page and the Wedding Stories section) after an admin approves it. I can withdraw this at any time and the story will be taken down.';

export const MATCHED_HEADLINE = '❤️ Already Found Their Perfect Match!';
export const MATCHED_MESSAGE = 'This member has found their life partner through MiVanjari.';

/** Voluntary changes a member may make. Partnered members cannot change status themselves. */
export const VOLUNTARY_TRANSITIONS = {
  ACTIVE: ['PAUSED', 'INACTIVE'],
  PAUSED: ['ACTIVE', 'INACTIVE'],
  INACTIVE: ['ACTIVE', 'PAUSED'],
};

/** Stage changes the couple (or an admin correction) may make on an open relationship. */
export const STAGE_TRANSITIONS = {
  MATCHED: ['ENGAGED', 'MARRIED'],
  ENGAGED: ['MARRIED'],
  MARRIED: [],
  CLOSED: [],
};

export const isPartnered = (status) => PARTNERED.includes(status);

/**
 * Backend gate for every *new* matchmaking contact (interest / follow request, family-contact request, shortlist).
 * Applies only when the other member is a matrimony profile, so community networking keeps working for everyone.
 */
export function assertMatchmakingAllowed(senderProfile, targetProfile) {
  if (!targetProfile?.isMatrimonial) return;
  if (isPartnered(targetProfile.matrimonyStatus)) {
    throw ApiError.forbidden(MATCHED_MESSAGE, 'PROFILE_MATCHED');
  }
  // Paused / inactive members are closed to matchmaking requests; plain community follows are not matchmaking
  if (targetProfile.matrimonyStatus !== 'ACTIVE' && senderProfile?.isMatrimonial) {
    throw ApiError.forbidden('This member is not accepting new requests right now.', 'PROFILE_UNAVAILABLE');
  }
  if (senderProfile?.isMatrimonial && isPartnered(senderProfile.matrimonyStatus)) {
    throw ApiError.forbidden('You have already found your match, so new matrimony requests are switched off.', 'SELF_MATCHED');
  }
  if (senderProfile?.isMatrimonial && senderProfile.matrimonyStatus !== 'ACTIVE') {
    throw ApiError.forbidden('Your matrimony profile is paused. Resume it from your dashboard to send new requests.', 'SELF_UNAVAILABLE');
  }
}

/**
 * Append lifecycle history rows. Pass the transaction client so the audit commits (or rolls back) with the change.
 * @param {import('@prisma/client').Prisma.TransactionClient | typeof prisma} client
 * @param {Array<object>|object} entries
 */
export async function recordLifecycle(client, entries) {
  const list = (Array.isArray(entries) ? entries : [entries]).map((e) => ({
    actorId: e.actorId ?? null,
    actorRole: e.actorRole ?? 'USER',
    action: e.action,
    entityType: e.entityType,
    entityId: e.entityId,
    previousStatus: e.previousStatus ?? null,
    newStatus: e.newStatus ?? null,
    reason: e.reason ?? null,
    profileIds: e.profileIds ?? [],
    userIds: e.userIds ?? [],
  }));
  if (list.length) await client.lifecycleAudit.createMany({ data: list });
}

/**
 * Post-commit notifications. The database change has already been committed; a failed notification is logged
 * and never rolls anything back or leaves the data inconsistent.
 * @param {Array<Parameters<typeof notify>[0]>} items
 */
export async function notifyAfterCommit(items) {
  for (const item of items.filter(Boolean)) {
    try {
      await notify(item);
    } catch (err) {
      logger.warn({ err, userId: item.userId }, 'Lifecycle notification failed after commit');
    }
  }
}

/** Notify every admin (used when a story needs review). */
export async function adminNotices(content, link) {
  try {
    const admins = await prisma.user.findMany({ where: { role: 'ADMIN', isBanned: false }, select: { id: true } });
    return admins.map((a) => ({ userId: a.id, type: 'STORY_UPDATE', content, link }));
  } catch {
    return [];
  }
}

export const firstNameOf = (full) => String(full || '').trim().split(/\s+/)[0] || 'A member';

/** The status shown in the app: an open request makes an ACTIVE profile read MATCH_CONFIRMATION_PENDING. */
export function effectiveStatus(profileStatus, hasOpenRequest) {
  return profileStatus === 'ACTIVE' && hasOpenRequest ? 'MATCH_CONFIRMATION_PENDING' : profileStatus;
}
