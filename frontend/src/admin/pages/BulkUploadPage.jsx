import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  useToast
} from '../../shared/components/ui/index.js';
import { getApiErrorMessage } from '../services/authService.js';
import * as customerService from '../services/customerService.js';

const MAX_DISPLAYED_ERRORS = 200;

export default function BulkUploadPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const fileInputRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dryRunResult, setDryRunResult] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  function selectFile(file) {
    if (!file) {
      return;
    }
    setSelectedFile(file);
    setDryRunResult(null);
    setImportResult(null);
    setErrorMsg('');
  }

  async function handleDownloadTemplate() {
    setDownloading(true);
    try {
      await customerService.downloadTemplate();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to download template.'));
    } finally {
      setDownloading(false);
    }
  }

  async function handleDryRun() {
    if (!selectedFile) {
      return;
    }
    setValidating(true);
    setErrorMsg('');
    setImportResult(null);
    try {
      const data = await customerService.uploadDryRun(selectedFile);
      setDryRunResult(data);
      if (data.errorCount === 0) {
        toast.success(`All ${data.validRows} rows passed validation.`);
      } else {
        toast.info(`Validated ${data.totalRows} rows with ${data.errorCount} error(s).`);
      }
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to validate file.');
      setDryRunResult(null);
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setValidating(false);
    }
  }

  async function handleImport() {
    if (!selectedFile || !dryRunResult) {
      return;
    }
    setImporting(true);
    setErrorMsg('');
    try {
      const data = await customerService.uploadImport(selectedFile);
      setImportResult(data);
      toast.success(`Imported ${data.importedRows} customer(s).`);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Import failed.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setImporting(false);
    }
  }

  const activeResult = importResult || dryRunResult;
  const displayedErrors = activeResult?.errors?.slice(0, MAX_DISPLAYED_ERRORS) || [];

  return (
    <div className="mx-auto flex max-w-[920px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="secondary"
          size="admin"
          onClick={() => navigate('/admin/customers')}
        >
          Back to customers
        </Button>
        <Button
          variant="secondary"
          size="admin"
          loading={downloading}
          onClick={handleDownloadTemplate}
        >
          <Download size={16} strokeWidth={1.5} aria-hidden="true" />
          <span>Download template (.xlsx)</span>
        </Button>
      </div>

      <Card>
        <h2 className="text-[16px] font-semibold text-ink">Bulk upload customers</h2>
        <p className="mt-1 text-[14px] text-text-muted">
          Upload a .xlsx or .csv file (up to 5 MB and 2,000 rows). Validate first, then confirm
          import.
        </p>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            selectFile(dropped);
          }}
          className={[
            'mt-4 flex flex-col items-center justify-center gap-3 rounded-base border border-dashed px-4 py-8 text-center transition-colors duration-150',
            dragging ? 'border-primary bg-primary-soft' : 'border-border-strong bg-bg'
          ].join(' ')}
        >
          <FileSpreadsheet size={24} strokeWidth={1.5} className="text-text-muted" aria-hidden="true" />
          <div>
            <p className="text-[14px] font-medium text-ink">
              {selectedFile ? selectedFile.name : 'Drop your .xlsx or .csv file here'}
            </p>
            <p className="mt-0.5 text-[12px] text-text-muted">
              {selectedFile
                ? `${Math.max(1, Math.round(selectedFile.size / 1024))} KB`
                : 'Or choose a file from your computer'}
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.csv"
            aria-label="Choose spreadsheet file"
            className="sr-only"
            onChange={(e) => selectFile(e.target.files?.[0] || null)}
          />
          <Button
            variant="secondary"
            size="admin"
            onClick={() => fileInputRef.current?.click()}
          >
            Choose file
          </Button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            size="admin"
            disabled={!selectedFile || importing}
            loading={validating}
            onClick={handleDryRun}
          >
            <Upload size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>Validate file</span>
          </Button>

          {dryRunResult && dryRunResult.validRows > 0 && !importResult && (
            <Button
              size="admin"
              disabled={validating}
              loading={importing}
              onClick={handleImport}
            >
              Import {dryRunResult.validRows.toLocaleString('en-IN')} customers
            </Button>
          )}
        </div>
      </Card>

      {errorMsg && (
        <EmptyState
          message={errorMsg}
          actionLabel="Try another file"
          onAction={() => fileInputRef.current?.click()}
        />
      )}

      {activeResult && (
        <Card>
          <h3 className="text-[16px] font-semibold text-ink">
            {importResult ? 'Import complete' : 'Validation summary'}
          </h3>

          <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-base border border-border bg-bg p-3">
              <dt className="text-[12px] text-text-muted">Total rows</dt>
              <dd className="mt-1 font-mono text-[20px] font-semibold text-ink">
                {activeResult.totalRows.toLocaleString('en-IN')}
              </dd>
            </div>
            <div className="rounded-base border border-border bg-bg p-3">
              <dt className="text-[12px] text-text-muted">
                {importResult ? 'Imported' : 'Valid rows'}
              </dt>
              <dd className="mt-1 font-mono text-[20px] font-semibold text-paid">
                {(importResult ? importResult.importedRows : activeResult.validRows).toLocaleString(
                  'en-IN'
                )}
              </dd>
            </div>
            <div className="rounded-base border border-border bg-bg p-3">
              <dt className="text-[12px] text-text-muted">
                {importResult ? 'Skipped' : 'Errors'}
              </dt>
              <dd className="mt-1 font-mono text-[20px] font-semibold text-failed">
                {(importResult ? importResult.skippedRows : activeResult.errorCount).toLocaleString(
                  'en-IN'
                )}
              </dd>
            </div>
          </dl>

          {displayedErrors.length > 0 && (
            <div className="mt-5">
              {activeResult.errorCount > MAX_DISPLAYED_ERRORS && (
                <p className="mb-3 text-[13px] text-text-muted">
                  Showing {MAX_DISPLAYED_ERRORS} of{' '}
                  {activeResult.errorCount.toLocaleString('en-IN')} errors.
                </p>
              )}

              <div className="hidden overflow-hidden rounded-base border border-border md:block">
                <table className="w-full border-collapse text-left text-[14px]">
                  <thead className="border-b border-border bg-bg text-[12px] font-medium text-text-muted">
                    <tr>
                      <th className="px-4 py-2.5">Row</th>
                      <th className="px-4 py-2.5">Field</th>
                      <th className="px-4 py-2.5">Message</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {displayedErrors.map((errItem, idx) => (
                      <tr key={`${errItem.row}-${errItem.field}-${idx}`} className="h-10">
                        <td className="px-4 py-2 font-mono text-[13px] text-ink">
                          {errItem.row}
                        </td>
                        <td className="px-4 py-2 font-mono text-[13px] text-text-muted">
                          {errItem.field}
                        </td>
                        <td className="px-4 py-2 text-failed">{errItem.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-2 md:hidden">
                {displayedErrors.map((errItem, idx) => (
                  <div
                    key={`${errItem.row}-${errItem.field}-${idx}`}
                    className="rounded-base border border-border bg-bg p-3 text-[13px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-medium text-ink">
                        Row {errItem.row}
                      </span>
                      <span className="font-mono text-text-muted">{errItem.field}</span>
                    </div>
                    <p className="mt-1 text-failed">{errItem.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
