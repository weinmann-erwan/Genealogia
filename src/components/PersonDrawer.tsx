import {
  AlertTriangle,
  Archive,
  BookOpen,
  Briefcase,
  Check,
  ChevronDown,
  Clock,
  Compass,
  Copy,
  Crosshair,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  GitBranch,
  Heart,
  Image as ImageIcon,
  Landmark,
  Loader2,
  Mic,
  MoreHorizontal,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  Ship,
  Sparkles,
  Trash2,
  Unlink,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { invokeAiWriteBiography } from '../services/aiAssistantService';
import type { MatchIdPerson } from '../services/matchIdService';
import type { AiDocumentAttachment, AiSuggestion } from '../types/aiAssistant';
import type { MediaItem, NarrativeChapter, Person, RelativeKind, Union } from '../types/genealogy';
import { extractCertificateIdFromMedia } from '../utils/archiveLinks';
import {
  formatGender,
  formatLifespan,
  formatMediaType,
  formatUnionType,
  getDisplayName,
  getInitials,
  getMaidenPrefix,
  isPdfRef,
} from '../utils/formatters';
import { getSiblingsOf } from '../utils/genealogyGraph';
import { buildLifeTimeline } from '../utils/lifeTimeline';
import {
  buildGeminiBiographyPrompt,
  computePersonJourney,
} from '../utils/narrativeEngine';
import { extractMentionedPersonIds } from '../utils/narrativeParser';
import { computeRelationship } from '../utils/relationship';
import { AiInvestigatorPanel } from './AiInvestigatorPanel';
import { type ArchiveAddKind } from './ArchiveSearchPanel';
import { PersonResearchTab } from './PersonResearchTab';

export type DrawerTab = 'story' | 'timeline' | 'family' | 'archives' | 'search' | 'ai';

interface PersonDrawerProps {
  person: Person | null;
  focusPersonId?: string | null;
  focusPersonName?: string | null;
  people: Person[];
  unions: Union[];
  media: MediaItem[];
  chapters?: NarrativeChapter[];
  requestedTab?: { tab: DrawerTab; nonce: number } | null;
  onClose: () => void;
  onSelectPerson: (personId: string) => void;
  onSetFocusPerson: (personId: string) => void;
  onOpenEditPerson: (person: Person) => void;
  onRequestDeletePerson: (personId: string) => void;
  onSaveBio: (person: Person, bio: string) => Promise<void>;
  onSaveAiStory: (person: Person, aiStory: string) => Promise<void>;
  onOpenLineageStory: (fromId: string, toId: string) => void;
  onOpenChapter?: (chapterId: string) => void;
  onOpenAddRelative: (kind: RelativeKind) => void;
  onEditUnion: (unionId: string) => void;
  onUnlinkParent: (childId: string, parentId: string) => Promise<void>;
  onUnlinkSpouse: (unionId: string) => Promise<void>;
  onUnlinkChild: (unionId: string, childId: string) => Promise<void>;
  onUnlinkSibling: (unionId: string, siblingId: string) => Promise<void>;
  onOpenAddMedia: () => void;
  onOpenEditMedia: (item: MediaItem) => void;
  onDeleteMedia: (mediaId: string) => Promise<void>;
  onSaveTranscription: (item: MediaItem, transcription: string) => Promise<void>;
  onPreviewMedia: (item: MediaItem) => void;
  onCompletePersonFromArchive: (
    updatedPerson: Person,
    inseeMedia: Omit<MediaItem, 'id'>
  ) => Promise<void>;
  onAddFromArchive: (
    record: MatchIdPerson,
    linkKind: ArchiveAddKind,
    sourcePersonId?: string
  ) => Promise<void>;
  onOpenMairieRequest: (person: Person, certificateId?: string) => void;
  onApplyAiUpdate: (
    targetPerson: Person,
    updatedPerson: Person,
    suggestion: AiSuggestion,
    attachment?: AiDocumentAttachment
  ) => Promise<void>;
  onConfirmAiRelative: (
    sourcePersonId: string,
    relation: RelativeKind,
    personData: Omit<Person, 'id'>,
    suggestion: AiSuggestion,
    attachment?: AiDocumentAttachment
  ) => Promise<void>;
  onArchiveExtractedDocument?: (
    targetPerson: Person,
    attachment: AiDocumentAttachment
  ) => Promise<void>;
}

function MediaIcon({ type }: { type: MediaItem['type'] }) {
  switch (type) {
    case 'photo':
      return <ImageIcon className="h-3.5 w-3.5 text-sage" />;
    case 'act_scan':
      return <ScrollText className="h-3.5 w-3.5 text-gold" />;
    case 'document':
      return <FileText className="h-3.5 w-3.5 text-sage" />;
    case 'audio':
      return <Mic className="h-3.5 w-3.5 text-sage" />;
    case 'video':
      return <Film className="h-3.5 w-3.5 text-gold" />;
  }
}

export function PersonDrawer({
  person,
  focusPersonId,
  focusPersonName,
  people,
  unions,
  media,
  chapters = [],
  requestedTab,
  onClose,
  onSelectPerson,
  onSetFocusPerson,
  onOpenEditPerson,
  onRequestDeletePerson,
  onSaveBio,
  onSaveAiStory,
  onOpenLineageStory,
  onOpenChapter,
  onOpenAddRelative,
  onEditUnion,
  onUnlinkParent,
  onUnlinkSpouse,
  onUnlinkChild,
  onUnlinkSibling,
  onOpenAddMedia,
  onOpenEditMedia,
  onDeleteMedia,
  onSaveTranscription,
  onPreviewMedia,
  onCompletePersonFromArchive,
  onAddFromArchive,
  onOpenMairieRequest,
  onApplyAiUpdate,
  onConfirmAiRelative,
  onArchiveExtractedDocument,
}: PersonDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('story');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (requestedTab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab]);

  // Édition rapide de la biographie
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState('');
  const [savingBio, setSavingBio] = useState(false);

  // Édition rapide d'une transcription
  const [editingTransId, setEditingTransId] = useState<string | null>(null);
  const [transDraft, setTransDraft] = useState('');
  const [savingTrans, setSavingTrans] = useState(false);

  // État UI des sections éditoriales de l'onglet Profil
  const [includeHistorical, setIncludeHistorical] = useState(true);
  const [copiedGemini, setCopiedGemini] = useState(false);
  const [openSections, setOpenSections] = useState({
    story: true,
    timeline: true,
    contemporaries: true,
    civil: false,
  });

  // État de la rédaction IA (persons.ai_story)
  const [generatingStory, setGeneratingStory] = useState(false);
  const [storyError, setStoryError] = useState<string | null>(null);
  const [storyWarnings, setStoryWarnings] = useState<string[]>([]);
  const [isEditingStory, setIsEditingStory] = useState(false);
  const [storyDraft, setStoryDraft] = useState('');
  const [savingStory, setSavingStory] = useState(false);
  const [showGeminiBridge, setShowGeminiBridge] = useState(false);
  const [geminiPasteDraft, setGeminiPasteDraft] = useState('');

  useEffect(() => {
    setIsEditingBio(false);
    setBioDraft(person?.bio ?? '');
    setEditingTransId(null);
    setTransDraft('');
  }, [person?.id, person?.bio]);

  useEffect(() => {
    setGeneratingStory(false);
    setStoryError(null);
    setStoryWarnings([]);
    setIsEditingStory(false);
    setStoryDraft(person?.aiStory ?? '');
    setShowGeminiBridge(false);
    setGeminiPasteDraft('');
    setCopiedGemini(false);
    setHeaderMenuOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person?.id]);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const personMedia = useMemo(
    () => (person ? media.filter((m) => m.personId === person.id) : []),
    [media, person]
  );

  const relationship = useMemo(
    () =>
      person && focusPersonId
        ? computeRelationship(focusPersonId, person.id, people, unions)
        : null,
    [person, focusPersonId, people, unions]
  );

  const journey = useMemo(
    () => (person ? computePersonJourney(person, people, unions) : null),
    [person, people, unions]
  );

  const geminiPrompt = useMemo(
    () => (person ? buildGeminiBiographyPrompt(person, people, unions) : ''),
    [person, people, unions]
  );

  const lifeTimeline = useMemo(
    () => (person ? buildLifeTimeline(person, people, unions) : null),
    [person, people, unions]
  );

  const personChapters = useMemo(() => {
    if (!person || chapters.length === 0) return [];
    return chapters.filter(
      (ch) =>
        ch.personIds.includes(person.id) ||
        extractMentionedPersonIds(ch.contentBlocks).includes(person.id)
    );
  }, [person, chapters]);

  const family = useMemo(() => {
    if (!person) {
      return {
        parents: [] as Person[],
        spouses: [] as { union: Union; partner: Person }[],
        siblings: [] as { sibling: Person; union: Union }[],
        children: [] as { child: Person; otherParent?: Person; union: Union }[],
      };
    }

    const parentIds = new Set<string>();
    const spouses: { union: Union; partner: Person }[] = [];
    const children: { child: Person; otherParent?: Person; union: Union }[] = [];
    const seenChildren = new Set<string>();

    for (const union of unions) {
      if (union.childrenIds.includes(person.id)) {
        if (union.partner1Id) parentIds.add(union.partner1Id);
        if (union.partner2Id) parentIds.add(union.partner2Id);
      }

      const isP1 = union.partner1Id === person.id;
      const isP2 = union.partner2Id === person.id;
      if (isP1 || isP2) {
        const otherId = isP1 ? union.partner2Id : union.partner1Id;
        const other = otherId ? peopleById.get(otherId) : undefined;
        if (other) {
          spouses.push({ union, partner: other });
        }

        for (const childId of union.childrenIds) {
          const child = peopleById.get(childId);
          if (child && !seenChildren.has(child.id)) {
            seenChildren.add(child.id);
            children.push({ child, otherParent: other, union });
          }
        }
      }
    }

    const parents = Array.from(parentIds)
      .map((id) => peopleById.get(id))
      .filter((p): p is Person => Boolean(p))
      .sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999));

    const siblings = getSiblingsOf(person.id, unions)
      .map(({ siblingId, union }) => {
        const sibling = peopleById.get(siblingId);
        return sibling ? { sibling, union } : null;
      })
      .filter((entry): entry is { sibling: Person; union: Union } => Boolean(entry))
      .sort((a, b) => (a.sibling.birthYear ?? 9999) - (b.sibling.birthYear ?? 9999));

    children.sort((a, b) => (a.child.birthYear ?? 9999) - (b.child.birthYear ?? 9999));

    return { parents, spouses, siblings, children };
  }, [person, unions, peopleById]);

  if (!person) return null;

  const fullNameWithMiddle = getDisplayName(person, true);
  const avatarTone =
    person.gender === 'F'
      ? 'bg-gold-soft text-[#7E6034] border-gold/35'
      : person.gender === 'M'
        ? 'bg-sage-soft text-sage border-sage/25'
        : 'bg-[#EEECE6] text-ink border-border-strong';

  const handleSaveBio = async () => {
    setSavingBio(true);
    try {
      await onSaveBio(person, bioDraft);
      setIsEditingBio(false);
    } finally {
      setSavingBio(false);
    }
  };

  const handleSaveTrans = async (item: MediaItem) => {
    setSavingTrans(true);
    try {
      await onSaveTranscription(item, transDraft);
      setEditingTransId(null);
    } finally {
      setSavingTrans(false);
    }
  };

  const toggleSection = (key: 'story' | 'timeline' | 'contemporaries' | 'civil') => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCopyGeminiPrompt = async () => {
    if (!geminiPrompt) return;
    try {
      await navigator.clipboard.writeText(geminiPrompt);
      setCopiedGemini(true);
      window.setTimeout(() => setCopiedGemini(false), 2200);
    } catch {
      // Presse-papiers non disponible
    }
  };

  const handleGenerateAiStory = async () => {
    setGeneratingStory(true);
    setStoryError(null);
    setStoryWarnings([]);
    setIsEditingStory(false);
    try {
      const result = await invokeAiWriteBiography(person, people, unions);
      setStoryWarnings(result.warnings);
      setStoryDraft(result.story);
      await onSaveAiStory(person, result.story);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossible de rédiger le récit pour le moment.';
      setStoryError(message);
    } finally {
      setGeneratingStory(false);
    }
  };

  const handleSaveManualStory = async (text: string) => {
    setSavingStory(true);
    setStoryError(null);
    try {
      await onSaveAiStory(person, text);
      setIsEditingStory(false);
      setShowGeminiBridge(false);
      setGeminiPasteDraft('');
    } finally {
      setSavingStory(false);
    }
  };

  const storyParagraphs = person.aiStory
    ? person.aiStory
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  const visibleTimelineEvents =
    lifeTimeline && (includeHistorical ? lifeTimeline.combinedEvents : lifeTimeline.personalEvents);

  const isFocusPerson = Boolean(focusPersonId && person.id === focusPersonId);
  const focusFirstName = focusPersonName ? focusPersonName.split(' ')[0] : 'vous';
  const generationPillText =
    relationship && !isFocusPerson
      ? relationship.generationsDiff < 0
        ? `${Math.abs(relationship.generationsDiff)} génération${Math.abs(relationship.generationsDiff) > 1 ? 's' : ''} avant ${focusFirstName}`
        : relationship.generationsDiff > 0
          ? `${relationship.generationsDiff} génération${relationship.generationsDiff > 1 ? 's' : ''} après ${focusFirstName}`
          : `Même génération que ${focusFirstName}`
      : null;
  const headerSubtitle =
    relationship && !isFocusPerson
      ? `${relationship.label} · ${formatLifespan(person)}`
      : formatLifespan(person);
  const visualArchivesStrip = personMedia.filter(
    (m) => (m.type === 'photo' || m.type === 'act_scan' || m.type === 'document') && Boolean(m.url)
  );
  const isSubView = activeTab === 'ai';

  return (
    <aside
      aria-label={`Fiche de ${fullNameWithMiddle}`}
      className="no-print fixed right-4 top-[68px] bottom-[72px] z-[420] flex w-[420px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-border bg-card/98 shadow-[var(--shadow-panel)] backdrop-blur-md animate-drawer"
    >
      {/* En-tête éditorial épuré */}
      <div className="relative shrink-0 border-b border-border/80 bg-card px-5 pb-4 pt-5">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer la fiche"
          className="absolute right-3.5 top-3.5 rounded-full p-1.5 text-muted transition-colors hover:bg-paper hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3.5 pr-7">
          {person.avatarUrl ? (
            <img
              src={person.avatarUrl}
              alt={fullNameWithMiddle}
              className="h-14 w-14 shrink-0 rounded-full border border-border object-cover shadow-xs"
            />
          ) : (
            <div
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full border font-serif text-lg font-medium tracking-wide ${avatarTone}`}
            >
              {getInitials(person)}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h2 className="font-serif text-[22px] font-medium leading-tight tracking-tight text-ink">
              {fullNameWithMiddle}
            </h2>
            <p className="mt-0.5 truncate text-[12px] text-muted">{headerSubtitle}</p>
            {person.maidenName && (
              <p className="font-serif text-[12px] italic text-muted">
                {getMaidenPrefix(person.gender)} {person.maidenName}
              </p>
            )}
          </div>
        </div>

        {/* 2 boutons pills + menu ... */}
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            disabled={isFocusPerson}
            onClick={() => onSetFocusPerson(person.id)}
            className={`inline-flex h-8.5 flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors ${
              isFocusPerson
                ? 'border border-sage/30 bg-sage-soft text-sage cursor-default'
                : 'bg-ink text-paper hover:bg-sage'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              {isFocusPerson ? 'Personne centrale' : 'Centrer l’arbre ici'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenEditPerson(person)}
            className="inline-flex h-8.5 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-paper"
          >
            <Edit3 className="h-3 w-3 shrink-0 text-muted" />
            Modifier
          </button>

          <div ref={headerMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setHeaderMenuOpen((prev) => !prev)}
              aria-label="Plus d'actions"
              className="flex h-8.5 w-8.5 items-center justify-center rounded-full border border-border bg-card text-ink transition-colors hover:bg-paper"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {headerMenuOpen && (
              <div className="absolute right-0 top-[calc(100%+6px)] z-30 w-56 overflow-hidden rounded-xl border border-border bg-card py-1.5 shadow-[var(--shadow-panel)] animate-modal">
                {focusPersonId && !isFocusPerson && relationship && (
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onOpenLineageStory(focusPersonId, person.id);
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-gold" />
                    Raconter la lignée
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setActiveTab('ai');
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
                >
                  <Sparkles className="h-3.5 w-3.5 text-gold" />
                  Enquête IA
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setActiveTab('search');
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
                >
                  <Search className="h-3.5 w-3.5 text-sage" />
                  Rechercher (INSEE)
                </button>
                <div className="my-1 h-px bg-border" />
                <button
                  type="button"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    onRequestDeletePerson(person.id);
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Supprimer ce membre
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Pill de filiation discrète */}
        {generationPillText && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-paper px-2.5 py-0.5 text-[11px] font-medium text-muted border border-border/80">
              <GitBranch className="h-3 w-3 text-sage" />
              {generationPillText}
            </span>
            {person.occupation && (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                <Briefcase className="h-3 w-3 text-gold" />
                {person.occupation}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 5 onglets épurés soulignés (ou lien de retour si sous-vue IA) */}
      {isSubView ? (
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-paper/60 px-5 py-2.5 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('story')}
            className="font-medium text-sage hover:underline"
          >
            ← Retour à la fiche
          </button>
          <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
            Enquête IA
          </span>
        </div>
      ) : (
        <div className="flex shrink-0 border-b border-border bg-card px-2">
          {[
            { id: 'story' as const, label: 'Histoire' },
            { id: 'timeline' as const, label: 'Chrono' },
            { id: 'family' as const, label: 'Famille' },
            { id: 'archives' as const, label: `Archives${personMedia.length ? ` (${personMedia.length})` : ''}` },
            { id: 'search' as const, label: 'Rechercher', icon: true },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex-1 inline-flex items-center justify-center gap-1 py-3 px-1 text-center text-[11.5px] font-medium whitespace-nowrap transition-colors ${
                  isActive ? 'text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                {tab.icon && <Search className="h-3 w-3 shrink-0" />}
                <span>{tab.label}</span>
                {isActive && (
                  <span className="absolute bottom-0 left-1.5 right-1.5 h-[1.5px] bg-ink" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Contenu scrollable */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {/* ONGLET 1 : HISTOIRE */}
        {activeTab === 'story' && (
          <div className="space-y-4">

            {/* Badge Parcours de vie (affiché uniquement si migration détectée) */}
            {journey && (
              <div className="flex items-center gap-3 rounded-xl border border-gold/35 bg-gold-soft/50 px-3.5 py-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-card text-[#7E6034] border border-gold/30">
                  {journey.isTransatlantic ? (
                    <Ship className="h-4 w-4" />
                  ) : (
                    <Compass className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7E6034]">
                    Parcours de vie
                  </p>
                  <p className="truncate font-serif text-[14px] font-semibold text-ink">
                    {journey.summary}
                    {journey.distanceKm !== undefined && (
                      <span className="ml-1.5 font-sans text-[11px] font-medium text-muted">
                        · ~{journey.distanceKm.toLocaleString('fr-FR')} km
                      </span>
                    )}
                  </p>
                </div>
              </div>
            )}

            {/* Section 1 : Son histoire (rédaction IA sauvegardée dans persons.ai_story) */}
            <section className="overflow-hidden rounded-xl border border-border bg-paper/45">
              <button
                type="button"
                onClick={() => toggleSection('story')}
                className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-paper"
              >
                <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink">
                  <BookOpen className="h-3.5 w-3.5 text-gold" />
                  Son histoire
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-muted transition-transform ${
                    openSections.story ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openSections.story && (
                <div className="space-y-3.5 border-t border-border/70 px-4 pb-4 pt-3.5">
                  {/* État de chargement */}
                  {generatingStory && (
                    <div className="flex items-center gap-3 rounded-xl border border-sage/25 bg-sage-soft/50 px-4 py-5 text-xs font-medium text-sage">
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                      <span>Rédaction du récit en cours...</span>
                    </div>
                  )}

                  {/* Erreur Edge Function / Quota */}
                  {storyError && !generatingStory && (
                    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-3 text-xs text-amber-950">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                        <p className="leading-relaxed">{storyError}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowGeminiBridge(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-card px-2.5 py-1 text-[11px] font-semibold text-[#6D5025] hover:bg-gold-soft"
                      >
                        <Copy className="h-3 w-3" />
                        Basculer vers mon abonnement Gemini
                      </button>
                    </div>
                  )}

                  {/* Édition manuelle de persons.ai_story */}
                  {isEditingStory ? (
                    <div className="space-y-2.5">
                      <textarea
                        rows={8}
                        value={storyDraft}
                        onChange={(e) => setStoryDraft(e.target.value)}
                        placeholder="Ajustez le récit biographique…"
                        className="w-full rounded-xl border border-sage/50 bg-card p-3 font-serif text-[13.5px] leading-relaxed text-ink focus:outline-none focus:ring-2 focus:ring-sage/15"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingStory(false);
                            setStoryDraft(person.aiStory ?? '');
                          }}
                          className="h-8 rounded-lg border border-border bg-card px-3 text-xs font-medium text-ink hover:bg-paper"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          disabled={savingStory}
                          onClick={() => void handleSaveManualStory(storyDraft)}
                          className="h-8 rounded-lg bg-sage px-3 text-xs font-semibold text-paper hover:bg-sage-dark disabled:opacity-50"
                        >
                          {savingStory ? 'Sauvegarde…' : 'Enregistrer'}
                        </button>
                      </div>
                    </div>
                  ) : person.aiStory ? (
                    <>
                      {/* Récit sauvegardé dans Supabase */}
                      <div className="rounded-r-xl border-l-[3px] border-gold bg-card px-4 py-3.5 shadow-[var(--shadow-card)] space-y-3">
                        {storyParagraphs.map((paragraph, index) => (
                          <p
                            key={index}
                            className="font-serif text-[14px] leading-[1.72] text-ink"
                          >
                            {paragraph}
                          </p>
                        ))}
                      </div>

                      {/* Alertes éventuelles renvoyées par l'IA */}
                      {storyWarnings.length > 0 && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[11.5px] text-amber-950 space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                            Points à vérifier
                          </div>
                          <ul className="list-disc space-y-0.5 pl-5">
                            {storyWarnings.map((warning, idx) => (
                              <li key={idx}>{warning}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* 3 petites actions discrètes */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={generatingStory}
                          onClick={() => void handleGenerateAiStory()}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-ink transition-colors hover:border-sage/50 hover:text-sage disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3 w-3 text-sage ${generatingStory ? 'animate-spin' : ''}`} />
                          Régénérer (IA)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStoryDraft(person.aiStory ?? '');
                            setIsEditingStory(true);
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-ink transition-colors hover:border-sage/50 hover:text-sage"
                        >
                          <Edit3 className="h-3 w-3 text-muted" />
                          Modifier
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowGeminiBridge((prev) => !prev)}
                          className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                            showGeminiBridge
                              ? 'border-gold/55 bg-gold-soft text-[#6D5025]'
                              : 'border-border bg-card text-muted hover:border-gold/50 hover:text-ink'
                          }`}
                        >
                          <Copy className="h-3 w-3 text-gold" />
                          Via mon abonnement Gemini
                        </button>
                      </div>
                    </>
                  ) : !generatingStory ? (
                    /* État vide élégant quand ai_story n'existe pas encore */
                    <div className="rounded-xl border border-dashed border-gold/45 bg-card/85 px-4 py-5 text-center space-y-3">
                      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-gold-soft text-[#7E6034] border border-gold/25">
                        <Sparkles className="h-4.5 w-4.5" />
                      </div>
                      <div className="space-y-1">
                        <p className="font-serif text-[15px] font-semibold text-ink">
                          Aucune biographie rédigée
                        </p>
                        <p className="text-[11.5px] leading-relaxed text-muted">
                          L’IA rédige un récit vivant et fidèle aux dates, lieux et liens familiaux
                          de {person.firstName}, puis le sauvegarde dans votre archive.
                        </p>
                      </div>
                      <div className="flex flex-col items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => void handleGenerateAiStory()}
                          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-sage px-4 text-xs font-semibold text-paper shadow-xs transition-colors hover:bg-sage-dark"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Rédiger son histoire avec l’IA
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowGeminiBridge((prev) => !prev)}
                          className="text-[11px] font-medium text-muted underline-offset-2 hover:text-[#6D5025] hover:underline"
                        >
                          ou utiliser mon abonnement Gemini
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {/* Petit panneau copier/coller « Via mon abonnement Gemini » */}
                  {showGeminiBridge && (
                    <div className="space-y-2.5 rounded-xl border border-gold/35 bg-gold-soft/35 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#6D5025]">
                          Pont Gemini (sans clé API)
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowGeminiBridge(false)}
                          className="text-muted hover:text-ink"
                          aria-label="Fermer le panneau Gemini"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyGeminiPrompt()}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-gold/45 bg-card px-2.5 text-[11px] font-semibold text-[#6D5025] hover:bg-gold-soft"
                        >
                          {copiedGemini ? (
                            <>
                              <Check className="h-3 w-3 text-sage" />
                              <span className="text-sage">Prompt copié !</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copier le prompt complet
                            </>
                          )}
                        </button>
                        <a
                          href="https://gemini.google.com/app"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-ink hover:border-sage/45 hover:text-sage"
                        >
                          Ouvrir Gemini
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>

                      <textarea
                        rows={5}
                        value={geminiPasteDraft}
                        onChange={(e) => setGeminiPasteDraft(e.target.value)}
                        placeholder="Collez ici le récit rédigé par Gemini…"
                        className="w-full rounded-lg border border-border-strong bg-card p-2.5 font-serif text-[12.5px] leading-relaxed text-ink focus:border-sage focus:outline-none"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={savingStory || !geminiPasteDraft.trim()}
                          onClick={() => void handleSaveManualStory(geminiPasteDraft)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sage px-3 text-[11px] font-semibold text-paper hover:bg-sage-dark disabled:opacity-45"
                        >
                          {savingStory ? 'Enregistrement…' : 'Enregistrer cette histoire'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Encart distinct : Anecdotes & notes familiales (person.bio) */}
                  <div className="rounded-xl border border-border/80 bg-card/85 p-3.5">
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-muted">
                        Anecdotes &amp; notes familiales
                      </h4>
                      {!isEditingBio && (
                        <button
                          type="button"
                          onClick={() => {
                            setBioDraft(person.bio ?? '');
                            setIsEditingBio(true);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-sage hover:underline"
                        >
                          <Edit3 className="h-3 w-3" />
                          {person.bio ? 'Éditer' : 'Ajouter'}
                        </button>
                      )}
                    </div>

                    {isEditingBio ? (
                      <div className="space-y-2.5">
                        <textarea
                          rows={6}
                          value={bioDraft}
                          onChange={(e) => setBioDraft(e.target.value)}
                          placeholder="Souvenirs de famille, anecdotes, récit littéraire enrichi avec Gemini…"
                          className="w-full rounded-lg border border-sage/50 bg-paper p-2.5 text-[13px] leading-relaxed text-ink focus:bg-card focus:outline-none focus:ring-2 focus:ring-sage/15"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingBio(false);
                              setBioDraft(person.bio ?? '');
                            }}
                            className="h-8 rounded-lg border border-border bg-card px-3 text-xs font-medium text-ink hover:bg-paper"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveBio}
                            disabled={savingBio}
                            className="h-8 rounded-lg bg-sage px-3 text-xs font-medium text-paper hover:bg-sage-dark disabled:opacity-50"
                          >
                            {savingBio ? 'Sauvegarde…' : 'Enregistrer'}
                          </button>
                        </div>
                      </div>
                    ) : person.bio ? (
                      <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink/90">
                        {person.bio}
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsEditingBio(true)}
                        className="w-full rounded-lg border border-dashed border-border-strong bg-paper/50 px-3 py-3 text-center text-[11.5px] italic text-muted transition-colors hover:border-sage/50 hover:text-sage"
                      >
                        Ajoutez des souvenirs, anecdotes ou collez une version enrichie.
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Bande horizontale de vignettes Archives liées */}
            {visualArchivesStrip.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
                    Archives ({visualArchivesStrip.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('archives')}
                    className="text-[11px] font-medium text-sage hover:underline"
                  >
                    Tout voir →
                  </button>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {visualArchivesStrip.map((item) => {
                    const isPdf = isPdfRef(item.filePath) || isPdfRef(item.url);
                    const isImg = !isPdf && (item.type === 'photo' || item.type === 'act_scan');
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onPreviewMedia(item)}
                        className="group/v flex w-28 shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-paper text-left transition-colors hover:border-sage"
                      >
                        {isImg ? (
                          <img
                            src={item.url}
                            alt={item.title}
                            className="h-16 w-full object-cover transition-transform duration-200 group-hover/v:scale-105"
                          />
                        ) : (
                          <div className="flex h-16 w-full items-center justify-center bg-gold-soft/45 text-[#7E6034]">
                            <ScrollText className="h-5 w-5" />
                          </div>
                        )}
                        <span className="truncate px-2 py-1 text-[10px] font-medium text-ink">
                          {item.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Lien rapide vers la Chronologie */}
            {lifeTimeline && lifeTimeline.combinedEvents.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('timeline')}
                className="flex w-full items-center justify-between rounded-xl border border-border bg-paper/70 px-3.5 py-2.5 text-left text-xs transition-colors hover:border-sage/45 hover:bg-sage-soft/35"
              >
                <span className="inline-flex items-center gap-2 font-medium text-ink">
                  <Clock className="h-3.5 w-3.5 text-sage" />
                  Fil de vie &amp; repères ({lifeTimeline.combinedEvents.length})
                </span>
                <span className="text-sage">Voir →</span>
              </button>
            )}

            {/* Apparaît dans les récits */}
            {personChapters.length > 0 && onOpenChapter && (
              <section className="space-y-2">
                <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Apparaît dans les récits ({personChapters.length})
                </h3>
                <div className="space-y-1.5">
                  {personChapters.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => onOpenChapter(ch.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-paper/75 px-3.5 py-2 text-left transition-colors hover:border-gold/55 hover:bg-gold-soft/35"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-serif text-[13.5px] font-medium text-ink">
                          {ch.title}
                        </p>
                        <p className="truncate text-[10.5px] text-muted">
                          {[ch.seriesTitle, `Ch. ${ch.chapterNumber}`, ch.periodLabel]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] font-medium text-[#7E6034]">
                        Lire →
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Section État civil détaillé */}
            <section className="overflow-hidden rounded-xl border border-border bg-paper/45">
              <button
                type="button"
                onClick={() => toggleSection('civil')}
                className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-paper"
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                  État civil détaillé
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-muted transition-transform ${
                    openSections.civil ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openSections.civil && (
                <div className="border-t border-border/70 px-4 pb-4 pt-3">
                  <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 text-xs">
                    <dt className="text-muted">Nom complet</dt>
                    <dd className="font-medium text-ink">{fullNameWithMiddle}</dd>
                    {person.maidenName && (
                      <>
                        <dt className="text-muted">Naissance</dt>
                        <dd className="font-medium text-ink">{person.maidenName}</dd>
                      </>
                    )}
                    <dt className="text-muted">Genre</dt>
                    <dd className="text-ink">{formatGender(person.gender)}</dd>
                    <dt className="text-muted">Né·e</dt>
                    <dd className="text-ink">
                      {person.birthDateText || 'Inconnue'}
                      {person.birthPlace ? ` — ${person.birthPlace}` : ''}
                    </dd>
                    {!person.isLiving && (
                      <>
                        <dt className="text-muted">Décédé·e</dt>
                        <dd className="text-ink">
                          {person.deathDateText || 'Inconnu'}
                          {person.deathPlace ? ` — ${person.deathPlace}` : ''}
                        </dd>
                      </>
                    )}
                    <dt className="text-muted">Profession</dt>
                    <dd className="text-ink">{person.occupation || 'Non renseignée'}</dd>
                  </dl>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ONGLET 2 : CHRONOLOGIE */}
        {activeTab === 'timeline' && (
          <div className="space-y-4">
            {/* Section 2 : Fil de vie & Repères historiques */}
            <section className="overflow-hidden rounded-xl border border-border bg-paper/45">
              <button
                type="button"
                onClick={() => toggleSection('timeline')}
                className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-paper"
              >
                <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink">
                  <Clock className="h-3.5 w-3.5 text-sage" />
                  Fil de vie
                  {lifeTimeline?.hasUsContext && (
                    <span className="rounded-full bg-gold-soft px-1.5 py-0.5 text-[9.5px] font-semibold text-[#7E6034] normal-case tracking-normal">
                      FR + USA
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-muted transition-transform ${
                    openSections.timeline ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openSections.timeline && lifeTimeline && (
                <div className="border-t border-border/70 px-4 pb-4 pt-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted">
                      Jalons personnels{includeHistorical ? ' & Histoire' : ''}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={includeHistorical}
                      onClick={() => setIncludeHistorical((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-medium transition-colors ${
                        includeHistorical
                          ? 'border-gold/50 bg-gold-soft text-[#6D5025]'
                          : 'border-border bg-card text-muted hover:text-ink'
                      }`}
                    >
                      <Landmark className="h-3 w-3" />
                      Inclure les repères historiques
                    </button>
                  </div>

                  {!visibleTimelineEvents || visibleTimelineEvents.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border-strong bg-card/60 px-3 py-4 text-center text-xs italic text-muted">
                      Renseignez une année de naissance pour générer le fil de vie et les repères
                      historiques.
                    </p>
                  ) : (
                    <ol className="relative space-y-0">
                      {visibleTimelineEvents.map((ev, idx) => {
                        const isHistorical = ev.kind === 'historical';
                        const isLast = idx === visibleTimelineEvents.length - 1;
                        return (
                          <li key={ev.id} className="relative flex gap-3 pb-3.5 last:pb-0">
                            {/* Âge à gauche */}
                            <div className="w-[54px] shrink-0 pt-0.5 text-right text-[10.5px] font-medium tabular-nums text-muted">
                              {ev.ageLabel}
                            </div>

                            {/* Axe vertical + point */}
                            <div className="relative flex flex-col items-center">
                              <span
                                className={`mt-1.5 z-10 h-2.5 w-2.5 shrink-0 rounded-full border-2 border-card ${
                                  isHistorical
                                    ? 'bg-gold'
                                    : ev.kind === 'birth' || ev.kind === 'death'
                                      ? 'bg-sage'
                                      : 'bg-sage/75'
                                }`}
                              />
                              {!isLast && (
                                <span
                                  aria-hidden="true"
                                  className="absolute top-4 bottom-0 w-px bg-border-strong/75"
                                />
                              )}
                            </div>

                            {/* Détail à droite */}
                            <div
                              className={`min-w-0 flex-1 rounded-lg px-2.5 py-1.5 -mt-0.5 ${
                                isHistorical
                                  ? 'border border-gold/25 bg-gold-soft/35'
                                  : 'bg-card border border-border/70'
                              }`}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <span
                                  className={`text-[12px] font-semibold leading-snug ${
                                    isHistorical ? 'text-[#6D5025]' : 'text-ink'
                                  }`}
                                >
                                  {ev.title}
                                  {ev.relatedPersonId && ev.relatedPersonName && (
                                    <>
                                      {' '}
                                      <button
                                        type="button"
                                        onClick={() => onSelectPerson(ev.relatedPersonId!)}
                                        className="font-serif font-semibold text-sage underline-offset-2 hover:underline"
                                      >
                                        {ev.relatedPersonName}
                                      </button>
                                    </>
                                  )}
                                </span>
                                <span className="shrink-0 text-[10.5px] font-semibold tabular-nums text-muted">
                                  {ev.year}
                                </span>
                              </div>
                              {ev.subtitle && (
                                <p className="mt-0.5 text-[10.5px] leading-snug text-muted">
                                  {ev.subtitle}
                                </p>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              )}
            </section>

            {/* Section 3 : Contemporains dans l'arbre */}
            <section className="overflow-hidden rounded-xl border border-border bg-paper/45">
              <button
                type="button"
                onClick={() => toggleSection('contemporaries')}
                className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-paper"
              >
                <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink">
                  <Users className="h-3.5 w-3.5 text-sage" />
                  Contemporains dans l’arbre
                  {lifeTimeline && lifeTimeline.contemporaries.length > 0 && (
                    <span className="rounded-full bg-sage-soft px-1.5 py-0.5 text-[10px] font-semibold text-sage">
                      {lifeTimeline.contemporaries.length}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-muted transition-transform ${
                    openSections.contemporaries ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openSections.contemporaries && lifeTimeline && (
                <div className="border-t border-border/70 px-4 pb-4 pt-3 space-y-2.5">
                  {lifeTimeline.contemporaries.length === 0 ? (
                    <p className="text-xs italic text-muted">
                      Pas encore assez de dates renseignées sur les autres générations pour
                      calculer les années partagées.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {lifeTimeline.contemporaries.map((entry) => (
                        <li key={entry.person.id}>
                          <button
                            type="button"
                            onClick={() => onSelectPerson(entry.person.id)}
                            className="flex w-full items-center justify-between gap-2.5 rounded-lg border border-border/80 bg-card px-3 py-2 text-left transition-colors hover:border-sage/45 hover:bg-sage-soft/35"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-serif text-[13.5px] font-semibold text-ink">
                                {getDisplayName(entry.person, false)}
                              </p>
                              <p className="truncate text-[10.5px] text-muted">
                                {entry.relationLabel} ({entry.overlapStart}–{entry.overlapEnd})
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-semibold text-sage">
                              {entry.sharedYears === 0
                                ? 'Même année'
                                : `${entry.sharedYears} an${entry.sharedYears > 1 ? 's' : ''}`}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {lifeTimeline.missedGrandparents.length > 0 && (
                    <div className="space-y-1 border-t border-border/60 pt-2.5">
                      {lifeTimeline.missedGrandparents.map((missed) => (
                        <button
                          key={missed.person.id}
                          type="button"
                          onClick={() => onSelectPerson(missed.person.id)}
                          className="block w-full text-left text-[11px] italic text-muted transition-colors hover:text-sage"
                        >
                          Disparu·e {missed.yearsBeforeBirth} an
                          {missed.yearsBeforeBirth > 1 ? 's' : ''} avant sa naissance :{' '}
                          <span className="font-serif not-italic font-medium text-ink">
                            {getDisplayName(missed.person, false)}
                          </span>{' '}
                          ({missed.relationLabel.toLowerCase()})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ONGLET 4 : ARCHIVES & MÉDIAS */}
        {activeTab === 'archives' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('ai')}
                className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full border border-gold/40 bg-gold-soft/50 px-2.5 text-[11px] font-medium text-[#6D5025] hover:bg-gold-soft"
              >
                <Sparkles className="h-3 w-3" />
                Enquête IA
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('search')}
                className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full border border-border bg-paper px-2.5 text-[11px] font-medium text-ink hover:border-sage/45 hover:text-sage"
              >
                <Search className="h-3 w-3" />
                INSEE / MatchID
              </button>
            </div>
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted">
                Actes d'état civil, photographies et transcriptions liés à cette personne.
              </p>
              <button
                type="button"
                onClick={onOpenAddMedia}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-sage px-2.5 text-xs font-medium text-paper transition-colors hover:bg-sage-dark"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter
              </button>
            </div>

            {personMedia.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-strong bg-paper/60 px-4 py-8 text-center">
                <Archive className="mx-auto h-7 w-7 text-gold/70" />
                <p className="mt-2 font-serif text-sm text-ink">Aucun document archivé</p>
                <p className="mt-1 text-xs text-muted">
                  Ajoutez un scan d'acte, une photographie ancienne ou une note transcrite.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {personMedia.map((item) => {
                  const isEditingThis = editingTransId === item.id;
                  const isPdf = isPdfRef(item.filePath) || isPdfRef(item.url);
                  const isVisual =
                    !isPdf &&
                    (item.type === 'photo' || item.type === 'act_scan') &&
                    Boolean(item.url);

                  return (
                    <article
                      key={item.id}
                      className="overflow-hidden rounded-xl border border-border bg-paper/70 shadow-xs"
                    >
                      {isVisual && (
                        <button
                          type="button"
                          onClick={() => onPreviewMedia(item)}
                          className="block w-full overflow-hidden border-b border-border bg-[#EFEAE0]"
                        >
                          <img
                            src={item.url}
                            alt={item.title}
                            className="h-40 w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                          />
                        </button>
                      )}

                      {isPdf && item.url && (
                        <button
                          type="button"
                          onClick={() => onPreviewMedia(item)}
                          className="flex w-full items-center gap-3 border-b border-border bg-gold-soft/45 px-4 py-3 text-left transition-colors hover:bg-gold-soft/80"
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-card text-[#7E6034] border border-gold/30">
                            <ScrollText className="h-5 w-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-ink">Document PDF</p>
                            <p className="truncate text-[11px] text-muted">
                              Cliquer pour ouvrir en plein écran
                            </p>
                          </div>
                        </button>
                      )}

                      <div className="p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                              <MediaIcon type={item.type} />
                              <span>{formatMediaType(item.type)}</span>
                              {item.dateText && (
                                <>
                                  <span>·</span>
                                  <span>{item.dateText}</span>
                                </>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => onPreviewMedia(item)}
                              className="mt-0.5 text-left font-serif text-[15px] font-semibold text-ink hover:text-sage transition-colors"
                            >
                              {item.title}
                            </button>
                            {item.archiveRef && (
                              <p className="mt-0.5 text-[11px] font-medium text-[#7E6034]">
                                Réf. {item.archiveRef}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onOpenEditMedia(item)}
                              title="Modifier"
                              aria-label="Modifier l'archive"
                              className="rounded-md p-1.5 text-muted hover:bg-card hover:text-sage"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteMedia(item.id)}
                              title="Supprimer"
                              aria-label="Supprimer l'archive"
                              className="rounded-md p-1.5 text-muted hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {item.type === 'audio' && item.url && (
                          <audio controls src={item.url} className="h-9 w-full" />
                        )}

                        {item.type === 'video' && item.url && (
                          <video controls src={item.url} className="max-h-40 w-full rounded-lg" />
                        )}

                        <div className="rounded-lg border border-border/80 bg-card p-3">
                          <div className="mb-1.5 flex items-center justify-between">
                            <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
                              Transcription
                            </span>
                            {!isEditingThis && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTransId(item.id);
                                  setTransDraft(item.transcription ?? '');
                                }}
                                className="text-[11px] font-medium text-sage hover:underline"
                              >
                                {item.transcription ? 'Éditer' : 'Déchiffrer'}
                              </button>
                            )}
                          </div>

                          {isEditingThis ? (
                            <div className="space-y-2">
                              <textarea
                                rows={4}
                                value={transDraft}
                                onChange={(e) => setTransDraft(e.target.value)}
                                placeholder="Saisissez le texte déchiffré de l'acte…"
                                className="w-full rounded-md border border-sage/40 bg-paper p-2 font-serif text-xs leading-relaxed text-ink focus:outline-none"
                              />
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingTransId(null)}
                                  className="rounded px-2 py-1 text-[11px] text-muted hover:bg-paper"
                                >
                                  Annuler
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveTrans(item)}
                                  disabled={savingTrans}
                                  className="rounded bg-sage px-2.5 py-1 text-[11px] font-medium text-paper hover:bg-sage-dark"
                                >
                                  {savingTrans ? '…' : 'Sauvegarder'}
                                </button>
                              </div>
                            </div>
                          ) : item.transcription ? (
                            <p className="whitespace-pre-wrap font-serif text-[12.5px] leading-relaxed text-ink/90">
                              {item.transcription}
                            </p>
                          ) : (
                            <p className="text-xs italic text-muted">
                              Aucune transcription enregistrée.
                            </p>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ONGLET FAMILLE */}
        {activeTab === 'family' && (
          <div className="space-y-5">
            {/* 4 boutons d'action rapide */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onOpenAddRelative('parent')}
                className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-sage/35 bg-sage-soft/55 px-2.5 text-xs font-medium text-sage transition-colors hover:bg-sage hover:text-paper"
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                <span>+ Parent</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAddRelative('spouse')}
                className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-gold/45 bg-gold-soft/65 px-2.5 text-xs font-medium text-[#6D5025] transition-colors hover:bg-gold hover:text-paper"
              >
                <Heart className="h-3.5 w-3.5 shrink-0" />
                <span>+ Conjoint</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAddRelative('child')}
                className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-sage/35 bg-sage-soft/55 px-2.5 text-xs font-medium text-sage transition-colors hover:bg-sage hover:text-paper"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>+ Enfant</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAddRelative('sibling')}
                className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-paper px-2.5 text-xs font-medium text-ink transition-colors hover:border-sage/50 hover:bg-sage-soft/45 hover:text-sage"
              >
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>+ Frère / Sœur</span>
              </button>
            </div>

            {/* Parents */}
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                Parents ({family.parents.length})
              </h3>
              {family.parents.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border bg-paper/50 px-3 py-2.5 text-xs italic text-muted">
                  Aucun parent renseigné.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {family.parents.map((parent) => (
                    <RelativeCard
                      key={parent.id}
                      person={parent}
                      onClick={() => onSelectPerson(parent.id)}
                      onUnlink={() => onUnlinkParent(person.id, parent.id)}
                      unlinkTitle={`Délier ${getDisplayName(parent)} des parents`}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Conjoints / Unions */}
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                Conjoint(s) ({family.spouses.length})
              </h3>
              {family.spouses.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border bg-paper/50 px-3 py-2.5 text-xs italic text-muted">
                  Aucun conjoint renseigné.
                </p>
              ) : (
                <div className="space-y-2">
                  {family.spouses.map(({ union, partner }) => (
                    <RelativeCard
                      key={union.id}
                      person={partner}
                      subtitle={[
                        formatUnionType(union.unionType),
                        union.startDateText,
                        union.startPlace,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      accent="gold"
                      onClick={() => onSelectPerson(partner.id)}
                      onEditUnion={() => onEditUnion(union.id)}
                      onUnlink={() => onUnlinkSpouse(union.id)}
                      unlinkTitle={`Délier l'union avec ${getDisplayName(partner)}`}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Frères & Sœurs */}
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                Frères & Sœurs ({family.siblings.length})
              </h3>
              {family.siblings.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border bg-paper/50 px-3 py-2.5 text-xs italic text-muted">
                  Aucun frère ou sœur renseigné.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {family.siblings.map(({ sibling, union }) => {
                    const hasParents = Boolean(union.partner1Id || union.partner2Id);
                    return (
                      <RelativeCard
                        key={`${union.id}-${sibling.id}`}
                        person={sibling}
                        subtitle={hasParents ? 'Mêmes parents' : 'Fratrie (parents inconnus)'}
                        onClick={() => onSelectPerson(sibling.id)}
                        onUnlink={
                          !hasParents ? () => onUnlinkSibling(union.id, sibling.id) : undefined
                        }
                        unlinkTitle="Retirer de cette fratrie"
                      />
                    );
                  })}
                </div>
              )}
            </section>

            {/* Enfants */}
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                Enfants ({family.children.length})
              </h3>
              {family.children.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border bg-paper/50 px-3 py-2.5 text-xs italic text-muted">
                  Aucun enfant renseigné.
                </p>
              ) : (
                <div className="space-y-2">
                  {family.children.map(({ child, otherParent, union }) => (
                    <RelativeCard
                      key={child.id}
                      person={child}
                      subtitle={
                        otherParent
                          ? `Avec ${getDisplayName(otherParent)}`
                          : 'Parent seul'
                      }
                      onClick={() => onSelectPerson(child.id)}
                      onUnlink={() => onUnlinkChild(union.id, child.id)}
                      unlinkTitle={`Délier ${getDisplayName(child)} de cette union`}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ONGLET RECHERCHER (3 briques : INSEE + Archives dépt. + Extraction IA Vision) */}
        {activeTab === 'search' && (
          <PersonResearchTab
            person={person}
            people={people}
            unions={unions}
            onSelectPerson={onSelectPerson}
            onCompletePersonFromArchive={onCompletePersonFromArchive}
            onAddFromArchive={onAddFromArchive}
            onOpenMairieRequest={(targetPerson, certId) =>
              onOpenMairieRequest(
                targetPerson,
                certId ?? extractCertificateIdFromMedia(personMedia)
              )
            }
            onApplyAiUpdate={onApplyAiUpdate}
            onConfirmAiRelative={onConfirmAiRelative}
            onArchiveExtractedDocument={
              onArchiveExtractedDocument ?? (async () => undefined)
            }
          />
        )}

        {/* ONGLET ENQUÊTE IA (Automatique + Pont Gemini) */}
        {activeTab === 'ai' && (
          <AiInvestigatorPanel
            person={person}
            people={people}
            unions={unions}
            onSelectPerson={onSelectPerson}
            onApplyUpdate={onApplyAiUpdate}
            onConfirmAddRelative={onConfirmAiRelative}
          />
        )}
      </div>

      {/* Pied de fiche minimaliste : masqué puisque Supprimer est dans le menu ... */}
    </aside>
  );
}

interface RelativeCardProps {
  person: Person;
  subtitle?: string;
  accent?: 'sage' | 'gold';
  onClick: () => void;
  onEditUnion?: () => void;
  onUnlink?: () => void;
  unlinkTitle?: string;
}

function RelativeCard({
  person,
  subtitle,
  accent = 'sage',
  onClick,
  onEditUnion,
  onUnlink,
  unlinkTitle = 'Délier ce lien de parenté',
}: RelativeCardProps) {
  return (
    <div className="group flex w-full items-center gap-2 rounded-xl border border-border bg-paper/65 px-3 py-2 transition-colors hover:border-sage/50 hover:bg-sage-soft/35">
      <button
        type="button"
        onClick={onClick}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        {person.avatarUrl ? (
          <img
            src={person.avatarUrl}
            alt=""
            className="h-9 w-9 shrink-0 rounded-full border border-border object-cover"
          />
        ) : (
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-serif text-xs font-semibold ${
              accent === 'gold'
                ? 'border-gold/40 bg-gold-soft text-[#7E6034]'
                : 'border-sage/30 bg-sage-soft text-sage'
            }`}
          >
            {getInitials(person)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate font-serif text-sm font-semibold text-ink">
            {getDisplayName(person, false)}
          </div>
          <div className="truncate text-[11px] text-muted">
            <span className="font-medium text-sage">{formatLifespan(person)}</span>
            {subtitle && <span> · {subtitle}</span>}
          </div>
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-0.5">
        {onEditUnion && (
          <button
            type="button"
            onClick={onEditUnion}
            title="Modifier l'union"
            aria-label="Modifier l'union"
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-card hover:text-sage"
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
        )}
        {onUnlink && (
          <button
            type="button"
            onClick={onUnlink}
            title={unlinkTitle}
            aria-label={unlinkTitle}
            className="rounded-md p-1.5 text-muted/75 transition-colors hover:bg-red-50 hover:text-red-700"
          >
            <Unlink className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
