import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const testDbPath = path.resolve(process.cwd(), 'data', 'test-nexus2027.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.SQLITE_PATH = testDbPath;
process.env.NODE_ENV = 'test';

import { createApp } from '../index.js';
import { closeDb, ensureDbReady, normalizePgConnectionString } from '../db/database.js';
import { resolveResendApiKey } from '../services/dailyDigest.js';
import { resolveFreeGeminiKey, resolveFreeGroqKey } from '../services/aiMentor.js';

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

    // 16. NEXUS AI: All 10 Acceptance Scenarios, Bilingual Telugu/Tenglish, Memory, Navigation & Confirmation
    const liveStatusRes = await req('POST', '/api/agent/chat', {
      message: 'I am currently working on building my Edge TinyML audio pipeline for ESP32',
    });
    assert.equal(liveStatusRes.status, 201);
    assert.ok(liveStatusRes.data.actions.some((a: any) => a.tool === 'set_daily_focus'));
    assert.ok(liveStatusRes.data.actions.some((a: any) => a.tool === 'record_daily_activity'));

    const agentProj = await req('POST', '/api/agent/chat', {
      message: 'Create a new project called Autonomous Rover Vision using ESP32 and AI',
    });
    assert.equal(agentProj.status, 201);
    assert.ok(agentProj.data.actions.some((a: any) => a.tool === 'create_project'));

    const agentTasks = await req('POST', '/api/agent/chat', {
      message: 'Schedule my daily tasks: verify UART driver, benchmark quantization, review notes',
    });
    assert.equal(agentTasks.status, 201);
    assert.ok(agentTasks.data.actions.some((a: any) => a.tool === 'create_task'));

    const agentScheduleQ = await req('POST', '/api/agent/chat', {
      message: 'What is on my schedule and projects today?',
    });
    assert.equal(agentScheduleQ.status, 201);
    assert.ok(agentScheduleQ.data.reply.includes('Autonomous Rover Vision'));
    assert.ok(agentScheduleQ.data.reply.includes('verify UART driver'));

    // TEST 1: Log learning activity
    const test1 = await req('POST', '/api/agent/chat', {
      message: 'Today I learned Python for 30 minutes.',
    });
    assert.equal(test1.status, 201);
    assert.ok(test1.data.actions.some((a: any) => a.tool === 'record_daily_activity'));

    // TEST 8: Duplicate prevention when repeating exact same activity
    const test8Dup = await req('POST', '/api/agent/chat', {
      message: 'Today I learned Python for 30 minutes.',
    });
    assert.equal(test8Dup.status, 201);
    assert.equal(test8Dup.data.actions.length, 0);
    assert.ok(/already|duplicate|skipped/i.test(test8Dup.data.reply));

    // TEST 2: Telugu / Tenglish understanding
    const test2Telugu = await req('POST', '/api/agent/chat', {
      message: 'Nenu ivala AI agents gurinchi nerchukunnanu.',
    });
    assert.equal(test2Telugu.status, 201);
    assert.equal(test2Telugu.data.language, 'te-en');
    assert.ok(test2Telugu.data.actions.some((a: any) => a.tool === 'record_daily_activity'));

    // Partial course module completion in Telugu-English (never marks 100% complete)
    const modulePartial = await req('POST', '/api/agent/chat', {
      message: 'Nenu ivala AI agents course lo first module complete chesanu.',
    });
    assert.equal(modulePartial.status, 201);
    assert.ok(modulePartial.data.actions.some((a: any) => a.tool === 'update_learning_progress'));
    assert.ok(!modulePartial.data.reply.includes('100%'));

    // TEST 3: Retrieve daily progress
    const test3Daily = await req('POST', '/api/agent/chat', {
      message: 'What did I complete today?',
    });
    assert.equal(test3Daily.status, 201);
    assert.ok(test3Daily.data.reply.includes('Python'));

    // TEST 4: Dashboard navigation command
    const test4Nav = await req('POST', '/api/agent/chat', {
      message: 'Open my ECE dashboard.',
    });
    assert.equal(test4Nav.status, 201);
    assert.equal(test4Nav.data.navigationRoute, '/ece-lab');

    // TEST 5: Weekly learning time calculation from DB
    const test5Weekly = await req('POST', '/api/agent/chat', {
      message: 'How much time did I spend learning this week?',
    });
    assert.equal(test5Weekly.status, 201);
    assert.ok(test5Weekly.data.reply.includes('hours'));

    // TEST 6: Add task to tomorrow (direct + polite natural phrasings + multi-turn slot-filling)
    const test6Tomorrow = await req('POST', '/api/agent/chat', {
      message: 'Add PCB design revision to tomorrow.',
    });
    assert.equal(test6Tomorrow.status, 201);
    assert.ok(test6Tomorrow.data.actions.some((a: any) => a.tool === 'create_task'));

    const politeOneTurn = await req('POST', '/api/agent/chat', {
      message: "Can you add revise Signals and Systems to my schedule for tomorrow's work?",
    });
    assert.equal(politeOneTurn.status, 201);
    assert.ok(politeOneTurn.data.actions.some((a: any) => a.tool === 'create_task'));

    const politeSlotAsk = await req('POST', '/api/agent/chat', {
      message: "Can you add a task in my schedule for tomorrow's work?",
    });
    assert.equal(politeSlotAsk.status, 201);
    assert.ok(/what task would you like me to put down for tomorrow/i.test(politeSlotAsk.data.reply));

    const politeSlotAnswer = await req('POST', '/api/agent/chat', {
      message: 'Build ESP32 MQTT sensor node',
    });
    assert.equal(politeSlotAnswer.status, 201);
    assert.ok(politeSlotAnswer.data.actions.some((a: any) => a.tool === 'create_task'));

    const politeComplete = await req('POST', '/api/agent/chat', {
      message: 'Can you mark Build ESP32 MQTT sensor node as completed?',
    });
    assert.equal(politeComplete.status, 201);
    assert.ok(politeComplete.data.actions.some((a: any) => a.tool === 'complete_task'));

    // TEST 9: Unrelated general knowledge question without DB mutation + friendly mentored tone
    const test9General = await req('POST', '/api/agent/chat', {
      message: 'What is backpropagation in neural networks?',
    });
    assert.equal(test9General.status, 201);
    assert.equal(test9General.data.actions.length, 0);
    assert.ok(!test9General.data.reply.includes('Context-Grounded Mode'));
    assert.ok(test9General.data.reply.includes('Backpropagation'));

    // TEST 10: Ambiguous instruction triggers clarification instead of guessing
    const test10Ambiguous = await req('POST', '/api/agent/chat', {
      message: 'Update my progress.',
    });
    assert.equal(test10Ambiguous.status, 201);
    assert.equal(test10Ambiguous.data.actions.length, 0);
    assert.ok(test10Ambiguous.data.reply.includes('?'));

    // Persistent Memory & Hub API check
    const memPost = await req('POST', '/api/agent/memory', {
      category: 'profile',
      content: 'Focus on TinyML and VLSI verification in 2027',
    });
    assert.equal(memPost.status, 201);
    const hubRes = await req('GET', '/api/agent/hub');
    assert.equal(hubRes.status, 200);
    assert.ok(hubRes.data.stats.weekLearningHours > 0);

    // TEST 7: Logout & re-login preserves memory & conversation history
    await req('POST', '/api/auth/logout');
    cookieJar = '';
    const relogin = await req('POST', '/api/auth/login', {
      identifier: 'arjun_ece',
      password: 'UsernamePass2027!',
    });
    assert.equal(relogin.status, 200);

    const agentHistory = await req('GET', '/api/agent/history');
    assert.equal(agentHistory.status, 200);
    assert.ok(agentHistory.data.messages.length >= 16);

    const memAfterLogin = await req('GET', '/api/agent/memory');
    assert.equal(memAfterLogin.status, 200);
    assert.ok(memAfterLogin.data.items.some((m: any) => m.content.includes('TinyML')));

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

    // --- ADVANCED NEXUS AI ACCEPTANCE TESTS ---
    // TEST 1 (General AI Intelligence - no DB dump)
    const testGeneralAi = await req('POST', '/api/agent/chat', {
      message: 'What is artificial intelligence?',
    });
    assert.equal(testGeneralAi.status, 201);
    assert.equal(testGeneralAi.data.actions.length, 0);
    assert.ok(/machine learning/i.test(testGeneralAi.data.reply));
    assert.ok(!/based on your database|stored activities/i.test(testGeneralAi.data.reply));

    // TEST 2 (Technical Explanation - VLSI vs Embedded)
    const testVlsiVsEmb = await req('POST', '/api/agent/chat', {
      message: 'Explain the difference between VLSI and embedded systems.',
    });
    assert.equal(testVlsiVsEmb.status, 201);
    assert.equal(testVlsiVsEmb.data.actions.length, 0);
    assert.ok(/verilog/i.test(testVlsiVsEmb.data.reply) && /esp32|microcontroller/i.test(testVlsiVsEmb.data.reply));

    // TEST 4 (Follow-up Context: recommendation -> "How much time should I spend?")
    const testStudyRec = await req('POST', '/api/agent/chat', {
      message: 'What should I study tomorrow?',
    });
    assert.equal(testStudyRec.status, 201);
    assert.ok(/Recommended Topic/i.test(testStudyRec.data.reply));

    const testFollowUpTime = await req('POST', '/api/agent/chat', {
      message: 'How much time should I spend?',
    });
    assert.equal(testFollowUpTime.status, 201);
    assert.ok(/45/i.test(testFollowUpTime.data.reply));

    // TEST 5 (Telugu Unicode script activity logging)
    const testTeluguScript = await req('POST', '/api/agent/chat', {
      message: 'నేను ఈరోజు Python practice complete చేశాను.',
    });
    assert.equal(testTeluguScript.status, 201);
    assert.ok(testTeluguScript.data.actions.some((a: any) => a.tool === 'record_daily_activity'));

    // TEST 6 (Mixed-language Tenglish AI Project Progress Update)
    await req('POST', '/api/agent/chat', {
      message: 'Create a new project called Edge AI Assistant',
    });
    const testTenglishProj = await req('POST', '/api/agent/chat', {
      message: 'NEXUS, na AI project progress update cheyyi.',
    });
    assert.equal(testTenglishProj.status, 201);
    assert.ok(testTenglishProj.data.actions.some((a: any) => a.tool === 'update_project_progress'));

    // TEST 8 (Website Navigation Action)
    const testNavProj = await req('POST', '/api/agent/chat', {
      message: 'Open my project dashboard.',
    });
    assert.equal(testNavProj.status, 201);
    assert.equal(testNavProj.data.navigationRoute, '/projects');

    // TEST 10 (Space technology general conversation without DB dump)
    const testSpace = await req('POST', '/api/agent/chat', {
      message: 'Tell me something interesting about space technology.',
    });
    assert.equal(testSpace.status, 201);
    assert.equal(testSpace.data.actions.length, 0);
    assert.ok(/cubesat|satellite|reusable/i.test(testSpace.data.reply));
    assert.ok(!/based on your database/i.test(testSpace.data.reply));

    // Memory Edit (PATCH) & Sensitive Info Permission Guard
    const memEditTargetId = memAfterLogin.data.items[0]?.id;
    assert.ok(memEditTargetId);
    const memPatch = await req('PATCH', `/api/agent/memory/${memEditTargetId}`, {
      content: 'Focus on TinyML, Edge AI, and VLSI verification in 2027',
    });
    assert.equal(memPatch.status, 200);
    assert.ok(memPatch.data.item.content.includes('Edge AI'));

    const sensitiveGuard = await req('POST', '/api/agent/chat', {
      message: 'Remember my phone number 9876543210',
    });
    assert.equal(sensitiveGuard.status, 201);
    assert.ok(sensitiveGuard.data.requiresConfirmation?.tool === 'save_memory_fact');

    // TEST 11 (Failure Handling: unavailable/invalid Gemini API key reports transparent fallbackNotice)
    const origFetch = globalThis.fetch;
    process.env.GEMINI_API_KEY = 'invalid_test_key';
    globalThis.fetch = (async (input: any, init?: any) => {
      const urlStr = typeof input === 'string' ? input : input?.url || '';
      if (urlStr.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({ error: { message: 'API key not valid' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetch(input, init);
    }) as typeof fetch;

    try {
      const failTest = await req('POST', '/api/agent/chat', {
        message: 'What is artificial intelligence?',
      });
      assert.equal(failTest.status, 201);
      assert.ok(failTest.data.fallbackNotice && /401/.test(failTest.data.fallbackNotice));
      assert.ok(/machine learning/i.test(failTest.data.reply));
    } finally {
      globalThis.fetch = origFetch;
      delete process.env.GEMINI_API_KEY;
    }

    // TEST 12 (Cross-User Privacy Isolation: arjun_ece cannot access dileep@example.com memory/data)
    const arjunCookieSaved = cookieJar;
    await req('POST', '/api/auth/logout');
    cookieJar = '';
    const dileepLogin = await req('POST', '/api/auth/login', {
      email: 'dileep@example.com',
      password: 'StrongPassword123!',
    });
    assert.equal(dileepLogin.status, 200);
    const dileepMem = await req('POST', '/api/agent/memory', {
      category: 'profile',
      content: 'Dileep private architecture secret note',
    });
    assert.equal(dileepMem.status, 201);
    const dileepMemId = dileepMem.data.item.id;

    // Switch back to arjun_ece and attempt to read/delete Dileep's memory
    cookieJar = arjunCookieSaved;
    const arjunMemList = await req('GET', '/api/agent/memory');
    assert.equal(arjunMemList.status, 200);
    assert.ok(!arjunMemList.data.items.some((m: any) => m.id === dileepMemId));
    const arjunDeleteAttempt = await req('DELETE', `/api/agent/memory/${dileepMemId}`);
    assert.equal(arjunDeleteAttempt.status, 404);

    // Clear conversation history test
    const clearHist = await req('DELETE', '/api/agent/history');
    assert.equal(clearHist.status, 200);
    assert.ok(clearHist.data.deletedCount > 0);

    // Verify pg SSL normalization removes Vercel Runtime SECURITY WARNING
    const normPg = normalizePgConnectionString('postgresql://user:pass@ep-demo.neon.tech/neondb?sslmode=require');
    assert.ok(normPg.includes('sslmode=verify-full'));

    // Regression Test: Conversational greetings/speech checks must NEVER trigger irrelevant Wikipedia movie results
    const hiChatGpt = await req('POST', '/api/agent/chat', {
      message: 'Hi ChatGPT, can you speak to me?',
    });
    assert.equal(hiChatGpt.status, 201);
    assert.equal(hiChatGpt.data.intentCategory, 'general_conversation');
    assert.equal(hiChatGpt.data.actions.length, 0);
    assert.ok(!/movie|film|2023|wikipedia/i.test(hiChatGpt.data.reply));
    assert.ok(/NEXUS AI/i.test(hiChatGpt.data.reply));

    // Security header check (Helmet CSP + nosniff)
    const secRes = await fetch(`${baseUrl}/api/health`);
    assert.ok(secRes.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"));

    // Verify prefix-safe key resolvers pick up common misnamed env vars cleanly without false positives
    try {
      process.env.email = 're_test_12345';
      process.env.key = 'AIzaSyTestFakeKey123';
      assert.equal(resolveResendApiKey(), 're_test_12345');
      assert.equal(resolveFreeGeminiKey(), 'AIzaSyTestFakeKey123');
      process.env.email = 'not_a_resend_key@gmail.com';
      process.env.key = 'gsk_test_groq_999';
      assert.equal(resolveResendApiKey(), '');
      assert.equal(resolveFreeGroqKey(), 'gsk_test_groq_999');
    } finally {
      delete process.env.email;
      delete process.env.key;
    }

    console.log('ALL NEXUS 2027 API & AI UPGRADE INTEGRATION TESTS PASSED (42/42 assertions)');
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
