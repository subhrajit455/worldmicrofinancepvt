import { env } from '../../config/env.js';
import { getProvider } from './providers/index.js';
import { renderTemplate, getTemplateVariables } from './config/messageTemplates.js';
import { toTenDigitIndian } from './config/phone.js';

export async function sendMessage({ channel = 'whatsapp', to, templateKey, variables }) {
  try {
    const provider = getProvider(env.WHATSAPP_PROVIDER);
    const phone = toTenDigitIndian(to);
    const message = renderTemplate(channel, templateKey, variables);
    const variableValues = getTemplateVariables(channel, templateKey, variables);
    const result = await provider.send({
      channel,
      to: phone,
      templateKey,
      message,
      variableValues
    });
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
