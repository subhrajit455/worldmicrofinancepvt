import path from 'node:path';
import { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { Customer } from '../models/Customer.js';
import { AppError } from '../utils/appError.js';
import { formatUtcDate, isWithinStartDateBounds, parseUploadDate } from '../utils/dates.js';
import { rupeesToPaise } from '../utils/money.js';
import {
  durationMonthsSchema,
  emailSchema,
  emiDueDaySchema,
  loanNumberSchema,
  nameSchema,
  phoneSchema
} from '../validators/customerValidator.js';
import { logActivity } from './activityLogger.js';
import { createDueRowsForCustomers } from './emiScheduleService.js';

const MAX_DATA_ROWS = 2000;
const MAX_RETURNED_ERRORS = 500;
const EXAMPLE_LOAN_NUMBER = 'EXAMPLE-001';

const REQUIRED_COLUMNS = [
  { key: 'name', header: 'Name' },
  { key: 'phone', header: 'Phone' },
  { key: 'email', header: 'Email' },
  { key: 'loanNumber', header: 'Loan Number' },
  { key: 'loanStartDate', header: 'Loan Start Date' },
  { key: 'durationMonths', header: 'Duration (months)' },
  { key: 'emiAmount', header: 'EMI Amount (Rs)' },
  { key: 'emiDueDay', header: 'EMI Due Day' }
];

function normalizeHeader(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function cellValueToString(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return '';
  }
  if (rawValue instanceof Date) {
    return formatUtcDate(rawValue);
  }
  if (typeof rawValue === 'object') {
    if ('result' in rawValue) {
      return cellValueToString(rawValue.result);
    }
    if (Array.isArray(rawValue.richText)) {
      return rawValue.richText.map((part) => part.text || '').join('').trim();
    }
    if ('text' in rawValue) {
      return cellValueToString(rawValue.text);
    }
    return '';
  }
  if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue)) {
      return '';
    }
    return String(rawValue).trim();
  }
  return String(rawValue).trim();
}

function extractRawCellValue(rawValue) {
  if (rawValue && typeof rawValue === 'object' && !(rawValue instanceof Date)) {
    if ('result' in rawValue) {
      return extractRawCellValue(rawValue.result);
    }
    if (Array.isArray(rawValue.richText)) {
      return rawValue.richText.map((part) => part.text || '').join('').trim();
    }
    if ('text' in rawValue) {
      return extractRawCellValue(rawValue.text);
    }
  }
  return rawValue;
}

function validateFileContent(file) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ext !== '.xlsx' && ext !== '.csv') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Only .xlsx and .csv files are supported');
  }

  if (ext === '.xlsx') {
    if (
      !file.buffer ||
      file.buffer.length < 4 ||
      file.buffer[0] !== 0x50 ||
      file.buffer[1] !== 0x4b
    ) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid .xlsx file content');
    }
    return { ext };
  }

  let csvText;
  try {
    csvText = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'CSV file must be valid UTF-8 text');
  }

  if (csvText.charCodeAt(0) === 0xfeff) {
    csvText = csvText.slice(1);
  }

  return { ext, csvText };
}

async function loadWorksheet(file) {
  const { ext, csvText } = validateFileContent(file);
  const workbook = new ExcelJS.Workbook();

  try {
    if (ext === '.xlsx') {
      await workbook.xlsx.load(file.buffer);
      return workbook.getWorksheet('Customers') || workbook.worksheets[0] || null;
    }

    await workbook.csv.read(Readable.from([csvText]));
    return workbook.worksheets[0] || null;
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', `Unable to read ${ext} file`);
  }
}

export async function generateTemplateBuffer() {
  const workbook = new ExcelJS.Workbook();
  const customersSheet = workbook.addWorksheet('Customers');

  customersSheet.addRow(REQUIRED_COLUMNS.map((col) => col.header));
  customersSheet.getRow(1).font = { bold: true };
  customersSheet.addRow([
    'Aarav Sharma',
    '9876543210',
    'aarav@example.com',
    EXAMPLE_LOAN_NUMBER,
    '2026-01-05',
    24,
    5340,
    5
  ]);

  customersSheet.columns.forEach((col) => {
    col.width = 22;
  });

  const instructionsSheet = workbook.addWorksheet('Instructions');
  instructionsSheet.addRow(['Field', 'Rule']);
  instructionsSheet.getRow(1).font = { bold: true };
  instructionsSheet.addRows([
    ['Name', 'Required. 2 to 100 characters.'],
    ['Phone', 'Required. 10-digit Indian mobile starting with 6-9 (spaces, dashes, +91, 91, 0 accepted).'],
    ['Email', 'Optional. Valid email address.'],
    ['Loan Number', `Required. Unique, 4 to 30 chars (letters, digits, - or /). Row ${EXAMPLE_LOAN_NUMBER} is ignored.`],
    ['Loan Start Date', 'Required. Excel date or YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY (2000-01-01 to +1 year).'],
    ['Duration (months)', 'Required. Whole number from 1 to 120.'],
    ['EMI Amount (Rs)', 'Required. Amount in rupees (> 0, up to 2 decimals).'],
    ['EMI Due Day', 'Required. Whole number from 1 to 28.']
  ]);
  instructionsSheet.getColumn(1).width = 22;
  instructionsSheet.getColumn(2).width = 76;

  return workbook.xlsx.writeBuffer();
}

function mapColumns(headerRow) {
  const colIndexByHeader = new Map();
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const normalized = normalizeHeader(cellValueToString(cell.value));
    if (normalized && !colIndexByHeader.has(normalized)) {
      colIndexByHeader.set(normalized, colNumber);
    }
  });

  const missing = [];
  const columnMap = {};
  for (const col of REQUIRED_COLUMNS) {
    const idx = colIndexByHeader.get(col.header.toLowerCase());
    if (!idx) {
      missing.push(col.header);
    } else {
      columnMap[col.key] = idx;
    }
  }

  if (missing.length > 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Missing required column(s): ${missing.join(', ')}`
    );
  }

  return columnMap;
}

function validateRow(rowValues, rowNumber) {
  const rowErrors = [];
  const parsed = {};

  const nameRes = nameSchema.safeParse(rowValues.name);
  if (!nameRes.success) {
    rowErrors.push({ row: rowNumber, field: 'name', message: nameRes.error.issues[0].message });
  } else {
    parsed.name = nameRes.data;
  }

  const phoneRes = phoneSchema.safeParse(rowValues.phone);
  if (!phoneRes.success) {
    rowErrors.push({ row: rowNumber, field: 'phone', message: phoneRes.error.issues[0].message });
  } else {
    parsed.phone = phoneRes.data;
  }

  const emailRes = emailSchema.safeParse(rowValues.email || undefined);
  if (!emailRes.success) {
    rowErrors.push({ row: rowNumber, field: 'email', message: emailRes.error.issues[0].message });
  } else if (emailRes.data !== undefined) {
    parsed.email = emailRes.data;
  }

  const loanRes = loanNumberSchema.safeParse(rowValues.loanNumber);
  if (!loanRes.success) {
    rowErrors.push({
      row: rowNumber,
      field: 'loanNumber',
      message: loanRes.error.issues[0].message
    });
  } else {
    parsed.loanNumber = loanRes.data;
  }

  const parsedDate = parseUploadDate(rowValues.rawLoanStartDate);
  if (!parsedDate) {
    rowErrors.push({
      row: rowNumber,
      field: 'loanStartDate',
      message: 'Loan start date must be a valid date (YYYY-MM-DD, DD-MM-YYYY or DD/MM/YYYY)'
    });
  } else if (!isWithinStartDateBounds(parsedDate)) {
    rowErrors.push({
      row: rowNumber,
      field: 'loanStartDate',
      message: 'Loan start date must be between 2000-01-01 and 1 year from today'
    });
  } else {
    parsed.loanStartDate = parsedDate;
  }

  const durationRes = durationMonthsSchema.safeParse(rowValues.durationMonths);
  if (!durationRes.success) {
    rowErrors.push({
      row: rowNumber,
      field: 'durationMonths',
      message: durationRes.error.issues[0].message
    });
  } else {
    parsed.durationMonths = durationRes.data;
  }

  const paise = rupeesToPaise(rowValues.emiAmount);
  if (paise === null) {
    rowErrors.push({
      row: rowNumber,
      field: 'emiAmount',
      message: 'EMI amount must be a positive rupee amount with up to 2 decimals'
    });
  } else {
    parsed.emiAmount = paise;
  }

  const dueDayRes = emiDueDaySchema.safeParse(rowValues.emiDueDay);
  if (!dueDayRes.success) {
    rowErrors.push({
      row: rowNumber,
      field: 'emiDueDay',
      message: dueDayRes.error.issues[0].message
    });
  } else {
    parsed.emiDueDay = dueDayRes.data;
  }

  return { parsed, rowErrors };
}

export async function processBulkUpload({ file, dryRun, actor, req }) {
  const worksheet = await loadWorksheet(file);
  if (!worksheet || worksheet.rowCount < 1) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The uploaded file is empty');
  }

  const columnMap = mapColumns(worksheet.getRow(1));
  const dataRows = [];

  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const values = {
      name: cellValueToString(row.getCell(columnMap.name).value),
      phone: cellValueToString(row.getCell(columnMap.phone).value),
      email: cellValueToString(row.getCell(columnMap.email).value),
      loanNumber: cellValueToString(row.getCell(columnMap.loanNumber).value),
      rawLoanStartDate: extractRawCellValue(row.getCell(columnMap.loanStartDate).value),
      loanStartDate: cellValueToString(row.getCell(columnMap.loanStartDate).value),
      durationMonths: cellValueToString(row.getCell(columnMap.durationMonths).value),
      emiAmount: cellValueToString(row.getCell(columnMap.emiAmount).value),
      emiDueDay: cellValueToString(row.getCell(columnMap.emiDueDay).value)
    };

    const isBlank =
      !values.name &&
      !values.phone &&
      !values.email &&
      !values.loanNumber &&
      !values.loanStartDate &&
      !values.durationMonths &&
      !values.emiAmount &&
      !values.emiDueDay;

    if (isBlank) {
      continue;
    }

    if (values.loanNumber.toUpperCase() === EXAMPLE_LOAN_NUMBER) {
      continue;
    }

    dataRows.push({ rowNumber, values });
  }

  if (dataRows.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'No customer data rows found in file');
  }

  if (dataRows.length > MAX_DATA_ROWS) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `File exceeds the maximum limit of ${MAX_DATA_ROWS} data rows`
    );
  }

  const allErrors = [];
  const seenLoanNumbers = new Set();
  const candidates = [];

  for (const item of dataRows) {
    const { parsed, rowErrors } = validateRow(item.values, item.rowNumber);

    if (parsed.loanNumber) {
      if (seenLoanNumbers.has(parsed.loanNumber)) {
        rowErrors.push({
          row: item.rowNumber,
          field: 'loanNumber',
          message: 'Duplicate loan number in file'
        });
      } else {
        seenLoanNumbers.add(parsed.loanNumber);
      }
    }

    if (rowErrors.length > 0) {
      allErrors.push(...rowErrors);
    } else {
      candidates.push({ row: item.rowNumber, doc: parsed });
    }
  }

  if (candidates.length > 0) {
    const existingDocs = await Customer.find({
      loanNumber: { $in: candidates.map((c) => c.doc.loanNumber) }
    })
      .select('loanNumber')
      .lean();
    const existingSet = new Set(existingDocs.map((d) => d.loanNumber));

    const filteredCandidates = [];
    for (const candidate of candidates) {
      if (existingSet.has(candidate.doc.loanNumber)) {
        allErrors.push({
          row: candidate.row,
          field: 'loanNumber',
          message: 'Already exists'
        });
      } else {
        filteredCandidates.push(candidate);
      }
    }
    candidates.length = 0;
    candidates.push(...filteredCandidates);
  }

  allErrors.sort((a, b) => a.row - b.row);

  if (dryRun) {
    return {
      dryRun: true,
      totalRows: dataRows.length,
      validRows: candidates.length,
      errorCount: allErrors.length,
      errors: allErrors.slice(0, MAX_RETURNED_ERRORS)
    };
  }

  let importedRows = 0;
  let insertedDocs = [];
  if (candidates.length > 0) {
    const docsToInsert = candidates.map((c) => ({
      ...c.doc,
      isActive: true,
      createdBy: actor._id
    }));

    try {
      insertedDocs = await Customer.insertMany(docsToInsert, { ordered: false });
      importedRows = insertedDocs.length;
    } catch (err) {
      const rawWriteErrors = err?.writeErrors;
      const writeErrors = Array.isArray(rawWriteErrors)
        ? rawWriteErrors
        : rawWriteErrors
          ? [rawWriteErrors]
          : [];
      if (writeErrors.length === 0 && err?.code !== 11000) {
        throw err;
      }

      const duplicateErrors = [];
      const failedIndices = new Set();
      for (const writeErr of writeErrors) {
        const code = writeErr?.code ?? writeErr?.err?.code;
        if (code === 11000 && Number.isInteger(writeErr?.index)) {
          failedIndices.add(writeErr.index);
          const failedCandidate = candidates[writeErr.index];
          if (failedCandidate) {
            duplicateErrors.push({
              row: failedCandidate.row,
              field: 'loanNumber',
              message: 'Already exists'
            });
          }
        }
      }

      const succeededLoanNumbers = candidates
        .filter((_, idx) => !failedIndices.has(idx))
        .map((c) => c.doc.loanNumber);

      if (Array.isArray(err?.insertedDocs) && err.insertedDocs.length > 0) {
        insertedDocs = err.insertedDocs;
      } else if (succeededLoanNumbers.length > 0) {
        insertedDocs = await Customer.find({
          loanNumber: { $in: succeededLoanNumbers }
        }).lean();
      }

      importedRows = candidates.length - duplicateErrors.length;
      allErrors.push(...duplicateErrors);
      allErrors.sort((a, b) => a.row - b.row);
    }
  }

  const { created: rowsCreated } = await createDueRowsForCustomers(insertedDocs);
  const skippedRows = dataRows.length - importedRows;

  await logActivity({
    actor,
    action: 'customer.bulk_import',
    entity: 'customer',
    after: {
      filename: file.originalname,
      totalRows: dataRows.length,
      importedRows,
      skippedRows,
      rowsCreated
    },
    req
  });

  return {
    dryRun: false,
    totalRows: dataRows.length,
    validRows: candidates.length,
    importedRows,
    skippedRows,
    errorCount: allErrors.length,
    errors: allErrors.slice(0, MAX_RETURNED_ERRORS)
  };
}
