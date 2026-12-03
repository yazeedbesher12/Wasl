import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateNested } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AI_DIFFICULTIES, AI_QUESTION_TYPES, LOCALES } from '@wasl/shared';
import type { AiDifficulty, AiQuestionType, Locale } from '@wasl/shared';
import { Trim } from '../foundation/dto';

class LocalizedDto {
  @ApiPropertyOptional({ enum: LOCALES, default: 'ar', description: 'Language of the answer' }) @IsOptional() @IsIn(LOCALES) locale?: Locale;
}

export class TutorTurnDto {
  @ApiProperty({ enum: ['student', 'tutor'] }) @IsIn(['student', 'tutor']) role: 'student' | 'tutor';
  @ApiProperty() @IsString() @Trim() @Length(1, 4000) text: string;
}

export class TutorAskDto extends LocalizedDto {
  @ApiProperty() @IsUUID() sectionSubjectId: string;
  @ApiProperty() @IsString() @Trim() @Length(1, 2000) question: string;
  @ApiPropertyOptional({ type: [TutorTurnDto] }) @IsOptional() @IsArray() @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => TutorTurnDto) history?: TutorTurnDto[];
  @ApiPropertyOptional() @IsOptional() @IsUUID() lessonId?: string;
}

export class AiQuestionsDto extends LocalizedDto {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique() @IsUUID('all', { each: true }) lessonIds: string[];
  @ApiProperty({ minimum: 1, maximum: 10 }) @IsInt() @Min(1) @Max(10) count: number;
  @ApiProperty({ enum: AI_QUESTION_TYPES, isArray: true }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(4) @ArrayUnique() @IsIn(AI_QUESTION_TYPES, { each: true }) types: AiQuestionType[];
  @ApiPropertyOptional({ enum: AI_DIFFICULTIES }) @IsOptional() @IsIn(AI_DIFFICULTIES) difficulty?: AiDifficulty;
  @ApiPropertyOptional() @IsOptional() @IsString() @Trim() @Length(1, 500) focus?: string;
}

export class AiSummaryDto extends LocalizedDto { @ApiProperty() @IsUUID() lessonId: string; }

export class AiRubricDto extends LocalizedDto {
  @ApiProperty() @IsString() @Trim() @Length(1, 4000) task: string;
  @ApiProperty({ minimum: 1, maximum: 1000 }) @IsInt() @Min(1) @Max(1000) totalPoints: number;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @ArrayUnique() @IsUUID('all', { each: true }) lessonIds?: string[];
}
