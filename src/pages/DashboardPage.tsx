import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Flame,
  Target,
  CheckCircle2,
  Circle,
  Plus,
  Rocket,
  Calendar,
  BookOpen,
  Briefcase,
  Presentation,
  Award,
  Compass,
  Zap,
  ArrowUpRight,
  Bot,
  Edit3,
  Save,
} from 'lucide-react';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Tooltip,
} from 'recharts';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { DomainProgress, TaskItem } from '../types/nexus';
import {
  GlassCard,
  StatTile,
  ProgressBar,
  Badge,
  SkeletonBlock,
  inputClass,
  btnPrimary,
  btnSecondary,
} from '../components/ui/Primitives';

interface DashboardOverview {
  user: { id: string; email: string; fullName: string };
  profile: any;
  analytics: {
    overallProgress: number;
    learningStreak: number;
    weeklyProductivity: number;
    totalLearningHours: number;
    weekLearningHours: number;
    goalsSummary: { total: number; completed: number; active: number };
    tasksSummary: {
      total: number;
      completed: number;
      todayTotal: number;
      todayCompleted: number;
      todayTasks: TaskItem[];
    };
    projectsSummary: { total: number; active: number; published: number; recent: any[] };
    coursesSummary: {
      total: number;
      inProgress: number;
      completed: number;
      certificates: number;
      activeCourses: any[];
    };
    careerSummary: { total: number; applied: number; interviews: number; selected: number };
    workshopSummary: { total: number; completed: number; upcomingOrPlanned: number; totalAttendance: number };
    hackathonSummary: { total: number; submitted: number; finalistOrWinner: number };
    networkingSummary: { total: number; mentorships: number; followUpsDue: number };
    domains: DomainProgress[];
    upcomingEvents: { id: string; type: string; title: string; date: string; meta: string; link: string }[];
    recentAchievements: any[];
  };
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingFocus, setEditingFocus] = useState(false);
  const [focusDraft, setFocusDraft] = useState('');
  const [emailDraft, setEmailDraft] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [addingTask, setAddingTask] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get<DashboardOverview>('/api/dashboard/overview');
      setData(res);
      setFocusDraft(res.profile?.daily_focus || '');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const onUpdated = () => void load();
    window.addEventListener('nexus:data-updated', onUpdated);
    return () => window.removeEventListener('nexus:data-updated', onUpdated);
  }, [load]);

  const saveDailyFocus = async () => {
    await api.patch('/api/profile', { daily_focus: focusDraft.trim() });
    setEditingFocus(false);
    await refreshSession();
    load();
  };

  const saveQuickEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailDraft.trim()) return;
    setSavingEmail(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
      await api.patch('/api/profile', {
        notification_email: emailDraft.trim(),
        digest_timezone: tz,
        morning_digest_enabled: true,
        evening_digest_enabled: true,
      });
      await refreshSession();
      load();
    } finally {
      setSavingEmail(false);
    }
  };

  const addTodayTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    setAddingTask(true);
    try {
      await api.post('/api/workspace/tasks', {
        title: newTaskTitle.trim(),
        scheduled_for_today: true,
        due_date: new Date().toISOString().slice(0, 10),
        category: 'Daily Focus',
      });
      setNewTaskTitle('');
      load();
    } finally {
      setAddingTask(false);
    }
  };

  const toggleTask = async (task: TaskItem) => {
    await api.patch(`/api/workspace/tasks/${task.id}`, { completed: !task.completed });
    load();
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <SkeletonBlock className="h-32 w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <SkeletonBlock className="h-28" />
          <SkeletonBlock className="h-28" />
          <SkeletonBlock className="h-28" />
          <SkeletonBlock className="h-28" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <SkeletonBlock className="h-80 lg:col-span-7" />
          <SkeletonBlock className="h-80 lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { user, profile, analytics } = data;
  const formattedDate = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Welcome + 2027 Mission Banner */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <GlassCard className="xl:col-span-8 p-6 relative overflow-hidden">
          <div className="absolute -right-16 -top-16 w-56 h-56 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <div className="text-xs font-mono uppercase tracking-widest text-cyan-600 dark:text-cyan-400">
                {formattedDate}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
                Welcome back, {user.fullName}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                {profile?.headline || 'AI & Electronics Engineering Growth Command Centre'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button type="button" onClick={() => navigate('/mentor')} className={btnSecondary}>
                <Bot className="w-4 h-4 text-cyan-500" />
                Ask AI Mentor
              </button>
              <button type="button" onClick={() => navigate('/reviews')} className={btnPrimary}>
                Daily Review
              </button>
            </div>
          </div>

          {/* 2027 Overall Progress */}
          <div className="mt-6 pt-5 border-t border-slate-200/70 dark:border-slate-800/80">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                2027 Overall Growth Progress (Calculated from Saved Data)
              </span>
              <span className="font-mono font-bold text-cyan-600 dark:text-cyan-400">
                {analytics.overallProgress}%
              </span>
            </div>
            <ProgressBar value={analytics.overallProgress} heightClass="h-2.5" />
          </div>

          {/* Daily Focus */}
          <div className="mt-5 p-3.5 rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-500" /> Today&apos;s Primary Focus
              </span>
              {!editingFocus ? (
                <button
                  type="button"
                  onClick={() => setEditingFocus(true)}
                  className="text-xs text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1"
                >
                  <Edit3 className="w-3 h-3" /> Edit
                </button>
              ) : (
                <button
                  type="button"
                  onClick={saveDailyFocus}
                  className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                >
                  <Save className="w-3 h-3" /> Save
                </button>
              )}
            </div>
            {editingFocus ? (
              <div className="flex gap-2 mt-1">
                <input
                  value={focusDraft}
                  onChange={(e) => setFocusDraft(e.target.value)}
                  placeholder="What is the single most impactful thing to advance today?"
                  className={inputClass}
                />
              </div>
            ) : (
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                {profile?.daily_focus || 'No daily focus set yet — click Edit to set your top intention for today.'}
              </p>
            )}
          </div>

          {!profile?.notification_email && (
            <form
              onSubmit={saveQuickEmail}
              className="mt-4 p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/25 flex flex-col sm:flex-row sm:items-center gap-2.5"
            >
              <div className="flex-1 text-xs">
                <strong className="text-cyan-700 dark:text-cyan-300">Daily 8:00 AM &amp; 8:00 PM Email Updates:</strong>{' '}
                Add your email to get morning progress plans and evening work analysis.
              </div>
              <div className="flex gap-2">
                <input
                  type="email"
                  required
                  value={emailDraft}
                  onChange={(e) => setEmailDraft(e.target.value)}
                  placeholder="you@gmail.com"
                  className={`${inputClass} py-1.5 text-xs w-48`}
                />
                <button type="submit" disabled={savingEmail} className={`${btnPrimary} py-1.5 text-xs`}>
                  {savingEmail ? 'Saving...' : 'Enable'}
                </button>
              </div>
            </form>
          )}
        </GlassCard>

        {/* YOUR 2027 MISSION */}
        <div className="xl:col-span-4 rounded-2xl p-6 flex flex-col justify-between bg-gradient-to-br from-slate-900 via-[#0a1328] to-[#0b1834] text-white border border-cyan-500/25 shadow-xl">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 text-[11px] font-mono uppercase tracking-widest">
              <Compass className="w-3.5 h-3.5" /> Your 2027 Mission
            </div>
            <h2 className="text-lg font-bold mt-4 leading-snug text-white">
              Learn &rarr; Build &rarr; Connect &rarr; Innovate &rarr; Achieve
            </h2>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed">
              Flexible, consistent engineering progress built on real prototypes, authentic industry relationships, and
              continuous reflection.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 mt-6">
            <button
              type="button"
              onClick={() => navigate('/academy')}
              className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left transition-colors"
            >
              <div className="text-[11px] text-cyan-300 font-mono">LEARN</div>
              <div className="text-xs font-medium mt-0.5 text-slate-100">
                {analytics.totalLearningHours}h Logged
              </div>
            </button>
            <button
              type="button"
              onClick={() => navigate('/projects')}
              className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left transition-colors"
            >
              <div className="text-[11px] text-blue-300 font-mono">BUILD</div>
              <div className="text-xs font-medium mt-0.5 text-slate-100">
                {analytics.projectsSummary.active} Active Projects
              </div>
            </button>
            <button
              type="button"
              onClick={() => navigate('/networking')}
              className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left transition-colors"
            >
              <div className="text-[11px] text-violet-300 font-mono">CONNECT</div>
              <div className="text-xs font-medium mt-0.5 text-slate-100">
                {analytics.networkingSummary.total} Connections
              </div>
            </button>
            <button
              type="button"
              onClick={() => navigate('/workshops')}
              className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left transition-colors"
            >
              <div className="text-[11px] text-emerald-300 font-mono">LEAD</div>
              <div className="text-xs font-medium mt-0.5 text-slate-100">
                {analytics.workshopSummary.completed} Workshops
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Top KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile
          label="Learning Streak"
          value={`${analytics.learningStreak}d`}
          subtext={`${analytics.weekLearningHours}h studied past 7 days`}
          icon={Flame}
          accent="amber"
        />
        <StatTile
          label="Weekly Productivity"
          value={`${analytics.weeklyProductivity}%`}
          subtext={`${analytics.tasksSummary.completed}/${analytics.tasksSummary.total} total tasks done`}
          icon={Zap}
          accent="cyan"
        />
        <StatTile
          label="Goals Completed"
          value={`${analytics.goalsSummary.completed}/${analytics.goalsSummary.total}`}
          subtext={`${analytics.goalsSummary.active} active flexible goals`}
          icon={Target}
          accent="blue"
        />
        <StatTile
          label="Active Projects"
          value={analytics.projectsSummary.active}
          subtext={`${analytics.projectsSummary.published} published to portfolio`}
          icon={Rocket}
          accent="violet"
        />
      </div>

      {/* 9-Domain Progress Visualization + Today's Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <GlassCard className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                9-Domain Engineering &amp; Growth Radar
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every score is computed dynamically from your saved courses, skills, projects, networking, and reviews.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/analytics')}
              className="text-xs text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1 shrink-0"
            >
              Deep Analytics <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-6 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={analytics.domains.map((d) => ({ subject: d.label.split(' ')[0], score: d.score, full: d.label }))}>
                  <PolarGrid stroke="rgba(148,163,184,0.22)" />
                  <PolarAngleAxis dataKey="subject" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                  <Radar
                    name="Progress"
                    dataKey="score"
                    stroke="#22d3ee"
                    fill="#22d3ee"
                    fillOpacity={0.22}
                    strokeWidth={2}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#1e293b',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>

            <div className="md:col-span-6 space-y-2.5">
              {analytics.domains.map((d) => (
                <div key={d.key}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{d.label}</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0 ml-2">{d.score}%</span>
                  </div>
                  <ProgressBar value={d.score} heightClass="h-1.5" />
                </div>
              ))}
            </div>
          </div>
        </GlassCard>

        {/* Today's Tasks */}
        <GlassCard className="lg:col-span-5 p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Today&apos;s Tasks</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {analytics.tasksSummary.todayCompleted} of {analytics.tasksSummary.todayTotal} scheduled completed
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/goals')}
              className="text-xs text-cyan-600 dark:text-cyan-400 hover:underline"
            >
              All Tasks
            </button>
          </div>

          <form onSubmit={addTodayTask} className="flex gap-2 mb-4">
            <input
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add a task for today..."
              className={inputClass}
            />
            <button type="submit" disabled={addingTask} className={`${btnPrimary} px-3`}>
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <div className="flex-1 space-y-2 max-h-64 overflow-y-auto pr-1">
            {analytics.tasksSummary.todayTasks.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500">
                No tasks scheduled for today yet. Add one above or pull from your Goals board.
              </div>
            ) : (
              analytics.tasksSummary.todayTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleTask(t)}
                  className="w-full flex items-start gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800/80 hover:border-cyan-500/40 bg-slate-50/50 dark:bg-slate-900/40 text-left transition-colors"
                >
                  {t.completed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-medium ${
                        t.completed ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {t.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {t.category} · {t.estimated_minutes}m
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </GlassCard>
      </div>

      {/* Bottom Operational Grids: Courses, Upcoming Events, Career & Workshops, Achievements */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {/* Current Courses */}
        <GlassCard className="p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-cyan-500" /> Current Courses
            </h3>
            <button onClick={() => navigate('/academy')} className="text-xs text-cyan-500 hover:underline">
              Open
            </button>
          </div>
          {analytics.coursesSummary.activeCourses.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No active courses recorded. Add courses in AI Learning Academy to track lessons &amp; certificates.
            </p>
          ) : (
            <div className="space-y-3">
              {analytics.coursesSummary.activeCourses.map((c) => (
                <div key={c.id} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium truncate">{c.title}</span>
                    <span className="font-mono text-slate-500 ml-2">{c.completion_pct}%</span>
                  </div>
                  <ProgressBar value={c.completion_pct} heightClass="h-1.5" />
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        {/* Upcoming Events */}
        <GlassCard className="p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-500" /> Upcoming Events
            </h3>
          </div>
          {analytics.upcomingEvents.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No upcoming hackathon deadlines, workshop dates, or interviews scheduled yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {analytics.upcomingEvents.map((ev) => (
                <button
                  key={`${ev.type}-${ev.id}`}
                  type="button"
                  onClick={() => navigate(ev.link)}
                  className="w-full text-left p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-900/60 hover:border-cyan-500/40 border border-transparent transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="cyan">{ev.type}</Badge>
                    <span className="text-[11px] font-mono text-slate-500">{ev.date}</span>
                  </div>
                  <div className="text-xs font-medium mt-1 truncate">{ev.title}</div>
                </button>
              ))}
            </div>
          )}
        </GlassCard>

        {/* Internship & Workshop Activity */}
        <GlassCard className="p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-violet-500" /> Internship Activity
              </h3>
              <button onClick={() => navigate('/career')} className="text-xs text-cyan-500 hover:underline">
                Tracker
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-xl bg-slate-100/70 dark:bg-slate-900/60">
                <div className="text-base font-bold font-mono">{analytics.careerSummary.total}</div>
                <div className="text-[10px] text-slate-500">Tracked</div>
              </div>
              <div className="p-2 rounded-xl bg-slate-100/70 dark:bg-slate-900/60">
                <div className="text-base font-bold font-mono">{analytics.careerSummary.applied}</div>
                <div className="text-[10px] text-slate-500">Applied</div>
              </div>
              <div className="p-2 rounded-xl bg-slate-100/70 dark:bg-slate-900/60">
                <div className="text-base font-bold font-mono text-emerald-500">{analytics.careerSummary.interviews}</div>
                <div className="text-[10px] text-slate-500">Interviews</div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Presentation className="w-4 h-4 text-emerald-500" /> Workshop Opportunities
              </h3>
              <button onClick={() => navigate('/workshops')} className="text-xs text-cyan-500 hover:underline">
                Manage
              </button>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>{analytics.workshopSummary.upcomingOrPlanned} in pipeline</span>
              <span className="font-mono">{analytics.workshopSummary.totalAttendance} students reached</span>
            </div>
          </div>
        </GlassCard>

        {/* Recent Achievements */}
        <GlassCard className="p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-500" /> Recent Achievements
            </h3>
            <button onClick={() => navigate('/analytics')} className="text-xs text-cyan-500 hover:underline">
              All
            </button>
          </div>
          {analytics.recentAchievements.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              Milestones unlock automatically as you complete real courses, projects, workshops, hackathons, and reviews.
            </p>
          ) : (
            <div className="space-y-2.5">
              {analytics.recentAchievements.map((a) => (
                <div
                  key={a.id}
                  className="p-2.5 rounded-xl bg-amber-500/5 border border-amber-500/20"
                >
                  <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">{a.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{a.criteria_met}</div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
