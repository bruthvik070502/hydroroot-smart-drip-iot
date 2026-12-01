import React, { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Droplets,
  Menu,
  X,
  Bell,
  ShieldAlert,
  LogOut,
  User as UserIcon,
  ChevronDown,
  CheckCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { telemetryApi } from '../../api/endpoints';
import { useToast } from '../../context/ToastContext';
import type { AlertItem, UserRole } from '../../types';
import { Button } from '../ui/Primitives';
import { AnimatedBackground } from './AnimatedBackground';

export function ProtectedRoute({ children }: { children?: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#E7DDD0] border-t-[#C2593F]" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  return children ? <>{children}</> : <Outlet />;
}

export function RoleRoute({ allowedRoles, children }: { allowedRoles: UserRole[]; children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!allowedRoles.includes(user.role)) return <Navigate to="/unauthorized" replace />;
  return <>{children}</>;
}

export function AppShell() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);

  useEffect(() => {
    setMobileOpen(false);
    setUserMenuOpen(false);
    setAlertsOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname]);

  const loadAlerts = async () => {
    if (!user) return;
    try {
      const res = await telemetryApi.alerts(false);
      setAlerts(res.alerts);
    } catch {
      // background silent
    }
  };

  useEffect(() => {
    if (user) loadAlerts();
    else setAlerts([]);
  }, [user, location.pathname]);

  const unreadCount = alerts.filter(a => !a.acknowledged).length;

  const handleAck = async (id: number) => {
    try {
      await telemetryApi.ackAlert(id);
      setAlerts(prev => prev.map(a => (a.id === id ? { ...a, acknowledged: true } : a)));
      showToast('success', 'Alert acknowledged');
    } catch (e: unknown) {
      showToast('error', 'Action restricted', (e as Error).message);
    }
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `px-3.5 py-2 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
      isActive
        ? 'bg-[#F9EAE5] text-[#8F3A26] font-semibold ring-1 ring-[#E7C0B3]'
        : 'text-[#5C524B] hover:bg-[#F3ECE2] hover:text-[#1F1916]'
    }`;

  const publicLinks = [
    { to: '/', label: 'Home' },
    { to: '/about', label: 'About' },
    { to: '/services', label: 'Services' },
  ];
  const appLinks = user
    ? [
        { to: '/dashboard', label: 'Dashboard' },
        { to: '/zones', label: 'Zones' },
        { to: '/analytics', label: 'Analytics' },
      ]
    : [];

  return (
    <div className="relative min-h-screen flex flex-col text-[#1F1916]">
      <AnimatedBackground />

      <header className="sticky top-0 z-40 border-b border-[#E6DCD0] bg-[#FAF7F2]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-3 group focus:outline-none">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#C2593F] text-[#FFFDFA] shadow-sm shadow-[#C2593F]/30 transition-transform group-hover:scale-105">
              <Droplets className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-extrabold tracking-tight text-[#1F1916]">HydroRoot</span>
              <span className="block text-[10px] font-bold uppercase tracking-[0.2em] text-[#C2593F]">SmartDrip IoT</span>
            </div>
          </Link>

          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
            {publicLinks.map(l => (
              <NavLink key={l.to} to={l.to} end={l.to === '/'} className={navLinkClass}>
                {l.label}
              </NavLink>
            ))}
            {appLinks.map(l => (
              <NavLink key={l.to} to={l.to} className={navLinkClass}>
                {l.label}
              </NavLink>
            ))}
            <NavLink to="/contact" className={navLinkClass}>
              Contact
            </NavLink>
          </nav>

          <div className="hidden md:flex items-center gap-2.5">
            {!user ? (
              <>
                <Button variant="outline" size="sm" onClick={() => navigate('/login')}>
                  Login
                </Button>
                <Button size="sm" onClick={() => navigate('/register')}>
                  Get Started
                </Button>
              </>
            ) : (
              <>
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Open notifications"
                    onClick={() => {
                      setAlertsOpen(v => !v);
                      setUserMenuOpen(false);
                    }}
                    className="relative rounded-xl border border-[#DED2C3] bg-[#FFFDFA] p-2 text-[#4A403A] hover:bg-[#F3ECE2] hover:text-[#1F1916]"
                  >
                    <Bell className="h-5 w-5" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#C2593F] px-1 text-[10px] font-bold text-white">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                  {alertsOpen && (
                    <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#E6DCD0] bg-[#FFFDFA] p-3 shadow-2xl z-50">
                      <div className="flex items-center justify-between border-b border-[#EFE6DA] pb-2 mb-2">
                        <span className="text-sm font-bold text-[#1F1916]">System Alerts</span>
                        <span className="text-xs text-[#6E635B]">{unreadCount} unread</span>
                      </div>
                      <div className="max-h-64 overflow-y-auto space-y-2">
                        {alerts.length === 0 ? (
                          <p className="py-4 text-center text-xs text-[#6E635B]">All clear — zero alerts.</p>
                        ) : (
                          alerts.slice(0, 6).map(a => (
                            <div
                              key={a.id}
                              className={`rounded-xl border p-2.5 text-xs ${
                                a.acknowledged ? 'border-[#EFE6DA] bg-[#FAF7F2] opacity-70' : 'border-[#E7C0B3] bg-[#FDF6F3]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[#1F1916]">{a.title}</span>
                                {!a.acknowledged && user.role !== 'viewer' && (
                                  <button
                                    type="button"
                                    onClick={() => handleAck(a.id)}
                                    className="inline-flex items-center gap-1 text-[#C2593F] font-semibold hover:underline"
                                  >
                                    <CheckCheck className="h-3.5 w-3.5" /> Ack
                                  </button>
                                )}
                              </div>
                              <p className="mt-1 text-[#5C524B]">{a.message}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(v => !v);
                      setAlertsOpen(false);
                    }}
                    className="flex items-center gap-2 rounded-xl border border-[#DED2C3] bg-[#FFFDFA] px-3 py-1.5 text-sm font-medium text-[#2E2622] hover:bg-[#F3ECE2]"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F9EAE5] text-xs font-bold text-[#8F3A26] uppercase border border-[#E7C0B3]">
                      {user.full_name.slice(0, 2)}
                    </span>
                    <span className="max-w-[120px] truncate">{user.full_name.split(' ')[0]}</span>
                    <span className="rounded-md bg-[#F3ECE2] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#5C524B]">
                      {user.role}
                    </span>
                    <ChevronDown className="h-4 w-4 text-[#8C8076]" />
                  </button>
                  {userMenuOpen && (
                    <div className="absolute right-0 mt-2 w-52 rounded-2xl border border-[#E6DCD0] bg-[#FFFDFA] p-1.5 shadow-2xl z-50">
                      <Link
                        to="/profile"
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-[#2E2622] hover:bg-[#F3ECE2]"
                      >
                        <UserIcon className="h-4 w-4" /> Profile &amp; Role
                      </Link>
                      {user.role === 'admin' && (
                        <Link
                          to="/dashboard?tab=admin"
                          className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-[#A84730] font-semibold hover:bg-[#F9EAE5]"
                        >
                          <ShieldAlert className="h-4 w-4" /> Admin Controls
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          logout();
                          showToast('info', 'Signed out');
                          navigate('/');
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-rose-700 hover:bg-rose-50"
                      >
                        <LogOut className="h-4 w-4" /> Logout
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            aria-label="Toggle mobile menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(v => !v)}
            className="md:hidden rounded-xl border border-[#DED2C3] p-2 text-[#2E2622] hover:bg-[#F3ECE2]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-[#E6DCD0] bg-[#FAF7F2]/95 backdrop-blur-xl px-4 py-3 space-y-1">
            {[...publicLinks, ...appLinks, { to: '/contact', label: 'Contact' }].map(l => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.to === '/'}
                className={({ isActive }) =>
                  `block rounded-xl px-3 py-2.5 text-sm font-medium ${
                    isActive ? 'bg-[#F9EAE5] text-[#8F3A26] font-semibold' : 'text-[#4A403A] hover:bg-[#F3ECE2]'
                  }`
                }
              >
                {l.label}
              </NavLink>
            ))}
            {user?.role === 'admin' && (
              <NavLink to="/dashboard?tab=admin" className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-[#A84730] hover:bg-[#F9EAE5]">
                Admin Controls
              </NavLink>
            )}
            <div className="pt-2 border-t border-[#E6DCD0] flex flex-col gap-2">
              {!user ? (
                <>
                  <Button variant="outline" onClick={() => navigate('/login')}>Login</Button>
                  <Button onClick={() => navigate('/register')}>Get Started</Button>
                </>
              ) : (
                <>
                  <Button variant="outline" onClick={() => navigate('/profile')}>
                    Profile ({user.role})
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() => {
                      logout();
                      navigate('/');
                    }}
                  >
                    Logout
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="relative z-10 flex-1">
        <div key={location.pathname} className="page-enter">
          <Outlet />
        </div>
      </main>

      <footer className="relative z-10 border-t border-[#E6DCD0] bg-[#F5EFE6]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#C2593F] text-[#FFFDFA]">
              <Droplets className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#1F1916]">HydroRoot SmartDrip</p>
              <p className="text-xs text-[#6E635B]">IoT Soil Moisture &amp; Automated Drip Irrigation Platform</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-5 text-sm text-[#5C524B]">
            <Link to="/" className="hover:text-[#C2593F] transition-colors">Home</Link>
            <Link to="/about" className="hover:text-[#C2593F] transition-colors">About</Link>
            <Link to="/services" className="hover:text-[#C2593F] transition-colors">Services</Link>
            <Link to="/contact" className="hover:text-[#C2593F] transition-colors">Contact</Link>
            {user ? (
              <Link to="/dashboard" className="hover:text-[#C2593F] transition-colors">Dashboard</Link>
            ) : (
              <Link to="/login" className="hover:text-[#C2593F] transition-colors">Login</Link>
            )}
          </div>
          <p className="text-xs text-[#8C8076]">© 2026 HydroRoot SmartDrip v1.0</p>
        </div>
      </footer>
    </div>
  );
}
