import * as emiService from '../../services/emiService.js';

export async function listEmis(req, res) {
  const data = await emiService.listEmis(req.query);
  res.status(200).json({ success: true, data });
}

export async function listAwaitingUpdate(req, res) {
  const data = await emiService.listAwaitingUpdate(req.query);
  res.status(200).json({ success: true, data });
}

export async function generateEmis(req, res) {
  const data = await emiService.generateEmis({
    month: req.body.month,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}

export async function updateEmiStatus(req, res) {
  const data = await emiService.updateEmiStatus({
    id: req.params.id,
    status: req.body.status,
    reason: req.body.reason,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}

export async function bulkUpdateEmiStatus(req, res) {
  const data = await emiService.bulkUpdateEmiStatus({
    ids: req.body.ids,
    status: req.body.status,
    reason: req.body.reason,
    expectedStatus: req.body.expectedStatus,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}
