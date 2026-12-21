import { createApp } from '../../backend/src/app.js';

function cleanRegexSource(regex) {
  if (!regex || regex.fast_slash) {
    return '';
  }
  let src = regex.source || '';
  src = src
    .replace(/^\^/, '')
    .replace(/\\\/\?\(\?=\\\/\|\$\)$/, '')
    .replace(/\(\?=\\\/\|\$\)$/, '')
    .replace(/\\\//g, '/')
    .replace(/\$$/, '');
  if (src === '/' || src === '') {
    return '';
  }
  return src.startsWith('/') ? src : `/${src}`;
}

function formatName(handle) {
  if (!handle) {
    return 'anonymous';
  }
  return handle.name || 'anonymous';
}

function collectRoutes(stack, prefix = '', inherited = []) {
  const routes = [];
  const activeMiddlewares = [...inherited];

  for (const layer of stack || []) {
    if (layer.route) {
      const routePath =
        prefix + (layer.route.path === '/' ? '' : layer.route.path);
      const fullPath = routePath || '/';
      const methods = Object.keys(layer.route.methods)
        .filter((m) => layer.route.methods[m])
        .map((m) => m.toUpperCase());
      const routeHandlers = (layer.route.stack || []).map((s) =>
        formatName(s.handle)
      );
      const applicable = activeMiddlewares
        .filter((m) => !m.scope || fullPath.startsWith(m.scope))
        .map((m) => m.label);
      for (const method of methods) {
        routes.push({
          method,
          path: fullPath,
          middlewares: [...applicable, ...routeHandlers]
        });
      }
    } else if (layer.name === 'router' && layer.handle?.stack) {
      const mountPath = cleanRegexSource(layer.regexp);
      routes.push(
        ...collectRoutes(layer.handle.stack, prefix + mountPath, activeMiddlewares)
      );
    } else if (layer.handle) {
      const name = formatName(layer.handle);
      if (layer.regexp && !layer.regexp.fast_slash) {
        const subPrefix = cleanRegexSource(layer.regexp);
        if (name !== 'serveStatic') {
          activeMiddlewares.push({ scope: prefix + subPrefix, label: name });
        }
      } else {
        activeMiddlewares.push({ scope: null, label: name });
      }
    }
  }

  return routes;
}

const app = createApp();
const routes = collectRoutes(app._router?.stack || []);

for (const r of routes) {
  console.log(`${r.method.padEnd(7)} ${r.path.padEnd(45)} ${r.middlewares.join(' -> ')}`);
}
console.log(`\nTotal routes: ${routes.length}`);
