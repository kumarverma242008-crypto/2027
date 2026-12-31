import React, { useState, useEffect, useCallback } from 'react';
import {
  Cpu,
  Plus,
  Edit3,
  Trash2,
  CheckSquare,
  Square,
  Sparkles,
  Wrench,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../lib/api';
import { ECE_MODULES } from '../data/curriculum';
import type { SkillItem } from '../types/nexus';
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

export function EceLabPage() {
  const [activeModule, setActiveModule] = useState<string>(ECE_MODULES[0].key);
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [skillModalOpen, setSkillModalOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<SkillItem | null>(null);
  const [form, setForm] = useState({
    module: ECE_MODULES[0].key,
    name: '',
    level: 'beginner' as SkillItem['level'],
    current_proficiency: 0,
    target_proficiency: 85,
    is_preexisting: false,
    revision_status: 'not_started' as SkillItem['revision_status'],
    gap_notes: '',
    exercisesText: '',
    miniProjectsText: '',
    resourcesText: '',
    is_public: false,
  });

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [selectedImportNames, setSelectedImportNames] = useState<Record<string, { checked: boolean; preexisting: boolean; proficiency: number }>>({});

  const loadSkills = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ skills: SkillItem[] }>('/api/learning/skills?domain=ece');
      setSkills(res.skills);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSkills();
  }, [loadSkills]);

  const openNewSkill = (mod = activeModule) => {
    setEditingSkill(null);
    setForm({
      module: mod,
      name: '',
      level: 'beginner',
      current_proficiency: 0,
      target_proficiency: 85,
      is_preexisting: false,
      revision_status: 'not_started',
      gap_notes: '',
      exercisesText: '',
      miniProjectsText: '',
      resourcesText: '',
      is_public: false,
    });
    setSkillModalOpen(true);
  };

  const openEditSkill = (s: SkillItem) => {
    setEditingSkill(s);
    setForm({
      module: s.module,
      name: s.name,
      level: s.level,
      current_proficiency: s.current_proficiency,
      target_proficiency: s.target_proficiency,
      is_preexisting: s.is_preexisting,
      revision_status: s.revision_status,
      gap_notes: s.gap_notes,
      exercisesText: s.exercises.map((ex) => `${ex.completed ? '[x] ' : ''}${ex.title}`).join('\n'),
      miniProjectsText: s.mini_projects.join('\n'),
      resourcesText: s.resources.map((r) => `${r.label}|${r.url}`).join('\n'),
      is_public: s.is_public,
    });
    setSkillModalOpen(true);
  };

  const saveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    const exercises = form.exercisesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => ({
        completed: line.startsWith('[x]') || line.startsWith('[X]'),
        title: line.replace(/^\[[xX\s]\]\s*/, ''),
      }));
    const mini_projects = form.miniProjectsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const resources = form.resourcesText
      .split('\n')
      .map((line) => {
        const [label, url] = line.split('|').map((s) => s.trim());
        return label ? { label, url: url || '' } : null;
      })
      .filter(Boolean);

    const payload = {
      domain: 'ece',
      module: form.module,
      name: form.name.trim(),
      level: form.level,
      current_proficiency: Number(form.current_proficiency),
      target_proficiency: Number(form.target_proficiency),
      is_preexisting: form.is_preexisting,
      revision_status: form.revision_status,
      gap_notes: form.gap_notes,
      exercises,
      mini_projects,
      resources,
      is_public: form.is_public,
    };

    if (editingSkill) {
      await api.patch(`/api/learning/skills/${editingSkill.id}`, payload);
    } else {
      await api.post('/api/learning/skills', payload);
    }
    setSkillModalOpen(false);
    loadSkills();
  };

  const toggleExercise = async (skill: SkillItem, index: number) => {
    const updated = skill.exercises.map((ex, i) => (i === index ? { ...ex, completed: !ex.completed } : ex));
    await api.patch(`/api/learning/skills/${skill.id}`, { exercises: updated });
    loadSkills();
  };

  const quickPractice = async (skill: SkillItem) => {
    await api.post('/api/learning/logs', {
      skill_id: skill.id,
      domain: 'ece',
      topic: `${skill.module}: ${skill.name}`,
      duration_minutes: 45,
      confidence_rating: 4,
      notes: 'Practised from AI + ECE Integration Lab',
    });
    loadSkills();
  };

  const deleteSkill = async (id: string) => {
    await api.delete(`/api/learning/skills/${id}`);
    loadSkills();
  };

  const currentModMeta = ECE_MODULES.find((m) => m.key === activeModule) || ECE_MODULES[0];
  const openImportDrawer = () => {
    const existingNames = new Set(
      skills.filter((s) => s.module === activeModule).map((s) => s.name.toLowerCase())
    );
    const initial: Record<string, { checked: boolean; preexisting: boolean; proficiency: number }> = {};
    for (const sk of currentModMeta.skills) {
      initial[sk.name] = {
        checked: !existingNames.has(sk.name.toLowerCase()),
        preexisting: false,
        proficiency: 0,
      };
    }
    setSelectedImportNames(initial);
    setImportModalOpen(true);
  };

  const submitImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = currentModMeta.skills
      .filter((sk) => selectedImportNames[sk.name]?.checked)
      .map((sk) => {
        const cfg = selectedImportNames[sk.name];
        const prof = cfg?.proficiency ?? 0;
        return {
          domain: 'ece' as const,
          module: activeModule,
          name: sk.name,
          level: prof >= 70 ? ('advanced' as const) : prof >= 35 ? ('intermediate' as const) : ('beginner' as const),
          current_proficiency: prof,
          is_preexisting: Boolean(cfg?.preexisting),
          mini_projects: sk.miniProjects,
        };
      });

    if (items.length > 0) {
      await api.post('/api/learning/skills/bulk-curriculum', { items });
      loadSkills();
    }
    setImportModalOpen(false);
  };

  const moduleSkills = skills.filter((s) => s.module === activeModule);
  const gapCount = skills.filter((s) => s.gap_notes || s.current_proficiency < 40).length;

  return (
    <div className="space-y-6">
      <PageHeader
        badge="AI + ECE Integration Lab"
        title="Semiconductors, Embedded Edge AI & PCB Engineering"
        subtitle="Bridge Electronics & Communication Engineering with AI. Record preexisting knowledge honestly, identify technical gaps, and track mini-projects across all 5 modules."
        actions={
          <>
            <button type="button" onClick={openImportDrawer} className={btnSecondary}>
              <Sparkles className="w-4 h-4 text-cyan-500" /> Import &amp; Assess {activeModule}
            </button>
            <button type="button" onClick={() => openNewSkill()} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Add Custom Skill
            </button>
          </>
        }
      />

      {/* Module Selector Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {ECE_MODULES.map((m) => {
          const count = skills.filter((s) => s.module === m.key).length;
          const active = activeModule === m.key;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => setActiveModule(m.key)}
              className={`p-3.5 rounded-2xl border text-left transition-all ${
                active
                  ? 'glass-panel border-cyan-500/40 bg-cyan-500/10'
                  : 'border-slate-200 dark:border-slate-800 bg-white/40 dark:bg-slate-900/40 hover:border-slate-400 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">{m.title}</span>
                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {count}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">{m.description}</p>
            </button>
          );
        })}
      </div>

      {/* Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-100/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs">
        <div className="flex items-center gap-4">
          <span>
            Total ECE Skills: <strong className="font-mono">{skills.length}</strong>
          </span>
          <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5" />
            Gaps / Under 40%: <strong className="font-mono">{gapCount}</strong>
          </span>
        </div>
        <span className="text-slate-500">
          Preexisting skills can be added with your true proficiency rather than starting from 0%.
        </span>
      </div>

      {/* Skills Grid */}
      {!loading && moduleSkills.length === 0 ? (
        <EmptyState
          icon={Cpu}
          title={`No skills added yet in ${currentModMeta.title}`}
          description="Import the structured module topics and set your true preexisting proficiency, or add a custom skill."
          action={
            <button type="button" onClick={openImportDrawer} className={btnPrimary}>
              <Sparkles className="w-4 h-4" /> Assess &amp; Import {currentModMeta.key} Topics
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {moduleSkills.map((sk) => (
            <GlassCard key={sk.id} className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1.5">
                    <Badge variant="cyan">{sk.level}</Badge>
                    {sk.is_preexisting && <Badge variant="emerald">Previously Learned</Badge>}
                    <Badge
                      variant={
                        sk.revision_status === 'mastered'
                          ? 'emerald'
                          : sk.revision_status === 'needs_revision'
                          ? 'amber'
                          : 'slate'
                      }
                    >
                      {sk.revision_status.replace('_', ' ')}
                    </Badge>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">{sk.name}</h3>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => quickPractice(sk)}
                    title="Log 45m practice session"
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/20 inline-flex items-center gap-1"
                  >
                    <Clock className="w-3.5 h-3.5" /> +45m
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditSkill(sk)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-cyan-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSkill(sk.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-500">
                    Current vs Target ({sk.practice_count} practice sessions)
                  </span>
                  <span className="font-mono font-semibold">
                    {sk.current_proficiency}% / {sk.target_proficiency}%
                  </span>
                </div>
                <ProgressBar value={sk.current_proficiency} />
              </div>

              {sk.gap_notes && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-200">
                  <strong>Gap Identified:</strong> {sk.gap_notes}
                </div>
              )}

              {sk.exercises.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Practical Exercises
                  </div>
                  {sk.exercises.map((ex, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => toggleExercise(sk, i)}
                      className="w-full flex items-center gap-2 text-xs text-left py-0.5 hover:text-cyan-500"
                    >
                      {ex.completed ? (
                        <CheckSquare className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className={ex.completed ? 'line-through text-slate-400' : ''}>{ex.title}</span>
                    </button>
                  ))}
                </div>
              )}

              {sk.mini_projects.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1 mb-1">
                    <Wrench className="w-3 h-3" /> Mini-Project Ideas
                  </div>
                  <ul className="text-xs text-slate-600 dark:text-slate-400 list-disc list-inside space-y-0.5">
                    {sk.mini_projects.map((mp, idx) => (
                      <li key={idx}>{mp}</li>
                    ))}
                  </ul>
                </div>
              )}
            </GlassCard>
          ))}
        </div>
      )}

      {/* Add / Edit Skill Modal */}
      <Modal
        open={skillModalOpen}
        onClose={() => setSkillModalOpen(false)}
        title={editingSkill ? 'Update ECE Skill' : 'Add ECE / EDA Skill'}
      >
        <form onSubmit={saveSkill} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Module</label>
              <select
                value={form.module}
                onChange={(e) => setForm({ ...form, module: e.target.value })}
                className={inputClass}
              >
                {ECE_MODULES.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Skill Name</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., SystemVerilog Verification"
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
              <label className="text-xs font-medium">Current ({form.current_proficiency}%)</label>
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
              <label className="text-xs font-medium">Target ({form.target_proficiency}%)</label>
              <input
                type="range"
                min={10}
                max={100}
                value={form.target_proficiency}
                onChange={(e) => setForm({ ...form, target_proficiency: Number(e.target.value) })}
                className="w-full accent-blue-500 mt-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Revision Status</label>
              <select
                value={form.revision_status}
                onChange={(e) => setForm({ ...form, revision_status: e.target.value as any })}
                className={inputClass}
              >
                <option value="not_started">Not Started</option>
                <option value="needs_revision">Needs Revision</option>
                <option value="revised">Revised</option>
                <option value="mastered">Mastered</option>
              </select>
            </div>
            <div className="flex flex-col justify-end gap-2 pb-1">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_preexisting}
                  onChange={(e) => setForm({ ...form, is_preexisting: e.target.checked })}
                  className="accent-cyan-500"
                />
                Previously Learned Skill
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_public}
                  onChange={(e) => setForm({ ...form, is_public: e.target.checked })}
                  className="accent-cyan-500"
                />
                Display on Public Profile
              </label>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Identified Gaps / Weaknesses</label>
            <input
              value={form.gap_notes}
              onChange={(e) => setForm({ ...form, gap_notes: e.target.value })}
              placeholder="What specific concept or tool step needs reinforcement?"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Practical Exercises (one per line)</label>
              <textarea
                rows={3}
                value={form.exercisesText}
                onChange={(e) => setForm({ ...form, exercisesText: e.target.value })}
                placeholder="[x] Simulate 4-bit adder&#10;Write assertions for FSM"
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Mini-Projects (one per line)</label>
              <textarea
                rows={3}
                value={form.miniProjectsText}
                onChange={(e) => setForm({ ...form, miniProjectsText: e.target.value })}
                placeholder="ESP32 anomaly detector"
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSkillModalOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editingSkill ? 'Update Skill' : 'Save Skill'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bulk Curriculum Import & Proficiency Assessment Modal */}
      <Modal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        title={`Assess & Import ${currentModMeta.title}`}
        subtitle="Select topics to track and set any preexisting proficiency honestly."
      >
        <form onSubmit={submitImport} className="space-y-3">
          <div className="space-y-2 max-h-[48vh] overflow-y-auto pr-1">
            {currentModMeta.skills.map((sk) => {
              const cfg = selectedImportNames[sk.name] || { checked: false, preexisting: false, proficiency: 0 };
              return (
                <div
                  key={sk.name}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfg.checked}
                      onChange={(e) =>
                        setSelectedImportNames({
                          ...selectedImportNames,
                          [sk.name]: { ...cfg, checked: e.target.checked },
                        })
                      }
                      className="accent-cyan-500"
                    />
                    <span>{sk.name}</span>
                  </label>
                  {cfg.checked && (
                    <div className="flex items-center gap-3 text-xs">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cfg.preexisting}
                          onChange={(e) =>
                            setSelectedImportNames({
                              ...selectedImportNames,
                              [sk.name]: {
                                ...cfg,
                                preexisting: e.target.checked,
                                proficiency: e.target.checked && cfg.proficiency === 0 ? 50 : cfg.proficiency,
                              },
                            })
                          }
                          className="accent-emerald-500"
                        />
                        Preexisting
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={cfg.proficiency}
                          onChange={(e) =>
                            setSelectedImportNames({
                              ...selectedImportNames,
                              [sk.name]: { ...cfg, proficiency: Number(e.target.value) },
                            })
                          }
                          className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1 text-xs font-mono"
                        />
                        <span>%</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setImportModalOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Import Selected Topics
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
