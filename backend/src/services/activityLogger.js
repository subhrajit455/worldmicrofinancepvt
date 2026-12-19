import { ActivityLog } from '../models/ActivityLog.js';

const SECRET_KEYS = new Set([
  'password',
  'passwordhash',
  'temporarypassword',
  'currentpassword',
  'newpassword',
  'secret',
  'secretenc',
  'lasttotpstep',
  'token',
  'otp',
  'otphash'
]);

function stripSecrets(value, depth = 0) {
  if (depth > 6 || value === null || value === undefined) {
    return value;
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return value;
  }
  if (typeof value.toJSON === 'function') {
    return stripSecrets(value.toJSON(), depth + 1);
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripSecrets(item, depth + 1));
  }
  const clean = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SECRET_KEYS.has(key.toLowerCase())) {
      continue;
    }
    clean[key] = stripSecrets(entry, depth + 1);
  }
  return clean;
}

function buildLogDoc({
  actor = null,
  action,
  entity,
  entityId,
  before,
  after,
  reason,
  req
}) {
  const actorDoc = actor
    ? {
        id: actor._id || actor.id,
        name: actor.name,
        role: actor.role
      }
    : null;

  return {
    actor: actorDoc,
    action,
    entity,
    entityId,
    before: before !== undefined ? stripSecrets(before) : undefined,
    after: after !== undefined ? stripSecrets(after) : undefined,
    reason,
    ip: req?.clientIp || 'unknown',
    userAgent: req?.get?.('user-agent') || ''
  };
}

export async function logActivity(entry) {
  await ActivityLog.create(buildLogDoc(entry));
}

export async function logMany(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return;
  }
  const docs = entries.map(buildLogDoc);
  await ActivityLog.insertMany(docs);
}
