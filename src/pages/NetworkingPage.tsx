import React, { useState, useEffect, useCallback } from 'react';
import { Users, Plus, Edit3, Trash2, ExternalLink, Sparkles, MessageSquarePlus, Calendar } from 'lucide-react';
import { api } from '../lib/api';
import type { ContactItem } from '../types/nexus';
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

const STAGES: ContactItem['stage'][] = [
  'identified',
  'contacted',
  'connected',
  'conversation_started',
  'relationship_building',
  'mentorship',
  'collaboration',
];

const ROLE_TYPES: { key: ContactItem['role_type']; label: string }[] = [
  { key: 'founder', label: 'Startup Founder' },
  { key: 'ceo', label: 'CEO' },
  { key: 'entrepreneur', label: 'Entrepreneur' },
  { key: 'industry_pro', label: 'Industry Professional' },
  { key: 'mentor', label: 'Technical Mentor' },
  { key: 'recruiter', label: 'Recruiter' },
  { key: 'faculty', label: 'College Faculty' },
  { key: 'organizer', label: 'Hackathon Organizer' },
];

export function NetworkingPage() {
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [stageFilter, setStageFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ContactItem | null>(null);

  const [draftModalContact, setDraftModalContact] = useState<ContactItem | null>(null);
  const [draftPurpose, setDraftPurpose] = useState('');
  const [draftOutput, setDraftOutput] = useState('');
  const [drafting, setDrafting] = useState(false);

  const [interactionContact, setInteractionContact] = useState<ContactItem | null>(null);
  const [interactionText, setInteractionText] = useState('');

  const [form, setForm] = useState({
    name: '',
    designation: '',
    company: '',
    role_type: 'founder' as ContactItem['role_type'],
    linkedin_url: '',
    email: '',
    industry: '',
    how_connected: '',
    stage: 'identified' as ContactItem['stage'],
    last_interaction_date: '',
    follow_up_date: '',
    mentorship_opportunity: '',
    collaboration_opportunity: '',
    personal_notes: '',
    is_public_collaboration: false,
  });

  const load = useCallback(async () => {
    const res = await api.get<{ contacts: ContactItem[] }>('/api/career-crm/contacts');
    setContacts(res.contacts);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      designation: '',
      company: '',
      role_type: 'founder',
      linkedin_url: '',
      email: '',
      industry: '',
      how_connected: '',
      stage: 'identified',
      last_interaction_date: '',
      follow_up_date: '',
      mentorship_opportunity: '',
      collaboration_opportunity: '',
      personal_notes: '',
      is_public_collaboration: false,
    });
    setModalOpen(true);
  };

  const openEdit = (c: ContactItem) => {
    setEditing(c);
    setForm({
      name: c.name,
      designation: c.designation,
      company: c.company,
      role_type: c.role_type,
      linkedin_url: c.linkedin_url,
      email: c.email,
      industry: c.industry,
      how_connected: c.how_connected,
      stage: c.stage,
      last_interaction_date: c.last_interaction_date || '',
      follow_up_date: c.follow_up_date || '',
      mentorship_opportunity: c.mentorship_opportunity,
      collaboration_opportunity: c.collaboration_opportunity,
      personal_notes: c.personal_notes,
      is_public_collaboration: c.is_public_collaboration,
    });
    setModalOpen(true);
  };

  const saveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      last_interaction_date: form.last_interaction_date || null,
      follow_up_date: form.follow_up_date || null,
    };
    if (editing) {
      await api.patch(`/api/career-crm/contacts/${editing.id}`, payload);
    } else {
      await api.post('/api/career-crm/contacts', payload);
    }
    setModalOpen(false);
    load();
  };

  const generateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftModalContact) return;
    setDrafting(true);
    try {
      const res = await api.post<{ draft: string }>(`/api/career-crm/contacts/${draftModalContact.id}/draft-message`, {
        purpose: draftPurpose,
      });
      setDraftOutput(res.draft);
    } finally {
      setDrafting(false);
    }
  };

  const logInteraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interactionContact || !interactionText.trim()) return;
    const today = new Date().toISOString().slice(0, 10);
    const nextHistory = [
      { date: today, summary: interactionText.trim() },
      ...interactionContact.conversation_history,
    ];
    await api.patch(`/api/career-crm/contacts/${interactionContact.id}`, {
      conversation_history: nextHistory,
      last_interaction_date: today,
    });
    setInteractionContact(null);
    setInteractionText('');
    load();
  };

  const remove = async (id: string) => {
    await api.delete(`/api/career-crm/contacts/${id}`);
    load();
  };

  const todayStr = new Date().toISOString().slice(0, 10);
  const dueFollowUps = contacts.filter((c) => c.follow_up_date && c.follow_up_date <= todayStr);
  const filtered = stageFilter === 'all' ? contacts : contacts.filter((c) => c.stage === stageFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Professional Networking CRM"
        title="Mentors, Founders & Industry Relationships"
        subtitle="Build authentic relationships with startup founders, CEOs, mentors, faculty, and recruiters. Draft thoughtful messages manually—never automated spam."
        actions={
          <button type="button" onClick={openNew} className={btnPrimary}>
            <Plus className="w-4 h-4" /> Add Connection
          </button>
        }
      />

      {dueFollowUps.length > 0 && (
        <GlassCard className="p-4 border-amber-500/30 bg-amber-500/5">
          <div className="text-xs font-semibold text-amber-600 dark:text-amber-300 flex items-center gap-2">
            <Calendar className="w-4 h-4" /> {dueFollowUps.length} Meaningful Follow-up(s) Due:
            <span className="font-normal text-slate-600 dark:text-slate-300">
              {dueFollowUps.map((c) => `${c.name} (${c.follow_up_date})`).join(' · ')}
            </span>
          </div>
        </GlassCard>
      )}

      {/* Stage Filters */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setStageFilter('all')}
          className={`px-3 py-1 rounded-lg text-xs font-medium border ${
            stageFilter === 'all'
              ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
              : 'border-slate-200 dark:border-slate-800 text-slate-500'
          }`}
        >
          All ({contacts.length})
        </button>
        {STAGES.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStageFilter(st)}
            className={`px-3 py-1 rounded-lg text-xs font-medium border capitalize ${
              stageFilter === st
                ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
                : 'border-slate-200 dark:border-slate-800 text-slate-500'
            }`}
          >
            {st.replace('_', ' ')}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No professional connections recorded yet"
          description="Record real mentors, founders, faculty, or industry engineers you connect with, log conversations, and set meaningful follow-up reminders."
          action={
            <button type="button" onClick={openNew} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Add First Connection
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((c) => (
            <GlassCard key={c.id} className="p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      <Badge variant="cyan">{c.stage.replace('_', ' ')}</Badge>
                      <Badge variant="slate">{ROLE_TYPES.find((r) => r.key === c.role_type)?.label || c.role_type}</Badge>
                    </div>
                    <h3 className="text-base font-semibold">{c.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {[c.designation, c.company].filter(Boolean).join(' @ ') || c.industry}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {c.linkedin_url && (
                      <a href={c.linkedin_url} target="_blank" rel="noreferrer" className="p-1.5 text-slate-500 hover:text-cyan-500">
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    <button type="button" onClick={() => openEdit(c)} className="p-1.5 text-slate-500 hover:text-cyan-500">
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => remove(c.id)} className="p-1.5 text-slate-500 hover:text-rose-500">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {c.how_connected && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">
                    <strong>Context:</strong> {c.how_connected}
                  </p>
                )}

                {c.follow_up_date && (
                  <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400 mt-2">
                    Follow-up: {c.follow_up_date}
                  </div>
                )}

                {c.conversation_history.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="text-[10px] font-mono uppercase text-slate-400">Latest Interaction</div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {c.conversation_history[0].date}: {c.conversation_history[0].summary}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setInteractionContact(c)}
                  className={`${btnSecondary} flex-1 py-1.5 px-2.5 text-xs`}
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" /> Log Note
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftModalContact(c);
                    setDraftOutput('');
                    setDraftPurpose('');
                  }}
                  className={`${btnPrimary} flex-1 py-1.5 px-2.5 text-xs`}
                >
                  <Sparkles className="w-3.5 h-3.5" /> Draft Message
                </button>
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {/* Add/Edit Contact Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Connection' : 'Add Professional Connection'} maxWidth="max-w-2xl">
        <form onSubmit={saveContact} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Full Name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Role Type</label>
              <select value={form.role_type} onChange={(e) => setForm({ ...form, role_type: e.target.value as any })} className={inputClass}>
                {ROLE_TYPES.map((r) => (
                  <option key={r.key} value={r.key}>{r.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Designation</label>
              <input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Company</label>
              <input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Industry</label>
              <input value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} className={inputClass} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">LinkedIn Profile URL</label>
              <input value={form.linkedin_url} onChange={(e) => setForm({ ...form, linkedin_url: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Relationship Stage</label>
              <select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value as any })} className={inputClass}>
                {STAGES.map((st) => (
                  <option key={st} value={st}>{st.replace('_', ' ')}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">How Connection Was Established</label>
              <input value={form.how_connected} onChange={(e) => setForm({ ...form, how_connected: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Follow-up Reminder Date</label>
              <input type="date" value={form.follow_up_date} onChange={(e) => setForm({ ...form, follow_up_date: e.target.value })} className={inputClass} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Mentorship Opportunity</label>
              <input value={form.mentorship_opportunity} onChange={(e) => setForm({ ...form, mentorship_opportunity: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Collaboration Opportunity</label>
              <input value={form.collaboration_opportunity} onChange={(e) => setForm({ ...form, collaboration_opportunity: e.target.value })} className={inputClass} />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Private Personal Notes</label>
            <textarea rows={2} value={form.personal_notes} onChange={(e) => setForm({ ...form, personal_notes: e.target.value })} className={inputClass} />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_public_collaboration}
              onChange={(e) => setForm({ ...form, is_public_collaboration: e.target.checked })}
              className="accent-cyan-500"
            />
            List as public collaboration on Public Profile (private notes remain hidden)
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save Connection</button>
          </div>
        </form>
      </Modal>

      {/* Log Interaction Modal */}
      <Modal
        open={Boolean(interactionContact)}
        onClose={() => setInteractionContact(null)}
        title={`Log Interaction: ${interactionContact?.name || ''}`}
      >
        <form onSubmit={logInteraction} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Conversation Summary</label>
            <textarea
              required
              rows={3}
              value={interactionText}
              onChange={(e) => setInteractionText(e.target.value)}
              placeholder="What did you discuss, learn, or agree to follow up on?"
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setInteractionContact(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save Entry</button>
          </div>
        </form>
      </Modal>

      {/* AI LinkedIn Message Drafting Modal */}
      <Modal
        open={Boolean(draftModalContact)}
        onClose={() => setDraftModalContact(null)}
        title={`AI-Assisted Message Draft: ${draftModalContact?.name || ''}`}
        subtitle="Generates a personalized draft for you to review, edit, and send yourself. Never sends unsolicited messages."
      >
        <form onSubmit={generateDraft} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Purpose of Outreach / Follow-up</label>
            <input
              value={draftPurpose}
              onChange={(e) => setDraftPurpose(e.target.value)}
              placeholder="e.g., ask 1 thoughtful question about TinyML hardware deployment"
              className={inputClass}
            />
          </div>
          <button type="submit" disabled={drafting} className={btnPrimary}>
            <Sparkles className="w-4 h-4" /> {drafting ? 'Drafting...' : 'Generate Draft'}
          </button>

          {draftOutput && (
            <div className="space-y-2 pt-2">
              <label className="text-xs font-medium">Editable Draft</label>
              <textarea
                rows={7}
                value={draftOutput}
                onChange={(e) => setDraftOutput(e.target.value)}
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(draftOutput)}
                className={btnSecondary}
              >
                Copy to Clipboard
              </button>
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
}
