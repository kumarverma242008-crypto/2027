import React, { useState, useEffect, useCallback } from 'react';
import {
  Mail,
  Sparkles,
  RefreshCw,
  Wand2,
  Minimize2,
  SlidersHorizontal,
  Copy,
  Save,
  Send,
  CalendarClock,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  FileText,
  BookmarkPlus,
  Play,
  ShieldCheck,
  XCircle,
  RotateCcw,
} from 'lucide-react';
import { api } from '../lib/api';
import { GlassCard, PageHeader, Badge, inputClass, btnPrimary, btnSecondary } from '../components/ui/Primitives';

interface ProviderStatus {
  resendConfigured: boolean;
  brevoConfigured: boolean;
  anyConfigured: boolean;
  activeProvider: string;
  fromAddress: string;
  misnamedEmail?: boolean;
  requiredEnvVars: { key: string; label: string }[];
}

interface EmailAutomationSettings {
  recipient_email: string;
  timezone: string;
  reminder_frequency: 'daily' | 'smart_digest' | 'weekly_only';
  reminder_time: string;
  lead_days: number;
  deadlines_enabled: boolean;
  tasks_milestones_enabled: boolean;
  goals_events_enabled: boolean;
  missed_activity_enabled: boolean;
  weekly_report_enabled: boolean;
  monthly_report_enabled: boolean;
  weekly_report_day: number;
  monthly_report_day: number;
  unsubscribed_all: boolean;
}

const STYLES = [
  { key: 'formal_professional', label: 'Formal Professional' },
  { key: 'friendly_professional', label: 'Friendly Professional' },
  { key: 'academic', label: 'Academic' },
  { key: 'corporate', label: 'Corporate' },
  { key: 'follow_up', label: 'Follow-up' },
  { key: 'request_permission', label: 'Request & Permission' },
  { key: 'thank_you', label: 'Thank You' },
  { key: 'application_internship', label: 'Application & Internship' },
  { key: 'custom', label: 'Custom' },
] as const;

const PROMPT_EXAMPLES = [
  'Write an email to my internship HR asking for clarification about the joining process.',
  'Prepare a professional email requesting permission for a college workshop.',
  'Write a follow-up email regarding my application.',
  'Generate a thank-you email after an interview.',
];

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function EmailsPage() {
  const [tab, setTab] = useState<'composer' | 'drafts' | 'queue' | 'automation'>('composer');
  const [loading, setLoading] = useState(true);
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);
  const [settings, setSettings] = useState<EmailAutomationSettings | null>(null);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [scheduled, setScheduled] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);

  // Composer state
  const [instruction, setInstruction] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [style, setStyle] = useState<string>('formal_professional');
  const [activeDraftId, setActiveDraftId] = useState<string | undefined>(undefined);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [contextUsed, setContextUsed] = useState<string[]>([]);
  const [generatingAction, setGeneratingAction] = useState<string | null>(null);

  // Schedule & send confirmation
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduleTime, setScheduleTime] = useState('09:00');
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [bannerMsg, setBannerMsg] = useState('');
  const [bannerErr, setBannerErr] = useState('');

  const loadHub = useCallback(async () => {
    try {
      const data = await api.get<any>('/api/emails/hub');
      setProviderStatus(data.providerStatus);
      setSettings(data.settings);
      setDrafts(data.drafts || []);
      setScheduled(data.scheduled || []);
      setTemplates(data.templates || []);
    } catch (err: any) {
      setBannerErr(err?.message || 'Failed to load Email Hub');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHub();
  }, [loadHub]);

  const runAiAction = async (action: 'generate' | 'regenerate' | 'improve' | 'shorten' | 'change_tone', overrideStyle?: string) => {
    const useStyle = overrideStyle || style;
    if (!instruction.trim() && !body.trim()) {
      setBannerErr('Enter an instruction or paste an email draft first.');
      return;
    }
    setBannerErr('');
    setBannerMsg('');
    setGeneratingAction(action);
    try {
      const res = await api.post<any>('/api/emails/generate', {
        instruction: instruction.trim(),
        recipientEmail: recipientEmail.trim(),
        recipientName: recipientName.trim(),
        style: useStyle,
        action,
        currentSubject: subject,
        currentBody: body,
      });
      setSubject(res.subject || '');
      setBody(res.body || '');
      if (res.style) setStyle(res.style);
      setMissingFields(res.missingFields || []);
      setContextUsed(res.contextUsed || []);
      setBannerMsg(`Email updated via ${res.providerUsed === 'aura_local_email_composer' ? 'AURA Smart Composer' : res.providerUsed}.`);
    } catch (err: any) {
      setBannerErr(err?.message || 'Could not generate email.');
    } finally {
      setGeneratingAction(null);
    }
  };

  const saveDraft = async () => {
    if (!subject.trim() || !body.trim()) {
      setBannerErr('Subject and email body are required to save a draft.');
      return;
    }
    setBannerErr('');
    setBannerMsg('');
    try {
      const res = await api.post<any>('/api/emails/drafts', {
        id: activeDraftId,
        recipient_email: recipientEmail.trim(),
        subject: subject.trim(),
        body_text: body.trim(),
        style,
        prompt_instruction: instruction.trim(),
        context_summary: contextUsed.join('; '),
      });
      setActiveDraftId(res.draft?.id);
      setBannerMsg('Draft saved securely to your account.');
      loadHub();
    } catch (err: any) {
      setBannerErr(err?.message || 'Failed to save draft.');
    }
  };

  const saveAsTemplate = async () => {
    if (!subject.trim() || !body.trim()) {
      setBannerErr('Generate or write a subject and body before saving as a template.');
      return;
    }
    setBannerErr('');
    try {
      await api.post('/api/emails/templates', {
        name: subject.trim().slice(0, 80),
        style,
        subject_template: subject.trim(),
        body_template: body.trim(),
      });
      setBannerMsg('Saved to Reusable Templates.');
      loadHub();
    } catch (err: any) {
      setBannerErr(err?.message || 'Failed to save template.');
    }
  };

  const copyToClipboard = async () => {
    const full = `Subject: ${subject}\n\n${body}`.trim();
    await navigator.clipboard.writeText(full).catch(() => {});
    setBannerMsg('Copied subject and body to clipboard.');
  };

  const executeSendNow = async () => {
    setConfirmSendOpen(false);
    setBannerErr('');
    setBannerMsg('');
    try {
      const res = await api.post<any>('/api/emails/send', {
        recipientEmail: recipientEmail.trim(),
        subject: subject.trim(),
        bodyText: body.trim(),
        draftId: activeDraftId,
        approved: true,
      });
      if (res.duplicatePrevented) {
        setBannerMsg('Duplicate send prevented — a matching email was already processed in the last 2 minutes.');
      } else if (res.record?.status === 'accepted') {
        setBannerMsg(`Email accepted by ${res.record.provider} (Message ID: ${res.record.provider_message_id}).`);
      } else {
        setBannerErr(res.record?.last_error || res.sendResult?.error || 'Email delivery failed.');
      }
      loadHub();
    } catch (err: any) {
      setBannerErr(err?.message || 'Send failed.');
    }
  };

  const executeSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerErr('');
    setBannerMsg('');
    try {
      const res = await api.post<any>('/api/emails/schedule', {
        recipientEmail: recipientEmail.trim(),
        subject: subject.trim(),
        bodyText: body.trim(),
        scheduledDate: scheduleDate,
        scheduledTime: scheduleTime,
        timezone: settings?.timezone || 'Asia/Kolkata',
        draftId: activeDraftId,
        approved: true,
      });
      setScheduleOpen(false);
      if (res.duplicatePrevented) {
        setBannerMsg('Duplicate schedule skipped — an identical pending email already exists for that slot.');
      } else {
        setBannerMsg(`Scheduled for ${scheduleDate} ${scheduleTime} (${settings?.timezone || 'Asia/Kolkata'}).`);
      }
      loadHub();
    } catch (err: any) {
      setBannerErr(err?.message || 'Could not schedule email.');
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setBannerErr('');
    setBannerMsg('');
    try {
      await api.patch('/api/emails/settings', settings);
      setBannerMsg('Email automation settings and category toggles saved.');
      loadHub();
    } catch (err: any) {
      setBannerErr(err?.message || 'Failed to save automation settings.');
    }
  };

  const runAutomationNow = async () => {
    setBannerErr('');
    setBannerMsg('');
    try {
      const res = await api.post<any>('/api/emails/automation/run', { force: true });
      setBannerMsg(
        `Automation scan complete: queued ${res.queuedTotal} reminder(s), processed ${res.processed}, accepted ${res.accepted}, failed ${res.failed}.`
      );
      loadHub();
    } catch (err: any) {
      setBannerErr(err?.message || 'Automation run failed.');
    }
  };

  const filteredQueue = scheduled.filter((item) => statusFilter === 'all' || item.status === statusFilter);

  const badgeVariantForStatus = (st: string) => {
    if (st === 'delivered' || st === 'accepted') return 'emerald';
    if (st === 'pending' || st === 'processing') return 'cyan';
    if (st === 'bounced' || st === 'failed') return 'rose';
    return 'slate';
  };

  if (loading) {
    return <div className="p-8 text-sm text-slate-400">Loading Email Studio & Automation...</div>;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        badge="AURA AI Email Studio & Automation"
        title="Intelligent Email System"
        subtitle="Generate context-grounded professional emails, manage drafts & templates, schedule authorized deliveries, and automate event-driven reminders."
        actions={
          <div className="flex flex-wrap gap-2">
            {(['composer', 'drafts', 'queue', 'automation'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={tab === t ? btnPrimary : btnSecondary}
              >
                {t === 'composer' && 'AI Composer'}
                {t === 'drafts' && `Drafts & Templates (${drafts.length})`}
                {t === 'queue' && `Queue & History (${scheduled.length})`}
                {t === 'automation' && 'Automation Rules'}
              </button>
            ))}
          </div>
        }
      />

      {/* Provider Status Banner */}
      {providerStatus && (
        <GlassCard
          className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            providerStatus.anyConfigured ? 'border-emerald-500/30' : 'border-amber-500/35 bg-amber-500/5'
          }`}
        >
          <div className="flex items-start gap-2.5 text-xs">
            {providerStatus.anyConfigured ? (
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-semibold">
                {providerStatus.anyConfigured
                  ? `Email Delivery Active via ${providerStatus.activeProvider.toUpperCase()} (${providerStatus.fromAddress})`
                  : 'External Email Provider Key Required for Real Inbox Delivery'}
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                {providerStatus.anyConfigured
                  ? 'Drafts, scheduling, retries, and provider message ID tracking are active.'
                  : providerStatus.misnamedEmail
                  ? 'Your "email" variable in Vercel does not hold a valid Resend (re_...) or Brevo (xkeysib-...) API key. Add RESEND_API_KEY (free, no card) and redeploy.'
                  : 'Add free-tier RESEND_API_KEY (100 emails/day, no card) or BREVO_API_KEY (300/day, no card) in Vercel Environment Variables to send real emails externally.'}
              </div>
            </div>
          </div>
          <Badge variant={providerStatus.anyConfigured ? 'emerald' : 'amber'}>
            {providerStatus.anyConfigured ? providerStatus.activeProvider.toUpperCase() : 'NO PROVIDER KEY'}
          </Badge>
        </GlassCard>
      )}

      {bannerMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {bannerMsg}
        </div>
      )}
      {bannerErr && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {bannerErr}
        </div>
      )}

      {/* TAB 1: AI COMPOSER */}
      {tab === 'composer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <GlassCard className="lg:col-span-5 p-5 space-y-4">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-500" /> AURA AI Email Writer
            </h2>

            <div className="space-y-1.5">
              <label className="text-xs font-medium">What should the email say?</label>
              <textarea
                rows={4}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="e.g., Write an email to my internship HR asking for clarification about the joining process."
                className={inputClass}
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {PROMPT_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setInstruction(ex)}
                  className="text-[11px] text-left px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/40"
                >
                  {ex}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Writing Style</label>
                <select value={style} onChange={(e) => setStyle(e.target.value)} className={inputClass}>
                  {STYLES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Recipient Name (Optional)</label>
                <input
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="e.g., Ms. Sharma / HOD CSE"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={generatingAction !== null}
                onClick={() => void runAiAction('generate')}
                className={btnPrimary}
              >
                <Sparkles className="w-4 h-4" />
                {generatingAction === 'generate' ? 'Generating...' : 'Generate AI Email'}
              </button>
              <button
                type="button"
                disabled={generatingAction !== null}
                onClick={() => void runAiAction('regenerate')}
                className={btnSecondary}
              >
                <RefreshCw className="w-3.5 h-3.5" /> Regenerate
              </button>
            </div>

            {contextUsed.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                <div className="text-[11px] font-mono uppercase text-slate-400">Saved Context Grounded</div>
                <div className="flex flex-wrap gap-1.5">
                  {contextUsed.map((c) => (
                    <Badge key={c} variant="cyan">
                      {c}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {missingFields.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-300 space-y-1">
                <div className="font-semibold">Fill these placeholders before sending:</div>
                <div className="flex flex-wrap gap-1">
                  {missingFields.map((f) => (
                    <code key={f} className="px-1.5 py-0.5 rounded bg-amber-500/15 font-mono text-[11px]">
                      {f}
                    </code>
                  ))}
                </div>
              </div>
            )}
          </GlassCard>

          <GlassCard className="lg:col-span-7 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Mail className="w-4 h-4 text-cyan-500" /> Email Editor & Delivery Controls
              </h2>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={generatingAction !== null || !body.trim()}
                  onClick={() => void runAiAction('improve')}
                  className={`${btnSecondary} text-xs py-1`}
                >
                  <Wand2 className="w-3.5 h-3.5 text-cyan-500" /> Improve
                </button>
                <button
                  type="button"
                  disabled={generatingAction !== null || !body.trim()}
                  onClick={() => void runAiAction('shorten')}
                  className={`${btnSecondary} text-xs py-1`}
                >
                  <Minimize2 className="w-3.5 h-3.5 text-violet-500" /> Shorten
                </button>
                <button
                  type="button"
                  disabled={generatingAction !== null || !body.trim()}
                  onClick={() => void runAiAction('change_tone', style)}
                  className={`${btnSecondary} text-xs py-1`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500" /> Change Tone
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Recipient Email</label>
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="hr@company.com"
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Subject</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Clear, professional subject line"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Email Body (Editable)</label>
              <textarea
                rows={12}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Generated email appears here. Review and edit every placeholder before sending."
                className={`${inputClass} font-sans leading-relaxed`}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void copyToClipboard()} className={btnSecondary}>
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
                <button type="button" onClick={() => void saveDraft()} className={btnSecondary}>
                  <Save className="w-3.5 h-3.5 text-cyan-500" /> Save Draft
                </button>
                <button type="button" onClick={() => void saveAsTemplate()} className={btnSecondary}>
                  <BookmarkPlus className="w-3.5 h-3.5 text-violet-500" /> Save Template
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setScheduleOpen((v) => !v)}
                  className={btnSecondary}
                >
                  <CalendarClock className="w-3.5 h-3.5 text-amber-500" /> Schedule
                </button>
                <button
                  type="button"
                  disabled={!recipientEmail.trim() || !subject.trim() || !body.trim()}
                  onClick={() => setConfirmSendOpen(true)}
                  className={btnPrimary}
                >
                  <Send className="w-3.5 h-3.5" /> Send Approved Email
                </button>
              </div>
            </div>

            {confirmSendOpen && (
              <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/35 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span>
                  Confirm sending to <strong>{recipientEmail}</strong>? External emails are only sent with your explicit approval.
                </span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => void executeSendNow()} className={btnPrimary}>
                    Confirm & Send
                  </button>
                  <button type="button" onClick={() => setConfirmSendOpen(false)} className={btnSecondary}>
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {scheduleOpen && (
              <form
                onSubmit={executeSchedule}
                className="p-4 rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-3"
              >
                <div className="space-y-1">
                  <label className="text-xs font-medium">Date</label>
                  <input
                    type="date"
                    value={scheduleDate}
                    onChange={(e) => setScheduleDate(e.target.value)}
                    className={inputClass}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Time ({settings?.timezone || 'Asia/Kolkata'})</label>
                  <input
                    type="time"
                    value={scheduleTime}
                    onChange={(e) => setScheduleTime(e.target.value)}
                    className={inputClass}
                    required
                  />
                </div>
                <button type="submit" className={btnPrimary}>
                  <CalendarClock className="w-3.5 h-3.5" /> Confirm Schedule
                </button>
              </form>
            )}
          </GlassCard>
        </div>
      )}

      {/* TAB 2: DRAFTS & TEMPLATES */}
      {tab === 'drafts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <GlassCard className="p-5 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <FileText className="w-4 h-4 text-cyan-500" /> Saved Email Drafts
            </h2>
            {drafts.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No drafts saved yet. Compose and save a draft in AI Composer.</p>
            ) : (
              drafts.map((d) => (
                <div
                  key={d.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{d.subject}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      To: {d.recipient_email || 'Unspecified'} · {d.style}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDraftId(d.id);
                        setRecipientEmail(d.recipient_email || '');
                        setSubject(d.subject || '');
                        setBody(d.body_text || '');
                        setStyle(d.style || 'formal_professional');
                        setInstruction(d.prompt_instruction || '');
                        setTab('composer');
                      }}
                      className={`${btnSecondary} text-xs py-1`}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.delete(`/api/emails/drafts/${d.id}`);
                        loadHub();
                      }}
                      aria-label="Delete draft"
                      className="p-1.5 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </GlassCard>

          <GlassCard className="p-5 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <BookmarkPlus className="w-4 h-4 text-violet-500" /> Reusable Templates
            </h2>
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{tpl.name}</div>
                  <div className="text-[11px] text-slate-500 truncate">{tpl.subject_template}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDraftId(undefined);
                      setSubject(tpl.subject_template);
                      setBody(tpl.body_template);
                      setStyle(tpl.style || 'formal_professional');
                      setTab('composer');
                    }}
                    className={`${btnSecondary} text-xs py-1`}
                  >
                    Use
                  </button>
                  {!tpl.is_default && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.delete(`/api/emails/templates/${tpl.id}`);
                        loadHub();
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </GlassCard>
        </div>
      )}

      {/* TAB 3: SCHEDULED QUEUE & DELIVERY HISTORY */}
      {tab === 'queue' && (
        <GlassCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-cyan-500" /> Scheduled Queue & Delivery History
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {['all', 'pending', 'accepted', 'delivered', 'bounced', 'failed', 'cancelled'].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-2.5 py-1 rounded-lg text-xs border ${
                    statusFilter === s
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-500 font-semibold'
                      : 'border-slate-300 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {filteredQueue.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No scheduled or sent emails matching this filter.</p>
          ) : (
            <div className="space-y-2.5">
              {filteredQueue.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold truncate">{item.subject}</span>
                      <Badge variant={badgeVariantForStatus(item.status)}>{item.status}</Badge>
                      <Badge variant="slate">{item.source_type}</Badge>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      To: {item.recipient_email} · Scheduled UTC: {item.scheduled_for_utc?.slice(0, 16).replace('T', ' ')} · Attempts: {item.attempts}/{item.max_attempts}
                      {item.provider_message_id ? ` · ID: ${item.provider_message_id}` : ''}
                    </div>
                    {item.last_error && (
                      <div className="text-[11px] text-rose-500">{item.last_error}</div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {item.status === 'pending' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.post(`/api/emails/scheduled/${item.id}/cancel`);
                          loadHub();
                        }}
                        className={`${btnSecondary} text-xs py-1`}
                      >
                        <XCircle className="w-3.5 h-3.5 text-rose-500" /> Cancel
                      </button>
                    )}
                    {(item.status === 'failed' || item.status === 'pending') && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.post(`/api/emails/scheduled/${item.id}/retry`);
                          loadHub();
                        }}
                        className={`${btnSecondary} text-xs py-1`}
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-cyan-500" /> Send / Retry Now
                      </button>
                    )}
                    {item.provider === 'resend' && item.provider_message_id && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.post(`/api/emails/scheduled/${item.id}/sync-status`);
                          loadHub();
                        }}
                        className={`${btnSecondary} text-xs py-1`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Sync Delivery Status
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {/* TAB 4: EVENT AUTOMATION & REMINDERS */}
      {tab === 'automation' && settings && (
        <form onSubmit={saveSettings} className="space-y-6">
          <GlassCard className="p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Automated Reminders & Event Workflows</h2>
                <p className="text-xs text-slate-500">
                  Executed server-side via Vercel hourly cron without keeping the browser open. Enable or disable any category anytime.
                </p>
              </div>
              <button type="button" onClick={() => void runAutomationNow()} className={btnSecondary}>
                <Play className="w-3.5 h-3.5 text-emerald-500" /> Run Automation Check Now
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium">Automation Recipient Email</label>
                <input
                  type="email"
                  value={settings.recipient_email}
                  onChange={(e) => setSettings({ ...settings, recipient_email: e.target.value })}
                  placeholder="your.email@gmail.com"
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Timezone</label>
                <input
                  value={settings.timezone}
                  onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Reminder Hour (Local)</label>
                <input
                  type="time"
                  value={settings.reminder_time}
                  onChange={(e) => setSettings({ ...settings, reminder_time: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Deadline Lead Days (1–14)</label>
                <input
                  type="number"
                  min={1}
                  max={14}
                  value={settings.lead_days}
                  onChange={(e) => setSettings({ ...settings, lead_days: Number(e.target.value) || 2 })}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              {[
                { key: 'deadlines_enabled', label: 'Upcoming Deadlines (Hackathons, Applications, Revisions)' },
                { key: 'tasks_milestones_enabled', label: 'Important Tasks & Project Milestones' },
                { key: 'goals_events_enabled', label: 'Personal Goals & Workshop Events' },
                { key: 'missed_activity_enabled', label: 'Missed Activity Nudge (only after 2 inactive days)' },
                { key: 'weekly_report_enabled', label: `Weekly Productivity Report (${WEEKDAYS[settings.weekly_report_day]})` },
                { key: 'monthly_report_enabled', label: `Monthly Progress Summary (Day ${settings.monthly_report_day})` },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-100/70 dark:bg-slate-900/60 text-xs font-medium cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean((settings as any)[item.key])}
                    onChange={(e) => setSettings({ ...settings, [item.key]: e.target.checked })}
                    className="accent-cyan-500"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <label className="flex items-center gap-2 text-xs text-rose-500 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.unsubscribed_all}
                  onChange={(e) => setSettings({ ...settings, unsubscribed_all: e.target.checked })}
                  className="accent-rose-500"
                />
                Unsubscribe / Pause All Automated &amp; Scheduled Emails
              </label>
              <button type="submit" className={btnPrimary}>
                <Save className="w-4 h-4" /> Save Automation Settings
              </button>
            </div>
          </GlassCard>
        </form>
      )}
    </div>
  );
}
