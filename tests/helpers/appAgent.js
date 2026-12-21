import request from 'supertest';
import { createApp } from '../../backend/src/app.js';
import { signSessionToken } from '../../backend/src/services/authService.js';
import { signPaySession } from '../../backend/src/services/payJwt.js';

let cachedApp = null;

export function getTestApp() {
  if (!cachedApp) {
    cachedApp = createApp();
  }
  return cachedApp;
}

export function createRawRequest() {
  return request(getTestApp());
}

export function createAdminAgent(adminUser, ip = '198.51.100.10') {
  const app = getTestApp();
  const token = signSessionToken(adminUser);
  const agent = request.agent(app);
  return {
    agent,
    token,
    cookieHeader: `admin_session=${token}`,
    ip
  };
}

export function createPayAgent(customer, ip = '198.51.100.20') {
  const app = getTestApp();
  const token = signPaySession({
    sub: String(customer._id),
    loanNumber: customer.loanNumber
  });
  return {
    request: request(app),
    token,
    cookieHeader: `pay_session=${token}`,
    ip
  };
}
