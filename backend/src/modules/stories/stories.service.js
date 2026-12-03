import { prisma } from '../../lib/prisma.js';
import { deleteImage, saveImage } from '../../lib/storage.js';
import { CONSENT_TEXT, CONSENT_VERSION, adminNotices, firstNameOf, notifyAfterCommit, recordLifecycle } from '../../services/lifecycle.service.js';
import { ApiError, pageResult, paginate } from '../../utils/http.js';

export const MAX_STORY_PHOTOS = 8;
const PHOTO_KINDS = ['COUPLE', 'WEDDING', 'OTHER'];
const ADMIN_LINK = '/admin?tab=lifecycle&sub=stories';

const personSelect = {
  id: true,
  userId: true,
  fullName: true,
  profilePhotoUrl: true,
  photos: { orderBy: { sortOrder: 'asc' }, take: 6, select: { id: true, url: true } },
};
const storyInclude = {
  bride: { select: personSelect },
  groom: { select: personSelect },
  photos: { orderBy: { sortOrder: 'asc' } },
  consents: true,
  relationship: { select: { id: true, stage: true } },
};

/**
 * Profile photos are REFERENCED, not copied: the story shows each member's current profile photos by URL.
 * If a member has none, the page shows a placeholder and they may add a photo to the story.
 */
function photosOf(person) {
  const urls = person.photos?.map((p) => p.url) || [];
  if (!urls.length && person.profilePhotoUrl) urls.push(person.profilePhotoUrl);
  return urls;
}

const excerpt = (text, n = 170) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** What the public (and the carousel) may see. Only called for PUBLISHED stories with both consents granted. */
function publicShape(s, { full = false } = {}) {
  const bridePhotos = photosOf(s.bride);
  const groomPhotos = photosOf(s.groom);
  const base = {
    id: s.id,
    title: s.title,
    brideName: s.brideName,
    groomName: s.groomName,
    bridePhoto: bridePhotos[0] || null,
    groomPhoto: groomPhotos[0] || null,
    excerpt: excerpt(s.body),
    matchedAt: s.matchedAt,
    weddingDate: s.weddingDate,
    publishedAt: s.publishedAt,
  };
  if (!full) return base;
  return {
    ...base,
    body: s.body,
    bridePhotos,
    groomPhotos,
    extraPhotos: s.photos.map((p) => ({ id: p.id, url: p.url, kind: p.kind })),
  };
}

/** Defence in depth: a story is public only if it is PUBLISHED *and* every consent is currently GRANTED. */
const PUBLIC_WHERE = {
  status: 'PUBLISHED',
  relationship: { stage: { not: 'CLOSED' } },
  consents: { some: {}, every: { status: 'GRANTED' } },
  bride: { user: { isBanned: false } },
  groom: { user: { isBanned: false } },
};

export async function listPublished(q) {
  const { page, limit, skip, take } = paginate(q, { defaultLimit: 8, maxLimit: 24 });
  const [rows, total] = await Promise.all([
    prisma.weddingStory.findMany({ where: PUBLIC_WHERE, orderBy: { publishedAt: 'desc' }, skip, take, include: storyInclude }),
    prisma.weddingStory.count({ where: PUBLIC_WHERE }),
  ]);
  return pageResult(rows.map((s) => publicShape(s)), total, { page, limit });
}

export async function getPublished(id) {
  const s = await prisma.weddingStory.findFirst({ where: { id, ...PUBLIC_WHERE }, include: storyInclude });
  if (!s) throw ApiError.notFound('This story is not available');
  return publicShape(s, { full: true });
}

async function myStoryRow(userId) {
  const profile = await prisma.profile.findUnique({ where: { userId }, select: { id: true } });
  if (!profile) return null;
  return prisma.weddingStory.findFirst({
    where: { OR: [{ brideProfileId: profile.id }, { groomProfileId: profile.id }], relationship: { stage: { not: 'CLOSED' } } },
    include: storyInclude,
    orderBy: { createdAt: 'desc' },
  });
}

/** Private view for the two members (the "preview" in their dashboard). */
function privateShape(s, userId) {
  const mine = s.consents.find((c) => c.userId === userId);
  const partner = s.consents.find((c) => c.userId !== userId);
  const bridePhotos = photosOf(s.bride);
  const groomPhotos = photosOf(s.groom);
  return {
    id: s.id,
    status: s.status,
    title: s.title,
    brideName: s.brideName,
    groomName: s.groomName,
    body: s.body,
    weddingDate: s.weddingDate,
    matchedAt: s.matchedAt,
    publishedAt: s.publishedAt,
    adminNote: s.status === 'REJECTED' || s.status === 'UNPUBLISHED' ? s.adminNote : null,
    bridePhotos,
    groomPhotos,
    bridePhoto: bridePhotos[0] || null,
    groomPhoto: groomPhotos[0] || null,
    extraPhotos: s.photos.map((p) => ({ id: p.id, url: p.url, kind: p.kind, mine: p.uploadedByUserId === userId })),
    maxPhotos: MAX_STORY_PHOTOS,
    isBride: s.bride.userId === userId,
    consent: { text: CONSENT_TEXT, version: CONSENT_VERSION, mine: mine?.status || 'PENDING', mineAt: mine?.decidedAt || null, partner: partner?.status || 'PENDING' },
    partnerFirstName: firstNameOf(s.bride.userId === userId ? s.groomName : s.brideName),
  };
}

export async function myStory(userId) {
  const s = await myStoryRow(userId);
  if (!s) throw ApiError.notFound('You do not have a Wedding Story yet. It is created when you and your partner confirm your match.');
  return privateShape(s, userId);
}

const partnerOf = (s, userId) => (s.bride.userId === userId ? s.groom : s.bride);

/**
 * Re-evaluates status after a consent or content change (always inside the caller's transaction):
 *  • not everyone has consented → a story waiting for review or already live goes back to AWAITING_CONSENT, private;
 *  • everyone consented → AWAITING_CONSENT goes to PENDING_REVIEW (an admin still has to approve — nothing publishes itself).
 *  • content changed after review/publication → back to PENDING_REVIEW for a new check.
 */
async function reconcile(tx, storyId, { contentChanged = false } = {}) {
  const s = await tx.weddingStory.findUnique({ where: { id: storyId }, include: { consents: true } });
  const all = s.consents.length === 2 && s.consents.every((c) => c.status === 'GRANTED');
  let next = s.status;
  if (!all) {
    if (['PENDING_REVIEW', 'PUBLISHED'].includes(s.status)) next = 'AWAITING_CONSENT';
  } else if (s.status === 'AWAITING_CONSENT') next = 'PENDING_REVIEW';
  else if (contentChanged && ['PUBLISHED', 'REJECTED', 'UNPUBLISHED'].includes(s.status)) next = 'PENDING_REVIEW';
  if (next !== s.status) {
    await tx.weddingStory.update({ where: { id: s.id }, data: { status: next, ...(next !== 'PUBLISHED' && { publishedAt: null }) } });
  }
  return { from: s.status, to: next, all };
}

/** A member decides whether their name, photos and story may be public. Independent of the partner. */
export async function setConsent(userId, grant) {
  const s = await myStoryRow(userId);
  if (!s) throw ApiError.notFound('Story not found');
  const mine = s.consents.find((c) => c.userId === userId);
  if (!mine) throw ApiError.forbidden('This story is not yours');
  const previous = mine.status;
  const status = grant ? 'GRANTED' : previous === 'GRANTED' ? 'REVOKED' : 'DECLINED';
  if (previous === status) return privateShape(s, userId);

  const outcome = await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.weddingStoryConsent.update({ where: { id: mine.id }, data: { status, version: CONSENT_VERSION, decidedAt: now, revokedAt: status === 'REVOKED' ? now : null } });
    const r = await reconcile(tx, s.id);
    await recordLifecycle(tx, [
      { actorId: userId, action: grant ? 'STORY_CONSENT_GRANTED' : status === 'REVOKED' ? 'STORY_CONSENT_REVOKED' : 'STORY_CONSENT_DECLINED', entityType: 'STORY', entityId: s.id, previousStatus: previous, newStatus: status, profileIds: [s.brideProfileId, s.groomProfileId], userIds: [s.bride.userId, s.groom.userId] },
      ...(r.from !== r.to ? [{ actorId: userId, actorRole: 'SYSTEM', action: 'STORY_STATUS_CHANGED', entityType: 'STORY', entityId: s.id, previousStatus: r.from, newStatus: r.to, reason: grant ? 'Both members consented' : 'A member did not agree / withdrew consent', profileIds: [s.brideProfileId, s.groomProfileId], userIds: [s.bride.userId, s.groom.userId] }] : []),
    ]);
    return r;
  });

  const partner = partnerOf(s, userId);
  const me = s.bride.userId === userId ? s.brideName : s.groomName;
  const notices = [];
  if (grant) notices.push({ userId: partner.userId, type: 'STORY_UPDATE', content: `${firstNameOf(me)} agreed to share your Wedding Story. ${outcome.all ? 'You both agreed — it is now with the admins for review.' : 'Please review it and give your own consent.'}`, fromUserId: userId, link: '/me/story' });
  else notices.push({ userId: partner.userId, type: 'STORY_UPDATE', content: `${firstNameOf(me)} chose not to make your Wedding Story public. It stays private.`, fromUserId: userId, link: '/me/story' });
  if (outcome.to === 'PENDING_REVIEW' && outcome.from !== 'PENDING_REVIEW') notices.push(...(await adminNotices('A Wedding Story is ready for review.', ADMIN_LINK)));
  await notifyAfterCommit(notices);
  return myStory(userId);
}

/** Edit the couple's own words / wedding date. The partner is asked to look again (consent covers the text they saw). */
export async function editStory(userId, { body, weddingDate }) {
  const s = await myStoryRow(userId);
  if (!s) throw ApiError.notFound('Story not found');
  const data = {};
  if (body !== undefined) data.body = body || null;
  if (weddingDate !== undefined) data.weddingDate = weddingDate ? new Date(weddingDate) : null;
  if (!Object.keys(data).length) return privateShape(s, userId);
  await prisma.$transaction(async (tx) => {
    await tx.weddingStory.update({ where: { id: s.id }, data });
    await afterContentChange(tx, s, userId, 'STORY_EDITED');
  });
  await notifyPartnerOfEdit(s, userId);
  return myStory(userId);
}

/** The editor keeps their consent; the partner must agree again to the changed content. */
async function afterContentChange(tx, s, userId, action) {
  const partnerConsent = s.consents.find((c) => c.userId !== userId);
  if (partnerConsent?.status === 'GRANTED') await tx.weddingStoryConsent.update({ where: { id: partnerConsent.id }, data: { status: 'PENDING', decidedAt: null, revokedAt: null } });
  const r = await reconcile(tx, s.id, { contentChanged: true });
  await recordLifecycle(tx, { actorId: userId, action, entityType: 'STORY', entityId: s.id, previousStatus: r.from, newStatus: r.to, profileIds: [s.brideProfileId, s.groomProfileId], userIds: [s.bride.userId, s.groom.userId] });
}

async function notifyPartnerOfEdit(s, userId) {
  const partner = partnerOf(s, userId);
  const me = s.bride.userId === userId ? s.brideName : s.groomName;
  await notifyAfterCommit([{ userId: partner.userId, type: 'STORY_UPDATE', content: `${firstNameOf(me)} changed your Wedding Story. Please review it and confirm your consent again.`, fromUserId: userId, link: '/me/story' }]);
}

/** Optional extra photos. Profile photos remain the default; nobody has to upload anything. */
export async function addPhotos(userId, files, kind) {
  const s = await myStoryRow(userId);
  if (!s) throw ApiError.notFound('Story not found');
  if (!files?.length) throw ApiError.badRequest('Please choose at least one photo');
  if (s.photos.length + files.length > MAX_STORY_PHOTOS) throw ApiError.badRequest(`A story can have up to ${MAX_STORY_PHOTOS} extra photos.`);
  const k = PHOTO_KINDS.includes(kind) ? kind : 'OTHER';
  let order = s.photos.reduce((m, p) => Math.max(m, p.sortOrder), -1);
  const saved = [];
  for (const file of files) saved.push(await saveImage(file, 'stories'));
  await prisma.$transaction(async (tx) => {
    for (const img of saved) {
      await tx.weddingStoryPhoto.create({ data: { storyId: s.id, uploadedByUserId: userId, kind: k, url: img.url, blurUrl: img.blurUrl, storageKey: img.key, sortOrder: ++order } });
    }
    await afterContentChange(tx, s, userId, 'STORY_PHOTOS_ADDED');
  });
  await notifyPartnerOfEdit(s, userId);
  return myStory(userId);
}

export async function removePhoto(userId, photoId) {
  const s = await myStoryRow(userId);
  if (!s) throw ApiError.notFound('Story not found');
  const photo = s.photos.find((p) => p.id === photoId && p.uploadedByUserId === userId);
  if (!photo) throw ApiError.notFound('Photo not found');
  await prisma.weddingStoryPhoto.delete({ where: { id: photo.id } });
  await deleteImage(photo.storageKey);
  return myStory(userId);
}
