import React, { useState, useEffect, useCallback } from 'react';
import {
  Brain,
  Plus,
  ExternalLink,
  Award,
  CheckSquare,
  Square,
  Trash2,
  Edit3,
  Radar,
  Clock,
  BookOpen,
  Newspaper,
} from 'lucide-react';
import { api } from '../lib/api';
import { AI_LEARNING_CATEGORIES, RELIABLE_TECH_SOURCES } from '../data/curriculum';
import type { CourseItem, TechRadarItem, LearningLogItem } from '../types/nexus';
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

const RINGS = [
  { key: 'emerging', label: 'Emerging Technologies', variant: 'violet' as const },
  { key: 'learning', label: 'Currently Learning', variant: 'cyan' as const },
  { key: 'practised', label: 'Already Practised', variant: 'emerald' as const },
  { key: 'explore', label: 'Needs Exploration', variant: 'amber' as const },
];

export function AcademyPage() {
  const [tab, setTab] = useState<'courses' | 'radar' | 'logs'>('courses');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [radarItems, setRadarItems] = useState<TechRadarItem[]>([]);
  const [logs, setLogs] = useState<LearningLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);
  const [courseForm, setCourseForm] = useState({
    category: 'ai_fundamentals',
    title: '',
    provider: '',
    url: '',
    completion_pct: 0,
    status: 'in_progress' as 'planned' | 'in_progress' | 'completed',
    certificate_earned: false,
    certificate_url: '',
    notes: '',
    objectivesText: '',
    resourcesText: '',
    lessonsText: '',
    exercises_notes: '',
    revision_reminder_date: '',
    is_public: false,
  });

  const [radarModalOpen, setRadarModalOpen] = useState(false);
  const [radarForm, setRadarForm] = useState({
    name: '',
    category: 'Generative AI',
    ring: 'learning' as TechRadarItem['ring'],
    description: '',
    source_url: '',
    source_name: '',
    published_date: '',
    is_update: false,
    notes: '',
  });

  const [logForm, setLogForm] = useState({
    course_id: '',
    topic: '',
    duration_minutes: 45,
    confidence_rating: 4,
    notes: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, rRes, lRes] = await Promise.all([
        api.get<{ courses: CourseItem[] }>('/api/learning/courses'),
        api.get<{ items: TechRadarItem[] }>('/api/learning/tech-radar'),
        api.get<{ logs: LearningLogItem[] }>('/api/learning/logs'),
      ]);
      setCourses(cRes.courses);
      setRadarItems(rRes.items);
      setLogs(lRes.logs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openNewCourse = (defaultCat = 'ai_fundamentals', defaultTitle = '') => {
    setEditingCourse(null);
    setCourseForm({
      category: defaultCat,
      title: defaultTitle,
      provider: '',
      url: '',
      completion_pct: 0,
      status: 'in_progress',
      certificate_earned: false,
      certificate_url: '',
      notes: '',
      objectivesText: '',
      resourcesText: '',
      lessonsText: '',
      exercises_notes: '',
      revision_reminder_date: '',
      is_public: false,
    });
    setCourseModalOpen(true);
  };

  const openEditCourse = (c: CourseItem) => {
    setEditingCourse(c);
    setCourseForm({
      category: c.category,
      title: c.title,
      provider: c.provider,
      url: c.url,
      completion_pct: c.completion_pct,
      status: c.status,
      certificate_earned: c.certificate_earned,
      certificate_url: c.certificate_url,
      notes: c.notes,
      objectivesText: c.objectives.join('\n'),
      resourcesText: c.resources.map((r) => `${r.label}|${r.url}`).join('\n'),
      lessonsText: c.lessons.map((l) => `${l.completed ? '[x] ' : ''}${l.title}`).join('\n'),
      exercises_notes: c.exercises_notes,
      revision_reminder_date: c.revision_reminder_date || '',
      is_public: c.is_public,
    });
    setCourseModalOpen(true);
  };

  const saveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    const objectives = courseForm.objectivesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const resources = courseForm.resourcesText
      .split('\n')
      .map((line) => {
        const [label, url] = line.split('|').map((s) => s.trim());
        return label ? { label, url: url || '' } : null;
      })
      .filter(Boolean);
    const lessons = courseForm.lessonsText
      .split('\n')
      .map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return null;
        const completed = trimmed.startsWith('[x]') || trimmed.startsWith('[X]');
        const title = trimmed.replace(/^\[[xX\s]\]\s*/, '');
        return { id: `l-${idx}-${Date.now()}`, title, completed };
      })
      .filter(Boolean);

    const payload = {
      category: courseForm.category,
      title: courseForm.title.trim(),
      provider: courseForm.provider.trim(),
      url: courseForm.url.trim(),
      completion_pct: Number(courseForm.completion_pct),
      status: courseForm.status,
      certificate_earned: courseForm.certificate_earned,
      certificate_url: courseForm.certificate_url.trim(),
      notes: courseForm.notes,
      objectives,
      resources,
      lessons,
      exercises_notes: courseForm.exercises_notes,
      revision_reminder_date: courseForm.revision_reminder_date || null,
      is_public: courseForm.is_public,
    };

    if (editingCourse) {
      await api.patch(`/api/learning/courses/${editingCourse.id}`, payload);
    } else {
      await api.post('/api/learning/courses', payload);
    }
    setCourseModalOpen(false);
    loadAll();
  };

  const toggleLesson = async (course: CourseItem, lessonId: string) => {
    const updatedLessons = course.lessons.map((l) =>
      l.id === lessonId ? { ...l, completed: !l.completed } : l
    );
    await api.patch(`/api/learning/courses/${course.id}`, { lessons: updatedLessons });
    loadAll();
  };

  const deleteCourse = async (id: string) => {
    await api.delete(`/api/learning/courses/${id}`);
    loadAll();
  };

  const saveRadarItem = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/api/learning/tech-radar', {
      ...radarForm,
      published_date: radarForm.published_date || null,
    });
    setRadarModalOpen(false);
    setRadarForm({
      name: '',
      category: 'Generative AI',
      ring: 'learning',
      description: '',
      source_url: '',
      source_name: '',
      published_date: '',
      is_update: false,
      notes: '',
    });
    loadAll();
  };

  const moveRadarRing = async (item: TechRadarItem, ring: TechRadarItem['ring']) => {
    await api.patch(`/api/learning/tech-radar/${item.id}`, { ring });
    loadAll();
  };

  const deleteRadarItem = async (id: string) => {
    await api.delete(`/api/learning/tech-radar/${id}`);
    loadAll();
  };

  const submitLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logForm.topic.trim()) return;
    await api.post('/api/learning/logs', {
      course_id: logForm.course_id || null,
      domain: 'ai',
      topic: logForm.topic.trim(),
      duration_minutes: Number(logForm.duration_minutes),
      confidence_rating: Number(logForm.confidence_rating),
      notes: logForm.notes,
    });
    setLogForm({ course_id: '', topic: '', duration_minutes: 45, confidence_rating: 4, notes: '' });
    loadAll();
  };

  const filteredCourses =
    catFilter === 'all' ? courses : courses.filter((c) => c.category === catFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        badge="AI Learning Academy"
        title="AI Engineering & Research Curriculum"
        subtitle="Track courses, certificates, lessons, practical exercises, revision reminders, and your AI Technology Radar — strictly from your real study activity."
        actions={
          <>
            <button type="button" onClick={() => setRadarModalOpen(true)} className={btnSecondary}>
              <Radar className="w-4 h-4 text-violet-500" /> Add to Tech Radar
            </button>
            <button type="button" onClick={() => openNewCourse()} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Add Course
            </button>
          </>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'courses', label: `Courses & Curriculum (${courses.length})`, icon: BookOpen },
          { key: 'radar', label: `AI Tech Radar & Updates (${radarItems.length})`, icon: Radar },
          { key: 'logs', label: `Study & Practice Logs (${logs.length})`, icon: Clock },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as any)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
                tab === t.key
                  ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-700 dark:text-cyan-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'courses' && (
        <div className="space-y-6">
          {/* Category Filter Pills */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCatFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                catFilter === 'all'
                  ? 'bg-slate-900 text-white dark:bg-cyan-500/20 dark:text-cyan-300 border-cyan-500/30'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500'
              }`}
            >
              All Categories
            </button>
            {AI_LEARNING_CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setCatFilter(c.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                  catFilter === c.key
                    ? 'bg-slate-900 text-white dark:bg-cyan-500/20 dark:text-cyan-300 border-cyan-500/30'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          {/* Curriculum Reference Map */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {AI_LEARNING_CATEGORIES.map((cat) => (
              <GlassCard key={cat.key} className="p-4">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
                    {cat.label}
                  </h3>
                  <button
                    type="button"
                    onClick={() => openNewCourse(cat.key)}
                    className="text-xs text-slate-500 hover:text-cyan-500"
                    title="Add course in this category"
                  >
                    + Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {cat.topics.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => openNewCourse(cat.key, topic)}
                      className="text-[11px] px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-900/70 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-300 border border-slate-200/80 dark:border-slate-800 text-left transition-colors"
                    >
                      {topic}
                    </button>
                  ))}
                </div>
              </GlassCard>
            ))}
          </div>

          {/* Saved Courses List */}
          {!loading && filteredCourses.length === 0 ? (
            <EmptyState
              icon={Brain}
              title="No courses recorded yet"
              description="Click any curriculum topic above or press Add Course to track a real course, lessons, notes, exercises, and certificates."
              action={
                <button type="button" onClick={() => openNewCourse()} className={btnPrimary}>
                  <Plus className="w-4 h-4" /> Record First Course
                </button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filteredCourses.map((course) => (
                <GlassCard key={course.id} className="p-5 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 mb-1.5">
                          <Badge variant="cyan">
                            {AI_LEARNING_CATEGORIES.find((c) => c.key === course.category)?.label || course.category}
                          </Badge>
                          {course.certificate_earned && (
                            <Badge variant="emerald">
                              <Award className="w-3 h-3 mr-1" /> Certified
                            </Badge>
                          )}
                          {course.is_public && <Badge variant="blue">Public</Badge>}
                        </div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">{course.title}</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {course.provider || 'Self-directed'}
                          {course.revision_reminder_date && ` · Revise by ${course.revision_reminder_date}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {course.url && (
                          <a
                            href={course.url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-cyan-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Open course link"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditCourse(course)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-cyan-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Edit course"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCourse(course.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 hover:bg-rose-500/10"
                          title="Delete course"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3">
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-500 capitalize">{course.status.replace('_', ' ')}</span>
                        <span className="font-mono font-semibold">{course.completion_pct}%</span>
                      </div>
                      <ProgressBar value={course.completion_pct} />
                    </div>

                    {course.lessons.length > 0 && (
                      <div className="mt-4 space-y-1.5 max-h-36 overflow-y-auto pr-1">
                        <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Lessons</div>
                        {course.lessons.map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => toggleLesson(course, l.id)}
                            className="w-full flex items-center gap-2 text-xs text-left py-1 hover:text-cyan-500"
                          >
                            {l.completed ? (
                              <CheckSquare className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span className={l.completed ? 'line-through text-slate-400' : ''}>{l.title}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {course.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-3 line-clamp-2">{course.notes}</p>
                    )}
                  </div>

                  {course.resources.length > 0 && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
                      {course.resources.map((r, i) => (
                        <a
                          key={i}
                          href={r.url || '#'}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1"
                        >
                          {r.label} <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  )}
                </GlassCard>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'radar' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {RINGS.map((ring) => {
              const items = radarItems.filter((i) => i.ring === ring.key && !i.is_update);
              return (
                <GlassCard key={ring.key} className="p-4 flex flex-col">
                  <div className="flex items-center justify-between mb-3">
                    <Badge variant={ring.variant}>{ring.label}</Badge>
                    <span className="text-xs font-mono text-slate-500">{items.length}</span>
                  </div>
                  <div className="space-y-2.5 flex-1">
                    {items.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4 text-center">No technologies in this ring yet.</p>
                    ) : (
                      items.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl bg-slate-100/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-semibold">{item.name}</div>
                              <div className="text-[11px] text-slate-500">{item.category}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => deleteRadarItem(item.id)}
                              className="text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {item.description && (
                            <p className="text-xs text-slate-600 dark:text-slate-400">{item.description}</p>
                          )}
                          <select
                            value={item.ring}
                            onChange={(e) => moveRadarRing(item, e.target.value as any)}
                            className="w-full text-[11px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                          >
                            {RINGS.map((r) => (
                              <option key={r.key} value={r.key}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))
                    )}
                  </div>
                </GlassCard>
              );
            })}
          </div>

          {/* Verified Tech Updates & Sources */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <GlassCard className="lg:col-span-7 p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold flex items-center gap-2">
                  <Newspaper className="w-4 h-4 text-cyan-500" /> Saved Technology Updates
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setRadarForm((f) => ({ ...f, is_update: true }));
                    setRadarModalOpen(true);
                  }}
                  className={btnSecondary}
                >
                  <Plus className="w-4 h-4" /> Log Verified Update
                </button>
              </div>
              {radarItems.filter((i) => i.is_update).length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  Save verified AI/ECE engineering releases with their official source URLs here. NEXUS 2027 never
                  fabricates technology announcements.
                </p>
              ) : (
                <div className="space-y-3">
                  {radarItems
                    .filter((i) => i.is_update)
                    .map((u) => (
                      <div
                        key={u.id}
                        className="p-3.5 rounded-xl bg-slate-100/70 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold">{u.name}</span>
                            {u.published_date && (
                              <span className="text-[11px] font-mono text-slate-500">{u.published_date}</span>
                            )}
                          </div>
                          {u.description && <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{u.description}</p>}
                          {u.source_url && (
                            <a
                              href={u.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-cyan-500 hover:underline mt-1.5"
                            >
                              {u.source_name || u.source_url} <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteRadarItem(u.id)}
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </GlassCard>

            <GlassCard className="lg:col-span-5 p-5">
              <h3 className="text-base font-semibold mb-3">Reliable Official Sources</h3>
              <div className="space-y-2.5">
                {RELIABLE_TECH_SOURCES.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-cyan-500/40 transition-colors"
                  >
                    <div className="flex items-center justify-between text-sm font-medium text-cyan-600 dark:text-cyan-400">
                      <span>{src.name}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{src.topic}</p>
                  </a>
                ))}
              </div>
            </GlassCard>
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <GlassCard className="lg:col-span-5 p-5">
            <h3 className="text-base font-semibold mb-4">Log Study or Practical Exercise</h3>
            <form onSubmit={submitLog} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Course (Optional)</label>
                <select
                  value={logForm.course_id}
                  onChange={(e) => setLogForm({ ...logForm, course_id: e.target.value })}
                  className={inputClass}
                >
                  <option value="">General AI Study</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Topic / Exercise</label>
                <input
                  required
                  value={logForm.topic}
                  onChange={(e) => setLogForm({ ...logForm, topic: e.target.value })}
                  placeholder="e.g., Built vector chunking pipeline in Python"
                  className={inputClass}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Minutes</label>
                  <input
                    type="number"
                    min={5}
                    max={600}
                    value={logForm.duration_minutes}
                    onChange={(e) => setLogForm({ ...logForm, duration_minutes: Number(e.target.value) })}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Confidence (1–5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={logForm.confidence_rating}
                    onChange={(e) => setLogForm({ ...logForm, confidence_rating: Number(e.target.value) })}
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Key Takeaway</label>
                <textarea
                  rows={3}
                  value={logForm.notes}
                  onChange={(e) => setLogForm({ ...logForm, notes: e.target.value })}
                  placeholder="What clicked? What needs revision?"
                  className={inputClass}
                />
              </div>
              <button type="submit" className={`${btnPrimary} w-full`}>
                Save Study Session
              </button>
            </form>
          </GlassCard>

          <GlassCard className="lg:col-span-7 p-5">
            <h3 className="text-base font-semibold mb-4">Recent Study Sessions</h3>
            {logs.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No sessions logged yet.</p>
            ) : (
              <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                {logs.map((l) => (
                  <div
                    key={l.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 flex items-start justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant="cyan">{l.domain.toUpperCase()}</Badge>
                        <span className="text-sm font-semibold">{l.topic}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1 font-mono">
                        {l.logged_at} · {l.duration_minutes} min · Confidence {l.confidence_rating}/5
                      </div>
                      {l.notes && <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5">{l.notes}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* Course Modal */}
      <Modal
        open={courseModalOpen}
        onClose={() => setCourseModalOpen(false)}
        title={editingCourse ? 'Edit Course' : 'Add Course to AI Academy'}
        subtitle="Record real courses, lessons, practical exercises, resources, and certificates."
      >
        <form onSubmit={saveCourse} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Category</label>
              <select
                value={courseForm.category}
                onChange={(e) => setCourseForm({ ...courseForm, category: e.target.value })}
                className={inputClass}
              >
                {AI_LEARNING_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Course Title</label>
              <input
                required
                value={courseForm.title}
                onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
                placeholder="e.g., CS224N / DeepLearning.AI RAG"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Provider</label>
              <input
                value={courseForm.provider}
                onChange={(e) => setCourseForm({ ...courseForm, provider: e.target.value })}
                placeholder="Coursera, NPTEL, Fast.ai, Docs..."
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Course URL</label>
              <input
                value={courseForm.url}
                onChange={(e) => setCourseForm({ ...courseForm, url: e.target.value })}
                placeholder="https://..."
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Completion ({courseForm.completion_pct}%)</label>
              <input
                type="range"
                min={0}
                max={100}
                value={courseForm.completion_pct}
                onChange={(e) => setCourseForm({ ...courseForm, completion_pct: Number(e.target.value) })}
                className="w-full accent-cyan-500 mt-2"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Status</label>
              <select
                value={courseForm.status}
                onChange={(e) => setCourseForm({ ...courseForm, status: e.target.value as any })}
                className={inputClass}
              >
                <option value="planned">Planned</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Revision Reminder Date</label>
              <input
                type="date"
                value={courseForm.revision_reminder_date}
                onChange={(e) => setCourseForm({ ...courseForm, revision_reminder_date: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Lessons (one per line; prefix `[x] ` if done)</label>
              <textarea
                rows={4}
                value={courseForm.lessonsText}
                onChange={(e) => setCourseForm({ ...courseForm, lessonsText: e.target.value })}
                placeholder="[x] Module 1: Attention mechanism&#10;Module 2: Multi-head attention"
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Learning Objectives (one per line)</label>
              <textarea
                rows={4}
                value={courseForm.objectivesText}
                onChange={(e) => setCourseForm({ ...courseForm, objectivesText: e.target.value })}
                placeholder="Implement scaled dot-product attention from scratch"
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Important Resources (one per line: `Label | URL`)</label>
            <textarea
              rows={2}
              value={courseForm.resourcesText}
              onChange={(e) => setCourseForm({ ...courseForm, resourcesText: e.target.value })}
              placeholder="Attention Paper | https://arxiv.org/abs/1706.03762"
              className={inputClass}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Notes &amp; Practical Exercises</label>
            <textarea
              rows={3}
              value={courseForm.notes}
              onChange={(e) => setCourseForm({ ...courseForm, notes: e.target.value })}
              placeholder="Key insights, code repos, or exercises completed..."
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={courseForm.certificate_earned}
                onChange={(e) => setCourseForm({ ...courseForm, certificate_earned: e.target.checked })}
                className="accent-cyan-500"
              />
              Certificate Earned
            </label>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={courseForm.is_public}
                onChange={(e) => setCourseForm({ ...courseForm, is_public: e.target.checked })}
                className="accent-cyan-500"
              />
              Show on Public Profile
            </label>
          </div>

          {courseForm.certificate_earned && (
            <div className="space-y-1">
              <label className="text-xs font-medium">Certificate URL</label>
              <input
                value={courseForm.certificate_url}
                onChange={(e) => setCourseForm({ ...courseForm, certificate_url: e.target.value })}
                placeholder="https://..."
                className={inputClass}
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCourseModalOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editingCourse ? 'Update Course' : 'Save Course'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Tech Radar / Update Modal */}
      <Modal
        open={radarModalOpen}
        onClose={() => setRadarModalOpen(false)}
        title={radarForm.is_update ? 'Log Verified Technology Update' : 'Add to AI Technology Radar'}
      >
        <form onSubmit={saveRadarItem} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Technology / Release Name</label>
              <input
                required
                value={radarForm.name}
                onChange={(e) => setRadarForm({ ...radarForm, name: e.target.value })}
                placeholder="e.g., Model Context Protocol (MCP)"
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Category</label>
              <input
                value={radarForm.category}
                onChange={(e) => setRadarForm({ ...radarForm, category: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Radar Ring</label>
              <select
                value={radarForm.ring}
                onChange={(e) => setRadarForm({ ...radarForm, ring: e.target.value as any })}
                className={inputClass}
              >
                {RINGS.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Source Name (if update)</label>
              <input
                value={radarForm.source_name}
                onChange={(e) => setRadarForm({ ...radarForm, source_name: e.target.value })}
                placeholder="Official Docs / Blog"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Source URL</label>
              <input
                value={radarForm.source_url}
                onChange={(e) => setRadarForm({ ...radarForm, source_url: e.target.value })}
                placeholder="https://..."
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Published Date</label>
              <input
                type="date"
                value={radarForm.published_date}
                onChange={(e) => setRadarForm({ ...radarForm, published_date: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Description / Why it matters</label>
            <textarea
              rows={3}
              value={radarForm.description}
              onChange={(e) => setRadarForm({ ...radarForm, description: e.target.value })}
              className={inputClass}
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={radarForm.is_update}
              onChange={(e) => setRadarForm({ ...radarForm, is_update: e.target.checked })}
              className="accent-cyan-500"
            />
            Show in Technology Updates Feed
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRadarModalOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Save Item
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
