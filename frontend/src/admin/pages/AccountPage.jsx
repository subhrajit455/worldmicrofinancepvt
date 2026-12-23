import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, KeyRound, Mail, Shield, ShieldCheck, UserCheck } from 'lucide-react';
import { Button, Card, Input, Modal, OtpCodeInput, useToast } from '../../shared/components/ui/index.js';
import * as authService from '../services/authService.js';
import { useAuthStore } from '../store/authStore.js';

export default function AccountPage() {
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const toast = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);

  const [setupData, setSetupData] = useState(null);
  const [setupLoading, setSetupLoading] = useState(false);
  const [secretCopied, setSecretCopied] = useState(false);
  const [enableCode, setEnableCode] = useState('');
  const [enabling, setEnabling] = useState(false);

  const [disableModalOpen, setDisableModalOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [disabling, setDisabling] = useState(false);

  const roleLabel = user?.role === 'superadmin' ? 'Super admin' : 'Staff';
  const initials = (user?.name || roleLabel)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'A';

  async function handleChangePassword(event) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error('New password and confirmation do not match.');
      return;
    }

    setPwdSaving(true);
    try {
      const data = await authService.changePassword({
        currentPassword,
        newPassword
      });
      setSession({
        user: data.user,
        mustChangePassword: data.mustChangePassword
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated.');
    } catch (err) {
      toast.error(authService.getApiErrorMessage(err, 'Unable to change password.'));
    } finally {
      setPwdSaving(false);
    }
  }

  async function handleStartTwoFactorSetup() {
    setSetupLoading(true);
    try {
      const data = await authService.setupTwoFactor();
      setSetupData(data);
      setEnableCode('');
      setSecretCopied(false);
    } catch (err) {
      toast.error(authService.getApiErrorMessage(err, 'Unable to start 2FA setup.'));
    } finally {
      setSetupLoading(false);
    }
  }

  async function handleCopySecret() {
    if (!setupData?.secret) {
      return;
    }
    try {
      await navigator.clipboard.writeText(setupData.secret);
      setSecretCopied(true);
      toast.success('Setup key copied.');
      setTimeout(() => setSecretCopied(false), 1500);
    } catch {
      toast.error('Unable to copy setup key.');
    }
  }

  async function handleEnableTwoFactor(event) {
    event.preventDefault();
    if (enableCode.length !== 6) {
      toast.error('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setEnabling(true);
    try {
      await authService.enableTwoFactor({ code: enableCode });
      setSession({
        user: { ...user, twoFactorEnabled: true },
        mustChangePassword: false
      });
      setSetupData(null);
      setEnableCode('');
      toast.success('Two-factor authentication enabled.');
    } catch (err) {
      toast.error(authService.getApiErrorMessage(err, 'Invalid verification code.'));
    } finally {
      setEnabling(false);
    }
  }

  async function handleDisableTwoFactor(event) {
    event.preventDefault();
    if (disableCode.length !== 6) {
      toast.error('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setDisabling(true);
    try {
      await authService.disableTwoFactor({
        password: disablePassword,
        code: disableCode
      });
      setSession({
        user: { ...user, twoFactorEnabled: false },
        mustChangePassword: false
      });
      setDisableModalOpen(false);
      setDisablePassword('');
      setDisableCode('');
      toast.success('Two-factor authentication disabled.');
    } catch (err) {
      toast.error(authService.getApiErrorMessage(err, 'Unable to disable 2FA.'));
    } finally {
      setDisabling(false);
    }
  }

  const passwordsMismatch =
    Boolean(confirmPassword) && newPassword !== confirmPassword;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-base border border-border bg-primary-soft font-mono text-[15px] font-semibold text-primary">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-[17px] font-semibold text-ink">
                  {user?.name || roleLabel}
                </h2>
                <span className="inline-flex items-center rounded-base border border-border bg-bg px-2 py-0.5 text-[12px] font-medium text-ink">
                  {roleLabel}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[13px] text-text-muted">
                Manage your sign-in credentials and two-factor security.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-3 lg:border-t-0 lg:pt-0 lg:text-right">
            <div className="flex items-center gap-2 lg:flex-col lg:items-end lg:gap-0.5">
              <span className="inline-flex items-center gap-1.5 text-[12px] text-text-muted">
                <Mail size={13} strokeWidth={1.5} aria-hidden="true" />
                <span>Email</span>
              </span>
              <span className="break-all font-mono text-[13px] font-medium text-ink">
                {user?.email || '-'}
              </span>
            </div>

            <div className="flex items-center gap-2 lg:flex-col lg:items-end lg:gap-0.5">
              <span className="inline-flex items-center gap-1.5 text-[12px] text-text-muted">
                <UserCheck size={13} strokeWidth={1.5} aria-hidden="true" />
                <span>Access level</span>
              </span>
              <span className="text-[13px] font-medium text-ink">{roleLabel}</span>
            </div>

            <div className="flex items-center gap-2 lg:flex-col lg:items-end lg:gap-0.5">
              <span className="inline-flex items-center gap-1.5 text-[12px] text-text-muted">
                <Shield size={13} strokeWidth={1.5} aria-hidden="true" />
                <span>2FA status</span>
              </span>
              <span
                className={`inline-flex items-center rounded-base px-2 py-0.5 text-[12px] font-medium ${
                  user?.twoFactorEnabled
                    ? 'bg-paid-bg text-paid'
                    : 'border border-border bg-bg text-text-muted'
                }`}
              >
                {user?.twoFactorEnabled ? 'Enabled' : 'Disabled'}
              </span>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <div className="flex items-start gap-2.5 border-b border-border pb-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-base bg-bg text-primary">
              <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-[16px] font-semibold text-ink">Change password</h3>
              <p className="mt-0.5 text-[13px] text-text-muted">
                Update your password regularly. Must be 10 to 72 characters with at least one letter and one number.
              </p>
            </div>
          </div>

          <form onSubmit={handleChangePassword} className="mt-4 flex flex-col gap-4">
            <Input
              label="Current password"
              type="password"
              size="admin"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="New password"
                type="password"
                size="admin"
                autoComplete="new-password"
                hint="10 to 72 characters, letter + number"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <Input
                label="Confirm new password"
                type="password"
                size="admin"
                autoComplete="new-password"
                error={passwordsMismatch ? 'Passwords do not match.' : ''}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-[12px] text-text-muted">
                Other active sessions are signed out automatically when your password changes.
              </p>
              <Button type="submit" size="admin" loading={pwdSaving}>
                Update password
              </Button>
            </div>
          </form>
        </Card>

        <Card className="lg:col-span-5">
          <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-base bg-bg text-primary">
                <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-[16px] font-semibold text-ink">
                  Two-factor authentication
                </h3>
                <p className="mt-0.5 text-[13px] text-text-muted">
                  Authenticator app verification (TOTP) on every sign-in.
                </p>
              </div>
            </div>
            <span
              className={`inline-flex shrink-0 items-center rounded-base px-2.5 py-0.5 text-[12px] font-medium ${
                user?.twoFactorEnabled
                  ? 'bg-paid-bg text-paid'
                  : 'border border-border bg-bg text-text-muted'
              }`}
            >
              {user?.twoFactorEnabled ? 'Enabled' : 'Disabled'}
            </span>
          </div>

          {!user?.twoFactorEnabled && !setupData && (
            <div className="mt-4 flex flex-col gap-4">
              <div className="rounded-base border border-border bg-bg p-3.5 text-[13px] text-text-muted">
                Add a second verification step using Google Authenticator, Microsoft Authenticator, or any TOTP app.
              </div>
              <div>
                <Button size="admin" loading={setupLoading} onClick={handleStartTwoFactorSetup}>
                  Set up 2FA
                </Button>
              </div>
            </div>
          )}

          {!user?.twoFactorEnabled && setupData && (
            <form onSubmit={handleEnableTwoFactor} className="mt-4 flex flex-col gap-4">
              <div className="flex flex-col gap-3 rounded-base border border-border bg-bg p-3.5 sm:flex-row sm:items-center">
                <div className="inline-flex w-fit shrink-0 rounded-base border border-border bg-surface p-2.5">
                  <QRCodeSVG value={setupData.otpauthUrl} size={136} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-ink">
                    Scan QR code or copy setup key
                  </p>
                  <p className="mt-1 text-[12px] text-text-muted">
                    Use your authenticator app, then enter the 6-digit code below.
                  </p>
                  <div className="mt-2 flex items-center gap-2 rounded-base border border-border bg-surface px-2.5 py-1.5">
                    <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink">
                      {setupData.secret}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopySecret}
                      aria-label="Copy setup key"
                      className="inline-flex shrink-0 items-center gap-1 rounded-base px-1.5 py-0.5 text-[12px] font-medium text-primary hover:bg-primary-soft"
                    >
                      {secretCopied ? (
                        <Check size={13} strokeWidth={2} className="text-paid" aria-hidden="true" />
                      ) : (
                        <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span>{secretCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <OtpCodeInput
                label="Enter 6-digit code to confirm"
                value={enableCode}
                onChange={setEnableCode}
                disabled={enabling}
              />

              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                <Button type="submit" size="admin" loading={enabling}>
                  Verify and enable 2FA
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="admin"
                  disabled={enabling}
                  onClick={() => {
                    setSetupData(null);
                    setEnableCode('');
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {user?.twoFactorEnabled && (
            <div className="mt-4 flex flex-col gap-4">
              <div className="rounded-base border border-border bg-paid-bg p-3.5 text-[13px] text-paid">
                Your account is protected with two-factor authentication.
              </div>
              <div>
                <Button
                  variant="danger"
                  size="admin"
                  onClick={() => {
                    setDisablePassword('');
                    setDisableCode('');
                    setDisableModalOpen(true);
                  }}
                >
                  Disable 2FA
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>

      <Modal
        open={disableModalOpen}
        onClose={() => {
          if (!disabling) {
            setDisableModalOpen(false);
          }
        }}
        title="Disable two-factor authentication"
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={disabling}
              onClick={() => setDisableModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="disable-2fa-form"
              variant="danger-filled"
              size="admin"
              loading={disabling}
            >
              Disable 2FA
            </Button>
          </>
        }
      >
        <form id="disable-2fa-form" onSubmit={handleDisableTwoFactor} className="flex flex-col gap-4">
          <Input
            label="Current password"
            type="password"
            size="admin"
            autoComplete="current-password"
            required
            value={disablePassword}
            onChange={(e) => setDisablePassword(e.target.value)}
          />
          <OtpCodeInput
            label="6-digit authenticator code"
            value={disableCode}
            onChange={setDisableCode}
            disabled={disabling}
          />
        </form>
      </Modal>
    </div>
  );
}
