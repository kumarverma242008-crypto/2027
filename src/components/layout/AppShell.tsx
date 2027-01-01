import React, { useState, useEffect, useCallback } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Brain,
  Cpu,
  Bot,
  Sparkles,
  FolderGit2,
  Trophy,
  Presentation,
  Users,
  Briefcase,
  ClipboardCheck,
  Target,
  BarChart3,
  Settings,
  Mail,
  Search,
  Bell,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Command,
  LogOut,
  ExternalLink,
  CheckCheck,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { api } from '../../lib/api';
import { QuickAgentDrawer } from '../agent/QuickAgentDrawer';

const NAV_GROUPS = [
  {
    label: 'Core',
    items: [
      { to: '/', label: 'Command Centre', icon: LayoutDashboard },
      { to: '/nexus-ai', label: 'NEXUS AI Core', icon: Bot },
      { to: '/mentor', label: 'AI Mentor Sessions', icon: Sparkles },
      { to: '/goals', label: 'Goals & Tasks', icon: Target },
      { to: '/reviews', label: 'Daily / Weekly / Monthly', icon: ClipboardCheck },
    ],
  },
  {
    label: 'Engineering & Learning',
    items: [
      { to: '/academy', label: 'AI Learning Academy', icon: Brain },
      { to: '/ece-lab', label: 'AI + ECE Lab', icon: Cpu },
      { to: '/skills', label: 'Personal Skills', icon: Sparkles },
    ],
  },
  {
    label: 'Build & Opportunities',
    items: [
      { to: '/projects', label: 'Innovation & Projects', icon: FolderGit2 },
      { to: '/hackathons', label: 'Hackathon Hub', icon: Trophy },
      { to: '/workshops', label: 'AI Workshops', icon: Presentation },
      { to: '/networking', label: 'Networking', icon: Users },
      { to: '/career', label: 'Career & Internships', icon: Briefcase },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { to: '/analytics', label: 'Growth Analytics', icon: BarChart3 },
      { to: '/emails', label: 'Email Studio & Automation', icon: Mail },
      { to: '/settings', label: 'Profile & Settings', icon: Settings },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, profile, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<
    { id: string; title: string; subtitle: string; type: string; route: string }[]
  >([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await api.get<{ notifications: any[]; unreadCount: number }>('/api/dashboard/notifications');
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications, location.pathname]);

  useEffect(() => {
    setMobileOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  // Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api.get<{ results: any[] }>(
          `/api/dashboard/search?q=${encodeURIComponent(searchQuery.trim())}`
        );
        setSearchResults(res.results);
      } catch {
        setSearchResults([]);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const markRead = async (id: string) => {
    await api.patch(`/api/dashboard/notifications/${id}/read`);
    loadNotifications();
  };

  const markAllRead = async () => {
    await api.post('/api/dashboard/notifications/read-all');
    loadNotifications();
  };

  const allNavItems = NAV_GROUPS.flatMap((g) => g.items);

  return (
    <div className="min-h-screen flex nexus-backdrop overflow-x-hidden">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/65 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={clsx(
          'fixed lg:sticky top-0 left-0 z-50 h-screen flex flex-col border-r border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-[#070b16]/95 backdrop-blur-xl transition-all duration-200',
          collapsed ? 'w-[74px]' : 'w-64',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 text-left overflow-hidden"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-violet-600 flex items-center justify-center text-white font-bold text-sm shrink-0 shadow-md shadow-cyan-500/20">
              N27
            </div>
            {!collapsed && (
              <div className="leading-tight truncate">
                <div className="font-bold text-sm tracking-tight text-slate-900 dark:text-white">NEXUS 2027</div>
                <div className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400 uppercase tracking-widest">
                  Growth OS
                </div>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <div className="px-3 mb-1.5 text-[10px] font-mono uppercase tracking-widest text-slate-400 dark:text-slate-500">
                  {group.label}
                </div>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        clsx(
                          'flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all',
                          collapsed && 'justify-center px-2',
                          isActive
                            ? 'bg-gradient-to-r from-cyan-500/15 to-blue-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/50 border border-transparent'
                        )
                      }
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {!collapsed && profile?.slug && (
          <div className="p-3 border-t border-slate-200/80 dark:border-slate-800/80">
            <a
              href={`/profile/${profile.slug}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-900/90 text-slate-700 dark:text-slate-300 hover:border-cyan-500/40 border border-slate-200 dark:border-slate-800 transition-colors"
            >
              <span className="truncate">Public Profile</span>
              <ExternalLink className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
            </a>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 flex items-center justify-between gap-2 sm:gap-3 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-[#060913]/80 backdrop-blur-xl">
          <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0 max-w-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Global Search Trigger */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="flex items-center justify-between gap-2 w-full min-w-0 max-w-md px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 text-sm text-slate-500 dark:text-slate-400 hover:border-cyan-500/40 transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0 truncate">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">Search workspace...</span>
              </span>
              <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 shrink-0">
                <Command className="w-2.5 h-2.5" />K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Quick AI Agent Trigger */}
            <button
              type="button"
              onClick={() => setAgentOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500/15 to-blue-500/15 border border-cyan-500/30 text-xs font-semibold text-cyan-700 dark:text-cyan-300 hover:border-cyan-400 transition-colors"
            >
              <Bot className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">NEXUS AI</span>
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark or light mode"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 hover:border-cyan-500/40 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>

            {/* Notification Centre */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="relative p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 hover:border-cyan-500/40 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-cyan-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl shadow-2xl bg-white dark:bg-[#0b1120] border border-slate-200 dark:border-slate-800 overflow-hidden z-50">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-sm font-semibold">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="inline-flex items-center gap-1 text-xs text-cyan-600 dark:text-cyan-400 hover:underline"
                      >
                        <CheckCheck className="w-3.5 h-3.5" /> Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800/70">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">No notifications yet.</div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.is_read) markRead(n.id);
                            if (n.link) navigate(n.link);
                            setNotifOpen(false);
                          }}
                          className={clsx(
                            'w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors',
                            !n.is_read && 'bg-cyan-500/5'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{n.title}</span>
                            {!n.is_read && <span className="w-2 h-2 rounded-full bg-cyan-500 shrink-0" />}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 hover:border-cyan-500/40 transition-colors"
              >
                <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 text-white text-xs font-bold flex items-center justify-center">
                  {user?.fullName?.charAt(0).toUpperCase() || 'N'}
                </div>
                <span className="hidden md:inline text-xs font-medium max-w-[110px] truncate text-slate-800 dark:text-slate-100">
                  {user?.fullName}
                </span>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl shadow-2xl bg-white dark:bg-[#0b1120] border border-slate-200 dark:border-slate-800 p-1.5 z-50">
                  <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 mb-1">
                    <div className="text-xs font-semibold truncate">{user?.fullName}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {user?.email || (user?.username ? `@${user.username}` : '')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/settings');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Settings className="w-3.5 h-3.5" /> Profile & Settings
                  </button>
                  {profile?.slug && (
                    <a
                      href={`/profile/${profile.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> View Public Profile
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={logout}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Global Quick AI Agent Drawer */}
      <QuickAgentDrawer open={agentOpen} onClose={() => setAgentOpen(false)} />

      {/* Floating NEXUS AI Orb across all dashboards */}
      {!agentOpen && location.pathname !== '/nexus-ai' && (
        <button
          type="button"
          onClick={() => setAgentOpen(true)}
          aria-label="Open NEXUS AI Assistant"
          title="Talk to NEXUS AI"
          className="fixed bottom-5 right-5 z-40 group flex items-center gap-2.5 pl-3 pr-4 py-2.5 rounded-full bg-gradient-to-r from-[#071835] to-[#0a254d] border border-cyan-400/50 text-cyan-200 shadow-[0_8px_30px_rgba(6,182,212,0.35)] hover:border-cyan-300 hover:scale-105 transition-all"
        >
          <span className="relative flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-br from-cyan-400 to-blue-600 text-white font-mono text-xs font-bold">
            N
            <span className="absolute -inset-0.5 rounded-full border border-cyan-300/60 animate-ping opacity-40" />
          </span>
          <span className="text-xs font-semibold tracking-wide hidden sm:inline">NEXUS AI</span>
        </button>
      )}

      {/* Global Search & Command Palette */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-950/70 backdrop-blur-sm"
          onClick={() => setCmdOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl glass-panel rounded-2xl shadow-2xl bg-white dark:bg-[#0b1120] border border-slate-200 dark:border-slate-800 overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <Search className="w-4 h-4 text-cyan-500 shrink-0" />
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Type to search data or jump to a module..."
                className="w-full bg-transparent text-sm focus:outline-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className="text-xs font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500"
              >
                ESC
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-2 space-y-1">
              {searchQuery.trim() ? (
                searchResults.length > 0 ? (
                  searchResults.map((r) => (
                    <button
                      key={`${r.type}-${r.id}`}
                      type="button"
                      onClick={() => {
                        navigate(r.route);
                        setCmdOpen(false);
                        setSearchQuery('');
                      }}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-cyan-500/10 transition-colors"
                    >
                      <div className="truncate">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{r.title}</div>
                        {r.subtitle && <div className="text-xs text-slate-500 truncate">{r.subtitle}</div>}
                      </div>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-cyan-600 dark:text-cyan-400 shrink-0">
                        {r.type}
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="py-8 text-center text-xs text-slate-500">No matching records found.</div>
                )
              ) : (
                <>
                  <div className="px-3 py-1 text-[10px] font-mono uppercase tracking-widest text-slate-400">
                    Quick Navigation
                  </div>
                  {allNavItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.to}
                        type="button"
                        onClick={() => {
                          navigate(item.to);
                          setCmdOpen(false);
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-slate-700 dark:text-slate-300 hover:bg-cyan-500/10 hover:text-cyan-600 dark:hover:text-cyan-300 transition-colors"
                      >
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
