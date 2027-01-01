import { handleSchedule } from '@vercel/schedules';
import { runScheduledDigests } from '../../server/services/dailyDigest.js';
import { runEmailAutomationCycle } from '../../server/services/emailAutomationService.js';

export const POST = handleSchedule(async (metadata) => {
  const [digestResult, autoResult] = await Promise.all([
    runScheduledDigests(metadata.executionId),
    runEmailAutomationCycle({ force: false }),
  ]);
  console.log(
    `[NEXUS 2027 Schedule] ${metadata.name} exec=${metadata.executionId} at=${metadata.scheduledAt.toISOString()} digestsProcessed=${digestResult.processed} digestsSent=${digestResult.sent} autoQueued=${autoResult.queuedTotal} schedProcessed=${autoResult.processed} schedAccepted=${autoResult.accepted}`
  );
});
