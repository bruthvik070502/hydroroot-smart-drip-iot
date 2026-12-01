import React, { useEffect, useState } from 'react';
import { zonesApi } from '../../api/endpoints';
import { ApiClientError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import type { IrrigationZone, UserRole, ZoneMode } from '../../types';
import { Button, Input, Select } from '../ui/Primitives';
import { Modal } from '../ui/Modal';

const PRESETS = [
  { label: 'Leafy Greens (45–70%)', crop: 'Lettuce', min: 45, target: 70, cooldown: 15 },
  { label: 'Tomatoes (38–62%)', crop: 'Tomato', min: 38, target: 62, cooldown: 20 },
  { label: 'Herbs (25–48%)', crop: 'Basil', min: 25, target: 48, cooldown: 25 },
];

export function ZoneFormModal({
  isOpen,
  onClose,
  onSaved,
  zone,
  userRole,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  zone?: IrrigationZone | null;
  userRole: UserRole;
}) {
  const { showToast } = useToast();
  const isEdit = Boolean(zone);
  const isAgronomist = userRole === 'agronomist';

  const [name, setName] = useState('');
  const [cropType, setCropType] = useState('Tomato');
  const [deviceId, setDeviceId] = useState('');
  const [minTh, setMinTh] = useState(38);
  const [targetTh, setTargetTh] = useState(62);
  const [maxRuntime, setMaxRuntime] = useState(300);
  const [cooldownMin, setCooldownMin] = useState(20);
  const [flowLpm, setFlowLpm] = useState(2.2);
  const [mode, setMode] = useState<ZoneMode>('auto');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrors({});
    setApiError('');
    if (zone) {
      setName(zone.name);
      setCropType(zone.crop_type);
      setDeviceId(zone.device_id);
      setMinTh(zone.min_threshold);
      setTargetTh(zone.target_threshold);
      setMaxRuntime(zone.max_runtime_sec);
      setCooldownMin(zone.cooldown_min);
      setFlowLpm(zone.flow_rate_lpm);
      setMode(zone.mode);
    } else {
      setName('');
      setCropType('Tomato');
      setDeviceId(`ESP32-Z-${Math.floor(100 + Math.random() * 899)}`);
      setMinTh(38);
      setTargetTh(62);
      setMaxRuntime(300);
      setCooldownMin(20);
      setFlowLpm(2.2);
      setMode('auto');
    }
  }, [isOpen, zone]);

  const validate = () => {
    const errs: Record<string, string> = {};
    if (name.trim().length < 2 || name.trim().length > 60) errs.name = 'Zone name must be 2–60 characters.';
    if (cropType.trim().length < 2) errs.cropType = 'Crop type is required.';
    if (!isEdit && !/^[A-Za-z0-9_-]{3,32}$/.test(deviceId.trim())) {
      errs.deviceId = 'Device ID must be 3–32 alphanumeric, - or _ characters.';
    }
    if (minTh < 5 || minTh > 85) errs.minTh = 'Min threshold must be 5%–85%.';
    if (targetTh > 95 || targetTh < minTh + 5) {
      errs.targetTh = 'Target threshold must be at least 5% higher than Min (max 95%).';
    }
    if (maxRuntime < 30 || maxRuntime > 3600) errs.maxRuntime = 'Max runtime must be 30–3600 seconds.';
    if (cooldownMin < 1 || cooldownMin > 240) errs.cooldownMin = 'Cooldown must be 1–240 minutes.';
    if (flowLpm < 0.2 || flowLpm > 50) errs.flowLpm = 'Flow rate must be 0.2–50.0 L/min.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError('');
    if (!validate()) return;
    setSaving(true);
    try {
      if (isEdit && zone) {
        await zonesApi.update(zone.id, {
          ...(isAgronomist ? {} : { name: name.trim(), crop_type: cropType.trim() }),
          min_threshold: Number(minTh),
          target_threshold: Number(targetTh),
          max_runtime_sec: Number(maxRuntime),
          cooldown_min: Number(cooldownMin),
          flow_rate_lpm: Number(flowLpm),
          mode,
        });
        showToast('success', 'Zone updated', `${name} thresholds saved.`);
      } else {
        await zonesApi.create({
          name: name.trim(),
          crop_type: cropType.trim(),
          device_id: deviceId.trim(),
          min_threshold: Number(minTh),
          target_threshold: Number(targetTh),
          max_runtime_sec: Number(maxRuntime),
          cooldown_min: Number(cooldownMin),
          flow_rate_lpm: Number(flowLpm),
          mode,
        });
        showToast('success', 'Zone created', `${name} is now active.`);
      }
      onSaved();
      onClose();
    } catch (err) {
      setApiError(err instanceof ApiClientError ? err.message : 'Unable to save zone.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? `Edit Zone: ${zone?.name}` : 'Create Irrigation Zone'} size="lg">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {apiError && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
            {apiError}
          </div>
        )}

        <div>
          <p className="text-xs font-semibold text-[#5C524B] mb-2">Agronomic Crop Presets:</p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map(p => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  if (!isAgronomist) setCropType(p.crop);
                  setMinTh(p.min);
                  setTargetTh(p.target);
                  setCooldownMin(p.cooldown);
                }}
                className="rounded-full border border-[#E7C0B3] bg-[#FDF6F3] px-3 py-1 text-xs font-semibold text-[#8F3A26] hover:bg-[#F9EAE5]"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Zone Name"
            required
            disabled={isAgronomist}
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Polyhouse Bay 3"
            error={errors.name}
          />
          <Input
            label="Crop Type"
            required
            disabled={isAgronomist}
            value={cropType}
            onChange={e => setCropType(e.target.value)}
            placeholder="Bell Pepper"
            error={errors.cropType}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="ESP32 Device ID"
            required
            disabled={isEdit}
            value={deviceId}
            onChange={e => setDeviceId(e.target.value)}
            placeholder="ESP32-PEP-03"
            error={errors.deviceId}
            helperText={isEdit ? 'Device binding is locked after creation.' : 'Must match hardware firmware ID.'}
          />
          <Select label="Control Mode" value={mode} onChange={e => setMode(e.target.value as ZoneMode)}>
            <option value="auto">Automatic (Hysteresis)</option>
            <option value="manual">Manual Control</option>
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Min Moisture Threshold (%)"
            type="number"
            min={5}
            max={85}
            step={0.5}
            required
            value={minTh}
            onChange={e => setMinTh(Number(e.target.value))}
            error={errors.minTh}
          />
          <Input
            label="Target Moisture Threshold (%)"
            type="number"
            min={10}
            max={95}
            step={0.5}
            required
            value={targetTh}
            onChange={e => setTargetTh(Number(e.target.value))}
            error={errors.targetTh}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Max Runtime (sec)"
            type="number"
            min={30}
            max={3600}
            required
            value={maxRuntime}
            onChange={e => setMaxRuntime(Number(e.target.value))}
            error={errors.maxRuntime}
          />
          <Input
            label="Soak Cooldown (min)"
            type="number"
            min={1}
            max={240}
            required
            value={cooldownMin}
            onChange={e => setCooldownMin(Number(e.target.value))}
            error={errors.cooldownMin}
          />
          <Input
            label="Flow Rate (L/min)"
            type="number"
            min={0.2}
            max={50}
            step={0.1}
            required
            value={flowLpm}
            onChange={e => setFlowLpm(Number(e.target.value))}
            error={errors.flowLpm}
          />
        </div>

        <div className="flex justify-end gap-3 pt-3 border-t border-[#EFE6DA]">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {isEdit ? 'Save Changes' : 'Create Zone'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
