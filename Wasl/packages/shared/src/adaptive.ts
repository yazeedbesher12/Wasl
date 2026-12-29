export type AdaptiveMode = 'DIAGNOSTIC' | 'PRACTICE';
export type Finding = 'mastered' | 'practice' | 'foundation' | 'insufficient';
export interface AdaptiveSkill { id: string; nameAr: string; nameEn: string; prerequisiteIds: string[] }
export interface AdaptiveItem { id: string; text: string; skillId: string; difficulty: number; hint?: string; misconceptionTags?: import('./misconceptions').MisconceptionTag[] }
export interface AdaptiveCatalog {
  id: string; section: string; nameEn: string; nameAr: string;
  units: { id: string; title: string }[];
  lessons?: { id: string; title: string }[];
  skills: AdaptiveSkill[];
  banks: { id: string; name: string; questions: { id: string; text: string; skillIds: string[]; options?: { id: string; text: string; isCorrect: boolean }[] }[] }[];
}
export interface AdaptiveSetup {
  sectionSubjectId: string; unitId: string; bankId: string; targetIds: string[];
  misconceptions?: import('./misconceptions').MisconceptionDefinition[];
  mode: AdaptiveMode; limit: number; items: Omit<AdaptiveItem, 'text'>[];
}
export interface FindingRow {
  skill: AdaptiveSkill; target: boolean; finding: Finding;
  total: number; independent: number; assisted: number; helped: number; available: number;
  lessons: { id: string; title: string }[];
}
export interface AdaptiveProgress {
  misconceptions?: import('./misconceptions').MisconceptionSummary;
  student: string; answered: number; stop: 'limit' | 'exhausted' | null;
  current?: { id: string; text: string; options: { id: string; text: string }[]; canHelp: boolean; hint?: string };
  report?: FindingRow[];
  assistancePaused?: boolean;
  coaching?: import('./coaching').Coaching;
  supportHistory?: import('./coaching').SupportSummary[];
}
export interface AdaptiveActivity {
  id: string; title: string; mode: AdaptiveMode; limit: number; progress: AdaptiveProgress[];
}
export interface AdaptiveHome { catalog?: AdaptiveCatalog[]; activities: AdaptiveActivity[] }
