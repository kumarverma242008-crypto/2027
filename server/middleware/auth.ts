import type { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../utils/crypto.js';
import { getDb } from '../db/database.js';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    username: string;
    email: string;
    fullName: string;
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const cookieToken = req.cookies?.nexus_token as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const token = cookieToken || bearerToken;

  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }

  const db = getDb();
  const user = db
    .prepare('SELECT id, username, email, full_name FROM users WHERE id = ?')
    .get(payload.sub) as { id: string; username: string | null; email: string | null; full_name: string } | undefined;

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
}
