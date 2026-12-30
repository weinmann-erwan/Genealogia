import type { ArchiveCategory, Gender, RelativeKind } from './genealogy';

export type AiSuggestionKind = 'update_person' | 'add_relative';

export type AiConfidence = 'high' | 'medium' | 'low';

export type AiSuggestionStatus = 'pending' | 'accepted' | 'dismissed';

export interface AiSuggestedPersonData {
  firstName?: string;
  middleNames?: string;
  lastName?: string;
  maidenName?: string;
  gender?: Gender;
  birthDateText?: string;
  birthYear?: number;
  birthPlace?: string;
  deathDateText?: string;
  deathYear?: number;
  deathPlace?: string;
  isLiving?: boolean;
  occupation?: string;
  address?: string;
  witnesses?: string[];
  bio?: string;
}

export interface AiSuggestion {
  id: string;
  kind: AiSuggestionKind;
  relationToTarget: RelativeKind | null;
  confidence: AiConfidence;
  reasoning: string;
  sourceTitle?: string;
  sourceRef?: string;
  sourceUrl?: string;
  data: AiSuggestedPersonData;
  status: AiSuggestionStatus;
}

export interface AiWebSource {
  title: string;
  url: string;
}

export interface AiInvestigationResult {
  summary: string;
  transcription?: string;
  translation?: string;
  documentTitle?: string;
  documentCategory?: ArchiveCategory;
  documentDateText?: string;
  documentEventYear?: number;
  documentPlace?: string;
  documentRef?: string;
  suggestions: AiSuggestion[];
  webSources?: AiWebSource[];
}

export interface FamilyContextMember {
  relation: RelativeKind;
  firstName: string;
  middleNames?: string;
  lastName: string;
  maidenName?: string;
  gender: Gender;
  birthDateText?: string;
  birthYear?: number;
  birthPlace?: string;
  deathDateText?: string;
  deathYear?: number;
  deathPlace?: string;
  isLiving: boolean;
  occupation?: string;
}

export interface AiDocumentAttachment {
  file: File;
  transcription?: string;
  translation?: string;
  summary?: string;
  title?: string;
  category?: ArchiveCategory;
  dateText?: string;
  eventYear?: number;
  place?: string;
  archiveRef?: string;
  saveToArchives?: boolean;
}
