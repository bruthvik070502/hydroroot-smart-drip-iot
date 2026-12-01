import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Cpu, ShieldAlert, Database, ArrowRight } from 'lucide-react';
import { Button, Card } from '../components/ui/Primitives';

const TABS = [
  {
    id: 'hardware',
    label: 'Field Hardware',
    icon: <Cpu className="h-4 w-4" />,
    title: 'ESP32 Edge Node & Normally-Closed Solenoid Actuation',
    points: [
      'Capacitive Soil Moisture v2.0 probe connected to ADC1 (GPIO 34/35) prevents DC probe corrosion.',
      'Optocoupled 5V relay + 1N4007 flyback diode isolates inductive 12V solenoid kickback.',
      'Normally Closed (NC) valve architecture ensures power loss or MCU reset leaves water safely OFF.',
      'Optional YF-S201 hall-effect flow meter and float switch enforce dry-run pump protection.',
    ],
  },
  {
    id: 'logic',
    label: 'Hysteresis Logic',
    icon: <ShieldAlert className="h-4 w-4" />,
    title: 'Dual-Threshold Hysteresis & Percolation Cooldowns',
    points: [
      'Valves open only when calibrated moisture drops below min_threshold (e.g., 38%).',
      'Valves stay open smoothly until target_threshold (e.g., 62%) is reached—no relay chatter.',
      'Mandatory soak cooldown allows drip water to diffuse to roots before re-evaluating.',
      'Hard max_runtime_sec watchdog caps continuous watering even if a probe disconnects.',
    ],
  },
  {
    id: 'cloud',
    label: 'Cloud & Database',
    icon: <Database className="h-4 w-4" />,
    title: 'REST API, Physics Twin & Relational Persistence',
    points: [
      'JWT-authenticated REST API with 5 RBAC roles (Admin, Operator, Agronomist, Technician, Viewer).',
      'SQLite WAL relational persistence across zones, calibration curves, readings, logs, and alerts.',
      'Integrated Soil & Drip Physics Simulator acts as a live digital twin when hardware is unplugged.',
      'Filtered CSV export and audit trails support agronomic compliance and seasonal tuning.',
    ],
  },
];

export function AboutPage() {
  const [activeTab, setActiveTab] = useState('hardware');
  const navigate = useNavigate();

  useEffect(() => {
    document.title = 'About | HydroRoot SmartDrip';
  }, []);

  const current = TABS.find(t => t.id === activeTab) || TABS[0];

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-12">
      <div className="max-w-3xl">
        <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#C2593F]">Engineering &amp; Agronomy</span>
        <h1 className="mt-2 text-3xl font-extrabold text-[#1F1916] sm:text-4xl">
          Precision Root-Zone Automation Built for Water Conservation
        </h1>
        <p className="mt-4 text-base text-[#5C524B] leading-relaxed">
          Fixed-time irrigation schedules overwater on cool or humid days and under-deliver during heat spikes.
          HydroRoot SmartDrip replaces blind timers with closed-loop soil moisture feedback and fail-safe drip valves.
        </p>
      </div>

      {/* Interactive Architecture Tabs */}
      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap gap-2 border-b border-[#EFE6DA] pb-4">
          {TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${
                activeTab === tab.id
                  ? 'bg-[#C2593F] text-[#FFFDFA] shadow-sm'
                  : 'bg-[#F3ECE2] text-[#4A403A] hover:bg-[#E7DDD0]'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        <div className="mt-6 space-y-4">
          <h2 className="text-xl font-bold text-[#1F1916]">{current.title}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {current.points.map(pt => (
              <li key={pt} className="rounded-xl border border-[#EFE6DA] bg-[#FAF7F2] p-4 text-sm text-[#4A403A] leading-relaxed">
                {pt}
              </li>
            ))}
          </ul>
        </div>
      </Card>

      {/* Hardware Spec Table */}
      <Card className="overflow-hidden">
        <div className="border-b border-[#EFE6DA] px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#1F1916]">Supported Field Hardware Specification</h2>
            <p className="text-xs text-[#6E635B]">Standardized off-the-shelf components for reliable farm deployment</p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate('/contact?category=Hardware+Setup')}
            rightIcon={<ArrowRight className="h-4 w-4" />}
          >
            Request Hardware Setup Help
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F3ECE2] text-xs font-semibold uppercase text-[#4A403A] border-b border-[#E6DCD0]">
              <tr>
                <th className="px-6 py-3.5">Component</th>
                <th className="px-6 py-3.5">Recommended Spec</th>
                <th className="px-6 py-3.5">Role in Control Loop</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE6DA] text-[#4A403A]">
              <tr className="hover:bg-[#FAF7F2]">
                <td className="px-6 py-3.5 font-semibold text-[#1F1916]">ESP32-WROOM-32</td>
                <td className="px-6 py-3.5 font-mono text-xs text-[#A84730]">3.3V Logic, ADC1, Wi-Fi</td>
                <td className="px-6 py-3.5">Samples sensors, enforces local watchdog, syncs REST telemetry</td>
              </tr>
              <tr className="hover:bg-[#FAF7F2]">
                <td className="px-6 py-3.5 font-semibold text-[#1F1916]">Capacitive Sensor v2.0</td>
                <td className="px-6 py-3.5 font-mono text-xs text-[#A84730]">3.3V Analog Dielectric</td>
                <td className="px-6 py-3.5">Non-corrosive root-zone moisture measurement</td>
              </tr>
              <tr className="hover:bg-[#FAF7F2]">
                <td className="px-6 py-3.5 font-semibold text-[#1F1916]">12V NC Solenoid Valve</td>
                <td className="px-6 py-3.5 font-mono text-xs text-[#A84730]">12V DC, Normally Closed</td>
                <td className="px-6 py-3.5">Pressurized drip manifold control; defaults OFF on power loss</td>
              </tr>
              <tr className="hover:bg-[#FAF7F2]">
                <td className="px-6 py-3.5 font-semibold text-[#1F1916]">YF-S201 Flow Meter</td>
                <td className="px-6 py-3.5 font-mono text-xs text-[#A84730]">Hall Pulse (450 p/L)</td>
                <td className="px-6 py-3.5">Logs exact liters delivered and detects clogged/dry-run pipes</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
