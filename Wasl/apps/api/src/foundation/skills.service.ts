import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { skillLevel } from '@wasl/shared';
import type { ClassSkillMapDto, LearningPathDto, LearningPathItemDto, PathRuleDto, PersonRef, QuestionSkillsDto, SkillDto, SkillMapDto } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import { assessmentStatus } from './assessment.policy';
import { activeStudents } from './communication.policy';
import type { Assessment, PathRule, Skill, SkillEvidence, SkillPrerequisite, SubmissionWithAnswers } from './entities';
import type { Repositories } from './repositories';
import { SupportContext, classRefs, notFound, people, staffClass, visibleClasses } from './support.context';
import type { PathRuleCreateDto, PathRuleUpdateDto, SkillCreateDto, SkillUpdateDto } from './support.dto';

const round = (n: number) => Math.round(n * 10) / 10;
export const skillDto = (s: Skill, prerequisites: SkillPrerequisite[]): SkillDto => ({ id: s.id, schoolId: s.schoolId, subjectId: s.subjectId, code: s.code, nameAr: s.nameAr, nameEn: s.nameEn, description: s.description, prerequisiteIds: prerequisites.filter(p => p.skillId === s.id).map(p => p.prerequisiteId).sort(), createdAt: s.createdAt.toISOString() });
const ruleDto = (r: PathRule): PathRuleDto => ({ id: r.id, schoolId: r.schoolId, sectionSubjectId: r.sectionSubjectId, skillId: r.skillId, threshold: r.threshold, lessonId: r.lessonId, assessmentId: r.assessmentId, note: r.note, active: r.active, createdAt: r.createdAt.toISOString() });

/** Score per skill: earned over possible across every released assessment, 0..100. */
export function skillScores(evidence: SkillEvidence[]) {
  const totals = new Map<string, { earned: number; possible: number; count: number }>();
  for (const e of evidence) {
    if (!e.skillId) continue;
    const t = totals.get(e.skillId) ?? { earned: 0, possible: 0, count: 0 };
    t.earned += e.earned; t.possible += e.possible; t.count++;
    totals.set(e.skillId, t);
  }
  return new Map([...totals].map(([id, t]) => [id, { score: round(t.earned / t.possible * 100), count: t.count }]));
}

/** Depth in the prerequisite graph (0 = foundation); cycles are cut. Used to order catch-up work. */
export function skillDepths(prerequisites: SkillPrerequisite[]) {
  const depth = new Map<string, number>();
  const visit = (id: string, path: Set<string>): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (path.has(id)) return 0;
    path.add(id);
    const parents = prerequisites.filter(p => p.skillId === id).map(p => visit(p.prerequisiteId, path));
    path.delete(id);
    const d = parents.length ? Math.max(...parents) + 1 : 0;
    depth.set(id, d);
    return d;
  };
  for (const p of prerequisites) { visit(p.skillId, new Set()); visit(p.prerequisiteId, new Set()); }
  return depth;
}

/**
 * Freezes released marks as evidence, inside the release transaction. The values are
 * re-derived by the database policy; the same arithmetic is used here.
 */
export async function recordEvidence(r: Repositories, a: Assessment, submissions: SubmissionWithAnswers[]) {
  const links = await r.assessments.questions(a.id);
  const points = new Map<string, number>();
  for (const link of links) { const q = await r.questions.getQuestion(link.questionId); if (q) points.set(q.id, q.points); }
  const tags = await r.support.questionSkills(links.map(l => l.questionId));
  const skills = new Set(tags.map(t => t.skillId));
  const now = new Date();
  const rows: SkillEvidence[] = [];
  for (const s of submissions.filter(v => v.status === 'GRADED')) {
    const score = new Map(s.answers.map(v => [v.questionId, v.score ?? 0]));
    const sum = (ids: string[]) => ({ earned: ids.reduce((t, id) => t + (score.get(id) ?? 0), 0), possible: ids.reduce((t, id) => t + (points.get(id) ?? 0), 0) });
    const all = sum(links.map(l => l.questionId));
    const base = { schoolId: a.schoolId, studentId: s.studentId, sectionSubjectId: a.sectionSubjectId, assessmentId: a.id, recordedAt: now };
    if (all.possible > 0) rows.push({ ...base, id: randomUUID(), skillId: null, ...all });
    for (const skill of skills) {
      const tagged = sum(tags.filter(t => t.skillId === skill).map(t => t.questionId));
      if (tagged.possible > 0) rows.push({ ...base, id: randomUUID(), skillId: skill, ...tagged });
    }
  }
  await r.support.insertMany('evidence', rows);
}

@Injectable()
export class SkillsService {
  constructor(private ctx: SupportContext) {}

  /** Subjects an actor teaches (or all for administrators), from open-year assignments when writing. */
  private async subjectIds(r: Repositories, actor: AuthUser, write = false) {
    if (actor.role === 'SCHOOL_ADMIN') return new Set((await r.academics.list('subjects')).map(s => s.id));
    const classes = await visibleClasses(r, actor);
    if (!write) return new Set(classes.map(a => a.subjectId));
    const years = new Set((await r.academics.list('academicYears')).filter(y => !y.archived).map(y => y.id));
    const sections = new Set((await r.academics.list('sections')).filter(s => years.has(s.academicYearId)).map(s => s.id));
    return new Set(classes.filter(a => sections.has(a.sectionId)).map(a => a.subjectId));
  }
  private async writePrerequisites(r: Repositories, skill: Skill, ids: string[]) {
    const skills = await r.support.list('skills');
    for (const id of ids) if (id === skill.id || skills.find(s => s.id === id)?.subjectId !== skill.subjectId) throw new BadRequestException('Prerequisites must be other skills of the same subject');
    // Reject cycles: a prerequisite may not already depend on this skill.
    const all = (await r.support.prerequisites()).filter(p => p.skillId !== skill.id);
    const reaches = (from: string, seen = new Set<string>()): boolean => from === skill.id || !seen.has(from) && (seen.add(from), all.filter(p => p.skillId === from).some(p => reaches(p.prerequisiteId, seen)));
    if (ids.some(id => reaches(id))) throw new ConflictException('These prerequisites would create a loop');
    await r.support.replacePrerequisites(skill.id, ids.map(prerequisiteId => ({ schoolId: skill.schoolId, skillId: skill.id, prerequisiteId })));
  }

  list(actor: AuthUser, subjectId?: string) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER', 'STUDENT'], async r => {
      const subjects = await this.subjectIds(r, actor);
      const prerequisites = await r.support.prerequisites();
      return (await r.support.list('skills')).filter(s => subjects.has(s.subjectId) && (!subjectId || s.subjectId === subjectId))
        .sort((a, b) => (a.code ?? '').localeCompare(b.code ?? '') || a.nameEn.localeCompare(b.nameEn)).map(s => skillDto(s, prerequisites));
    });
  }
  create(actor: AuthUser, input: SkillCreateDto) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      if (!(await this.subjectIds(r, actor, true)).has(input.subjectId)) throw notFound();
      const skill = await r.support.create('skills', { id: randomUUID(), schoolId: actor.schoolId!, subjectId: input.subjectId, code: input.code ?? null, nameAr: input.nameAr, nameEn: input.nameEn, description: input.description ?? null, createdBy: actor.sub, createdAt: new Date() });
      if (input.prerequisiteIds?.length) await this.writePrerequisites(r, skill, input.prerequisiteIds);
      return skillDto(skill, await r.support.prerequisites());
    }, true);
  }
  update(actor: AuthUser, id: string, input: SkillUpdateDto) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const old = await r.support.get('skills', id);
      if (!old || !(await this.subjectIds(r, actor, true)).has(old.subjectId)) throw notFound();
      const skill = await r.support.update('skills', { ...old, nameAr: input.nameAr ?? old.nameAr, nameEn: input.nameEn ?? old.nameEn, code: input.code === undefined ? old.code : input.code, description: input.description === undefined ? old.description : input.description });
      if (input.prerequisiteIds) await this.writePrerequisites(r, skill, input.prerequisiteIds);
      return skillDto(skill, await r.support.prerequisites());
    }, true);
  }

  // ---------- Question tags (question-bank pool, like question editing) ----------
  private async taggable(r: Repositories, actor: AuthUser, questionId: string, write: boolean) {
    const q = await r.questions.getQuestion(questionId);
    const bank = q && await r.questions.getBank(q.questionBankId);
    if (!q || !bank || !(await this.subjectIds(r, actor, write)).has(bank.subjectId)) throw notFound();
    if (write && actor.role === 'TEACHER' && bank.ownerId !== actor.sub) throw notFound();
    return bank;
  }
  questionSkills(actor: AuthUser, questionId: string): Promise<QuestionSkillsDto> {
    return this.ctx.staff(actor, false, async r => {
      await this.taggable(r, actor, questionId, false);
      return { questionId, skillIds: (await r.support.questionSkills([questionId])).map(t => t.skillId).sort() };
    });
  }
  setQuestionSkills(actor: AuthUser, questionId: string, skillIds: string[]): Promise<QuestionSkillsDto> {
    return this.ctx.staff(actor, true, async r => {
      const bank = await this.taggable(r, actor, questionId, true);
      const skills = await r.support.list('skills');
      if (skillIds.some(id => skills.find(s => s.id === id)?.subjectId !== bank.subjectId)) throw new BadRequestException('Tag questions only with skills of the bank subject');
      await r.support.replaceQuestionSkills(questionId, skillIds.map(skillId => ({ schoolId: bank.schoolId, questionId, skillId })));
      return { questionId, skillIds: [...skillIds].sort() };
    });
  }

  // ---------- Skill maps ----------
  private async map(r: Repositories, student: PersonRef): Promise<SkillMapDto> {
    const classes = await visibleClasses(r, { sub: student.id, role: 'STUDENT' });
    const subjectIds = [...new Set(classes.map(a => a.subjectId))];
    const scores = skillScores((await r.support.list('evidence')).filter(e => e.studentId === student.id));
    const prerequisites = await r.support.prerequisites();
    const skills = await r.support.list('skills');
    const subjects = await Promise.all(subjectIds.map(async id => {
      const subject = await r.academics.get('subjects', id);
      return { subjectId: id, nameAr: subject?.nameAr ?? '', nameEn: subject?.nameEn ?? '', skills: skills.filter(s => s.subjectId === id).sort((a, b) => a.nameEn.localeCompare(b.nameEn)).map(s => {
        const score = scores.get(s.id)?.score ?? null;
        return { skill: skillDto(s, prerequisites), score, level: skillLevel(score), evidence: scores.get(s.id)?.count ?? 0 };
      }) };
    }));
    return { student, subjects: subjects.filter(s => s.skills.length).sort((a, b) => a.nameEn.localeCompare(b.nameEn)) };
  }
  mySkillMap(actor: AuthUser) { return this.ctx.run(actor, ['STUDENT'], async r => this.map(r, await people(r)(actor.sub))); }
  childSkillMap(actor: AuthUser, studentId: string, schoolId?: string) { return this.ctx.child(actor, studentId, schoolId, (r, student) => this.map(r, student)); }
  classSkillMap(actor: AuthUser, assignmentId: string): Promise<ClassSkillMapDto> {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const a = await staffClass(r, actor, assignmentId);
      const prerequisites = await r.support.prerequisites();
      const skills = (await r.support.list('skills')).filter(s => s.subjectId === a.subjectId).sort((x, y) => x.nameEn.localeCompare(y.nameEn));
      const evidence = (await r.support.list('evidence')).filter(e => e.sectionSubjectId === assignmentId);
      const name = people(r);
      const students = await Promise.all((await activeStudents(r, assignmentId)).map(async id => {
        const scores = skillScores(evidence.filter(e => e.studentId === id));
        return { student: await name(id), scores: Object.fromEntries(skills.map(s => [s.id, scores.get(s.id)?.score ?? null])) };
      }));
      students.sort((x, y) => x.student.fullName.localeCompare(y.student.fullName));
      return { sectionSubjectId: assignmentId, skills: skills.map(s => skillDto(s, prerequisites)), students };
    });
  }

  // ---------- Path rules ----------
  rules(actor: AuthUser, sectionSubjectId?: string) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const classes = new Set((await visibleClasses(r, actor)).map(a => a.id));
      return (await r.support.list('rules')).filter(v => classes.has(v.sectionSubjectId) && (!sectionSubjectId || v.sectionSubjectId === sectionSubjectId))
        .sort((x, y) => +x.createdAt - +y.createdAt).map(ruleDto);
    });
  }
  private async checkRuleTargets(r: Repositories, assignmentId: string, subjectId: string, skillId: string, lessonId: string | null, assessmentId: string | null) {
    const skill = await r.support.get('skills', skillId);
    if (!skill || skill.subjectId !== subjectId) throw new BadRequestException('The skill must belong to this class subject');
    if (lessonId) {
      const lesson = await r.content.getLesson(lessonId);
      const unit = lesson && await r.content.getUnit(lesson.unitId);
      if (!unit || unit.sectionSubjectId !== assignmentId) throw new BadRequestException('The lesson must belong to this class');
    }
    if (assessmentId && (await r.assessments.get(assessmentId))?.sectionSubjectId !== assignmentId) throw new BadRequestException('The assessment must belong to this class');
  }
  createRule(actor: AuthUser, input: PathRuleCreateDto) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const a = await staffClass(r, actor, input.sectionSubjectId, true);
      const lessonId = input.lessonId ?? null; const assessmentId = input.assessmentId ?? null; const note = input.note ?? null;
      if (!lessonId && !assessmentId && !note) throw new BadRequestException('A rule needs a lesson, an assessment or a note for the student');
      await this.checkRuleTargets(r, a.id, a.subjectId, input.skillId, lessonId, assessmentId);
      return ruleDto(await r.support.create('rules', { id: randomUUID(), schoolId: actor.schoolId!, sectionSubjectId: a.id, skillId: input.skillId, threshold: input.threshold, lessonId, assessmentId, note, active: true, createdBy: actor.sub, createdAt: new Date() }));
    }, true);
  }
  updateRule(actor: AuthUser, id: string, input: PathRuleUpdateDto) {
    return this.ctx.run(actor, ['SCHOOL_ADMIN', 'TEACHER'], async r => {
      const old = await r.support.get('rules', id);
      if (!old) throw notFound();
      const a = await staffClass(r, actor, old.sectionSubjectId, true);
      const next: PathRule = { ...old, threshold: input.threshold ?? old.threshold, lessonId: input.lessonId === undefined ? old.lessonId : input.lessonId, assessmentId: input.assessmentId === undefined ? old.assessmentId : input.assessmentId, note: input.note === undefined ? old.note : input.note, active: input.active ?? old.active };
      if (!next.lessonId && !next.assessmentId && !next.note) throw new BadRequestException('A rule needs a lesson, an assessment or a note for the student');
      await this.checkRuleTargets(r, a.id, a.subjectId, next.skillId, next.lessonId, next.assessmentId);
      return ruleDto(await r.support.update('rules', next));
    }, true);
  }

  // ---------- Learning paths, computed from the current evidence ----------
  private async path(r: Repositories, student: PersonRef): Promise<LearningPathDto> {
    const classes = await visibleClasses(r, { sub: student.id, role: 'STUDENT' });
    const classIds = new Set(classes.map(a => a.id));
    const scores = skillScores((await r.support.list('evidence')).filter(e => e.studentId === student.id));
    const prerequisites = await r.support.prerequisites();
    const skills = await r.support.list('skills');
    const progress = (await r.support.list('progress')).filter(p => p.studentId === student.id);
    const ref = classRefs(r);
    const items: LearningPathItemDto[] = [];
    for (const rule of (await r.support.list('rules')).filter(v => v.active && classIds.has(v.sectionSubjectId))) {
      const result = scores.get(rule.skillId);
      const skill = skills.find(s => s.id === rule.skillId);
      if (!result || !skill || result.score >= rule.threshold) continue;
      const lesson = rule.lessonId ? await r.content.getLesson(rule.lessonId) : null;
      const visibleLesson = lesson?.status === 'PUBLISHED' ? lesson : null;
      const assessment = rule.assessmentId ? await r.assessments.get(rule.assessmentId) : null;
      const visibleAssessment = assessment && assessment.status !== 'DRAFT' ? assessment : null;
      const lessonProgress = visibleLesson ? progress.find(p => p.lessonId === visibleLesson.id) : undefined;
      const submitted = visibleAssessment ? await r.assessments.studentSubmission(visibleAssessment.id, student.id) : null;
      const lessonDone = !!lessonProgress?.completedAt;
      const assessmentDone = !!submitted && submitted.status !== 'IN_PROGRESS';
      if (!visibleLesson && !visibleAssessment && !rule.note) continue;
      items.push({ ruleId: rule.id, class: await ref(rule.sectionSubjectId), skill: skillDto(skill, prerequisites), score: result.score, threshold: rule.threshold, note: rule.note,
        lesson: visibleLesson ? { id: visibleLesson.id, title: visibleLesson.title, progress: lessonProgress?.progress ?? 0, done: lessonDone } : null,
        assessment: visibleAssessment ? { id: visibleAssessment.id, title: visibleAssessment.title, status: assessmentStatus(visibleAssessment), done: assessmentDone } : null,
        done: (!visibleLesson || lessonDone) && (!visibleAssessment || assessmentDone) && !!(visibleLesson || visibleAssessment) });
    }
    // Weakest skills first, then foundations before the skills that build on them.
    const depth = skillDepths(prerequisites);
    items.sort((a, b) => Number(a.done) - Number(b.done) || (depth.get(a.skill.id) ?? 0) - (depth.get(b.skill.id) ?? 0) || a.score - b.score || a.ruleId.localeCompare(b.ruleId));
    return { student, items };
  }
  myLearningPath(actor: AuthUser) { return this.ctx.run(actor, ['STUDENT'], async r => this.path(r, await people(r)(actor.sub))); }
  childLearningPath(actor: AuthUser, studentId: string, schoolId?: string) { return this.ctx.child(actor, studentId, schoolId, (r, student) => this.path(r, student)); }
}
