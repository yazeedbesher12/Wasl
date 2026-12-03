import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ALERT_STATUSES, ATTENDANCE_STATUSES, CATCH_UP_STATUSES, DEVICE_PLATFORMS, INTERVENTION_STATUSES } from '@wasl/shared';
import type { AlertStatus, AttendanceStatus, CatchUpStatus, DevicePlatform, InterventionStatus } from '@wasl/shared';
import { ListDto, Trim } from './dto';

const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const nullable = () => ValidateIf((_, v) => v !== undefined && v !== null);

// ---------- Timetable ----------
export class TimetableCreateDto {
  @ApiProperty() @IsUUID() sectionSubjectId: string;
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 = Sunday' }) @IsInt() @Min(0) @Max(6) weekday: number;
  @ApiProperty({ example: '08:00' }) @Matches(TIME) startsAt: string;
  @ApiProperty({ example: '08:45' }) @Matches(TIME) endsAt: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Trim() @IsString() @Length(1, 60) room?: string | null;
}
export class TimetableUpdateDto {
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(6) weekday?: number;
  @ApiPropertyOptional() @IsOptional() @Matches(TIME) startsAt?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(TIME) endsAt?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Trim() @IsString() @Length(1, 60) room?: string | null;
}
export class ClassFilterDto { @ApiPropertyOptional() @IsOptional() @IsUUID() sectionSubjectId?: string; }
export class ChildSchoolDto { @ApiPropertyOptional() @IsOptional() @IsUUID() schoolId?: string; }
export class ScheduleCheckQueryDto {
  @ApiProperty() @IsUUID() sectionSubjectId: string;
  @ApiProperty({ example: '2026-12-10' }) @Matches(DAY) date: string;
}

// ---------- Discussions ----------
export class DiscussionListDto extends ListDto { @ApiPropertyOptional() @IsOptional() @IsUUID() sectionSubjectId?: string; }
export class DiscussionCreateDto {
  @ApiProperty() @IsUUID() sectionSubjectId: string;
  @ApiProperty() @Trim() @IsString() @Length(1, 200) title: string;
  @ApiProperty() @Trim() @IsString() @Length(1, 5000) body: string;
}
export class DiscussionReplyDto { @ApiProperty() @Trim() @IsString() @Length(1, 5000) body: string; }
export class DiscussionLockDto { @ApiProperty() @IsBoolean() locked: boolean; }

// ---------- Devices and import ----------
export class DeviceRegisterDto {
  @ApiProperty() @Trim() @IsString() @Length(8, 300) @Matches(/^[\x21-\x7e]+$/) token: string;
  @ApiProperty({ enum: [...DEVICE_PLATFORMS] }) @IsIn([...DEVICE_PLATFORMS]) platform: DevicePlatform;
}
export class DeviceUnregisterDto { @ApiProperty() @Trim() @IsString() @Length(8, 300) token: string; }
export class UserImportDto {
  @ApiProperty({ description: 'CSV with a header: email, fullName, role, password (password only for new accounts)' }) @IsString() @Length(1, 200000) csv: string;
  @ApiPropertyOptional({ default: false }) @IsOptional() @IsBoolean() dryRun?: boolean;
}

// ---------- Attendance and progress ----------
export class AttendanceQueryDto {
  @ApiProperty() @IsUUID() sectionSubjectId: string;
  @ApiProperty() @Matches(DAY) date: string;
}
class AttendanceEntryDto {
  @ApiProperty() @IsUUID() studentId: string;
  @ApiProperty({ enum: [...ATTENDANCE_STATUSES] }) @IsIn([...ATTENDANCE_STATUSES]) status: AttendanceStatus;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Trim() @IsString() @MaxLength(500) note?: string | null;
}
export class AttendanceSaveDto {
  @ApiProperty() @IsUUID() sectionSubjectId: string;
  @ApiProperty() @Matches(DAY) date: string;
  @ApiProperty({ type: [AttendanceEntryDto] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => AttendanceEntryDto) entries: AttendanceEntryDto[];
}
export class ProgressDto { @ApiProperty({ minimum: 0, maximum: 100 }) @IsInt() @Min(0) @Max(100) progress: number; }

// ---------- Skills and paths ----------
export class SkillListDto { @ApiPropertyOptional() @IsOptional() @IsUUID() subjectId?: string; }
export class SkillCreateDto {
  @ApiProperty() @IsUUID() subjectId: string;
  @ApiProperty() @Trim() @IsString() @Length(1, 150) nameAr: string;
  @ApiProperty() @Trim() @IsString() @Length(1, 150) nameEn: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Trim() @IsString() @Length(1, 30) code?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Trim() @IsString() @MaxLength(1000) description?: string | null;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID('all', { each: true }) prerequisiteIds?: string[];
}
export class SkillUpdateDto {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @Length(1, 150) nameAr?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @Length(1, 150) nameEn?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Trim() @IsString() @Length(1, 30) code?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Trim() @IsString() @MaxLength(1000) description?: string | null;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID('all', { each: true }) prerequisiteIds?: string[];
}
export class QuestionSkillsDto { @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(10) @ArrayUnique() @IsUUID('all', { each: true }) skillIds: string[]; }
export class PathRuleCreateDto {
  @ApiProperty() @IsUUID() sectionSubjectId: string;
  @ApiProperty() @IsUUID() skillId: string;
  @ApiProperty({ minimum: 1, maximum: 100 }) @IsInt() @Min(1) @Max(100) threshold: number;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @IsUUID() lessonId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @IsUUID() assessmentId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Trim() @IsString() @Length(1, 1000) note?: string | null;
}
export class PathRuleUpdateDto {
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(100) threshold?: number;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @IsUUID() lessonId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @IsUUID() assessmentId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Trim() @IsString() @Length(1, 1000) note?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
}

// ---------- Catch-up plans ----------
export class CatchUpCreateDto {
  @ApiProperty() @IsUUID() sectionSubjectId: string;
  @ApiProperty() @IsUUID() studentId: string;
  @ApiProperty() @Matches(DAY) missedFrom: string;
  @ApiProperty() @Matches(DAY) missedTo: string;
  @ApiProperty() @Matches(DAY) deadline: string;
  @ApiProperty({ type: [Number], description: 'Weekdays the student can study, 0 = Sunday' }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @ArrayUnique() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) studyDays: number[];
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Trim() @IsString() @MaxLength(1000) note?: string | null;
}
export class CatchUpListDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() sectionSubjectId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() studentId?: string;
  @ApiPropertyOptional({ enum: [...CATCH_UP_STATUSES] }) @IsOptional() @IsIn([...CATCH_UP_STATUSES]) status?: CatchUpStatus;
}
export class CatchUpStatusDto { @ApiProperty({ enum: [...CATCH_UP_STATUSES] }) @IsIn([...CATCH_UP_STATUSES]) status: CatchUpStatus; }
export class CatchUpItemDoneDto { @ApiProperty() @IsBoolean() done: boolean; }

// ---------- Support alerts and interventions ----------
export class AlertListDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() sectionSubjectId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() studentId?: string;
  @ApiPropertyOptional({ enum: [...ALERT_STATUSES] }) @IsOptional() @IsIn([...ALERT_STATUSES]) status?: AlertStatus;
}
export class AlertScanDto { @ApiPropertyOptional() @IsOptional() @IsUUID() sectionSubjectId?: string; }
export class AlertStatusDto { @ApiProperty({ enum: [...ALERT_STATUSES] }) @IsIn([...ALERT_STATUSES]) status: AlertStatus; }
export class InterventionListDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() sectionSubjectId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() studentId?: string;
  @ApiPropertyOptional({ enum: [...INTERVENTION_STATUSES] }) @IsOptional() @IsIn([...INTERVENTION_STATUSES]) status?: InterventionStatus;
}
export class InterventionCreateDto {
  @ApiProperty() @IsUUID() sectionSubjectId: string;
  @ApiProperty() @IsUUID() studentId: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @IsUUID() alertId?: string | null;
  @ApiProperty() @Trim() @IsString() @Length(1, 1000) goal: string;
  @ApiProperty() @Trim() @IsString() @Length(1, 4000) actions: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Matches(DAY) followUpOn?: string | null;
}
export class InterventionUpdateDto {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @Length(1, 1000) goal?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @Length(1, 4000) actions?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @nullable() @Matches(DAY) followUpOn?: string | null;
  @ApiPropertyOptional({ enum: [...INTERVENTION_STATUSES] }) @IsOptional() @IsIn([...INTERVENTION_STATUSES]) status?: InterventionStatus;
}
