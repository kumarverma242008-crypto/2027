import { handleSchedule } from '@vercel/schedules';
import { runScheduledDigests } from '../../server/services/dailyDigest.js';

export const POST = handleSchedule(async (metadata) => {
  const result = await runScheduledDigests(metadata.executionId);
  console.log(
    `[NEXUS 2027 Schedule] ${metadata.name} exec=${metadata.executionId} at=${metadata.scheduledAt.toISOString()} processed=${result.processed} sent=${result.sent}`
  );
});
