import * as staffService from '../../services/staffService.js';

export async function listStaff(req, res) {
  const data = await staffService.listStaff(req.query);
  res.status(200).json({ success: true, data });
}

export async function createStaff(req, res) {
  const data = await staffService.createStaff({
    ...req.body,
    actor: req.admin,
    req
  });
  res.status(201).json({ success: true, data });
}

export async function updateStaff(req, res) {
  const data = await staffService.updateStaff({
    id: req.params.id,
    ...req.body,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}

export async function resetStaffPassword(req, res) {
  const data = await staffService.resetStaffPassword({
    id: req.params.id,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}
