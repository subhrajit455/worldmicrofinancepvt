import { ChargeSettings } from '../models/ChargeSettings.js';
import { logActivity } from './activityLogger.js';

const DEFAULT_SETTINGS = {
  key: 'default',
  mode: 'per_day',
  amount: 0,
  graceDays: 0,
  maxCap: 0,
  gstPercent: 0
};

function pickRuleFields(doc) {
  return {
    mode: doc.mode,
    amount: doc.amount,
    graceDays: doc.graceDays,
    maxCap: doc.maxCap,
    gstPercent: doc.gstPercent
  };
}

export async function getSettings() {
  let doc = await ChargeSettings.findOne({ key: 'default' }).populate(
    'updatedBy',
    'name email'
  );

  if (!doc) {
    try {
      doc = await ChargeSettings.create(DEFAULT_SETTINGS);
    } catch (err) {
      if (err?.code !== 11000) {
        throw err;
      }
    }
    doc = await ChargeSettings.findOne({ key: 'default' }).populate(
      'updatedBy',
      'name email'
    );
  }

  return doc.toJSON();
}

export async function updateSettings({ data, actor, req }) {
  let doc = await ChargeSettings.findOne({ key: 'default' });
  if (!doc) {
    doc = await ChargeSettings.create(DEFAULT_SETTINGS);
  }

  const before = pickRuleFields(doc);

  doc.mode = data.mode;
  doc.amount = data.amount;
  doc.graceDays = data.graceDays;
  doc.maxCap = data.maxCap;
  doc.gstPercent = data.gstPercent;
  doc.updatedBy = actor._id;

  await doc.save();
  const populated = await ChargeSettings.findById(doc._id).populate(
    'updatedBy',
    'name email'
  );

  await logActivity({
    actor,
    action: 'charge.settings_update',
    entity: 'charge_settings',
    entityId: doc._id,
    before,
    after: pickRuleFields(doc),
    req
  });

  return populated.toJSON();
}
