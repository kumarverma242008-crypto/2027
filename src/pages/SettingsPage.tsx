import React, { useState, useEffect } from 'react';
import { Settings, Globe, Download, Upload, Shield, ExternalLink, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { GlassCard, PageHeader, inputClass, btnPrimary, btnSecondary } from '../components/ui/Primitives';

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

export function SettingsPage() {
  const { refreshSession } = useAuth();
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
  });

  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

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
        });
      }
    });
  }, []);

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
      setMessage('Profile & public visibility settings saved.');
    } catch (err: any) {
      setError(err.message || 'Could not update profile');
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
        badge="Profile, Privacy & Recovery"
        title="Owner Profile & Public Portfolio Settings"
        subtitle="Manage your personal engineering identity, granular public profile visibility, security, and JSON backup/recovery."
        actions={
          form.slug && (
            <a href={`/profile/${form.slug}`} target="_blank" rel="noreferrer" className={btnPrimary}>
              <ExternalLink className="w-4 h-4" /> Open Public Profile
            </a>
          )
        }
      />

      {message && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-600 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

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

          <button type="submit" className={btnPrimary}>Save Profile Settings</button>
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
    </div>
  );
}
