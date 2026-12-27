// Release 3: AI tutor for students and AI drafting tools for teachers.
// The API decides which lessons a request may use; the AI service never sees anything else.
// `locale` is the answer language (default Arabic).
import type { Locale } from './index';

export const AI_QUESTION_TYPES = ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER', 'ESSAY'] as const;
export type AiQuestionType = (typeof AI_QUESTION_TYPES)[number];
export const AI_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type AiDifficulty = (typeof AI_DIFFICULTIES)[number];

export interface AiUsageDto { used: number; limit: number }
export interface AiStatusDto extends AiUsageDto { enabled: boolean; assistancePaused?: boolean }

export interface TutorTurn { role: 'student' | 'tutor'; text: string }
export interface TutorAsk {
  locale?: Locale;
  /** A class the student is actively enrolled in. */
  sectionSubjectId: string;
  question: string;
  /** Earlier turns of this conversation, oldest first (kept by the client, at most 12). */
  history?: TutorTurn[];
  /** The lesson the student is reading, if any: it leads the material. */
  lessonId?: string;
}
export interface TutorCitationDto { lessonId: string; title: string; quote: string }
export interface TutorAnswerDto { answer: string; citations: TutorCitationDto[]; grounded: boolean; usage: AiUsageDto }

export interface AiQuestionsRequest { locale?: Locale; lessonIds: string[]; count: number; types: AiQuestionType[]; difficulty?: AiDifficulty; focus?: string }
export interface AiQuestionDraftDto {
  type: AiQuestionType; text: string; points: number;
  options: { text: string; isCorrect: boolean }[];
  explanation: string; lessonId: string | null;
}
export interface AiQuestionsDto { questions: AiQuestionDraftDto[]; usage: AiUsageDto }

export interface AiSummaryRequest { locale?: Locale; lessonId: string }
export interface AiSummaryDto { summary: string; keyPoints: string[]; vocabulary: { term: string; meaning: string }[]; usage: AiUsageDto }

export interface AiRubricRequest { locale?: Locale; task: string; totalPoints: number; lessonIds?: string[] }
export interface AiRubricDto {
  criteria: { name: string; description: string; levels: { label: string; points: number; descriptor: string }[] }[];
  totalPoints: number; usage: AiUsageDto;
}
