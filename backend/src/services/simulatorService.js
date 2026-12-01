const { evaluateAndPersistTelemetry, moistureToRawAdc } = require('./controlEngine');

const WEATHER_MULTIPLIERS = {
  normal: 1.0,
  hot_dry: 2.0,
  humid_rainy: 0.5,
};

class SimulatorService {
  constructor() {
    this.weatherProfile = 'normal';
    this.autoTickEnabled = false;
    this.tickCount = 0;
    this.virtualClockOffsetMs = 0;
    this.intervalHandle = null;
  }

  getStatus() {
    return {
      weather_profile: this.weatherProfile,
      auto_tick_enabled: this.autoTickEnabled,
      tick_count: this.tickCount,
    };
  }

  setConfig({ weather_profile, auto_tick_enabled }) {
    if (weather_profile && WEATHER_MULTIPLIERS[weather_profile]) {
      this.weatherProfile = weather_profile;
    }
    if (typeof auto_tick_enabled === 'boolean') {
      this.autoTickEnabled = auto_tick_enabled;
    }
    return this.getStatus();
  }

  stepAllZones(db, { stepMinutes = 5, injectFaultZoneId = null, faultType = null } = {}) {
    this.tickCount += 1;
    this.virtualClockOffsetMs += stepMinutes * 60 * 1000;
    const simNowMs = Date.now() + this.virtualClockOffsetMs;

    const zones = db.prepare("SELECT * FROM irrigation_zones WHERE source_type = 'simulated'").all();
    const mult = WEATHER_MULTIPLIERS[this.weatherProfile] || 1.0;
    const results = [];

    for (const zone of zones) {
      const cal = db.prepare('SELECT * FROM calibration_profiles WHERE zone_id = ?').get(zone.id) || {
        dry_raw: 3200,
        wet_raw: 1400,
      };

      if (injectFaultZoneId && Number(injectFaultZoneId) === zone.id) {
        const isTank = faultType === 'tank_empty';
        const res = evaluateAndPersistTelemetry(db, zone, {
          raw_adc: isTank ? zone.raw_adc : 4095,
          sensor_fault: !isTank,
          tank_empty: isTank,
          source_type: 'simulated',
        }, simNowMs);
        results.push(res);
        continue;
      }

      if (zone.state === 'FAULT_LOCKED') {
        results.push({ device_id: zone.device_id, state: 'FAULT_LOCKED', desired_valve_open: false, reason: 'locked' });
        continue;
      }

      let nextMoisture = zone.moisture_pct;
      if (zone.valve_open) {
        // Realistic drip absorption curve
        const gain = 4.6 * (1 - nextMoisture / 115) * (stepMinutes / 5);
        nextMoisture = Math.min(95.0, nextMoisture + Math.max(1.2, gain));
      } else {
        // Evapotranspiration decay
        const decay = (1.6 * mult) * (stepMinutes / 5);
        const jitter = (Math.random() - 0.5) * 0.3;
        nextMoisture = Math.max(6.0, nextMoisture - decay + jitter);
      }

      const rawAdc = moistureToRawAdc(nextMoisture, cal.dry_raw, cal.wet_raw);
      const res = evaluateAndPersistTelemetry(db, zone, {
        raw_adc: rawAdc,
        moisture_pct: Number(nextMoisture.toFixed(1)),
        temperature_c: Number((zone.temperature_c + (this.weatherProfile === 'hot_dry' ? 0.3 : -0.1)).toFixed(1)),
        flow_lpm: zone.valve_open ? zone.flow_rate_lpm : 0.0,
        tank_empty: false,
        sensor_fault: false,
        source_type: 'simulated',
      }, simNowMs);
      results.push(res);
    }

    return {
      tick_count: this.tickCount,
      weather_profile: this.weatherProfile,
      simulated_time: new Date(simNowMs).toISOString(),
      zones_updated: results.length,
      results,
    };
  }
}

const simulatorService = new SimulatorService();
module.exports = { simulatorService, SimulatorService };

