import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireProfile } from '../../middleware/auth.js';
import { requireMatrimonyAccess } from '../../middleware/membership.js';
import { writeLimiter } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import { h } from '../../utils/http.js';
import * as svc from './match.service.js';

/**
 * "We Found Our Match" — match confirmation and matrimony lifecycle.
 * Every route uses the logged-in user (req.user.id); a profile id from the browser is never trusted for ownership.
 */
const router = Router();
router.use(requireAuth, requireProfile);

/** GET /match/me — my lifecycle status, open requests, couple and story */
router.get('/me', h(async (req, res) => res.json(await svc.myState(req.user.id))));

/** GET /match/with/:userId — can I send "We Found Our Match" to this member? */
router.get('/with/:userId', h(async (req, res) => res.json(await svc.stateWith(req.user.id, req.params.userId))));

/** POST /match/requests { targetUserId } — ask a member to confirm the match (paid matrimony members) */
router.post(
  '/requests',
  writeLimiter,
  requireMatrimonyAccess,
  validate({ body: z.object({ targetUserId: z.string().min(1).max(40) }) }),
  h(async (req, res) => res.status(201).json(await svc.createRequest(req.user.id, req.body.targetUserId))),
);

/** POST /match/requests/:id/accept — only the receiver; free for the receiver even without a membership */
router.post('/requests/:id/accept', writeLimiter, h(async (req, res) => res.json(await svc.respond(req.user.id, req.params.id, 'accept'))));
router.post('/requests/:id/reject', writeLimiter, h(async (req, res) => res.json(await svc.respond(req.user.id, req.params.id, 'reject'))));
/** POST /match/requests/:id/cancel — only the sender, while unanswered */
router.post('/requests/:id/cancel', writeLimiter, h(async (req, res) => res.json(await svc.cancel(req.user.id, req.params.id))));

/** PUT /match/status { status } — pause, resume or deactivate matchmaking (not allowed once matched) */
router.put('/status', writeLimiter, validate({ body: z.object({ status: z.enum(['ACTIVE', 'PAUSED', 'INACTIVE']) }) }), h(async (req, res) => res.json(await svc.setStatus(req.user.id, req.body.status))));

/** PUT /match/stage { stage, weddingDate? } — the couple records engagement or marriage */
router.put(
  '/stage',
  writeLimiter,
  validate({ body: z.object({ stage: z.enum(['ENGAGED', 'MARRIED']), weddingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }) }),
  h(async (req, res) => res.json(await svc.setStage(req.user.id, req.body.stage, req.body.weddingDate))),
);

/** POST /match/correction { reason, details? } — ask the admins to review a wrong confirmation */
router.post(
  '/correction',
  writeLimiter,
  validate({ body: z.object({ reason: z.string().trim().min(10).max(300), details: z.string().trim().max(1000).optional() }) }),
  h(async (req, res) => res.status(201).json(await svc.requestCorrection(req.user.id, req.body.reason, req.body.details))),
);

export default router;
