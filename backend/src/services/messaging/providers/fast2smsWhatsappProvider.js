

import { toTenDigitIndian } from '../config/phone.js';

const FAST2SMS_WHATSAPP_ENDPOINT = 'https://www.fast2sms.com/dev/whatsapp';
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

/**
 * Create a Fast2SMS WhatsApp provider bound to explicit config and fetch implementation.
 */
export function createFast2SmsWhatsappProvider(getConfig, fetchFn = globalThis.fetch) {
  return {
    name: 'fast2sms',

    async send({ to, variableValues, messageId }) {
      const config = await getConfig();
      const nationalNumber = toTenDigitIndian(to);
      if (!INDIAN_MOBILE_REGEX.test(nationalNumber)) {
        return { ok: false, errorCode: 'INVALID_PHONE' };
      }

      const resolvedMessageId = messageId || config.otpMessageId;
      if (!config.apiKey || !resolvedMessageId) {
        return { ok: false, errorCode: 'FAST2SMS_NOT_CONFIGURED' };
      }

      const params = new URLSearchParams({
        message_id: String(resolvedMessageId),
        numbers: nationalNumber
      });

      if (config.phoneNumberId) {
        params.set('phone_number_id', String(config.phoneNumberId));
      }

      if (variableValues !== undefined && variableValues !== '') {
        params.set('variables_values', String(variableValues));
      }

      const url = `${FAST2SMS_WHATSAPP_ENDPOINT}?${params.toString()}`;

      let response;
      try {
        response = await fetchFn(url, {
          method: 'GET',
          headers: {
            Authorization: config.apiKey,
            Accept: 'application/json'
          },
          signal: AbortSignal.timeout(10000)
        });
      } catch (err) {
        console.error(`Fast2SMS WhatsApp request failed: error=${err.name || 'FETCH_ERROR'}`);
        return { ok: false, errorCode: 'FAST2SMS_NETWORK_ERROR' };
      }

      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      const isSuccess =
        response.ok && (payload?.status === true || payload?.return === true);

      if (!isSuccess) {
        console.error(`Fast2SMS WhatsApp rejected request: httpStatus=${response.status}`);
        return { ok: false, errorCode: `FAST2SMS_HTTP_${response.status}` };
      }

      return {
        ok: true,
        providerMessageId: payload.request_id ? String(payload.request_id) : undefined
      };
    }
  };
}

export const fast2smsWhatsappProvider = createFast2SmsWhatsappProvider(async () => {
  const { env } = await import('../../../config/env.js');
  return {
    apiKey: env.FAST2SMS_API_KEY,
    phoneNumberId: env.FAST2SMS_WHATSAPP_PHONE_NUMBER_ID,
    otpMessageId: env.FAST2SMS_WHATSAPP_OTP_MESSAGE_ID
  };
});
