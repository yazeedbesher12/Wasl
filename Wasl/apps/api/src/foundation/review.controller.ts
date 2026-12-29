import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsString, IsUUID, Matches } from 'class-validator';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { ReviewService } from './review.service';
class Step { @IsUUID() questionId: string; @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) day: string }
class Answer extends Step { @IsUUID() optionId: string }
class School { @IsUUID() schoolId: string }
@ApiTags('review') @ApiBearerAuth() @Controller('review')
export class ReviewController {
  constructor(private service: ReviewService) {}
  @Get() @Roles('STUDENT', 'TEACHER') home(@CurrentUser() actor: AuthUser) { return this.service.home(actor); }
  @Get('children/:id') @Roles('PARENT') child(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: School) { return this.service.child(actor, id, q.schoolId); }
  @Post(':id/start') @HttpCode(200) @Roles('STUDENT') start(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.service.command(actor, id); }
  @Post(':id/help') @HttpCode(200) @Roles('STUDENT') help(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() q: Step) { return this.service.command(actor, id, q.questionId, q.day); }
  @Post(':id/answer') @HttpCode(200) @Roles('STUDENT') answer(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() q: Answer) { return this.service.command(actor, id, q.questionId, q.day, q.optionId); }
}
