import React, { useState, useEffect, useCallback } from 'react';
import { Presentation, Plus, Edit3, Trash2, Users, CheckCircle2, Calendar, BookOpen } from 'lucide-react';
import { api } from '../lib/api';
import type { WorkshopItem } from '../types/nexus';
import {
  GlassCard,
  PageHeader,
  StatTile,
  Badge,
  EmptyState,
  Modal,
  inputClass,
  btnPrimary,
  btnSecondary,
} from '../components/ui/Primitives';

const WORKSHOP_STATUSES: WorkshopItem['status'][] = [
  'idea',
  'planning',
  'permission_requested',
  'approved',
  'scheduled',
  'completed',
  'cancelled',
];

export function WorkshopsPage() {
  const [workshops, setWorkshops] = useState<WorkshopItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkshopItem | null>(null);
  const [plannerTarget, setPlannerTarget] = useState<WorkshopItem | null>(null);

  const [form, setForm] = useState({
    title: '',
    organization: '',
    contact_person: '',
    contact_email: '',
    permission_status: 'not_requested' as WorkshopItem['permission_status'],
    proposed_date: '',
    confirmed_date: '',
    status: 'idea' as WorkshopItem['status'],
    topicsText: '',
    objectivesText: '',
    toolsText: '',
    presentation_url: '',
    registrations_count: 0,
    attendance_count: 0,
    feedback_summary: '',
    outcomes: '',
    certificates_notes: '',
    is_public: false,
  });

  const load = useCallback(async () => {
    const res = await api.get<{ workshops: WorkshopItem[] }>('/api/workspace/workshops');
    setWorkshops(res.workshops);
    if (plannerTarget) {
      setPlannerTarget(res.workshops.find((w) => w.id === plannerTarget.id) || null);
    }
  }, [plannerTarget?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setForm({
      title: '',
      organization: '',
      contact_person: '',
      contact_email: '',
      permission_status: 'not_requested',
      proposed_date: '',
      confirmed_date: '',
      status: 'idea',
      topicsText: '',
      objectivesText: '',
      toolsText: '',
      presentation_url: '',
      registrations_count: 0,
      attendance_count: 0,
      feedback_summary: '',
      outcomes: '',
      certificates_notes: '',
      is_public: false,
    });
    setModalOpen(true);
  };

  const openEdit = (w: WorkshopItem) => {
    setEditing(w);
    setForm({
      title: w.title,
      organization: w.organization,
      contact_person: w.contact_person,
      contact_email: w.contact_email,
      permission_status: w.permission_status,
      proposed_date: w.proposed_date || '',
      confirmed_date: w.confirmed_date || '',
      status: w.status,
      topicsText: w.topics.join(', '),
      objectivesText: w.objectives.join('\n'),
      toolsText: w.tools_required.join(', '),
      presentation_url: w.presentation_url,
      registrations_count: w.registrations_count,
      attendance_count: w.attendance_count,
      feedback_summary: w.feedback_summary,
      outcomes: w.outcomes,
      certificates_notes: w.certificates_notes,
      is_public: w.is_public,
    });
    setModalOpen(true);
  };

  const saveWorkshop = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title: form.title.trim(),
      organization: form.organization,
      contact_person: form.contact_person,
      contact_email: form.contact_email,
      permission_status: form.permission_status,
      proposed_date: form.proposed_date || null,
      confirmed_date: form.confirmed_date || null,
      status: form.status,
      topics: form.topicsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      objectives: form.objectivesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      tools_required: form.toolsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      presentation_url: form.presentation_url,
      registrations_count: Number(form.registrations_count),
      attendance_count: Number(form.attendance_count),
      feedback_summary: form.feedback_summary,
      outcomes: form.outcomes,
      certificates_notes: form.certificates_notes,
      is_public: form.is_public,
    };

    if (editing) {
      await api.patch(`/api/workspace/workshops/${editing.id}`, payload);
    } else {
      await api.post('/api/workspace/workshops', payload);
    }
    setModalOpen(false);
    load();
  };

  const addOutlineSegment = async () => {
    if (!plannerTarget) return;
    const next = [
      ...plannerTarget.content_outline,
      { duration: '20 min', segment: 'Hands-on Lab', activity: 'Beginner-friendly live coding demo' },
    ];
    await api.patch(`/api/workspace/workshops/${plannerTarget.id}`, { content_outline: next });
    load();
  };

  const saveOutline = async (w: WorkshopItem) => {
    await api.patch(`/api/workspace/workshops/${w.id}`, { content_outline: w.content_outline });
    load();
  };

  const remove = async (id: string) => {
    await api.delete(`/api/workspace/workshops/${id}`);
    if (plannerTarget?.id === id) setPlannerTarget(null);
    load();
  };

  // Real Impact Dashboard strictly from actual completed workshops
  const completed = workshops.filter((w) => w.status === 'completed');
  const totalAttendance = completed.reduce((acc, w) => acc + (w.attendance_count || 0), 0);
  const totalRegistrations = workshops.reduce((acc, w) => acc + (w.registrations_count || 0), 0);
  const approvedOrScheduled = workshops.filter((w) => ['approved', 'scheduled'].includes(w.status)).length;

  return (
    <div className="space-y-6">
      <PageHeader
        badge="AI Workshop Management"
        title="Student AI Workshops & Campus Impact"
        subtitle="Plan beginner-friendly AI sessions, manage college permissions flexibly, build session outlines, and measure impact strictly from completed workshops."
        actions={
          <button type="button" onClick={openNew} className={btnPrimary}>
            <Plus className="w-4 h-4" /> Plan Workshop
          </button>
        }
      />

      {/* Impact Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatTile label="Completed Workshops" value={completed.length} icon={CheckCircle2} accent="emerald" />
        <StatTile label="Verified Attendees" value={totalAttendance} icon={Users} accent="cyan" />
        <StatTile label="Approved / Scheduled" value={approvedOrScheduled} icon={Calendar} accent="blue" />
        <StatTile label="Total Registrations" value={totalRegistrations} icon={Presentation} accent="violet" />
      </div>

      {workshops.length === 0 ? (
        <EmptyState
          icon={Presentation}
          title="No workshops planned yet"
          description="Workshop opportunities depend on college permissions and availability. Draft a beginner-friendly AI workshop proposal here whenever ready."
          action={
            <button type="button" onClick={openNew} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Draft First Workshop
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={`${plannerTarget ? 'lg:col-span-7' : 'lg:col-span-12'} grid grid-cols-1 ${plannerTarget ? '' : 'md:grid-cols-2'} gap-4`}>
            {workshops.map((w) => (
              <GlassCard key={w.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      <Badge variant={w.status === 'completed' ? 'emerald' : 'cyan'}>
                        {w.status.replace('_', ' ')}
                      </Badge>
                      <Badge variant={w.permission_status === 'approved' ? 'emerald' : 'amber'}>
                        Permission: {w.permission_status.replace('_', ' ')}
                      </Badge>
                    </div>
                    <h3 className="text-base font-semibold">{w.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {w.organization || 'College / Organization TBD'}
                      {w.confirmed_date
                        ? ` · Confirmed: ${w.confirmed_date}`
                        : w.proposed_date
                        ? ` · Proposed: ${w.proposed_date}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => openEdit(w)} className="p-1.5 text-slate-500 hover:text-cyan-500">
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => remove(w.id)} className="p-1.5 text-slate-500 hover:text-rose-500">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {w.topics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {w.topics.map((t, i) => (
                      <span key={i} className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300">
                        {t}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 font-mono">
                    Reg: {w.registrations_count} · Attended: {w.attendance_count}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPlannerTarget(w)}
                    className={`${btnSecondary} py-1.5 px-3 text-xs`}
                  >
                    <BookOpen className="w-3.5 h-3.5 text-cyan-500" /> Content Planner
                  </button>
                </div>
              </GlassCard>
            ))}
          </div>

          {plannerTarget && (
            <GlassCard className="lg:col-span-5 p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-500">
                    Workshop Content Planner
                  </div>
                  <h3 className="text-base font-bold">{plannerTarget.title}</h3>
                </div>
                <button type="button" onClick={() => setPlannerTarget(null)} className="text-xs text-slate-500">
                  Close
                </button>
              </div>

              <div className="space-y-3">
                {plannerTarget.content_outline.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Build a structured beginner-friendly session flow (e.g., AI Intuition → Live Python Demo → Mini Build).
                  </p>
                ) : (
                  plannerTarget.content_outline.map((seg, idx) => (
                    <div key={idx} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          value={seg.duration}
                          onChange={(e) => {
                            const copy = [...plannerTarget.content_outline];
                            copy[idx] = { ...copy[idx], duration: e.target.value };
                            setPlannerTarget({ ...plannerTarget, content_outline: copy });
                          }}
                          placeholder="15 min"
                          className={`${inputClass} py-1 text-xs`}
                        />
                        <input
                          value={seg.segment}
                          onChange={(e) => {
                            const copy = [...plannerTarget.content_outline];
                            copy[idx] = { ...copy[idx], segment: e.target.value };
                            setPlannerTarget({ ...plannerTarget, content_outline: copy });
                          }}
                          placeholder="Segment Title"
                          className={`${inputClass} py-1 text-xs col-span-2`}
                        />
                      </div>
                      <input
                        value={seg.activity}
                        onChange={(e) => {
                          const copy = [...plannerTarget.content_outline];
                          copy[idx] = { ...copy[idx], activity: e.target.value };
                          setPlannerTarget({ ...plannerTarget, content_outline: copy });
                        }}
                        placeholder="Hands-on student activity"
                        className={`${inputClass} py-1 text-xs`}
                      />
                    </div>
                  ))
                )}

                <div className="flex gap-2">
                  <button type="button" onClick={addOutlineSegment} className={`${btnSecondary} flex-1 text-xs`}>
                    <Plus className="w-3.5 h-3.5" /> Add Segment
                  </button>
                  <button
                    type="button"
                    onClick={() => saveOutline(plannerTarget)}
                    className={`${btnPrimary} flex-1 text-xs`}
                  >
                    Save Outline
                  </button>
                </div>
              </div>
            </GlassCard>
          )}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Workshop' : 'Plan AI Workshop'} maxWidth="max-w-3xl">
        <form onSubmit={saveWorkshop} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Workshop Title</label>
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">College / Organization</label>
              <input value={form.organization} onChange={(e) => setForm({ ...form, organization: e.target.value })} className={inputClass} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Contact Person</label>
              <input value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Permission Status</label>
              <select
                value={form.permission_status}
                onChange={(e) => setForm({ ...form, permission_status: e.target.value as any })}
                className={inputClass}
              >
                <option value="not_requested">Not Requested</option>
                <option value="requested">Requested</option>
                <option value="approved">Approved</option>
                <option value="declined">Declined</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Workshop Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as any })} className={inputClass}>
                {WORKSHOP_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Proposed Date</label>
              <input type="date" value={form.proposed_date} onChange={(e) => setForm({ ...form, proposed_date: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Confirmed Date</label>
              <input type="date" value={form.confirmed_date} onChange={(e) => setForm({ ...form, confirmed_date: e.target.value })} className={inputClass} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Topics (comma-separated)</label>
              <input value={form.topicsText} onChange={(e) => setForm({ ...form, topicsText: e.target.value })} placeholder="Python, Prompting, Building AI Apps" className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Tools Required (comma-separated)</label>
              <input value={form.toolsText} onChange={(e) => setForm({ ...form, toolsText: e.target.value })} placeholder="Google Colab, VS Code, Gemini API" className={inputClass} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Presentation / Slides URL</label>
              <input value={form.presentation_url} onChange={(e) => setForm({ ...form, presentation_url: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Registrations</label>
              <input type="number" min={0} value={form.registrations_count} onChange={(e) => setForm({ ...form, registrations_count: Number(e.target.value) })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Actual Attendance</label>
              <input type="number" min={0} value={form.attendance_count} onChange={(e) => setForm({ ...form, attendance_count: Number(e.target.value) })} className={inputClass} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Student Feedback Summary</label>
              <textarea rows={2} value={form.feedback_summary} onChange={(e) => setForm({ ...form, feedback_summary: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Outcomes &amp; Impact</label>
              <textarea rows={2} value={form.outcomes} onChange={(e) => setForm({ ...form, outcomes: e.target.value })} className={inputClass} />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input type="checkbox" checked={form.is_public} onChange={(e) => setForm({ ...form, is_public: e.target.checked })} className="accent-cyan-500" />
            Showcase on Public Profile
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save Workshop</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
