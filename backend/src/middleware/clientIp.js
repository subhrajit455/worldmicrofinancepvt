import net from 'node:net';
import { env } from '../config/env.js';

const CLOUDFLARE_IPV4_CIDRS = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22'
];

const CLOUDFLARE_IPV6_CIDRS = [
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32'
];

const cloudflareBlockList = new net.BlockList();

for (const cidr of CLOUDFLARE_IPV4_CIDRS) {
  const [address, prefix] = cidr.split('/');
  cloudflareBlockList.addSubnet(address, Number(prefix), 'ipv4');
}

for (const cidr of CLOUDFLARE_IPV6_CIDRS) {
  const [address, prefix] = cidr.split('/');
  cloudflareBlockList.addSubnet(address, Number(prefix), 'ipv6');
}

function normalizeIp(rawIp) {
  if (!rawIp || typeof rawIp !== 'string') {
    return '';
  }
  const trimmed = rawIp.trim();
  if (trimmed.startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed;
}

function isCloudflareIp(ip) {
  const normalized = normalizeIp(ip);
  const family = net.isIP(normalized);
  if (family === 4) {
    return cloudflareBlockList.check(normalized, 'ipv4');
  }
  if (family === 6) {
    return cloudflareBlockList.check(normalized, 'ipv6');
  }
  return false;
}

function isLoopbackIp(ip) {
  const normalized = normalizeIp(ip);
  return normalized === '127.0.0.1' || normalized === '::1';
}

function getSingleHeaderIp(headerValue) {
  if (!headerValue || typeof headerValue !== 'string') {
    return '';
  }
  const candidate = normalizeIp(headerValue);
  return net.isIP(candidate) ? candidate : '';
}

export function resolveClientIp(req) {
  const socketIp = normalizeIp(req.socket?.remoteAddress || '');

  if (env.TRUST_CLOUDFLARE) {
    // Behind local Nginx with real_ip_header CF-Connecting-IP and Cloudflare set_real_ip_from ranges:
    // Nginx sets X-Real-IP to $remote_addr, overwriting any client-supplied value.
    if (isLoopbackIp(socketIp)) {
      const nginxRealIp = getSingleHeaderIp(req.headers['x-real-ip']);
      if (nginxRealIp) {
        return nginxRealIp;
      }
      return socketIp || 'unknown';
    }

    if (isCloudflareIp(socketIp)) {
      const cfIp = getSingleHeaderIp(req.headers['cf-connecting-ip']);
      if (cfIp) {
        return cfIp;
      }
    }
  }

  return socketIp || 'unknown';
}

export function clientIpMiddleware(req, _res, next) {
  req.clientIp = resolveClientIp(req);
  next();
}
