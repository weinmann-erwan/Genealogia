export type Gender = 'M' | 'F' | 'X' | 'U';

export interface Person {
  id: string;
  firstName: string;
  middleNames?: string;
  lastName: string;
  maidenName?: string;
  gender: Gender;
  birthDateText?: string;
  birthYear?: number;
  birthPlace?: string;
  birthLat?: number;
  birthLng?: number;
  deathDateText?: string;
  deathYear?: number;
  deathPlace?: string;
  isLiving: boolean;
  occupation?: string;
  bio?: string;
  aiStory?: string;
  avatarPath?: string;
  /** URL résolue pour l'affichage (URL signée Storage, externe ou aperçu local) */
  avatarUrl?: string;
}

export type UnionType = 'marriage' | 'pacs' | 'partnership' | 'divorced' | 'unknown';

export interface Union {
  id: string;
  partner1Id?: string;
  partner2Id?: string;
  unionType: UnionType;
  startDateText?: string;
  startYear?: number;
  startPlace?: string;
  endDateText?: string;
  childrenIds: string[];
}

export type MediaType = 'photo' | 'act_scan' | 'document' | 'audio' | 'video';

export type ArchiveCategory =
  | 'acte_naissance'
  | 'mariage'
  | 'deces'
  | 'notaire'
  | 'recensement'
  | 'photo'
  | 'presse'
  | 'document';

export interface MediaItem {
  id: string;
  personId: string;
  type: MediaType;
  category?: ArchiveCategory;
  title: string;
  summary?: string;
  filePath?: string;
  externalUrl?: string;
  /** URL résolue pour l'affichage (URL signée Storage ou URL externe) */
  url?: string;
  dateText?: string;
  eventYear?: number;
  place?: string;
  archiveRef?: string;
  transcription?: string;
  translation?: string;
}

export interface ArtifactAnnotation {
  id: string;
  mediaId: string;
  personId?: string;
  label: string;
  dateLabel?: string;
  description?: string;
  boxX: number; // 0..100 (% largeur naturelle)
  boxY: number; // 0..100 (% hauteur naturelle)
  boxW: number; // 0..100
  boxH: number; // 0..100
  sortOrder: number;
}

export interface TimelineEntry {
  id: string;
  yearStart: number;
  yearEnd?: number;
  title: string;
  excerpt: string;
  mediaId?: string;
  personIds: string[];
}

export interface NarrativeFootnote {
  id: string;
  text: string;
}

export type NarrativeBlock =
  | {
      id: string;
      type: 'paragraph';
      text: string;
      footnotes?: NarrativeFootnote[];
    }
  | {
      id: string;
      type: 'heading';
      text: string;
    }
  | {
      id: string;
      type: 'quote';
      text: string;
      attribution?: string;
    }
  | {
      id: string;
      type: 'artifact_excerpt';
      mediaId: string;
      annotationId?: string;
      caption?: string;
      layout?: 'wide' | 'inset';
    }
  | {
      id: string;
      type: 'mini_map';
      title?: string;
      caption?: string;
      personIds: string[];
      showTrajectory?: boolean;
    };

export interface NarrativeChapter {
  id: string;
  seriesTitle: string;
  chapterNumber: number;
  periodLabel?: string;
  title: string;
  subtitle?: string;
  contentBlocks: NarrativeBlock[];
  personIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface GenealogyData {
  version: number;
  exportedAt?: string;
  people: Person[];
  unions: Union[];
  media: MediaItem[];
}

export type LayoutDirection = 'TB' | 'LR';

export type TreeMode = 'hourglass' | 'ancestors' | 'full';
export type LineageSide = 'center' | 'paternal' | 'maternal' | 'neutral';
export type DepthLimit = number | 'all';

export type AppView = 'tree' | 'archives' | 'timeline' | 'map' | 'stories';
export type TreeDisplayStyle = 'fan' | 'graph';

export type RelativeKind = 'parent' | 'spouse' | 'child' | 'sibling';

export type SaveStatus = 'saved' | 'saving' | 'error';

export interface GedcomParseResult {
  data: GenealogyData;
  stats: {
    peopleCount: number;
    unionsCount: number;
    sampleNames: string[];
  };
  warnings: string[];
}

export interface LineageResult {
  personIds: Set<string>;
  unionIds: Set<string>;
  edgeIds: Set<string>;
}

export type PersonNodeData = {
  person: Person;
  direction: LayoutDirection;
  mediaCount: number;
  isSelected: boolean;
  isHovered: boolean;
  isInLineage: boolean;
  isDimmed: boolean;
  isFocusPerson: boolean;
  sosaNumber?: number;
  lineageSide: LineageSide;
  hiddenParentsCount: number;
  hiddenChildrenCount: number;
  onSetFocus?: (personId: string) => void;
  onExpandParents?: (personId: string) => void;
  onExpandChildren?: (personId: string) => void;
};

export type UnionNodeData = {
  union: Union;
  direction: LayoutDirection;
  isInLineage: boolean;
  isDimmed: boolean;
  isWeldedCouple: boolean;
};

export type GenerationMarkerNodeData = {
  generation: number;
  label: string;
  sublabel?: string;
  direction: LayoutDirection;
};

export interface CreateRelativePayload {
  kind: RelativeKind;
  sourcePersonId: string;
  personId?: string;
  person: Omit<Person, 'id'>;
  unionType?: UnionType;
  unionStartDateText?: string;
  unionStartPlace?: string;
  targetUnionId?: string;
}

export interface LinkRelativePayload {
  kind: RelativeKind;
  sourcePersonId: string;
  targetPersonId: string;
  unionType?: UnionType;
  unionStartDateText?: string;
  unionStartPlace?: string;
  targetUnionId?: string;
}

export interface CreateMemberPayload {
  personId?: string;
  person: Omit<Person, 'id'>;
  attach?: {
    existingPersonId: string;
    newMemberRole: RelativeKind;
    unionType?: UnionType;
    unionStartDateText?: string;
    unionStartPlace?: string;
    targetUnionId?: string;
  };
}

export interface DeletionImpact {
  person: Person;
  linksCount: number;
  mediaCount: number;
  preservedSiblingGroups: number;
}
