import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, ArrowRight, CheckCircle2, Cpu } from 'lucide-react';
import { publicApi } from '../api/endpoints';
import type { ServiceItem } from '../types';
import { Button, Card, EmptyState, Skeleton } from '../components/ui/Primitives';
import { Modal } from '../components/ui/Modal';

const CATEGORIES = ['All', 'Automation', 'Hardware Integration', 'Analytics', 'Support & Calibration'];

export function ServicesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [category, setCategory] = useState(searchParams.get('category') || 'All');
  const [sort, setSort] = useState(searchParams.get('sort') || 'recommended');
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ServiceItem | null>(null);

  useEffect(() => {
    document.title = 'Services | HydroRoot SmartDrip';
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      setLoading(true);
      const nextParams: Record<string, string> = {};
      if (query) nextParams.q = query;
      if (category !== 'All') nextParams.category = category;
      if (sort !== 'recommended') nextParams.sort = sort;
      setSearchParams(nextParams, { replace: true });

      try {
        const res = await publicApi.services({ q: query, category, sort });
        setServices(res.services);
      } catch {
        setServices([]);
      } finally {
        setLoading(false);
      }
    }, 200);

    return () => window.clearTimeout(timer);
  }, [query, category, sort, setSearchParams]);

  const resetFilters = () => {
    setQuery('');
    setCategory('All');
    setSort('recommended');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-8">
      <div>
        <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#C2593F]">Platform Capabilities</span>
        <h1 className="mt-1 text-3xl font-extrabold text-[#1F1916]">Smart Irrigation Modules &amp; Services</h1>
        <p className="mt-2 max-w-2xl text-sm text-[#5C524B]">
          Explore backend-configured automation capabilities, hardware bridges, and calibration services.
        </p>
      </div>

      {/* Filter & Search Bar */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8C8076]" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search capabilities, sensors, or analytics..."
              aria-label="Search services"
              className="w-full rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] pl-10 pr-4 py-2.5 text-sm text-[#1F1916] placeholder:text-[#9A8E84] focus:border-[#C2593F] focus:outline-none focus:ring-2 focus:ring-[#C2593F]/20"
            />
          </div>
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#6E635B]" />
            <select
              aria-label="Sort services"
              value={sort}
              onChange={e => setSort(e.target.value)}
              className="rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3 py-2 text-sm text-[#2E2622] focus:border-[#C2593F] focus:outline-none"
            >
              <option value="recommended">Recommended</option>
              <option value="complexity">Setup Complexity</option>
              <option value="alpha">Alphabetical (A–Z)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map(cat => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                category === cat
                  ? 'bg-[#C2593F] text-[#FFFDFA] shadow-sm'
                  : 'bg-[#F3ECE2] text-[#4A403A] hover:bg-[#E7DDD0]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </Card>

      {/* Catalog Grid */}
      {loading ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <Skeleton key={i} className="h-56 w-full" />
          ))}
        </div>
      ) : services.length === 0 ? (
        <EmptyState
          icon={<Search className="h-6 w-6" />}
          title={`No services match "${query}"`}
          description="Try clearing your search term or switching back to All categories."
          action={<Button onClick={resetFilters}>Reset Filters</Button>}
        />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {services.map(svc => (
            <Card key={svc.id} hover className="p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-[#F9EAE5] border border-[#E7C0B3] px-2.5 py-0.5 text-[11px] font-semibold text-[#8F3A26]">
                    {svc.category}
                  </span>
                  <span className="text-xs font-medium text-[#6E635B]">{svc.complexity}</span>
                </div>
                <h2 className="mt-3 text-lg font-bold text-[#1F1916]">{svc.title}</h2>
                <p className="mt-2 text-sm text-[#5C524B] leading-relaxed">{svc.summary}</p>
              </div>
              <div className="mt-5 pt-4 border-t border-[#EFE6DA] flex items-center justify-between gap-2">
                <Button variant="outline" size="sm" onClick={() => setSelected(svc)}>
                  View Specs
                </Button>
                <Button
                  size="sm"
                  onClick={() => navigate(`/contact?service=${encodeURIComponent(svc.title)}`)}
                  rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                >
                  Request
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Service Detail Modal */}
      <Modal isOpen={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.title || 'Service Specs'}>
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#F9EAE5] border border-[#E7C0B3] px-3 py-0.5 text-xs font-semibold text-[#8F3A26]">
                {selected.category}
              </span>
              <span className="rounded-full bg-[#F3ECE2] px-3 py-0.5 text-xs font-semibold text-[#4A403A]">
                {selected.complexity}
              </span>
            </div>
            <p className="text-sm text-[#4A403A]">{selected.summary}</p>

            <div className="rounded-xl border border-[#EFE6DA] bg-[#FAF7F2] p-4 space-y-2">
              <p className="text-xs font-bold uppercase text-[#6E635B]">Included Deliverables</p>
              {selected.specs.deliverables.map(d => (
                <div key={d} className="flex items-center gap-2 text-sm text-[#2E2622]">
                  <CheckCircle2 className="h-4 w-4 text-[#C2593F] shrink-0" />
                  <span>{d}</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-[#EFE6DA] bg-[#FAF7F2] p-3">
                <p className="font-semibold text-[#6E635B] flex items-center gap-1">
                  <Cpu className="h-3.5 w-3.5" /> Hardware Support
                </p>
                <p className="mt-1 font-medium text-[#1F1916]">{selected.specs.hardware}</p>
              </div>
              <div className="rounded-xl border border-[#EFE6DA] bg-[#FAF7F2] p-3">
                <p className="font-semibold text-[#6E635B]">Target SLA</p>
                <p className="mt-1 font-medium text-[#1F1916]">{selected.specs.sla}</p>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setSelected(null)}>
                Close
              </Button>
              <Button
                onClick={() => {
                  const title = selected.title;
                  setSelected(null);
                  navigate(`/contact?service=${encodeURIComponent(title)}`);
                }}
              >
                Request This Service
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
