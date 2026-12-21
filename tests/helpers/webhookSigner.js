import crypto from 'node:crypto';
import { env } from '../../backend/src/config/env.js';

export function signWebhookRaw(rawBody, secret = env.RAZORPAY_WEBHOOK_SECRET) {
  const buf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  return crypto.createHmac('sha256', secret).update(buf).digest('hex');
}

export function buildSignedWebhook(payload, { eventId = 'evt_test_001', rawOverride = null } = {}) {
  const rawBody = rawOverride !== null ? rawOverride : JSON.stringify(payload);
  const signature = signWebhookRaw(rawBody);
  return { rawBody, signature, eventId };
}
