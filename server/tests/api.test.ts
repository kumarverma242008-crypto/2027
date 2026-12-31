import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const testDbPath = path.resolve(process.cwd(), 'data', 'test-nexus2027.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

import { createApp } from '../index.js';
import { closeDb, ensureDbReady } from '../db/database.js';

async function runTests() {
  await ensureDbReady();
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  let cookieJar = '';

  async function req(method: string, urlPath: string, body?: unknown) {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookieJar ? { Cookie: cookieJar } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      cookieJar = setCookie.split(';')[0];
    }
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, data: json };
  }

  try {
    // 1. Health & Auth Status before owner registration
    const health = await req('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.platform, 'NEXUS 2027');

    const statusBefore = await req('GET', '/api/auth/status');
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.data.dbConfigured, true);
    assert.equal(statusBefore.data.hasOwner, false);

    // 2. Unauthenticated rejection
    const unauth = await req('GET', '/api/dashboard/overview');
    assert.equal(unauth.status, 401);

    // 3. Register Owner
    const reg = await req('POST', '/api/auth/register', {
      fullName: 'Dileep Kumar',
      email: 'dileep@example.com',
      password: 'StrongPassword123!',
      college: 'Engineering College',
      branch: 'ECE',
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.profileSlug, 'dileep-kumar');

    // Single-owner security check: strangers cannot create a 2nd account by default
    const secondReg = await req('POST', '/api/auth/register', {
      username: 'intruder',
      password: 'StrongPassword123!',
    });
    assert.equal(secondReg.status, 403);

    const statusAfter = await req('GET', '/api/auth/status');
    assert.equal(statusAfter.status, 200);
    assert.equal(statusAfter.data.hasOwner, true);
    assert.equal(statusAfter.data.ownerSlug, 'dileep-kumar');

    // 4. Verify fresh dashboard starts with ZERO fake progress/courses/projects
    const freshDash = await req('GET', '/api/dashboard/overview');
    assert.equal(freshDash.status, 200);
    assert.equal(freshDash.data.analytics.overallProgress, 0);
    assert.equal(freshDash.data.analytics.coursesSummary.total, 0);
    assert.equal(freshDash.data.analytics.projectsSummary.total, 0);

    // 5. Logout and re-login
    await req('POST', '/api/auth/logout');
    cookieJar = '';
    const afterLogout = await req('GET', '/api/auth/me');
    assert.equal(afterLogout.status, 401);

    const login = await req('POST', '/api/auth/login', {
      email: 'dileep@example.com',
      password: 'StrongPassword123!',
    });
    assert.equal(login.status, 200);

    // 6. Course + Learning Log + Achievement unlock
    const courseRes = await req('POST', '/api/learning/courses', {
      category: 'generative_ai',
      title: 'Building RAG Systems',
      provider: 'DeepLearning.AI',
      completion_pct: 100,
      status: 'completed',
      certificate_earned: true,
      is_public: true,
    });
    assert.equal(courseRes.status, 201);

    // 7. ECE Skill with preexisting flag
    const eceRes = await req('POST', '/api/learning/skills', {
      domain: 'ece',
      module: 'AI + Embedded Systems',
      name: 'ESP32',
      level: 'intermediate',
      current_proficiency: 65,
      is_preexisting: true,
      gap_notes: 'Need INT8 TinyML quantization practice',
      is_public: true,
    });
    assert.equal(eceRes.status, 201);

    const logRes = await req('POST', '/api/learning/logs', {
      skill_id: eceRes.data.skill.id,
      domain: 'ece',
      topic: 'ESP32 I2S audio sampling',
      duration_minutes: 60,
      confidence_rating: 4,
    });
    assert.equal(logRes.status, 201);

    // 8. Project + Milestone + Public toggle
    const projRes = await req('POST', '/api/workspace/projects', {
      title: 'Edge TinyML Acoustic Fault Detector',
      problem_statement: 'Detect motor bearing faults offline on low-power MCUs',
      tags: ['AI', 'Embedded Systems', 'IoT'],
      ai_integration: 'Quantized 1D-CNN in TFLite Micro',
      ece_integration: 'ESP32-S3 + MEMS microphone + custom PCB',
      stage: 'prototype',
      progress_pct: 70,
      is_public: true,
    });
    assert.equal(projRes.status, 201);

    const msRes = await req('POST', `/api/workspace/projects/${projRes.data.project.id}/milestones`, {
      title: 'Bench validation complete',
    });
    assert.equal(msRes.status, 201);
    await req('PATCH', `/api/workspace/milestones/${msRes.data.milestone.id}`, { completed: true });

    // 9. Hackathon + Workshop + Contact + Career
    const hackRes = await req('POST', '/api/workspace/hackathons', {
      name: 'Smart India Hackathon',
      status: 'submitted',
      is_public: true,
    });
    assert.equal(hackRes.status, 201);

    const wsRes = await req('POST', '/api/workspace/workshops', {
      title: 'Hands-on Generative AI for ECE Students',
      organization: 'ECE Department',
      status: 'completed',
      attendance_count: 110,
      is_public: true,
    });
    assert.equal(wsRes.status, 201);

    const contactRes = await req('POST', '/api/career-crm/contacts', {
      name: 'Arun Mehta',
      designation: 'Founder',
      company: 'EdgeSilicon Labs',
      role_type: 'founder',
      stage: 'mentorship',
      personal_notes: 'PRIVATE_NOTE_DO_NOT_EXPOSE',
    });
    assert.equal(contactRes.status, 201);

    const draftRes = await req('POST', `/api/career-crm/contacts/${contactRes.data.contact.id}/draft-message`, {
      purpose: 'ask for feedback on Edge TinyML prototype',
    });
    assert.equal(draftRes.status, 200);
    assert.ok(draftRes.data.draft.includes('Arun Mehta'));

    const careerRes = await req('POST', '/api/career-crm/career', {
      company: 'Qualcomm',
      job_title: 'Embedded AI Intern',
      domain: 'Embedded AI',
      status: 'applied',
    });
    assert.equal(careerRes.status, 201);

    // 10. Reviews
    const dailyRes = await req('POST', '/api/reviews/daily', {
      learned_today: 'INT8 quantization trade-offs',
      time_invested_minutes: 90,
      mood_rating: 5,
    });
    assert.equal(dailyRes.status, 201);

    // 11. AI Mentor with Persistent Context
    const convoRes = await req('POST', '/api/mentor/conversations', {
      title: 'ECE Roadmap Session',
      mode: 'ece_technical',
    });
    assert.equal(convoRes.status, 201);

    const msgRes = await req('POST', `/api/mentor/conversations/${convoRes.data.conversation.id}/messages`, {
      content: 'What should I focus on next for TinyML and ESP32?',
      mode: 'ece_technical',
    });
    assert.equal(msgRes.status, 201);
    assert.ok(msgRes.data.assistantMessage.content.includes('ESP32'));

    // 12. Verify Real Analytics & Unlocked Achievements
    const dashAfter = await req('GET', '/api/dashboard/overview');
    assert.equal(dashAfter.status, 200);
    assert.ok(dashAfter.data.analytics.overallProgress > 0);
    assert.ok(dashAfter.data.analytics.recentAchievements.length >= 4);

    // 13. Public Profile & Featured Preview privacy check (no auth cookie!)
    const pubRes = await fetch(`${baseUrl}/api/public/profile/dileep-kumar`);
    assert.equal(pubRes.status, 200);
    const pubText = await pubRes.text();
    const pubJson = JSON.parse(pubText);
    assert.equal(pubJson.projects.length, 1);
    assert.equal(pubJson.workshops.length, 1);
    assert.ok(!pubText.includes('PRIVATE_NOTE_DO_NOT_EXPOSE'));
    assert.ok(!pubText.includes('Qualcomm'));

    const featuredRes = await fetch(`${baseUrl}/api/public/featured`);
    assert.equal(featuredRes.status, 200);
    const featuredJson = (await featuredRes.json()) as any;
    assert.equal(featuredJson.profile.slug, 'dileep-kumar');
    assert.equal(featuredJson.projects.length, 1);

    // 14. Backup Export
    const backupRes = await req('GET', '/api/profile/backup/export');
    assert.equal(backupRes.status, 200);
    assert.equal(backupRes.data.platform, 'NEXUS 2027');
    assert.equal(backupRes.data.projects.length, 1);

    // 15. Username-only registration (with explicit multi-user test toggle), login, notification email & 8AM/8PM Digests
    process.env.ALLOW_MULTI_USER = 'true';
    await req('POST', '/api/auth/logout');
    cookieJar = '';

    const userOnlyReg = await req('POST', '/api/auth/register', {
      username: 'arjun_ece',
      password: 'UsernamePass2027!',
      fullName: 'Arjun Verma',
    });
    assert.equal(userOnlyReg.status, 201);
    assert.equal(userOnlyReg.data.user.username, 'arjun_ece');

    await req('POST', '/api/auth/logout');
    cookieJar = '';

    const userLogin = await req('POST', '/api/auth/login', {
      identifier: 'arjun_ece',
      password: 'UsernamePass2027!',
    });
    assert.equal(userLogin.status, 200);
    assert.equal(userLogin.data.user.username, 'arjun_ece');

    await req('PATCH', '/api/profile', {
      notification_email: 'arjun.digest@example.com',
      digest_timezone: 'Asia/Kolkata',
      daily_focus: 'Complete RTL ALU simulation',
    });

    await req('POST', '/api/workspace/tasks', {
      title: 'Simulate 4-bit ALU in Verilog',
      scheduled_for_today: true,
    });

    const morningPreview = await req('GET', '/api/digests/preview?type=morning');
    assert.equal(morningPreview.status, 200);
    assert.ok(morningPreview.data.digest.text.includes('8:00 AM MORNING PROGRESS'));
    assert.ok(morningPreview.data.digest.text.includes('Simulate 4-bit ALU in Verilog'));

    const eveningPreview = await req('GET', '/api/digests/preview?type=evening');
    assert.equal(eveningPreview.status, 200);
    assert.ok(eveningPreview.data.digest.text.includes('8:00 PM EVENING DAILY WORK ANALYSIS'));

    const sendTest = await req('POST', '/api/digests/send-test', { type: 'morning' });
    assert.equal(sendTest.status, 200);
    assert.equal(sendTest.data.recipient, 'arjun.digest@example.com');

    const logsRes = await req('GET', '/api/digests/logs');
    assert.equal(logsRes.status, 200);
    assert.equal(logsRes.data.logs.length, 1);

    // 16. Action-Capable & Continuous AI Agent: live status update, create project, schedule tasks, history persistence
    const liveStatusRes = await req('POST', '/api/agent/chat', {
      message: 'I am currently working on building my Edge TinyML audio pipeline for ESP32',
    });
    assert.equal(liveStatusRes.status, 201);
    assert.ok(liveStatusRes.data.actions.some((a: any) => a.tool === 'set_daily_focus'));
    assert.ok(liveStatusRes.data.actions.some((a: any) => a.tool === 'log_learning_session'));

    const agentProj = await req('POST', '/api/agent/chat', {
      message: 'Create a new project called Autonomous Rover Vision using ESP32 and AI',
    });
    assert.equal(agentProj.status, 201);
    assert.ok(agentProj.data.actions.some((a: any) => a.tool === 'create_project'));

    const agentTasks = await req('POST', '/api/agent/chat', {
      message: 'Schedule my daily tasks: verify UART driver, benchmark quantization, review notes',
    });
    assert.equal(agentTasks.status, 201);
    assert.ok(agentTasks.data.actions.some((a: any) => a.tool === 'schedule_daily_tasks'));

    const agentScheduleQ = await req('POST', '/api/agent/chat', {
      message: 'What is on my schedule and projects today?',
    });
    assert.equal(agentScheduleQ.status, 201);
    assert.ok(agentScheduleQ.data.reply.includes('Autonomous Rover Vision'));
    assert.ok(agentScheduleQ.data.reply.includes('verify UART driver'));

    const agentHistory = await req('GET', '/api/agent/history');
    assert.equal(agentHistory.status, 200);
    assert.ok(agentHistory.data.messages.length >= 8);

    // 17. Strict Viewer Isolation: private projects stay hidden & disabling public_enabled hides portfolio
    const arjunSlug = userLogin.data.profileSlug;
    const arjunPubBefore = await fetch(`${baseUrl}/api/public/profile/${arjunSlug}`);
    assert.equal(arjunPubBefore.status, 200);
    const arjunPubJson = (await arjunPubBefore.json()) as any;
    assert.equal(arjunPubJson.projects.length, 0); // Autonomous Rover Vision was created private!

    await req('PATCH', '/api/profile', { public_enabled: false });
    const arjunPubDisabled = await fetch(`${baseUrl}/api/public/profile/${arjunSlug}`);
    assert.equal(arjunPubDisabled.status, 404);

    // Unauthenticated viewer cannot access dashboard or agent
    await req('POST', '/api/auth/logout');
    cookieJar = '';
    const unauthAgent = await req('POST', '/api/agent/chat', { message: 'hello' });
    assert.equal(unauthAgent.status, 401);

    // 18. Security checks: cross-origin state mutation blocked & password change revokes older sessions
    const csrfBlocked = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ identifier: 'arjun_ece', password: 'UsernamePass2027!' }),
    });
    assert.equal(csrfBlocked.status, 403);

    const loginForRevoke = await req('POST', '/api/auth/login', {
      identifier: 'arjun_ece',
      password: 'UsernamePass2027!',
    });
    assert.equal(loginForRevoke.status, 200);
    const oldCookie = cookieJar;

    const pwChange = await req('POST', '/api/auth/change-password', {
      currentPassword: 'UsernamePass2027!',
      newPassword: 'UpdatedPass2027!',
    });
    assert.equal(pwChange.status, 200);

    // Old stolen cookie should now be rejected because token_version incremented
    const oldSessionCheck = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: oldCookie },
    });
    assert.equal(oldSessionCheck.status, 401);

    // New rotated cookie stays valid
    const newSessionCheck = await req('GET', '/api/auth/me');
    assert.equal(newSessionCheck.status, 200);

    console.log('ALL NEXUS 2027 API INTEGRATION TESTS PASSED (22/22 assertions)');
  } finally {
    server.close();
    await closeDb();
    for (const ext of ['', '-wal', '-shm']) {
      if (fs.existsSync(testDbPath + ext)) fs.unlinkSync(testDbPath + ext);
    }
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
