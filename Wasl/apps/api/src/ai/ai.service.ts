import { ForbiddenException, BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type {
  AiQuestionDraftDto, AiQuestionsDto as AiQuestionsResult, AiRubricDto as AiRubricResult, AiStatusDto, AiSummaryDto as AiSummaryResult,
  AiUsageDto, Locale, TutorAnswerDto,
} from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import type { AiRequestKind, Lesson, SectionSubject } from '../foundation/entities';
import type { Repositories } from '../foundation/repositories';
import { SupportContext } from '../foundation/support.context';
import { localDay } from '../foundation/support.tables';
import { allowAssistance, assistancePaused, verificationPending } from '../foundation/coaching.policy';
import type { SupportLevel } from '@wasl/shared';
import { pendingReview } from '../foundation/review.engine';
import { AiClient } from './ai.client';
import type { AiUsage } from './ai.client';
import type { AiQuestionsDto, AiRubricDto, AiSummaryDto, TutorAskDto } from './ai.dto';

/** One lesson as the AI service sees it. Its id is the lesson id, so citations map back without a lookup. */
interface Source { id: string; title: string; text: string }
const MAX_SOURCE_TEXT = 60_000;
const notFound = () => new NotFoundException('Record not found');

/**
 * The AI tutor and the teacher drafting tools. Every request is scoped here, before the AI service sees anything:
 * a student gets only the published lessons of a class they are actively enrolled in (open academic year),
 * a teacher only the lessons of their own classes. Drafts are returned for review and never saved by this service.
 */
@Injectable()
export class AiService {
  private readonly limit: number;
  constructor(private ctx: SupportContext, private client: AiClient, config: ConfigService) {
    this.limit = Number(config.get('WASL_AI_DAILY_LIMIT') ?? 40);
  }

  status(actor: AuthUser): Promise<AiStatusDto> {
    return this.ctx.run(actor, ['TEACHER', 'STUDENT'], async r => ({ enabled: this.client.enabled, ...await this.usage(r, actor),
      ...(actor.role === 'STUDENT' && (await assistancePaused(r, actor.sub) || await verificationPending(r, actor.sub) || await pendingReview(r, actor.sub)) ? { assistancePaused: true } : {}) }));
  }

  async ask(actor: AuthUser, input: TutorAskDto, coaching?: {
    lessonIds: string[]; level: SupportLevel; simpler: boolean; variant: number;
  }): Promise<TutorAnswerDto> {
    const locale = input.locale ?? 'ar';
    const prepared = await this.ctx.run(actor, ['STUDENT'], async r => {
      await allowAssistance(r, actor.sub);
      if (await verificationPending(r, actor.sub) || await pendingReview(r, actor.sub)) throw new ForbiddenException('Complete the independent verification or review before requesting tutoring');
      await this.admit(r, actor);
      const assignment = (await studentClasses(r, actor.sub)).find(a => a.id === input.sectionSubjectId);
      if (!assignment) throw notFound();
      const lessons = (await classLessons(r, assignment.id)).filter(l => l.status === 'PUBLISHED' &&
        (!coaching || coaching.lessonIds.includes(l.id)));
      if (input.lessonId && !lessons.some(l => l.id === input.lessonId)) throw notFound();
      // The focused lesson leads; the rest keep course order.
      const ordered = input.lessonId ? [...lessons.filter(l => l.id === input.lessonId), ...lessons.filter(l => l.id !== input.lessonId)] : lessons;
      return { subject: await subjectName(r, assignment, locale), sources: ordered.map(source) };
    });
    const result = await this.client.post<{ answer: string; citations: { sourceId: string; title: string; quote: string }[]; grounded: boolean; usage: AiUsage }>('/v1/tutor/answer', {
      locale, subject: prepared.subject, question: input.question, history: input.history ?? [], sources: prepared.sources,
      focusSourceId: input.lessonId ?? null,
      ...(coaching ? { support: { level: coaching.level, simpler: coaching.simpler, variant: coaching.variant } } : {}),
    });
    const usage = await this.log(actor, 'TUTOR', result.usage);
    await this.ctx.run(actor, ['STUDENT'], async r => {
      await allowAssistance(r, actor.sub);
      if (await verificationPending(r, actor.sub) || await pendingReview(r, actor.sub)) throw new ForbiddenException('Complete the independent verification or review before requesting tutoring');
      if (!(await studentClasses(r, actor.sub)).some(c => c.id === input.sectionSubjectId)) throw notFound();
      const visible = (await classLessons(r, input.sectionSubjectId)).filter(l => l.status === 'PUBLISHED').map(source);
      if (!prepared.sources.every(s => visible.some(v => v.id === s.id && v.title === s.title && v.text === s.text))) throw notFound();
    });
    const known = new Map(prepared.sources.map(s => [s.id, s.title]));
    return {
      answer: result.answer, grounded: result.grounded,
      citations: result.citations.filter(c => known.has(c.sourceId)).map(c => ({ lessonId: c.sourceId, title: known.get(c.sourceId)!, quote: c.quote })),
      usage,
    };
  }

  async draftQuestions(actor: AuthUser, input: AiQuestionsDto): Promise<AiQuestionsResult> {
    const locale = input.locale ?? 'ar';
    const { subject, sources } = await this.teacherSources(actor, input.lessonIds, locale);
    const result = await this.client.post<{ questions: (Omit<AiQuestionDraftDto, 'lessonId'> & { sourceId: string | null })[]; usage: AiUsage }>('/v1/teacher/questions', {
      locale, subject, sources, count: input.count, types: input.types, difficulty: input.difficulty ?? 'medium', focus: input.focus ?? null,
    });
    const ids = new Set(sources.map(s => s.id));
    return {
      questions: result.questions.map(({ sourceId, ...q }) => ({ ...q, lessonId: sourceId && ids.has(sourceId) ? sourceId : null })),
      usage: await this.log(actor, 'QUESTIONS', result.usage),
    };
  }

  async summarize(actor: AuthUser, input: AiSummaryDto): Promise<AiSummaryResult> {
    const locale = input.locale ?? 'ar';
    const { subject, sources } = await this.teacherSources(actor, [input.lessonId], locale);
    if (!sources[0].text.trim()) throw new BadRequestException('This lesson has no text to summarize yet');
    const result = await this.client.post<Omit<AiSummaryResult, 'usage'> & { usage: AiUsage }>('/v1/teacher/summary', { locale, subject, source: sources[0] });
    return { summary: result.summary, keyPoints: result.keyPoints, vocabulary: result.vocabulary, usage: await this.log(actor, 'SUMMARY', result.usage) };
  }

  async rubric(actor: AuthUser, input: AiRubricDto): Promise<AiRubricResult> {
    const locale = input.locale ?? 'ar';
    const scoped = input.lessonIds?.length ? await this.teacherSources(actor, input.lessonIds, locale) : null;
    if (!scoped) await this.ctx.run(actor, ['TEACHER'], r => this.admit(r, actor));
    const result = await this.client.post<Omit<AiRubricResult, 'usage'> & { usage: AiUsage }>('/v1/teacher/rubric', {
      locale, subject: scoped?.subject ?? (locale === 'ar' ? 'عام' : 'General'), task: input.task, totalPoints: input.totalPoints, sources: scoped?.sources ?? [],
    });
    return { criteria: result.criteria, totalPoints: result.totalPoints, usage: await this.log(actor, 'RUBRIC', result.usage) };
  }

  /** Lessons of the teacher's own classes (any status: drafts are what a teacher prepares). All must share one subject. */
  private teacherSources(actor: AuthUser, lessonIds: string[], locale: Locale) {
    return this.ctx.run(actor, ['TEACHER'], async r => {
      await this.admit(r, actor);
      const mine = (await r.academics.list('sectionSubjects')).filter(a => a.teacherId === actor.sub);
      const lessons: Lesson[] = [];
      const classes = new Map<string, SectionSubject>();
      for (const id of lessonIds) {
        const lesson = await r.content.getLesson(id);
        const unit = lesson && await r.content.getUnit(lesson.unitId);
        const assignment = unit && mine.find(a => a.id === unit.sectionSubjectId);
        if (!lesson || !assignment) throw notFound();
        lessons.push(lesson);
        classes.set(assignment.subjectId, assignment);
      }
      if (classes.size !== 1) throw new BadRequestException('Choose lessons from one subject');
      return { subject: await subjectName(r, [...classes.values()][0], locale), sources: lessons.map(source) };
    });
  }

  /** Refuses before any work when the service is off or the person used today's allowance. */
  private async admit(r: Repositories, actor: AuthUser) {
    if (!this.client.enabled) throw new HttpException('The AI assistant is not configured', HttpStatus.SERVICE_UNAVAILABLE);
    if ((await this.usage(r, actor)).used >= this.limit) throw new HttpException('You have used today\'s AI allowance; try again tomorrow', HttpStatus.TOO_MANY_REQUESTS);
  }

  private async usage(r: Repositories, actor: AuthUser): Promise<AiUsageDto> {
    const today = localDay(new Date());
    const used = (await r.support.list('aiRequests')).filter(x => x.userId === actor.sub && localDay(x.createdAt) === today).length;
    return { used, limit: this.limit };
  }

  /** Records one model call (token counts only, never text). Calls that did not reach the model are free. */
  private log(actor: AuthUser, kind: AiRequestKind, usage: AiUsage): Promise<AiUsageDto> {
    return this.ctx.run(actor, ['TEACHER', 'STUDENT'], async r => {
      const inputTokens = Math.max(0, Math.trunc(usage?.inputTokens ?? 0));
      const outputTokens = Math.max(0, Math.trunc(usage?.outputTokens ?? 0));
      if (inputTokens + outputTokens > 0) {
        await r.support.create('aiRequests', { id: randomUUID(), schoolId: actor.schoolId!, userId: actor.sub, kind, inputTokens, outputTokens, createdAt: new Date() });
      }
      return this.usage(r, actor);
    });
  }
}

const source = (l: Lesson): Source => ({ id: l.id, title: l.title.slice(0, 300) || '—', text: (l.body ?? '').slice(0, MAX_SOURCE_TEXT) });

/** Classes with an active enrolment in an open academic year, as the content service shows students. */
async function studentClasses(r: Repositories, studentId: string): Promise<SectionSubject[]> {
  const enrolled = new Set((await r.academics.list('enrollments')).filter(e => e.studentId === studentId && e.status === 'ACTIVE').map(e => e.sectionId));
  const openYears = new Set((await r.academics.list('academicYears')).filter(y => !y.archived).map(y => y.id));
  const sections = new Set((await r.academics.list('sections')).filter(s => enrolled.has(s.id) && openYears.has(s.academicYearId)).map(s => s.id));
  return (await r.academics.list('sectionSubjects')).filter(a => sections.has(a.sectionId));
}

/** Lessons of one class in course order (unit order, then lesson order). */
async function classLessons(r: Repositories, assignmentId: string): Promise<Lesson[]> {
  const units = (await r.content.listUnits()).filter(u => u.sectionSubjectId === assignmentId).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  const rank = new Map(units.map((u, i) => [u.id, i]));
  return (await r.content.listLessons()).filter(l => rank.has(l.unitId))
    .sort((a, b) => rank.get(a.unitId)! - rank.get(b.unitId)! || a.order - b.order || a.id.localeCompare(b.id));
}

async function subjectName(r: Repositories, assignment: SectionSubject, locale: Locale) {
  const subject = await r.academics.get('subjects', assignment.subjectId);
  return (locale === 'ar' ? subject?.nameAr || subject?.nameEn : subject?.nameEn || subject?.nameAr) || (locale === 'ar' ? 'المادة' : 'Subject');
}
