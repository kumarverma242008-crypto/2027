import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  buildMorningDigest,
  buildEveningDigest,
  dispatchDigestForUser,
  type DigestType,
} from '../services/dailyDigest.js';

const router = Router();
router.use(requireAuth);

router.get('/preview', async (req: AuthenticatedRequest, res) => {
  const type = (req.query.type === 'evening' ? 'evening' : 'morning') as DigestType;
  const db = getDb();
  const profile = db.prepare('SELECT digest_timezone, notification_email FROM profiles WHERE user_id = ?').get(req.user!.id) as any;
  const tz = profile?.digest_timezone || 'Asia/Kolkata';

  const digest =
    type === 'morning'
      ? await buildMorningDigest(req.user!.id, tz)
      : await buildEveningDigest(req.user!.id, tz);

  res.json({
    digest,
    recipientEmail: profile?.notification_email || req.user!.email || '',
    resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
  });
});

router.post('/send-test', async (req: AuthenticatedRequest, res) => {
  const type = (req.body?.type === 'evening' ? 'evening' : 'morning') as DigestType;
  const result = await dispatchDigestForUser(req.user!.id, type, { force: true });
  res.json(result);
});

router.get('/logs', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const logs = db
    .prepare(
      `SELECT id, digest_type, recipient_email, subject, status, provider, error_message, sent_for_date, created_at
       FROM email_digest_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`
    )
    .all(req.user!.id);
  res.json({ logs });
});

export default router;
