import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Cpu,
  Github,
  Linkedin,
  Globe,
  ExternalLink,
  Award,
  Trophy,
  Presentation,
  FolderGit2,
  Sparkles,
  Sun,
  Moon,
  Lock,
  LayoutDashboard,
} from 'lucide-react';
import { api } from '../lib/api';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { GlassCard, Badge, ProgressBar, SkeletonBlock, btnSecondary } from '../components/ui/Primitives';

function safeHref(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function PublicProfilePage({ featured = false }: { featured?: boolean }) {
  const { slug } = useParams<{ slug: string }>();
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const endpoint = featured
      ? '/api/public/featured'
      : slug
      ? `/api/public/profile/${encodeURIComponent(slug)}`
      : null;
    if (!endpoint) return;
    setLoading(true);
    setError('');
    api
      .get<any>(endpoint)
      .then(setData)
      .catch((err) => setError(err.message || 'Public profile not available'))
      .finally(() => setLoading(false));
  }, [slug, featured]);

  if (loading) {
    return (
      <div className="min-h-screen nexus-backdrop p-8 max-w-5xl mx-auto space-y-6">
        <SkeletonBlock className="h-48" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen nexus-backdrop flex items-center justify-center p-6">
        <GlassCard className="p-8 max-w-md text-center space-y-4">
          <Cpu className="w-8 h-8 text-cyan-500 mx-auto" />
          <h1 className="text-xl font-bold">Portfolio Unavailable</h1>
          <p className="text-xs text-slate-500">
            {error ||
              'This public portfolio is either private or does not exist. Viewers can only see portfolios explicitly published by the owner.'}
          </p>
          <div className="pt-2">
            <Link to="/login" className={`${btnSecondary} text-xs inline-flex items-center gap-1.5`}>
              <Lock className="w-3.5 h-3.5" /> Owner Sign In
            </Link>
          </div>
        </GlassCard>
      </div>
    );
  }

  const { profile, skills, courses, projects, hackathons, workshops, collaborations, achievements } = data;
  const eceSkills = skills.filter((s: any) => s.domain === 'ece');
  const aiAndOtherSkills = skills.filter((s: any) => s.domain !== 'ece');

  return (
    <div className="min-h-screen nexus-backdrop pb-16">
      <header className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-[#060913]/80 backdrop-blur-xl sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-mono text-cyan-600 dark:text-cyan-400">
            <Cpu className="w-4 h-4 shrink-0" />
            <span>NEXUS 2027 · Public Engineering Portfolio</span>
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800 text-[10px] text-slate-600 dark:text-slate-300">
              Read-Only Preview
            </span>
          </div>
          <div className="flex items-center gap-2">
            {user ? (
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs font-semibold text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/20"
              >
                <LayoutDashboard className="w-3.5 h-3.5" /> Open Owner Workspace
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold hover:border-cyan-500/40"
              >
                <Lock className="w-3.5 h-3.5 text-cyan-500" /> Owner Sign In
              </Link>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 space-y-8">
        {/* Hero */}
        <GlassCard className="p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-5">
            {safeHref(profile.avatar_url) ? (
              <img
                src={safeHref(profile.avatar_url)}
                alt={profile.full_name}
                className="w-20 h-20 rounded-2xl object-cover border border-cyan-500/30 shrink-0"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white text-2xl font-bold flex items-center justify-center shrink-0">
                {profile.full_name?.charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{profile.full_name}</h1>
              <p className="text-sm font-medium text-cyan-600 dark:text-cyan-400 mt-1">{profile.headline}</p>
              <p className="text-xs text-slate-500 mt-1">
                {[profile.degree, profile.branch, profile.college, profile.graduation_year ? `Class of ${profile.graduation_year}` : '']
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {profile.bio && <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 max-w-2xl">{profile.bio}</p>}
              {profile.career_vision && (
                <div className="mt-3 p-3 rounded-xl bg-cyan-500/5 border border-cyan-500/20 text-xs text-slate-700 dark:text-slate-200 max-w-2xl">
                  <strong className="text-cyan-600 dark:text-cyan-400">Career Vision:</strong> {profile.career_vision}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            {safeHref(profile.linkedin_url) && (
              <a
                href={safeHref(profile.linkedin_url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium hover:border-cyan-500/40"
              >
                <Linkedin className="w-4 h-4 text-blue-500" /> LinkedIn
              </a>
            )}
            {safeHref(profile.github_url) && (
              <a
                href={safeHref(profile.github_url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium hover:border-cyan-500/40"
              >
                <Github className="w-4 h-4" /> GitHub
              </a>
            )}
            {safeHref(profile.website_url) && (
              <a
                href={safeHref(profile.website_url)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium hover:border-cyan-500/40"
              >
                <Globe className="w-4 h-4 text-cyan-500" /> Website
              </a>
            )}
          </div>
        </GlassCard>

        {projects.length === 0 &&
          aiAndOtherSkills.length === 0 &&
          eceSkills.length === 0 &&
          hackathons.length === 0 &&
          workshops.length === 0 &&
          courses.length === 0 && (
            <GlassCard className="p-8 text-center text-sm text-slate-500">
              No projects or skills have been published yet. Sign in as the owner to mark items as public.
            </GlassCard>
          )}

        {/* Projects */}
        {projects.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <FolderGit2 className="w-5 h-5 text-cyan-500" /> Featured Engineering Projects
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {projects.map((p: any) => (
                <GlassCard key={p.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="cyan">{p.stage}</Badge>
                    {p.tags?.map((t: string) => (
                      <Badge key={t} variant="slate">{t}</Badge>
                    ))}
                  </div>
                  <h3 className="text-base font-bold">{p.title}</h3>
                  {p.problem_statement && <p className="text-xs text-slate-500">{p.problem_statement}</p>}
                  {p.description && <p className="text-xs text-slate-600 dark:text-slate-300">{p.description}</p>}
                  {(p.ai_integration || p.ece_integration) && (
                    <div className="text-xs space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                      {p.ai_integration && <div><strong>AI:</strong> {p.ai_integration}</div>}
                      {p.ece_integration && <div><strong>ECE:</strong> {p.ece_integration}</div>}
                    </div>
                  )}
                  <div className="flex gap-3 text-xs pt-1">
                    {safeHref(p.github_url) && (
                      <a href={safeHref(p.github_url)} target="_blank" rel="noopener noreferrer" className="text-cyan-500 hover:underline inline-flex items-center gap-1">
                        GitHub <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {safeHref(p.demo_url) && (
                      <a href={safeHref(p.demo_url)} target="_blank" rel="noopener noreferrer" className="text-cyan-500 hover:underline inline-flex items-center gap-1">
                        Demo <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </GlassCard>
              ))}
            </div>
          </section>
        )}

        {/* Technical Skills & ECE Integration */}
        {(aiAndOtherSkills.length > 0 || eceSkills.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {aiAndOtherSkills.length > 0 && (
              <GlassCard className="p-5 space-y-3">
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-cyan-500" /> AI &amp; Technical Skills
                </h2>
                <div className="space-y-2.5">
                  {aiAndOtherSkills.map((s: any) => (
                    <div key={s.id}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-medium">{s.name}</span>
                        <span className="font-mono text-slate-500">{s.level} · {s.current_proficiency}%</span>
                      </div>
                      <ProgressBar value={s.current_proficiency} heightClass="h-1.5" />
                    </div>
                  ))}
                </div>
              </GlassCard>
            )}

            {eceSkills.length > 0 && (
              <GlassCard className="p-5 space-y-3">
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-blue-500" /> AI + ECE Engineering Interests
                </h2>
                <div className="space-y-2.5">
                  {eceSkills.map((s: any) => (
                    <div key={s.id}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-medium">{s.name} ({s.module})</span>
                        <span className="font-mono text-slate-500">{s.current_proficiency}%</span>
                      </div>
                      <ProgressBar value={s.current_proficiency} heightClass="h-1.5" />
                    </div>
                  ))}
                </div>
              </GlassCard>
            )}
          </div>
        )}

        {/* Hackathons, Workshops, Certifications & Milestones */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {hackathons.length > 0 && (
            <GlassCard className="p-5 space-y-3">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" /> Hackathon Achievements
              </h2>
              {hackathons.map((h: any) => (
                <div key={h.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-semibold">{h.name}</span>
                    <Badge variant="emerald">{h.status}</Badge>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{h.organizer} {h.result && `· ${h.result}`}</div>
                </div>
              ))}
            </GlassCard>
          )}

          {workshops.length > 0 && (
            <GlassCard className="p-5 space-y-3">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Presentation className="w-4 h-4 text-emerald-500" /> AI Workshops Conducted
              </h2>
              {workshops.map((w: any) => (
                <div key={w.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-sm font-semibold">{w.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {w.organization} · {w.attendance_count} attendees
                  </div>
                  {w.outcomes && <p className="text-xs mt-1">{w.outcomes}</p>}
                </div>
              ))}
            </GlassCard>
          )}

          {courses.length > 0 && (
            <GlassCard className="p-5 space-y-3">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Award className="w-4 h-4 text-cyan-500" /> AI Learning Journey &amp; Certifications
              </h2>
              {courses.map((c: any) => (
                <div key={c.id} className="flex items-center justify-between text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold">{c.title}</div>
                    <div className="text-slate-500">{c.provider}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {c.certificate_earned && <Badge variant="emerald">Certified</Badge>}
                    <span className="font-mono">{c.completion_pct}%</span>
                  </div>
                </div>
              ))}
            </GlassCard>
          )}

          {(achievements.length > 0 || collaborations.length > 0) && (
            <GlassCard className="p-5 space-y-3">
              <h2 className="text-base font-bold">Verified Milestones &amp; Collaborations</h2>
              {achievements.map((a: any) => (
                <div key={a.id} className="p-2.5 rounded-xl bg-amber-500/5 border border-amber-500/20 text-xs">
                  <div className="font-semibold">{a.title}</div>
                  <div className="text-slate-500">{a.criteria_met}</div>
                </div>
              ))}
              {collaborations.map((col: any) => (
                <div key={col.id} className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                  <div className="font-semibold">{col.name} — {col.company}</div>
                  <div className="text-slate-500">{col.collaboration_opportunity}</div>
                </div>
              ))}
            </GlassCard>
          )}
        </div>
      </main>
    </div>
  );
}
