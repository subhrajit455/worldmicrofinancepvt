import { Router } from 'express';
import crypto from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { processWebhookEvent } from '../services/paymentConfirmationService.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const webhookRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.clientIp || 'unknown',
  handler: (_req, res) => {
    res.setHeader('Retry-After', '60');
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again later.'
      }
    });
  }
});

const router = Router();

router.use(webhookRateLimiter);

router.post(
  '/',
  validate({ rawBody: true }),
  asyncHandler(async function verifyRazorpayWebhook(req, res) {
    const signature = req.headers['x-razorpay-signature'];
    const eventId = req.headers['x-razorpay-event-id'];

    if (!signature || typeof signature !== 'string') {
      res.status(400).end();
      return;
    }

    const secret = env.RAZORPAY_WEBHOOK_SECRET;
    const expected = crypto
      .createHmac('sha256', secret)
      .update(req.body)
      .digest('hex');

    if (signature.length !== expected.length) {
      res.status(400).end();
      return;
    }

    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
      res.status(400).end();
      return;
    }

    let event;
    try {
      event = JSON.parse(req.body.toString());
    } catch {
      res.status(400).end();
      return;
    }

    const result = await processWebhookEvent(event, eventId);

    if (result.handled === 'ignored' || result.handled === 'duplicate') {
      res.status(200).json({ success: true });
      return;
    }

    res.status(200).json({ success: true });
  })
);

export default router;
