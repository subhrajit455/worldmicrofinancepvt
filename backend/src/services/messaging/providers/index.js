import { mockProvider } from './mockProvider.js';

const providers = {
  mock: mockProvider
};

export function getProvider(name) {
  const provider = providers[name];
  if (!provider) {
    throw new Error(`Unknown SMS provider: ${name}`);
  }
  return provider;
}

export { mockProvider };
