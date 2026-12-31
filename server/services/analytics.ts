import { getDb } from '../db/database.js';

export interface DomainProgressItem {
  key: string;
  label: string;
  score: number;
  detail: string;
}

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function computeStreak(dates: string[]): number {
  if (dates.length === 0) return 0;
  const uniqueDays = Array.from(new Set(dates.map((d) => d.slice(0, 10)))).sort().reverse();
  const todayStr = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

  if (uniqueDays[0] !== todayStr && uniqueDays[0] !== yesterday) {
    return 0;
  }

  let streak = 0;
  let expected = new Date(uniqueDays[0] + 'T00:00:00Z');
  for (const day of uniqueDays) {
    const expectedStr = expected.toISOString().slice(0, 10);
    if (day === expectedStr) {
      streak++;
      expected = new Date(expected.getTime() - 86400000);
    } else {
      break;
    }
  }
  return streak;
}

export function computeUserAnalytics(userId: string) {
  const db = getDb();

  const courses = db.prepare('SELECT * FROM courses WHERE user_id = ?').all(userId) as any[];
  const skills = db.prepare('SELECT * FROM skills WHERE user_id = ?').all(userId) as any[];
  const logs = db.prepare('SELECT * FROM learning_logs WHERE user_id = ? ORDER BY logged_at DESC').all(userId) as any[];
  const goals = db.prepare('SELECT * FROM goals WHERE user_id = ?').all(userId) as any[];
  const tasks = db.prepare('SELECT * FROM tasks WHERE user_id = ?').all(userId) as any[];
  const projects = db.prepare('SELECT * FROM projects WHERE user_id = ?').all(userId) as any[];
  const hackathons = db.prepare('SELECT * FROM hackathons WHERE user_id = ?').all(userId) as any[];
  const workshops = db.prepare('SELECT * FROM workshops WHERE user_id = ?').all(userId) as any[];
  const contacts = db.prepare('SELECT * FROM contacts WHERE user_id = ?').all(userId) as any[];
  const careerApps = db.prepare('SELECT * FROM career_applications WHERE user_id = ?').all(userId) as any[];
  const dailyReviews = db
    .prepare('SELECT * FROM daily_reviews WHERE user_id = ? ORDER BY review_date DESC')
    .all(userId) as any[];
  const achievements = db
    .prepare('SELECT * FROM achievements WHERE user_id = ? ORDER BY unlocked_at DESC')
    .all(userId) as any[];

  // Streak from learning_logs + daily_reviews + completed tasks
  const activityDates: string[] = [
    ...logs.map((l) => l.logged_at),
    ...dailyReviews.map((r) => r.review_date),
    ...tasks.filter((t) => t.completed && t.completed_at).map((t) => t.completed_at.slice(0, 10)),
  ];
  const learningStreak = computeStreak(activityDates);

  // Weekly productivity (last 7 days)
  const now = new Date();
  const sevenDaysAgoStr = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);
  const weekLogs = logs.filter((l) => l.logged_at >= sevenDaysAgoStr);
  const weekTasksDone = tasks.filter(
    (t) => t.completed && t.completed_at && t.completed_at.slice(0, 10) >= sevenDaysAgoStr
  ).length;
  const weekMinutes = weekLogs.reduce((acc, l) => acc + (Number(l.duration_minutes) || 0), 0);
  const weekReviews = dailyReviews.filter((r) => r.review_date >= sevenDaysAgoStr).length;

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.completed).length;
  const todayStr = now.toISOString().slice(0, 10);
  const todayTasks = tasks.filter(
    (t) => t.scheduled_for_today === 1 || (t.due_date && t.due_date.slice(0, 10) === todayStr)
  );

  // 9 Domain Scores (strictly derived from real saved user data)
  const aiCourses = courses.filter((c) => c.category !== 'ece');
  const aiSkills = skills.filter((s) => s.domain === 'ai');
  const aiKnowledgeScore =
    aiCourses.length === 0 && aiSkills.length === 0
      ? 0
      : clamp(
          (aiCourses.length > 0
            ? aiCourses.reduce((a, c) => a + Number(c.completion_pct || 0), 0) / aiCourses.length
            : 0) *
            0.5 +
            (aiSkills.length > 0
              ? aiSkills.reduce((a, s) => a + Number(s.current_proficiency || 0), 0) / aiSkills.length
              : 0) *
              0.5
        );

  const eceSkills = skills.filter((s) => s.domain === 'ece');
  const eceScore =
    eceSkills.length === 0
      ? 0
      : clamp(eceSkills.reduce((a, s) => a + Number(s.current_proficiency || 0), 0) / eceSkills.length);

  const codingSkills = skills.filter((s) => s.domain === 'coding' || s.name.toLowerCase().includes('coding') || s.name.toLowerCase().includes('problem'));
  const codingProjects = projects.filter((p) => {
    const tags = safeJsonArray(p.tags_json);
    return tags.includes('Software') || tags.includes('AI');
  });
  const codingScore =
    codingSkills.length === 0 && codingProjects.length === 0
      ? 0
      : clamp(
          (codingSkills.length > 0
            ? codingSkills.reduce((a, s) => a + Number(s.current_proficiency || 0), 0) / codingSkills.length
            : 0) *
            0.75 +
            Math.min(25, codingProjects.length * 10)
        );

  const projectsScore =
    projects.length === 0
      ? 0
      : clamp(projects.reduce((a, p) => a + Number(p.progress_pct || 0), 0) / projects.length);

  const hackathonPoints = hackathons.reduce((acc, h) => {
    const map: Record<string, number> = {
      registered: 25,
      preparing: 45,
      submitted: 75,
      shortlisted: 85,
      finalist: 95,
      winner: 100,
      completed: 80,
    };
    return acc + (map[h.status] ?? 20);
  }, 0);
  const hackathonsScore = hackathons.length === 0 ? 0 : clamp(hackathonPoints / hackathons.length);

  const completedWorkshops = workshops.filter((w) => w.status === 'completed');
  const leadershipSkills = skills.filter(
    (s) =>
      s.domain === 'personal' &&
      ['Leadership', 'Team management', 'Presentation skills', 'Public speaking'].some((k) =>
        s.name.toLowerCase().includes(k.toLowerCase())
      )
  );
  const workshopsScore =
    workshops.length === 0 && leadershipSkills.length === 0
      ? 0
      : clamp(
          (workshops.length > 0
            ? Math.min(70, completedWorkshops.length * 30 + workshops.length * 12)
            : 0) +
            (leadershipSkills.length > 0
              ? (leadershipSkills.reduce((a, s) => a + Number(s.current_proficiency || 0), 0) /
                  leadershipSkills.length) *
                0.3
              : 0)
        );

  const activeContacts = contacts.filter((c) =>
    ['connected', 'conversation_started', 'relationship_building', 'mentorship', 'collaboration'].includes(c.stage)
  ).length;
  const mentorshipContacts = contacts.filter((c) => ['mentorship', 'collaboration'].includes(c.stage)).length;
  const networkingScore =
    contacts.length === 0
      ? 0
      : clamp(Math.min(100, contacts.length * 6 + activeContacts * 6 + mentorshipContacts * 12));

  const appliedCount = careerApps.filter((a) =>
    ['applied', 'assessment', 'interview', 'selected'].includes(a.status)
  ).length;
  const interviewOrSelected = careerApps.filter((a) => ['interview', 'selected'].includes(a.status)).length;
  const careerScore =
    careerApps.length === 0
      ? 0
      : clamp(Math.min(100, careerApps.length * 8 + appliedCount * 10 + interviewOrSelected * 18));

  const commSkills = skills.filter(
    (s) =>
      s.domain === 'personal' &&
      ['Professional English', 'Communication', 'Public speaking', 'Presentation skills'].some((k) =>
        s.name.toLowerCase().includes(k.toLowerCase())
      )
  );
  const commScore =
    commSkills.length === 0
      ? 0
      : clamp(commSkills.reduce((a, s) => a + Number(s.current_proficiency || 0), 0) / commSkills.length);

  const domains: DomainProgressItem[] = [
    {
      key: 'ai_knowledge',
      label: 'AI Knowledge',
      score: aiKnowledgeScore,
      detail: `${aiCourses.length} courses · ${aiSkills.length} AI skills`,
    },
    {
      key: 'ece_skills',
      label: 'ECE Technical Skills',
      score: eceScore,
      detail: `${eceSkills.length} ECE modules/skills`,
    },
    {
      key: 'coding',
      label: 'Coding & Problem Solving',
      score: codingScore,
      detail: `${codingSkills.length} coding skills`,
    },
    {
      key: 'projects',
      label: 'Projects & Innovation',
      score: projectsScore,
      detail: `${projects.length} projects tracked`,
    },
    {
      key: 'hackathons',
      label: 'Hackathons',
      score: hackathonsScore,
      detail: `${hackathons.length} competitions`,
    },
    {
      key: 'workshops',
      label: 'Workshops & Leadership',
      score: workshopsScore,
      detail: `${completedWorkshops.length}/${workshops.length} workshops completed`,
    },
    {
      key: 'networking',
      label: 'Professional Networking',
      score: networkingScore,
      detail: `${contacts.length} contacts · ${mentorshipContacts} mentors/collabs`,
    },
    {
      key: 'career',
      label: 'Career Development',
      score: careerScore,
      detail: `${careerApps.length} opportunities · ${appliedCount} applied`,
    },
    {
      key: 'communication',
      label: 'Communication Skills',
      score: commScore,
      detail: `${commSkills.length} communication areas`,
    },
  ];

  // Overall 2027 progress: weighted average across active goals + domain progress
  const activeDomainAvg = domains.reduce((a, d) => a + d.score, 0) / domains.length;
  const goalsAvg =
    goals.length > 0 ? goals.reduce((a, g) => a + Number(g.progress || 0), 0) / goals.length : null;
  const overallProgress =
    goalsAvg !== null ? clamp(activeDomainAvg * 0.65 + goalsAvg * 0.35) : clamp(activeDomainAvg);

  // Weekly productivity score (based on actual logged study, tasks completed, and reviews)
  const weeklyProductivity =
    weekLogs.length === 0 && weekTasksDone === 0 && weekReviews === 0
      ? 0
      : clamp(Math.min(100, weekMinutes / 10 + weekTasksDone * 10 + weekReviews * 10));

  // Monthly activity chart (last 6 months including current)
  const monthlySeries = buildMonthlySeries(logs, tasks, dailyReviews, projects, workshops, contacts, careerApps);

  // Weekly consistency (last 7 days)
  const weeklySeries = buildWeeklySeries(logs, tasks, dailyReviews);

  // Month-over-month comparison
  const currentMonthKey = todayStr.slice(0, 7);
  const prevMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const prevMonthKey = prevMonthDate.toISOString().slice(0, 7);

  const curMonthMinutes = logs
    .filter((l) => l.logged_at.startsWith(currentMonthKey))
    .reduce((a, l) => a + Number(l.duration_minutes || 0), 0);
  const prevMonthMinutes = logs
    .filter((l) => l.logged_at.startsWith(prevMonthKey))
    .reduce((a, l) => a + Number(l.duration_minutes || 0), 0);

  const curMonthTasks = tasks.filter(
    (t) => t.completed && t.completed_at && t.completed_at.startsWith(currentMonthKey)
  ).length;
  const prevMonthTasks = tasks.filter(
    (t) => t.completed && t.completed_at && t.completed_at.startsWith(prevMonthKey)
  ).length;

  const curMonthReviews = dailyReviews.filter((r) => r.review_date.startsWith(currentMonthKey)).length;
  const prevMonthReviews = dailyReviews.filter((r) => r.review_date.startsWith(prevMonthKey)).length;

  const totalLearningHours = Number(
    (logs.reduce((a, l) => a + (Number(l.duration_minutes) || 0), 0) / 60).toFixed(1)
  );

  const totalWorkshopAttendance = completedWorkshops.reduce(
    (a, w) => a + (Number(w.attendance_count) || 0),
    0
  );

  // Upcoming events (hackathons with upcoming deadline, workshops with proposed/confirmed date, interviews)
  const upcomingEvents = [
    ...hackathons
      .filter((h) => h.registration_deadline && h.registration_deadline >= todayStr)
      .map((h) => ({
        id: h.id,
        type: 'Hackathon',
        title: h.name,
        date: h.registration_deadline,
        meta: h.organizer || h.status,
        link: '/hackathons',
      })),
    ...workshops
      .filter((w) => (w.confirmed_date || w.proposed_date) && (w.confirmed_date || w.proposed_date) >= todayStr && w.status !== 'cancelled')
      .map((w) => ({
        id: w.id,
        type: 'Workshop',
        title: w.title,
        date: w.confirmed_date || w.proposed_date,
        meta: w.organization || w.status,
        link: '/workshops',
      })),
    ...careerApps
      .filter((c) => c.interview_date && c.interview_date >= todayStr)
      .map((c) => ({
        id: c.id,
        type: 'Interview',
        title: `${c.job_title} @ ${c.company}`,
        date: c.interview_date,
        meta: c.status,
        link: '/career',
      })),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6);

  return {
    overallProgress,
    learningStreak,
    weeklyProductivity,
    totalLearningHours,
    weekLearningHours: Number((weekMinutes / 60).toFixed(1)),
    goalsSummary: {
      total: goals.length,
      completed: goals.filter((g) => g.status === 'completed').length,
      active: goals.filter((g) => g.status === 'active').length,
    },
    tasksSummary: {
      total: totalTasks,
      completed: completedTasks,
      todayTotal: todayTasks.length,
      todayCompleted: todayTasks.filter((t) => t.completed).length,
      todayTasks,
    },
    projectsSummary: {
      total: projects.length,
      active: projects.filter((p) => !['published'].includes(p.stage)).length,
      published: projects.filter((p) => p.is_public === 1 || p.stage === 'published').length,
      recent: projects.slice(0, 4),
    },
    coursesSummary: {
      total: courses.length,
      inProgress: courses.filter((c) => c.status === 'in_progress').length,
      completed: courses.filter((c) => c.status === 'completed' || c.completion_pct >= 100).length,
      certificates: courses.filter((c) => c.certificate_earned).length,
      activeCourses: courses.filter((c) => c.status === 'in_progress').slice(0, 4),
    },
    careerSummary: {
      total: careerApps.length,
      applied: appliedCount,
      interviews: careerApps.filter((a) => a.status === 'interview').length,
      selected: careerApps.filter((a) => a.status === 'selected').length,
    },
    workshopSummary: {
      total: workshops.length,
      completed: completedWorkshops.length,
      upcomingOrPlanned: workshops.filter((w) => !['completed', 'cancelled'].includes(w.status)).length,
      totalAttendance: totalWorkshopAttendance,
    },
    hackathonSummary: {
      total: hackathons.length,
      submitted: hackathons.filter((h) => ['submitted', 'shortlisted', 'finalist', 'winner', 'completed'].includes(h.status)).length,
      finalistOrWinner: hackathons.filter((h) => ['finalist', 'winner'].includes(h.status)).length,
    },
    networkingSummary: {
      total: contacts.length,
      mentorships: mentorshipContacts,
      followUpsDue: contacts.filter((c) => c.follow_up_date && c.follow_up_date <= todayStr).length,
    },
    domains,
    upcomingEvents,
    recentAchievements: achievements.slice(0, 5),
    allAchievements: achievements,
    monthlySeries,
    weeklySeries,
    monthComparison: {
      currentMonth: currentMonthKey,
      previousMonth: prevMonthKey,
      learningHours: {
        current: Number((curMonthMinutes / 60).toFixed(1)),
        previous: Number((prevMonthMinutes / 60).toFixed(1)),
      },
      tasksCompleted: { current: curMonthTasks, previous: prevMonthTasks },
      dailyReviews: { current: curMonthReviews, previous: prevMonthReviews },
    },
  };
}

function buildWeeklySeries(logs: any[], tasks: any[], reviews: any[]) {
  const days: { date: string; label: string; learningMinutes: number; tasksCompleted: number; reviewed: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const dateStr = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    const mins = logs
      .filter((l) => l.logged_at === dateStr)
      .reduce((a, l) => a + (Number(l.duration_minutes) || 0), 0);
    const done = tasks.filter((t) => t.completed && t.completed_at && t.completed_at.startsWith(dateStr)).length;
    const rev = reviews.some((r) => r.review_date === dateStr) ? 1 : 0;
    days.push({ date: dateStr, label, learningMinutes: mins, tasksCompleted: done, reviewed: rev });
  }
  return days;
}

function buildMonthlySeries(
  logs: any[],
  tasks: any[],
  reviews: any[],
  projects: any[],
  workshops: any[],
  contacts: any[],
  careerApps: any[]
) {
  const months: {
    month: string;
    label: string;
    learningHours: number;
    tasksCompleted: number;
    reviewsLogged: number;
    contactsAdded: number;
    applications: number;
  }[] = [];

  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });

    const mins = logs
      .filter((l) => l.logged_at.startsWith(key))
      .reduce((a, l) => a + (Number(l.duration_minutes) || 0), 0);
    const tasksDone = tasks.filter((t) => t.completed && t.completed_at && t.completed_at.startsWith(key)).length;
    const revs = reviews.filter((r) => r.review_date.startsWith(key)).length;
    const cons = contacts.filter((c) => c.created_at && c.created_at.startsWith(key)).length;
    const apps = careerApps.filter((a) => (a.application_date || a.created_at || '').startsWith(key)).length;

    months.push({
      month: key,
      label,
      learningHours: Number((mins / 60).toFixed(1)),
      tasksCompleted: tasksDone,
      reviewsLogged: revs,
      contactsAdded: cons,
      applications: apps,
    });
  }
  return months;
}

function safeJsonArray(val: unknown): string[] {
  if (typeof val !== 'string') return [];
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
