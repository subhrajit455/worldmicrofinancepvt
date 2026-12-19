import * as activityLogService from '../../services/activityLogService.js';

export async function listActivityLogs(req, res) {
  const data = await activityLogService.listActivityLogs(req.query);
  res.status(200).json({ success: true, data });
}
