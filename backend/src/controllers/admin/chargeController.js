import * as chargeAdjustmentService from '../../services/chargeAdjustmentService.js';
import * as chargeSettingsService from '../../services/chargeSettingsService.js';

export async function getSettings(_req, res) {
  const data = await chargeSettingsService.getSettings();
  res.status(200).json({ success: true, data });
}

export async function updateSettings(req, res) {
  const data = await chargeSettingsService.updateSettings({
    data: req.body,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}

export async function adjustCharge(req, res) {
  const data = await chargeAdjustmentService.adjustCharge({
    ...req.body,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}

export async function removeAdjustment(req, res) {
  const data = await chargeAdjustmentService.removeAdjustment({
    ...req.body,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}

export async function previewCharge(req, res) {
  const data = chargeAdjustmentService.previewCharge(req.body);
  res.status(200).json({ success: true, data });
}
