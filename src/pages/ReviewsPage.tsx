import React, { useState, useEffect, useCallback } from 'react';
import { ClipboardCheck, Sparkles, Download, Calendar, CheckCircle2 } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  GlassCard,
  PageHeader,
  Badge,
  inputClass,
  btnPrimary,
  btnSecondary,
} from '../components/ui/Primitives';

export function ReviewsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  // Daily
  const [dailyList, setDailyList] = useState<any[]>([]);
  const [dailyForm, setDailyForm] = useState({
    review_date: new Date().toISOString().slice(0, 10),
    learned_today: '',
    practised_today: '',
    tasks_completed_summary: '',
    time_invested_minutes: 60,
    problems_faced: '',
    observations: '',
    tomorrowPrioritiesText: '',
    mood_rating: 4,
  });

  // Weekly
  const [weeklyList, setWeeklyList] = useState<any[]>([]);
  const [weekStart, setWeekStart] = useState(new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10));
  const [weekEnd, setWeekEnd] = useState(new Date().toISOString().slice(0, 10));
  const [weekAgg, setWeekAgg] = useState<any>(null);
  const [weeklyForm, setWeeklyForm] = useState({
    accomplishments: '',
    courses_progressed: '',
    skills_practised: '',
    project_progress: '',
    networking_activity: '',
    opportunities_explored: '',
    challenges: '',
    nextWeekText: '',
    ai_analysis: '',
  });

  // Monthly
  const [monthlyList, setMonthlyList] = useState<any[]>([]);
  const [monthKey, setMonthKey] = useState(new Date().toISOString().slice(0, 7));
  const [monthAgg, setMonthAgg] = useState<any>(null);
  const [monthlyForm, setMonthlyForm] = useState({
    performance_summary: '',
    skill_improvement: '',
    learning_progress: '',
    project_milestones: '',
    hackathon_activity: '',
    workshop_activity: '',
    networking_progress: '',
    career_progress: '',
    areas_to_improve: '',
    nextMonthText: '',
    ai_analysis: '',
  });

  const [savedNotice, setSavedNotice] = useState('');
  const [analyzing, setAnalyzing] = useState(false);

  const loadAll = useCallback(async () => {
    const [dRes, wRes, mRes] = await Promise.all([
      api.get<{ reviews: any[] }>('/api/reviews/daily'),
      api.get<{ reviews: any[] }>('/api/reviews/weekly'),
      api.get<{ reviews: any[] }>('/api/reviews/monthly'),
    ]);
    setDailyList(dRes.reviews);
    setWeeklyList(wRes.reviews);
    setMonthlyList(mRes.reviews);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    api
      .get<any>(`/api/reviews/weekly/aggregate?week_start=${weekStart}&week_end=${weekEnd}`)
      .then(setWeekAgg);
  }, [weekStart, weekEnd]);

  useEffect(() => {
    api.get<any>(`/api/reviews/monthly/aggregate?month_key=${monthKey}`).then(setMonthAgg);
  }, [monthKey]);

  const showSaved = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const saveDaily = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/api/reviews/daily', {
      ...dailyForm,
      time_invested_minutes: Number(dailyForm.time_invested_minutes),
      mood_rating: Number(dailyForm.mood_rating),
      tomorrow_priorities: dailyForm.tomorrowPrioritiesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    showSaved('Daily review saved to database.');
    loadAll();
  };

  const saveWeekly = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/api/reviews/weekly', {
      week_start: weekStart,
      week_end: weekEnd,
      ...weeklyForm,
      next_week_priorities: weeklyForm.nextWeekText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    showSaved('Weekly review saved.');
    loadAll();
  };

  const saveMonthly = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/api/reviews/monthly', {
      month_key: monthKey,
      ...monthlyForm,
      next_month_objectives: monthlyForm.nextMonthText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    showSaved('Monthly review saved.');
    loadAll();
  };

  const analyzePeriod = async (kind: 'weekly' | 'monthly') => {
    setAnalyzing(true);
    try {
      if (kind === 'weekly') {
        const res = await api.post<{ analysis: string }>('/api/reviews/ai-analyze', {
          periodLabel: `Weekly Review (${weekStart} to ${weekEnd})`,
          metricsSummary: weekAgg || {},
          userReflection: `${weeklyForm.accomplishments}\nChallenges: ${weeklyForm.challenges}`,
        });
        setWeeklyForm((f) => ({ ...f, ai_analysis: res.analysis }));
      } else {
        const res = await api.post<{ analysis: string }>('/api/reviews/ai-analyze', {
          periodLabel: `Monthly Review (${monthKey})`,
          metricsSummary: monthAgg || {},
          userReflection: `${monthlyForm.performance_summary}\nAreas to improve: ${monthlyForm.areas_to_improve}`,
        });
        setMonthlyForm((f) => ({ ...f, ai_analysis: res.analysis }));
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const downloadMonthlyPdf = () => {
    const doc = new jsPDF();
    let y = 18;
    const addLine = (text: string, size = 10, bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(size);
      const wrapped = doc.splitTextToSize(text, 175);
      for (const line of wrapped) {
        if (y > 278) {
          doc.addPage();
          y = 18;
        }
        doc.text(line, 16, y);
        y += size * 0.48 + 1.5;
      }
      y += 2;
    };

    addLine('NEXUS 2027 — MONTHLY GROWTH & INTELLIGENCE REPORT', 15, true);
    addLine(`Owner: ${user?.fullName || 'Engineer'} | Month: ${monthKey}`, 10, false);
    addLine('----------------------------------------------------------------', 10, false);

    if (monthAgg) {
      addLine('RECORDED ACTIVITY METRICS', 12, true);
      addLine(
        `Study Hours: ${monthAgg.learningHours}h | Sessions: ${monthAgg.sessionsLogged} | Tasks Completed: ${monthAgg.tasksCompleted} | Daily Reviews: ${monthAgg.dailyReviewsCount}`,
        10
      );
      addLine(
        `Projects Tracked: ${monthAgg.projectsCount} | Contacts Added: ${monthAgg.contactsAdded} | Career Apps: ${monthAgg.applicationsCount} | Workshops Completed: ${monthAgg.workshopsCompleted} (${monthAgg.workshopAttendance} attendees)`,
        10
      );
    }

    const sections: [string, string][] = [
      ['Monthly Performance Summary', monthlyForm.performance_summary],
      ['Skill Improvement', monthlyForm.skill_improvement],
      ['Learning Progress', monthlyForm.learning_progress],
      ['Project Milestones', monthlyForm.project_milestones],
      ['Hackathon Activity', monthlyForm.hackathon_activity],
      ['Workshop Activity', monthlyForm.workshop_activity],
      ['Networking Progress', monthlyForm.networking_progress],
      ['Career Progress', monthlyForm.career_progress],
      ['Areas Requiring Improvement', monthlyForm.areas_to_improve],
      ['Next Month Objectives', monthlyForm.nextMonthText],
      ['NEXUS AI Mentor Analysis', monthlyForm.ai_analysis],
    ];

    for (const [heading, body] of sections) {
      if (body && body.trim()) {
        addLine(heading.toUpperCase(), 11, true);
        addLine(body.trim(), 10, false);
      }
    }

    doc.save(`nexus-2027-monthly-report-${monthKey}.pdf`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Review & Reflection System"
        title="Daily, Weekly & Monthly Growth Reviews"
        subtitle="Reflect honestly on what you learned, built, and struggled with. Generate AI mentor insights and export monthly PDF performance reports."
        actions={
          tab === 'monthly' && (
            <button type="button" onClick={downloadMonthlyPdf} className={btnPrimary}>
              <Download className="w-4 h-4" /> Download Monthly PDF
            </button>
          )
        }
      />

      {savedNotice && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-600 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {savedNotice}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'daily', label: `Daily Review (${dailyList.length})` },
          { key: 'weekly', label: `Weekly Review (${weeklyList.length})` },
          { key: 'monthly', label: `Monthly Review & PDF (${monthlyList.length})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key as any)}
            className={`px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
              tab === t.key
                ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-700 dark:text-cyan-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'daily' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <GlassCard className="lg:col-span-7 p-6">
            <h3 className="text-base font-semibold mb-4 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-cyan-500" /> Log Daily Review
            </h3>
            <form onSubmit={saveDaily} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Review Date</label>
                  <input
                    type="date"
                    value={dailyForm.review_date}
                    onChange={(e) => setDailyForm({ ...dailyForm, review_date: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Time Invested (min)</label>
                  <input
                    type="number"
                    min={0}
                    value={dailyForm.time_invested_minutes}
                    onChange={(e) => setDailyForm({ ...dailyForm, time_invested_minutes: Number(e.target.value) })}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Energy / Focus (1–5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={dailyForm.mood_rating}
                    onChange={(e) => setDailyForm({ ...dailyForm, mood_rating: Number(e.target.value) })}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">What I Learned Today</label>
                  <textarea rows={3} value={dailyForm.learned_today} onChange={(e) => setDailyForm({ ...dailyForm, learned_today: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">What I Practised</label>
                  <textarea rows={3} value={dailyForm.practised_today} onChange={(e) => setDailyForm({ ...dailyForm, practised_today: e.target.value })} className={inputClass} />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Tasks Completed</label>
                <input value={dailyForm.tasks_completed_summary} onChange={(e) => setDailyForm({ ...dailyForm, tasks_completed_summary: e.target.value })} className={inputClass} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Problems Faced</label>
                  <textarea rows={2} value={dailyForm.problems_faced} onChange={(e) => setDailyForm({ ...dailyForm, problems_faced: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Important Observations</label>
                  <textarea rows={2} value={dailyForm.observations} onChange={(e) => setDailyForm({ ...dailyForm, observations: e.target.value })} className={inputClass} />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Tomorrow&apos;s Priorities (one per line)</label>
                <textarea rows={2} value={dailyForm.tomorrowPrioritiesText} onChange={(e) => setDailyForm({ ...dailyForm, tomorrowPrioritiesText: e.target.value })} className={inputClass} />
              </div>

              <button type="submit" className={btnPrimary}>Save Daily Review</button>
            </form>
          </GlassCard>

          <GlassCard className="lg:col-span-5 p-6">
            <h3 className="text-base font-semibold mb-4">Previous Daily Reviews</h3>
            {dailyList.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No daily reviews logged yet.</p>
            ) : (
              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {dailyList.map((r) => (
                  <div key={r.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Badge variant="cyan">{r.review_date}</Badge>
                      <span className="text-xs font-mono text-slate-500">{r.time_invested_minutes}m · Focus {r.mood_rating}/5</span>
                    </div>
                    {r.learned_today && <p className="text-xs"><strong>Learned:</strong> {r.learned_today}</p>}
                    {r.practised_today && <p className="text-xs text-slate-500"><strong>Practised:</strong> {r.practised_today}</p>}
                    {r.problems_faced && <p className="text-xs text-amber-600 dark:text-amber-300"><strong>Blockers:</strong> {r.problems_faced}</p>}
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {tab === 'weekly' && (
        <div className="space-y-5">
          {weekAgg && (
            <GlassCard className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-3">
                <Calendar className="w-4 h-4 text-cyan-500" />
                <input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1" />
                <span>to</span>
                <input type="date" value={weekEnd} onChange={(e) => setWeekEnd(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1" />
              </div>
              <div className="flex flex-wrap gap-4 font-mono">
                <span>Study: {weekAgg.learningHours}h</span>
                <span>Tasks Done: {weekAgg.tasksCompleted}</span>
                <span>Daily Reviews: {weekAgg.dailyReviewsCount}</span>
                <span>Contacts Added: {weekAgg.contactsAdded}</span>
              </div>
            </GlassCard>
          )}

          <GlassCard className="p-6">
            <form onSubmit={saveWeekly} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Weekly Accomplishments</label>
                  <textarea rows={2} value={weeklyForm.accomplishments} onChange={(e) => setWeeklyForm({ ...weeklyForm, accomplishments: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Courses Progressed</label>
                  <textarea rows={2} value={weeklyForm.courses_progressed} onChange={(e) => setWeeklyForm({ ...weeklyForm, courses_progressed: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Technical Skills Practised</label>
                  <textarea rows={2} value={weeklyForm.skills_practised} onChange={(e) => setWeeklyForm({ ...weeklyForm, skills_practised: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Project Progress</label>
                  <textarea rows={2} value={weeklyForm.project_progress} onChange={(e) => setWeeklyForm({ ...weeklyForm, project_progress: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Networking Activity</label>
                  <textarea rows={2} value={weeklyForm.networking_activity} onChange={(e) => setWeeklyForm({ ...weeklyForm, networking_activity: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Opportunities Explored</label>
                  <textarea rows={2} value={weeklyForm.opportunities_explored} onChange={(e) => setWeeklyForm({ ...weeklyForm, opportunities_explored: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Challenges</label>
                  <textarea rows={2} value={weeklyForm.challenges} onChange={(e) => setWeeklyForm({ ...weeklyForm, challenges: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Next Week&apos;s Priorities (one per line)</label>
                  <textarea rows={2} value={weeklyForm.nextWeekText} onChange={(e) => setWeeklyForm({ ...weeklyForm, nextWeekText: e.target.value })} className={inputClass} />
                </div>
              </div>

              {weeklyForm.ai_analysis && (
                <div className="p-4 rounded-xl bg-cyan-500/5 border border-cyan-500/20 text-xs whitespace-pre-wrap">
                  {weeklyForm.ai_analysis}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => analyzePeriod('weekly')} disabled={analyzing} className={btnSecondary}>
                  <Sparkles className="w-4 h-4 text-cyan-500" /> {analyzing ? 'Analyzing...' : 'AI Mentor Review Analysis'}
                </button>
                <button type="submit" className={btnPrimary}>Save Weekly Review</button>
              </div>
            </form>
          </GlassCard>
        </div>
      )}

      {tab === 'monthly' && (
        <div className="space-y-5">
          {monthAgg && (
            <GlassCard className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-medium">Month:</span>
                <input type="month" value={monthKey} onChange={(e) => setMonthKey(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1" />
              </div>
              <div className="flex flex-wrap gap-4 font-mono">
                <span>Study: {monthAgg.learningHours}h</span>
                <span>Tasks: {monthAgg.tasksCompleted}</span>
                <span>Projects: {monthAgg.projectsCount}</span>
                <span>Workshops: {monthAgg.workshopsCompleted} ({monthAgg.workshopAttendance} att.)</span>
                <span>Applications: {monthAgg.applicationsCount}</span>
              </div>
            </GlassCard>
          )}

          <GlassCard className="p-6">
            <form onSubmit={saveMonthly} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Monthly Performance Summary</label>
                  <textarea rows={2} value={monthlyForm.performance_summary} onChange={(e) => setMonthlyForm({ ...monthlyForm, performance_summary: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Skill Improvement</label>
                  <textarea rows={2} value={monthlyForm.skill_improvement} onChange={(e) => setMonthlyForm({ ...monthlyForm, skill_improvement: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Learning Progress</label>
                  <textarea rows={2} value={monthlyForm.learning_progress} onChange={(e) => setMonthlyForm({ ...monthlyForm, learning_progress: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Project Milestones</label>
                  <textarea rows={2} value={monthlyForm.project_milestones} onChange={(e) => setMonthlyForm({ ...monthlyForm, project_milestones: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Hackathon Activity</label>
                  <textarea rows={2} value={monthlyForm.hackathon_activity} onChange={(e) => setMonthlyForm({ ...monthlyForm, hackathon_activity: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Workshop Activity</label>
                  <textarea rows={2} value={monthlyForm.workshop_activity} onChange={(e) => setMonthlyForm({ ...monthlyForm, workshop_activity: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Networking Progress</label>
                  <textarea rows={2} value={monthlyForm.networking_progress} onChange={(e) => setMonthlyForm({ ...monthlyForm, networking_progress: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Career Progress</label>
                  <textarea rows={2} value={monthlyForm.career_progress} onChange={(e) => setMonthlyForm({ ...monthlyForm, career_progress: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Areas Requiring Improvement</label>
                  <textarea rows={2} value={monthlyForm.areas_to_improve} onChange={(e) => setMonthlyForm({ ...monthlyForm, areas_to_improve: e.target.value })} className={inputClass} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Next Month Objectives (one per line)</label>
                  <textarea rows={2} value={monthlyForm.nextMonthText} onChange={(e) => setMonthlyForm({ ...monthlyForm, nextMonthText: e.target.value })} className={inputClass} />
                </div>
              </div>

              {monthlyForm.ai_analysis && (
                <div className="p-4 rounded-xl bg-cyan-500/5 border border-cyan-500/20 text-xs whitespace-pre-wrap">
                  {monthlyForm.ai_analysis}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => analyzePeriod('monthly')} disabled={analyzing} className={btnSecondary}>
                  <Sparkles className="w-4 h-4 text-cyan-500" /> {analyzing ? 'Analyzing...' : 'AI Mentor Analysis'}
                </button>
                <button type="submit" className={btnPrimary}>Save Monthly Review</button>
              </div>
            </form>
          </GlassCard>
        </div>
      )}
    </div>
  );
}
