import React, { useEffect, useState } from 'react';
import { KeyRound, Save, ShieldCheck, User as UserIcon } from 'lucide-react';
import { authApi } from '../api/endpoints';
import { ApiClientError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Button, Card, Input } from '../components/ui/Primitives';

const ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: ['Full platform administration (/admin)', 'Create/Edit/Delete zones & emergency stop', 'Manage users, roles, tickets & services'],
  operator: ['Create, edit, and delete own crop zones', 'Open/Close valves manually & toggle Auto/Manual', 'Calibrate sensors, run simulator, export CSV'],
  agronomist: ['View farm zones & analytics', 'Edit crop moisture thresholds & calibration curves', 'Acknowledge alerts & export CSV'],
  technician: ['View dashboard & zone diagnostics', 'Calibrate sensors & reset sensor faults', 'Run bounded manual valve flush pulses (<= 120s)'],
  viewer: ['Read-only access to Dashboard & Analytics', 'Export CSV audit logs', 'No valve, zone, or threshold mutations allowed'],
};

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    document.title = 'Profile & Role | HydroRoot SmartDrip';
    if (user) setFullName(user.full_name);
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      showToast('error', 'Invalid name', 'Full name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await authApi.updateProfile({
        full_name: fullName.trim(),
        ...(newPassword ? { current_password: currentPassword, new_password: newPassword } : {}),
      });
      await refreshUser();
      setCurrentPassword('');
      setNewPassword('');
      showToast('success', 'Profile updated');
    } catch (err) {
      showToast('error', 'Update failed', err instanceof ApiClientError ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  if (!user) return null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#C2593F]">Account &amp; RBAC</span>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F1916]">Profile &amp; Permissions</h1>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center gap-3 mb-5">
            <div className="rounded-xl bg-[#F9EAE5] p-2.5 text-[#C2593F]">
              <UserIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1F1916]">Account Details</h2>
              <p className="text-xs text-[#6E635B]">{user.email}</p>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <Input label="Display Name" required value={fullName} onChange={e => setFullName(e.target.value)} />
            <Input label="Current Password (only if changing)" type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />
            <Input label="New Password (8+ chars, upper + number)" type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
            <Button type="submit" loading={saving} leftIcon={<Save className="h-4 w-4" />}>
              Save Profile
            </Button>
          </form>
        </Card>

        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#C2593F]" />
                <h2 className="text-base font-bold text-[#1F1916]">Assigned Role Capabilities</h2>
              </div>
              <span className="rounded-full bg-[#F9EAE5] border border-[#E7C0B3] px-3 py-0.5 text-xs font-bold uppercase text-[#8F3A26]">
                {user.role}
              </span>
            </div>
            <ul className="space-y-2 text-sm text-[#4A403A]">
              {(ROLE_PERMISSIONS[user.role] || []).map(p => (
                <li key={p} className="rounded-xl bg-[#FAF7F2] border border-[#EFE6DA] px-3.5 py-2.5 text-xs font-medium">
                  {p}
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-6">
            <div className="flex items-center gap-2 mb-2">
              <KeyRound className="h-4 w-4 text-[#C2593F]" />
              <h2 className="text-sm font-bold text-[#1F1916]">ESP32 Hardware Telemetry Key</h2>
            </div>
            <p className="text-xs text-[#5C524B] mb-3">
              Include this header when posting field sensor packets to <code className="font-mono">POST /api/telemetry/ingest</code>:
            </p>
            <div className="rounded-xl bg-[#FAF7F2] border border-[#E6DCD0] p-3 font-mono text-xs text-[#1F1916]">
              X-Device-Key: &lt;your-backend-DEVICE_API_KEY&gt;
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
