import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner
} from '../components/ui/index.js';

const SAMPLE_OPTIONS = [
  { value: 'per_day', label: 'Per day late charge' },
  { value: 'fixed', label: 'Fixed late charge' }
];

export default function PreviewPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [inputValue, setInputValue] = useState('LN-2026-0041');
  const [selectValue, setSelectValue] = useState('per_day');

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6">
      <header className="mb-6 border-b border-border pb-4">
        <h1 className="text-[20px] font-semibold text-ink">
          Base UI Component Preview
        </h1>
        <p className="mt-1 text-[14px] text-text-muted">
          Development-only preview of shared components and states.
        </p>
      </header>

      <div className="flex flex-col gap-6">
        <Card>
          <h2 className="mb-4 text-[16px] font-semibold text-ink">Buttons (Customer 44px &amp; Admin 36px)</h2>
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" size="customer">
                Primary
              </Button>
              <Button variant="primary" size="customer" className="bg-primary-hover">
                Primary Hover
              </Button>
              <Button variant="primary" size="customer" className="ring-2 ring-primary ring-offset-2">
                Primary Focus
              </Button>
              <Button variant="primary" size="customer" disabled>
                Disabled
              </Button>
              <Button variant="primary" size="customer" loading>
                Loading
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" size="admin">
                Secondary
              </Button>
              <Button variant="secondary" size="admin" disabled>
                Secondary Disabled
              </Button>
              <Button variant="danger" size="admin">
                Danger Outlined
              </Button>
              <Button variant="danger-filled" size="admin">
                Confirm Delete
              </Button>
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 text-[16px] font-semibold text-ink">Inputs &amp; Selects</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Loan number (default)"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              hint="Enter your loan account reference"
            />
            <Input
              label="Loan number (focused)"
              defaultValue="LN-2026-0041"
              className="border-primary ring-2 ring-primary"
            />
            <Input
              label="Loan number (error)"
              defaultValue="INVALID"
              error="Enter a valid loan number to continue."
            />
            <Input
              label="Loan number (disabled)"
              defaultValue="LN-2026-0041"
              disabled
            />
            <Select
              label="Charge mode (default)"
              value={selectValue}
              onChange={(e) => setSelectValue(e.target.value)}
              options={SAMPLE_OPTIONS}
            />
            <Select
              label="Charge mode (error)"
              defaultValue=""
              error="Select a charge calculation mode."
              options={[
                { value: '', label: 'Select mode' },
                ...SAMPLE_OPTIONS
              ]}
            />
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 text-[16px] font-semibold text-ink">Status Badges &amp; Spinners</h2>
          <div className="flex flex-wrap items-center gap-4">
            <Badge status="paid" />
            <Badge status="failed" />
            <Badge status="pending" />
            <span className="h-5 w-px bg-border" aria-hidden="true" />
            <div className="flex items-center gap-3 text-primary">
              <Spinner size="sm" label="Small spinner" />
              <Spinner size="md" label="Medium spinner" />
              <Spinner size="lg" label="Large spinner" />
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 text-[16px] font-semibold text-ink">Empty State &amp; Modal</h2>
          <div className="flex flex-col gap-4">
            <EmptyState
              message="No failed EMIs match the current filter."
              actionLabel="Open confirmation modal"
              onAction={() => setModalOpen(true)}
              buttonSize="customer"
            />
          </div>
        </Card>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Confirm charge adjustment"
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger-filled"
              size="admin"
              onClick={() => setModalOpen(false)}
            >
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink">
          This modal centers on desktop and turns into a full-width bottom sheet under 640px.
        </p>
      </Modal>
    </main>
  );
}
