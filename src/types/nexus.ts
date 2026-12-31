export interface User {
  id: string;
  username: string;
  email: string;
  fullName: string;
}

export interface Profile {
  id: string;
  user_id: string;
  slug: string;
  headline: string;
  bio: string;
  career_vision: string;
  avatar_url: string;
  college: string;
  degree: string;
  branch: string;
  graduation_year: number | null;
  location: string;
  linkedin_url: string;
  github_url: string;
  website_url: string;
  public_enabled: boolean;
  public_sections: Record<string, boolean>;
  daily_focus: string;
  mission_note: string;
  notification_email?: string;
  digest_timezone?: string;
  morning_digest_enabled?: boolean;
  morning_digest_time?: string;
  evening_digest_enabled?: boolean;
  evening_digest_time?: string;
}

export interface DomainProgress {
  key: string;
  label: string;
  score: number;
  detail: string;
}

export interface TaskItem {
  id: string;
  goal_id: string | null;
  project_id: string | null;
  title: string;
  description: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  due_date: string | null;
  scheduled_for_today: boolean;
  completed: boolean;
  completed_at: string | null;
  estimated_minutes: number;
}

export interface GoalItem {
  id: string;
  title: string;
  description: string;
  category: string;
  timeframe: 'long_term' | 'annual' | 'quarterly' | 'monthly' | 'weekly';
  target_date: string | null;
  progress: number;
  status: 'active' | 'paused' | 'completed' | 'archived';
  is_flexible: boolean;
  milestones: { id: string; title: string; completed: boolean }[];
}

export interface CourseItem {
  id: string;
  category: string;
  title: string;
  provider: string;
  url: string;
  completion_pct: number;
  status: 'planned' | 'in_progress' | 'completed';
  certificate_earned: boolean;
  certificate_url: string;
  notes: string;
  objectives: string[];
  resources: { label: string; url: string }[];
  lessons: { id: string; title: string; completed: boolean }[];
  exercises_notes: string;
  revision_reminder_date: string | null;
  is_public: boolean;
}

export interface SkillItem {
  id: string;
  domain: 'ai' | 'ece' | 'personal' | 'coding';
  module: string;
  name: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  current_proficiency: number;
  target_proficiency: number;
  is_preexisting: boolean;
  resources: { label: string; url: string }[];
  exercises: { title: string; completed: boolean }[];
  mini_projects: string[];
  revision_status: 'not_started' | 'needs_revision' | 'revised' | 'mastered';
  gap_notes: string;
  weekly_target_sessions: number;
  practice_count: number;
  last_practiced_at: string | null;
  self_evaluation: string;
  feedback_notes: string;
  is_public: boolean;
}

export interface LearningLogItem {
  id: string;
  skill_id: string | null;
  course_id: string | null;
  domain: string;
  topic: string;
  duration_minutes: number;
  notes: string;
  confidence_rating: number;
  logged_at: string;
}

export interface TechRadarItem {
  id: string;
  name: string;
  category: string;
  ring: 'emerging' | 'learning' | 'practised' | 'explore';
  description: string;
  source_url: string;
  source_name: string;
  published_date: string | null;
  is_update: boolean;
  notes: string;
}

export interface ProjectItem {
  id: string;
  title: string;
  problem_statement: string;
  category: string;
  description: string;
  technologies: string[];
  tags: string[];
  ai_integration: string;
  ece_integration: string;
  team_members: string[];
  objectives: string[];
  stage: 'idea' | 'research' | 'planning' | 'development' | 'testing' | 'prototype' | 'final_product' | 'published';
  progress_pct: number;
  github_url: string;
  demo_url: string;
  docs_url: string;
  media: { type: string; url: string; caption?: string }[];
  challenges: string;
  results: string;
  recognition: string;
  is_public: boolean;
  milestones: { id: string; title: string; description: string; due_date: string | null; completed: boolean }[];
  tasks?: TaskItem[];
}

export interface HackathonItem {
  id: string;
  name: string;
  organizer: string;
  url: string;
  registration_deadline: string | null;
  event_dates: string;
  theme: string;
  team_members: string[];
  problem_statement: string;
  idea_notes: string;
  problem_analysis: string;
  architecture_notes: string;
  prototype_checklist: { id: string; title: string; completed: boolean }[];
  pitch_notes: string;
  presentation_progress: number;
  prototype_status: string;
  submission_status: string;
  status: 'registered' | 'preparing' | 'submitted' | 'shortlisted' | 'finalist' | 'winner' | 'completed';
  result: string;
  certificate_url: string;
  feedback: string;
  is_public: boolean;
}

export interface WorkshopItem {
  id: string;
  title: string;
  organization: string;
  contact_person: string;
  contact_email: string;
  permission_status: 'not_requested' | 'requested' | 'approved' | 'declined';
  proposed_date: string | null;
  confirmed_date: string | null;
  status: 'idea' | 'planning' | 'permission_requested' | 'approved' | 'scheduled' | 'completed' | 'cancelled';
  topics: string[];
  objectives: string[];
  tools_required: string[];
  presentation_url: string;
  content_outline: { duration: string; segment: string; activity: string }[];
  registrations_count: number;
  attendance_count: number;
  feedback_summary: string;
  outcomes: string;
  photos: string[];
  certificates_notes: string;
  is_public: boolean;
}

export interface ContactItem {
  id: string;
  name: string;
  designation: string;
  company: string;
  role_type: 'founder' | 'ceo' | 'entrepreneur' | 'industry_pro' | 'mentor' | 'recruiter' | 'faculty' | 'organizer';
  linkedin_url: string;
  email: string;
  industry: string;
  how_connected: string;
  stage:
    | 'identified'
    | 'contacted'
    | 'connected'
    | 'conversation_started'
    | 'relationship_building'
    | 'mentorship'
    | 'collaboration';
  conversation_history: { date: string; summary: string }[];
  last_interaction_date: string | null;
  follow_up_date: string | null;
  mentorship_opportunity: string;
  collaboration_opportunity: string;
  personal_notes: string;
  is_public_collaboration: boolean;
}

export interface CareerApplicationItem {
  id: string;
  company: string;
  job_title: string;
  opportunity_type: 'internship' | 'full_time' | 'research' | 'fellowship';
  domain: string;
  application_url: string;
  required_skills: string[];
  application_date: string | null;
  deadline: string | null;
  resume_version: string;
  status: 'interested' | 'preparing' | 'applied' | 'assessment' | 'interview' | 'selected' | 'rejected' | 'withdrawn';
  interview_date: string | null;
  interview_feedback: string;
  follow_up_date: string | null;
  notes: string;
}

export interface MentorConversation {
  id: string;
  title: string;
  mode: 'ai_learning' | 'ece_technical' | 'project_dev' | 'career_industry' | 'accountability';
  summary: string;
  created_at: string;
  updated_at: string;
}

export interface AgentAction {
  tool: string;
  label: string;
  detail: string;
  route: string;
  recordId?: string;
}

export interface AgentConfirmationPayload {
  tool: string;
  prompt: string;
  args: Record<string, any>;
}

export interface ProactiveSuggestion {
  id: string;
  type: 'revision' | 'deadline' | 'goal' | 'task' | 'milestone' | 'followup';
  title: string;
  detail: string;
  route: string;
  priority: 'low' | 'medium' | 'high';
}

export interface AgentMemoryItem {
  id: string;
  category: 'profile' | 'activity' | 'conversation';
  memory_key: string;
  content: string;
  source: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface MentorMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: AgentAction[];
  provider_used: string;
  created_at: string;
}
