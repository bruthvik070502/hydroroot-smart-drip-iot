import { useCallback, useEffect, useState } from 'react';
import { Download, Filter, Search, BarChart3 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { telemetryApi, zonesApi } from '../api/endpoints';
import { useToast } from '../context/ToastContext';
import type { IrrigationLog, IrrigationZone } from '../types';
import { Button, Card, EmptyState, Skeleton } from '../components/ui/Primitives';

const PIE_COLORS = ['#C2593F', '#8F3A26', '#D4A373', '#4A403A'];

export function AnalyticsPage() {
  const { showToast } = useToast();
  const [zones, setZones] = useState<IrrigationZone[]>([]);
  const [logs, setLogs] = useState<IrrigationLog[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<{
    by_zone: Array<{ zone_name: string; liters: number; events: number }>;
    by_trigger: Array<{ trigger_type: string; count: number }>;
    total_liters: number;
    total_cycles: number;
  }>({ by_zone: [], by_trigger: [], total_liters: 0, total_cycles: 0 });

  const [zoneFilter, setZoneFilter] = useState('all');
  const [triggerFilter, setTriggerFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const PAGE_SIZE = 25;

  useEffect(() => {
    document.title = 'Analytics & Logs | HydroRoot SmartDrip';
    zonesApi.list().then(r => setZones(r.zones)).catch(() => {});
    telemetryApi.analyticsSummary().then(setSummary).catch(() => {});
  }, []);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await telemetryApi.logs({ zone_id: zoneFilter, trigger_type: triggerFilter, search, page, limit: PAGE_SIZE });
      setLogs(res.logs);
      setTotal(res.total);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [zoneFilter, triggerFilter, search, page]);

  useEffect(() => {
    const t = window.setTimeout(loadLogs, 180);
    return () => window.clearTimeout(t);
  }, [loadLogs]);

  const handleZoneFilterChange = (val: string) => {
    setZoneFilter(val);
    setPage(1);
  };

  const handleTriggerFilterChange = (val: string) => {
    setTriggerFilter(val);
    setPage(1);
  };

  const handleSearchChange = (val: string) => {
    setSearch(val);
    setPage(1);
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const token = localStorage.getItem('hydroroot_token');
      const url = telemetryApi.exportCsvUrl({ zone_id: zoneFilter, trigger_type: triggerFilter });
      const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `irrigation_logs_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      showToast('success', 'CSV exported', 'Filtered irrigation audit log downloaded.');
    } catch {
      showToast('error', 'CSV export failed');
    } finally {
      setExporting(false);
    }
  };

  const clearFilters = () => {
    setZoneFilter('all');
    setTriggerFilter('all');
    setSearch('');
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#C2593F]">Water Conservation &amp; Audit</span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F1916]">Analytics &amp; Irrigation Logs</h1>
        </div>
        <Button onClick={handleExportCsv} loading={exporting} leftIcon={<Download className="h-4 w-4" />}>
          Export CSV
        </Button>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#1F1916]">Water Volume Delivered by Zone (Liters)</h2>
              <p className="text-xs text-[#6E635B]">Total logged: {summary.total_liters}L across {summary.total_cycles} completed cycles</p>
            </div>
            <BarChart3 className="h-5 w-5 text-[#C2593F]" />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.by_zone}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7DDD0" />
                <XAxis dataKey="zone_name" tick={{ fontSize: 11, fill: '#5C524B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#5C524B' }} />
                <Tooltip contentStyle={{ backgroundColor: '#FFFDFA', borderColor: '#E6DCD0', borderRadius: 12 }} />
                <Bar dataKey="liters" fill="#C2593F" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-5 p-6">
          <h2 className="text-base font-bold text-[#1F1916] mb-1">Events by Trigger Type</h2>
          <p className="text-xs text-[#6E635B] mb-4">Auto hysteresis vs. Manual overrides vs. Safety cutoffs</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={summary.by_trigger} dataKey="count" nameKey="trigger_type" cx="50%" cy="50%" innerRadius={48} outerRadius={80} paddingAngle={3}>
                  {summary.by_trigger.map((entry, idx) => (
                    <Cell key={entry.trigger_type} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: '#FFFDFA', borderColor: '#E6DCD0', borderRadius: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Filter Toolbar */}
      <Card className="p-4 flex flex-wrap items-center gap-3 justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <Filter className="h-4 w-4 text-[#6E635B]" />
          <select
            aria-label="Filter logs by zone"
            value={zoneFilter}
            onChange={e => handleZoneFilterChange(e.target.value)}
            className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-xs font-medium text-[#2E2622]"
          >
            <option value="all">All Zones</option>
            {zones.map(z => <option key={z.id} value={String(z.id)}>{z.name}</option>)}
          </select>
          <select
            aria-label="Filter logs by trigger type"
            value={triggerFilter}
            onChange={e => handleTriggerFilterChange(e.target.value)}
            className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-xs font-medium text-[#2E2622]"
          >
            <option value="all">All Triggers</option>
            <option value="auto_threshold">Auto Threshold</option>
            <option value="manual_override">Manual Override</option>
            <option value="safety_cutoff">Safety Cutoff</option>
            <option value="fault_lock">Fault Lock</option>
          </select>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8C8076]" />
            <input
              type="text"
              value={search}
              onChange={e => handleSearchChange(e.target.value)}
              placeholder="Search notes or action..."
              className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] pl-8 pr-3 py-2 text-xs text-[#1F1916]"
            />
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={clearFilters}>
          Clear Filters ({total})
        </Button>
      </Card>

      {/* Logs Table */}
      {loading ? (
        <Skeleton className="h-64" />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" />}
          title="No matching irrigation logs"
          description="Try clearing your zone or trigger filters."
          action={<Button variant="outline" onClick={clearFilters}>Clear Filters</Button>}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F3ECE2] font-semibold uppercase text-[#4A403A] border-b border-[#E6DCD0]">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Zone</th>
                  <th className="px-4 py-3">Trigger</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Moisture</th>
                  <th className="px-4 py-3">Duration / Volume</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE6DA] text-[#3C332D]">
                {logs.map(l => (
                  <tr key={l.id} className="hover:bg-[#FAF7F2]">
                    <td className="px-4 py-3 font-mono whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3 font-semibold text-[#1F1916]">{l.zone_name}</td>
                    <td className="px-4 py-3 font-mono">{l.trigger_type}</td>
                    <td className="px-4 py-3 font-mono font-bold text-[#C2593F]">{l.action}</td>
                    <td className="px-4 py-3 font-mono">
                      {l.moisture_before}% {l.moisture_after !== null ? `→ ${l.moisture_after}%` : ''}
                    </td>
                    <td className="px-4 py-3 font-mono">{l.duration_sec}s / {l.water_liters}L</td>
                    <td className="px-4 py-3 text-[#5C524B]">{l.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {total > PAGE_SIZE && (
            <div className="flex items-center justify-between border-t border-[#EFE6DA] bg-[#FAF7F2] px-4 py-3 text-xs text-[#5C524B]">
              <span>
                Page <strong className="text-[#1F1916]">{page}</strong> of <strong className="text-[#1F1916]">{totalPages}</strong> ({total} total logs)
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>
                  Previous
                </Button>
                <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
