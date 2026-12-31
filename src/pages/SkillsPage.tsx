import React, { useState, useEffect, useCallback } from 'react';
import { Sparkles, Plus, Clock, Edit3, Trash2, TrendingUp } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { api } from '../lib/api';
import { PERSONAL_SKILL_AREAS } from '../data/curriculum';
import type { SkillItem, LearningLogItem } from '../types/nexus';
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

export function SkillsPage() {
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [logs, setLogs] = useState<LearningLogItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SkillItem | null>(null);
  const [form, setForm] = useState({
    module: 'Communication & Presence',
    name: '',
    level: 'beginner' as SkillItem['level'],
    current_proficiency: 30,
    target_proficiency: 85,
    weekly_target_sessions: 3,
    self_evaluation: '',
    feedback_notes: '',
  });

  const [practiceSkill, setPracticeSkill] = useState<SkillItem | null>(null);
  const [practiceForm, setPracticeForm] = useState({
    duration_minutes: 25,
    confidence_rating: 4,
    notes: '',
  });

  const load = useCallback(async () => {
    const [sRes, lRes] = await Promise.all([
      api.get<{ skills: SkillItem[] }>('/api/learning/skills?domain=personal'),
      api.get<{ logs: LearningLogItem[] }>('/api/learning/logs'),
    ]);
    setSkills(sRes.skills);
    setLogs(lRes.logs.filter((l) => l.domain === 'personal'));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const initializeAll11 = async () => {
    await api.post('/api/learning/skills/bulk-curriculum', {
      items: PERSONAL_SKILL_AREAS.map((a) => ({
        domain: 'personal' as const,
        module: a.module,
        name: a.name,
        level: 'beginner' as const,
        current_proficiency: 0,
        is_preexisting: false,
      })),
    });
    load();
  };

  const openEdit = (s: SkillItem) => {
    setEditing(s);
    setForm({
      module: s.module,
      name: s.name,
      level: s.level,
      current_proficiency: s.current_proficiency,
      target_proficiency: s.target_proficiency,
      weekly_target_sessions: s.weekly_target_sessions,
      self_evaluation: s.self_evaluation,
      feedback_notes: s.feedback_notes,
    });
    setModalOpen(true);
  };

  const saveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { ...form, domain: 'personal' };
    if (editing) {
      await api.patch(`/api/learning/skills/${editing.id}`, payload);
    } else {
      await api.post('/api/learning/skills', payload);
    }
    setModalOpen(false);
    load();
  };

  const submitPractice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!practiceSkill) return;
    await api.post('/api/learning/logs', {
      skill_id: practiceSkill.id,
      domain: 'personal',
      topic: `Personal Skill: ${practiceSkill.name}`,
      duration_minutes: Number(practiceForm.duration_minutes),
      confidence_rating: Number(practiceForm.confidence_rating),
      notes: practiceForm.notes,
    });
    setPracticeSkill(null);
    setPracticeForm({ duration_minutes: 25, confidence_rating: 4, notes: '' });
    load();
  };

  const removeSkill = async (id: string) => {
    await api.delete(`/api/learning/skills/${id}`);
    load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Personal Skills Development"
        title="Communication, Leadership & Problem-Solving"
        subtitle="Build confidence across professional English, public speaking, leadership, logical thinking, coding confidence, and interview readiness through daily practice."
        actions={
          <>
            {skills.length < 11 && (
              <button type="button" onClick={initializeAll11} className={btnSecondary}>
                <Sparkles className="w-4 h-4 text-cyan-500" /> Load 11 Core Skill Areas
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setForm({
                  module: 'Communication & Presence',
                  name: '',
                  level: 'beginner',
                  current_proficiency: 25,
                  target_proficiency: 85,
                  weekly_target_sessions: 3,
                  self_evaluation: '',
                  feedback_notes: '',
                });
                setModalOpen(true);
              }}
              className={btnPrimary}
            >
              <Plus className="w-4 h-4" /> Add Skill Area
            </button>
          </>
        }
      />

      {skills.length > 0 && (
        <GlassCard className="p-5">
          <div className="flex items-center gap-2 text-sm font-semibold mb-4">
            <TrendingUp className="w-4 h-4 text-cyan-500" /> Current Proficiency Overview
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={skills.map((s) => ({ name: s.name.split(' ')[0], proficiency: s.current_proficiency, sessions: s.practice_count }))}>
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '12px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="proficiency" fill="#22d3ee" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </GlassCard>
      )}

      {skills.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No personal development skills tracked yet"
          description="Load the 11 core personal growth areas (Communication, Public Speaking, Leadership, Interview Prep, etc.) or add your own."
          action={
            <button type="button" onClick={initializeAll11} className={btnPrimary}>
              <Sparkles className="w-4 h-4" /> Initialize 11 Skill Areas
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {skills.map((s) => (
            <GlassCard key={s.id} className="p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Badge variant="violet">{s.module}</Badge>
                    <h3 className="text-base font-semibold mt-2">{s.name}</h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Level: {s.level} · Target: {s.weekly_target_sessions} sessions/wk
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(s)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-cyan-500"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSkill(s.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500">{s.practice_count} practice sessions logged</span>
                    <span className="font-mono font-semibold">{s.current_proficiency}%</span>
                  </div>
                  <ProgressBar value={s.current_proficiency} colorClass="from-violet-500 to-cyan-500" />
                </div>

                {s.self_evaluation && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-3">
                    <strong>Self-Eval:</strong> {s.self_evaluation}
                  </p>
                )}
                {s.feedback_notes && (
                  <p className="text-xs text-slate-500 mt-1">
                    <strong>Feedback:</strong> {s.feedback_notes}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setPracticeSkill(s)}
                className={`${btnSecondary} w-full text-xs py-1.5`}
              >
                <Clock className="w-3.5 h-3.5 text-cyan-500" /> Log Daily Practice
              </button>
            </GlassCard>
          ))}
        </div>
      )}

      {logs.length > 0 && (
        <GlassCard className="p-5">
          <h3 className="text-sm font-semibold mb-3">Recent Personal Practice History</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {logs.slice(0, 8).map((l) => (
              <div key={l.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                <div className="flex justify-between font-medium">
                  <span>{l.topic}</span>
                  <span className="font-mono text-slate-500">{l.logged_at}</span>
                </div>
                <div className="text-slate-500 mt-1">
                  {l.duration_minutes} min · Confidence {l.confidence_rating}/5
                </div>
                {l.notes && <p className="mt-1 text-slate-600 dark:text-slate-400">{l.notes}</p>}
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Skill Area' : 'Add Personal Skill'}>
        <form onSubmit={saveSkill} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Group</label>
              <input
                value={form.module}
                onChange={(e) => setForm({ ...form, module: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Skill Name</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Level</label>
              <select
                value={form.level}
                onChange={(e) => setForm({ ...form, level: e.target.value as any })}
                className={inputClass}
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Proficiency ({form.current_proficiency}%)</label>
              <input
                type="range"
                min={0}
                max={100}
                value={form.current_proficiency}
                onChange={(e) => setForm({ ...form, current_proficiency: Number(e.target.value) })}
                className="w-full accent-cyan-500 mt-2"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Weekly Target Sessions</label>
              <input
                type="number"
                min={0}
                max={14}
                value={form.weekly_target_sessions}
                onChange={(e) => setForm({ ...form, weekly_target_sessions: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Self-Evaluation</label>
            <textarea
              rows={2}
              value={form.self_evaluation}
              onChange={(e) => setForm({ ...form, self_evaluation: e.target.value })}
              className={inputClass}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Feedback Notes</label>
            <textarea
              rows={2}
              value={form.feedback_notes}
              onChange={(e) => setForm({ ...form, feedback_notes: e.target.value })}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Save Skill
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(practiceSkill)}
        onClose={() => setPracticeSkill(null)}
        title={`Log Practice: ${practiceSkill?.name || ''}`}
      >
        <form onSubmit={submitPractice} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Minutes Practised</label>
              <input
                type="number"
                min={5}
                max={300}
                value={practiceForm.duration_minutes}
                onChange={(e) => setPracticeForm({ ...practiceForm, duration_minutes: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Confidence (1–5)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={practiceForm.confidence_rating}
                onChange={(e) => setPracticeForm({ ...practiceForm, confidence_rating: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">What did you practise &amp; observe?</label>
            <textarea
              rows={3}
              value={practiceForm.notes}
              onChange={(e) => setPracticeForm({ ...practiceForm, notes: e.target.value })}
              placeholder="e.g., Delivered a 5-minute mock technical explanation without filler words"
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPracticeSkill(null)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Log Session
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
