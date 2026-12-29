import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsObject, IsString, IsUUID, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import type { VideoCheckpoint, VideoQuestion, VideoSetup } from '@wasl/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthUser } from '../auth/auth.types';
import { VideoService } from './interactive-video.service';

class Question implements VideoQuestion {
  @IsString() @MaxLength(500) prompt: string;
  @IsArray() @ArrayMinSize(2) @ArrayMaxSize(6) @IsString({ each: true }) @MaxLength(200, { each: true }) options: string[];
  @IsInt() @Min(0) @Max(5) correct: number;
}
class Point implements VideoCheckpoint {
  @IsInt() @Min(1) @Max(14400) second: number;
  @IsObject() @ValidateNested() @Type(() => Question) question: Question;
  @IsString() @MaxLength(1500) explanation: string;
  @ValidateIf((_, v) => v !== undefined) @IsString() @MaxLength(2048) clipUrl?: string;
  @IsObject() @ValidateNested() @Type(() => Question) practice: Question;
}
class Setup implements VideoSetup {
  @IsString() @MaxLength(2048) url: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @IsObject({ each: true })
  @ValidateNested({ each: true }) @Type(() => Point) checkpoints: Point[];
}
class Version { @IsUUID() version: string }
class Answer extends Version {
  @IsInt() @Min(0) @Max(19) index: number;
  @IsIn(['question', 'practice']) stage: 'question' | 'practice';
  @IsInt() @Min(0) @Max(5) option: number;
}

@ApiTags('interactive video') @ApiBearerAuth() @Controller('lessons/:id/video')
export class VideoController {
  constructor(private service: VideoService) {}

  @Get() @Roles('STUDENT', 'TEACHER')
  async view(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return { video: await this.service.view(actor, id) }; }

  @Post() @Roles('TEACHER')
  publish(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: Setup) {
    return this.service.publish(actor, id, body);
  }

  @Post('answer') @HttpCode(200) @Roles('STUDENT')
  answer(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() a: Answer) {
    return this.service.answer(actor, id, a);
  }

  @Post('finish') @HttpCode(200) @Roles('STUDENT')
  finish(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() body: Version) {
    return this.service.finish(actor, id, body.version);
  }
}
