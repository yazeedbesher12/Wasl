import { Body, Controller, Get, HttpCode, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { SupportContext } from '../foundation/support.context';
import { AiClient, HttpAiClient } from './ai.client';
import { AiQuestionsDto, AiRubricDto, AiSummaryDto, TutorAskDto } from './ai.dto';
import { AiService } from './ai.service';

@ApiTags('ai') @ApiBearerAuth() @Controller('ai')
export class AiController {
  constructor(private service: AiService) {}
  @Get('status') @Roles('TEACHER', 'STUDENT') @ApiOkResponse({ description: 'Whether the assistant is on, and today\'s use against the daily allowance' })
  status(@CurrentUser() u: AuthUser) { return this.service.status(u); }

  @Post('tutor/ask') @HttpCode(200) @Roles('STUDENT') @ApiOkResponse({ description: 'An answer grounded in the published lessons of one enrolled class, with citations' })
  ask(@CurrentUser() u: AuthUser, @Body() dto: TutorAskDto) { return this.service.ask(u, dto); }

  @Post('teacher/questions') @HttpCode(200) @Roles('TEACHER') @ApiOkResponse({ description: 'Draft questions for review. Nothing is saved.' })
  questions(@CurrentUser() u: AuthUser, @Body() dto: AiQuestionsDto) { return this.service.draftQuestions(u, dto); }

  @Post('teacher/summary') @HttpCode(200) @Roles('TEACHER') @ApiOkResponse({ description: 'A draft lesson summary for review. Nothing is saved.' })
  summary(@CurrentUser() u: AuthUser, @Body() dto: AiSummaryDto) { return this.service.summarize(u, dto); }

  @Post('teacher/rubric') @HttpCode(200) @Roles('TEACHER') @ApiOkResponse({ description: 'A draft grading rubric for review. Nothing is saved.' })
  rubric(@CurrentUser() u: AuthUser, @Body() dto: AiRubricDto) { return this.service.rubric(u, dto); }
}

@Module({
  controllers: [AiController],
  exports: [AiService],
  providers: [AiService, SupportContext, { provide: AiClient, useClass: HttpAiClient }],
})
export class AiModule {}
