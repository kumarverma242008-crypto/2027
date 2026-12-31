import type { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../utils/crypto.js';
import { dbGet } from '../db/database.js';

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

    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired session' });
      return;
    }

    const user = await dbGet<{ id: string; username: string | null; email: string | null; full_name: string }>(
      'SELECT id, username, email, full_name FROM users WHERE id = ?',
      [payload.sub]
    );

    if (!user) {
      res.status(401).json({ error: 'User account not found' });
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
