import { apiRequest, API_BASE } from './client';
import type {
  AlertItem,
  AuditLog,
  ContactTicket,
  IrrigationLog,
  IrrigationZone,
  SensorReading,
  ServiceItem,
  User,
  UserRole,
  WeatherProfile,
} from '../types';

export const authApi = {
  login: (email: string, password: string) =>
    apiRequest<{ access_token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (full_name: string, email: string, password: string) =>
    apiRequest<{ access_token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ full_name, email, password }),
    }),
  me: () => apiRequest<{ user: User }>('/api/auth/me'),
  updateProfile: (payload: { full_name?: string; current_password?: string; new_password?: string }) =>
    apiRequest<{ user: User; message: string }>('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

export const publicApi = {
  summary: () =>
    apiRequest<{ active_zones: number; completed_cycles: number; services_available: number; avg_water_saved_pct: number }>(
      '/api/public/summary'
    ),
  services: (params: { q?: string; category?: string; sort?: string }) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.category && params.category !== 'All') sp.set('category', params.category);
    if (params.sort) sp.set('sort', params.sort);
    return apiRequest<{ services: ServiceItem[] }>(`/api/services?${sp.toString()}`);
  },
  submitContact: (payload: { name: string; email: string; category: string; subject: string; message: string }) =>
    apiRequest<{ id: number; ticket_ref: string; status: string; message: string }>('/api/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const zonesApi = {
  list: (params: { search?: string; status?: string; mode?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.search) sp.set('search', params.search);
    if (params.status && params.status !== 'all') sp.set('status', params.status);
    if (params.mode && params.mode !== 'all') sp.set('mode', params.mode);
    return apiRequest<{ zones: IrrigationZone[] }>(`/api/zones?${sp.toString()}`);
  },
  get: (id: number) => apiRequest<IrrigationZone>(`/api/zones/${id}`),
  create: (payload: Record<string, unknown>) =>
    apiRequest<IrrigationZone>('/api/zones', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id: number, payload: Record<string, unknown>) =>
    apiRequest<IrrigationZone>(`/api/zones/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  remove: (id: number) => apiRequest<{ deleted: boolean; message: string }>(`/api/zones/${id}`, { method: 'DELETE' }),
  valve: (id: number, action: 'open' | 'close', duration_sec = 120, reason = 'Manual operator override') =>
    apiRequest<{ zone_id: number; valve_open: boolean; state: string; message: string }>(`/api/zones/${id}/valve`, {
      method: 'POST',
      body: JSON.stringify({ action, duration_sec, reason }),
    }),
  resetFault: (id: number) =>
    apiRequest<{ zone: IrrigationZone; message: string }>(`/api/zones/${id}/reset-fault`, { method: 'POST' }),
  saveCalibration: (id: number, payload: { dry_raw: number; wet_raw: number; soil_type: string }) =>
    apiRequest<{ zone_id: number; recalculated_moisture_pct: number; dry_raw: number; wet_raw: number }>(
      `/api/zones/${id}/calibration`,
      { method: 'PUT', body: JSON.stringify(payload) }
    ),
  history: (id: number, range = '24h') =>
    apiRequest<{ zone_id: number; range: string; readings: SensorReading[] }>(`/api/zones/${id}/history?range=${range}`),
};

export const telemetryApi = {
  dashboardSummary: () =>
    apiRequest<{
      kpis: {
        total_zones: number;
        online_zones: number;
        active_valves: number;
        avg_moisture_pct: number;
        water_delivered_today_liters: number;
        estimated_water_saved_pct: number;
        unread_alerts: number;
      };
      simulator: { weather_profile: WeatherProfile; auto_tick_enabled: boolean; tick_count: number };
      zones: IrrigationZone[];
      recent_logs: IrrigationLog[];
    }>('/api/dashboard/summary'),
  simConfig: (payload: { weather_profile?: WeatherProfile; auto_tick_enabled?: boolean }) =>
    apiRequest<{ weather_profile: WeatherProfile; auto_tick_enabled: boolean; tick_count: number }>('/api/simulator/config', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  simTick: (payload: { step_minutes?: number; inject_fault_zone_id?: number; fault_type?: 'sensor_fault' | 'tank_empty' } = {}) =>
    apiRequest<{ tick_count: number; zones_updated: number }>('/api/simulator/tick', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logs: (params: { zone_id?: string; trigger_type?: string; search?: string; page?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params.zone_id && params.zone_id !== 'all') sp.set('zone_id', params.zone_id);
    if (params.trigger_type && params.trigger_type !== 'all') sp.set('trigger_type', params.trigger_type);
    if (params.search) sp.set('search', params.search);
    sp.set('page', String(params.page || 1));
    sp.set('limit', String(params.limit || 20));
    return apiRequest<{ logs: IrrigationLog[]; total: number }>(`/api/logs?${sp.toString()}`);
  },
  analyticsSummary: () =>
    apiRequest<{
      by_zone: Array<{ zone_name: string; liters: number; events: number }>;
      by_trigger: Array<{ trigger_type: string; count: number }>;
      total_liters: number;
      total_cycles: number;
    }>('/api/analytics/summary'),
  exportCsvUrl: (params: { zone_id?: string; trigger_type?: string }) => {
    const sp = new URLSearchParams();
    if (params.zone_id && params.zone_id !== 'all') sp.set('zone_id', params.zone_id);
    if (params.trigger_type && params.trigger_type !== 'all') sp.set('trigger_type', params.trigger_type);
    return `${API_BASE}/api/logs/export?${sp.toString()}`;
  },
  alerts: (unreadOnly = false) => apiRequest<{ alerts: AlertItem[] }>(`/api/alerts?unread_only=${unreadOnly}`),
  ackAlert: (id: number) => apiRequest<{ acknowledged: boolean }>(`/api/alerts/${id}/ack`, { method: 'POST' }),
};

export const adminApi = {
  overview: () =>
    apiRequest<{
      kpis: { total_users: number; total_zones: number; open_valves: number; open_tickets: number; critical_alerts: number };
      zones: Array<{ id: number; name: string; device_id: string; moisture_pct: number; state: string; valve_open: boolean; owner_name: string }>;
    }>('/api/admin/overview'),
  emergencyStop: () => apiRequest<{ closed_valves_count: number; message: string }>('/api/admin/emergency-stop', { method: 'POST' }),
  users: (params: { q?: string; role?: string; is_active?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.role && params.role !== 'all') sp.set('role', params.role);
    if (params.is_active && params.is_active !== 'all') sp.set('is_active', params.is_active);
    return apiRequest<{ users: User[]; roles: UserRole[] }>(`/api/admin/users?${sp.toString()}`);
  },
  createUser: (payload: { full_name: string; email: string; password: string; role: UserRole }) =>
    apiRequest<{ user: User }>('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (id: number, payload: { role?: UserRole; is_active?: boolean }) =>
    apiRequest<{ user: User }>(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  tickets: (params: { status?: string; q?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.status && params.status !== 'all') sp.set('status', params.status);
    if (params.q) sp.set('q', params.q);
    return apiRequest<{ tickets: ContactTicket[] }>(`/api/admin/contact?${sp.toString()}`);
  },
  updateTicket: (id: number, payload: { status: string; admin_notes?: string }) =>
    apiRequest<{ ticket: ContactTicket }>(`/api/admin/contact/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  createService: (payload: Record<string, unknown>) =>
    apiRequest<{ service: ServiceItem }>('/api/admin/services', { method: 'POST', body: JSON.stringify(payload) }),
  deleteService: (id: number) => apiRequest<{ deleted: boolean }>(`/api/admin/services/${id}`, { method: 'DELETE' }),
  auditLogs: (params: { action?: string; q?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.action && params.action !== 'all') sp.set('action', params.action);
    if (params.q) sp.set('q', params.q);
    return apiRequest<{ audit_logs: AuditLog[] }>(`/api/admin/audit-logs?${sp.toString()}`);
  },
};

