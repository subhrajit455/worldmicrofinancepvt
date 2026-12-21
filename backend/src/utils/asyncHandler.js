export function asyncHandler(fn) {
  function wrappedHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  }
  const label = fn?.name ? `asyncHandler(${fn.name})` : 'asyncHandler';
  Object.defineProperty(wrappedHandler, 'name', { value: label });
  return wrappedHandler;
}
