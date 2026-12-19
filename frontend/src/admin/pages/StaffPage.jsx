import { useCallback, useEffect, useState } from 'react';
import { Copy, Plus } from 'lucide-react';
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
import { getApiErrorMessage } from '../services/authService.js';
import * as staffService from '../services/staffService.js';

const PAGE_SIZE = 25;

function StatusPill({ isActive }) {
  return (
    <span
      className={`inline-flex items-center rounded-base px-2 py-0.5 text-[12px] font-medium ${
        isActive ? 'bg-paid-bg text-paid' : 'bg-failed-bg text-failed'
      }`}
    >
      {isActive ? 'Active' : 'Inactive'}
    </span>
  );
}

export default function StaffPage() {
  const toast = useToast();

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [isActiveFilter, setIsActiveFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    role: 'staff',
    temporaryPassword: ''
  });
  const [creating, setCreating] = useState(false);

  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', role: 'staff', isActive: 'true' });
  const [savingEdit, setSavingEdit] = useState(false);

  const [resetTarget, setResetTarget] = useState(null);
  const [resetting, setResetting] = useState(false);
  const [generatedPassword, setGeneratedPassword] = useState('');

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = { page, limit: PAGE_SIZE };
      if (q) {
        params.q = q;
      }
      if (isActiveFilter !== '') {
        params.isActive = isActiveFilter;
      }
      const data = await staffService.listStaff(params);
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to load staff accounts.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [page, q, isActiveFilter, toast]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  function handleSearchSubmit(event) {
    event.preventDefault();
    setPage(1);
    setQ(searchInput.trim());
  }

  async function handleCreateSubmit(event) {
    event.preventDefault();
    setCreating(true);
    try {
      await staffService.createStaff(createForm);
      setCreateOpen(false);
      setCreateForm({ name: '', email: '', role: 'staff', temporaryPassword: '' });
      toast.success('Staff account created.');
      loadStaff();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to create staff account.'));
    } finally {
      setCreating(false);
    }
  }

  function openEditModal(member) {
    setEditTarget(member);
    setEditForm({
      name: member.name,
      role: member.role,
      isActive: String(member.isActive)
    });
  }

  async function handleEditSubmit(event) {
    event.preventDefault();
    if (!editTarget) {
      return;
    }
    setSavingEdit(true);
    try {
      await staffService.updateStaff(editTarget.id, {
        name: editForm.name,
        role: editForm.role,
        isActive: editForm.isActive === 'true'
      });
      setEditTarget(null);
      toast.success('Staff account updated.');
      loadStaff();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to update staff account.'));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmResetPassword() {
    if (!resetTarget) {
      return;
    }
    setResetting(true);
    try {
      const data = await staffService.resetStaffPassword(resetTarget.id);
      setResetTarget(null);
      setGeneratedPassword(data.temporaryPassword);
      toast.success('Temporary password generated.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to reset password.'));
    } finally {
      setResetting(false);
    }
  }

  async function handleCopyPassword() {
    try {
      await navigator.clipboard.writeText(generatedPassword);
      toast.success('Temporary password copied.');
    } catch {
      toast.error('Copy failed. Select and copy the password manually.');
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <Input
                label="Search name or email"
                size="admin"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <div className="w-full sm:w-40">
              <Select
                label="Status"
                size="admin"
                value={isActiveFilter}
                onChange={(e) => {
                  setPage(1);
                  setIsActiveFilter(e.target.value);
                }}
                options={[
                  { value: '', label: 'All' },
                  { value: 'true', label: 'Active' },
                  { value: 'false', label: 'Inactive' }
                ]}
              />
            </div>
            <Button type="submit" variant="secondary" size="admin">
              Search
            </Button>
          </form>

          <Button size="admin" onClick={() => setCreateOpen(true)}>
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>Add staff</span>
          </Button>
        </div>
      </Card>

      {loading && (
        <div className="flex justify-center py-10 text-primary">
          <Spinner size="lg" label="Loading staff" />
        </div>
      )}

      {!loading && errorMsg && (
        <EmptyState
          message={errorMsg}
          actionLabel="Retry"
          onAction={loadStaff}
        />
      )}

      {!loading && !errorMsg && items.length === 0 && (
        <EmptyState
          message="No staff accounts match your filters."
          actionLabel="Reset filters"
          onAction={() => {
            setSearchInput('');
            setQ('');
            setIsActiveFilter('');
            setPage(1);
          }}
        />
      )}

      {!loading && !errorMsg && items.length > 0 && (
        <>
          <div className="hidden overflow-hidden rounded-base border border-border bg-surface md:block">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead className="border-b border-border bg-bg text-[12px] font-medium text-text-muted">
                <tr>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((member) => (
                  <tr key={member.id} className="h-10 hover:bg-bg">
                    <td className="px-4 py-2 font-medium text-ink">{member.name}</td>
                    <td className="px-4 py-2 text-text-muted">{member.email}</td>
                    <td className="px-4 py-2 text-ink">
                      {member.role === 'superadmin' ? 'SuperAdmin' : 'Staff'}
                    </td>
                    <td className="px-4 py-2">
                      <StatusPill isActive={member.isActive} />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="admin"
                          onClick={() => openEditModal(member)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="secondary"
                          size="admin"
                          onClick={() => setResetTarget(member)}
                        >
                          Reset password
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 md:hidden">
            {items.map((member) => (
              <Card key={member.id}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-ink">{member.name}</p>
                    <p className="truncate text-[13px] text-text-muted">{member.email}</p>
                  </div>
                  <StatusPill isActive={member.isActive} />
                </div>
                <div className="mt-3 flex items-center justify-between text-[13px]">
                  <span className="text-text-muted">Role</span>
                  <span className="font-medium text-ink">
                    {member.role === 'superadmin' ? 'SuperAdmin' : 'Staff'}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                  <Button
                    variant="secondary"
                    size="admin"
                    onClick={() => openEditModal(member)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="secondary"
                    size="admin"
                    onClick={() => setResetTarget(member)}
                  >
                    Reset password
                  </Button>
                </div>
              </Card>
            ))}
          </div>

          <div className="flex items-center justify-between text-[13px] text-text-muted">
            <span>
              Page {page} of {totalPages} ({total} total)
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="admin"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="admin"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add staff account"
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form="create-staff-form" size="admin" loading={creating}>
              Create account
            </Button>
          </>
        }
      >
        <form id="create-staff-form" onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
          <Input
            label="Full name"
            size="admin"
            required
            value={createForm.name}
            onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
          />
          <Input
            label="Email address"
            type="email"
            size="admin"
            required
            value={createForm.email}
            onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
          />
          <Select
            label="Role"
            size="admin"
            value={createForm.role}
            onChange={(e) => setCreateForm((f) => ({ ...f, role: e.target.value }))}
            options={[
              { value: 'staff', label: 'Staff' },
              { value: 'superadmin', label: 'SuperAdmin' }
            ]}
          />
          <Input
            label="Temporary password"
            type="password"
            size="admin"
            hint="10 to 72 characters, letter + number"
            required
            value={createForm.temporaryPassword}
            onChange={(e) =>
              setCreateForm((f) => ({ ...f, temporaryPassword: e.target.value }))
            }
          />
        </form>
      </Modal>

      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Edit staff account"
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={savingEdit}
              onClick={() => setEditTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" form="edit-staff-form" size="admin" loading={savingEdit}>
              Save changes
            </Button>
          </>
        }
      >
        <form id="edit-staff-form" onSubmit={handleEditSubmit} className="flex flex-col gap-4">
          <Input
            label="Full name"
            size="admin"
            required
            value={editForm.name}
            onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
          />
          <Select
            label="Role"
            size="admin"
            value={editForm.role}
            onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
            options={[
              { value: 'staff', label: 'Staff' },
              { value: 'superadmin', label: 'SuperAdmin' }
            ]}
          />
          <Select
            label="Status"
            size="admin"
            value={editForm.isActive}
            onChange={(e) => setEditForm((f) => ({ ...f, isActive: e.target.value }))}
            options={[
              { value: 'true', label: 'Active' },
              { value: 'false', label: 'Inactive' }
            ]}
          />
        </form>
      </Modal>

      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Reset password"
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={resetting}
              onClick={() => setResetTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger-filled"
              size="admin"
              loading={resetting}
              onClick={handleConfirmResetPassword}
            >
              Generate temporary password
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink">
          Generate a new temporary password for <strong>{resetTarget?.name}</strong>? They will be
          signed out everywhere and required to change their password at next sign in.
        </p>
      </Modal>

      <Modal
        open={Boolean(generatedPassword)}
        onClose={() => setGeneratedPassword('')}
        title="Temporary password created"
        footer={
          <Button size="admin" onClick={() => setGeneratedPassword('')}>
            Done
          </Button>
        }
      >
        <p className="text-[14px] text-text-muted">
          Copy this temporary password now. It will not be shown again.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <code className="flex-1 rounded-base border border-border bg-bg px-3 py-2 font-mono text-[14px] text-ink">
            {generatedPassword}
          </code>
          <Button variant="secondary" size="admin" onClick={handleCopyPassword}>
            <Copy size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>Copy</span>
          </Button>
        </div>
      </Modal>
    </div>
  );
}
