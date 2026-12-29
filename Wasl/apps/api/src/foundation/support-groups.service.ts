import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { skillLevel, type SupportGroupAssignment, type SupportGroupPreview, type SupportSuggestion } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import { summarize, type State } from './adaptive.engine';
import { Snapshots } from './adaptive.snapshot';
import { activeStudents } from './communication.policy';
import { skillDepths, skillScores } from './skills.service';
import { SupportContext, notFound, people, staffClass } from './support.context';
import { classLessons } from './tracking.service';

const GROUP_SIZE = 5;

@Injectable()
export class SupportGroupsService {
  constructor(private ctx: SupportContext, private snapshots: Snapshots) {}

  preview(actor: AuthUser, classId: string): Promise<SupportGroupPreview> {
    return this.ctx.run(actor, ['TEACHER'], async r => {
      const cls = await staffClass(r, actor, classId, true);
      const students = await activeStudents(r, classId);
      const enrolled = new Set(students);
      const skills = (await r.support.list('skills')).filter(s => s.subjectId === cls.subjectId);
      const depth = skillDepths(await r.support.prerequisites());
      const lessons = (await classLessons(r, classId)).map(({ id, title }) => ({ id, title }));
      const rules = (await r.support.list('rules')).filter(p => p.active && p.sectionSubjectId === classId);
      const evidence = (await r.support.list('evidence')).filter(e => e.sectionSubjectId === classId && e.possible > 0);
      const rows = (await r.support.list('adaptiveSessions')).filter(s => s.sectionSubjectId === classId && enrolled.has(s.studentId));
      const pools = new Map((await r.support.list('adaptivePools')).filter(p => p.sectionSubjectId === classId).map(p => [p.id, p]));
      const parsed = new Map<string, ReturnType<Snapshots['open']>>();
      const adaptive = new Map<string, { total: number; independent: number }>();
      for (const row of rows) {
        const state: State = JSON.parse(row.state);
        const stored = pools.get(row.poolId);
        if (state.current || !stored) continue;
        const pool = parsed.get(stored.id) ?? this.snapshots.open(stored);
        parsed.set(stored.id, pool);
        for (const skill of pool.skills) {
          const report = summarize(pool, state, skill.id);
          if (report.finding === 'insufficient') continue;
          const key = row.studentId + ':' + skill.id;
          const tally = adaptive.get(key) ?? { total: 0, independent: 0 };
          tally.total += report.total;
          tally.independent += report.independent;
          adaptive.set(key, tally);
        }
      }

      const names = people(r);
      const groups = new Map<string, SupportSuggestion>();
      for (const studentId of students) {
        const scores = skillScores(evidence.filter(e => e.studentId === studentId));
        const needs = skills.flatMap(skill => {
          const released = scores.get(skill.id);
          const practice = adaptive.get(studentId + ':' + skill.id);
          const score = released?.score ?? (practice ? Math.round(practice.independent / practice.total * 1000) / 10 : null);
          const level = skillLevel(score);
          if (score === null || (level !== 'weak' && level !== 'developing')) return [];
          return [{ skill, score, level, observations: released?.count ?? practice!.total,
            source: released ? 'released' as const : 'adaptive' as const }];
        });
        needs.sort((a, b) => (depth.get(a.skill.id) ?? 0) - (depth.get(b.skill.id) ?? 0)
          || a.score - b.score || a.skill.id.localeCompare(b.skill.id));
        const need = needs[0];
        if (!need) continue;
        const { id, nameAr, nameEn } = need.skill;
        const key = id + ':' + need.level;
        const group = groups.get(key) ?? { skill: { id, nameAr, nameEn }, level: need.level, students: [],
          recommendedLessonIds: lessons.filter(l => rules.some(rule => rule.skillId === id && rule.lessonId === l.id)).map(l => l.id) };
        group.students.push({ student: await names(studentId), score: need.score, observations: need.observations, source: need.source });
        groups.set(key, group);
      }

      const suggestions: SupportSuggestion[] = [];
      for (const group of groups.values()) {
        group.students.sort((a, b) => a.score - b.score || a.student.id.localeCompare(b.student.id));
        for (let i = 0; i < group.students.length; i += GROUP_SIZE) {
          suggestions.push({ ...group, students: group.students.slice(i, i + GROUP_SIZE) });
        }
      }
      suggestions.sort((a, b) => a.skill.nameEn.localeCompare(b.skill.nameEn) || a.students[0].score - b.students[0].score);
      return { suggestions, lessons };
    });
  }

  assign(actor: AuthUser, classId: string, skillId: string, lessonId: string, studentIds: string[]) {
    return this.ctx.run(actor, ['TEACHER'], async r => {
      const cls = await staffClass(r, actor, classId, true);
      const skill = await r.support.get('skills', skillId);
      if (!skill || skill.subjectId !== cls.subjectId || !(await classLessons(r, classId)).some(l => l.id === lessonId)) throw notFound();
      const enrolled = new Set(await activeStudents(r, classId));
      if (studentIds.some(id => !enrolled.has(id))) throw new BadRequestException('Every selected student must be enrolled in the class');
      const existing = new Set((await r.support.list('groupAssignments')).filter(a =>
        a.sectionSubjectId === classId && a.lessonId === lessonId && a.skillId === skillId).map(a => a.studentId));
      const createdAt = new Date();
      await r.support.insertMany('groupAssignments', studentIds.filter(id => !existing.has(id)).map(studentId => ({
        id: randomUUID(), schoolId: cls.schoolId, sectionSubjectId: classId, skillId, lessonId, studentId, createdAt, createdBy: actor.sub,
      })));
      return { assigned: studentIds.length };
    }, true);
  }

  mine(actor: AuthUser): Promise<SupportGroupAssignment[]> {
    return this.ctx.run(actor, ['STUDENT'], async r => {
      const rows = (await r.support.list('groupAssignments')).filter(a => a.studentId === actor.sub);
      const skills = new Map((await r.support.list('skills')).map(s => [s.id, s]));
      const lessons = new Map((await r.content.listLessons()).filter(l => l.status === 'PUBLISHED').map(l => [l.id, l]));
      const classes = new Set<string>();
      for (const id of new Set(rows.map(a => a.sectionSubjectId))) {
        if ((await activeStudents(r, id)).includes(actor.sub)) classes.add(id);
      }
      return rows.sort((a, b) => +b.createdAt - +a.createdAt || a.id.localeCompare(b.id)).flatMap(a => {
        const skill = skills.get(a.skillId);
        const lesson = lessons.get(a.lessonId);
        if (!skill || !lesson || !classes.has(a.sectionSubjectId)) return [];
        return [{ id: a.id, skill: { id: skill.id, nameAr: skill.nameAr, nameEn: skill.nameEn }, lesson: { id: lesson.id, title: lesson.title } }];
      });
    });
  }
}
