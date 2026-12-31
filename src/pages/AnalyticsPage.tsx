import React, { useState, useEffect } from 'react';
import { BarChart3, Award, Clock, Flame, TrendingUp } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { api } from '../lib/api';
import { GlassCard, PageHeader, StatTile, Badge, ProgressBar, SkeletonBlock } from '../components/ui/Primitives';

export function AnalyticsPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<any>('/api/dashboard/analytics')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <SkeletonBlock className="h-24" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <SkeletonBlock className="h-28" />
          <SkeletonBlock className="h-28" />
          <SkeletonBlock className="h-28" />
          <SkeletonBlock className="h-28" />
        </div>
        <SkeletonBlock className="h-80" />
      </div>
    );
  }

  if (!data) return null;

  const cmp = data.monthComparison;

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Analytics & Growth Intelligence"
        title="2027 Quantitative Growth & Verified Milestones"
        subtitle="Real-time metrics calculated from your saved database entries across learning logs, projects, workshops, hackathons, networking, and career activity."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile label="Annual Progress" value={`${data.overallProgress}%`} icon={TrendingUp} accent="cyan" />
        <StatTile label="Total Learning Hours" value={`${data.totalLearningHours}h`} icon={Clock} accent="blue" />
        <StatTile label="Learning Streak" value={`${data.learningStreak}d`} icon={Flame} accent="amber" />
        <StatTile
          label="Badges Unlocked"
          value={data.allAchievements?.length || 0}
          subtext="Earned from real milestones"
          icon={Award}
          accent="emerald"
        />
      </div>

      {/* Month-over-Month Comparison */}
      <GlassCard className="p-5">
        <h3 className="text-sm font-semibold mb-4">
          Month-over-Month Comparison ({cmp.previousMonth} vs {cmp.currentMonth})
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">Study Hours</div>
            <div className="text-xl font-bold font-mono mt-1">
              {cmp.learningHours.current}h{' '}
              <span className="text-xs font-normal text-slate-500">vs {cmp.learningHours.previous}h prev</span>
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">Tasks Completed</div>
            <div className="text-xl font-bold font-mono mt-1">
              {cmp.tasksCompleted.current}{' '}
              <span className="text-xs font-normal text-slate-500">vs {cmp.tasksCompleted.previous} prev</span>
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">Daily Reviews</div>
            <div className="text-xl font-bold font-mono mt-1">
              {cmp.dailyReviews.current}{' '}
              <span className="text-xs font-normal text-slate-500">vs {cmp.dailyReviews.previous} prev</span>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GlassCard className="p-5">
          <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-cyan-500" /> Weekly Consistency (Last 7 Days · Minutes Studied)
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.weeklySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '12px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="learningMinutes" name="Minutes" fill="#22d3ee" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <h3 className="text-sm font-semibold mb-4">6-Month Activity Trend (Learning Hours &amp; Tasks)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '12px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Line type="monotone" dataKey="learningHours" name="Hours" stroke="#22d3ee" strokeWidth={2.5} />
                <Line type="monotone" dataKey="tasksCompleted" name="Tasks Done" stroke="#3b82f6" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      </div>

      {/* Domain Breakdown */}
      <GlassCard className="p-6">
        <h3 className="text-sm font-semibold mb-4">Domain Progress Breakdown</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {data.domains.map((d: any) => (
            <div key={d.key} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex justify-between text-xs font-semibold">
                <span>{d.label}</span>
                <span className="font-mono text-cyan-500">{d.score}%</span>
              </div>
              <ProgressBar value={d.score} heightClass="h-1.5" />
              <div className="text-[11px] text-slate-500">{d.detail}</div>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Achievement Badges */}
      <GlassCard className="p-6">
        <h3 className="text-sm font-semibold mb-1">Achievement Badges</h3>
        <p className="text-xs text-slate-500 mb-4">
          Badges unlock strictly when verified criteria are met in your database. Nothing is manufactured.
        </p>
        {data.allAchievements.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No achievement badges unlocked yet. Complete your first course, ship a prototype, run a workshop, or log 7
            daily reviews to unlock real milestones.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.allAchievements.map((a: any) => (
              <div
                key={a.id}
                className="p-4 rounded-xl bg-gradient-to-br from-amber-500/10 to-cyan-500/5 border border-amber-500/25"
              >
                <Badge variant="amber">{a.category}</Badge>
                <div className="text-sm font-bold mt-2">{a.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{a.description}</p>
                <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-2">
                  Verified: {a.criteria_met}
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
