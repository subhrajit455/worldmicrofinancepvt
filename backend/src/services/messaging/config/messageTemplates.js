import { env } from '../../../config/env.js';

const APP_NAME = env.APP_NAME;

export const messageTemplates = {
  otp: {
    whatsapp: {
      templateName: 'otp_verification',
      variables: ['otp'],
      text: ({ otp }) =>
        `*${APP_NAME} OTP:* ${otp}\nUse this code to pay your overdue EMI. Valid for ${env.OTP_EXPIRY_MINUTES} minutes. Do not share it with anyone.`
    }
  }
};

export function renderTemplate(channel, templateKey, variables) {
  const template = messageTemplates[templateKey];
  if (!template) {
    throw new Error(`Unknown template: ${templateKey}`);
  }
  const channelTemplate = template[channel];
  if (!channelTemplate) {
    throw new Error(`No ${channel} template for ${templateKey}`);
  }
  if (channelTemplate.text) {
    return channelTemplate.text(variables);
  }
  return '';
}

export function getTemplateVariables(channel, templateKey, variables) {
  const channelTemplate = messageTemplates[templateKey]?.[channel];
  if (!channelTemplate?.variables) {
    return '';
  }
  return channelTemplate.variables
    .map((key) => String(variables?.[key] ?? ''))
    .join('|');
}
