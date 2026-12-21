import { env } from '../../../config/env.js';

const APP_NAME = env.APP_NAME;

export const messageTemplates = {
  otp: {
    sms: {
      body: ({ otp, minutes }) =>
        `${otp} is your OTP to pay your overdue EMI with ${APP_NAME}. Valid for ${minutes} minutes. Do not share it with anyone.`
    },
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
  if (channelTemplate.body) {
    return channelTemplate.body(variables);
  }
  if (channelTemplate.text) {
    return channelTemplate.text(variables);
  }
  return '';
}
