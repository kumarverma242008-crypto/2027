import React, { useState, useEffect, useCallback } from 'react';
import {
  FolderGit2,
  Plus,
  ExternalLink,
  Edit3,
  Trash2,
  CheckSquare,
  Square,
  Globe,
  Github,
  FileText,
  Sparkles,
} from 'lucide-react';
import { api } from '../lib/api';
import type { ProjectItem } from '../types/nexus';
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

const STAGES: { key: ProjectItem['stage']; label: string }[] = [
  { key: 'idea', label: 'Idea' },
  { key: 'research', label: 'Research' },
  { key: 'planning', label: 'Planning' },
  { key: 'development', label: 'Development' },
  { key: 'testing', label: 'Testing' },
  { key: 'prototype', label: 'Prototype' },
  { key: 'final_product', label: 'Final Product' },
  { key: 'published', label: 'Published' },
];

const PROJECT_TAGS = ['AI', 'Embedded Systems', 'VLSI', 'PCB', 'IoT', 'Software', 'Robotics', 'Interdisciplinary'];

export function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [tagFilter, setTagFilter] = useState<string>('All');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectItem | null>(null);
  const [milestoneInputs, setMilestoneInputs] = useState<Record<string, string>>({});
  const [portfolioPreviewOpen, setPortfolioPreviewOpen] = useState(false);

  const [form, setForm] = useState({
    title: '',
    problem_statement: '',
    category: 'Interdisciplinary',
    description: '',
    technologiesText: '',
    tags: ['AI'] as string[],
    ai_integration: '',
    ece_integration: '',
    teamMembersText: '',
    objectivesText: '',
    stage: 'idea' as ProjectItem['stage'],
    progress_pct: 10,
    github_url: '',
    demo_url: '',
    docs_url: '',
    mediaText: '',
    challenges: '',
    results: '',
    recognition: '',
    is_public: false,
  });

  const load = useCallback(async () => {
    const res = await api.get<{ projects: ProjectItem[] }>('/api/workspace/projects');
    setProjects(res.projects);
  }, []);

  useEffect(() => {
    load();
    const onUpdated = () => void load();
    window.addEventListener('nexus:data-updated', onUpdated);
    return () => window.removeEventListener('nexus:data-updated', onUpdated);
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setForm({
      title: '',
      problem_statement: '',
      category: 'Interdisciplinary',
      description: '',
      technologiesText: '',
      tags: ['AI'],
      ai_integration: '',
      ece_integration: '',
      teamMembersText: '',
      objectivesText: '',
      stage: 'idea',
      progress_pct: 10,
      github_url: '',
      demo_url: '',
      docs_url: '',
      mediaText: '',
      challenges: '',
      results: '',
      recognition: '',
      is_public: false,
    });
    setModalOpen(true);
  };

  const openEdit = (p: ProjectItem) => {
    setEditing(p);
    setForm({
      title: p.title,
      problem_statement: p.problem_statement,
      category: p.category,
      description: p.description,
      technologiesText: p.technologies.join(', '),
      tags: p.tags,
      ai_integration: p.ai_integration,
      ece_integration: p.ece_integration,
      teamMembersText: p.team_members.join(', '),
      objectivesText: p.objectives.join('\n'),
      stage: p.stage,
      progress_pct: p.progress_pct,
      github_url: p.github_url,
      demo_url: p.demo_url,
      docs_url: p.docs_url,
      mediaText: p.media.map((m) => `${m.type}|${m.url}|${m.caption || ''}`).join('\n'),
      challenges: p.challenges,
      results: p.results,
      recognition: p.recognition,
      is_public: p.is_public,
    });
    setModalOpen(true);
  };

  const saveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title: form.title.trim(),
      problem_statement: form.problem_statement,
      category: form.category,
      description: form.description,
      technologies: form.technologiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      tags: form.tags,
      ai_integration: form.ai_integration,
      ece_integration: form.ece_integration,
      team_members: form.teamMembersText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      objectives: form.objectivesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      stage: form.stage,
      progress_pct: Number(form.progress_pct),
      github_url: form.github_url,
      demo_url: form.demo_url,
      docs_url: form.docs_url,
      media: form.mediaText
        .split('\n')
        .map((line) => {
          const [type, url, caption] = line.split('|').map((s) => s.trim());
          return url ? { type: type || 'image', url, caption: caption || '' } : null;
        })
        .filter(Boolean),
      challenges: form.challenges,
      results: form.results,
      recognition: form.recognition,
      is_public: form.is_public,
    };

    if (editing) {
      await api.patch(`/api/workspace/projects/${editing.id}`, payload);
    } else {
      await api.post('/api/workspace/projects', payload);
    }
    setModalOpen(false);
    load();
  };

  const togglePublic = async (p: ProjectItem) => {
    await api.patch(`/api/workspace/projects/${p.id}`, { is_public: !p.is_public });
    load();
  };

  const addMilestone = async (projectId: string) => {
    const title = (milestoneInputs[projectId] || '').trim();
    if (!title) return;
    await api.post(`/api/workspace/projects/${projectId}/milestones`, { title });
    setMilestoneInputs({ ...milestoneInputs, [projectId]: '' });
    load();
  };

  const toggleMilestone = async (milestoneId: string, completed: boolean) => {
    await api.patch(`/api/workspace/milestones/${milestoneId}`, { completed: !completed });
    load();
  };

  const deleteProject = async (id: string) => {
    await api.delete(`/api/workspace/projects/${id}`);
    load();
  };

  const filtered = projects.filter((p) => {
    const matchTag = tagFilter === 'All' || p.tags.includes(tagFilter);
    const matchStage = stageFilter === 'all' || p.stage === stageFilter;
    return matchTag && matchStage;
  });

  const publicProjects = projects.filter((p) => p.is_public);

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Innovation & Project Lab"
        title="Real-World AI & Hardware Engineering Projects"
        subtitle="Manage projects from Idea to Published Product with AI + ECE integration notes, milestones, links, and one-click public portfolio publishing."
        actions={
          <>
            <button type="button" onClick={() => setPortfolioPreviewOpen(true)} className={btnSecondary}>
              <Globe className="w-4 h-4 text-cyan-500" /> Portfolio Generator ({publicProjects.length} Public)
            </button>
            <button type="button" onClick={openNew} className={btnPrimary}>
              <Plus className="w-4 h-4" /> New Project
            </button>
          </>
        }
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {['All', ...PROJECT_TAGS].map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setTagFilter(tag)}
              className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
                tagFilter === tag
                  ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-700 dark:text-cyan-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
        >
          <option value="all">All Stages</option>
          {STAGES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FolderGit2}
          title="No projects matching current filters"
          description="Create your first real-world project combining AI and/or Electronics & Communication Engineering."
          action={
            <button type="button" onClick={openNew} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Create Project
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((p) => (
            <GlassCard key={p.id} className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 mb-2">
                    <Badge variant="cyan">{STAGES.find((s) => s.key === p.stage)?.label || p.stage}</Badge>
                    {p.tags.map((t) => (
                      <Badge key={t} variant="slate">
                        {t}
                      </Badge>
                    ))}
                  </div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{p.title}</h3>
                  {p.problem_statement && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{p.problem_statement}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => togglePublic(p)}
                    title={p.is_public ? 'Published on Public Profile' : 'Private (Click to publish)'}
                    className={`px-2 py-1 rounded-lg text-xs font-medium border ${
                      p.is_public
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    {p.is_public ? 'Public' : 'Private'}
                  </button>
                  <button type="button" onClick={() => openEdit(p)} className="p-1.5 text-slate-500 hover:text-cyan-500">
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteProject(p.id)}
                    className="p-1.5 text-slate-500 hover:text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-500">Completion Progress</span>
                  <span className="font-mono font-semibold">{p.progress_pct}%</span>
                </div>
                <ProgressBar value={p.progress_pct} />
              </div>

              {(p.ai_integration || p.ece_integration) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {p.ai_integration && (
                    <div className="p-2.5 rounded-xl bg-cyan-500/5 border border-cyan-500/15">
                      <div className="font-semibold text-cyan-600 dark:text-cyan-400">AI Integration</div>
                      <p className="text-slate-600 dark:text-slate-400 mt-0.5">{p.ai_integration}</p>
                    </div>
                  )}
                  {p.ece_integration && (
                    <div className="p-2.5 rounded-xl bg-blue-500/5 border border-blue-500/15">
                      <div className="font-semibold text-blue-600 dark:text-blue-400">ECE Integration</div>
                      <p className="text-slate-600 dark:text-slate-400 mt-0.5">{p.ece_integration}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Milestones */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Milestones</div>
                {p.milestones.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMilestone(m.id, m.completed)}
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
                <div className="flex gap-2 mt-1">
                  <input
                    value={milestoneInputs[p.id] || ''}
                    onChange={(e) => setMilestoneInputs({ ...milestoneInputs, [p.id]: e.target.value })}
                    placeholder="Add milestone..."
                    className={`${inputClass} py-1.5 text-xs`}
                  />
                  <button type="button" onClick={() => addMilestone(p.id)} className={`${btnSecondary} py-1.5 px-3 text-xs`}>
                    Add
                  </button>
                </div>
              </div>

              {/* Links */}
              <div className="flex flex-wrap gap-3 text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
                {p.github_url && (
                  <a href={p.github_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-cyan-500 hover:underline">
                    <Github className="w-3.5 h-3.5" /> GitHub
                  </a>
                )}
                {p.demo_url && (
                  <a href={p.demo_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-cyan-500 hover:underline">
                    <ExternalLink className="w-3.5 h-3.5" /> Live Demo
                  </a>
                )}
                {p.docs_url && (
                  <a href={p.docs_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-cyan-500 hover:underline">
                    <FileText className="w-3.5 h-3.5" /> Docs
                  </a>
                )}
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {/* Project Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Update Project' : 'Create Project'}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={saveProject} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Project Title</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g., Edge TinyML Predictive Motor Monitor"
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Category</label>
              <input
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Problem Statement</label>
            <input
              value={form.problem_statement}
              onChange={(e) => setForm({ ...form, problem_statement: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Project Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">AI Integration Details</label>
              <textarea
                rows={2}
                value={form.ai_integration}
                onChange={(e) => setForm({ ...form, ai_integration: e.target.value })}
                placeholder="Models, quantized inference, RAG, agents..."
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">ECE Integration Details</label>
              <textarea
                rows={2}
                value={form.ece_integration}
                onChange={(e) => setForm({ ...form, ece_integration: e.target.value })}
                placeholder="ESP32, KiCad PCB, Verilog RTL, sensors..."
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">Tags</label>
            <div className="flex flex-wrap gap-2">
              {PROJECT_TAGS.map((tag) => {
                const selected = form.tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        tags: selected ? form.tags.filter((t) => t !== tag) : [...form.tags, tag],
                      })
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs border ${
                      selected
                        ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-600 dark:text-cyan-300'
                        : 'border-slate-300 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Stage</label>
              <select
                value={form.stage}
                onChange={(e) => setForm({ ...form, stage: e.target.value as any })}
                className={inputClass}
              >
                {STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Progress ({form.progress_pct}%)</label>
              <input
                type="range"
                min={0}
                max={100}
                value={form.progress_pct}
                onChange={(e) => setForm({ ...form, progress_pct: Number(e.target.value) })}
                className="w-full accent-cyan-500 mt-2"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Technologies (comma-separated)</label>
              <input
                value={form.technologiesText}
                onChange={(e) => setForm({ ...form, technologiesText: e.target.value })}
                placeholder="Python, PyTorch, ESP32, KiCad"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">GitHub Repo</label>
              <input value={form.github_url} onChange={(e) => setForm({ ...form, github_url: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Live Demo URL</label>
              <input value={form.demo_url} onChange={(e) => setForm({ ...form, demo_url: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Documentation URL</label>
              <input value={form.docs_url} onChange={(e) => setForm({ ...form, docs_url: e.target.value })} className={inputClass} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Challenges Faced</label>
              <textarea rows={2} value={form.challenges} onChange={(e) => setForm({ ...form, challenges: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Results / Metrics</label>
              <textarea rows={2} value={form.results} onChange={(e) => setForm({ ...form, results: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Recognition / Awards</label>
              <textarea rows={2} value={form.recognition} onChange={(e) => setForm({ ...form, recognition: e.target.value })} className={inputClass} />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_public}
              onChange={(e) => setForm({ ...form, is_public: e.target.checked })}
              className="accent-cyan-500"
            />
            Publish this project to my Public Professional Profile
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editing ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Portfolio Generator Preview */}
      <Modal
        open={portfolioPreviewOpen}
        onClose={() => setPortfolioPreviewOpen(false)}
        title="Project Portfolio Publisher"
        subtitle="Toggle which projects appear on your public profile URL."
      >
        <div className="space-y-3">
          {projects.length === 0 ? (
            <p className="text-xs text-slate-500">Create projects first to publish them to your public portfolio.</p>
          ) : (
            projects.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold">{p.title}</div>
                  <div className="text-xs text-slate-500">
                    Stage: {p.stage} · {p.tags.join(', ')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => togglePublic(p)}
                  className={p.is_public ? btnPrimary : btnSecondary}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {p.is_public ? 'Published' : 'Publish'}
                </button>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
