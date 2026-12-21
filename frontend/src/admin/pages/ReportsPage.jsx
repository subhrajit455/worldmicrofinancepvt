import { useMemo, useState } from 'react';
import {
  Button,
  Card,
  Input,
  Select,
  useToast
} from '../../shared/components/ui/index.js';
import { currentIstYearMonth, formatMonth } from '../../shared/utils/dates.js';
import * as reportService from '../services/reportService.js';

const YEAR_RANGE = 3;

const FORMAT_OPTIONS = [
  { value: 'xlsx', label: 'Excel (.xlsx)' },
  { value: 'pdf', label: 'PDF (.pdf)' }
];

function ReportCard({ title, description, supportsDateRange, type }) {
  const toast = useToast();
  const initial = useMemo(() => currentIstYearMonth(), []);

  const [format, setFormat] = useState('xlsx');
  const [periodMode, setPeriodMode] = useState('month');
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [downloading, setDownloading] = useState(false);

  const yearOptions = useMemo(() => {
    const currentYear = Number.parseInt(initial.year, 10);
    const list = [];
    for (let y = currentYear - YEAR_RANGE; y <= currentYear + 1; y += 1) {
      list.push({ value: String(y), label: String(y) });
    }
    return list;
  }, [initial.year]);

  const monthOptions = useMemo(() => {
    const list = [];
    for (let m = 1; m <= 12; m += 1) {
      const mm = String(m).padStart(2, '0');
      list.push({ value: mm, label: formatMonth(`2026-${mm}`).split(' ')[0] });
    }
    return list;
  }, []);

  async function handleDownload() {
    const params = { type, format };
    if (!supportsDateRange || periodMode === 'month') {
      params.month = `${year}-${month}`;
    } else {
      if (!from || !to) {
        toast.error('Please enter both From and To dates (YYYY-MM-DD).');
        return;
      }
      params.from = from;
      params.to = to;
    }

    setDownloading(true);
    try {
      await reportService.exportReport(params);
    } catch (err) {
      toast.error(err?.message || 'Unable to download report.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Card className="flex flex-col justify-between gap-4">
      <div>
        <h2 className="text-[16px] font-semibold text-ink">{title}</h2>
        <p className="mt-1 text-[14px] text-text-muted">{description}</p>
      </div>

      <div className="flex flex-col gap-3">
        <Select
          label="Format"
          size="admin"
          value={format}
          onChange={(e) => setFormat(e.target.value)}
          options={FORMAT_OPTIONS}
        />

        {supportsDateRange && (
          <Select
            label="Period"
            size="admin"
            value={periodMode}
            onChange={(e) => setPeriodMode(e.target.value)}
            options={[
              { value: 'month', label: 'By month' },
              { value: 'range', label: 'Date range (max 366 days)' }
            ]}
          />
        )}

        {!supportsDateRange || periodMode === 'month' ? (
          <div className="grid grid-cols-2 gap-2">
            <Select
              label="Month"
              size="admin"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              options={monthOptions}
            />
            <Select
              label="Year"
              size="admin"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              options={yearOptions}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input
              label="From (YYYY-MM-DD)"
              size="admin"
              placeholder="2026-12-01"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <Input
              label="To (YYYY-MM-DD)"
              size="admin"
              placeholder="2026-12-31"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        )}

        <div className="pt-1">
          <Button
            variant="primary"
            size="admin"
            loading={downloading}
            onClick={handleDownload}
            fullWidth
          >
            Download
          </Button>
        </div>
      </div>
    </Card>
  );
}

export default function ReportsPage() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <ReportCard
        type="paid_list"
        title="Paid list"
        description="Use this to update the main loan application. Includes online payments only. Rows marked for review need checking before you use them."
        supportsDateRange
      />
      <ReportCard
        type="payments"
        title="Payments"
        description="All paid Razorpay payments in the selected period. Rows marked for review need checking before you use them."
        supportsDateRange
      />
      <ReportCard
        type="failed_list"
        title="Failed list"
        description="Failed EMIs for the selected month with live late charges and GST as of today."
        supportsDateRange={false}
      />
    </div>
  );
}
