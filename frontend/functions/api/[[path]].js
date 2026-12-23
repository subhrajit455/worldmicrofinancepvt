const HOP_BY_HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length'
];

function resolveBackendOrigin(env) {
  const raw = String(env?.BACKEND_ORIGIN || env?.VITE_API_TARGET || '').trim().replace(/\/+$/, '');
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export async function onRequest(context) {
  const backendOrigin = resolveBackendOrigin(context.env);
  if (!backendOrigin) {
    return new Response(
      JSON.stringify({
        success: false,
        error: {
          code: 'PROXY_NOT_CONFIGURED',
          message: 'Backend origin is not configured.'
        }
      }),
      {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      }
    );
  }

  const incomingUrl = new URL(context.request.url);
  const targetUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, backendOrigin);

  const requestHeaders = new Headers(context.request.headers);
  for (const name of HOP_BY_HOP_HEADERS) {
    requestHeaders.delete(name);
  }
  requestHeaders.set('x-forwarded-host', incomingUrl.host);
  requestHeaders.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''));

  const method = context.request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';

  let upstream;
  try {
    upstream = await fetch(targetUrl.toString(), {
      method,
      headers: requestHeaders,
      body: hasBody ? context.request.body : undefined,
      redirect: 'manual'
    });
  } catch {
    return new Response(
      JSON.stringify({
        success: false,
        error: {
          code: 'UPSTREAM_UNREACHABLE',
          message: 'Unable to reach the backend server.'
        }
      }),
      {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      }
    );
  }

  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.delete('transfer-encoding');

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders
  });
}
