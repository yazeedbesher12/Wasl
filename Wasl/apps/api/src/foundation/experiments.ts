import { BadRequestException, Body, ConflictException, Controller, Get, Injectable, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsNumber, IsObject, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { EXPERIMENT_REFERENCE, EXPERIMENTS, experimentValue, type ExperimentKind, type ExperimentResult, type ExperimentView } from '@wasl/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { activeStudents } from './communication.policy';
import { supportLesson } from './lesson-access';
import type { Repositories } from './repositories';
import { people, SupportContext } from './support.context';

class Setup {
  @IsIn(EXPERIMENTS) kind: ExperimentKind;
  @IsString() @MaxLength(1200) instruction: string;
}
class Setting {
  @IsInt() @Min(0) @Max(10) input: number;
  @IsInt() @Min(1) @Max(5) factor: number;
}
class Submit {
  @IsUUID() experimentId: string;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(-1000) @Max(1000) prediction: number;
  @IsArray() @ArrayMinSize(2) @ArrayMaxSize(10) @ArrayUnique((p: Setting) => p?.input + ':' + p?.factor)
  @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => Setting) observations: Setting[];
  @IsString() @MaxLength(1500) explanation: string;
}

@Injectable()
export class ExperimentsService {
  constructor(private ctx: SupportContext) {}

  private async current(r: Repositories, lessonId: string) {
    return (await r.support.list('experiments')).filter(e => e.lessonId === lessonId)
      .sort((a, b) => +b.createdAt - +a.createdAt || b.id.localeCompare(a.id))[0];
  }

  publish(actor: AuthUser, lessonId: string, input: Setup) {
    return this.ctx.run(actor, ['TEACHER'], async r => {
      const { lesson, unit } = await supportLesson(r, actor, lessonId, true);
      const previous = await this.current(r, lessonId);
      const instruction = input.instruction.trim();
      if (previous?.kind === input.kind && previous.instruction === instruction) return { id: previous.id };
      const row = await r.support.create('experiments', { id: randomUUID(), schoolId: lesson.schoolId, lessonId,
        sectionSubjectId: unit.sectionSubjectId, createdBy: actor.sub,
        createdAt: new Date(Math.max(Date.now(), previous ? +previous.createdAt + 1 : 0)), kind: input.kind, instruction });
      return { id: row.id };
    }, true);
  }

  view(actor: AuthUser, lessonId: string): Promise<ExperimentView> {
    return this.ctx.run(actor, ['TEACHER', 'STUDENT'], async r => {
      const { unit } = await supportLesson(r, actor, lessonId);
      const row = await this.current(r, lessonId);
      if (!row) return { experiment: null };
      const experiment = { id: row.id, kind: row.kind, instruction: row.instruction };
      const attempts = (await r.support.list('experimentAttempts')).filter(a => a.experimentId === row.id);
      if (actor.role === 'STUDENT') {
        const own = attempts.find(a => a.studentId === actor.sub);
        return { experiment, ...(own ? { result: JSON.parse(own.result) } : {}) };
      }
      const enrolled = new Set(await activeStudents(r, unit.sectionSubjectId));
      const names = people(r);
      const learners = await Promise.all(attempts.filter(a => enrolled.has(a.studentId)).map(async a => ({
        id: a.studentId, name: (await names(a.studentId)).fullName, result: JSON.parse(a.result) as ExperimentResult,
      })));
      return { experiment, learners };
    });
  }

  submit(actor: AuthUser, lessonId: string, input: Submit): Promise<ExperimentResult> {
    const explanation = input.explanation.trim();
    if (!explanation) throw new BadRequestException('Add your explanation');
    const work = () => this.ctx.run(actor, ['STUDENT'], async r => {
      const { lesson, unit } = await supportLesson(r, actor, lessonId);
      const row = await this.current(r, lessonId);
      if (!row || row.id !== input.experimentId) throw new ConflictException('Reload the experiment');
      const result: ExperimentResult = {
        experimentId: row.id, prediction: input.prediction, explanation,
        observations: input.observations.map(({ input, factor }) => ({ input, factor })),
        values: input.observations.map(s => experimentValue(row.kind, s)),
        reference: experimentValue(row.kind, EXPERIMENT_REFERENCE),
      };
      const payload = JSON.stringify(result);
      const previous = (await r.support.list('experimentAttempts')).find(a => a.experimentId === row.id && a.studentId === actor.sub);
      if (previous && previous.result !== payload) throw new ConflictException('The experiment has already been submitted');
      if (!previous) await r.support.create('experimentAttempts', { id: randomUUID(), schoolId: lesson.schoolId,
        sectionSubjectId: unit.sectionSubjectId, experimentId: row.id, studentId: actor.sub, result: payload });
      return result;
    });
    return work().catch(error => { if (error instanceof ConflictException) return work(); throw error; });
  }
}

@Controller('lessons/:id/experiment')
export class ExperimentsController {
  constructor(private service: ExperimentsService) {}
  @Get() @Roles('TEACHER', 'STUDENT')
  view(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.service.view(actor, id); }
  @Post() @Roles('TEACHER')
  publish(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() setup: Setup) { return this.service.publish(actor, id, setup); }
  @Post('attempts') @Roles('STUDENT')
  submit(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: Submit) { return this.service.submit(actor, id, body); }
}
