import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Droplets,
  Plus,
  Play,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  Thermometer,
  ArrowUpRight,
  RotateCcw,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { telemetryApi, zonesApi } from '../api/endpoints';
import { ApiClientError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { IrrigationLog, IrrigationZone, SensorReading, WeatherProfile } from '../types';
import { Button, Card, EmptyState, Skeleton, StateBadge } from '../components/ui/Primitives';
import { ZoneFormModal } from '../components/domain/ZoneFormModal';
import { AdminConsolePage } from './AdminConsolePage';

export function DashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [dashTab, setDashTab] = useState<'telemetry' | 'admin'>(
    searchParams.get('tab') === 'admin' ? 'admin' : 'telemetry'
  );

  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState({
    total_zones: 0,
    online_zones: 0,
    active_valves: 0,
    avg_moisture_pct: 0,
    water_delivered_today_liters: 0,
    estimated_water_saved_pct: 0,
    unread_alerts: 0,
  });
  const [zones, setZones] = useState<IrrigationZone[]>([]);
  const [recentLogs, setRecentLogs] = useState<IrrigationLog[]>([]);
  const [weather, setWeather] = useState<WeatherProfile>('normal');
  const [autoSim, setAutoSim] = useState(false);
  const [tickCount, setTickCount] = useState(0);
  const [stepping, setStepping] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedZoneId, setSelectedZoneId] = useState<number | null>(null);
  const [range, setRange] = useState<'1h' | '6h' | '24h' | '7d'>('24h');
  const [history, setHistory] = useState<SensorReading[]>([]);
  const [busyZoneId, setBusyZoneId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    document.title = 'Dashboard | HydroRoot SmartDrip';
  }, []);

  const fetchSummary = useCallback(async () => {
    try {
      const data = await telemetryApi.dashboardSummary();
      setKpis(data.kpis);
      setZones(data.zones);
      setRecentLogs(data.recent_logs);
      setWeather(data.simulator.weather_profile);
      setTickCount(data.simulator.tick_count);
      setSelectedZoneId(prev => {
        if (prev && data.zones.some(z => z.id === prev)) return prev;
        return data.zones[0]?.id ?? null;
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        showToast('error', 'Failed to sync dashboard', err.message);
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    if (!selectedZoneId) {
      setHistory([]);
      return;
    }
    zonesApi
      .history(selectedZoneId, range)
      .then(res => setHistory(res.readings))
      .catch(() => setHistory([]));
  }, [selectedZoneId, range, tickCount, zones.length]);

  useEffect(() => {
    if (!autoSim) return;
    const id = window.setInterval(async () => {
      try {
        await telemetryApi.simTick({ step_minutes: 5 });
        await fetchSummary();
      } catch {
        setAutoSim(false);
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [autoSim, fetchSummary]);

  const handleStepTick = async () => {
    setStepping(true);
    try {
      await telemetryApi.simTick({ step_minutes: 5 });
      await fetchSummary();
      showToast('info', 'Simulation stepped +5 min', 'Soil moisture & valve states evaluated.');
    } catch (err) {
      showToast('error', 'Simulation restricted', (err as Error).message);
    } finally {
      setStepping(false);
    }
  };

  const handleWeatherChange = async (next: WeatherProfile) => {
    setWeather(next);
    try {
      await telemetryApi.simConfig({ weather_profile: next });
      showToast('success', 'Weather profile updated', `Evapotranspiration set to ${next.replace('_', ' ')}`);
    } catch (err) {
      showToast('error', 'Update failed', (err as Error).message);
    }
  };

  const handleModeToggle = async (z: IrrigationZone) => {
    const nextMode = z.mode === 'auto' ? 'manual' : 'auto';
    setBusyZoneId(z.id);
    try {
      await zonesApi.update(z.id, { mode: nextMode });
      await fetchSummary();
      showToast('success', `${z.name} switched to ${nextMode.toUpperCase()}`);
    } catch (err) {
      showToast('error', 'Mode change denied', (err as Error).message);
    } finally {
      setBusyZoneId(null);
    }
  };

  const handleValveToggle = async (z: IrrigationZone) => {
    setBusyZoneId(z.id);
    const action = z.valve_open ? 'close' : 'open';
    const dur = user?.role === 'technician' ? 120 : 180;
    try {
      const res = await zonesApi.valve(z.id, action, dur, 'Dashboard manual control');
      await fetchSummary();
      showToast('success', z.name, res.message);
    } catch (err) {
      showToast('error', 'Valve action failed', (err as Error).message);
    } finally {
      setBusyZoneId(null);
    }
  };

  const handleResetFault = async (z: IrrigationZone) => {
    setBusyZoneId(z.id);
    try {
      await zonesApi.resetFault(z.id);
      await fetchSummary();
      showToast('success', 'Fault lock cleared', `${z.name} returned to normal monitoring.`);
    } catch (err) {
      showToast('error', 'Fault reset failed', (err as Error).message);
    } finally {
      setBusyZoneId(null);
    }
  };

  const role = user?.role || 'viewer';
  const isAdmin = role === 'admin';
  const canCreateZone = role === 'admin' || role === 'operator';
  const canToggleMode = role === 'admin' || role === 'operator' || role === 'agronomist';
  const canOperateValve = role === 'admin' || role === 'operator' || role === 'technician';
  const canControlSim = role !== 'viewer';

  const switchDashTab = (next: 'telemetry' | 'admin') => {
    setDashTab(next);
    setSearchParams(next === 'admin' ? { tab: 'admin' } : {}, { replace: true });
  };

  const filteredZones = zones.filter(z => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q || z.name.toLowerCase().includes(q) || z.crop_type.toLowerCase().includes(q) || z.device_id.toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (statusFilter === 'all') return true;
    if (statusFilter === 'NEEDS_WATER') return z.moisture_pct < z.min_threshold;
    if (statusFilter === 'OPTIMAL') return z.state === 'IDLE' && z.moisture_pct >= z.min_threshold;
    return z.state === statusFilter;
  });

  const activeChartZone = zones.find(z => z.id === selectedZoneId) || null;
  const chartData = history.map(r => ({
    time: new Date(r.recorded_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    moisture: r.moisture_pct,
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#C2593F]">Live Telemetry &amp; Control</span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F1916]">Irrigation Command Dashboard</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <div className="inline-flex rounded-xl border border-[#DED2C3] bg-[#F3ECE2] p-1">
              <button
                type="button"
                onClick={() => switchDashTab('telemetry')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  dashTab === 'telemetry' ? 'bg-[#FFFDFA] text-[#1F1916] shadow-sm' : 'text-[#5C524B] hover:text-[#1F1916]'
                }`}
              >
                Telemetry &amp; Zones
              </button>
              <button
                type="button"
                onClick={() => switchDashTab('admin')}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  dashTab === 'admin' ? 'bg-[#C2593F] text-white shadow-sm' : 'text-[#8F3A26] hover:text-[#1F1916]'
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" /> Admin Controls
              </button>
            </div>
          )}
          {dashTab === 'telemetry' && (
            <>
              <Button variant="outline" size="sm" onClick={fetchSummary} leftIcon={<RefreshCw className="h-4 w-4" />}>
                Refresh
              </Button>
              {canCreateZone && (
                <Button size="sm" onClick={() => setCreateOpen(true)} leftIcon={<Plus className="h-4 w-4" />}>
                  Add Zone
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {isAdmin && dashTab === 'admin' ? (
        <AdminConsolePage embedded />
      ) : (
        <>

      {/* Role Read-Only Banner for Viewer/Agronomist awareness */}
      {role === 'viewer' && (
        <div className="rounded-xl border border-[#E7C0B3] bg-[#FDF6F3] px-4 py-2.5 text-xs font-medium text-[#742F1F]">
          Read-Only Viewer Mode: You can inspect live moisture gauges, charts, and logs. Valve and zone edits are disabled.
        </div>
      )}

      {/* KPI Row */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-28" />)}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#6E635B]">Zones Online</p>
            <p className="mt-2 font-mono text-3xl font-extrabold text-[#1F1916] tabular-nums">
              {kpis.online_zones} <span className="text-base font-medium text-[#8C8076]">/ {kpis.total_zones}</span>
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#6E635B]">Avg. Root Moisture</p>
            <p className="mt-2 font-mono text-3xl font-extrabold text-[#C2593F] tabular-nums">{kpis.avg_moisture_pct}%</p>
          </Card>
          <Card className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#6E635B]">Active Open Valves</p>
            <div className="mt-2 flex items-center gap-2.5">
              <p className="font-mono text-3xl font-extrabold text-[#1F1916] tabular-nums">{kpis.active_valves}</p>
              {kpis.active_valves > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F9EAE5] border border-[#E7C0B3] px-2.5 py-0.5 text-[11px] font-bold text-[#8F3A26]">
                  <span className="h-2 w-2 rounded-full bg-[#C2593F] animate-ping" /> DRIPPING
                </span>
              )}
            </div>
          </Card>
          <Card className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#6E635B]">Water Delivered / Saved</p>
            <p className="mt-2 font-mono text-2xl font-extrabold text-[#1F1916] tabular-nums">
              {kpis.water_delivered_today_liters}L{' '}
              <span className="text-sm font-bold text-[#C2593F]">(-{kpis.estimated_water_saved_pct}%)</span>
            </p>
          </Card>
        </div>
      )}

      {/* Simulator & Filter Toolbar */}
      <Card className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-bold uppercase tracking-wider text-[#8F3A26] bg-[#F9EAE5] border border-[#E7C0B3] px-2.5 py-1 rounded-lg">
            Physics Twin • Tick #{tickCount}
          </span>
          <select
            aria-label="Weather scenario"
            disabled={!canToggleMode}
            value={weather}
            onChange={e => handleWeatherChange(e.target.value as WeatherProfile)}
            className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-xs font-semibold text-[#2E2622] disabled:opacity-50"
          >
            <option value="normal">Weather: Normal Day (1.0x ET)</option>
            <option value="hot_dry">Weather: Hot &amp; Dry (2.0x ET)</option>
            <option value="humid_rainy">Weather: Humid / Cool (0.5x ET)</option>
          </select>
          <Button
            size="sm"
            variant="secondary"
            disabled={!canControlSim}
            loading={stepping}
            onClick={handleStepTick}
            leftIcon={<Play className="h-3.5 w-3.5" />}
          >
            Step +5 Min
          </Button>
          <button
            type="button"
            disabled={!canControlSim}
            onClick={() => setAutoSim(v => !v)}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all disabled:opacity-50 ${
              autoSim ? 'bg-[#C2593F] text-white border-[#C2593F]' : 'bg-[#FFFDFA] text-[#3C332D] border-[#DDD1C2]'
            }`}
          >
            <Activity className={`h-3.5 w-3.5 ${autoSim ? 'animate-pulse' : ''}`} />
            Auto-Sim: {autoSim ? 'ON (5s)' : 'OFF'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8C8076]" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Filter zones..."
              aria-label="Filter dashboard zones"
              className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] pl-8 pr-3 py-2 text-xs text-[#1F1916] focus:border-[#C2593F] focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by zone state"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-xs font-medium text-[#2E2622]"
          >
            <option value="all">All Statuses</option>
            <option value="WATERING">Watering</option>
            <option value="OPTIMAL">Optimal</option>
            <option value="NEEDS_WATER">Needs Water</option>
            <option value="COOLDOWN">Cooldown</option>
            <option value="MANUAL">Manual</option>
            <option value="FAULT_LOCKED">Fault Locked</option>
          </select>
        </div>
      </Card>

      {/* Zone Cards Grid */}
      {!loading && filteredZones.length === 0 ? (
        <EmptyState
          icon={<Droplets className="h-6 w-6" />}
          title={zones.length === 0 ? 'No irrigation zones configured yet' : 'No zones match your filter'}
          description={
            zones.length === 0
              ? 'Create your first root-zone controller to begin live soil moisture monitoring.'
              : 'Clear your search query or select All Statuses.'
          }
          action={
            zones.length === 0 && canCreateZone ? (
              <Button onClick={() => setCreateOpen(true)}>Create First Zone</Button>
            ) : (
              <Button variant="outline" onClick={() => { setSearch(''); setStatusFilter('all'); }}>
                Clear Filters
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredZones.map(z => (
            <Card key={z.id} hover className="p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#1F1916]">{z.name}</h2>
                    <p className="text-xs text-[#6E635B]">
                      {z.crop_type} &middot; <span className="font-mono">{z.device_id}</span>
                    </p>
                  </div>
                  <StateBadge state={z.state} moisture={z.moisture_pct} min={z.min_threshold} />
                </div>

                <div className="mt-4 flex items-baseline justify-between">
                  <span className="font-mono text-3xl font-extrabold text-[#1F1916] tabular-nums">{z.moisture_pct}%</span>
                  <span className="inline-flex items-center gap-1 text-xs text-[#6E635B] font-mono">
                    <Thermometer className="h-3.5 w-3.5 text-[#C2593F]" /> {z.temperature_c}°C
                  </span>
                </div>

                {/* Progress Bar with Threshold Markers */}
                <div className="relative mt-2.5 h-3 w-full rounded-full bg-[#EFE6DA] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 rounded-full ${
                      z.state === 'FAULT_LOCKED'
                        ? 'bg-rose-600'
                        : z.valve_open
                          ? 'bg-[#C2593F]'
                          : 'bg-[#8F3A26]'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, z.moisture_pct))}%` }}
                  />
                  <div
                    title={`Min ${z.min_threshold}%`}
                    className="absolute top-0 bottom-0 w-0.5 bg-[#1F1916]/60"
                    style={{ left: `${z.min_threshold}%` }}
                  />
                  <div
                    title={`Target ${z.target_threshold}%`}
                    className="absolute top-0 bottom-0 w-0.5 bg-[#C2593F]"
                    style={{ left: `${z.target_threshold}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between text-[11px] font-mono text-[#6E635B]">
                  <span>Min: {z.min_threshold}%</span>
                  <span>Target: {z.target_threshold}%</span>
                </div>
              </div>

              {/* Action Controls */}
              <div className="pt-3 border-t border-[#EFE6DA] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={!canToggleMode || busyZoneId === z.id}
                    title={!canToggleMode ? 'Requires Operator, Agronomist, or Admin role' : 'Toggle Auto/Manual mode'}
                    onClick={() => handleModeToggle(z)}
                    className="rounded-lg border border-[#DDD1C2] bg-[#FAF7F2] px-2.5 py-1.5 text-xs font-semibold text-[#3C332D] hover:bg-[#EFE6DA] disabled:opacity-50"
                  >
                    Mode: <span className="uppercase text-[#C2593F]">{z.mode}</span>
                  </button>

                  {z.state === 'FAULT_LOCKED' ? (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={!canOperateValve}
                      loading={busyZoneId === z.id}
                      onClick={() => handleResetFault(z)}
                      leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                    >
                      Reset Fault
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant={z.valve_open ? 'danger' : 'primary'}
                      disabled={!canOperateValve}
                      title={!canOperateValve ? 'Requires Operator, Technician, or Admin role' : undefined}
                      loading={busyZoneId === z.id}
                      onClick={() => handleValveToggle(z)}
                      leftIcon={<Power className="h-3.5 w-3.5" />}
                    >
                      {z.valve_open ? 'Close Valve' : role === 'technician' ? 'Test Pulse (120s)' : 'Open Valve'}
                    </Button>
                  )}
                </div>

                <Link
                  to={`/zones/${z.id}`}
                  className="flex items-center justify-between rounded-xl bg-[#FAF7F2] px-3 py-2 text-xs font-semibold text-[#4A403A] hover:bg-[#F9EAE5] hover:text-[#8F3A26] transition-colors"
                >
                  <span>Inspect, Calibrate &amp; Fault Test</span>
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Charts & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#1F1916]">Root-Zone Moisture Trend</h2>
              <p className="text-xs text-[#6E635B]">
                {activeChartZone ? `${activeChartZone.name} (${activeChartZone.device_id})` : 'Select a zone'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Chart zone selector"
                value={selectedZoneId || ''}
                onChange={e => setSelectedZoneId(Number(e.target.value))}
                className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-2.5 py-1.5 text-xs font-medium text-[#2E2622]"
              >
                {zones.map(z => (
                  <option key={z.id} value={z.id}>{z.name}</option>
                ))}
              </select>
              <div className="flex rounded-xl border border-[#DDD1C2] overflow-hidden">
                {(['1h', '6h', '24h', '7d'] as const).map(r => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`px-2.5 py-1 text-xs font-semibold ${
                      range === r ? 'bg-[#C2593F] text-white' : 'bg-[#FFFDFA] text-[#5C524B] hover:bg-[#F3ECE2]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="h-64 w-full">
            {chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#6E635B]">
                No telemetry readings yet. Click Step +5 Min to generate readings.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="terracottaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#C2593F" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#C2593F" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7DDD0" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#6E635B' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#6E635B' }} />
                  <Tooltip contentStyle={{ backgroundColor: '#FFFDFA', borderColor: '#E6DCD0', borderRadius: 12 }} />
                  {activeChartZone && (
                    <>
                      <ReferenceLine y={activeChartZone.min_threshold} stroke="#D97706" strokeDasharray="4 4" />
                      <ReferenceLine y={activeChartZone.target_threshold} stroke="#8F3A26" strokeDasharray="4 4" />
                    </>
                  )}
                  <Area type="monotone" dataKey="moisture" stroke="#C2593F" strokeWidth={2.5} fill="url(#terracottaFill)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="lg:col-span-5 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#1F1916]">Recent Valve Events</h2>
            <Link to="/analytics" className="text-xs font-semibold text-[#C2593F] hover:underline">
              Full Logs &rarr;
            </Link>
          </div>
          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {recentLogs.length === 0 ? (
              <p className="text-xs text-[#6E635B] py-8 text-center">No irrigation events logged yet.</p>
            ) : (
              recentLogs.map(log => (
                <div key={log.id} className="rounded-xl border border-[#EFE6DA] bg-[#FAF7F2] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#1F1916]">{log.zone_name}</span>
                    <span className="font-mono font-semibold text-[#C2593F]">{log.action}</span>
                  </div>
                  <p className="mt-1 text-[#5C524B]">{log.notes}</p>
                  <div className="mt-1.5 flex justify-between text-[11px] font-mono text-[#8C8076]">
                    <span>{log.water_liters > 0 ? `${log.water_liters}L delivered` : log.trigger_type}</span>
                    <span>{new Date(log.created_at).toLocaleTimeString()}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <ZoneFormModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={fetchSummary}
        userRole={role}
      />
        </>
      )}
    </div>
  );
}
