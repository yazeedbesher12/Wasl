import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { isEmail } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { DEFAULT_LOCALE } from '@wasl/shared';
import type { UserImportResult, UserImportRow } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import { requireActor } from './authorization';
import { STORAGE } from './repositories';
import type { FoundationStorage, Repositories } from './repositories';

type ImportRole = 'TEACHER' | 'STUDENT' | 'PARENT';
interface Parsed { line: number; email: string; fullName: string; role: ImportRole | null; roleText: string; password: string }
const MAX_ROWS = 500;
const ROLE_NAMES: Record<string, ImportRole> = {
  teacher: 'TEACHER', student: 'STUDENT', parent: 'PARENT',
  'معلم': 'TEACHER', 'معلمة': 'TEACHER', 'طالب': 'STUDENT', 'طالبة': 'STUDENT', 'ولي أمر': 'PARENT', 'ولي امر': 'PARENT', 'ولية أمر': 'PARENT',
};
const HEADERS: Record<string, keyof Omit<Parsed, 'line' | 'role'> | 'role'> = {
  email: 'email', 'e-mail': 'email', 'البريد': 'email', 'البريد الإلكتروني': 'email',
  fullname: 'fullName', full_name: 'fullName', name: 'fullName', 'الاسم': 'fullName', 'الاسم الكامل': 'fullName',
  role: 'role', 'الدور': 'role', password: 'password', 'كلمة المرور': 'password',
};

/** RFC 4180 fields: commas or semicolons, quoted values and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = firstLine.split(';').length > firstLine.split(',').length ? ';' : ',';
  const rows: string[][] = []; let row: string[] = []; let field = ''; let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delimiter) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && source[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (quoted) throw new BadRequestException('The CSV has an unterminated quoted value');
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim() !== ''));
}

@Injectable()
export class ImportService {
  constructor(@Inject(STORAGE) private storage: FoundationStorage) {}

  private parse(csv: string): Parsed[] {
    const [header, ...body] = parseCsv(csv);
    if (!header) throw new BadRequestException('The CSV is empty');
    const columns = header.map(h => HEADERS[h.trim().toLowerCase()] ?? HEADERS[h.trim()]);
    for (const required of ['email', 'fullName', 'role'] as const) if (!columns.includes(required)) throw new BadRequestException(`The CSV header needs an ${required} column`);
    if (body.length > MAX_ROWS) throw new BadRequestException(`Import at most ${MAX_ROWS} rows at a time`);
    return body.map((cells, index) => {
      const value = (key: string) => (cells[columns.indexOf(key as never)] ?? '').trim();
      const roleText = value('role');
      return { line: index + 2, email: value('email').toLowerCase(), fullName: value('fullName'), roleText, role: ROLE_NAMES[roleText.toLowerCase()] ?? (['TEACHER', 'STUDENT', 'PARENT'].includes(roleText.toUpperCase()) ? roleText.toUpperCase() as ImportRole : null), password: cells[columns.indexOf('password' as never)] ?? '' };
    });
  }

  /** Decides each row's outcome against current data, without writing. */
  private async plan(r: Repositories, rows: Parsed[]): Promise<UserImportRow[]> {
    const seen = new Set<string>();
    const memberships = await r.people.memberships();
    const result: UserImportRow[] = [];
    for (const row of rows) {
      const base = { line: row.line, email: row.email, role: row.role ?? row.roleText };
      const fail = (message: string) => result.push({ ...base, outcome: 'error', message });
      if (!isEmail(row.email) || row.email.length > 254) { fail('Invalid email address'); continue; }
      if (!row.role) { fail('Role must be teacher, student or parent'); continue; }
      const key = row.email + '|' + row.role;
      if (seen.has(key)) { fail('Duplicate row for this email and role'); continue; }
      seen.add(key);
      const user = await r.identity.personByEmail(row.email);
      if (user) {
        if (!user.active) { fail('This account is deactivated'); continue; }
        const membership = memberships.find(m => m.userId === user.id && m.role === row.role);
        if (membership?.active) result.push({ ...base, outcome: 'skip', message: 'Already a member with this role' });
        else result.push({ ...base, outcome: 'add-membership' });
        continue;
      }
      if (!row.fullName || row.fullName.length > 200) { fail('A new account needs a full name (1-200 characters)'); continue; }
      if (row.password.length < 12 || Buffer.byteLength(row.password, 'utf8') > 72) { fail('A new account needs a password of 12 to 72 bytes'); continue; }
      result.push({ ...base, outcome: 'create' });
    }
    return result;
  }

  private summary(rows: UserImportRow[], applied: boolean): UserImportResult {
    const count = (outcome: UserImportRow['outcome']) => rows.filter(r => r.outcome === outcome).length;
    return { applied, created: count('create'), memberships: count('add-membership'), skipped: count('skip'), errors: count('error'), rows };
  }

  private run<T>(actor: AuthUser, work: (r: Repositories) => Promise<T>) {
    if (actor.role !== 'SCHOOL_ADMIN' || !actor.schoolId) throw new ForbiddenException();
    return this.storage.run({ kind: 'school-administration', userId: actor.sub, schoolId: actor.schoolId }, async r => { await requireActor(r, actor, ['SCHOOL_ADMIN']); return work(r); });
  }

  /** All or nothing: rows are applied only when no row has an error. */
  async import(actor: AuthUser, csv: string, dryRun = false): Promise<UserImportResult> {
    const rows = this.parse(csv);
    const preview = await this.run(actor, r => this.plan(r, rows));
    if (dryRun || preview.some(p => p.outcome === 'error')) return this.summary(preview, false);
    // Hash outside the transaction, only for accounts that will be created.
    const hashes = new Map<number, string>();
    for (const p of preview) if (p.outcome === 'create') hashes.set(p.line, await bcrypt.hash(rows.find(r => r.line === p.line)!.password, 12));
    return this.run(actor, async r => {
      const current = await this.plan(r, rows);
      if (current.some((p, i) => p.outcome !== preview[i].outcome)) throw new ConflictException('People changed while importing; review the file and try again');
      const memberships = await r.people.memberships();
      const now = new Date();
      for (const p of current) {
        const row = rows.find(v => v.line === p.line)!;
        const role = row.role!;
        if (p.outcome === 'create') {
          const user = await r.identity.createPerson({ id: randomUUID(), email: row.email, fullName: row.fullName, passwordHash: hashes.get(p.line)!, preferredLanguage: DEFAULT_LOCALE, active: true, createdAt: now });
          await r.people.createMembership({ id: randomUUID(), userId: user.id, schoolId: actor.schoolId!, role, active: true, createdAt: now });
        } else if (p.outcome === 'add-membership') {
          const user = (await r.identity.personByEmail(row.email))!;
          const old = memberships.find(m => m.userId === user.id && m.role === role);
          if (old) await r.people.setMembershipActive(old.id, true);
          else await r.people.createMembership({ id: randomUUID(), userId: user.id, schoolId: actor.schoolId!, role, active: true, createdAt: now });
        }
      }
      return this.summary(current, true);
    });
  }
}
