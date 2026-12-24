import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const WINDOW_MS = 60_000;
const LIMIT = 10;
const MAX_ENTRIES = 10_000;

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, RateLimitEntry>();

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const key = this.getClientIp(req);
    const now = Date.now();
    const existing = this.hits.get(key);

    if (!existing || now >= existing.resetAt) {
      this.cleanupIfNeeded(now);
      this.hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
      this.setHeaders(res, LIMIT - 1, Math.ceil(WINDOW_MS / 1000));
      return true;
    }

    if (existing.count >= LIMIT) {
      const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      this.setHeaders(res, 0, retryAfter);
      throw new HttpException(
        'Terlalu banyak permintaan, silakan coba lagi sebentar.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    existing.count += 1;
    const resetSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    this.setHeaders(res, LIMIT - existing.count, resetSec);
    return true;
  }

  private getClientIp(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    if (typeof raw === 'string') {
      const first = raw.split(',')[0].trim();
      if (first !== '') {
        return first;
      }
    }
    return req.ip || 'unknown';
  }

  private setHeaders(res: Response, remaining: number, resetSec: number): void {
    res.setHeader('X-RateLimit-Limit', String(LIMIT));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, remaining)));
    res.setHeader('X-RateLimit-Reset', String(resetSec));
  }

  private cleanupIfNeeded(now: number): void {
    if (this.hits.size < MAX_ENTRIES) {
      return;
    }
    for (const [k, entry] of this.hits) {
      if (now >= entry.resetAt) {
        this.hits.delete(k);
      }
    }
  }
}