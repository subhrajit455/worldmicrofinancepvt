import { env } from '../../config/env.js';
import { getProvider } from './providers/index.js';
import { renderTemplate } from './config/messageTemplates.js';
import { toInternationalFormat } from './config/phone.js';

export async function sendMessage({ channel, to, templateKey, variables }) {
  try {
    const provider = getProvider(env.SMS_PROVIDER);
    const international = toInternationalFormat(to);
    const message = renderTemplate(channel, templateKey, variables);
    const result = await provider.send({ channel, to: international, message });
    return {
      ok: result.ok === true,
      providerMessageId: result.providerMessageId || undefined,
      errorCode: result.errorCode || undefined
    };
  } catch (err) {
    console.error(
      `sendMessage failed: channel=${channel} template=${templateKey} error=${err.message}`
    );
    return { ok: false, errorCode: 'PROVIDER_ERROR' };
  }
}
