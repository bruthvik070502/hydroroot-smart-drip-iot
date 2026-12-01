import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Pencil, Trash2, ArrowUpRight, Layers } from 'lucide-react';
import { zonesApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { IrrigationZone } from '../types';
import { Button, Card, EmptyState, Skeleton, StateBadge } from '../components/ui/Primitives';
import { ConfirmDialog } from '../components/ui/Modal';
import { ZoneFormModal } from '../components/domain/ZoneFormModal';

export function ZonesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [zones, setZones] = useState<IrrigationZone[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<IrrigationZone | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IrrigationZone | null>(null);
  const [deleting, setDeleting] = useState(false);

  const role = user?.role || 'viewer';
  const canCreateDelete = role === 'admin' || role === 'operator';
  const canEdit = role === 'admin' || role === 'operator' || role === 'agronomist';

  useEffect(() => {
    document.title = 'Zones & Rules | HydroRoot SmartDrip';
  }, []);

  const fetchZones = useCallback(async () => {
    setLoading(true);
    try {
      const res = await zonesApi.list({ search, mode: modeFilter });
      setZones(res.zones);
    } catch (err) {
      showToast('error', 'Unable to load zones', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [search, modeFilter, showToast]);

  useEffect(() => {
    const t = window.setTimeout(fetchZones, 180);
    return () => window.clearTimeout(t);
  }, [fetchZones]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await zonesApi.remove(deleteTarget.id);
      showToast('success', 'Zone deleted', `${deleteTarget.name} was removed.`);
      setDeleteTarget(null);
      fetchZones();
    } catch (err) {
      showToast('error', 'Delete failed', (err as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#C2593F]">CRUD Management</span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F1916]">Crop Zones &amp; Threshold Rules</h1>
        </div>
        {canCreateDelete && (
          <Button
            onClick={() => {
              setEditingZone(null);
              setModalOpen(true);
            }}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Create New Zone
          </Button>
        )}
      </div>

      {/* Search & Mode Filter */}
      <Card className="p-4 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8C8076]" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by zone name, crop, or ESP32 ID..."
            aria-label="Search zones"
            className="w-full rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] pl-10 pr-4 py-2 text-sm text-[#1F1916] focus:border-[#C2593F] focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by mode"
          value={modeFilter}
          onChange={e => setModeFilter(e.target.value)}
          className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-sm text-[#2E2622]"
        >
          <option value="all">Mode: All</option>
          <option value="auto">Mode: Auto</option>
          <option value="manual">Mode: Manual</option>
        </select>
      </Card>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
        </div>
      ) : zones.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-6 w-6" />}
          title="No zones found"
          description="Create a new crop zone or adjust your search/mode filters."
          action={
            canCreateDelete ? (
              <Button onClick={() => { setEditingZone(null); setModalOpen(true); }}>Create First Zone</Button>
            ) : (
              <Button variant="outline" onClick={() => { setSearch(''); setModeFilter('all'); }}>Reset Filters</Button>
            )
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F3ECE2] text-xs font-semibold uppercase text-[#4A403A] border-b border-[#E6DCD0]">
                <tr>
                  <th className="px-5 py-3.5">Zone &amp; Crop</th>
                  <th className="px-5 py-3.5">Device ID</th>
                  <th className="px-5 py-3.5">Moisture</th>
                  <th className="px-5 py-3.5">Hysteresis Band</th>
                  <th className="px-5 py-3.5">Safety / Flow</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE6DA] text-[#3C332D]">
                {zones.map(z => (
                  <tr key={z.id} className="hover:bg-[#FAF7F2]">
                    <td className="px-5 py-4">
                      <Link to={`/zones/${z.id}`} className="font-bold text-[#1F1916] hover:text-[#C2593F] inline-flex items-center gap-1">
                        {z.name} <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                      <p className="text-xs text-[#6E635B]">{z.crop_type}</p>
                    </td>
                    <td className="px-5 py-4 font-mono text-xs">{z.device_id}</td>
                    <td className="px-5 py-4 font-mono font-bold text-[#1F1916]">{z.moisture_pct}%</td>
                    <td className="px-5 py-4 font-mono text-xs">
                      {z.min_threshold}% &rarr; {z.target_threshold}%
                    </td>
                    <td className="px-5 py-4 text-xs text-[#5C524B]">
                      {z.max_runtime_sec}s cap &middot; {z.cooldown_min}m soak &middot; {z.flow_rate_lpm} L/m
                    </td>
                    <td className="px-5 py-4">
                      <StateBadge state={z.state} moisture={z.moisture_pct} min={z.min_threshold} />
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canEdit && (
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Edit ${z.name}`}
                            onClick={() => {
                              setEditingZone(z);
                              setModalOpen(true);
                            }}
                            leftIcon={<Pencil className="h-3.5 w-3.5" />}
                          >
                            Edit
                          </Button>
                        )}
                        {canCreateDelete && (
                          <Button
                            size="sm"
                            variant="danger"
                            aria-label={`Delete ${z.name}`}
                            onClick={() => setDeleteTarget(z)}
                            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                          >
                            Delete
                          </Button>
                        )}
                        {!canEdit && !canCreateDelete && (
                          <Link to={`/zones/${z.id}`} className="text-xs font-semibold text-[#C2593F] hover:underline">
                            Inspect
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <ZoneFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={fetchZones}
        zone={editingZone}
        userRole={role}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Irrigation Zone"
        description={`Are you sure you want to delete "${deleteTarget?.name}" (${deleteTarget?.device_id})? All sensor readings and logs for this zone will also be deleted.`}
        confirmText="Confirm Delete"
      />
    </div>
  );
}
