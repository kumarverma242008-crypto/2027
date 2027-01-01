import React, { useState, useEffect, useCallback } from 'react';
import {
  Settings,
  Globe,
  Download,
  Upload,
  Shield,
  ExternalLink,
  CheckCircle2,
  Mail,
  Send,
  Eye,
  Clock,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  GlassCard,
  PageHeader,
  Badge,
  Modal,
  inputClass,
  btnPrimary,
  btnSecondary,
} from '../components/ui/Primitives';

const PUBLIC_SECTION_OPTIONS = [
  { key: 'bio', label: 'Professional Introduction & Bio' },
  { key: 'vision', label: 'Career Vision' },
  { key: 'skills', label: 'Technical AI & Personal Skills' },
  { key: 'ece', label: 'ECE Integration Interests' },
  { key: 'courses', label: 'AI Learning Journey' },
  { key: 'certifications', label: 'Certifications' },
  { key: 'projects', label: 'Published Projects' },
  { key: 'hackathons', label: 'Hackathon Achievements' },
  { key: 'workshops', label: 'Workshops Conducted' },
  { key: 'collaborations', label: 'Public Collaborations' },
  { key: 'milestones', label: 'Professional Milestones' },
  { key: 'contact', label: 'LinkedIn, GitHub & Website Links' },
];

const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Asia/Singapore',
];

export function SettingsPage() {
  const { refreshSession } = useAuth();
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';

  const [form, setForm] = useState({
    full_name: '',
    slug: '',
    headline: '',
    bio: '',
    career_vision: '',
    avatar_url: '',
    college: '',
    degree: 'B.Tech',
    branch: 'Electronics & Communication Engineering',
    graduation_year: 2028,
    location: '',
    linkedin_url: '',
    github_url: '',
    website_url: '',
    public_enabled: true,
    public_sections: {} as Record<string, boolean>,
    notification_email: '',
    digest_timezone: browserTz,
    morning_digest_enabled: true,
    morning_digest_time: '08:00',
    evening_digest_enabled: true,
    evening_digest_time: '20:00',
  });

  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewData, setPreviewData] = useState<any>(null);
  const [digestLogs, setDigestLogs] = useState<any[]>([]);
  const [sendingType, setSendingType] = useState<'morning' | 'evening' | null>(null);

  const loadDigestLogs = useCallback(async () => {
    try {
      const res = await api.get<{ logs: any[] }>('/api/digests/logs');
      setDigestLogs(res.logs);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    api.get<{ user: any; profile: any }>('/api/profile').then((res) => {
      if (res.profile) {
        setForm({
          full_name: res.user?.fullName || '',
          slug: res.profile.slug || '',
          headline: res.profile.headline || '',
          bio: res.profile.bio || '',
          career_vision: res.profile.career_vision || '',
          avatar_url: res.profile.avatar_url || '',
          college: res.profile.college || '',
          degree: res.profile.degree || 'B.Tech',
          branch: res.profile.branch || '',
          graduation_year: res.profile.graduation_year || 2028,
          location: res.profile.location || '',
          linkedin_url: res.profile.linkedin_url || '',
          github_url: res.profile.github_url || '',
          website_url: res.profile.website_url || '',
          public_enabled: Boolean(res.profile.public_enabled),
          public_sections: res.profile.public_sections || {},
          notification_email: res.profile.notification_email || res.user?.email || '',
          digest_timezone: res.profile.digest_timezone || browserTz,
          morning_digest_enabled: res.profile.morning_digest_enabled !== false,
          morning_digest_time: res.profile.morning_digest_time || '08:00',
          evening_digest_enabled: res.profile.evening_digest_enabled !== false,
          evening_digest_time: res.profile.evening_digest_time || '20:00',
        });
      }
    });
    loadDigestLogs();
  }, [browserTz, loadDigestLogs]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      await api.patch('/api/profile', {
        ...form,
        graduation_year: Number(form.graduation_year) || null,
      });
      await refreshSession();
      setMessage('Profile, email digest schedule & public visibility settings saved.');
    } catch (err: any) {
      setError(err.message || 'Could not update profile');
    }
  };

  const previewDigest = async (type: 'morning' | 'evening') => {
    const res = await api.get<any>(`/api/digests/preview?type=${type}`);
    setPreviewData(res);
    setPreviewOpen(true);
  };

  const sendDigestNow = async (type: 'morning' | 'evening') => {
    setMessage('');
    setError('');
    setSendingType(type);
    try {
      // Save latest email/timezone before sending
      await api.patch('/api/profile', {
        notification_email: form.notification_email,
        digest_timezone: form.digest_timezone,
        morning_digest_enabled: form.morning_digest_enabled,
        evening_digest_enabled: form.evening_digest_enabled,
      });
      const res = await api.post<any>('/api/digests/send-test', { type });
      if (res.status === 'sent' || res.status === 'accepted') {
        setMessage(`${type === 'morning' ? '8:00 AM Morning Brief' : '8:00 PM Evening Analysis'} accepted for delivery to ${res.recipient}.`);
      } else {
        setMessage(
          res.errorMessage ||
            `Digest generated and saved to your delivery log (configure RESEND_API_KEY in Vercel to dispatch external emails).`
        );
      }
      loadDigestLogs();
    } catch (err: any) {
      setError(err.message || 'Failed to send digest');
    } finally {
      setSendingType(null);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      await api.post('/api/auth/change-password', pwForm);
      setPwForm({ currentPassword: '', newPassword: '' });
      setMessage('Password updated successfully.');
    } catch (err: any) {
      setError(err.message || 'Password change failed');
    }
  };

  const exportBackup = async () => {
    const res = await fetch('/api/profile/backup/export', { credentials: 'include' });
    const text = await res.text();
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-2027-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const restoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setMessage('');
    try {
      const json = JSON.parse(await file.text());
      await api.post('/api/profile/backup/restore', json);
      setMessage('Backup restored successfully.');
    } catch (err: any) {
      setError(err.message || 'Invalid backup file');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Profile, Email Digests & Privacy"
        title="Profile, Daily 8 AM / 8 PM Email Updates & Settings"
        subtitle="Configure your email for automated 8:00 AM morning progress briefs and 8:00 PM evening daily work analysis, plus public portfolio controls and backups."
        actions={
          form.slug && (
            <a href={`/profile/${form.slug}`} target="_blank" rel="noreferrer" className={btnPrimary}>
              <ExternalLink className="w-4 h-4" /> Open Public Profile
            </a>
          )
        }
      />

      {message && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Daily 8:00 AM & 8:00 PM Email Digest Configuration */}
      <GlassCard className="p-6 space-y-5 border-cyan-500/25">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Mail className="w-4 h-4 text-cyan-500" /> Daily Email Updates (8:00 AM &amp; 8:00 PM)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              8:00 AM sends yesterday&apos;s completed work + today&apos;s priorities &amp; thoughts. 8:00 PM sends a
              complete analysis of today&apos;s work and tomorrow&apos;s focus.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => previewDigest('morning')} className={btnSecondary}>
              <Eye className="w-3.5 h-3.5 text-cyan-500" /> Preview 8 AM
            </button>
            <button type="button" onClick={() => previewDigest('evening')} className={btnSecondary}>
              <Eye className="w-3.5 h-3.5 text-violet-500" /> Preview 8 PM
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5 space-y-1">
            <label className="text-xs font-medium">Notification Email Address</label>
            <input
              type="email"
              value={form.notification_email}
              onChange={(e) => setForm({ ...form, notification_email: e.target.value })}
              placeholder="your.email@gmail.com"
              className={inputClass}
            />
          </div>
          <div className="md:col-span-3 space-y-1">
            <label className="text-xs font-medium">Timezone</label>
            <select
              value={form.digest_timezone}
              onChange={(e) => setForm({ ...form, digest_timezone: e.target.value })}
              className={inputClass}
            >
              {Array.from(new Set([browserTz, ...COMMON_TIMEZONES])).map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={sendingType !== null}
              onClick={() => sendDigestNow('morning')}
              className={`${btnSecondary} flex-1 text-xs`}
            >
              <Send className="w-3.5 h-3.5 text-cyan-500" />
              {sendingType === 'morning' ? 'Sending...' : 'Send 8 AM Test'}
            </button>
            <button
              type="button"
              disabled={sendingType !== null}
              onClick={() => sendDigestNow('evening')}
              className={`${btnSecondary} flex-1 text-xs`}
            >
              <Send className="w-3.5 h-3.5 text-violet-500" />
              {sendingType === 'evening' ? 'Sending...' : 'Send 8 PM Test'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-100/70 dark:bg-slate-900/60">
            <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={form.morning_digest_enabled}
                onChange={(e) => setForm({ ...form, morning_digest_enabled: e.target.checked })}
                className="accent-cyan-500"
              />
              <span>
                <strong>Morning Brief (8:00 AM)</strong> — Previous progress &amp; today&apos;s plan
              </span>
            </label>
            <span className="text-xs font-mono text-cyan-600 dark:text-cyan-400 flex items-center gap-1">
              <Clock className="w-3 h-3" /> {form.morning_digest_time}
            </span>
          </div>

          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-100/70 dark:bg-slate-900/60">
            <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={form.evening_digest_enabled}
                onChange={(e) => setForm({ ...form, evening_digest_enabled: e.target.checked })}
                className="accent-violet-500"
              />
              <span>
                <strong>Evening Analysis (8:00 PM)</strong> — Daily work review &amp; insights
              </span>
            </label>
            <span className="text-xs font-mono text-violet-600 dark:text-violet-400 flex items-center gap-1">
              <Clock className="w-3 h-3" /> {form.evening_digest_time}
            </span>
          </div>
        </div>

        {digestLogs.length > 0 && (
          <div className="pt-2 space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Recent Digest Activity
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {digestLogs.slice(0, 4).map((l) => (
                <div
                  key={l.id}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{l.subject}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {l.recipient_email || 'No recipient'} · {l.sent_for_date}
                    </div>
                  </div>
                  <Badge variant={l.status === 'sent' ? 'emerald' : l.status === 'failed' ? 'rose' : 'amber'}>
                    {l.status}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </GlassCard>

      <form onSubmit={saveProfile} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <GlassCard className="lg:col-span-7 p-6 space-y-4">
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Settings className="w-4 h-4 text-cyan-500" /> Identity &amp; Academic Details
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Full Name</label>
              <input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Public URL Slug (/profile/...)</label>
              <input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} className={inputClass} />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Professional Headline</label>
            <input value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} className={inputClass} />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Professional Introduction / Bio</label>
            <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} className={inputClass} />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Career Vision</label>
            <textarea rows={2} value={form.career_vision} onChange={(e) => setForm({ ...form, career_vision: e.target.value })} className={inputClass} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">College</label>
              <input value={form.college} onChange={(e) => setForm({ ...form, college: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Branch</label>
              <input value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Graduation Year</label>
              <input type="number" value={form.graduation_year} onChange={(e) => setForm({ ...form, graduation_year: Number(e.target.value) })} className={inputClass} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">LinkedIn URL</label>
              <input value={form.linkedin_url} onChange={(e) => setForm({ ...form, linkedin_url: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">GitHub URL</label>
              <input value={form.github_url} onChange={(e) => setForm({ ...form, github_url: e.target.value })} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Photo Avatar URL</label>
              <input value={form.avatar_url} onChange={(e) => setForm({ ...form, avatar_url: e.target.value })} className={inputClass} />
            </div>
          </div>

          <button type="submit" className={btnPrimary}>Save All Profile &amp; Email Settings</button>
        </GlassCard>

        <GlassCard className="lg:col-span-5 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Globe className="w-4 h-4 text-cyan-500" /> Public Profile Visibility
            </h3>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={form.public_enabled}
                onChange={(e) => setForm({ ...form, public_enabled: e.target.checked })}
                className="accent-cyan-500"
              />
              Enabled
            </label>
          </div>
          <p className="text-xs text-slate-500">
            Private notes, AI mentor conversations, and career application details are NEVER exposed publicly. Choose
            which opted-in sections appear on `/profile/{form.slug}`:
          </p>
          <div className="space-y-2">
            {PUBLIC_SECTION_OPTIONS.map((opt) => (
              <label key={opt.key} className="flex items-center gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.public_sections[opt.key] !== false}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      public_sections: { ...form.public_sections, [opt.key]: e.target.checked },
                    })
                  }
                  className="accent-cyan-500"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </GlassCard>
      </form>

      {/* Security & Backup */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GlassCard className="p-6 space-y-4">
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-500" /> Change Password
          </h3>
          <form onSubmit={changePassword} className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Current Password</label>
              <input
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">New Password (min 8 chars)</label>
              <input
                type="password"
                required
                minLength={8}
                value={pwForm.newPassword}
                onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                className={inputClass}
              />
            </div>
            <button type="submit" className={btnSecondary}>Update Password</button>
          </form>
        </GlassCard>

        <GlassCard className="p-6 space-y-4">
          <h3 className="text-base font-semibold">Backup &amp; Recovery Strategy</h3>
          <p className="text-xs text-slate-500">
            Export your entire NEXUS 2027 workspace (goals, projects, courses, skills, reviews, hackathons, workshops,
            contacts, and applications) as portable JSON, or restore from a previous backup snapshot.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={exportBackup} className={btnPrimary}>
              <Download className="w-4 h-4" /> Export Full JSON Backup
            </button>
            <label className={`${btnSecondary} cursor-pointer`}>
              <Upload className="w-4 h-4" /> Restore from JSON
              <input type="file" accept="application/json" onChange={restoreBackup} className="hidden" />
            </label>
          </div>
        </GlassCard>
      </div>

      {/* Email Format Preview Modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={previewData?.digest?.subject || 'Email Digest Preview'}
        subtitle={`Recipient: ${previewData?.recipientEmail || 'Add notification email above'} · Resend API: ${
          previewData?.resendConfigured ? 'Configured' : 'Set RESEND_API_KEY in Vercel env vars'
        }`}
        maxWidth="max-w-3xl"
      >
        {previewData?.digest && (
          <div className="space-y-4">
            <div
              className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800"
              dangerouslySetInnerHTML={{ __html: previewData.digest.html }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
