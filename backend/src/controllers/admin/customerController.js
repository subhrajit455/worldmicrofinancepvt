import * as bulkUploadService from '../../services/bulkUploadService.js';
import * as customerService from '../../services/customerService.js';
import * as emiService from '../../services/emiService.js';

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

export async function generateCustomerEmis(req, res) {
  const data = await emiService.generateCustomerEmis({
    customerId: req.params.id,
    throughMonth: req.body.throughMonth,
    markEarlierPaid: req.body.markEarlierPaid,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}

export async function updateCustomerMonthEmiStatus(req, res) {
  const data = await emiService.updateCustomerMonthEmiStatus({
    customerId: req.params.id,
    month: req.params.month,
    status: req.body.status,
    reason: req.body.reason,
    actor: req.admin,
    req
  });
  res.status(200).json({ success: true, data });
}

export async function bulkUpdateCustomerMonthsStatus(req, res) {
  const data = await emiService.bulkUpdateCustomerMonthsStatus({
    customerId: req.params.id,
    months: req.body.months,
    status: req.body.status,
    reason: req.body.reason,
    actor: req.admin,
    req
  });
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

export async function deleteCustomer(req, res) {
  const data = await customerService.deleteCustomer({
    id: req.params.id,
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
