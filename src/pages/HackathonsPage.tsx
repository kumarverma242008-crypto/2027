import React, { useState, useEffect, useCallback } from 'react';
import { Trophy, Plus, ExternalLink, Edit3, Trash2, CheckSquare, Square, Layers } from 'lucide-react';
import { api } from '../lib/api';
import type { HackathonItem } from '../types/nexus';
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

const STATUSES: HackathonItem['status'][] = [
  'registered',
  'preparing',
  'submitted',
  'shortlisted',
  'finalist',
  'winner',
  'completed',
];

export function HackathonsPage() {
  const [hackathons, setHackathons] = useState<HackathonItem[]>([]);
  const [selectedPrep, setSelectedPrep] = useState<HackathonItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<HackathonItem | null>(null);
  const [newChecklistItem, setNewChecklistItem] = useState('');

  const [form, setForm] = useState({
    name: '',
    organizer: '',
    url: '',
    registration_deadline: '',
    event_dates: '',
    theme: '',
    teamMembersText: '',
    problem_statement: '',
    status: 'registered' as HackathonItem['status'],
    prototype_status: 'in_progress',
    submission_status: 'pending',
    result: '',
    certificate_url: '',
    feedback: '',
    is_public: false,
  });

  const load = useCallback(async () => {
    const res = await api.get<{ hackathons: HackathonItem[] }>('/api/workspace/hackathons');
    setHackathons(res.hackathons);
    if (selectedPrep) {
      const refreshed = res.hackathons.find((h) => h.id === selectedPrep.id) || null;
      setSelectedPrep(refreshed);
    }
  }, [selectedPrep?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      organizer: '',
      url: '',
      registration_deadline: '',
      event_dates: '',
      theme: '',
      teamMembersText: '',
      problem_statement: '',
      status: 'registered',
      prototype_status: 'not_started',
      submission_status: 'not_submitted',
      result: '',
      certificate_url: '',
      feedback: '',
      is_public: false,
    });
    setModalOpen(true);
  };

  const openEdit = (h: HackathonItem) => {
    setEditing(h);
    setForm({
      name: h.name,
      organizer: h.organizer,
      url: h.url,
      registration_deadline: h.registration_deadline || '',
      event_dates: h.event_dates,
      theme: h.theme,
      teamMembersText: h.team_members.join(', '),
      problem_statement: h.problem_statement,
      status: h.status,
      prototype_status: h.prototype_status,
      submission_status: h.submission_status,
      result: h.result,
      certificate_url: h.certificate_url,
      feedback: h.feedback,
      is_public: h.is_public,
    });
    setModalOpen(true);
  };

  const saveHackathon = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      registration_deadline: form.registration_deadline || null,
      team_members: form.teamMembersText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    if (editing) {
      await api.patch(`/api/workspace/hackathons/${editing.id}`, payload);
    } else {
      await api.post('/api/workspace/hackathons', payload);
    }
    setModalOpen(false);
    load();
  };

  const savePrepWorkspace = async (h: HackathonItem) => {
    await api.patch(`/api/workspace/hackathons/${h.id}`, {
      idea_notes: h.idea_notes,
      problem_analysis: h.problem_analysis,
      architecture_notes: h.architecture_notes,
      prototype_checklist: h.prototype_checklist,
      pitch_notes: h.pitch_notes,
      presentation_progress: h.presentation_progress,
    });
    load();
  };

  const addChecklist = async () => {
    if (!selectedPrep || !newChecklistItem.trim()) return;
    const next = [
      ...selectedPrep.prototype_checklist,
      { id: `${Date.now()}`, title: newChecklistItem.trim(), completed: false },
    ];
    setNewChecklistItem('');
    await api.patch(`/api/workspace/hackathons/${selectedPrep.id}`, { prototype_checklist: next });
    load();
  };

  const toggleChecklist = async (itemId: string) => {
    if (!selectedPrep) return;
    const next = selectedPrep.prototype_checklist.map((c) =>
      c.id === itemId ? { ...c, completed: !c.completed } : c
    );
    await api.patch(`/api/workspace/hackathons/${selectedPrep.id}`, { prototype_checklist: next });
    load();
  };

  const remove = async (id: string) => {
    await api.delete(`/api/workspace/hackathons/${id}`);
    if (selectedPrep?.id === id) setSelectedPrep(null);
    load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Hackathon & Competition Hub"
        title="Quality Prototypes & Real-World Solutions"
        subtitle="Track meaningful hackathons, deadlines, architecture, prototype checklists, pitch prep, and verified outcomes."
        actions={
          <button type="button" onClick={openNew} className={btnPrimary}>
            <Plus className="w-4 h-4" /> Add Hackathon
          </button>
        }
      />

      {hackathons.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="No hackathons recorded yet"
          description="Save an opportunity link, organizer, deadline, and use the Preparation Workspace to architect a working prototype."
          action={
            <button type="button" onClick={openNew} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Add First Hackathon
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={`${selectedPrep ? 'lg:col-span-6' : 'lg:col-span-12'} grid grid-cols-1 ${selectedPrep ? '' : 'md:grid-cols-2'} gap-4`}>
            {hackathons.map((h) => (
              <GlassCard key={h.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      <Badge variant={h.status === 'winner' || h.status === 'finalist' ? 'emerald' : 'cyan'}>
                        {h.status}
                      </Badge>
                      {h.theme && <Badge variant="slate">{h.theme}</Badge>}
                      {h.is_public && <Badge variant="blue">Public</Badge>}
                    </div>
                    <h3 className="text-base font-semibold">{h.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {h.organizer || 'Organizer TBD'}
                      {h.registration_deadline && ` · Deadline: ${h.registration_deadline}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {h.url && (
                      <a href={h.url} target="_blank" rel="noreferrer" className="p-1.5 text-slate-500 hover:text-cyan-500">
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    <button type="button" onClick={() => openEdit(h)} className="p-1.5 text-slate-500 hover:text-cyan-500">
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => remove(h.id)} className="p-1.5 text-slate-500 hover:text-rose-500">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {h.problem_statement && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">{h.problem_statement}</p>
                )}

                <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span>Prototype: {h.prototype_status}</span>
                  <span>Pitch: {h.presentation_progress}%</span>
                </div>
                <ProgressBar value={h.presentation_progress} heightClass="h-1.5" />

                <div className="flex justify-between items-center pt-1">
                  <span className="text-xs text-emerald-500 font-medium">{h.result}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedPrep(h)}
                    className={`${btnSecondary} py-1.5 px-3 text-xs`}
                  >
                    <Layers className="w-3.5 h-3.5 text-cyan-500" /> Prep Workspace
                  </button>
                </div>
              </GlassCard>
            ))}
          </div>

          {selectedPrep && (
            <GlassCard className="lg:col-span-6 p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-500">
                    Preparation Workspace
                  </div>
                  <h3 className="text-base font-bold">{selectedPrep.name}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPrep(null)}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  Close
                </button>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Idea Generation &amp; Value Proposition</label>
                  <textarea
                    rows={2}
                    value={selectedPrep.idea_notes}
                    onChange={(e) => setSelectedPrep({ ...selectedPrep, idea_notes: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Problem Analysis</label>
                  <textarea
                    rows={2}
                    value={selectedPrep.problem_analysis}
                    onChange={(e) => setSelectedPrep({ ...selectedPrep, problem_analysis: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Technical Architecture (AI + Hardware/Software)</label>
                  <textarea
                    rows={3}
                    value={selectedPrep.architecture_notes}
                    onChange={(e) => setSelectedPrep({ ...selectedPrep, architecture_notes: e.target.value })}
                    className={inputClass}
                  />
                </div>

                {/* Prototype Checklist */}
                <div className="space-y-2">
                  <label className="text-xs font-medium">Prototype Checklist</label>
                  {selectedPrep.prototype_checklist.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleChecklist(item.id)}
                      className="w-full flex items-center gap-2 text-xs text-left py-1 hover:text-cyan-500"
                    >
                      {item.completed ? (
                        <CheckSquare className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-slate-400" />
                      )}
                      <span className={item.completed ? 'line-through text-slate-400' : ''}>{item.title}</span>
                    </button>
                  ))}
                  <div className="flex gap-2">
                    <input
                      value={newChecklistItem}
                      onChange={(e) => setNewChecklistItem(e.target.value)}
                      placeholder="Add prototype deliverable..."
                      className={`${inputClass} py-1.5 text-xs`}
                    />
                    <button type="button" onClick={addChecklist} className={`${btnSecondary} py-1.5 px-3 text-xs`}>
                      Add
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium">Pitch Preparation Notes</label>
                  <textarea
                    rows={2}
                    value={selectedPrep.pitch_notes}
                    onChange={(e) => setSelectedPrep({ ...selectedPrep, pitch_notes: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium">
                    Presentation Deck Progress ({selectedPrep.presentation_progress}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={selectedPrep.presentation_progress}
                    onChange={(e) =>
                      setSelectedPrep({ ...selectedPrep, presentation_progress: Number(e.target.value) })
                    }
                    className="w-full accent-cyan-500"
                  />
                </div>

                <button type="button" onClick={() => savePrepWorkspace(selectedPrep)} className={`${btnPrimary} w-full`}>
                  Save Preparation Notes
                </button>
              </div>
            </GlassCard>
          )}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Hackathon' : 'Add Hackathon'}>
        <form onSubmit={saveHackathon} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Hackathon Name</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Organizer</label>
              <input
                value={form.organizer}
                onChange={(e) => setForm({ ...form, organizer: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Registration Deadline</label>
              <input
                type="date"
                value={form.registration_deadline}
                onChange={(e) => setForm({ ...form, registration_deadline: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Event Dates</label>
              <input
                value={form.event_dates}
                onChange={(e) => setForm({ ...form, event_dates: e.target.value })}
                placeholder="e.g., Mar 14–16, 2027"
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as any })}
                className={inputClass}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Theme / Track</label>
              <input value={form.theme} onChange={(e) => setForm({ ...form, theme: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Opportunity URL</label>
              <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} className={inputClass} />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Problem Statement</label>
            <textarea rows={2} value={form.problem_statement} onChange={(e) => setForm({ ...form, problem_statement: e.target.value })} className={inputClass} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Result / Recognition</label>
              <input value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Certificate URL</label>
              <input value={form.certificate_url} onChange={(e) => setForm({ ...form, certificate_url: e.target.value })} className={inputClass} />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_public}
              onChange={(e) => setForm({ ...form, is_public: e.target.checked })}
              className="accent-cyan-500"
            />
            Show achievement on Public Profile
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Save Hackathon
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
