import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldAlert,
  Users,
  Inbox,
  Wrench,
  FileClock,
  Activity,
  Plus,
  Trash2,
  OctagonAlert,
} from 'lucide-react';
import { adminApi, publicApi } from '../api/endpoints';
import { ApiClientError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { AuditLog, ContactTicket, ServiceItem, User, UserRole } from '../types';
import { Button, Card, Input, Select, StateBadge } from '../components/ui/Primitives';
import { ConfirmDialog, Modal } from '../components/ui/Modal';

type TabKey = 'overview' | 'users' | 'tickets' | 'services' | 'audit';

export function AdminConsolePage({ embedded = false }: { embedded?: boolean }) {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<TabKey>('overview');
  const [overview, setOverview] = useState<{
    kpis: { total_users: number; total_zones: number; open_valves: number; open_tickets: number; critical_alerts: number };
    zones: Array<{ id: number; name: string; device_id: string; moisture_pct: number; state: string; valve_open: boolean; owner_name: string }>;
  }>({ kpis: { total_users: 0, total_zones: 0, open_valves: 0, open_tickets: 0, critical_alerts: 0 }, zones: [] });

  const [users, setUsers] = useState<User[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ full_name: '', email: '', password: '', role: 'operator' as UserRole });

  const [tickets, setTickets] = useState<ContactTicket[]>([]);
  const [ticketFilter, setTicketFilter] = useState('all');
  const [ticketSearch, setTicketSearch] = useState('');
  const [selectedTicket, setSelectedTicket] = useState<ContactTicket | null>(null);
  const [ticketStatus, setTicketStatus] = useState<'received' | 'in_progress' | 'resolved'>('received');
  const [ticketNotes, setTicketNotes] = useState('');

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [svcForm, setSvcForm] = useState({
    title: '',
    category: 'Automation',
    summary: '',
    complexity: 'Standard',
    hardware: 'ESP32 + Capacitive v2.0',
    sla: '24/7 monitoring',
  });

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditAction, setAuditAction] = useState('all');
  const [auditSearch, setAuditSearch] = useState('');
  const [emergencyConfirm, setEmergencyConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Admin Console | HydroRoot SmartDrip';
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [ov, uRes, tRes, sRes, aRes] = await Promise.all([
        adminApi.overview(),
        adminApi.users({ q: userSearch, role: roleFilter }),
        adminApi.tickets({ status: ticketFilter, q: ticketSearch }),
        publicApi.services({}),
        adminApi.auditLogs({ action: auditAction, q: auditSearch }),
      ]);
      setOverview(ov);
      setUsers(uRes.users);
      setTickets(tRes.tickets);
      setServices(sRes.services);
      setAuditLogs(aRes.audit_logs);
    } catch (err) {
      if (err instanceof ApiClientError) {
        showToast('error', 'Admin sync error', err.message);
      }
    }
  }, [userSearch, roleFilter, ticketFilter, ticketSearch, auditAction, auditSearch, showToast]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleEmergencyStop = async () => {
    setBusy(true);
    try {
      const res = await adminApi.emergencyStop();
      showToast('warning', 'Emergency Stop Executed', res.message);
      setEmergencyConfirm(false);
      await refreshAll();
    } catch (err) {
      showToast('error', 'Emergency stop failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (u: User, nextRole: UserRole) => {
    try {
      await adminApi.updateUser(u.id, { role: nextRole });
      showToast('success', 'Role updated', `${u.email} is now ${nextRole.toUpperCase()}`);
      await refreshAll();
    } catch (err) {
      showToast('error', 'Role update blocked', (err as Error).message);
    }
  };

  const handleToggleActive = async (u: User) => {
    try {
      await adminApi.updateUser(u.id, { is_active: !u.is_active });
      showToast('info', u.is_active ? 'Account suspended' : 'Account reactivated', u.email);
      await refreshAll();
    } catch (err) {
      showToast('error', 'Action blocked', (err as Error).message);
    }
  };

  const handleInviteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.createUser(inviteForm);
      showToast('success', 'User created', `${inviteForm.email} (${inviteForm.role})`);
      setInviteOpen(false);
      setInviteForm({ full_name: '', email: '', password: '', role: 'operator' });
      await refreshAll();
    } catch (err) {
      showToast('error', 'User creation failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;
    setBusy(true);
    try {
      await adminApi.updateTicket(selectedTicket.id, { status: ticketStatus, admin_notes: ticketNotes });
      showToast('success', 'Ticket updated', `${selectedTicket.ticket_ref} marked ${ticketStatus}`);
      setSelectedTicket(null);
      await refreshAll();
    } catch (err) {
      showToast('error', 'Update failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.createService(svcForm);
      showToast('success', 'Service added to public catalog');
      setServiceModalOpen(false);
      setSvcForm({ title: '', category: 'Automation', summary: '', complexity: 'Standard', hardware: 'ESP32 + Capacitive v2.0', sla: '24/7 monitoring' });
      await refreshAll();
    } catch (err) {
      showToast('error', 'Failed to add service', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteService = async (id: number) => {
    try {
      await adminApi.deleteService(id);
      showToast('info', 'Service removed');
      await refreshAll();
    } catch (err) {
      showToast('error', 'Delete failed', (err as Error).message);
    }
  };

  const tabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'overview', label: 'Overview & Valves', icon: <Activity className="h-4 w-4" /> },
    { key: 'users', label: `Users & Roles (${users.length})`, icon: <Users className="h-4 w-4" /> },
    { key: 'tickets', label: `Contact Inbox (${tickets.length})`, icon: <Inbox className="h-4 w-4" /> },
    { key: 'services', label: `Services (${services.length})`, icon: <Wrench className="h-4 w-4" /> },
    { key: 'audit', label: 'Audit Logs', icon: <FileClock className="h-4 w-4" /> },
  ];

  return (
    <div className={embedded ? 'space-y-6' : 'mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6'}>
      {/* Header + Emergency Kill Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#C2593F]">
            <ShieldAlert className="h-3.5 w-3.5" /> System Administration Console
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F1916]">Platform Governance &amp; Controls</h1>
        </div>
        <Button
          variant="danger"
          onClick={() => setEmergencyConfirm(true)}
          leftIcon={<OctagonAlert className="h-4 w-4" />}
        >
          Emergency: Close All Valves
        </Button>
      </div>

      {/* Global KPIs */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <p className="text-xs text-[#6E635B] font-semibold">Total Users</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#1F1916]">{overview.kpis.total_users}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#6E635B] font-semibold">Total Zones</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#1F1916]">{overview.kpis.total_zones}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#6E635B] font-semibold">Open Valves</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#C2593F]">{overview.kpis.open_valves}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#6E635B] font-semibold">Open Tickets</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#1F1916]">{overview.kpis.open_tickets}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-[#6E635B] font-semibold">Critical Alerts</p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-rose-700">{overview.kpis.critical_alerts}</p>
        </Card>
      </div>

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-2 border-b border-[#E6DCD0] pb-3">
        {tabs.map(t => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
              tab === t.key ? 'bg-[#C2593F] text-white shadow-sm' : 'bg-[#F3ECE2] text-[#4A403A] hover:bg-[#E7DDD0]'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Overview */}
      {tab === 'overview' && (
        <Card className="overflow-hidden">
          <div className="px-6 py-4 border-b border-[#EFE6DA]">
            <h2 className="text-base font-bold text-[#1F1916]">Global Cross-Tenant Zone Monitor</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F3ECE2] font-semibold uppercase text-[#4A403A]">
                <tr>
                  <th className="px-5 py-3">Zone</th>
                  <th className="px-5 py-3">Owner</th>
                  <th className="px-5 py-3">Device ID</th>
                  <th className="px-5 py-3">Moisture</th>
                  <th className="px-5 py-3">Valve</th>
                  <th className="px-5 py-3">FSM State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE6DA]">
                {overview.zones.map(z => (
                  <tr key={z.id} className="hover:bg-[#FAF7F2]">
                    <td className="px-5 py-3 font-bold text-[#1F1916]">{z.name}</td>
                    <td className="px-5 py-3 text-[#5C524B]">{z.owner_name}</td>
                    <td className="px-5 py-3 font-mono">{z.device_id}</td>
                    <td className="px-5 py-3 font-mono font-bold">{z.moisture_pct}%</td>
                    <td className="px-5 py-3 font-mono font-bold text-[#C2593F]">{z.valve_open ? 'OPEN' : 'CLOSED'}</td>
                    <td className="px-5 py-3"><StateBadge state={z.state as any} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* TAB 2: Users & Roles */}
      {tab === 'users' && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-wrap gap-3 items-center justify-between">
            <div className="flex flex-wrap gap-2.5 items-center">
              <input
                type="text"
                value={userSearch}
                onChange={e => setUserSearch(e.target.value)}
                placeholder="Search name or email..."
                className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-xs text-[#1F1916]"
              />
              <select
                value={roleFilter}
                onChange={e => setRoleFilter(e.target.value)}
                className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-xs font-medium text-[#2E2622]"
              >
                <option value="all">Role: All</option>
                <option value="admin">Admin</option>
                <option value="operator">Operator</option>
                <option value="agronomist">Agronomist</option>
                <option value="technician">Technician</option>
                <option value="viewer">Viewer</option>
              </select>
            </div>
            <Button size="sm" onClick={() => setInviteOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
              Invite / Create User
            </Button>
          </Card>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F3ECE2] font-semibold uppercase text-[#4A403A]">
                  <tr>
                    <th className="px-5 py-3">User</th>
                    <th className="px-5 py-3">Email</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE6DA]">
                  {users.map(u => {
                    const isSelf = u.id === currentUser?.id;
                    return (
                      <tr key={u.id} className="hover:bg-[#FAF7F2]">
                        <td className="px-5 py-3 font-bold text-[#1F1916]">{u.full_name}</td>
                        <td className="px-5 py-3 font-mono text-[#5C524B]">{u.email}</td>
                        <td className="px-5 py-3">
                          <select
                            aria-label={`Role for ${u.email}`}
                            disabled={isSelf}
                            value={u.role}
                            onChange={e => handleRoleChange(u, e.target.value as UserRole)}
                            className="rounded-lg border border-[#DDD1C2] bg-[#FFFDFA] px-2 py-1 text-xs font-semibold text-[#1F1916] disabled:opacity-50"
                          >
                            <option value="admin">admin</option>
                            <option value="operator">operator</option>
                            <option value="agronomist">agronomist</option>
                            <option value="technician">technician</option>
                            <option value="viewer">viewer</option>
                          </select>
                        </td>
                        <td className="px-5 py-3">
                          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${u.is_active ? 'bg-[#F9EAE5] text-[#8F3A26]' : 'bg-rose-100 text-rose-800'}`}>
                            {u.is_active ? 'Active' : 'Suspended'}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Button
                            size="sm"
                            variant={u.is_active ? 'outline' : 'secondary'}
                            disabled={isSelf}
                            onClick={() => handleToggleActive(u)}
                          >
                            {isSelf ? 'Current Session' : u.is_active ? 'Suspend' : 'Activate'}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 3: Contact Inbox */}
      {tab === 'tickets' && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={ticketSearch}
              onChange={e => setTicketSearch(e.target.value)}
              placeholder="Search ticket ref, sender, or subject..."
              aria-label="Search support tickets"
              className="flex-1 min-w-[200px] rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-xs"
            />
            <select
              aria-label="Filter tickets by status"
              value={ticketFilter}
              onChange={e => setTicketFilter(e.target.value)}
              className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-xs font-medium"
            >
              <option value="all">All Statuses</option>
              <option value="received">Received</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
            </select>
          </Card>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F3ECE2] font-semibold uppercase text-[#4A403A]">
                  <tr>
                    <th className="px-5 py-3">Ticket</th>
                    <th className="px-5 py-3">Sender</th>
                    <th className="px-5 py-3">Category</th>
                    <th className="px-5 py-3">Subject</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE6DA]">
                  {tickets.map(t => (
                    <tr key={t.id} className="hover:bg-[#FAF7F2]">
                      <td className="px-5 py-3 font-mono font-bold text-[#C2593F]">{t.ticket_ref}</td>
                      <td className="px-5 py-3">{t.name} ({t.email})</td>
                      <td className="px-5 py-3">{t.category}</td>
                      <td className="px-5 py-3 font-semibold text-[#1F1916]">{t.subject}</td>
                      <td className="px-5 py-3 uppercase font-mono">{t.status}</td>
                      <td className="px-5 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedTicket(t);
                            setTicketStatus(t.status);
                            setTicketNotes(t.admin_notes || '');
                          }}
                        >
                          Manage
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 4: Services Catalog */}
      {tab === 'services' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setServiceModalOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
              Add Service Module
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {services.map(s => (
              <Card key={s.id} className="p-5 flex flex-col justify-between">
                <div>
                  <span className="text-[11px] font-bold text-[#C2593F] uppercase">{s.category}</span>
                  <h3 className="mt-1 text-base font-bold text-[#1F1916]">{s.title}</h3>
                  <p className="mt-1 text-xs text-[#5C524B]">{s.summary}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-[#EFE6DA] flex justify-end">
                  <Button size="sm" variant="danger" onClick={() => handleDeleteService(s.id)} leftIcon={<Trash2 className="h-3.5 w-3.5" />}>
                    Remove
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: Audit Logs */}
      {tab === 'audit' && (
        <div className="space-y-4">
          <Card className="p-4 flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={auditSearch}
              onChange={e => setAuditSearch(e.target.value)}
              placeholder="Filter by actor email or action..."
              aria-label="Search audit logs"
              className="flex-1 min-w-[200px] rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-xs"
            />
            <select
              aria-label="Filter audit action"
              value={auditAction}
              onChange={e => setAuditAction(e.target.value)}
              className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-xs font-medium"
            >
              <option value="all">All Actions</option>
              <option value="EMERGENCY_STOP">EMERGENCY_STOP</option>
              <option value="ZONE_CREATED">ZONE_CREATED</option>
              <option value="ZONE_DELETED">ZONE_DELETED</option>
              <option value="VALVE_OVERRIDE_OPEN">VALVE_OVERRIDE_OPEN</option>
              <option value="USER_CREATED">USER_CREATED</option>
              <option value="ROLE_CHANGED">ROLE_CHANGED</option>
              <option value="TICKET_UPDATED">TICKET_UPDATED</option>
            </select>
          </Card>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F3ECE2] font-semibold uppercase text-[#4A403A]">
                  <tr>
                    <th className="px-5 py-3">Timestamp</th>
                    <th className="px-5 py-3">Actor</th>
                    <th className="px-5 py-3">Action</th>
                    <th className="px-5 py-3">Target</th>
                    <th className="px-5 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE6DA]">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-[#6E635B]">
                        No matching audit logs found.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map(a => (
                      <tr key={a.id} className="hover:bg-[#FAF7F2]">
                        <td className="px-5 py-3 font-mono whitespace-nowrap">{new Date(a.created_at).toLocaleString()}</td>
                        <td className="px-5 py-3">{a.actor_email} ({a.actor_role})</td>
                        <td className="px-5 py-3 font-mono font-bold text-[#C2593F]">{a.action}</td>
                        <td className="px-5 py-3 font-mono">{a.target_type}:{a.target_id}</td>
                        <td className="px-5 py-3 font-mono text-[#5C524B]">{a.details_json}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* Modals */}
      <ConfirmDialog
        isOpen={emergencyConfirm}
        onClose={() => setEmergencyConfirm(false)}
        onConfirm={handleEmergencyStop}
        loading={busy}
        title="Emergency Close All Valves"
        description="This immediately de-energizes all open drip solenoid valves across every zone on the platform and switches active zones into soak cooldown."
        confirmText="Close All Valves Now"
      />

      <Modal isOpen={inviteOpen} onClose={() => setInviteOpen(false)} title="Create Team Account">
        <form onSubmit={handleInviteUser} className="space-y-4">
          <Input label="Full Name" required value={inviteForm.full_name} onChange={e => setInviteForm({ ...inviteForm, full_name: e.target.value })} />
          <Input label="Email Address" type="email" required value={inviteForm.email} onChange={e => setInviteForm({ ...inviteForm, email: e.target.value })} />
          <Input label="Temporary Password (8+ chars)" type="password" required value={inviteForm.password} onChange={e => setInviteForm({ ...inviteForm, password: e.target.value })} />
          <Select label="Assign Role" value={inviteForm.role} onChange={e => setInviteForm({ ...inviteForm, role: e.target.value as UserRole })}>
            <option value="operator">operator</option>
            <option value="agronomist">agronomist</option>
            <option value="technician">technician</option>
            <option value="viewer">viewer</option>
            <option value="admin">admin</option>
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>Create User</Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(selectedTicket)} onClose={() => setSelectedTicket(null)} title={`Ticket ${selectedTicket?.ticket_ref}`}>
        {selectedTicket && (
          <form onSubmit={handleSaveTicket} className="space-y-4">
            <div className="rounded-xl bg-[#FAF7F2] border border-[#EFE6DA] p-4 text-xs space-y-1">
              <p className="font-bold text-[#1F1916]">{selectedTicket.subject}</p>
              <p className="text-[#5C524B]">{selectedTicket.name} &middot; {selectedTicket.email}</p>
              <p className="pt-2 text-[#2E2622]">{selectedTicket.message}</p>
            </div>
            <Select label="Ticket Status" value={ticketStatus} onChange={e => setTicketStatus(e.target.value as any)}>
              <option value="received">received</option>
              <option value="in_progress">in_progress</option>
              <option value="resolved">resolved</option>
            </Select>
            <Input label="Admin Resolution Notes" value={ticketNotes} onChange={e => setTicketNotes(e.target.value)} placeholder="Internal response or action taken..." />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setSelectedTicket(null)}>Cancel</Button>
              <Button type="submit" loading={busy}>Update Ticket</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal isOpen={serviceModalOpen} onClose={() => setServiceModalOpen(false)} title="Add Service Module">
        <form onSubmit={handleCreateService} className="space-y-4">
          <Input label="Title" required value={svcForm.title} onChange={e => setSvcForm({ ...svcForm, title: e.target.value })} />
          <Select label="Category" value={svcForm.category} onChange={e => setSvcForm({ ...svcForm, category: e.target.value })}>
            <option value="Automation">Automation</option>
            <option value="Hardware Integration">Hardware Integration</option>
            <option value="Analytics">Analytics</option>
            <option value="Support & Calibration">Support &amp; Calibration</option>
          </Select>
          <Input label="Summary" required value={svcForm.summary} onChange={e => setSvcForm({ ...svcForm, summary: e.target.value })} />
          <Select label="Complexity" value={svcForm.complexity} onChange={e => setSvcForm({ ...svcForm, complexity: e.target.value })}>
            <option value="Plug & Play">Plug &amp; Play</option>
            <option value="Guided">Guided</option>
            <option value="Standard">Standard</option>
            <option value="Enterprise">Enterprise</option>
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setServiceModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>Create Service</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
