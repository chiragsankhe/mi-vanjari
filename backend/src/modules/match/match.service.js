import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import {
  CONSENT_VERSION,
  STAGE_TRANSITIONS,
  VOLUNTARY_TRANSITIONS,
  effectiveStatus,
  firstNameOf,
  isPartnered,
  notifyAfterCommit,
  recordLifecycle,
} from '../../services/lifecycle.service.js';
import { getRelationship } from '../../services/privacy.service.js';
import { ApiError } from '../../utils/http.js';

const profileSelect = { id: true, userId: true, fullName: true, gender: true, isMatrimonial: true, isActive: true, isDemo: true, matrimonyStatus: true, accountType: true, profilePhotoUrl: true, currentCity: true, user: { select: { isBanned: true } } };

/** Lock profile rows in a fixed order so two simultaneous confirmations cannot both succeed. */
async function lockProfiles(tx, ids) {
  await tx.$queryRaw`SELECT id FROM "Profile" WHERE id IN (${Prisma.join([...ids].sort())}) ORDER BY id FOR UPDATE`;
}

const miniOf = (p) => (p ? { userId: p.userId, fullName: p.fullName, photoUrl: p.profilePhotoUrl, city: p.currentCity } : null);

function sidesOf(a, b) {
  const genders = [a.gender, b.gender];
  if (!(genders.includes('MALE') && genders.includes('FEMALE'))) {
    throw new ApiError(400, 'MATCH_GENDER', 'Match confirmation is for a bride and a groom profile.');
  }
  return a.gender === 'FEMALE' ? { bride: a, groom: b } : { bride: b, groom: a };
}

function assertEligible(p, who) {
  if (!p || !p.isMatrimonial || !p.isActive || p.isDemo || p.user.isBanned) {
    throw ApiError.notFound(who === 'self' ? 'Your matrimony profile is not active.' : 'Profile not available');
  }
}

function assertActive(p, who) {
  if (isPartnered(p.matrimonyStatus)) {
    throw ApiError.conflict(who === 'self' ? 'You have already found your match.' : 'This member has already found their life partner.', 'ALREADY_MATCHED');
  }
  if (p.matrimonyStatus !== 'ACTIVE') {
    throw ApiError.conflict(who === 'self' ? 'Resume your matrimony profile before confirming a match.' : 'This member is not available right now.', 'NOT_AVAILABLE');
  }
}

/** Send "We Found Our Match" to another member. Works the same for a groom or a bride. */
export async function createRequest(userId, targetUserId) {
  if (userId === targetUserId) throw new ApiError(400, 'SELF_MATCH', 'You cannot confirm a match with yourself');

  const [me, them] = await Promise.all([
    prisma.profile.findUnique({ where: { userId }, select: profileSelect }),
    prisma.profile.findUnique({ where: { userId: targetUserId }, select: profileSelect }),
  ]);
  assertEligible(me, 'self');
  assertEligible(them, 'other');
  const rel = await getRelationship(userId, targetUserId);
  if (rel.blocked) throw ApiError.notFound('Profile not available');
  // a private profile can only be asked once the owner has accepted a connection
  if (them.accountType === 'PRIVATE' && !rel.connected) throw ApiError.forbidden('Connect with this member first (follow request accepted) before sending a match confirmation.', 'CONNECT_FIRST');
  sidesOf(me, them);

  let request;
  try {
    request = await prisma.$transaction(async (tx) => {
      await lockProfiles(tx, [me.id, them.id]);
      const [a, b] = await Promise.all([tx.profile.findUnique({ where: { id: me.id }, select: profileSelect }), tx.profile.findUnique({ where: { id: them.id }, select: profileSelect })]);
      assertActive(a, 'self');
      assertActive(b, 'other');

      const open = await tx.matchRequest.findMany({ where: { status: 'PENDING', OR: [{ initiatorUserId: { in: [userId, targetUserId] } }, { receiverUserId: userId }] } });
      if (open.some((r) => r.initiatorUserId === userId)) throw ApiError.conflict('You already have a match confirmation waiting for an answer. Withdraw it first to send another.', 'PENDING_EXISTS');
      if (open.some((r) => r.initiatorUserId === targetUserId && r.receiverUserId === userId)) {
        throw ApiError.conflict(`${firstNameOf(b.fullName)} has already sent you a match confirmation. Please open it and accept.`, 'REVERSE_PENDING');
      }
      if (open.some((r) => r.initiatorUserId === targetUserId)) throw ApiError.conflict('This member already has a match confirmation in progress with someone else.', 'TARGET_BUSY');

      const created = await tx.matchRequest.create({
        data: { initiatorProfileId: a.id, receiverProfileId: b.id, initiatorUserId: userId, receiverUserId: targetUserId },
      });
      await recordLifecycle(tx, { actorId: userId, action: 'MATCH_REQUESTED', entityType: 'MATCH_REQUEST', entityId: created.id, newStatus: 'PENDING', profileIds: [a.id, b.id], userIds: [userId, targetUserId] });
      return created;
    });
  } catch (err) {
    if (err?.code === 'P2002') throw ApiError.conflict('A match confirmation between you two is already waiting.', 'PENDING_EXISTS');
    throw err;
  }

  await notifyAfterCommit([
    { userId: targetUserId, type: 'MATCH_REQUEST', content: `${me.fullName} would like to confirm "We Found Our Match ❤️" with you. Please accept or decline.`, fromUserId: userId, link: '/me?match=1' },
  ]);
  return { id: request.id, status: request.status };
}

/** The receiver answers. Only the receiver can — never the sender, never anyone else. */
export async function respond(userId, requestId, action) {
  const request = await prisma.matchRequest.findUnique({ where: { id: requestId } });
  if (!request || request.receiverUserId !== userId) throw ApiError.notFound('Request not found');
  if (request.status !== 'PENDING') throw ApiError.conflict('This request was already answered or closed.', 'REQUEST_CLOSED');
  return action === 'accept' ? accept(userId, request) : reject(userId, request);
}

async function reject(userId, request) {
  const done = await prisma.$transaction(async (tx) => {
    const claimed = await tx.matchRequest.updateMany({ where: { id: request.id, status: 'PENDING' }, data: { status: 'REJECTED', respondedAt: new Date() } });
    if (!claimed.count) throw ApiError.conflict('This request was already answered or closed.', 'REQUEST_CLOSED');
    await recordLifecycle(tx, { actorId: userId, action: 'MATCH_REJECTED', entityType: 'MATCH_REQUEST', entityId: request.id, previousStatus: 'PENDING', newStatus: 'REJECTED', profileIds: [request.initiatorProfileId, request.receiverProfileId], userIds: [request.initiatorUserId, userId] });
    return tx.profile.findUnique({ where: { id: request.receiverProfileId }, select: { fullName: true } });
  });
  // Both profiles stay exactly as they were — nothing is hidden or deactivated.
  await notifyAfterCommit([{ userId: request.initiatorUserId, type: 'MATCH_REQUEST', content: `${firstNameOf(done?.fullName)} did not confirm the match. Your profile stays available for matchmaking.`, fromUserId: userId, link: '/me' }]);
  return { status: 'REJECTED' };
}

async function accept(userId, request) {
  const result = await prisma.$transaction(async (tx) => {
    await lockProfiles(tx, [request.initiatorProfileId, request.receiverProfileId]);

    // Claim the request atomically: a double-click or two tabs can only win once.
    const claimed = await tx.matchRequest.updateMany({ where: { id: request.id, status: 'PENDING', receiverUserId: userId }, data: { status: 'ACCEPTED', receiverConfirmedAt: new Date(), respondedAt: new Date() } });
    if (!claimed.count) throw ApiError.conflict('This request was already answered or closed.', 'REQUEST_CLOSED');

    const [initiator, receiver] = await Promise.all([
      tx.profile.findUnique({ where: { id: request.initiatorProfileId }, select: { ...profileSelect, photos: { select: { id: true } } } }),
      tx.profile.findUnique({ where: { id: request.receiverProfileId }, select: profileSelect }),
    ]);
    assertEligible(receiver, 'self');
    assertEligible(initiator, 'other');
    if (initiator.userId !== request.initiatorUserId || receiver.userId !== request.receiverUserId) throw ApiError.forbidden('Profiles no longer match this request');
    assertActive(receiver, 'self');
    assertActive(initiator, 'other');
    const { bride, groom } = sidesOf(initiator, receiver);

    const existing = await tx.matchRelationship.findFirst({ where: { stage: { not: 'CLOSED' }, OR: [{ brideProfileId: { in: [bride.id, groom.id] } }, { groomProfileId: { in: [bride.id, groom.id] } }] } });
    if (existing) throw ApiError.conflict('One of you already has a confirmed match.', 'ALREADY_MATCHED');

    const now = new Date();
    const relationship = await tx.matchRelationship.create({ data: { requestId: request.id, brideProfileId: bride.id, groomProfileId: groom.id, confirmedAt: now } });
    await tx.profile.updateMany({ where: { id: { in: [bride.id, groom.id] } }, data: { matrimonyStatus: 'MATCHED', matrimonyStatusChangedAt: now } });

    // Close everything else that was open for either member.
    const involved = [initiator.userId, receiver.userId];
    const otherRequests = await tx.matchRequest.findMany({ where: { status: 'PENDING', id: { not: request.id }, OR: [{ initiatorUserId: { in: involved } }, { receiverUserId: { in: involved } }] } });
    if (otherRequests.length) {
      await tx.matchRequest.updateMany({ where: { id: { in: otherRequests.map((r) => r.id) } }, data: { status: 'CANCELLED', respondedAt: now, closeReason: 'MATCHED_WITH_OTHER' } });
    }
    const pendingFollows = await tx.follow.findMany({
      where: { status: 'PENDING', OR: [{ senderId: { in: involved }, receiver: { profile: { isMatrimonial: true } } }, { receiverId: { in: involved }, sender: { profile: { isMatrimonial: true } } }] },
      select: { id: true, senderId: true, receiverId: true },
    });
    if (pendingFollows.length) await tx.follow.updateMany({ where: { id: { in: pendingFollows.map((f) => f.id) } }, data: { status: 'DECLINED' } });

    // The private Wedding Story is created together with the match — it is never public by default.
    const story = await tx.weddingStory.create({
      data: {
        relationshipId: relationship.id,
        brideProfileId: bride.id,
        groomProfileId: groom.id,
        brideName: bride.fullName,
        groomName: groom.fullName,
        matchedAt: now,
        consents: { create: [bride.userId, groom.userId].map((uid) => ({ userId: uid, version: CONSENT_VERSION })) },
      },
    });

    const ids = [bride.id, groom.id];
    await recordLifecycle(tx, [
      { actorId: userId, action: 'MATCH_ACCEPTED', entityType: 'MATCH_REQUEST', entityId: request.id, previousStatus: 'PENDING', newStatus: 'ACCEPTED', profileIds: ids, userIds: involved },
      { actorId: userId, actorRole: 'SYSTEM', action: 'MATCH_CREATED', entityType: 'MATCH', entityId: relationship.id, newStatus: 'MATCHED', profileIds: ids, userIds: involved },
      ...[bride, groom].map((p) => ({ actorId: userId, actorRole: 'SYSTEM', action: 'STATUS_CHANGED', entityType: 'PROFILE', entityId: p.id, previousStatus: p.matrimonyStatus, newStatus: 'MATCHED', reason: 'Mutual match confirmed', profileIds: [p.id], userIds: [p.userId] })),
      { actorId: userId, actorRole: 'SYSTEM', action: 'STORY_CREATED', entityType: 'STORY', entityId: story.id, newStatus: 'AWAITING_CONSENT', profileIds: ids, userIds: involved },
      ...(otherRequests.length || pendingFollows.length
        ? [{ actorId: userId, actorRole: 'SYSTEM', action: 'PENDING_REQUESTS_CLOSED', entityType: 'MATCH', entityId: relationship.id, reason: `${otherRequests.length} match request(s) and ${pendingFollows.length} interest request(s) closed because the members matched`, profileIds: ids, userIds: involved }]
        : []),
    ]);
    return { relationship, story, bride, groom, otherRequests, pendingFollows, involved };
  });

  const { bride, groom, story, otherRequests, pendingFollows, involved } = result;
  const names = new Map([[bride.userId, bride.fullName], [groom.userId, groom.fullName]]);
  const notices = [
    ...[bride, groom].map((p) => ({ userId: p.userId, type: 'MATCH_UPDATE', content: `Congratulations! You and ${firstNameOf(names.get(p.userId === bride.userId ? groom.userId : bride.userId))} confirmed your match ❤️. Your private Wedding Story is ready to review — nothing is public until you both agree.`, link: '/me/story' })),
    // everyone whose request was closed hears a gentle, appropriate reason (first name only, no partner details)
    ...otherRequests.flatMap((r) => [r.initiatorUserId, r.receiverUserId].filter((u) => !involved.includes(u)).map((u) => ({ userId: u, type: 'MATCH_UPDATE', content: 'A match confirmation you were part of was closed because the member found their life partner through MiVanjari.', link: '/matrimonial' }))),
    ...pendingFollows.filter((f) => !involved.includes(f.senderId)).map((f) => ({ userId: f.senderId, type: 'MATCH_UPDATE', content: `Your request was closed: ${firstNameOf(names.get(f.receiverId))} has found their life partner through MiVanjari.`, link: '/matrimonial' })),
  ];
  await notifyAfterCommit(notices);
  return { status: 'ACCEPTED', relationshipId: result.relationship.id, storyId: story.id };
}

/** Sender withdraws a request that has not been answered. */
export async function cancel(userId, requestId) {
  const request = await prisma.matchRequest.findUnique({ where: { id: requestId } });
  if (!request || request.initiatorUserId !== userId) throw ApiError.notFound('Request not found');
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.matchRequest.updateMany({ where: { id: request.id, status: 'PENDING' }, data: { status: 'CANCELLED', respondedAt: new Date(), closeReason: 'WITHDRAWN' } });
    if (!claimed.count) throw ApiError.conflict('This request was already answered or closed.', 'REQUEST_CLOSED');
    await recordLifecycle(tx, { actorId: userId, action: 'MATCH_WITHDRAWN', entityType: 'MATCH_REQUEST', entityId: request.id, previousStatus: 'PENDING', newStatus: 'CANCELLED', profileIds: [request.initiatorProfileId, request.receiverProfileId], userIds: [userId, request.receiverUserId] });
  });
  return { status: 'CANCELLED' };
}

/** Pause / resume / deactivate matchmaking. Partnered members cannot do this themselves. */
export async function setStatus(userId, next) {
  const result = await prisma.$transaction(async (tx) => {
    const p = await tx.profile.findUnique({ where: { userId }, select: profileSelect });
    if (!p) throw ApiError.notFound('Create your profile first');
    await lockProfiles(tx, [p.id]);
    const current = (await tx.profile.findUnique({ where: { id: p.id }, select: { matrimonyStatus: true } })).matrimonyStatus;
    if (isPartnered(current)) throw ApiError.conflict('You have found your match. To change this, ask for a correction from your dashboard.', 'ALREADY_MATCHED');
    if (current === next) return { status: current };
    if (!VOLUNTARY_TRANSITIONS[current]?.includes(next)) throw new ApiError(400, 'BAD_TRANSITION', `You cannot change from ${current} to ${next}`);
    if (next === 'ACTIVE' && (!p.isMatrimonial || !p.isActive)) throw new ApiError(400, 'NOT_MATRIMONIAL', 'Turn your matrimony profile on before resuming.');

    await tx.profile.update({ where: { id: p.id }, data: { matrimonyStatus: next, matrimonyStatusChangedAt: new Date() } });
    if (next !== 'ACTIVE') {
      // Someone who stopped matchmaking should not be left with open confirmations.
      await tx.matchRequest.updateMany({ where: { status: 'PENDING', OR: [{ initiatorUserId: userId }, { receiverUserId: userId }] }, data: { status: 'CANCELLED', respondedAt: new Date(), closeReason: 'MEMBER_UNAVAILABLE' } });
    }
    await recordLifecycle(tx, { actorId: userId, action: 'STATUS_CHANGED', entityType: 'PROFILE', entityId: p.id, previousStatus: current, newStatus: next, reason: 'Changed by the member', profileIds: [p.id], userIds: [userId] });
    return { status: next };
  });
  return result;
}

/** Couple updates: ENGAGED or MARRIED. Either member can record it; the partner is told. */
export async function setStage(userId, stage, weddingDate) {
  const rel = await openRelationshipFor(userId);
  if (!rel) throw ApiError.notFound('You do not have a confirmed match');
  if (!STAGE_TRANSITIONS[rel.stage]?.includes(stage)) throw new ApiError(400, 'BAD_TRANSITION', `The match is already ${rel.stage.toLowerCase()}; it cannot move to ${stage.toLowerCase()}.`);
  await applyStage(rel.id, stage, { actorId: userId, actorRole: 'USER', reason: 'Updated by the couple', weddingDate });
  const partnerUserId = rel.bride.userId === userId ? rel.groom.userId : rel.bride.userId;
  const me = rel.bride.userId === userId ? rel.bride : rel.groom;
  await notifyAfterCommit([{ userId: partnerUserId, type: 'MATCH_UPDATE', content: `${firstNameOf(me.fullName)} updated your status to ${stage === 'ENGAGED' ? 'Engaged 💍' : 'Married 🎉'}.`, fromUserId: userId, link: '/me' }]);
  return { stage };
}

/** Moves a relationship and both profiles together. Also used by admin corrections. */
export async function applyStage(relationshipId, stage, { actorId, actorRole, reason, weddingDate = null }) {
  return prisma.$transaction(async (tx) => {
    const rel = await tx.matchRelationship.findUnique({ where: { id: relationshipId } });
    if (!rel || rel.stage === 'CLOSED') throw ApiError.conflict('This match is closed.', 'MATCH_CLOSED');
    await lockProfiles(tx, [rel.brideProfileId, rel.groomProfileId]);
    const now = new Date();
    await tx.matchRelationship.update({ where: { id: rel.id }, data: { stage, ...(stage === 'ENGAGED' && { engagedAt: now }), ...(stage === 'MARRIED' && { marriedAt: now }) } });
    await tx.profile.updateMany({ where: { id: { in: [rel.brideProfileId, rel.groomProfileId] } }, data: { matrimonyStatus: stage, matrimonyStatusChangedAt: now } });
    if (stage === 'MARRIED' && weddingDate) await tx.weddingStory.updateMany({ where: { relationshipId: rel.id, weddingDate: null }, data: { weddingDate: new Date(weddingDate) } });
    const owners = await tx.profile.findMany({ where: { id: { in: [rel.brideProfileId, rel.groomProfileId] } }, select: { userId: true } });
    await recordLifecycle(tx, {
      actorId, actorRole, action: 'STAGE_CHANGED', entityType: 'MATCH', entityId: rel.id, previousStatus: rel.stage, newStatus: stage, reason,
      profileIds: [rel.brideProfileId, rel.groomProfileId], userIds: owners.map((o) => o.userId),
    });
    return { id: rel.id, stage };
  });
}

/** Asks the admins to review a wrongly confirmed match. Reuses the existing Report queue. */
export async function requestCorrection(userId, reason, details) {
  const rel = await openRelationshipFor(userId);
  if (!rel) throw ApiError.notFound('You do not have a confirmed match');
  const dup = await prisma.report.findFirst({ where: { reporterId: userId, targetType: 'MATCH', targetId: rel.id, status: 'OPEN' }, select: { id: true } });
  if (dup) throw ApiError.conflict('Your correction request is already with the admins.', 'ALREADY_REQUESTED');
  await prisma.$transaction(async (tx) => {
    await tx.report.create({ data: { reporterId: userId, targetType: 'MATCH', targetId: rel.id, reason, details } });
    await recordLifecycle(tx, { actorId: userId, action: 'CORRECTION_REQUESTED', entityType: 'MATCH', entityId: rel.id, reason, profileIds: [rel.brideProfileId, rel.groomProfileId], userIds: [rel.bride.userId, rel.groom.userId] });
  });
  return { requested: true };
}

export async function openRelationshipFor(userId) {
  return prisma.matchRelationship.findFirst({
    where: { stage: { not: 'CLOSED' }, OR: [{ bride: { userId } }, { groom: { userId } }] },
    include: { bride: { select: profileSelect }, groom: { select: profileSelect }, story: { select: { id: true, status: true } } },
  });
}

/** Everything the dashboard needs: my status, open requests both ways, the couple and the story. */
export async function myState(userId) {
  const profile = await prisma.profile.findUnique({ where: { userId }, select: { ...profileSelect, matrimonyStatusChangedAt: true } });
  if (!profile) return { hasProfile: false };
  const [incoming, outgoing, rel] = await Promise.all([
    prisma.matchRequest.findMany({ where: { receiverUserId: userId, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, include: { initiator: { select: profileSelect } } }),
    prisma.matchRequest.findFirst({ where: { initiatorUserId: userId, status: 'PENDING' }, include: { receiver: { select: profileSelect } } }),
    openRelationshipFor(userId),
  ]);
  const partner = rel ? (rel.bride.userId === userId ? rel.groom : rel.bride) : null;
  return {
    hasProfile: true,
    isMatrimonial: profile.isMatrimonial,
    profileStatus: profile.matrimonyStatus,
    status: effectiveStatus(profile.matrimonyStatus, Boolean(outgoing)),
    incoming: incoming.map((r) => ({ id: r.id, createdAt: r.createdAt, from: miniOf(r.initiator) })),
    outgoing: outgoing ? { id: outgoing.id, createdAt: outgoing.createdAt, to: miniOf(outgoing.receiver) } : null,
    relationship: rel ? { id: rel.id, stage: rel.stage, confirmedAt: rel.confirmedAt, engagedAt: rel.engagedAt, marriedAt: rel.marriedAt, partner: miniOf(partner) } : null,
    story: rel?.story || null,
    canRequestCorrection: Boolean(rel),
  };
}

/** For the profile page: can I show the "We Found Our Match" button for this member, and is a request already open? */
export async function stateWith(userId, targetUserId) {
  if (userId === targetUserId) return { canRequest: false };
  const [me, them] = await Promise.all([
    prisma.profile.findUnique({ where: { userId }, select: profileSelect }),
    prisma.profile.findUnique({ where: { userId: targetUserId }, select: profileSelect }),
  ]);
  const base = { canRequest: false, request: null };
  if (!me || !them || !me.isMatrimonial || !them.isMatrimonial || them.isDemo || me.matrimonyStatus !== 'ACTIVE' || them.matrimonyStatus !== 'ACTIVE') return base;
  if (!(me.gender && them.gender && me.gender !== them.gender && ['MALE', 'FEMALE'].includes(me.gender) && ['MALE', 'FEMALE'].includes(them.gender))) return base;
  const open = await prisma.matchRequest.findFirst({ where: { status: 'PENDING', OR: [{ initiatorUserId: userId, receiverUserId: targetUserId }, { initiatorUserId: targetUserId, receiverUserId: userId }] } });
  if (them.accountType === 'PRIVATE' && !(await getRelationship(userId, targetUserId)).connected) return base;
  if (open) return { canRequest: false, request: { id: open.id, direction: open.initiatorUserId === userId ? 'SENT' : 'RECEIVED' } };
  return { canRequest: true, request: null };
}
