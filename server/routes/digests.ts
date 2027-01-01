import { Router } from 'express';
import { dbAll, dbGet } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  buildMorningDigest,
  buildEveningDigest,
  dispatchDigestForUser,
  resolveResendApiKey,
  type DigestType,
} from '../services/dailyDigest.js';

const router = Router();
router.use(requireAuth);

router.get('/preview', async (req: AuthenticatedRequest, res, next) => {
  try {
    const type = (req.query.type === 'evening' ? 'evening' : 'morning') as DigestType;
    const profile = await dbGet<any>(
      'SELECT digest_timezone, notification_email FROM profiles WHERE user_id = ?',
      [req.user!.id]
    );
    const tz = profile?.digest_timezone || 'Asia/Kolkata';

    const digest =
      type === 'morning'
        ? await buildMorningDigest(req.user!.id, tz)
        : await buildEveningDigest(req.user!.id, tz);

    res.json({
      digest,
      recipientEmail: profile?.notification_email || req.user!.email || '',
      resendConfigured: Boolean(resolveResendApiKey()),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/send-test', async (req: AuthenticatedRequest, res, next) => {
  try {
    const type = (req.body?.type === 'evening' ? 'evening' : 'morning') as DigestType;
    const result = await dispatchDigestForUser(req.user!.id, type, { force: true });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/logs', async (req: AuthenticatedRequest, res, next) => {
  try {
    const logs = await dbAll(
      `SELECT id, digest_type, recipient_email, subject, status, provider, error_message, sent_for_date, created_at
       FROM email_digest_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
      [req.user!.id]
    );
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

export default router;
