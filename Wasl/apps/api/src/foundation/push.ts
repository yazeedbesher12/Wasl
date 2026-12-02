import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, Logger, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Observable, tap } from 'rxjs';
import type { NotificationType } from '@wasl/shared';
import type { Repositories } from './repositories';

export interface PushMessage { to: string; title: string; body: string; data: { notificationId: string; type: NotificationType } }
// Present only while push is enabled (WASL_PUSH_ENABLED=true); otherwise notify() skips the token lookup.
const outbox = new AsyncLocalStorage<Map<string, PushMessage>>();

export const PUSH_TITLES: Record<NotificationType, [string, string]> = {
  ANNOUNCEMENT_PUBLISHED: ['New announcement', 'إعلان جديد'],
  ASSESSMENT_PUBLISHED: ['New assignment or exam', 'واجب أو امتحان جديد'],
  SUBMISSION_RECEIVED: ['Submission received', 'تم استلام التسليم'],
  RESULTS_RELEASED: ['Results are available', 'النتائج متاحة الآن'],
};
const EXPO_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/;

/**
 * Queues pushes for notifications written in the current operation. The database
 * only returns tokens for rows created in this transaction. A failed request
 * sends nothing; a retried transaction yields the same deterministic ids.
 */
export async function queuePush(r: Repositories, rows: { id: string; type: NotificationType }[]) {
  const box = outbox.getStore();
  if (!box || !rows.length) return;
  const types = new Map(rows.map(row => [row.id, row.type]));
  for (const target of await r.support.pushTargets(rows.map(row => row.id))) {
    if (!EXPO_TOKEN.test(target.token)) continue;
    for (const [notificationId, type] of types) {
      const [en, ar] = PUSH_TITLES[type];
      box.set(`${notificationId}:${target.token}`, { to: target.token, title: ar, body: en, data: { notificationId, type } });
    }
  }
}

@Injectable()
export class PushSender {
  private readonly logger = new Logger('Push');
  constructor(private config: ConfigService) {}
  get enabled() { return this.config.get<string>('WASL_PUSH_ENABLED') === 'true'; }
  async send(messages: PushMessage[]) {
    if (!this.enabled || !messages.length) return;
    for (let i = 0; i < messages.length; i += 100) {
      try {
        const response = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(messages.slice(i, i + 100)), signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) this.logger.warn(`Push delivery rejected with HTTP ${response.status}`);
      } catch { this.logger.warn('Push delivery failed'); }
    }
  }
}

/** Runs each request with an outbox and delivers it only after the handler succeeded. */
@Injectable()
export class PushInterceptor implements NestInterceptor {
  constructor(private sender: PushSender) {}
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!this.sender.enabled) return next.handle();
    const box = new Map<string, PushMessage>();
    // Subscribe inside the store so the handler and its awaits all see this outbox.
    return new Observable(subscriber => outbox.run(box, () => next.handle()
      .pipe(tap({ complete: () => { void this.sender.send([...box.values()]); } }))
      .subscribe(subscriber)));
  }
}
