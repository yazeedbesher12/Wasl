import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsObject, IsString, IsUUID, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import type { AdaptiveMode, AdaptiveSetup } from '@wasl/shared';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { AdaptiveService } from './adaptive.service';

class Approval {
  @IsUUID() id: string;
  @IsUUID() skillId: string;
  @IsInt() @Min(1) @Max(3) difficulty: number;
  @ValidateIf((_, value) => value !== undefined) @IsString() @MaxLength(300) hint?: string;
}
class Publish implements AdaptiveSetup {
  @IsUUID() sectionSubjectId: string;
  @IsUUID() unitId: string;
  @IsUUID() bankId: string;
  @IsIn(['PRACTICE', 'DIAGNOSTIC']) mode: AdaptiveMode;
  @IsInt() @Min(1) @Max(50) limit: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined, { each: true }) targetIds: string[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ArrayUnique((q: Approval) => q?.id)
  @IsObject({ each: true }) @ValidateNested({ each: true }) @Type(() => Approval) items: Approval[];
}
class Step { @IsUUID() questionId: string }
class Answer extends Step { @IsUUID() optionId: string }
class Child { @IsUUID() schoolId: string }

@ApiTags('adaptive') @ApiBearerAuth() @Controller('adaptive')
export class AdaptiveController {
  constructor(private service: AdaptiveService) {}

  @Get() @Roles('STUDENT', 'TEACHER')
  home(@CurrentUser() actor: AuthUser) { return this.service.home(actor); }

  @Get('children/:child') @Roles('PARENT')
  child(@CurrentUser() actor: AuthUser, @Param('child', ParseUUIDPipe) child: string, @Query() query: Child) {
    return this.service.child(actor, child, query.schoolId);
  }

  @Post() @Roles('TEACHER')
  publish(@CurrentUser() actor: AuthUser, @Body() body: Publish) { return this.service.publish(actor, body); }

  @Post(':id/start') @HttpCode(200) @Roles('STUDENT')
  start(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.step(actor, id);
  }

  @Post(':id/help') @HttpCode(200) @Roles('STUDENT')
  help(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: Step) {
    return this.service.step(actor, id, body.questionId);
  }

  @Post(':id/answer') @HttpCode(200) @Roles('STUDENT')
  answer(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: Answer) {
    return this.service.step(actor, id, body.questionId, body.optionId);
  }
}
