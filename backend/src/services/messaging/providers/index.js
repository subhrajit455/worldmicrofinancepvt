import { mockProvider } from './mockProvider.js';
import { fast2smsWhatsappProvider } from './fast2smsWhatsappProvider.js';

const providers = {
  mock: mockProvider,
  fast2sms: fast2smsWhatsappProvider
};

export function getProvider(name) {
  const provider = providers[name];
  if (!provider) {
    throw new Error(`Unknown WhatsApp provider: ${name}`);
  }
  return provider;
}

export { mockProvider, fast2smsWhatsappProvider };
