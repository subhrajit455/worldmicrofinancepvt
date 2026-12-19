import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner,
  useToast
} from '../../shared/components/ui/index.js';
import { formatDate } from '../../shared/utils/dates.js';
import {
  formatPaise,
  paiseToRupeesInput,
  rupeesToPaise,
  rupeesToPaiseAllowZero
} from '../../shared/utils/money.js';
import { getApiErrorMessage } from '../services/authService.js';
import * as chargeService from '../services/chargeService.js';

export default function ChargeSettingsPage() {
  const toast = useToast();

  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState({
    mode: 'per_day',
    amountRupees: '0',
    graceDays: '0',
    maxCapRupees: '0',
    gstPercent: '0'
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [previewEmiRupees, setPreviewEmiRupees] = useState('5340');
  const [previewLateDays, setPreviewLateDays] = useState('10');
  const [previewResult, setPreviewResult] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const previewAbortRef = useRef(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await chargeService.getSettings();
      setSaved(data);
      setForm({
        mode: data.mode,
        amountRupees: paiseToRupeesInput(data.amount),
        graceDays: String(data.graceDays),
        maxCapRupees: paiseToRupeesInput(data.maxCap),
        gstPercent: String(data.gstPercent)
      });
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to load charge settings.');
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const parsedDraft = useMemo(() => {
    const amount = rupeesToPaiseAllowZero(form.amountRupees);
    const maxCap =
      form.mode === 'fixed' ? 0 : rupeesToPaiseAllowZero(form.maxCapRupees);
    const graceDays = Number.parseInt(form.graceDays, 10);
    const gstPercent = Number.parseFloat(form.gstPercent);

    const valid =
      amount !== null &&
      maxCap !== null &&
      Number.isInteger(graceDays) &&
      graceDays >= 0 &&
      graceDays <= 365 &&
      Number.isFinite(gstPercent) &&
      gstPercent >= 0 &&
      gstPercent <= 100 &&
      Math.abs(gstPercent * 100 - Math.round(gstPercent * 100)) < 1e-8;

    return {
      valid,
      payload: valid
        ? {
            mode: form.mode,
            amount,
            graceDays,
            maxCap,
            gstPercent
          }
        : null
    };
  }, [form]);

  const hasChanges = useMemo(() => {
    if (!saved || !parsedDraft.payload) {
      return false;
    }
    const p = parsedDraft.payload;
    return (
      p.mode !== saved.mode ||
      p.amount !== saved.amount ||
      p.graceDays !== saved.graceDays ||
      p.maxCap !== saved.maxCap ||
      p.gstPercent !== saved.gstPercent
    );
  }, [saved, parsedDraft]);

  useEffect(() => {
    if (!parsedDraft.valid || !parsedDraft.payload) {
      setPreviewResult(null);
      return undefined;
    }

    const emiPaise = rupeesToPaise(previewEmiRupees);
    const lateDays = Number.parseInt(previewLateDays, 10);
    if (emiPaise === null || !Number.isInteger(lateDays) || lateDays < 0) {
      setPreviewResult(null);
      setPreviewError('Enter a positive EMI amount and non-negative late days.');
      return undefined;
    }

    setPreviewError('');
    const timer = setTimeout(async () => {
      if (previewAbortRef.current) {
        previewAbortRef.current.abort();
      }
      const controller = new AbortController();
      previewAbortRef.current = controller;

      setPreviewLoading(true);
      try {
        const res = await chargeService.previewCharge(
          {
            settings: parsedDraft.payload,
            emiAmount: emiPaise,
            lateDays
          },
          { signal: controller.signal }
        );
        if (previewAbortRef.current !== controller) {
          return;
        }
        setPreviewResult(res);
      } catch (err) {
        if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') {
          return;
        }
        if (previewAbortRef.current !== controller) {
          return;
        }
        setPreviewError(getApiErrorMessage(err, 'Preview failed.'));
      } finally {
        if (previewAbortRef.current === controller) {
          setPreviewLoading(false);
        }
      }
    }, 400);

    return () => {
      clearTimeout(timer);
    };
  }, [parsedDraft, previewEmiRupees, previewLateDays]);

  async function handleConfirmSave() {
    if (!parsedDraft.valid || !parsedDraft.payload) {
      return;
    }
    setSaving(true);
    try {
      const updated = await chargeService.updateSettings(parsedDraft.payload);
      setSaved(updated);
      setForm({
        mode: updated.mode,
        amountRupees: paiseToRupeesInput(updated.amount),
        graceDays: String(updated.graceDays),
        maxCapRupees: paiseToRupeesInput(updated.maxCap),
        gstPercent: String(updated.gstPercent)
      });
      setConfirmOpen(false);
      toast.success('Charge settings saved.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to save charge settings.'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-10 text-primary">
        <Spinner size="lg" label="Loading charge settings" />
      </div>
    );
  }

  if (loadError) {
    return (
      <EmptyState message={loadError} actionLabel="Retry" onAction={loadSettings} />
    );
  }

  const allZero = saved && saved.amount === 0 && saved.maxCap === 0;

  return (
    <div className="flex flex-col gap-4">
      {allZero && (
        <div className="rounded-base border border-pending bg-pending-bg px-4 py-3 text-[14px] text-pending">
          Late charges are currently zero.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="text-[16px] font-semibold text-ink">Late charge rule</h2>
          {saved?.updatedBy && (
            <p className="mt-1 text-[12px] text-text-muted">
              Last updated by {saved.updatedBy.name} on{' '}
              {formatDate(String(saved.updatedAt).slice(0, 10))}
            </p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (parsedDraft.valid && hasChanges) {
                setConfirmOpen(true);
              }
            }}
            className="mt-5 flex flex-col gap-4"
          >
            <Select
              label="Charge mode"
              size="admin"
              value={form.mode}
              onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value }))}
              options={[
                { value: 'per_day', label: 'Per day' },
                { value: 'fixed', label: 'Fixed' }
              ]}
            />
            <Input
              label={form.mode === 'per_day' ? 'Charge per day (Rs)' : 'Fixed charge (Rs)'}
              type="text"
              inputMode="decimal"
              size="admin"
              required
              value={form.amountRupees}
              onChange={(e) => setForm((f) => ({ ...f, amountRupees: e.target.value }))}
            />
            <Input
              label="Grace days"
              type="number"
              min={0}
              max={365}
              size="admin"
              required
              value={form.graceDays}
              onChange={(e) => setForm((f) => ({ ...f, graceDays: e.target.value }))}
            />
            {form.mode === 'per_day' && (
              <Input
                label="Maximum cap (Rs)"
                type="text"
                inputMode="decimal"
                size="admin"
                hint="0 means no cap"
                required
                value={form.maxCapRupees}
                onChange={(e) => setForm((f) => ({ ...f, maxCapRupees: e.target.value }))}
              />
            )}
            <Input
              label="GST percent"
              type="text"
              inputMode="decimal"
              size="admin"
              hint="0 to 100 (up to 2 decimal places)"
              required
              value={form.gstPercent}
              onChange={(e) => setForm((f) => ({ ...f, gstPercent: e.target.value }))}
            />

            <div className="pt-2">
              <Button
                type="submit"
                size="admin"
                disabled={!parsedDraft.valid || !hasChanges}
              >
                Save settings
              </Button>
            </div>
          </form>
        </Card>

        <Card>
          <h2 className="text-[16px] font-semibold text-ink">Try this rule</h2>
          <p className="mt-1 text-[13px] text-text-muted">
            Preview the calculation with your draft values before saving.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="EMI amount (Rs)"
              type="text"
              inputMode="decimal"
              size="admin"
              value={previewEmiRupees}
              onChange={(e) => setPreviewEmiRupees(e.target.value)}
            />
            <Input
              label="Late days (after grace)"
              type="number"
              min={0}
              size="admin"
              value={previewLateDays}
              onChange={(e) => setPreviewLateDays(e.target.value)}
            />
          </div>

          {previewLoading && (
            <div className="mt-6 flex items-center gap-2 text-[13px] text-text-muted">
              <Spinner size="sm" label="Calculating preview" />
              <span>Calculating...</span>
            </div>
          )}

          {previewError && (
            <p className="mt-4 text-[13px] text-failed">{previewError}</p>
          )}

          {previewResult && !previewLoading && (
            <dl className="mt-5 flex flex-col gap-2.5 border-t border-border pt-4 text-[14px]">
              <div className="flex justify-between gap-2">
                <dt className="text-text-muted">EMI</dt>
                <dd className="font-mono tabular-nums text-ink">
                  {formatPaise(previewResult.emi)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-text-muted">Late days</dt>
                <dd className="font-mono text-ink">{previewResult.lateDays}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-text-muted">Base charge</dt>
                <dd className="font-mono tabular-nums text-ink">
                  {formatPaise(previewResult.baseCharge)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-text-muted">GST</dt>
                <dd className="font-mono tabular-nums text-ink">
                  {formatPaise(previewResult.gst)}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-t border-border pt-2 font-semibold">
                <dt className="text-ink">Total payable</dt>
                <dd className="font-mono tabular-nums text-ink">
                  {formatPaise(previewResult.total)}
                </dd>
              </div>
            </dl>
          )}
        </Card>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm charge settings"
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={saving}
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button size="admin" loading={saving} onClick={handleConfirmSave}>
              Save rule
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink">
          The new rule applies to every failed EMI from the next calculation. Open orders keep their
          frozen amount.
        </p>
      </Modal>
    </div>
  );
}
