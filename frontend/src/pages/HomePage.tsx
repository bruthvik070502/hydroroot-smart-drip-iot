import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Droplets,
  Cpu,
  ShieldCheck,
  BarChart3,
  ArrowRight,
  Sliders,
  Sprout,
  Activity,
  Gauge,
} from 'lucide-react';
import { publicApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { Button, Card, StateBadge } from '../components/ui/Primitives';
import type { ZoneFsmState } from '../types';

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [summary, setSummary] = useState({
    active_zones: 4,
    completed_cycles: 8,
    services_available: 6,
    avg_water_saved_pct: 41.2,
  });
  const [simMoisture, setSimMoisture] = useState(34);

  useEffect(() => {
    document.title = 'Home | HydroRoot SmartDrip';
    publicApi.summary().then(setSummary).catch(() => {});
  }, []);

  const minTh = 38;
  const targetTh = 62;
  const previewState: ZoneFsmState =
    simMoisture < minTh ? 'WATERING' : simMoisture >= targetTh ? 'COOLDOWN' : 'IDLE';

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (simMoisture / 100) * circumference;

  const highlights = [
    {
      icon: <Sprout className="h-5 w-5 text-[#C2593F]" />,
      title: 'Root-Zone Capacitive Sensing',
      desc: 'Dielectric probes measure true root-zone saturation without electrolysis corrosion.',
      to: '/about',
    },
    {
      icon: <Sliders className="h-5 w-5 text-[#C2593F]" />,
      title: 'Hysteresis Drip Automation',
      desc: 'Dual min/target deadbands eliminate relay chatter and irrigate strictly on demand.',
      to: '/services?category=Automation',
    },
    {
      icon: <ShieldCheck className="h-5 w-5 text-[#C2593F]" />,
      title: 'Hardware & Safety Interlocks',
      desc: 'Max-runtime cutoffs, normally-closed valves, and probe lockouts prevent flooding.',
      to: '/services?category=Automation',
    },
    {
      icon: <BarChart3 className="h-5 w-5 text-[#C2593F]" />,
      title: 'Water Conservation Analytics',
      desc: 'Track liters delivered per cycle, timer savings, and export filtered CSV audit logs.',
      to: '/services?category=Analytics',
    },
  ];

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[#E6DCD0]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-8 lg:py-20">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-[#E7C0B3] bg-[#FFFDFA] px-4 py-1.5 text-xs font-semibold text-[#8F3A26] shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#C2593F] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#C2593F]" />
              </span>
              Precision Root-Zone IoT &middot; {summary.active_zones} Active Zones
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-[#1F1916] sm:text-5xl lg:text-[3.4rem] leading-[1.08]">
              Automated Drip Irrigation Driven by{' '}
              <span className="text-[#C2593F]">Live Soil Moisture</span>
            </h1>

            <p className="max-w-xl text-base sm:text-lg text-[#5C524B] leading-relaxed">
              Eliminate guesswork watering and nutrient leaching. HydroRoot SmartDrip monitors root-zone
              capacitance in real time and opens drip solenoid valves only when moisture drops below crop thresholds.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <Button
                size="lg"
                onClick={() => navigate(user ? '/dashboard' : '/login?next=/dashboard')}
                leftIcon={<Activity className="h-5 w-5" />}
              >
                {user ? 'Open Live Dashboard' : 'Launch Control Console'}
              </Button>
              <Button
                variant="outline"
                size="lg"
                onClick={() => navigate('/services')}
                rightIcon={<ArrowRight className="h-5 w-5" />}
              >
                Explore Capabilities
              </Button>
            </div>

            {/* Unified Warm Editorial Metrics Strip */}
            <div className="grid grid-cols-3 divide-x divide-[#E6DCD0] rounded-2xl border border-[#E6DCD0] bg-[#FFFDFA]/90 backdrop-blur-md shadow-sm max-w-lg">
              <div className="p-4">
                <p className="font-mono text-2xl font-bold text-[#C2593F] tabular-nums">{summary.avg_water_saved_pct}%</p>
                <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-[#6E635B]">Water Saved</p>
              </div>
              <div className="p-4">
                <p className="font-mono text-2xl font-bold text-[#1F1916] tabular-nums">{summary.completed_cycles}+</p>
                <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-[#6E635B]">Logged Cycles</p>
              </div>
              <div className="p-4">
                <p className="font-mono text-2xl font-bold text-[#1F1916] tabular-nums">{summary.services_available}</p>
                <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-[#6E635B]">IoT Modules</p>
              </div>
            </div>
          </div>

          {/* Right: Off-White & Terracotta Telemetry Instrument Card */}
          <div className="mt-12 lg:mt-0 lg:col-span-5">
            <Card className="p-6 sm:p-7 border-[#E2D4C3] bg-[#FFFDFA]/95 shadow-xl shadow-[#1F1916]/[0.06]">
              <div className="flex items-center justify-between border-b border-[#EFE6DA] pb-4">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#C2593F]">
                    <Gauge className="h-3.5 w-3.5" /> Interactive Simulator
                  </p>
                  <h2 className="text-base font-bold text-[#1F1916] mt-0.5">Hysteresis Valve Controller</h2>
                </div>
                <StateBadge state={previewState} moisture={simMoisture} min={minTh} />
              </div>

              <div className="mt-6 flex items-center justify-between gap-6">
                {/* Circular Radial Gauge */}
                <div className="relative flex items-center justify-center shrink-0">
                  <svg className="h-36 w-36 -rotate-90" viewBox="0 0 140 140">
                    <circle
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke="#EFE6DA"
                      strokeWidth="10"
                    />
                    <circle
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke={previewState === 'WATERING' ? '#C2593F' : '#8F3A26'}
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      className="transition-all duration-300"
                    />
                  </svg>
                  <div className="absolute text-center">
                    <span className="block font-mono text-3xl font-extrabold text-[#1F1916] tabular-nums">{simMoisture}%</span>
                    <span className="block text-[10px] font-semibold uppercase tracking-widest text-[#6E635B]">Root VWC</span>
                  </div>
                </div>

                <div className="flex-1 space-y-3 text-xs">
                  <div className="rounded-xl border border-[#EFE6DA] bg-[#FAF7F2] p-3">
                    <p className="text-[#6E635B]">Open Trigger</p>
                    <p className="font-mono text-sm font-bold text-[#C2593F]">&lt; {minTh}.0%</p>
                  </div>
                  <div className="rounded-xl border border-[#EFE6DA] bg-[#FAF7F2] p-3">
                    <p className="text-[#6E635B]">Target Cutoff</p>
                    <p className="font-mono text-sm font-bold text-[#1F1916]">&ge; {targetTh}.0%</p>
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-2">
                <div className="flex justify-between text-[11px] text-[#6E635B]">
                  <span>Drag to simulate soil moisture</span>
                  <span className="font-mono text-[#3C332D]">15% – 80%</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={80}
                  value={simMoisture}
                  aria-label="Simulated moisture percentage"
                  onChange={e => setSimMoisture(Number(e.target.value))}
                  className="terracotta-slider w-full"
                />
              </div>

              <div className="mt-5 rounded-xl border border-[#E7C0B3] bg-[#FDF6F3] p-4 text-xs space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="text-[#5C524B] font-semibold">12V NC Solenoid Output:</span>
                  <span className={`font-mono font-bold ${previewState === 'WATERING' ? 'text-[#C2593F]' : 'text-[#3C332D]'}`}>
                    {previewState === 'WATERING' ? 'OPEN • DRIP ACTIVE' : 'CLOSED • STANDBY'}
                  </span>
                </div>
                <p className="text-[#5C524B] leading-relaxed">
                  {previewState === 'WATERING'
                    ? 'Root moisture is below 38%. Solenoid opens until target 62% saturation is reached.'
                    : previewState === 'COOLDOWN'
                      ? 'Target threshold reached. Holding valve closed during percolation soak window.'
                      : 'Root moisture is stable inside the optimal hysteresis band.'}
                </p>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* Highlights */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#C2593F]">System Capabilities</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-[#1F1916]">Engineered for Zero-Guesswork Irrigation</h2>
          <p className="mt-2 text-sm text-[#5C524B]">
            Every layer from ESP32 burst-median ADC filtering to relational database persistence is built for field reliability.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {highlights.map(h => (
            <Link key={h.title} to={h.to} className="block group">
              <Card hover className="h-full p-6 flex flex-col justify-between">
                <div>
                  <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#F9EAE5] border border-[#F2D0C5] group-hover:bg-[#F2D0C5]/70 transition-colors">
                    {h.icon}
                  </div>
                  <h3 className="text-base font-bold text-[#1F1916] group-hover:text-[#C2593F] transition-colors">
                    {h.title}
                  </h3>
                  <p className="mt-2 text-sm text-[#5C524B] leading-relaxed">{h.desc}</p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#C2593F]">
                  Inspect spec <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </span>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* 3-Step Workflow & Warm Terracotta Banner */}
      <section className="border-t border-[#E6DCD0] bg-[#F5EFE6]/70 backdrop-blur-sm">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-10">
            <div>
              <h2 className="text-2xl font-bold text-[#1F1916]">Closed-Loop Control Pipeline</h2>
              <p className="mt-1 text-sm text-[#5C524B]">Deterministic three-stage loop protecting every crop bed.</p>
            </div>
            <Button variant="outline" onClick={() => navigate('/about')} leftIcon={<Cpu className="h-4 w-4" />}>
              View System Architecture
            </Button>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {[
              { step: '01', title: 'Sense & Filter', desc: 'Capacitive probes sample root-zone permittivity with 15-point burst median filtering.' },
              { step: '02', title: 'Evaluate Hysteresis', desc: 'Engine evaluates calibrated % against crop min/target thresholds and soak cooldowns.' },
              { step: '03', title: 'Actuate & Audit', desc: '12V NC solenoid opens up to max-runtime limits while logging volume and duration.' },
            ].map(item => (
              <Card key={item.step} hover className="p-6">
                <span className="font-mono text-xs font-bold tracking-widest text-[#C2593F]">STAGE {item.step}</span>
                <h3 className="mt-2 text-lg font-bold text-[#1F1916]">{item.title}</h3>
                <p className="mt-2 text-sm text-[#5C524B] leading-relaxed">{item.desc}</p>
              </Card>
            ))}
          </div>

          <div className="mt-12 rounded-2xl bg-gradient-to-r from-[#C2593F] to-[#A84730] px-6 py-9 sm:px-10 text-[#FFFDFA] shadow-xl shadow-[#C2593F]/20 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <h3 className="text-xl font-bold">Ready to automate your drip zones?</h3>
              <p className="mt-1 text-sm text-[#F9EAE5]">
                Create an operator account or sign in with our seeded demo credentials to test live telemetry.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button
                variant="cream"
                onClick={() => navigate('/register')}
              >
                Create Account
              </Button>
              <Button
                variant="secondary"
                onClick={() => navigate('/contact')}
                leftIcon={<Droplets className="h-4 w-4 text-[#8F3A26]" />}
              >
                Contact Engineering
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
