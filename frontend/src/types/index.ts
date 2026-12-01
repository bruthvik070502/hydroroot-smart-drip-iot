export type UserRole = 'admin' | 'operator' | 'agronomist' | 'technician' | 'viewer';
export type ZoneMode = 'auto' | 'manual';
export type ZoneFsmState = 'IDLE' | 'WATERING' | 'COOLDOWN' | 'MANUAL' | 'FAULT_LOCKED';
export type WeatherProfile = 'normal' | 'hot_dry' | 'humid_rainy';

export interface User {
  id: number;
  full_name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  zone_count?: number;
  created_at: string;
}

export interface CalibrationProfile {
  dry_raw: number;
  wet_raw: number;
  soil_type: string;
  updated_at: string;
}

export interface IrrigationZone {
  id: number;
  user_id: number;
  name: string;
  crop_type: string;
  device_id: string;
  moisture_pct: number;
  raw_adc: number;
  temperature_c: number;
  min_threshold: number;
  target_threshold: number;
  max_runtime_sec: number;
  cooldown_min: number;
  flow_rate_lpm: number;
  mode: ZoneMode;
  state: ZoneFsmState;
  valve_open: boolean;
  sensor_status: 'online' | 'fault' | 'offline';
  tank_empty: boolean;
  source_type: 'simulated' | 'hardware';
  cooldown_until: string | null;
  calibration?: CalibrationProfile | null;
  updated_at: string;
}

export interface SensorReading {
  id: number;
  zone_id: number;
  moisture_pct: number;
  raw_adc: number;
  temperature_c: number;
  flow_lpm: number;
  valve_open: boolean;
  recorded_at: string;
}

export interface IrrigationLog {
  id: number;
  zone_id: number;
  zone_name: string;
  device_id?: string;
  trigger_type: 'auto_threshold' | 'manual_override' | 'safety_cutoff' | 'fault_lock';
  action: 'VALVE_OPEN' | 'VALVE_CLOSE' | 'FAULT_TRIGGERED' | 'FAULT_RESET';
  moisture_before: number;
  moisture_after: number | null;
  duration_sec: number;
  water_liters: number;
  notes: string;
  created_at: string;
}

export interface AlertItem {
  id: number;
  zone_id: number;
  zone_name: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  message: string;
  acknowledged: boolean;
  created_at: string;
}

export interface ServiceItem {
  id: number;
  slug: string;
  title: string;
  category: string;
  summary: string;
  complexity: string;
  featured: boolean;
  specs: {
    deliverables: string[];
    hardware: string;
    sla: string;
  };
}

export interface ContactTicket {
  id: number;
  ticket_ref: string;
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  status: 'received' | 'in_progress' | 'resolved';
  admin_notes: string | null;
  created_at: string;
}

export interface AuditLog {
  id: number;
  actor_email: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  details_json: string;
  created_at: string;
}

