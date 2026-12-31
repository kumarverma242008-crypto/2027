import { dbAll, dbGet, dbRun } from '../db/database.js';
import { generateId } from '../utils/crypto.js';

interface AchievementRule {
  code: string;
  title: string;
  description: string;
  category: string;
  check: (stats: UserMilestoneStats) => string | null;
}

interface UserMilestoneStats {
  coursesCompleted: number;
  certificatesEarned: number;
  skillsCount: number;
  eceSkillsCount: number;
  projectsCount: number;
  prototypesOrPublishedProjects: number;
  hackathonsSubmitted: number;
  hackathonsWonOrFinalist: number;
  workshopsCompleted: number;
  workshopTotalAttendance: number;
  contactsCount: number;
  mentorshipConnections: number;
  careerApplications: number;
  dailyReviewsCount: number;
  learningMinutes: number;
  completedGoals: number;
}

const ACHIEVEMENT_RULES: AchievementRule[] = [
  {
    code: 'first_course_completed',
    title: 'AI Foundation Builder',
    description: 'Completed your first recorded course in the AI Learning Academy.',
    category: 'AI Learning',
    check: (s) => (s.coursesCompleted >= 1 ? `${s.coursesCompleted} course completed` : null),
  },
  {
    code: 'first_certificate',
    title: 'Verified Credential',
    description: 'Recorded your first earned course certificate.',
    category: 'AI Learning',
    check: (s) => (s.certificatesEarned >= 1 ? `${s.certificatesEarned} certificate recorded` : null),
  },
  {
    code: 'ece_ai_integrator',
    title: 'Silicon & Intelligence',
    description: 'Logged 5+ ECE & AI hardware integration skills.',
    category: 'AI + ECE',
    check: (s) => (s.eceSkillsCount >= 5 ? `${s.eceSkillsCount} ECE skills tracked` : null),
  },
  {
    code: 'first_project_shipped',
    title: 'Builder in Action',
    description: 'Brought a real-world project to Prototype, Final Product, or Published stage.',
    category: 'Innovation',
    check: (s) =>
      s.prototypesOrPublishedProjects >= 1
        ? `${s.prototypesOrPublishedProjects} project(s) at prototype or published stage`
        : null,
  },
  {
    code: 'hackathon_competitor',
    title: 'Arena Contender',
    description: 'Submitted a solution in a registered hackathon or competition.',
    category: 'Hackathons',
    check: (s) => (s.hackathonsSubmitted >= 1 ? `${s.hackathonsSubmitted} hackathon(s) submitted` : null),
  },
  {
    code: 'hackathon_honors',
    title: 'Podium & Finalist',
    description: 'Reached Finalist or Winner status in a hackathon.',
    category: 'Hackathons',
    check: (s) =>
      s.hackathonsWonOrFinalist >= 1 ? `${s.hackathonsWonOrFinalist} finalist/winner placement(s)` : null,
  },
  {
    code: 'workshop_educator',
    title: 'Campus AI Educator',
    description: 'Completed your first AI development workshop for students.',
    category: 'Workshops',
    check: (s) => (s.workshopsCompleted >= 1 ? `${s.workshopsCompleted} workshop(s) completed` : null),
  },
  {
    code: 'workshop_100_impact',
    title: '100+ Learners Reached',
    description: 'Recorded 100 or more cumulative attendees across completed workshops.',
    category: 'Workshops',
    check: (s) =>
      s.workshopTotalAttendance >= 100 ? `${s.workshopTotalAttendance} verified attendees` : null,
  },
  {
    code: 'network_builder',
    title: 'Strategic Connector',
    description: 'Built 10+ meaningful professional connections in Networking.',
    category: 'Networking',
    check: (s) => (s.contactsCount >= 10 ? `${s.contactsCount} professional contacts` : null),
  },
  {
    code: 'mentorship_unlocked',
    title: 'Guided by Leaders',
    description: 'Established at least one Mentorship or Collaboration relationship.',
    category: 'Networking',
    check: (s) =>
      s.mentorshipConnections >= 1 ? `${s.mentorshipConnections} mentorship/collaboration link(s)` : null,
  },
  {
    code: 'career_launcher',
    title: 'Opportunity Seeker',
    description: 'Submitted 5+ targeted internship or career applications.',
    category: 'Career',
    check: (s) => (s.careerApplications >= 5 ? `${s.careerApplications} applications tracked` : null),
  },
  {
    code: 'deep_reflection_7',
    title: 'Consistent Reflector',
    description: 'Completed 7 daily reviews to build self-awareness and momentum.',
    category: 'Reviews',
    check: (s) => (s.dailyReviewsCount >= 7 ? `${s.dailyReviewsCount} daily reviews logged` : null),
  },
  {
    code: 'deep_study_20h',
    title: '20 Hours of Deliberate Practice',
    description: 'Logged 1,200+ minutes of verified study and practice sessions.',
    category: 'Learning',
    check: (s) =>
      s.learningMinutes >= 1200 ? `${Math.round(s.learningMinutes / 60)} hours logged` : null,
  },
  {
    code: 'goal_finisher',
    title: 'Promise Keeper',
    description: 'Completed 3+ goals in the Goal & Milestone workspace.',
    category: 'Goals',
    check: (s) => (s.completedGoals >= 3 ? `${s.completedGoals} goals completed` : null),
  },
];

export async function evaluateAchievements(userId: string): Promise<void> {
  const [
    coursesCompletedRow,
    certificatesRow,
    skillsCountRow,
    eceSkillsRow,
    projectsCountRow,
    protoRow,
    hackSubRow,
    hackFinRow,
    wsDoneRow,
    wsAttRow,
    contactsRow,
    mentorRow,
    careerRow,
    reviewsRow,
    minutesRow,
    goalsRow,
    existingRows,
  ] = await Promise.all([
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM courses WHERE user_id = ? AND (status = 'completed' OR completion_pct >= 100)`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM courses WHERE user_id = ? AND certificate_earned = 1`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM skills WHERE user_id = ?`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM skills WHERE user_id = ? AND domain = 'ece'`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM projects WHERE user_id = ?`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM projects WHERE user_id = ? AND stage IN ('prototype', 'final_product', 'published')`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM hackathons WHERE user_id = ? AND status IN ('submitted', 'shortlisted', 'finalist', 'winner', 'completed')`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM hackathons WHERE user_id = ? AND status IN ('finalist', 'winner')`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM workshops WHERE user_id = ? AND status = 'completed'`, [userId]),
    dbGet<{ s: number }>(`SELECT COALESCE(SUM(attendance_count), 0) as s FROM workshops WHERE user_id = ? AND status = 'completed'`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM contacts WHERE user_id = ?`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM contacts WHERE user_id = ? AND stage IN ('mentorship', 'collaboration')`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM career_applications WHERE user_id = ? AND status IN ('applied', 'assessment', 'interview', 'selected')`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM daily_reviews WHERE user_id = ?`, [userId]),
    dbGet<{ m: number }>(`SELECT COALESCE(SUM(duration_minutes), 0) as m FROM learning_logs WHERE user_id = ?`, [userId]),
    dbGet<{ c: number }>(`SELECT COUNT(*) as c FROM goals WHERE user_id = ? AND status = 'completed'`, [userId]),
    dbAll<{ code: string }>(`SELECT code FROM achievements WHERE user_id = ?`, [userId]),
  ]);

  const stats: UserMilestoneStats = {
    coursesCompleted: Number(coursesCompletedRow?.c || 0),
    certificatesEarned: Number(certificatesRow?.c || 0),
    skillsCount: Number(skillsCountRow?.c || 0),
    eceSkillsCount: Number(eceSkillsRow?.c || 0),
    projectsCount: Number(projectsCountRow?.c || 0),
    prototypesOrPublishedProjects: Number(protoRow?.c || 0),
    hackathonsSubmitted: Number(hackSubRow?.c || 0),
    hackathonsWonOrFinalist: Number(hackFinRow?.c || 0),
    workshopsCompleted: Number(wsDoneRow?.c || 0),
    workshopTotalAttendance: Number(wsAttRow?.s || 0),
    contactsCount: Number(contactsRow?.c || 0),
    mentorshipConnections: Number(mentorRow?.c || 0),
    careerApplications: Number(careerRow?.c || 0),
    dailyReviewsCount: Number(reviewsRow?.c || 0),
    learningMinutes: Number(minutesRow?.m || 0),
    completedGoals: Number(goalsRow?.c || 0),
  };

  const existingCodes = new Set(existingRows.map((r) => r.code));

  for (const rule of ACHIEVEMENT_RULES) {
    if (existingCodes.has(rule.code)) continue;
    const criteria = rule.check(stats);
    if (criteria) {
      await dbRun(
        `INSERT INTO achievements (id, user_id, code, title, description, category, criteria_met, is_public)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT (user_id, code) DO NOTHING`,
        [generateId(), userId, rule.code, rule.title, rule.description, rule.category, criteria]
      );
      await dbRun(
        `INSERT INTO notifications (id, user_id, title, message, type, link)
         VALUES (?, ?, ?, ?, 'achievement', '/analytics')`,
        [generateId(), userId, `Milestone Unlocked: ${rule.title}`, `${rule.description} (${criteria})`]
      );
    }
  }
}
