import React, { useState, useEffect, useCallback } from 'react';
import {
  Target,
  Plus,
  Edit3,
  Trash2,
  CheckSquare,
  Square,
  CheckCircle2,
  Circle,
  ListTodo,
} from 'lucide-react';
import { api } from '../lib/api';
import type { GoalItem, TaskItem } from '../types/nexus';
import {
  GlassCard,
  PageHeader,
  Badge,
  ProgressBar,
  EmptyState,
  Modal,
  inputClass,
  btnPrimary,
  btnSecondary,
} from '../components/ui/Primitives';

const GOAL_CATEGORIES = [
  'Technical Learning',
  'AI Development',
  'ECE Skills',
  'Projects',
  'Hackathons',
  'Workshops',
  'Networking',
  'Career',
  'Personal Development',
];

const TIMEFRAMES: { key: GoalItem['timeframe']; label: string }[] = [
  { key: 'long_term', label: 'Long-Term' },
  { key: 'annual', label: 'Annual (2027)' },
  { key: 'quarterly', label: 'Quarterly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'weekly', label: 'Weekly' },
];

export function GoalsPage() {
  const [tab, setTab] = useState<'goals' | 'tasks'>('goals');
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [catFilter, setCatFilter] = useState('All');

  const [goalModal, setGoalModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalItem | null>(null);
  const [goalForm, setGoalForm] = useState({
    title: '',
    description: '',
    category: GOAL_CATEGORIES[0],
    timeframe: 'quarterly' as GoalItem['timeframe'],
    target_date: '',
    progress: 0,
    status: 'active' as GoalItem['status'],
    is_flexible: true,
    milestonesText: '',
  });

  const [taskTitle, setTaskTitle] = useState('');
  const [taskCategory, setTaskCategory] = useState('Technical Learning');
  const [taskPriority, setTaskPriority] = useState<TaskItem['priority']>('medium');
  const [taskToday, setTaskToday] = useState(true);

  const load = useCallback(async () => {
    const [gRes, tRes] = await Promise.all([
      api.get<{ goals: GoalItem[] }>('/api/workspace/goals'),
      api.get<{ tasks: TaskItem[] }>('/api/workspace/tasks'),
    ]);
    setGoals(gRes.goals);
    setTasks(tRes.tasks);
  }, []);

  useEffect(() => {
    load();
    const onUpdated = () => void load();
    window.addEventListener('nexus:data-updated', onUpdated);
    return () => window.removeEventListener('nexus:data-updated', onUpdated);
  }, [load]);

  const openNewGoal = () => {
    setEditingGoal(null);
    setGoalForm({
      title: '',
      description: '',
      category: GOAL_CATEGORIES[0],
      timeframe: 'quarterly',
      target_date: '',
      progress: 0,
      status: 'active',
      is_flexible: true,
      milestonesText: '',
    });
    setGoalModal(true);
  };

  const openEditGoal = (g: GoalItem) => {
    setEditingGoal(g);
    setGoalForm({
      title: g.title,
      description: g.description,
      category: g.category,
      timeframe: g.timeframe,
      target_date: g.target_date || '',
      progress: g.progress,
      status: g.status,
      is_flexible: g.is_flexible,
      milestonesText: g.milestones.map((m) => `${m.completed ? '[x] ' : ''}${m.title}`).join('\n'),
    });
    setGoalModal(true);
  };

  const saveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const milestones = goalForm.milestonesText
      .split('\n')
      .map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return null;
        const completed = trimmed.startsWith('[x]') || trimmed.startsWith('[X]');
        return {
          id: `gm-${i}-${Date.now()}`,
          title: trimmed.replace(/^\[[xX\s]\]\s*/, ''),
          completed,
        };
      })
      .filter(Boolean);

    const payload = {
      title: goalForm.title.trim(),
      description: goalForm.description,
      category: goalForm.category,
      timeframe: goalForm.timeframe,
      target_date: goalForm.target_date || null,
      progress: Number(goalForm.progress),
      status: goalForm.status,
      is_flexible: goalForm.is_flexible,
      milestones,
    };

    if (editingGoal) {
      await api.patch(`/api/workspace/goals/${editingGoal.id}`, payload);
    } else {
      await api.post('/api/workspace/goals', payload);
    }
    setGoalModal(false);
    load();
  };

  const toggleGoalMilestone = async (g: GoalItem, mId: string) => {
    const next = g.milestones.map((m) => (m.id === mId ? { ...m, completed: !m.completed } : m));
    await api.patch(`/api/workspace/goals/${g.id}`, { milestones: next });
    load();
  };

  const deleteGoal = async (id: string) => {
    await api.delete(`/api/workspace/goals/${id}`);
    load();
  };

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    await api.post('/api/workspace/tasks', {
      title: taskTitle.trim(),
      category: taskCategory,
      priority: taskPriority,
      scheduled_for_today: taskToday,
    });
    setTaskTitle('');
    load();
  };

  const toggleTask = async (t: TaskItem) => {
    await api.patch(`/api/workspace/tasks/${t.id}`, { completed: !t.completed });
    load();
  };

  const deleteTask = async (id: string) => {
    await api.delete(`/api/workspace/tasks/${id}`);
    load();
  };

  const filteredGoals = catFilter === 'All' ? goals : goals.filter((g) => g.category === catFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Goal & Milestone Management"
        title="Flexible Goals & Daily Execution"
        subtitle="Set adaptable long-term, annual, quarterly, monthly, and weekly goals that evolve cleanly with college schedules and real-world opportunities."
        actions={
          <button type="button" onClick={openNewGoal} className={btnPrimary}>
            <Plus className="w-4 h-4" /> New Goal
          </button>
        }
      />

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('goals')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border ${
            tab === 'goals'
              ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-600 dark:text-cyan-300'
              : 'border-slate-200 dark:border-slate-800 text-slate-500'
          }`}
        >
          <Target className="w-4 h-4" /> Goals &amp; Milestones ({goals.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('tasks')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border ${
            tab === 'tasks'
              ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-600 dark:text-cyan-300'
              : 'border-slate-200 dark:border-slate-800 text-slate-500'
          }`}
        >
          <ListTodo className="w-4 h-4" /> Daily Task Board ({tasks.length})
        </button>
      </div>

      {tab === 'goals' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-1.5">
            {['All', ...GOAL_CATEGORIES].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`px-3 py-1 rounded-lg text-xs font-medium border ${
                  catFilter === c
                    ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          {filteredGoals.length === 0 ? (
            <EmptyState
              icon={Target}
              title="No goals in this view yet"
              description="Define flexible milestones across AI, ECE, projects, hackathons, workshops, or career preparation."
              action={
                <button type="button" onClick={openNewGoal} className={btnPrimary}>
                  <Plus className="w-4 h-4" /> Create First Goal
                </button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredGoals.map((g) => (
                <GlassCard key={g.id} className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                        <Badge variant="cyan">{g.category}</Badge>
                        <Badge variant="blue">{TIMEFRAMES.find((t) => t.key === g.timeframe)?.label || g.timeframe}</Badge>
                        {g.is_flexible && <Badge variant="emerald">Flexible</Badge>}
                      </div>
                      <h3 className="text-base font-semibold">{g.title}</h3>
                      {g.description && <p className="text-xs text-slate-500 mt-1">{g.description}</p>}
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => openEditGoal(g)} className="p-1.5 text-slate-500 hover:text-cyan-500">
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => deleteGoal(g.id)} className="p-1.5 text-slate-500 hover:text-rose-500">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="capitalize text-slate-500">
                        {g.status}
                        {g.target_date && ` · Target: ${g.target_date}`}
                      </span>
                      <span className="font-mono font-semibold">{g.progress}%</span>
                    </div>
                    <ProgressBar value={g.progress} />
                  </div>

                  {g.milestones.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                      {g.milestones.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleGoalMilestone(g, m.id)}
                          className="w-full flex items-center gap-2 text-xs text-left py-0.5 hover:text-cyan-500"
                        >
                          {m.completed ? (
                            <CheckSquare className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span className={m.completed ? 'line-through text-slate-400' : ''}>{m.title}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </GlassCard>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="space-y-5">
          <GlassCard className="p-5">
            <form onSubmit={addTask} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <input
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Add a concrete daily or weekly task..."
                className={`${inputClass} md:col-span-5`}
              />
              <select value={taskCategory} onChange={(e) => setTaskCategory(e.target.value)} className={`${inputClass} md:col-span-3`}>
                {GOAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as any)} className={`${inputClass} md:col-span-2`}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
              <div className="md:col-span-2 flex items-center justify-between gap-2">
                <label className="flex items-center gap-1 text-xs cursor-pointer">
                  <input type="checkbox" checked={taskToday} onChange={(e) => setTaskToday(e.target.checked)} className="accent-cyan-500" />
                  Today
                </label>
                <button type="submit" className={btnPrimary}>Add</button>
              </div>
            </form>
          </GlassCard>

          <GlassCard className="p-5 space-y-2">
            {tasks.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No tasks created yet.</p>
            ) : (
              tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800"
                >
                  <button type="button" onClick={() => toggleTask(t)} className="flex items-center gap-3 text-left flex-1">
                    {t.completed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div>
                      <div className={`text-sm font-medium ${t.completed ? 'line-through text-slate-400' : ''}`}>
                        {t.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {t.category} · Priority: {t.priority} {t.scheduled_for_today ? '· Scheduled Today' : ''}
                      </div>
                    </div>
                  </button>
                  <button type="button" onClick={() => deleteTask(t.id)} className="p-1.5 text-slate-400 hover:text-rose-500">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </GlassCard>
        </div>
      )}

      <Modal open={goalModal} onClose={() => setGoalModal(false)} title={editingGoal ? 'Edit Goal' : 'Create Flexible Goal'}>
        <form onSubmit={saveGoal} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Goal Title</label>
            <input required value={goalForm.title} onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })} className={inputClass} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Category</label>
              <select value={goalForm.category} onChange={(e) => setGoalForm({ ...goalForm, category: e.target.value })} className={inputClass}>
                {GOAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Timeframe</label>
              <select value={goalForm.timeframe} onChange={(e) => setGoalForm({ ...goalForm, timeframe: e.target.value as any })} className={inputClass}>
                {TIMEFRAMES.map((t) => (
                  <option key={t.key} value={t.key}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Target Date (Optional)</label>
              <input type="date" value={goalForm.target_date} onChange={(e) => setGoalForm({ ...goalForm, target_date: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Progress ({goalForm.progress}%)</label>
              <input type="range" min={0} max={100} value={goalForm.progress} onChange={(e) => setGoalForm({ ...goalForm, progress: Number(e.target.value) })} className="w-full accent-cyan-500 mt-2" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Status</label>
              <select value={goalForm.status} onChange={(e) => setGoalForm({ ...goalForm, status: e.target.value as any })} className={inputClass}>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Milestones (one per line; prefix `[x] ` when completed)</label>
            <textarea rows={4} value={goalForm.milestonesText} onChange={(e) => setGoalForm({ ...goalForm, milestonesText: e.target.value })} className={inputClass} />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input type="checkbox" checked={goalForm.is_flexible} onChange={(e) => setGoalForm({ ...goalForm, is_flexible: e.target.checked })} className="accent-cyan-500" />
            Flexible target (adaptable to college schedule &amp; external availability)
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setGoalModal(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save Goal</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
