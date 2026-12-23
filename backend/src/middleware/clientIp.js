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

const PRIVATE_PROXY_IPV4_CIDRS = [
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '100.64.0.0/10'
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

const privateProxyBlockList = new net.BlockList();
for (const cidr of PRIVATE_PROXY_IPV4_CIDRS) {
  const [address, prefix] = cidr.split('/');
  privateProxyBlockList.addSubnet(address, Number(prefix), 'ipv4');
}
privateProxyBlockList.addSubnet('fc00::', 7, 'ipv6');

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

function isPrivateProxyIp(ip) {
  const normalized = normalizeIp(ip);
  const family = net.isIP(normalized);
  if (family === 4) {
    return privateProxyBlockList.check(normalized, 'ipv4');
  }
  if (family === 6) {
    return privateProxyBlockList.check(normalized, 'ipv6');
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

function getRightmostNonPrivateForwardedIp(headerValue) {
  const raw = Array.isArray(headerValue) ? headerValue.join(',') : headerValue;
  if (!raw || typeof raw !== 'string') {
    return '';
  }
  const parts = raw.split(',').map((item) => normalizeIp(item)).filter((ip) => net.isIP(ip));
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    if (!isPrivateProxyIp(parts[i]) && !isLoopbackIp(parts[i])) {
      return parts[i];
    }
  }
  return parts[parts.length - 1] || '';
}

export function resolveClientIp(req, options = {}) {
  const trustCloudflare = options.trustCloudflare ?? env.TRUST_CLOUDFLARE;
  const trustPrivateProxy = options.trustPrivateProxy ?? env.TRUST_PROXY_PRIVATE;
  const socketIp = normalizeIp(req.socket?.remoteAddress || '');

  if (trustCloudflare) {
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

  // PaaS reverse proxies (such as Render) connect over internal private IPs and
  // append the real TCP peer to the right end of X-Forwarded-For.
  if (trustPrivateProxy && (isPrivateProxyIp(socketIp) || isLoopbackIp(socketIp))) {
    const peerIp = getRightmostNonPrivateForwardedIp(req.headers['x-forwarded-for']);
    if (peerIp) {
      if (trustCloudflare && isCloudflareIp(peerIp)) {
        const cfIp = getSingleHeaderIp(req.headers['cf-connecting-ip']);
        if (cfIp) {
          return cfIp;
        }
      }
      return peerIp;
    }
    const realIp = getSingleHeaderIp(req.headers['x-real-ip']);
    if (realIp) {
      return realIp;
    }
  }

  return socketIp || 'unknown';
}

export function clientIpMiddleware(req, _res, next) {
  req.clientIp = resolveClientIp(req);
  next();
}
