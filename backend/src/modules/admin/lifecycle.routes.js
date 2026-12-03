import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { notifyAfterCommit, recordLifecycle } from '../../services/lifecycle.service.js';
import { ApiError, h, pageResult, paginate } from '../../utils/http.js';
import { applyStage } from '../match/match.service.js';

/**
 * Admin → Matrimony Lifecycle. Mounted inside admin.routes.js (behind requireAuth + adminGate + auditMutations).
 * Admins cannot silently edit a match: every change needs a written reason, writes a LifecycleAudit row
 * (previous status, new status, reason, admin, profiles) and notifies both members.
 */
const router = Router();
const admin = requireRole('ADMIN');
const mod = requireRole('ADMIN', 'MODERATOR');
const done = (res) => (res.locals.audited = true);
const reason = z.string().trim().min(10, 'Please write a reason (at least 10 characters)').max(500);

const who = { select: { id: true, userId: true, fullName: true, gender: true, currentCity: true, profilePhotoUrl: true, matrimonyStatus: true, user: { select: { phone: true, email: true } } } };

/** GET /admin/lifecycle/summary — counts for every lifecycle status */
router.get(
  '/summary',
  mod,
  h(async (_req, res) => {
    const [profiles, requests, matches, stories, corrections] = await Promise.all([
      prisma.profile.groupBy({ by: ['matrimonyStatus'], where: { isMatrimonial: true, isDemo: false }, _count: true }),
      prisma.matchRequest.groupBy({ by: ['status'], _count: true }),
      prisma.matchRelationship.groupBy({ by: ['stage'], _count: true }),
      prisma.weddingStory.groupBy({ by: ['status'], _count: true }),
      prisma.report.count({ where: { targetType: 'MATCH', status: 'OPEN' } }),
    ]);
    const toMap = (rows, key) => Object.fromEntries(rows.map((r) => [r[key], r._count]));
    res.json({ profiles: toMap(profiles, 'matrimonyStatus'), requests: toMap(requests, 'status'), matches: toMap(matches, 'stage'), stories: toMap(stories, 'status'), openCorrections: corrections });
  }),
);

/** GET /admin/lifecycle/profiles?status=ACTIVE|PAUSED|INACTIVE|MATCHED|ENGAGED|MARRIED&q= */
router.get(
  '/profiles',
  mod,
  h(async (req, res) => {
    const { page, limit, skip, take } = paginate(req.query, { defaultLimit: 20 });
    const status = ['ACTIVE', 'PAUSED', 'INACTIVE', 'MATCHED', 'ENGAGED', 'MARRIED'].includes(req.query.status) ? req.query.status : 'ACTIVE';
    const q = String(req.query.q || '').trim().slice(0, 60);
    const where = { isMatrimonial: true, isDemo: false, matrimonyStatus: status, ...(q && { fullName: { contains: q, mode: 'insensitive' } }) };
    const [items, total] = await Promise.all([
      prisma.profile.findMany({ where, orderBy: { matrimonyStatusChangedAt: { sort: 'desc', nulls: 'last' } }, skip, take, select: { id: true, userId: true, fullName: true, gender: true, currentCity: true, profilePhotoUrl: true, matrimonyStatus: true, matrimonyStatusChangedAt: true } }),
      prisma.profile.count({ where }),
    ]);
    res.json(pageResult(items, total, { page, limit }));
  }),
);

/** GET /admin/lifecycle/requests?status=PENDING|REJECTED|CANCELLED|ACCEPTED */
router.get(
  '/requests',
  mod,
  h(async (req, res) => {
    const { page, limit, skip, take } = paginate(req.query, { defaultLimit: 20 });
    const status = ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED'].includes(req.query.status) ? req.query.status : 'PENDING';
    const where = { status };
    const [items, total] = await Promise.all([
      prisma.matchRequest.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take, include: { initiator: who, receiver: who } }),
      prisma.matchRequest.count({ where }),
    ]);
    res.json(pageResult(items, total, { page, limit }));
  }),
);

/** GET /admin/lifecycle/matches?stage=MATCHED|ENGAGED|MARRIED|CLOSED */
router.get(
  '/matches',
  mod,
  h(async (req, res) => {
    const { page, limit, skip, take } = paginate(req.query, { defaultLimit: 20 });
    const stage = ['MATCHED', 'ENGAGED', 'MARRIED', 'CLOSED'].includes(req.query.stage) ? req.query.stage : 'MATCHED';
    const where = { stage };
    const [items, total] = await Promise.all([
      prisma.matchRelationship.findMany({ where, orderBy: { confirmedAt: 'desc' }, skip, take, include: { bride: who, groom: who, story: { select: { id: true, status: true } } } }),
      prisma.matchRelationship.count({ where }),
    ]);
    res.json(pageResult(items, total, { page, limit }));
  }),
);

/** GET /admin/lifecycle/matches/:id — full detail: couple, request, story consents and the audit trail */
router.get(
  '/matches/:id',
  mod,
  h(async (req, res) => {
    const match = await prisma.matchRelationship.findUnique({
      where: { id: req.params.id },
      include: { bride: who, groom: who, request: true, story: { include: { consents: { include: { user: { select: { profile: { select: { fullName: true } } } } } } } } },
    });
    if (!match) throw ApiError.notFound('Match not found');
    const history = await prisma.lifecycleAudit.findMany({
      where: { OR: [{ entityType: 'MATCH', entityId: match.id }, { entityType: 'MATCH_REQUEST', entityId: match.requestId }, ...(match.story ? [{ entityType: 'STORY', entityId: match.story.id }] : [])] },
      orderBy: { createdAt: 'asc' },
    });
    const corrections = await prisma.report.findMany({ where: { targetType: 'MATCH', targetId: match.id }, orderBy: { createdAt: 'desc' } });
    res.json({ ...match, history, corrections });
  }),
);

/** GET /admin/lifecycle/history?entityType=&q= — match confirmation history (newest first) */
router.get(
  '/history',
  mod,
  h(async (req, res) => {
    const { page, limit, skip, take } = paginate(req.query, { defaultLimit: 30, maxLimit: 100 });
    const where = { ...(req.query.entityType && { entityType: String(req.query.entityType).slice(0, 20) }), ...(req.query.entityId && { entityId: String(req.query.entityId).slice(0, 40) }) };
    const [items, total] = await Promise.all([prisma.lifecycleAudit.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }), prisma.lifecycleAudit.count({ where })]);
    // attach names so admins can read the log without looking ids up
    const profileIds = [...new Set(items.flatMap((i) => i.profileIds))];
    const names = new Map((await prisma.profile.findMany({ where: { id: { in: profileIds } }, select: { id: true, fullName: true } })).map((p) => [p.id, p.fullName]));
    res.json(pageResult(items.map((i) => ({ ...i, profileNames: i.profileIds.map((id) => names.get(id) || 'Deleted profile') })), total, { page, limit }));
  }),
);

/** GET /admin/lifecycle/corrections — members asking for a match to be reviewed */
router.get(
  '/corrections',
  mod,
  h(async (req, res) => {
    const { page, limit, skip, take } = paginate(req.query, { defaultLimit: 20 });
    const where = { targetType: 'MATCH', status: req.query.status === 'closed' ? { not: 'OPEN' } : 'OPEN' };
    const [rows, total] = await Promise.all([
      prisma.report.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take, include: { reporter: { select: { profile: { select: { fullName: true, userId: true } } } } } }),
      prisma.report.count({ where }),
    ]);
    res.json(pageResult(rows.map((r) => ({ id: r.id, matchId: r.targetId, reason: r.reason, details: r.details, status: r.status, createdAt: r.createdAt, reporter: r.reporter.profile })), total, { page, limit }));
  }),
);

const closeCorrection = (tx, matchId, adminId) =>
  tx.report.updateMany({ where: { targetType: 'MATCH', targetId: matchId, status: 'OPEN' }, data: { status: 'REVIEWED', resolvedById: adminId, resolvedAt: new Date() } });

/** POST /admin/lifecycle/matches/:id/reverse { reason } — undo a verified wrong confirmation: both profiles return to ACTIVE */
router.post(
  '/matches/:id/reverse',
  admin,
  validate({ body: z.object({ reason }) }),
  h(async (req, res) => {
    const out = await prisma.$transaction(async (tx) => {
      const match = await tx.matchRelationship.findUnique({ where: { id: req.params.id }, include: { bride: who, groom: who, story: { select: { id: true, status: true } } } });
      if (!match) throw ApiError.notFound('Match not found');
      if (match.stage === 'CLOSED') throw ApiError.conflict('This match is already reversed.', 'MATCH_CLOSED');
      const now = new Date();
      await tx.$queryRaw`SELECT id FROM "Profile" WHERE id IN (${match.brideProfileId}, ${match.groomProfileId}) ORDER BY id FOR UPDATE`;
      await tx.matchRelationship.update({ where: { id: match.id }, data: { stage: 'CLOSED', closedAt: now, closedReason: req.body.reason, closedById: req.user.id } });
      await tx.profile.updateMany({ where: { id: { in: [match.brideProfileId, match.groomProfileId] } }, data: { matrimonyStatus: 'ACTIVE', matrimonyStatusChangedAt: now } });
      if (match.story) await tx.weddingStory.update({ where: { id: match.story.id }, data: { status: 'UNPUBLISHED', publishedAt: null, adminNote: 'The match was reversed after a correction review.', reviewedById: req.user.id, reviewedAt: now } });
      await closeCorrection(tx, match.id, req.user.id);
      const ids = [match.brideProfileId, match.groomProfileId];
      const users = [match.bride.userId, match.groom.userId];
      await recordLifecycle(tx, [
        { actorId: req.user.id, actorRole: req.user.role, action: 'MATCH_REVERSED', entityType: 'MATCH', entityId: match.id, previousStatus: match.stage, newStatus: 'CLOSED', reason: req.body.reason, profileIds: ids, userIds: users },
        ...[match.bride, match.groom].map((p) => ({ actorId: req.user.id, actorRole: req.user.role, action: 'STATUS_CHANGED', entityType: 'PROFILE', entityId: p.id, previousStatus: p.matrimonyStatus, newStatus: 'ACTIVE', reason: req.body.reason, profileIds: [p.id], userIds: [p.userId] })),
        ...(match.story ? [{ actorId: req.user.id, actorRole: req.user.role, action: 'STORY_STATUS_CHANGED', entityType: 'STORY', entityId: match.story.id, previousStatus: match.story.status, newStatus: 'UNPUBLISHED', reason: 'Match reversed', profileIds: ids, userIds: users }] : []),
      ]);
      return match;
    });
    done(res);
    await notifyAfterCommit([out.bride, out.groom].map((p) => ({ userId: p.userId, type: 'MATCH_UPDATE', content: 'After a review by our team, your match confirmation was corrected. Your matrimony profile is available again. Your Wedding Story is no longer shown.', link: '/me' })));
    res.json({ ok: true });
  }),
);

/** POST /admin/lifecycle/matches/:id/stage { stage, reason } — approve a legitimate status correction */
router.post(
  '/matches/:id/stage',
  admin,
  validate({ body: z.object({ stage: z.enum(['MATCHED', 'ENGAGED', 'MARRIED']), reason }) }),
  h(async (req, res) => {
    const match = await prisma.matchRelationship.findUnique({ where: { id: req.params.id }, include: { bride: who, groom: who } });
    if (!match) throw ApiError.notFound('Match not found');
    if (match.stage === 'CLOSED') throw ApiError.conflict('This match is closed.', 'MATCH_CLOSED');
    if (match.stage === req.body.stage) throw ApiError.badRequest('The match is already at this stage.');
    await applyStage(match.id, req.body.stage, { actorId: req.user.id, actorRole: req.user.role, reason: req.body.reason });
    await prisma.$transaction((tx) => closeCorrection(tx, match.id, req.user.id));
    done(res);
    await notifyAfterCommit([match.bride, match.groom].map((p) => ({ userId: p.userId, type: 'MATCH_UPDATE', content: `An admin corrected your status to ${req.body.stage.toLowerCase()} after reviewing your request.`, link: '/me' })));
    res.json({ ok: true });
  }),
);

/** POST /admin/lifecycle/corrections/:id/dismiss { reason } — nothing to change */
router.post(
  '/corrections/:id/dismiss',
  mod,
  validate({ body: z.object({ reason }) }),
  h(async (req, res) => {
    const r = await prisma.report.findFirst({ where: { id: req.params.id, targetType: 'MATCH', status: 'OPEN' } });
    if (!r) throw ApiError.notFound('Request not found');
    await prisma.$transaction(async (tx) => {
      await tx.report.update({ where: { id: r.id }, data: { status: 'DISMISSED', resolvedById: req.user.id, resolvedAt: new Date() } });
      await recordLifecycle(tx, { actorId: req.user.id, actorRole: req.user.role, action: 'CORRECTION_DISMISSED', entityType: 'MATCH', entityId: r.targetId, reason: req.body.reason, userIds: [r.reporterId] });
    });
    done(res);
    await notifyAfterCommit([{ userId: r.reporterId, type: 'MATCH_UPDATE', content: 'Our team reviewed your correction request and the match stays as it is.', link: '/me' }]);
    res.json({ ok: true });
  }),
);

// ── Wedding Story review ───────────────────────────────────────────────────
const storyInclude = {
  bride: { select: { fullName: true, profilePhotoUrl: true, photos: { orderBy: { sortOrder: 'asc' }, take: 6, select: { url: true } } } },
  groom: { select: { fullName: true, profilePhotoUrl: true, photos: { orderBy: { sortOrder: 'asc' }, take: 6, select: { url: true } } } },
  photos: { orderBy: { sortOrder: 'asc' } },
  consents: { include: { user: { select: { profile: { select: { fullName: true } } } } } },
};

/** GET /admin/lifecycle/stories?status=PENDING_REVIEW|PUBLISHED|AWAITING_CONSENT|REJECTED|UNPUBLISHED */
router.get(
  '/stories',
  mod,
  h(async (req, res) => {
    const { page, limit, skip, take } = paginate(req.query, { defaultLimit: 20 });
    const status = ['AWAITING_CONSENT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'UNPUBLISHED'].includes(req.query.status) ? req.query.status : 'PENDING_REVIEW';
    const where = { status };
    const [items, total] = await Promise.all([
      prisma.weddingStory.findMany({ where, orderBy: { updatedAt: 'desc' }, skip, take, include: storyInclude }),
      prisma.weddingStory.count({ where }),
    ]);
    res.json(pageResult(items.map((s) => ({ ...s, consents: s.consents.map((c) => ({ id: c.id, name: c.user.profile?.fullName, status: c.status, version: c.version, decidedAt: c.decidedAt, revokedAt: c.revokedAt })) })), total, { page, limit }));
  }),
);

async function reviewStory(req, res, { from, to, action, needNote }) {
  const note = req.body.note?.trim() || null;
  if (needNote && !note) throw ApiError.badRequest('Please write a note for the couple');
  const story = await prisma.$transaction(async (tx) => {
    const s = await tx.weddingStory.findUnique({ where: { id: req.params.id }, include: { consents: true, bride: { select: { userId: true } }, groom: { select: { userId: true } }, relationship: { select: { stage: true } } } });
    if (!s) throw ApiError.notFound('Story not found');
    if (!from.includes(s.status)) throw ApiError.conflict(`This story is ${s.status.replace('_', ' ').toLowerCase()} and cannot be changed this way.`, 'BAD_STATE');
    if (to === 'PUBLISHED') {
      // Publishing needs both consents *right now* — checked again inside the transaction.
      if (s.consents.length !== 2 || !s.consents.every((c) => c.status === 'GRANTED')) throw ApiError.conflict('Both members must consent before a story can be published.', 'CONSENT_MISSING');
      if (s.relationship.stage === 'CLOSED') throw ApiError.conflict('This match was reversed.', 'MATCH_CLOSED');
    }
    const now = new Date();
    await tx.weddingStory.update({ where: { id: s.id }, data: { status: to, adminNote: note, reviewedById: req.user.id, reviewedAt: now, publishedAt: to === 'PUBLISHED' ? now : null } });
    await recordLifecycle(tx, { actorId: req.user.id, actorRole: req.user.role, action, entityType: 'STORY', entityId: s.id, previousStatus: s.status, newStatus: to, reason: note, profileIds: [s.brideProfileId, s.groomProfileId], userIds: [s.bride.userId, s.groom.userId] });
    return s;
  });
  done(res);
  const text = { PUBLISHED: 'Your Wedding Story was approved and is now shown on MiVanjari. Congratulations! 🎉', REJECTED: `Your Wedding Story was not approved${note ? `: ${note}` : '.'} You can edit it and ask for a new review.`, UNPUBLISHED: `Your Wedding Story was taken down${note ? `: ${note}` : '.'}` }[to];
  await notifyAfterCommit([story.bride.userId, story.groom.userId].map((userId) => ({ userId, type: 'STORY_UPDATE', content: text, link: '/me/story' })));
  res.json({ ok: true, status: to });
}

const noteBody = validate({ body: z.object({ note: z.string().trim().max(500).optional() }) });
router.post('/stories/:id/approve', mod, noteBody, h((req, res) => reviewStory(req, res, { from: ['PENDING_REVIEW'], to: 'PUBLISHED', action: 'STORY_APPROVED' })));
router.post('/stories/:id/reject', mod, noteBody, h((req, res) => reviewStory(req, res, { from: ['PENDING_REVIEW', 'PUBLISHED'], to: 'REJECTED', action: 'STORY_REJECTED', needNote: true })));
router.post('/stories/:id/unpublish', mod, noteBody, h((req, res) => reviewStory(req, res, { from: ['PUBLISHED'], to: 'UNPUBLISHED', action: 'STORY_UNPUBLISHED', needNote: true })));

export default router;
