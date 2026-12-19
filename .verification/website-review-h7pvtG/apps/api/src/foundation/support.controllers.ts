import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { AlertsService } from './alerts.service';
import { CatchUpService } from './catchup.service';
import { DiscussionService } from './discussion.service';
import { ImportService } from './import.service';
import { ScheduleService } from './schedule.service';
import { SkillsService } from './skills.service';
import {
  AlertListDto, AlertScanDto, AlertStatusDto, AttendanceQueryDto, AttendanceSaveDto, CatchUpCreateDto, CatchUpItemDoneDto, CatchUpListDto, CatchUpStatusDto,
  ChildSchoolDto, ClassFilterDto, DeviceRegisterDto, DeviceUnregisterDto, DiscussionCreateDto, DiscussionListDto, DiscussionLockDto, DiscussionReplyDto,
  InterventionCreateDto, InterventionListDto, InterventionUpdateDto, PathRuleCreateDto, PathRuleUpdateDto, ProgressDto, QuestionSkillsDto,
  ScheduleCheckQueryDto, SkillCreateDto, SkillListDto, SkillUpdateDto, TimetableCreateDto, TimetableUpdateDto, UserImportDto,
} from './support.dto';
import { TrackingService } from './tracking.service';

const uuid = new ParseUUIDPipe();
const ok = (description: string) => ApiOkResponse({ description });

@ApiTags('timetable') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER', 'STUDENT') @Controller('timetable')
export class TimetableController {
  constructor(private service: ScheduleService) {}
  @Get() @ok('Weekly periods of the classes the caller may see') list(@CurrentUser() u: AuthUser, @Query() q: ClassFilterDto) { return this.service.list(u, q.sectionSubjectId); }
  @Post() @Roles('SCHOOL_ADMIN') create(@CurrentUser() u: AuthUser, @Body() dto: TimetableCreateDto) { return this.service.create(u, dto); }
  @Patch(':id') @Roles('SCHOOL_ADMIN') update(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: TimetableUpdateDto) { return this.service.update(u, id, dto); }
  @Delete(':id') @HttpCode(204) @ApiNoContentResponse() @Roles('SCHOOL_ADMIN') remove(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) { return this.service.remove(u, id); }
}

@ApiTags('assessments') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER') @Controller('schedule-check')
export class ScheduleCheckController {
  constructor(private service: ScheduleService) {}
  @Get() @ok('Deadline load of the class section around one day') check(@CurrentUser() u: AuthUser, @Query() q: ScheduleCheckQueryDto) { return this.service.scheduleCheck(u, q.sectionSubjectId, q.date); }
}

@ApiTags('discussions') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER', 'STUDENT') @Controller('discussions')
export class DiscussionsController {
  constructor(private service: DiscussionService) {}
  @Get() list(@CurrentUser() u: AuthUser, @Query() q: DiscussionListDto) { return this.service.list(u, q); }
  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) { return this.service.get(u, id); }
  @Post() @Roles('TEACHER', 'STUDENT') create(@CurrentUser() u: AuthUser, @Body() dto: DiscussionCreateDto) { return this.service.create(u, dto); }
  @Post(':id/posts') @Roles('TEACHER', 'STUDENT') reply(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: DiscussionReplyDto) { return this.service.reply(u, id, dto.body); }
  @Post(':id/lock') @HttpCode(200) @Roles('TEACHER', 'SCHOOL_ADMIN') lock(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: DiscussionLockDto) { return this.service.lock(u, id, dto.locked); }
}

@ApiTags('devices') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER', 'STUDENT', 'PARENT') @Controller('devices')
export class DevicesController {
  constructor(private service: DiscussionService) {}
  @Post() @HttpCode(200) register(@CurrentUser() u: AuthUser, @Body() dto: DeviceRegisterDto) { return this.service.registerDevice(u, dto); }
  @Post('unregister') @HttpCode(200) unregister(@CurrentUser() u: AuthUser, @Body() dto: DeviceUnregisterDto) { return this.service.unregisterDevice(u, dto.token); }
}

@ApiTags('people') @ApiBearerAuth() @Roles('SCHOOL_ADMIN') @Controller('users/import')
export class UserImportController {
  constructor(private service: ImportService) {}
  @Post() @HttpCode(200) @ok('Row-by-row outcome. Nothing is written when any row has an error or dryRun is true.') import(@CurrentUser() u: AuthUser, @Body() dto: UserImportDto) { return this.service.import(u, dto.csv, dto.dryRun); }
}

@ApiTags('attendance') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER') @Controller('attendance')
export class AttendanceController {
  constructor(private service: TrackingService) {}
  @Get() sheet(@CurrentUser() u: AuthUser, @Query() q: AttendanceQueryDto) { return this.service.attendanceSheet(u, q.sectionSubjectId, q.date); }
  @Put() save(@CurrentUser() u: AuthUser, @Body() dto: AttendanceSaveDto) { return this.service.saveAttendance(u, dto); }
}

@ApiTags('learning-support') @ApiBearerAuth() @Roles('STUDENT') @Controller('me')
export class MyLearningSupportController {
  constructor(private tracking: TrackingService, private skills: SkillsService, private catchUp: CatchUpService) {}
  @Get('attendance') attendance(@CurrentUser() u: AuthUser) { return this.tracking.myAttendance(u); }
  @Get('progress') progress(@CurrentUser() u: AuthUser) { return this.tracking.myProgress(u); }
  @Get('skills') skillMap(@CurrentUser() u: AuthUser) { return this.skills.mySkillMap(u); }
  @Get('learning-path') path(@CurrentUser() u: AuthUser) { return this.skills.myLearningPath(u); }
  @Get('catch-up-plans') plans(@CurrentUser() u: AuthUser) { return this.catchUp.mine(u); }
}

@ApiTags('learning-support') @ApiBearerAuth() @Roles('STUDENT') @Controller('lessons')
export class LessonProgressController {
  constructor(private tracking: TrackingService) {}
  @Put(':id/progress') save(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: ProgressDto) { return this.tracking.saveProgress(u, id, dto.progress); }
}

@ApiTags('learning-support') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER') @Controller('teacher/classes')
export class ClassInsightsController {
  constructor(private tracking: TrackingService, private skills: SkillsService) {}
  @Get(':id/progress') progress(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) { return this.tracking.classProgress(u, id); }
  @Get(':id/skills') skillMap(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) { return this.skills.classSkillMap(u, id); }
}

@ApiTags('learning-support') @ApiBearerAuth() @Roles('PARENT') @Controller('parent/children')
export class ChildLearningSupportController {
  constructor(private schedule: ScheduleService, private tracking: TrackingService, private skills: SkillsService, private catchUp: CatchUpService) {}
  @Get(':id/timetable') timetable(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Query() q: ChildSchoolDto) { return this.schedule.child(u, id, q.schoolId); }
  @Get(':id/attendance') attendance(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Query() q: ChildSchoolDto) { return this.tracking.childAttendance(u, id, q.schoolId); }
  @Get(':id/skills') skillMap(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Query() q: ChildSchoolDto) { return this.skills.childSkillMap(u, id, q.schoolId); }
  @Get(':id/learning-path') path(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Query() q: ChildSchoolDto) { return this.skills.childLearningPath(u, id, q.schoolId); }
  @Get(':id/catch-up-plans') plans(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Query() q: ChildSchoolDto) { return this.catchUp.child(u, id, q.schoolId); }
}

@ApiTags('skills') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER', 'STUDENT') @Controller('skills')
export class SkillsController {
  constructor(private service: SkillsService) {}
  @Get() list(@CurrentUser() u: AuthUser, @Query() q: SkillListDto) { return this.service.list(u, q.subjectId); }
  @Post() @Roles('SCHOOL_ADMIN', 'TEACHER') create(@CurrentUser() u: AuthUser, @Body() dto: SkillCreateDto) { return this.service.create(u, dto); }
  @Patch(':id') @Roles('SCHOOL_ADMIN', 'TEACHER') update(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: SkillUpdateDto) { return this.service.update(u, id, dto); }
}

@ApiTags('skills') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER') @Controller('questions')
export class QuestionSkillsController {
  constructor(private service: SkillsService) {}
  @Get(':id/skills') get(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string) { return this.service.questionSkills(u, id); }
  @Put(':id/skills') set(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: QuestionSkillsDto) { return this.service.setQuestionSkills(u, id, dto.skillIds); }
}

@ApiTags('learning-paths') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER') @Controller('path-rules')
export class PathRulesController {
  constructor(private service: SkillsService) {}
  @Get() list(@CurrentUser() u: AuthUser, @Query() q: ClassFilterDto) { return this.service.rules(u, q.sectionSubjectId); }
  @Post() create(@CurrentUser() u: AuthUser, @Body() dto: PathRuleCreateDto) { return this.service.createRule(u, dto); }
  @Patch(':id') update(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: PathRuleUpdateDto) { return this.service.updateRule(u, id, dto); }
}

@ApiTags('catch-up') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER') @Controller('catch-up-plans')
export class CatchUpController {
  constructor(private service: CatchUpService) {}
  @Get() list(@CurrentUser() u: AuthUser, @Query() q: CatchUpListDto) { return this.service.list(u, q); }
  @Post('preview') @HttpCode(200) preview(@CurrentUser() u: AuthUser, @Body() dto: CatchUpCreateDto) { return this.service.preview(u, dto); }
  @Post() create(@CurrentUser() u: AuthUser, @Body() dto: CatchUpCreateDto) { return this.service.create(u, dto); }
  @Patch(':id') status(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: CatchUpStatusDto) { return this.service.setStatus(u, id, dto.status); }
  @Patch(':id/items/:itemId') @Roles('SCHOOL_ADMIN', 'TEACHER', 'STUDENT') item(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Param('itemId', uuid) itemId: string, @Body() dto: CatchUpItemDoneDto) { return this.service.markItem(u, id, itemId, dto.done); }
}

@ApiTags('support-alerts') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER') @Controller('support-alerts')
export class SupportAlertsController {
  constructor(private service: AlertsService) {}
  @Get() list(@CurrentUser() u: AuthUser, @Query() q: AlertListDto) { return this.service.list(u, q); }
  @Post('scan') @HttpCode(200) scan(@CurrentUser() u: AuthUser, @Body() dto: AlertScanDto) { return this.service.scan(u, dto.sectionSubjectId); }
  @Patch(':id') status(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: AlertStatusDto) { return this.service.setStatus(u, id, dto.status); }
}

@ApiTags('support-alerts') @ApiBearerAuth() @Roles('SCHOOL_ADMIN', 'TEACHER') @Controller('interventions')
export class InterventionsController {
  constructor(private service: AlertsService) {}
  @Get() list(@CurrentUser() u: AuthUser, @Query() q: InterventionListDto) { return this.service.interventions(u, q); }
  @Post() create(@CurrentUser() u: AuthUser, @Body() dto: InterventionCreateDto) { return this.service.createIntervention(u, dto); }
  @Patch(':id') update(@CurrentUser() u: AuthUser, @Param('id', uuid) id: string, @Body() dto: InterventionUpdateDto) { return this.service.updateIntervention(u, id, dto); }
}

export const supportControllers = [TimetableController, ScheduleCheckController, DiscussionsController, DevicesController, UserImportController, AttendanceController, MyLearningSupportController, LessonProgressController, ClassInsightsController, ChildLearningSupportController, SkillsController, QuestionSkillsController, PathRulesController, CatchUpController, SupportAlertsController, InterventionsController];
export const supportProviders = [ScheduleService, DiscussionService, ImportService, TrackingService, SkillsService, CatchUpService, AlertsService];
