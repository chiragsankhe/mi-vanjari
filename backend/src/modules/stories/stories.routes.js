import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireProfile } from '../../middleware/auth.js';
import { writeLimiter } from '../../middleware/rateLimit.js';
import { upload } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';
import { h } from '../../utils/http.js';
import * as svc from './stories.service.js';

/** Wedding Stories. Public routes return only PUBLISHED stories with every consent granted. */
const router = Router();

/** GET /stories/published?page&limit — carousel / list (public) */
router.get('/published', h(async (req, res) => res.json(await svc.listPublished(req.query))));
/** GET /stories/published/:id — full standard story page (public) */
router.get('/published/:id', h(async (req, res) => res.json(await svc.getPublished(req.params.id))));

// ── The couple's own, private side ─────────────────────────────────────────
router.use('/mine', requireAuth, requireProfile);

router.get('/mine', h(async (req, res) => res.json(await svc.myStory(req.user.id))));

router.put(
  '/mine',
  writeLimiter,
  validate({
    body: z.object({
      body: z.string().trim().max(3000).optional(),
      weddingDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal('')]).optional(),
    }),
  }),
  h(async (req, res) => res.json(await svc.editStory(req.user.id, req.body))),
);

/** PUT /stories/mine/consent { grant } — my own decision about public display; the partner decides separately */
router.put('/mine/consent', writeLimiter, validate({ body: z.object({ grant: z.boolean() }) }), h(async (req, res) => res.json(await svc.setConsent(req.user.id, req.body.grant))));

/** POST /stories/mine/photos — optional extra photos (multipart "photos", body.kind = COUPLE | WEDDING | OTHER) */
router.post('/mine/photos', writeLimiter, upload.array('photos'), h(async (req, res) => res.json(await svc.addPhotos(req.user.id, req.files, req.body?.kind))));
router.delete('/mine/photos/:photoId', writeLimiter, h(async (req, res) => res.json(await svc.removePhoto(req.user.id, req.params.photoId))));

export default router;
