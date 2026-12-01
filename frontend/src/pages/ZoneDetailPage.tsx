import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, Cpu, Play, Power, RotateCcw, Save, Sliders } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { telemetryApi, zonesApi } from '../api/endpoints';
import { ApiClientError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { IrrigationLog, IrrigationZone, SensorReading } from '../types';
import { Button, Card, Input, Select, Skeleton, StateBadge } from '../components/ui/Primitives';

export function ZoneDetailPage() {
  const { id } = useParams();
  const zoneId = Number(id);
  const { user } = useAuth();
  const { showToast } = useToast();

  const [zone, setZone] = useState<IrrigationZone | null>(null);
  const [readings, setReadings] = useState<SensorReading[]>([]);
  const [zoneLogs, setZoneLogs] = useState<IrrigationLog[]>([]);
  const [range, setRange] = useState<'1h' | '6h' | '24h' | '7d'>('24h');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [dryRaw, setDryRaw] = useState(3200);
  const [wetRaw, setWetRaw] = useState(1400);
  const [soilType, setSoilType] = useState('Loamy Blend');
  const [pulseSec, setPulseSec] = useState(60);
  const [busy, setBusy] = useState(false);

  const role = user?.role || 'viewer';
  const canCalibrate = role !== 'viewer';
  const canValve = role === 'admin' || role === 'operator' || role === 'technician';

  const loadZone = useCallback(async () => {
    try {
      const [z, h, l] = await Promise.all([
        zonesApi.get(zoneId),
        zonesApi.history(zoneId, range),
        telemetryApi.logs({ zone_id: String(zoneId), limit: 15 }),
      ]);
      setZone(z);
      setReadings(h.readings);
      setZoneLogs(l.logs);
      if (z.calibration) {
        setDryRaw(z.calibration.dry_raw);
        setWetRaw(z.calibration.wet_raw);
        setSoilType(z.calibration.soil_type);
      }
      document.title = `${z.name} | HydroRoot SmartDrip`;
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [zoneId, range]);

  useEffect(() => {
    loadZone();
  }, [loadZone]);

  const handleSaveCalibration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (Math.abs(dryRaw - wetRaw) < 250) {
      showToast('error', 'Calibration rejected', 'Span |dry_raw - wet_raw| must be at least 250 ADC counts.');
      return;
    }
    setBusy(true);
    try {
      const res = await zonesApi.saveCalibration(zoneId, { dry_raw: dryRaw, wet_raw: wetRaw, soil_type: soilType });
      showToast('success', 'Calibration saved', `Recalculated moisture: ${res.recalculated_moisture_pct}%`);
      await loadZone();
    } catch (err) {
      showToast('error', 'Calibration failed', err instanceof ApiClientError ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  };

  const handleManualPulse = async () => {
    setBusy(true);
    try {
      const res = await zonesApi.valve(zoneId, 'open', pulseSec, 'Zone Detail manual pulse');
      showToast('success', 'Pulse started', res.message);
      await loadZone();
    } catch (err) {
      showToast('error', 'Pulse failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCloseValve = async () => {
    setBusy(true);
    try {
      const res = await zonesApi.valve(zoneId, 'close', 0, 'Zone Detail manual close');
      showToast('info', 'Valve closed', res.message);
      await loadZone();
    } catch (err) {
      showToast('error', 'Valve close failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleInjectFault = async (faultType: 'sensor_fault' | 'tank_empty') => {
    setBusy(true);
    try {
      await telemetryApi.simTick({ inject_fault_zone_id: zoneId, fault_type: faultType });
      showToast('warning', 'Fault injected', `Zone locked OFF (${faultType.replace('_', ' ')}).`);
      await loadZone();
    } catch (err) {
      showToast('error', 'Fault injection failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetFault = async () => {
    setBusy(true);
    try {
      await zonesApi.resetFault(zoneId);
      showToast('success', 'Fault lock cleared');
      await loadZone();
    } catch (err) {
      showToast('error', 'Reset failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
        <Skeleton className="h-24" />
        <Skeleton className="h-80" />
      </div>
    );
  }

  if (notFound || !zone) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <Card className="p-8 space-y-4">
          <h1 className="text-xl font-bold text-[#1F1916]">Zone Not Found</h1>
          <Link to="/zones">
            <Button>Back to Zones</Button>
          </Link>
        </Card>
      </div>
    );
  }

  const projectedPct = Math.max(0, Math.min(100, Number((((dryRaw - zone.raw_adc) / (dryRaw - wetRaw || 1)) * 100).toFixed(1))));
  const chartData = readings.map(r => ({
    time: new Date(r.recorded_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    moisture: r.moisture_pct,
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <nav className="text-xs font-medium text-[#6E635B] flex items-center gap-2">
        <Link to="/dashboard" className="hover:text-[#C2593F]">Dashboard</Link>
        <span>/</span>
        <Link to="/zones" className="hover:text-[#C2593F]">Zones</Link>
        <span>/</span>
        <span className="text-[#1F1916] font-semibold">{zone.name}</span>
      </nav>

      <Card className="p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-extrabold text-[#1F1916]">{zone.name}</h1>
            <StateBadge state={zone.state} moisture={zone.moisture_pct} min={zone.min_threshold} />
          </div>
          <p className="mt-1 text-xs text-[#6E635B] font-mono">
            {zone.crop_type} &middot; {zone.device_id} &middot; Raw ADC: {zone.raw_adc} &middot; Live: {zone.moisture_pct}%
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canValve && (
            <>
              <select
                aria-label="Manual pulse duration"
                value={pulseSec}
                onChange={e => setPulseSec(Number(e.target.value))}
                className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-xs font-semibold text-[#2E2622]"
              >
                <option value={30}>30s Pulse</option>
                <option value={60}>60s Pulse</option>
                <option value={120}>120s Pulse</option>
                {role !== 'technician' && <option value={300}>300s Pulse</option>}
              </select>
              <Button size="sm" loading={busy} onClick={handleManualPulse} leftIcon={<Play className="h-3.5 w-3.5" />}>
                Run Manual Pulse
              </Button>
              {zone.valve_open && (
                <Button size="sm" variant="danger" loading={busy} onClick={handleCloseValve} leftIcon={<Power className="h-3.5 w-3.5" />}>
                  Close Valve
                </Button>
              )}
            </>
          )}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Chart */}
        <Card className="lg:col-span-7 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-bold text-[#1F1916]">Moisture Trend &amp; Hysteresis Band ({range})</h2>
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
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E7DDD0" />
                <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#6E635B' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#6E635B' }} />
                <Tooltip contentStyle={{ backgroundColor: '#FFFDFA', borderColor: '#E6DCD0', borderRadius: 12 }} />
                <ReferenceLine y={zone.min_threshold} stroke="#D97706" strokeDasharray="4 4" />
                <ReferenceLine y={zone.target_threshold} stroke="#8F3A26" strokeDasharray="4 4" />
                <Area type="monotone" dataKey="moisture" stroke="#C2593F" strokeWidth={2.5} fill="#F9EAE5" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Calibration + Fault Lab */}
        <div className="lg:col-span-5 space-y-6">
          <Card className="p-6">
            <div className="flex items-center gap-2 mb-4">
              <Sliders className="h-5 w-5 text-[#C2593F]" />
              <h2 className="text-base font-bold text-[#1F1916]">Two-Point Probe Calibration</h2>
            </div>

            <form onSubmit={handleSaveCalibration} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Input
                    label="Dry ADC (0%)"
                    type="number"
                    min={0}
                    max={4095}
                    disabled={!canCalibrate}
                    value={dryRaw}
                    onChange={e => setDryRaw(Number(e.target.value))}
                  />
                  {canCalibrate && (
                    <button
                      type="button"
                      onClick={() => setDryRaw(zone.raw_adc)}
                      className="mt-1 text-[11px] font-semibold text-[#C2593F] hover:underline"
                    >
                      Capture Current ({zone.raw_adc})
                    </button>
                  )}
                </div>
                <div>
                  <Input
                    label="Wet ADC (100%)"
                    type="number"
                    min={0}
                    max={4095}
                    disabled={!canCalibrate}
                    value={wetRaw}
                    onChange={e => setWetRaw(Number(e.target.value))}
                  />
                  {canCalibrate && (
                    <button
                      type="button"
                      onClick={() => setWetRaw(zone.raw_adc)}
                      className="mt-1 text-[11px] font-semibold text-[#C2593F] hover:underline"
                    >
                      Capture Current ({zone.raw_adc})
                    </button>
                  )}
                </div>
              </div>

              <Select label="Soil Medium" disabled={!canCalibrate} value={soilType} onChange={e => setSoilType(e.target.value)}>
                <option value="Loamy Blend">Loamy Blend</option>
                <option value="Sandy Loam">Sandy Loam</option>
                <option value="Clay Loam">Clay Loam</option>
                <option value="Coco-Coir & Perlite">Coco-Coir &amp; Perlite</option>
              </Select>

              <div className="rounded-xl bg-[#FAF7F2] border border-[#EFE6DA] p-3 text-xs flex justify-between">
                <span className="text-[#5C524B]">Projected Moisture Preview:</span>
                <span className="font-mono font-bold text-[#C2593F]">{projectedPct}%</span>
              </div>

              {canCalibrate && (
                <Button type="submit" loading={busy} className="w-full" leftIcon={<Save className="h-4 w-4" />}>
                  Save Calibration
                </Button>
              )}
            </form>
          </Card>

          {canValve && (
            <Card className="p-6 space-y-3">
              <div className="flex items-center gap-2">
                <Cpu className="h-5 w-5 text-[#C2593F]" />
                <h2 className="text-base font-bold text-[#1F1916]">Safety &amp; Fault Diagnostics</h2>
              </div>
              <p className="text-xs text-[#5C524B]">
                Verify fail-safe lockouts by simulating an unplugged sensor (`ADC 4095`) or empty water tank.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={busy} onClick={() => handleInjectFault('sensor_fault')} leftIcon={<AlertTriangle className="h-3.5 w-3.5 text-amber-600" />}>
                  Simulate Probe Fault
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => handleInjectFault('tank_empty')}>
                  Simulate Tank Empty
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={handleResetFault} leftIcon={<RotateCcw className="h-3.5 w-3.5" />}>
                  Reset Fault
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Zone-specific irrigation history table */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EFE6DA] px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-[#1F1916]">Zone Irrigation &amp; Fault History</h2>
            <p className="text-xs text-[#6E635B]">Most recent persisted valve actuations, pulses, and safety cutoffs for {zone.name}</p>
          </div>
          <Link to="/analytics" className="text-xs font-semibold text-[#C2593F] hover:underline">
            Full Audit Logs &rarr;
          </Link>
        </div>
        <div className="overflow-x-auto">
          {zoneLogs.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#6E635B]">No irrigation events recorded for this zone yet.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F3ECE2] font-semibold uppercase text-[#4A403A] border-b border-[#E6DCD0]">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-5 py-3">Trigger</th>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Moisture</th>
                  <th className="px-5 py-3">Duration / Volume</th>
                  <th className="px-5 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE6DA] text-[#3C332D]">
                {zoneLogs.map(log => (
                  <tr key={log.id} className="hover:bg-[#FAF7F2]">
                    <td className="px-5 py-3 font-mono whitespace-nowrap">{new Date(log.created_at).toLocaleString()}</td>
                    <td className="px-5 py-3 font-mono">{log.trigger_type}</td>
                    <td className="px-5 py-3 font-mono font-bold text-[#C2593F]">{log.action}</td>
                    <td className="px-5 py-3 font-mono">
                      {log.moisture_before}% {log.moisture_after !== null ? `→ ${log.moisture_after}%` : ''}
                    </td>
                    <td className="px-5 py-3 font-mono">{log.duration_sec}s / {log.water_liters}L</td>
                    <td className="px-5 py-3 text-[#5C524B]">{log.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}
