/**
 * Deterministic 500-row customer bulk upload fixture generator.
 *
 * Output: tests/fixtures/customers-500.xlsx
 * - Row 1: Header row
 * - Row 2: Template example row (Loan Number = EXAMPLE-001, ignored by uploader)
 * - Rows 3..502: 500 data rows
 *
 * Expected dry-run result on an empty Customers collection:
 * - totalRows: 500
 * - validRows: 485
 * - errorCount: 15
 *   - 3 bad phone numbers (data rows 10, 110, 210 -> spreadsheet rows 12, 112, 212)
 *   - 3 duplicate loan numbers in file (data rows 20, 120, 220 -> spreadsheet rows 22, 122, 222)
 *   - 3 invalid loan start dates (data rows 30, 130, 230 -> spreadsheet rows 32, 132, 232)
 *   - 3 invalid EMI due day = 31 (data rows 40, 140, 240 -> spreadsheet rows 42, 142, 242)
 *   - 3 missing customer names (data rows 50, 150, 250 -> spreadsheet rows 52, 152, 252)
 *
 * Expected result on a second import of the same file:
 * - All 485 previously valid rows are reported as duplicates ("Already exists"),
 *   alongside the 15 validation/in-file-duplicate errors (errorCount = 500,
 *   importedRows = 0, skippedRows = 500).
 */

import path from 'node:path';
import ExcelJS from '../../backend/node_modules/exceljs/excel.js';

const OUTPUT_PATH = path.resolve(import.meta.dirname, 'customers-500.xlsx');

const HEADERS = [
  'Name',
  'Phone',
  'Email',
  'Loan Number',
  'Loan Start Date',
  'Duration (months)',
  'EMI Amount (Rs)',
  'EMI Due Day'
];

function formatPhone(index) {
  const num = 9000000000 + index;
  if (index % 5 === 0) {
    return `+91 ${String(num).slice(0, 5)}-${String(num).slice(5)}`;
  }
  if (index % 7 === 0) {
    return `0${num}`;
  }
  return String(num);
}

function formatDateVariant(index) {
  const day = String((index % 28) + 1).padStart(2, '0');
  const month = String((index % 12) + 1).padStart(2, '0');
  const year = 2025;
  if (index % 3 === 0) {
    return `${day}-${month}-${year}`;
  }
  if (index % 3 === 1) {
    return `${day}/${month}/${year}`;
  }
  return `${year}-${month}-${day}`;
}

async function generate() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Customers');

  sheet.addRow(HEADERS);
  sheet.addRow([
    'Example Customer',
    '9876543210',
    'example@xyz.in',
    'EXAMPLE-001',
    '2026-01-05',
    24,
    5340,
    5
  ]);

  for (let i = 1; i <= 500; i += 1) {
    let name = `Customer ${String(i).padStart(3, '0')}`;
    let phone = formatPhone(i);
    const email = `customer${i}@example.com`;
    let loanNumber = `LN-2026-${String(i).padStart(4, '0')}`;
    let startDate = formatDateVariant(i);
    const durationMonths = (i % 36) + 6;
    const emiAmountRs = 2500 + (i % 20) * 250;
    let dueDay = (i % 28) + 1;

    if (i === 10) phone = '12345';
    if (i === 110) phone = '5123456789';
    if (i === 210) phone = '98765abcde';

    if (i === 20) loanNumber = 'LN-2026-0001';
    if (i === 120) loanNumber = 'LN-2026-0002';
    if (i === 220) loanNumber = 'LN-2026-0003';

    if (i === 30) startDate = '2026-02-30';
    if (i === 130) startDate = '1995-01-01';
    if (i === 230) startDate = 'not-a-date';

    if (i === 40 || i === 140 || i === 240) dueDay = 31;

    if (i === 50 || i === 150 || i === 250) name = '';

    sheet.addRow([
      name,
      phone,
      email,
      loanNumber,
      startDate,
      durationMonths,
      emiAmountRs,
      dueDay
    ]);
  }

  await workbook.xlsx.writeFile(OUTPUT_PATH);
  console.info(`Generated ${OUTPUT_PATH}`);
}

generate();
