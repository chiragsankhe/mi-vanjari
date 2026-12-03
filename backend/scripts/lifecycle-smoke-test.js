/**
 * Integration test for the matrimony lifecycle + Wedding Stories (runs the real services on a real database).
 *   node scripts/lifecycle-smoke-test.js
 * Refuses to run unless the database is local. Creates its own throw-away users and deletes them at the end.
 */
import assert from 'node:assert/strict';
import { env } from '../src/config/env.js';

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(env.DATABASE_URL)) {
  console.error('Refusing to run: DATABASE_URL is not a local database.');
  process.exit(1);
}

const { prisma } = await import('../src/lib/prisma.js');
const match = await import('../src/modules/match/match.service.js');
const stories = await import('../src/modules/stories/stories.service.js');
const mat = await import('../src/modules/matrimonial/matrimonial.service.js');
const follow = await import('../src/modules/follow/follow.service.js');
const { getRelationship } = await import('../src/services/privacy.service.js');

const TAG = `lt${Date.now()}`;
const made = [];
let n = 0;
const results = [];
async function t(name, fn) {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (e) {
    results.push(['FAIL', name, e.message]);
  }
}
const rejects = async (p, code) => {
  try {
    await p;
  } catch (e) {
    if (code) assert.equal(e.code, code, `expected ${code}, got ${e.code}: ${e.message}`);
    return;
  }
  assert.fail(`expected rejection${code ? ` ${code}` : ''}`);
};

async function member(name, gender, extra = {}) {
  n += 1;
  const user = await prisma.user.create({ data: { phone: `+9199${String(Date.now()).slice(-6)}${n}0`.slice(0, 13), intents: ['MATRIMONY'] } });
  const profile = await prisma.profile.create({
    data: {
      userId: user.id, fullName: `${name} ${TAG}`, gender, currentCity: 'Palghar', currentState: 'Maharashtra', isMatrimonial: true, isVerified: true, accountType: 'PUBLIC',
      dateOfBirth: new Date('1996-05-05'), profilePhotoUrl: `https://img.test/${name}.webp`, profilePhotoBlurUrl: `https://img.test/${name}-b.webp`,
      photos: { create: [{ url: `https://img.test/${name}-1.webp`, blurUrl: 'b1' }, { url: `https://img.test/${name}-2.webp`, blurUrl: 'b2' }] }, ...extra,
    },
  });
  made.push(user.id);
  return { user, profile, id: user.id };
}

try {
  const groom = await member('Groom', 'MALE');
  const bride = await member('Bride', 'FEMALE');
  const groom2 = await member('Groomtwo', 'MALE');
  const bride2 = await member('Bridetwo', 'FEMALE');
  const stranger = await member('Stranger', 'MALE');
  const outsider = await member('Outsider', 'FEMALE');

  await t('self-match is rejected', () => rejects(match.createRequest(groom.id, groom.id), 'SELF_MATCH'));
  await t('same-gender request is rejected', () => rejects(match.createRequest(groom.id, groom2.id), 'MATCH_GENDER'));

  let req1;
  await t('groom sends a match request; profiles stay available (pending hides nobody)', async () => {
    req1 = await match.createRequest(groom.id, bride.id);
    assert.equal(req1.status, 'PENDING');
    const rows = await mat.browse(stranger.id, { gender: 'FEMALE', limit: 50 });
    assert.ok(rows.items.some((c) => c.userId === bride.id), 'bride still listed while pending');
    const s = await match.myState(groom.id);
    assert.equal(s.status, 'MATCH_CONFIRMATION_PENDING');
    assert.equal(s.profileStatus, 'ACTIVE');
  });
  await t('bride is notified in-app', async () => {
    const note = await prisma.notification.findFirst({ where: { userId: bride.id, type: 'MATCH_REQUEST' } });
    assert.ok(note);
  });
  await t('duplicate request is rejected', () => rejects(match.createRequest(groom.id, bride.id), 'PENDING_EXISTS'));
  await t('sender cannot send a second conflicting request', () => rejects(match.createRequest(groom.id, bride2.id), 'PENDING_EXISTS'));
  await t('reverse request must be accepted instead', () => rejects(match.createRequest(bride.id, groom.id), 'REVERSE_PENDING'));
  await t('sender cannot accept their own request', () => rejects(match.respond(groom.id, req1.id, 'accept'), 'NOT_FOUND'));
  await t('a stranger cannot accept', () => rejects(match.respond(outsider.id, req1.id, 'accept'), 'NOT_FOUND'));
  await t('bride (receiver) can receive another suitor request too', async () => {
    const other = await match.createRequest(groom2.id, bride.id);
    assert.equal(other.status, 'PENDING');
  });

  // a follow request that will be auto-closed on match
  await prisma.profile.update({ where: { userId: bride.id }, data: { accountType: 'PRIVATE' } });
  await follow.follow(stranger.id, bride.id);
  await prisma.profile.update({ where: { userId: bride.id }, data: { accountType: 'PUBLIC' } });
  // existing accepted connection + message that must survive
  await prisma.follow.create({ data: { senderId: outsider.id, receiverId: groom.id, status: 'ACCEPTED', approvedByOwner: true } });
  const [p1, p2] = [outsider.id, groom.id].sort();
  const convo = await prisma.conversation.create({ data: { participant1Id: p1, participant2Id: p2 } });
  await prisma.message.create({ data: { conversationId: convo.id, senderId: outsider.id, receiverId: groom.id, content: 'hello history' } });

  await t('bride rejects a different request: both stay available', async () => {
    const stray = await prisma.matchRequest.findFirst({ where: { initiatorUserId: groom2.id, status: 'PENDING' } });
    await match.respond(bride.id, stray.id, 'reject');
    const g = await prisma.profile.findUnique({ where: { userId: groom2.id } });
    const b = await prisma.profile.findUnique({ where: { userId: bride.id } });
    assert.equal(g.matrimonyStatus, 'ACTIVE');
    assert.equal(b.matrimonyStatus, 'ACTIVE');
    const row = await prisma.matchRequest.findUnique({ where: { id: stray.id } });
    assert.equal(row.status, 'REJECTED');
  });
  await t('rejected sender may try someone else after a rejection (bride2)', async () => {
    const r = await match.createRequest(groom2.id, bride2.id);
    await match.cancel(groom2.id, r.id);
  });

  let accepted;
  await t('concurrent accepts: exactly one wins', async () => {
    const outcomes = await Promise.allSettled([match.respond(bride.id, req1.id, 'accept'), match.respond(bride.id, req1.id, 'accept')]);
    assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 1);
    accepted = outcomes.find((o) => o.status === 'fulfilled').value;
    assert.equal(await prisma.matchRelationship.count({ where: { requestId: req1.id } }), 1);
    assert.equal(await prisma.weddingStory.count({ where: { relationshipId: accepted.relationshipId } }), 1);
  });
  await t('both profiles are MATCHED; accounts untouched', async () => {
    for (const m of [groom, bride]) {
      const p = await prisma.profile.findUnique({ where: { userId: m.id }, include: { user: true } });
      assert.equal(p.matrimonyStatus, 'MATCHED');
      assert.equal(p.isActive, true);
      assert.equal(p.user.isBanned, false);
      assert.ok(await prisma.user.findUnique({ where: { id: m.id } }));
    }
  });
  await t('both vanish from search', async () => {
    const f = await mat.browse(stranger.id, { gender: 'FEMALE', limit: 50 });
    assert.ok(!f.items.some((c) => c.userId === bride.id));
    const m = await mat.browse(outsider.id, { gender: 'MALE', limit: 50 });
    assert.ok(!m.items.some((c) => c.userId === groom.id));
  });
  await t('new interest request to a matched profile is refused (backend)', () => rejects(follow.follow(outsider.id, bride.id), 'PROFILE_MATCHED'));
  await t('matched member cannot send new interest requests', () => rejects(follow.follow(groom.id, bride2.id), 'SELF_MATCHED'));
  await t('contact (family) request to matched profile is refused', () => rejects(mat.requestFamilyContact(outsider.id, bride.id), 'PROFILE_MATCHED'));
  await t('shortlisting a matched profile is refused', () => rejects(mat.toggleShortlist(outsider.id, bride.id), 'PROFILE_MATCHED'));
  await t('old profile link shows the matched notice only', async () => {
    const rel = await getRelationship(outsider.id, bride.id);
    const d = await mat.detail(await prisma.user.findUnique({ where: { id: outsider.id } }), bride.id, rel);
    assert.equal(d.matchedNotice, true);
    assert.ok(!d.fullName && !d.familyContacts && !d.photos);
  });
  await t('pending interest request was closed and existing conversation kept', async () => {
    const f = await prisma.follow.findFirst({ where: { senderId: stranger.id, receiverId: bride.id } });
    assert.equal(f.status, 'DECLINED');
    assert.equal(await prisma.message.count({ where: { conversationId: convo.id } }), 1);
    assert.equal((await prisma.follow.findFirst({ where: { senderId: outsider.id, receiverId: groom.id } })).status, 'ACCEPTED');
  });
  await t('other pending match request for the bride was cancelled', async () => {
    assert.equal(await prisma.matchRequest.count({ where: { status: 'PENDING', OR: [{ initiatorUserId: { in: [groom.id, bride.id] } }, { receiverUserId: { in: [groom.id, bride.id] } }] } }), 0);
  });
  await t('matched member cannot start another match', () => rejects(match.createRequest(groom2.id, bride.id), 'ALREADY_MATCHED'));
  await t('matched member cannot change status themselves', () => rejects(match.setStatus(bride.id, 'PAUSED'), 'ALREADY_MATCHED'));

  let story;
  await t('wedding story auto-created, private, with both profile photos referenced', async () => {
    story = await stories.myStory(bride.id);
    assert.equal(story.status, 'AWAITING_CONSENT');
    assert.equal(story.title, 'We Found Our Match ❤️');
    assert.equal(story.brideName, `Bride ${TAG}`);
    assert.equal(story.bridePhotos.length, 2);
    assert.equal(story.groomPhotos.length, 2);
    assert.equal(story.extraPhotos.length, 0); // nothing uploaded, nothing duplicated
    assert.equal(await prisma.weddingStoryPhoto.count({ where: { storyId: story.id } }), 0);
    const pub = await stories.listPublished({});
    assert.ok(!pub.items.some((s) => s.id === story.id));
  });
  await t('one consent alone cannot publish', async () => {
    await stories.setConsent(bride.id, true);
    const s = await prisma.weddingStory.findUnique({ where: { id: story.id } });
    assert.equal(s.status, 'AWAITING_CONSENT');
  });
  await t('both consent → PENDING_REVIEW, still not public until admin approves', async () => {
    await stories.setConsent(groom.id, true);
    assert.equal((await prisma.weddingStory.findUnique({ where: { id: story.id } })).status, 'PENDING_REVIEW');
    assert.equal((await stories.listPublished({})).items.some((s) => s.id === story.id), false);
  });
  await t('editing the story asks the partner to consent again', async () => {
    await stories.editStory(groom.id, { body: 'We met through family and knew at once.' });
    const row = await prisma.weddingStory.findUnique({ where: { id: story.id }, include: { consents: true } });
    assert.equal(row.status, 'AWAITING_CONSENT');
    assert.equal(row.consents.find((c) => c.userId === bride.id).status, 'PENDING');
    await stories.setConsent(bride.id, true);
  });
  await t('admin publishes → appears in carousel list with same standard shape', async () => {
    await prisma.weddingStory.update({ where: { id: story.id }, data: { status: 'PUBLISHED', publishedAt: new Date() } });
    const pub = await stories.listPublished({});
    const card = pub.items.find((s) => s.id === story.id);
    assert.ok(card && card.bridePhoto && card.groomPhoto && card.excerpt);
    const full = await stories.getPublished(story.id);
    assert.equal(full.bridePhotos.length, 2);
  });
  await t('revoked consent removes the story from public view', async () => {
    await stories.setConsent(bride.id, false);
    assert.equal((await stories.listPublished({})).items.some((s) => s.id === story.id), false);
    await rejects(stories.getPublished(story.id));
    const row = await prisma.weddingStory.findUnique({ where: { id: story.id }, include: { consents: true } });
    assert.equal(row.consents.find((c) => c.userId === bride.id).status, 'REVOKED');
    assert.ok(row.consents.find((c) => c.userId === bride.id).revokedAt);
  });
  await t('couple can record engagement then marriage; invalid transition refused', async () => {
    await match.setStage(bride.id, 'ENGAGED');
    await match.setStage(groom.id, 'MARRIED', '2027-02-14');
    await rejects(match.setStage(groom.id, 'ENGAGED'), 'BAD_TRANSITION');
    assert.equal((await prisma.profile.findUnique({ where: { userId: groom.id } })).matrimonyStatus, 'MARRIED');
  });
  await t('audit trail has previous/new status for every change', async () => {
    const rows = await prisma.lifecycleAudit.findMany({ where: { userIds: { has: bride.id } } });
    const actions = new Set(rows.map((r) => r.action));
    for (const a of ['MATCH_REQUESTED', 'MATCH_ACCEPTED', 'MATCH_CREATED', 'STATUS_CHANGED', 'STORY_CREATED', 'STORY_CONSENT_GRANTED', 'STORY_CONSENT_REVOKED', 'STAGE_CHANGED']) assert.ok(actions.has(a), `missing ${a}`);
    const sc = rows.find((r) => r.action === 'STAGE_CHANGED');
    assert.ok(sc.previousStatus && sc.newStatus && sc.reason);
  });

  // pause / resume
  await t('pause removes from search; resume brings back; transitions validated', async () => {
    await match.setStatus(stranger.id, 'PAUSED');
    const f = await mat.browse(outsider.id, { gender: 'MALE', limit: 50 });
    assert.ok(!f.items.some((c) => c.userId === stranger.id));
    await rejects(match.createRequest(stranger.id, bride2.id), 'NOT_AVAILABLE');
    await rejects(follow.follow(stranger.id, bride2.id), 'SELF_UNAVAILABLE');
    await match.setStatus(stranger.id, 'ACTIVE');
    const g = await mat.browse(outsider.id, { gender: 'MALE', limit: 50 });
    assert.ok(g.items.some((c) => c.userId === stranger.id));
  });

  // admin reverse (service-level equivalent of the route's transaction is exercised through applyStage + manual state)
  await t('unauthorised stage helper cannot reopen a closed match', async () => {
    await prisma.matchRelationship.update({ where: { id: accepted.relationshipId }, data: { stage: 'CLOSED' } });
    await rejects(match.applyStage(accepted.relationshipId, 'ENGAGED', { actorId: groom.id, actorRole: 'USER', reason: 'x' }), 'MATCH_CLOSED');
  });
} finally {
  // clean up everything this test created
  const users = made;
  const profiles = (await prisma.profile.findMany({ where: { userId: { in: users } }, select: { id: true } })).map((p) => p.id);
  await prisma.lifecycleAudit.deleteMany({ where: { OR: [{ userIds: { hasSome: users } }, { profileIds: { hasSome: profiles } }] } });
  await prisma.weddingStory.deleteMany({ where: { OR: [{ brideProfileId: { in: profiles } }, { groomProfileId: { in: profiles } }] } });
  await prisma.matchRelationship.deleteMany({ where: { OR: [{ brideProfileId: { in: profiles } }, { groomProfileId: { in: profiles } }] } });
  await prisma.matchRequest.deleteMany({ where: { OR: [{ initiatorUserId: { in: users } }, { receiverUserId: { in: users } }] } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
}

for (const r of results) console.log(r[0], '-', r[1], r[2] ? `\n      ${r[2]}` : '');
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
