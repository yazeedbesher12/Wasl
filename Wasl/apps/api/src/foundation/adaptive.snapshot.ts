import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { AdaptivePool } from './entities';
import type { Pool } from './adaptive.engine';

// The learner DB role can read class rows. It must never see the pool or answer keys.
@Injectable()
export class Snapshots {
  private readonly key?: Buffer;
  constructor(config: ConfigService) {
    const raw = config.get<string>('WASL_ADAPTIVE_KEY');
    if (raw && /^[a-f0-9]{64}$/i.test(raw)) this.key = Buffer.from(raw, 'hex');
    else if (config.get('WASL_STORAGE_DRIVER') === 'memory') this.key = randomBytes(32);
  }
  private requireKey() {
    if (!this.key) throw new ServiceUnavailableException('Adaptive pool storage requires WASL_ADAPTIVE_KEY');
    return this.key;
  }
  private context(row: Pick<AdaptivePool, 'id' | 'schoolId' | 'sectionSubjectId'>, purpose: 'adaptive-v1' | 'interactive-video-v1') {
    return Buffer.from([purpose, row.schoolId, row.sectionSubjectId, row.id].join('/'));
  }
  seal(row: Omit<AdaptivePool, 'snapshot'>, pool: Pool) {
    return this.sealJson(this.context(row, 'adaptive-v1'), pool);
  }
  sealVideo(row: Pick<AdaptivePool, 'id' | 'schoolId' | 'sectionSubjectId'>, setup: import('@wasl/shared').VideoSetup) {
    return this.sealJson(this.context(row, 'interactive-video-v1'), setup);
  }
  private sealJson(context: Buffer, payload: unknown) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.requireKey(), iv);
    cipher.setAAD(context);
    const data = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
  }
  open(row: AdaptivePool): Pool {
    return this.openJson(this.context(row, 'adaptive-v1'), row.snapshot);
  }
  openVideo(row: import('./entities').VideoPublication): import('@wasl/shared').VideoSetup {
    return this.openJson(this.context(row, 'interactive-video-v1'), row.sealedSetup);
  }
  private openJson(context: Buffer, snapshot: string) {
    const bytes = Buffer.from(snapshot, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', this.requireKey(), bytes.subarray(0, 12));
    decipher.setAAD(context);
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'));
  }
}
