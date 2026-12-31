-- NEXUS 2027 — Supabase PostgreSQL Production Schema with Row Level Security (RLS)
-- Apply this migration in Supabase SQL Editor or via `supabase db push` when deploying with PostgreSQL.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. USERS (when using custom auth; or map user_id to auth.uid() in Supabase Auth)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PROFILES
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT UNIQUE NOT NULL,
  headline TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  career_vision TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  college TEXT NOT NULL DEFAULT '',
  degree TEXT NOT NULL DEFAULT 'B.Tech',
  branch TEXT NOT NULL DEFAULT 'Electronics & Communication Engineering',
  graduation_year INTEGER DEFAULT 2028,
  location TEXT NOT NULL DEFAULT '',
  linkedin_url TEXT NOT NULL DEFAULT '',
  github_url TEXT NOT NULL DEFAULT '',
  website_url TEXT NOT NULL DEFAULT '',
  public_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  public_sections_json JSONB NOT NULL DEFAULT '{"bio":true,"vision":true,"skills":true,"courses":true,"ece":true,"projects":true,"hackathons":true,"workshops":true,"certifications":true,"collaborations":true,"milestones":true,"contact":true}'::jsonb,
  daily_focus TEXT NOT NULL DEFAULT '',
  mission_note TEXT NOT NULL DEFAULT 'Learn → Build → Connect → Innovate → Achieve',
  resume_version TEXT NOT NULL DEFAULT '',
  resume_checklist_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  resume_notes TEXT NOT NULL DEFAULT '',
  linkedin_checklist_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  linkedin_notes TEXT NOT NULL DEFAULT '',
  notification_email TEXT NOT NULL DEFAULT '',
  digest_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  morning_digest_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  morning_digest_time TEXT NOT NULL DEFAULT '08:00',
  evening_digest_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  evening_digest_time TEXT NOT NULL DEFAULT '20:00',
  last_morning_sent_date DATE,
  last_evening_sent_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. GOALS
CREATE TABLE IF NOT EXISTS goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  target_date DATE,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'active',
  is_flexible BOOLEAN NOT NULL DEFAULT TRUE,
  milestones_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. PROJECTS
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  problem_statement TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Interdisciplinary',
  description TEXT NOT NULL DEFAULT '',
  technologies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_integration TEXT NOT NULL DEFAULT '',
  ece_integration TEXT NOT NULL DEFAULT '',
  team_members_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  objectives_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  stage TEXT NOT NULL DEFAULT 'idea',
  progress_pct INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  github_url TEXT NOT NULL DEFAULT '',
  demo_url TEXT NOT NULL DEFAULT '',
  docs_url TEXT NOT NULL DEFAULT '',
  media_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  challenges TEXT NOT NULL DEFAULT '',
  results TEXT NOT NULL DEFAULT '',
  recognition TEXT NOT NULL DEFAULT '',
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. PROJECT MILESTONES
CREATE TABLE IF NOT EXISTS project_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  due_date DATE,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. TASKS
CREATE TABLE IF NOT EXISTS tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_id UUID REFERENCES goals(id) ON DELETE SET NULL,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'General',
  priority TEXT NOT NULL DEFAULT 'medium',
  due_date DATE,
  scheduled_for_today BOOLEAN NOT NULL DEFAULT FALSE,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  estimated_minutes INTEGER NOT NULL DEFAULT 30,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. SKILLS
CREATE TABLE IF NOT EXISTS skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  module TEXT NOT NULL,
  name TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'beginner',
  current_proficiency INTEGER NOT NULL DEFAULT 0 CHECK (current_proficiency BETWEEN 0 AND 100),
  target_proficiency INTEGER NOT NULL DEFAULT 80 CHECK (target_proficiency BETWEEN 0 AND 100),
  is_preexisting BOOLEAN NOT NULL DEFAULT FALSE,
  resources_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  exercises_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  mini_projects_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  revision_status TEXT NOT NULL DEFAULT 'not_started',
  gap_notes TEXT NOT NULL DEFAULT '',
  weekly_target_sessions INTEGER NOT NULL DEFAULT 2,
  practice_count INTEGER NOT NULL DEFAULT 0,
  last_practiced_at TIMESTAMPTZ,
  self_evaluation TEXT NOT NULL DEFAULT '',
  feedback_notes TEXT NOT NULL DEFAULT '',
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. COURSES
CREATE TABLE IF NOT EXISTS courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  completion_pct INTEGER NOT NULL DEFAULT 0 CHECK (completion_pct BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'in_progress',
  certificate_earned BOOLEAN NOT NULL DEFAULT FALSE,
  certificate_url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  objectives_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  resources_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  lessons_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  exercises_notes TEXT NOT NULL DEFAULT '',
  revision_reminder_date DATE,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. LEARNING LOGS
CREATE TABLE IF NOT EXISTS learning_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_id UUID REFERENCES skills(id) ON DELETE SET NULL,
  course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
  domain TEXT NOT NULL DEFAULT 'ai',
  topic TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  notes TEXT NOT NULL DEFAULT '',
  confidence_rating INTEGER NOT NULL DEFAULT 3 CHECK (confidence_rating BETWEEN 1 AND 5),
  logged_at DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. TECH RADAR ITEMS
CREATE TABLE IF NOT EXISTS tech_radar_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'AI',
  ring TEXT NOT NULL DEFAULT 'emerging',
  description TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  source_name TEXT NOT NULL DEFAULT '',
  published_date DATE,
  is_update BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. HACKATHONS
CREATE TABLE IF NOT EXISTS hackathons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  organizer TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  registration_deadline DATE,
  event_dates TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL DEFAULT '',
  team_members_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  problem_statement TEXT NOT NULL DEFAULT '',
  idea_notes TEXT NOT NULL DEFAULT '',
  problem_analysis TEXT NOT NULL DEFAULT '',
  architecture_notes TEXT NOT NULL DEFAULT '',
  prototype_checklist_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  pitch_notes TEXT NOT NULL DEFAULT '',
  presentation_progress INTEGER NOT NULL DEFAULT 0 CHECK (presentation_progress BETWEEN 0 AND 100),
  prototype_status TEXT NOT NULL DEFAULT 'not_started',
  submission_status TEXT NOT NULL DEFAULT 'not_submitted',
  status TEXT NOT NULL DEFAULT 'registered',
  result TEXT NOT NULL DEFAULT '',
  certificate_url TEXT NOT NULL DEFAULT '',
  feedback TEXT NOT NULL DEFAULT '',
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. WORKSHOPS
CREATE TABLE IF NOT EXISTS workshops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  organization TEXT NOT NULL DEFAULT '',
  contact_person TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  permission_status TEXT NOT NULL DEFAULT 'not_requested',
  proposed_date DATE,
  confirmed_date DATE,
  status TEXT NOT NULL DEFAULT 'idea',
  topics_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  objectives_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  tools_required_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  presentation_url TEXT NOT NULL DEFAULT '',
  content_outline_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  registrations_count INTEGER NOT NULL DEFAULT 0,
  attendance_count INTEGER NOT NULL DEFAULT 0,
  feedback_summary TEXT NOT NULL DEFAULT '',
  outcomes TEXT NOT NULL DEFAULT '',
  photos_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  certificates_notes TEXT NOT NULL DEFAULT '',
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. CONTACTS
CREATE TABLE IF NOT EXISTS contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT '',
  company TEXT NOT NULL DEFAULT '',
  role_type TEXT NOT NULL DEFAULT 'industry_pro',
  linkedin_url TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  industry TEXT NOT NULL DEFAULT '',
  how_connected TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'identified',
  conversation_history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_interaction_date DATE,
  follow_up_date DATE,
  mentorship_opportunity TEXT NOT NULL DEFAULT '',
  collaboration_opportunity TEXT NOT NULL DEFAULT '',
  personal_notes TEXT NOT NULL DEFAULT '',
  is_public_collaboration BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. CAREER APPLICATIONS
CREATE TABLE IF NOT EXISTS career_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company TEXT NOT NULL,
  job_title TEXT NOT NULL,
  opportunity_type TEXT NOT NULL DEFAULT 'internship',
  domain TEXT NOT NULL DEFAULT 'AI Development',
  application_url TEXT NOT NULL DEFAULT '',
  required_skills_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  application_date DATE,
  deadline DATE,
  resume_version TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'interested',
  interview_date DATE,
  interview_feedback TEXT NOT NULL DEFAULT '',
  follow_up_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. MENTOR CONVERSATIONS & MESSAGES
CREATE TABLE IF NOT EXISTS mentor_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'ai_learning',
  summary TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mentor_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES mentor_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  context_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  actions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  provider_used TEXT NOT NULL DEFAULT 'context_engine',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. REVIEWS (Daily, Weekly, Monthly)
CREATE TABLE IF NOT EXISTS daily_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  review_date DATE NOT NULL,
  learned_today TEXT NOT NULL DEFAULT '',
  practised_today TEXT NOT NULL DEFAULT '',
  tasks_completed_summary TEXT NOT NULL DEFAULT '',
  time_invested_minutes INTEGER NOT NULL DEFAULT 0,
  problems_faced TEXT NOT NULL DEFAULT '',
  observations TEXT NOT NULL DEFAULT '',
  tomorrow_priorities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  mood_rating INTEGER NOT NULL DEFAULT 4 CHECK (mood_rating BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, review_date)
);

CREATE TABLE IF NOT EXISTS weekly_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  week_end DATE NOT NULL,
  accomplishments TEXT NOT NULL DEFAULT '',
  courses_progressed TEXT NOT NULL DEFAULT '',
  skills_practised TEXT NOT NULL DEFAULT '',
  project_progress TEXT NOT NULL DEFAULT '',
  networking_activity TEXT NOT NULL DEFAULT '',
  opportunities_explored TEXT NOT NULL DEFAULT '',
  challenges TEXT NOT NULL DEFAULT '',
  next_week_priorities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_analysis TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, week_start)
);

CREATE TABLE IF NOT EXISTS monthly_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month_key TEXT NOT NULL,
  performance_summary TEXT NOT NULL DEFAULT '',
  skill_improvement TEXT NOT NULL DEFAULT '',
  learning_progress TEXT NOT NULL DEFAULT '',
  project_milestones TEXT NOT NULL DEFAULT '',
  hackathon_activity TEXT NOT NULL DEFAULT '',
  workshop_activity TEXT NOT NULL DEFAULT '',
  networking_progress TEXT NOT NULL DEFAULT '',
  career_progress TEXT NOT NULL DEFAULT '',
  areas_to_improve TEXT NOT NULL DEFAULT '',
  next_month_objectives_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_analysis TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, month_key)
);

-- 17. ACHIEVEMENTS & NOTIFICATIONS
CREATE TABLE IF NOT EXISTS achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  criteria_met TEXT NOT NULL DEFAULT '',
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (user_id, code)
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info',
  link TEXT NOT NULL DEFAULT '/',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_digest_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  digest_type TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_html TEXT NOT NULL,
  body_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  provider TEXT NOT NULL DEFAULT 'resend',
  error_message TEXT NOT NULL DEFAULT '',
  execution_id TEXT NOT NULL DEFAULT '',
  sent_for_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ROW LEVEL SECURITY (RLS)
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE tech_radar_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE hackathons ENABLE ROW LEVEL SECURITY;
ALTER TABLE workshops ENABLE ROW LEVEL SECURITY;
ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE career_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE mentor_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE mentor_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE weekly_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE monthly_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- Owner policies
CREATE POLICY owner_profiles ON profiles FOR ALL USING (auth.uid() = user_id);
CREATE POLICY public_profiles_read ON profiles FOR SELECT USING (public_enabled = TRUE);

CREATE POLICY owner_goals ON goals FOR ALL USING (auth.uid() = user_id);
CREATE POLICY owner_tasks ON tasks FOR ALL USING (auth.uid() = user_id);
CREATE POLICY owner_skills ON skills FOR ALL USING (auth.uid() = user_id);
CREATE POLICY public_skills_read ON skills FOR SELECT USING (is_public = TRUE);

CREATE POLICY owner_courses ON courses FOR ALL USING (auth.uid() = user_id);
CREATE POLICY public_courses_read ON courses FOR SELECT USING (is_public = TRUE);

CREATE POLICY owner_learning_logs ON learning_logs FOR ALL USING (auth.uid() = user_id);
CREATE POLICY owner_tech_radar ON tech_radar_items FOR ALL USING (auth.uid() = user_id);

CREATE POLICY owner_projects ON projects FOR ALL USING (auth.uid() = user_id);
CREATE POLICY public_projects_read ON projects FOR SELECT USING (is_public = TRUE);

CREATE POLICY owner_project_milestones ON project_milestones FOR ALL USING (auth.uid() = user_id);

CREATE POLICY owner_hackathons ON hackathons FOR ALL USING (auth.uid() = user_id);
CREATE POLICY public_hackathons_read ON hackathons FOR SELECT USING (is_public = TRUE);

CREATE POLICY owner_workshops ON workshops FOR ALL USING (auth.uid() = user_id);
CREATE POLICY public_workshops_read ON workshops FOR SELECT USING (is_public = TRUE);

CREATE POLICY owner_contacts ON contacts FOR ALL USING (auth.uid() = user_id);
CREATE POLICY owner_career_apps ON career_applications FOR ALL USING (auth.uid() = user_id);
CREATE POLICY owner_mentor_convos ON mentor_conversations FOR ALL USING (auth.uid() = user_id);
CREATE POLICY owner_mentor_msgs ON mentor_messages FOR ALL USING (auth.uid() = user_id);
CREATE POLICY owner_daily_reviews ON daily_reviews FOR ALL USING (auth.uid() = user_id);
CREATE POLICY owner_weekly_reviews ON weekly_reviews FOR ALL USING (auth.uid() = user_id);
CREATE POLICY owner_monthly_reviews ON monthly_reviews FOR ALL USING (auth.uid() = user_id);
CREATE POLICY owner_achievements ON achievements FOR ALL USING (auth.uid() = user_id);
CREATE POLICY public_achievements_read ON achievements FOR SELECT USING (is_public = TRUE);
CREATE POLICY owner_notifications ON notifications FOR ALL USING (auth.uid() = user_id);
