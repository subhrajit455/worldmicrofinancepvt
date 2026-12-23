import { env } from '../../../config/env.js';

export const mockProvider = {
  name: 'mock',

  async send({ channel, to, message }) {
    if (env.NODE_ENV === 'production') {
      throw new Error(
        'mockProvider cannot be used in production. Set WHATSAPP_PROVIDER=fast2sms.'
      );
    }
    const lastFour = String(to || '').slice(-4);
    const otp = message.match(/\b\d{6}\b/)?.[0] ?? 'N/A';
    console.info(
      `[mockProvider] channel=${channel} to=******${lastFour} otp=${otp}`
    );
    return { ok: true, providerMessageId: `mock_${Date.now()}` };
  }
};
