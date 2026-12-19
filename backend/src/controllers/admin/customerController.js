import * as bulkUploadService from '../../services/bulkUploadService.js';
import * as customerService from '../../services/customerService.js';

export async function listCustomers(req, res) {
  const data = await customerService.listCustomers(req.query);
  res.status(200).json({ success: true, data });
}

export async function getCustomer(req, res) {
  const data = await customerService.getCustomerById(req.params.id);
  res.status(200).json({ success: true, data });
}

export async function getCustomerBreakdown(req, res) {
  const data = await customerService.getCustomerBreakdown(req.params.id);
  res.status(200).json({ success: true, data });
}

export async function createCustomer(req, res) {
  const data = await customerService.createCustomer({
    data: req.body,
    actor: req.admin,
    req
  });
  res.status(201).json({ success: true, data });
}

export async function updateCustomer(req, res) {
  const data = await customerService.updateCustomer({
    id: req.params.id,
    data: req.body,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}

export async function downloadTemplate(_req, res) {
  const buffer = await bulkUploadService.generateTemplateBuffer();
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="customer-template.xlsx"'
  );
  res.status(200).send(Buffer.from(buffer));
}

export async function bulkUpload(req, res) {
  const data = await bulkUploadService.processBulkUpload({
    file: req.file,
    dryRun: req.query.dryRun,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}
