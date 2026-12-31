import type { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../utils/crypto.js';
import { dbGet, getJwtSecret } from '../db/database.js';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    username: string;
    email: string;
    fullName: string;
  };
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const cookieToken = req.cookies?.nexus_token as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const token = cookieToken || bearerToken;

    if (!token) {
      res.status(401).json({ error: 'Owner authentication required' });
      return;
    }

    const secret = await getJwtSecret();
    const payload = verifyToken(token, secret);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired session' });
      return;
    }

    const user = await dbGet<{
      id: string;
      username: string | null;
      email: string | null;
      full_name: string;
      token_version: number | null;
    }>('SELECT id, username, email, full_name, token_version FROM users WHERE id = ?', [payload.sub]);

    if (!user) {
      res.status(401).json({ error: 'User account not found' });
      return;
    }

    if (payload.tv !== undefined && Number(user.token_version ?? 1) !== Number(payload.tv)) {
      res.status(401).json({ error: 'Session revoked after password change. Please sign in again.' });
      return;
    }

    req.user = {
      id: user.id,
      username: user.username || '',
      email: user.email || '',
      fullName: user.full_name,
    };
    next();
  } catch (err) {
    next(err);
  }
}
