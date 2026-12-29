import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsUUID } from 'class-validator';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { SupportGroupsService } from './support-groups.service';

class AssignLesson {
  @IsUUID() skillId: string;
  @IsUUID() lessonId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @ArrayUnique() @IsUUID(undefined, { each: true }) studentIds: string[];
}

@ApiTags('support groups') @ApiBearerAuth() @Controller('support-groups')
export class SupportGroupsController {
  constructor(private service: SupportGroupsService) {}

  @Get('mine') @Roles('STUDENT')
  mine(@CurrentUser() actor: AuthUser) { return this.service.mine(actor); }

  @Get(':id') @Roles('TEACHER')
  preview(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.service.preview(actor, id); }

  @Post(':id/assign') @Roles('TEACHER')
  assign(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: AssignLesson) {
    return this.service.assign(actor, id, body.skillId, body.lessonId, body.studentIds);
  }
}
