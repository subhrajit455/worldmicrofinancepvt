import http from 'node:http';
import https from 'node:https';

const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function extractHost(urlOrOptions) {
  if (!urlOrOptions) {
    return '';
  }
  if (typeof urlOrOptions === 'string') {
    try {
      return new URL(urlOrOptions).hostname;
    } catch {
      return '';
    }
  }
  if (urlOrOptions instanceof URL) {
    return urlOrOptions.hostname;
  }
  return (
    urlOrOptions.hostname ||
    (typeof urlOrOptions.host === 'string'
      ? urlOrOptions.host.split(':')[0]
      : '') ||
    '127.0.0.1'
  );
}

function assertAllowedHost(urlOrOptions, extraUrlOrOptions) {
  const target =
    typeof urlOrOptions === 'string' || urlOrOptions instanceof URL
      ? urlOrOptions
      : extraUrlOrOptions || urlOrOptions;
  const host = extractHost(target).toLowerCase();
  if (host && !ALLOWED_HOSTS.has(host)) {
    throw new Error(
      `Outbound network request blocked in tests (target host: "${host}").`
    );
  }
}

if (!globalThis.__networkBlockedForTests) {
  globalThis.__networkBlockedForTests = true;

  const origHttpRequest = http.request.bind(http);
  const origHttpGet = http.get.bind(http);
  const origHttpsRequest = https.request.bind(https);
  const origHttpsGet = https.get.bind(https);
  const origFetch = globalThis.fetch ? globalThis.fetch.bind(globalThis) : null;

  http.request = function guardedHttpRequest(url, options, cb) {
    assertAllowedHost(url, options);
    return origHttpRequest(url, options, cb);
  };

  http.get = function guardedHttpGet(url, options, cb) {
    assertAllowedHost(url, options);
    return origHttpGet(url, options, cb);
  };

  https.request = function guardedHttpsRequest(url, options, cb) {
    assertAllowedHost(url, options);
    return origHttpsRequest(url, options, cb);
  };

  https.get = function guardedHttpsGet(url, options, cb) {
    assertAllowedHost(url, options);
    return origHttpsGet(url, options, cb);
  };

  if (origFetch) {
    globalThis.fetch = async function guardedFetch(input, init) {
      const target = input instanceof Request ? input.url : input;
      assertAllowedHost(target);
      return origFetch(input, init);
    };
  }
}
