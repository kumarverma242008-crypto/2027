import React, { useState, useEffect, useCallback } from 'react';
import { Briefcase, Plus, Edit3, Trash2, ExternalLink, FileCheck, CheckSquare, Square } from 'lucide-react';
import { api } from '../lib/api';
import type { CareerApplicationItem } from '../types/nexus';
import {
  GlassCard,
  PageHeader,
  Badge,
  EmptyState,
  Modal,
  inputClass,
  btnPrimary,
  btnSecondary,
} from '../components/ui/Primitives';

const DOMAINS = [
  'AI Development',
  'AI Engineering',
  'Embedded AI',
  'VLSI',
  'Semiconductor',
  'PCB Design',
  'Electronics Engineering',
  'Software Development',
  'Interdisciplinary R&D',
];

const STATUSES: CareerApplicationItem['status'][] = [
  'interested',
  'preparing',
  'applied',
  'assessment',
  'interview',
  'selected',
  'rejected',
  'withdrawn',
];

const DEFAULT_RESUME_CHECKS = [
  { id: 'r1', label: 'Quantified AI + ECE project impact bullets', done: false },
  { id: 'r2', label: 'Tailored resume variants (AI vs Embedded/VLSI)', done: false },
  { id: 'r3', label: 'GitHub & live demo links verified', done: false },
  { id: 'r4', label: 'ATS single-column clean PDF export', done: false },
];

const DEFAULT_LINKEDIN_CHECKS = [
  { id: 'l1', label: 'Clear AI + ECE headline & career vision', done: false },
  { id: 'l2', label: 'Featured projects & workshop highlights pinned', done: false },
  { id: 'l3', label: 'Skills & certifications aligned with target roles', done: false },
];

export function CareerPage() {
  const [applications, setApplications] = useState<CareerApplicationItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CareerApplicationItem | null>(null);

  const [readiness, setReadiness] = useState<{
    resume_version: string;
    resume_checklist: { id: string; label: string; done: boolean }[];
    resume_notes: string;
    linkedin_checklist: { id: string; label: string; done: boolean }[];
    linkedin_notes: string;
  }>({
    resume_version: '',
    resume_checklist: DEFAULT_RESUME_CHECKS,
    resume_notes: '',
    linkedin_checklist: DEFAULT_LINKEDIN_CHECKS,
    linkedin_notes: '',
  });

  const [form, setForm] = useState({
    company: '',
    job_title: '',
    opportunity_type: 'internship' as CareerApplicationItem['opportunity_type'],
    domain: DOMAINS[0],
    application_url: '',
    requiredSkillsText: '',
    application_date: '',
    deadline: '',
    resume_version: '',
    status: 'interested' as CareerApplicationItem['status'],
    interview_date: '',
    interview_feedback: '',
    follow_up_date: '',
    notes: '',
  });

  const load = useCallback(async () => {
    const res = await api.get<{ applications: CareerApplicationItem[]; readiness: any }>('/api/career-crm/career');
    setApplications(res.applications);
    setReadiness({
      resume_version: res.readiness.resume_version || '',
      resume_checklist:
        res.readiness.resume_checklist?.length > 0 ? res.readiness.resume_checklist : DEFAULT_RESUME_CHECKS,
      resume_notes: res.readiness.resume_notes || '',
      linkedin_checklist:
        res.readiness.linkedin_checklist?.length > 0 ? res.readiness.linkedin_checklist : DEFAULT_LINKEDIN_CHECKS,
      linkedin_notes: res.readiness.linkedin_notes || '',
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setForm({
      company: '',
      job_title: '',
      opportunity_type: 'internship',
      domain: DOMAINS[0],
      application_url: '',
      requiredSkillsText: '',
      application_date: '',
      deadline: '',
      resume_version: readiness.resume_version || '',
      status: 'interested',
      interview_date: '',
      interview_feedback: '',
      follow_up_date: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (a: CareerApplicationItem) => {
    setEditing(a);
    setForm({
      company: a.company,
      job_title: a.job_title,
      opportunity_type: a.opportunity_type,
      domain: a.domain,
      application_url: a.application_url,
      requiredSkillsText: a.required_skills.join(', '),
      application_date: a.application_date || '',
      deadline: a.deadline || '',
      resume_version: a.resume_version,
      status: a.status,
      interview_date: a.interview_date || '',
      interview_feedback: a.interview_feedback,
      follow_up_date: a.follow_up_date || '',
      notes: a.notes,
    });
    setModalOpen(true);
  };

  const saveApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      required_skills: form.requiredSkillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      application_date: form.application_date || null,
      deadline: form.deadline || null,
      interview_date: form.interview_date || null,
      follow_up_date: form.follow_up_date || null,
    };
    if (editing) {
      await api.patch(`/api/career-crm/career/${editing.id}`, payload);
    } else {
      await api.post('/api/career-crm/career', payload);
    }
    setModalOpen(false);
    load();
  };

  const saveReadiness = async (next = readiness) => {
    await api.patch('/api/career-crm/career-readiness', next);
    load();
  };

  const remove = async (id: string) => {
    await api.delete(`/api/career-crm/career/${id}`);
    load();
  };

  const filtered = statusFilter === 'all' ? applications : applications.filter((a) => a.status === statusFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Career & Internship Tracker"
        title="Internships, R&D Roles & Readiness"
        subtitle="Track applications across AI, Embedded AI, VLSI, PCB, and Software Engineering alongside resume & LinkedIn improvements."
        actions={
          <button type="button" onClick={openNew} className={btnPrimary}>
            <Plus className="w-4 h-4" /> Add Opportunity
          </button>
        }
      />

      {/* Resume & LinkedIn Improvement Tracker */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <GlassCard className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-cyan-500" /> Resume Improvement Tracker
            </h3>
            <input
              value={readiness.resume_version}
              onChange={(e) => setReadiness({ ...readiness, resume_version: e.target.value })}
              placeholder="Current version (e.g., v2.4-Embedded-AI)"
              className="w-48 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1 text-xs"
            />
          </div>
          <div className="space-y-1.5">
            {readiness.resume_checklist.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  const next = {
                    ...readiness,
                    resume_checklist: readiness.resume_checklist.map((c) =>
                      c.id === item.id ? { ...c, done: !c.done } : c
                    ),
                  };
                  setReadiness(next);
                  saveReadiness(next);
                }}
                className="w-full flex items-center gap-2 text-xs text-left py-1 hover:text-cyan-500"
              >
                {item.done ? (
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span className={item.done ? 'line-through text-slate-400' : ''}>{item.label}</span>
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={readiness.resume_notes}
              onChange={(e) => setReadiness({ ...readiness, resume_notes: e.target.value })}
              placeholder="Resume improvement notes..."
              className={`${inputClass} py-1.5 text-xs`}
            />
            <button type="button" onClick={() => saveReadiness()} className={`${btnSecondary} py-1.5 text-xs`}>
              Save
            </button>
          </div>
        </GlassCard>

        <GlassCard className="p-5 space-y-3">
          <h3 className="text-sm font-semibold">LinkedIn Profile Improvement Tracker</h3>
          <div className="space-y-1.5">
            {readiness.linkedin_checklist.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  const next = {
                    ...readiness,
                    linkedin_checklist: readiness.linkedin_checklist.map((c) =>
                      c.id === item.id ? { ...c, done: !c.done } : c
                    ),
                  };
                  setReadiness(next);
                  saveReadiness(next);
                }}
                className="w-full flex items-center gap-2 text-xs text-left py-1 hover:text-cyan-500"
              >
                {item.done ? (
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span className={item.done ? 'line-through text-slate-400' : ''}>{item.label}</span>
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={readiness.linkedin_notes}
              onChange={(e) => setReadiness({ ...readiness, linkedin_notes: e.target.value })}
              placeholder="LinkedIn profile improvement notes..."
              className={`${inputClass} py-1.5 text-xs`}
            />
            <button type="button" onClick={() => saveReadiness()} className={`${btnSecondary} py-1.5 text-xs`}>
              Save
            </button>
          </div>
        </GlassCard>
      </div>

      {/* Status Filter */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`px-3 py-1 rounded-lg text-xs font-medium border ${
            statusFilter === 'all'
              ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
              : 'border-slate-200 dark:border-slate-800 text-slate-500'
          }`}
        >
          All ({applications.length})
        </button>
        {STATUSES.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1 rounded-lg text-xs font-medium border capitalize ${
              statusFilter === st
                ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-500'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No career opportunities tracked yet"
          description="Add internships, research fellowships, or engineering roles to track deadlines, tailored resumes, interviews, and follow-ups."
          action={
            <button type="button" onClick={openNew} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Add Opportunity
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((a) => (
            <GlassCard key={a.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                    <Badge
                      variant={
                        a.status === 'selected'
                          ? 'emerald'
                          : a.status === 'interview'
                          ? 'cyan'
                          : a.status === 'rejected'
                          ? 'rose'
                          : 'slate'
                      }
                    >
                      {a.status}
                    </Badge>
                    <Badge variant="blue">{a.domain}</Badge>
                    <Badge variant="violet">{a.opportunity_type.replace('_', ' ')}</Badge>
                  </div>
                  <h3 className="text-base font-semibold">{a.job_title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {a.company}
                    {a.deadline && ` · Deadline: ${a.deadline}`}
                    {a.interview_date && ` · Interview: ${a.interview_date}`}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {a.application_url && (
                    <a href={a.application_url} target="_blank" rel="noreferrer" className="p-1.5 text-slate-500 hover:text-cyan-500">
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                  <button type="button" onClick={() => openEdit(a)} className="p-1.5 text-slate-500 hover:text-cyan-500">
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => remove(a.id)} className="p-1.5 text-slate-500 hover:text-rose-500">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {a.required_skills.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {a.required_skills.map((sk, i) => (
                    <span key={i} className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-900">
                      {sk}
                    </span>
                  ))}
                </div>
              )}

              {(a.interview_feedback || a.notes) && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {a.interview_feedback || a.notes}
                </p>
              )}
            </GlassCard>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Opportunity' : 'Add Career Opportunity'} maxWidth="max-w-2xl">
        <form onSubmit={saveApp} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Company / Lab</label>
              <input required value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Job / Internship Title</label>
              <input required value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} className={inputClass} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Type</label>
              <select value={form.opportunity_type} onChange={(e) => setForm({ ...form, opportunity_type: e.target.value as any })} className={inputClass}>
                <option value="internship">Internship</option>
                <option value="full_time">Full-Time</option>
                <option value="research">Research</option>
                <option value="fellowship">Fellowship</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Domain</label>
              <select value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} className={inputClass}>
                {DOMAINS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as any })} className={inputClass}>
                {STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Application Link</label>
              <input value={form.application_url} onChange={(e) => setForm({ ...form, application_url: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Resume Version Used</label>
              <input value={form.resume_version} onChange={(e) => setForm({ ...form, resume_version: e.target.value })} className={inputClass} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Application Date</label>
              <input type="date" value={form.application_date} onChange={(e) => setForm({ ...form, application_date: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Deadline</label>
              <input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Interview Date</label>
              <input type="date" value={form.interview_date} onChange={(e) => setForm({ ...form, interview_date: e.target.value })} className={inputClass} />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Required Skills (comma-separated)</label>
            <input value={form.requiredSkillsText} onChange={(e) => setForm({ ...form, requiredSkillsText: e.target.value })} className={inputClass} />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Interview Feedback &amp; Notes</label>
            <textarea rows={2} value={form.interview_feedback} onChange={(e) => setForm({ ...form, interview_feedback: e.target.value })} className={inputClass} />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save Application</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
