import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;

export class DatabaseConfigError extends Error {
  status = 503;
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseConfigError';
  }
}

export interface DbClient {
  all<T = any>(sql: string, params?: any[]): Promise<T[]>;
  get<T = any>(sql: string, params?: any[]): Promise<T | undefined>;
  run(sql: string, params?: any[]): Promise<{ changes: number }>;
}

let sqliteInstance: DatabaseSync | null = null;
let pgPool: pg.Pool | null = null;
let initPromise: Promise<void> | null = null;
let cachedDbJwtSecret: string | null = null;

export function getPostgresUrl(): string {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    ''
  ).trim();
}

export function isDatabaseConfigured(): boolean {
  if (getPostgresUrl()) return true;
  if (process.env.VERCEL && process.env.ALLOW_VERCEL_EPHEMERAL_SQLITE !== 'true') {
    return false;
  }
  return true;
}

export function getDatabaseMode(): 'postgres' | 'sqlite' | 'unconfigured' {
  if (getPostgresUrl()) return 'postgres';
  if (process.env.VERCEL && process.env.ALLOW_VERCEL_EPHEMERAL_SQLITE !== 'true') {
    return 'unconfigured';
  }
  return 'sqlite';
}

export function getDbPath(): string {
  if (process.env.SQLITE_PATH) {
    return path.isAbsolute(process.env.SQLITE_PATH)
      ? process.env.SQLITE_PATH
      : path.resolve(process.cwd(), process.env.SQLITE_PATH);
  }
  if (process.env.VERCEL) {
    return '/tmp/nexus2027.db';
  }
  return path.resolve(process.cwd(), 'data', 'nexus2027.db');
}

function getSqlite(): DatabaseSync {
  if (sqliteInstance) return sqliteInstance;
  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  sqliteInstance = db;
  return db;
}

export function normalizePgConnectionString(connStr: string): string {
  if (!connStr) return connStr;
  try {
    const parsed = new URL(connStr);
    const mode = parsed.searchParams.get('sslmode');
    if (mode === 'prefer' || mode === 'require' || mode === 'verify-ca') {
      parsed.searchParams.set('sslmode', 'verify-full');
    }
    return parsed.toString();
  } catch {
    return connStr.replace(/sslmode=(prefer|require|verify-ca)\b/gi, 'sslmode=verify-full');
  }
}

function getPgPool(): pg.Pool {
  if (pgPool) return pgPool;
  const connStr = normalizePgConnectionString(getPostgresUrl());
  const isLocal = connStr.includes('localhost') || connStr.includes('127.0.0.1');
  pgPool = new Pool({
    connectionString: connStr,
    max: 5,
    idleTimeoutMillis: 15000,
    ssl: isLocal ? false : { rejectUnauthorized: true },
  });
  return pgPool;
}

/**
 * Converts SQLite-style `?` positional parameters and `datetime('now')` / `date('now')`
 * expressions into PostgreSQL `$1, $2, ...` placeholders cleanly without touching string literals.
 */
function translateSqlForPostgres(sql: string): string {
  let out = '';
  let idx = 1;
  let inSingle = false;

  // Replace datetime('now') and date('now') first when unquoted
  const normalized = sql
    .replace(/\bdatetime\s*\(\s*'now'\s*\)/gi, 'CURRENT_TIMESTAMP')
    .replace(/\bdate\s*\(\s*'now'\s*\)/gi, 'CURRENT_DATE');

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === "'") {
      inSingle = !inSingle;
      out += ch;
    } else if (ch === '?' && !inSingle) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

export async function ensureDbReady(): Promise<void> {
  const mode = getDatabaseMode();
  if (mode === 'unconfigured') {
    throw new DatabaseConfigError(
      'Database not configured for Vercel: please connect a PostgreSQL database (Neon or Supabase) and set DATABASE_URL in Vercel Environment Variables.'
    );
  }

  if (!initPromise) {
    initPromise = (async () => {
      if (mode === 'postgres') {
        await runPostgresMigrations(getPgPool());
      } else {
        runSqliteMigrations(getSqlite());
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

export async function closeDb(): Promise<void> {
  initPromise = null;
  cachedDbJwtSecret = null;
  if (sqliteInstance) {
    sqliteInstance.close();
    sqliteInstance = null;
  }
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
}

export async function getJwtSecret(): Promise<string> {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (cachedDbJwtSecret) return cachedDbJwtSecret;

  await ensureDbReady();
  const generated = crypto.randomBytes(48).toString('hex');
  await dbRun(
    `INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING`,
    ['jwt_secret', generated]
  );
  const row = await dbGet<{ value: string }>(`SELECT value FROM system_settings WHERE key = ?`, ['jwt_secret']);
  cachedDbJwtSecret = row?.value || generated;
  return cachedDbJwtSecret;
}

export async function dbAll<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  await ensureDbReady();
  if (getDatabaseMode() === 'postgres') {
    const res = await getPgPool().query(translateSqlForPostgres(sql), params);
    return res.rows as T[];
  }
  return getSqlite().prepare(sql).all(...params) as T[];
}

export async function dbGet<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
  await ensureDbReady();
  if (getDatabaseMode() === 'postgres') {
    const res = await getPgPool().query(translateSqlForPostgres(sql), params);
    return res.rows[0] as T | undefined;
  }
  return getSqlite().prepare(sql).get(...params) as T | undefined;
}

export async function dbRun(sql: string, params: any[] = []): Promise<{ changes: number }> {
  await ensureDbReady();
  if (getDatabaseMode() === 'postgres') {
    const res = await getPgPool().query(translateSqlForPostgres(sql), params);
    return { changes: res.rowCount ?? 0 };
  }
  const r = getSqlite().prepare(sql).run(...params);
  return { changes: Number(r.changes ?? 0) };
}

export async function dbTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
  await ensureDbReady();
  if (getDatabaseMode() === 'postgres') {
    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const tx: DbClient = {
        all: async (sql, params = []) => (await client.query(translateSqlForPostgres(sql), params)).rows,
        get: async (sql, params = []) => (await client.query(translateSqlForPostgres(sql), params)).rows[0],
        run: async (sql, params = []) => {
          const r = await client.query(translateSqlForPostgres(sql), params);
          return { changes: r.rowCount ?? 0 };
        },
      };
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const db = getSqlite();
  db.exec('BEGIN TRANSACTION;');
  try {
    const tx: DbClient = {
      all: async (sql, params = []) => db.prepare(sql).all(...params) as any[],
      get: async (sql, params = []) => db.prepare(sql).get(...params) as any,
      run: async (sql, params = []) => {
        const r = db.prepare(sql).run(...params);
        return { changes: Number(r.changes ?? 0) };
      },
    };
    const result = await fn(tx);
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

function getSharedSchemaStatements(isPg: boolean): string[] {
  const tsDefault = isPg ? 'CURRENT_TIMESTAMP' : "(datetime('now'))";
  const dateDefault = isPg ? 'CURRENT_DATE' : "(date('now'))";

  return [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE,
      email TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      token_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
      public_enabled INTEGER NOT NULL DEFAULT 1,
      public_sections_json TEXT NOT NULL DEFAULT '{"bio":true,"vision":true,"skills":true,"courses":true,"ece":true,"projects":true,"hackathons":true,"workshops":true,"certifications":true,"collaborations":true,"milestones":true,"contact":true}',
      daily_focus TEXT NOT NULL DEFAULT '',
      mission_note TEXT NOT NULL DEFAULT 'Learn → Build → Connect → Innovate → Achieve',
      resume_version TEXT NOT NULL DEFAULT '',
      resume_checklist_json TEXT NOT NULL DEFAULT '[]',
      resume_notes TEXT NOT NULL DEFAULT '',
      linkedin_checklist_json TEXT NOT NULL DEFAULT '[]',
      linkedin_notes TEXT NOT NULL DEFAULT '',
      notification_email TEXT NOT NULL DEFAULT '',
      digest_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      morning_digest_enabled INTEGER NOT NULL DEFAULT 1,
      morning_digest_time TEXT NOT NULL DEFAULT '08:00',
      evening_digest_enabled INTEGER NOT NULL DEFAULT 1,
      evening_digest_time TEXT NOT NULL DEFAULT '20:00',
      last_morning_sent_date TEXT,
      last_evening_sent_date TEXT,
      proactive_suggestions_enabled INTEGER NOT NULL DEFAULT 1,
      preferred_language TEXT NOT NULL DEFAULT 'auto',
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      target_date TEXT,
      progress INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      is_flexible INTEGER NOT NULL DEFAULT 1,
      milestones_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      problem_statement TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Interdisciplinary',
      description TEXT NOT NULL DEFAULT '',
      technologies_json TEXT NOT NULL DEFAULT '[]',
      tags_json TEXT NOT NULL DEFAULT '[]',
      ai_integration TEXT NOT NULL DEFAULT '',
      ece_integration TEXT NOT NULL DEFAULT '',
      team_members_json TEXT NOT NULL DEFAULT '[]',
      objectives_json TEXT NOT NULL DEFAULT '[]',
      stage TEXT NOT NULL DEFAULT 'idea',
      progress_pct INTEGER NOT NULL DEFAULT 0,
      github_url TEXT NOT NULL DEFAULT '',
      demo_url TEXT NOT NULL DEFAULT '',
      docs_url TEXT NOT NULL DEFAULT '',
      media_json TEXT NOT NULL DEFAULT '[]',
      challenges TEXT NOT NULL DEFAULT '',
      results TEXT NOT NULL DEFAULT '',
      recognition TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS project_milestones (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      due_date TEXT,
      completed INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL,
      project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'General',
      priority TEXT NOT NULL DEFAULT 'medium',
      due_date TEXT,
      scheduled_for_today INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      estimated_minutes INTEGER NOT NULL DEFAULT 30,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS skills (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      domain TEXT NOT NULL,
      module TEXT NOT NULL,
      name TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'beginner',
      current_proficiency INTEGER NOT NULL DEFAULT 0,
      target_proficiency INTEGER NOT NULL DEFAULT 80,
      is_preexisting INTEGER NOT NULL DEFAULT 0,
      resources_json TEXT NOT NULL DEFAULT '[]',
      exercises_json TEXT NOT NULL DEFAULT '[]',
      mini_projects_json TEXT NOT NULL DEFAULT '[]',
      revision_status TEXT NOT NULL DEFAULT 'not_started',
      gap_notes TEXT NOT NULL DEFAULT '',
      weekly_target_sessions INTEGER NOT NULL DEFAULT 2,
      practice_count INTEGER NOT NULL DEFAULT 0,
      last_practiced_at TEXT,
      self_evaluation TEXT NOT NULL DEFAULT '',
      feedback_notes TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL DEFAULT '',
      completion_pct INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'in_progress',
      certificate_earned INTEGER NOT NULL DEFAULT 0,
      certificate_url TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      objectives_json TEXT NOT NULL DEFAULT '[]',
      resources_json TEXT NOT NULL DEFAULT '[]',
      lessons_json TEXT NOT NULL DEFAULT '[]',
      exercises_notes TEXT NOT NULL DEFAULT '',
      revision_reminder_date TEXT,
      is_public INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS learning_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      skill_id TEXT REFERENCES skills(id) ON DELETE SET NULL,
      course_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
      domain TEXT NOT NULL DEFAULT 'ai',
      topic TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      notes TEXT NOT NULL DEFAULT '',
      confidence_rating INTEGER NOT NULL DEFAULT 3,
      logged_at TEXT NOT NULL DEFAULT ${dateDefault},
      created_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS tech_radar_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'AI',
      ring TEXT NOT NULL DEFAULT 'emerging',
      description TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      source_name TEXT NOT NULL DEFAULT '',
      published_date TEXT,
      is_update INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS hackathons (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      organizer TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL DEFAULT '',
      registration_deadline TEXT,
      event_dates TEXT NOT NULL DEFAULT '',
      theme TEXT NOT NULL DEFAULT '',
      team_members_json TEXT NOT NULL DEFAULT '[]',
      problem_statement TEXT NOT NULL DEFAULT '',
      idea_notes TEXT NOT NULL DEFAULT '',
      problem_analysis TEXT NOT NULL DEFAULT '',
      architecture_notes TEXT NOT NULL DEFAULT '',
      prototype_checklist_json TEXT NOT NULL DEFAULT '[]',
      pitch_notes TEXT NOT NULL DEFAULT '',
      presentation_progress INTEGER NOT NULL DEFAULT 0,
      prototype_status TEXT NOT NULL DEFAULT 'not_started',
      submission_status TEXT NOT NULL DEFAULT 'not_submitted',
      status TEXT NOT NULL DEFAULT 'registered',
      result TEXT NOT NULL DEFAULT '',
      certificate_url TEXT NOT NULL DEFAULT '',
      feedback TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS workshops (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      organization TEXT NOT NULL DEFAULT '',
      contact_person TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      permission_status TEXT NOT NULL DEFAULT 'not_requested',
      proposed_date TEXT,
      confirmed_date TEXT,
      status TEXT NOT NULL DEFAULT 'idea',
      topics_json TEXT NOT NULL DEFAULT '[]',
      objectives_json TEXT NOT NULL DEFAULT '[]',
      tools_required_json TEXT NOT NULL DEFAULT '[]',
      presentation_url TEXT NOT NULL DEFAULT '',
      content_outline_json TEXT NOT NULL DEFAULT '[]',
      registrations_count INTEGER NOT NULL DEFAULT 0,
      attendance_count INTEGER NOT NULL DEFAULT 0,
      feedback_summary TEXT NOT NULL DEFAULT '',
      outcomes TEXT NOT NULL DEFAULT '',
      photos_json TEXT NOT NULL DEFAULT '[]',
      certificates_notes TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      designation TEXT NOT NULL DEFAULT '',
      company TEXT NOT NULL DEFAULT '',
      role_type TEXT NOT NULL DEFAULT 'industry_pro',
      linkedin_url TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      industry TEXT NOT NULL DEFAULT '',
      how_connected TEXT NOT NULL DEFAULT '',
      stage TEXT NOT NULL DEFAULT 'identified',
      conversation_history_json TEXT NOT NULL DEFAULT '[]',
      last_interaction_date TEXT,
      follow_up_date TEXT,
      mentorship_opportunity TEXT NOT NULL DEFAULT '',
      collaboration_opportunity TEXT NOT NULL DEFAULT '',
      personal_notes TEXT NOT NULL DEFAULT '',
      is_public_collaboration INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS career_applications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      company TEXT NOT NULL,
      job_title TEXT NOT NULL,
      opportunity_type TEXT NOT NULL DEFAULT 'internship',
      domain TEXT NOT NULL DEFAULT 'AI Development',
      application_url TEXT NOT NULL DEFAULT '',
      required_skills_json TEXT NOT NULL DEFAULT '[]',
      application_date TEXT,
      deadline TEXT,
      resume_version TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'interested',
      interview_date TEXT,
      interview_feedback TEXT NOT NULL DEFAULT '',
      follow_up_date TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS mentor_conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'ai_learning',
      summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS mentor_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      conversation_id TEXT NOT NULL REFERENCES mentor_conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      context_snapshot_json TEXT NOT NULL DEFAULT '{}',
      actions_json TEXT NOT NULL DEFAULT '[]',
      provider_used TEXT NOT NULL DEFAULT 'context_engine',
      created_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS daily_reviews (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      review_date TEXT NOT NULL,
      learned_today TEXT NOT NULL DEFAULT '',
      practised_today TEXT NOT NULL DEFAULT '',
      tasks_completed_summary TEXT NOT NULL DEFAULT '',
      time_invested_minutes INTEGER NOT NULL DEFAULT 0,
      problems_faced TEXT NOT NULL DEFAULT '',
      observations TEXT NOT NULL DEFAULT '',
      tomorrow_priorities_json TEXT NOT NULL DEFAULT '[]',
      mood_rating INTEGER NOT NULL DEFAULT 4,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault},
      UNIQUE (user_id, review_date)
    )`,
    `CREATE TABLE IF NOT EXISTS weekly_reviews (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      week_start TEXT NOT NULL,
      week_end TEXT NOT NULL,
      accomplishments TEXT NOT NULL DEFAULT '',
      courses_progressed TEXT NOT NULL DEFAULT '',
      skills_practised TEXT NOT NULL DEFAULT '',
      project_progress TEXT NOT NULL DEFAULT '',
      networking_activity TEXT NOT NULL DEFAULT '',
      opportunities_explored TEXT NOT NULL DEFAULT '',
      challenges TEXT NOT NULL DEFAULT '',
      next_week_priorities_json TEXT NOT NULL DEFAULT '[]',
      ai_analysis TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault},
      UNIQUE (user_id, week_start)
    )`,
    `CREATE TABLE IF NOT EXISTS monthly_reviews (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
      next_month_objectives_json TEXT NOT NULL DEFAULT '[]',
      ai_analysis TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault},
      UNIQUE (user_id, month_key)
    )`,
    `CREATE TABLE IF NOT EXISTS achievements (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      unlocked_at TEXT NOT NULL DEFAULT ${tsDefault},
      criteria_met TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 1,
      UNIQUE (user_id, code)
    )`,
    `CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      link TEXT NOT NULL DEFAULT '/',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS email_digest_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      digest_type TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_html TEXT NOT NULL,
      body_text TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'sent',
      provider TEXT NOT NULL DEFAULT 'resend',
      provider_message_id TEXT NOT NULL DEFAULT '',
      attempts INTEGER NOT NULL DEFAULT 1,
      error_message TEXT NOT NULL DEFAULT '',
      execution_id TEXT NOT NULL DEFAULT '',
      sent_for_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS email_automation_settings (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_email TEXT NOT NULL DEFAULT '',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      reminder_frequency TEXT NOT NULL DEFAULT 'daily',
      reminder_time TEXT NOT NULL DEFAULT '09:00',
      lead_days INTEGER NOT NULL DEFAULT 2,
      deadlines_enabled INTEGER NOT NULL DEFAULT 1,
      tasks_milestones_enabled INTEGER NOT NULL DEFAULT 1,
      goals_events_enabled INTEGER NOT NULL DEFAULT 1,
      missed_activity_enabled INTEGER NOT NULL DEFAULT 1,
      weekly_report_enabled INTEGER NOT NULL DEFAULT 1,
      monthly_report_enabled INTEGER NOT NULL DEFAULT 1,
      weekly_report_day INTEGER NOT NULL DEFAULT 0,
      monthly_report_day INTEGER NOT NULL DEFAULT 1,
      unsubscribed_all INTEGER NOT NULL DEFAULT 0,
      last_deadline_run_date TEXT,
      last_weekly_sent_week TEXT,
      last_monthly_sent_month TEXT,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS email_drafts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_email TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      body_text TEXT NOT NULL,
      body_html TEXT NOT NULL DEFAULT '',
      style TEXT NOT NULL DEFAULT 'formal_professional',
      prompt_instruction TEXT NOT NULL DEFAULT '',
      context_summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS scheduled_emails (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      draft_id TEXT REFERENCES email_drafts(id) ON DELETE SET NULL,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_text TEXT NOT NULL,
      body_html TEXT NOT NULL DEFAULT '',
      source_type TEXT NOT NULL DEFAULT 'custom',
      dedupe_key TEXT NOT NULL DEFAULT '',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      scheduled_for_utc TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      next_retry_at TEXT,
      provider TEXT NOT NULL DEFAULT 'resend',
      provider_message_id TEXT NOT NULL DEFAULT '',
      last_error TEXT NOT NULL DEFAULT '',
      sent_at TEXT,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS email_templates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      style TEXT NOT NULL DEFAULT 'formal_professional',
      subject_template TEXT NOT NULL,
      body_template TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE TABLE IF NOT EXISTS agent_memory (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL DEFAULT 'profile',
      memory_key TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'conversation',
      pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${tsDefault},
      updated_at TEXT NOT NULL DEFAULT ${tsDefault}
    )`,
    `CREATE INDEX IF NOT EXISTS idx_agent_memory_user ON agent_memory(user_id, category)`,
    `CREATE INDEX IF NOT EXISTS idx_goals_user ON goals(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_skills_user_domain ON skills(user_id, domain)`,
    `CREATE INDEX IF NOT EXISTS idx_courses_user ON courses(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_logs_user_date ON learning_logs(user_id, logged_at)`,
    `CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_hackathons_user ON hackathons(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_workshops_user ON workshops(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_contacts_user ON contacts(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_career_user ON career_applications(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_mentor_convos_user ON mentor_conversations(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_mentor_msgs_convo ON mentor_messages(conversation_id)`,
    `CREATE INDEX IF NOT EXISTS idx_digest_logs_user ON email_digest_logs(user_id, sent_for_date)`,
    `CREATE INDEX IF NOT EXISTS idx_email_drafts_user ON email_drafts(user_id, updated_at)`,
    `CREATE INDEX IF NOT EXISTS idx_sched_emails_user_status ON scheduled_emails(user_id, status, scheduled_for_utc)`,
    `CREATE INDEX IF NOT EXISTS idx_sched_emails_due ON scheduled_emails(status, scheduled_for_utc)`,
    `CREATE INDEX IF NOT EXISTS idx_email_templates_user ON email_templates(user_id)`,
  ];
}

async function runPostgresMigrations(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    for (const stmt of getSharedSchemaStatements(true)) {
      await client.query(stmt);
    }
    // Ensure columns exist if an older PG table pre-existed
    const alterStmts = [
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT UNIQUE`,
      `ALTER TABLE users ALTER COLUMN email DROP NOT NULL`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS notification_email TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS digest_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata'`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS morning_digest_enabled INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS morning_digest_time TEXT NOT NULL DEFAULT '08:00'`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS evening_digest_enabled INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS evening_digest_time TEXT NOT NULL DEFAULT '20:00'`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_morning_sent_date TEXT`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_evening_sent_date TEXT`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS proactive_suggestions_enabled INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS preferred_language TEXT NOT NULL DEFAULT 'auto'`,
      `ALTER TABLE mentor_messages ADD COLUMN IF NOT EXISTS actions_json TEXT NOT NULL DEFAULT '[]'`,
      `ALTER TABLE email_digest_logs ADD COLUMN IF NOT EXISTS provider_message_id TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE email_digest_logs ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 1`,
    ];
    for (const s of alterStmts) {
      await client.query(s);
    }
  } finally {
    client.release();
  }
}

function runSqliteMigrations(db: DatabaseSync): void {
  for (const stmt of getSharedSchemaStatements(false)) {
    db.exec(stmt + ';');
  }
  ensureColumn(db, 'users', 'username', 'TEXT');
  migrateUsersNullableEmail(db);
  ensureColumn(db, 'users', 'token_version', 'INTEGER NOT NULL DEFAULT 1');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username);');
  ensureColumn(db, 'profiles', 'notification_email', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'profiles', 'digest_timezone', "TEXT NOT NULL DEFAULT 'Asia/Kolkata'");
  ensureColumn(db, 'profiles', 'morning_digest_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'profiles', 'morning_digest_time', "TEXT NOT NULL DEFAULT '08:00'");
  ensureColumn(db, 'profiles', 'evening_digest_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'profiles', 'evening_digest_time', "TEXT NOT NULL DEFAULT '20:00'");
  ensureColumn(db, 'profiles', 'last_morning_sent_date', 'TEXT');
  ensureColumn(db, 'profiles', 'last_evening_sent_date', 'TEXT');
  ensureColumn(db, 'profiles', 'proactive_suggestions_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'profiles', 'preferred_language', "TEXT NOT NULL DEFAULT 'auto'");
  ensureColumn(db, 'mentor_messages', 'actions_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'email_digest_logs', 'provider_message_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'email_digest_logs', 'attempts', 'INTEGER NOT NULL DEFAULT 1');
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

function migrateUsersNullableEmail(db: DatabaseSync): void {
  const cols = db.prepare('PRAGMA table_info(users)').all() as { name: string; notnull: number }[];
  const emailCol = cols.find((c) => c.name === 'email');
  if (!emailCol || emailCol.notnull === 0) return;

  db.exec(`
    PRAGMA foreign_keys = OFF;
    BEGIN TRANSACTION;
    CREATE TABLE users_new (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE,
      email TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO users_new (id, username, email, password_hash, full_name, created_at, updated_at)
    SELECT id, username, email, password_hash, full_name, created_at, updated_at FROM users;
    DROP TABLE users;
    ALTER TABLE users_new RENAME TO users;
    COMMIT;
    PRAGMA foreign_keys = ON;
  `);
}
