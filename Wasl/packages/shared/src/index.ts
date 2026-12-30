export const ROLES = [
  'PLATFORM_ADMIN',
  'SCHOOL_ADMIN',
  'TEACHER',
  'STUDENT',
  'PARENT',
] as const;
export type Role = (typeof ROLES)[number];

export const LOCALES = ['ar', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export interface MembershipDto {
  id?: string;
  schoolId: string | null;
  schoolName: string | null;
  schoolNameAr?: string | null;
  role: Role;
}

export interface MeDto {
  id: string;
  email: string;
  fullName: string;
  preferredLanguage: Locale;
  activeSchoolId: string | null;
  activeRole?: Role;
  membershipId?: string;
  memberships: MembershipDto[];
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface LoginResponse extends TokenPair {
  user: MeDto;
}

export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

export * from './client';
export * from './foundation';
export * from './assessment';
export * from './communication';
export * from './support';
export * from './support-groups';
export * from './interactive-video';
export * from './reading-coach';
export * from './offline-packs';
export * from './experiments';
export * from './localization';
export * from './ai';
export * from './adaptive';
export * from './review';
export * from './misconceptions';
export * from './coaching';
export * from './adaptive-form';
