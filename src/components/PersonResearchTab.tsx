import {
  AlertTriangle,
  Archive,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileText,
  Info,
  Landmark,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AiEdgeError,
  analyzeSuggestionConsistency,
  appendActNotesToBio,
  buildDocumentExtractionPrompt,
  buildFamilyContext,
  invokeAiExtractDocument,
  parseAiInvestigationResponse,
  prepareDocumentForAi,
} from '../services/aiAssistantService';
import {
  MatchIdSearchError,
  buildInseeMediaItem,
  estimateBirthYearRange,
  extractCityAndDept,
  findDuplicatePerson,
  scoreMatchIdResult,
  searchMatchId,
  type MatchIdPerson,
  type MatchIdRelevanceTier,
} from '../services/matchIdService';
import type {
  AiDocumentAttachment,
  AiInvestigationResult,
  AiSuggestion,
} from '../types/aiAssistant';
import type { MediaItem, Person, RelativeKind, Union } from '../types/genealogy';
import {
  FRENCH_DEPARTMENTS,
  buildArchiveSearchLinks,
  detectDepartmentForPerson,
  getDepartmentByCode,
  isAlsaceMoselleGermanPeriod,
} from '../utils/archiveSearchUrls';
import { extractYearFromText, getDisplayName } from '../utils/formatters';
import type { ArchiveAddKind } from './ArchiveSearchPanel';

interface PersonResearchTabProps {
  person: Person;
  people: Person[];
  unions: Union[];
  onSelectPerson: (personId: string) => void;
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
  onArchiveExtractedDocument: (
    targetPerson: Person,
    attachment: AiDocumentAttachment
  ) => Promise<void>;
}

type SearchPreset = 'self' | 'parents' | 'siblings';

const TIER_STYLES: Record<MatchIdRelevanceTier, string> = {
  strong: 'border-sage/35 bg-sage-soft text-sage',
  verify: 'border-gold/40 bg-gold-soft text-[#6D5025]',
  homonym: 'border-border bg-paper text-muted',
};

function cleanToken(val?: string): string {
  if (!val) return '';
  return val.trim().startsWith('[') ? '' : val.trim();
}

export function PersonResearchTab({
  person,
  people,
  unions,
  onSelectPerson,
  onCompletePersonFromArchive,
  onAddFromArchive,
  onOpenMairieRequest,
  onApplyAiUpdate,
  onConfirmAiRelative,
  onArchiveExtractedDocument,
}: PersonResearchTabProps) {
  // ---- Brique A : INSEE / MatchID ----
  const [preset, setPreset] = useState<SearchPreset>('self');
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [birthCity, setBirthCity] = useState('');
  const [birthDept, setBirthDept] = useState('');
  const [yearFrom, setYearFrom] = useState('');
  const [yearTo, setYearTo] = useState('');

  const [inseeLoading, setInseeLoading] = useState(false);
  const [inseeError, setInseeError] = useState<{ message: string; fallbackUrl: string } | null>(null);
  const [inseeResults, setInseeResults] = useState<MatchIdPerson[]>([]);
  const [inseeHasSearched, setInseeHasSearched] = useState(false);
  const [inseeTotal, setInseeTotal] = useState(0);
  const [inseeWebUrl, setInseeWebUrl] = useState('');
  const [openAddMenuId, setOpenAddMenuId] = useState<string | null>(null);
  const [busyRecordId, setBusyRecordId] = useState<string | null>(null);

  // Comparaison diff MatchID
  const [comparingRecord, setComparingRecord] = useState<MatchIdPerson | null>(null);
  const [checkedInseeFields, setCheckedInseeFields] = useState<Record<string, boolean>>({});
  const [applyingInsee, setApplyingInsee] = useState(false);

  const matchIdAbortRef = useRef<AbortController | null>(null);

  // ---- Brique B : Archives départementales ----
  const detectedDeptInfo = useMemo(
    () => detectDepartmentForPerson(person, people, unions),
    [person, people, unions]
  );
  const [selectedDeptCode, setSelectedDeptCode] = useState<string>(
    detectedDeptInfo?.department.code ?? ''
  );

  // ---- Brique C : Extraction IA depuis capture ----
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [showGeminiBridge, setShowGeminiBridge] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [geminiJson, setGeminiJson] = useState('');
  const [aiResult, setAiResult] = useState<AiInvestigationResult | null>(null);
  const [saveScanToArchives, setSaveScanToArchives] = useState(true);
  const [showTranscription, setShowTranscription] = useState(true);
  const [transTab, setTransTab] = useState<'original' | 'translation'>('original');
  const [updateSelections, setUpdateSelections] = useState<Record<string, Record<string, boolean>>>(
    {}
  );
  const [relativeChoices, setRelativeChoices] = useState<Record<string, RelativeKind>>({});
  const [busySuggestionId, setBusySuggestionId] = useState<string | null>(null);
  const [archivingOnly, setArchivingOnly] = useState(false);
  const [archivedSuccess, setArchivedSuccess] = useState(false);

  const yearEstimation = useMemo(
    () => estimateBirthYearRange(person, people, unions),
    [person, people, unions]
  );

  const familyContext = useMemo(
    () => buildFamilyContext(person, people, unions),
    [person, people, unions]
  );

  const geminiPrompt = useMemo(
    () => buildDocumentExtractionPrompt(person, familyContext),
    [person, familyContext]
  );

  const archiveLinks = useMemo(
    () => buildArchiveSearchLinks(person, people, unions),
    [person, people, unions]
  );

  const applySearchPreset = (nextPreset: SearchPreset) => {
    setPreset(nextPreset);
    setComparingRecord(null);
    setOpenAddMenuId(null);
    setInseeError(null);

    const baseLast = cleanToken(person.maidenName || person.lastName);
    const baseFirst = cleanToken(person.firstName);
    const { city, departmentCode } = extractCityAndDept(person.birthPlace);

    if (nextPreset === 'self') {
      setLastName(baseLast);
      setFirstName(baseFirst);
      setBirthCity(city ?? '');
      setBirthDept(departmentCode ?? detectedDeptInfo?.department.code ?? '');
      setYearFrom(yearEstimation.from ? String(yearEstimation.from) : '');
      setYearTo(yearEstimation.to ? String(yearEstimation.to) : '');
    } else if (nextPreset === 'parents') {
      const refYear = person.birthYear ?? yearEstimation.estimatedYear;
      setLastName(baseLast);
      setFirstName('');
      setBirthCity(city ?? '');
      setBirthDept(departmentCode ?? detectedDeptInfo?.department.code ?? '');
      setYearFrom(refYear ? String(refYear - 45) : '');
      setYearTo(refYear ? String(refYear - 18) : '');
    } else {
      const refYear = person.birthYear ?? yearEstimation.estimatedYear;
      setLastName(baseLast);
      setFirstName('');
      setBirthCity(city ?? '');
      setBirthDept(departmentCode ?? detectedDeptInfo?.department.code ?? '');
      setYearFrom(refYear ? String(refYear - 15) : '');
      setYearTo(refYear ? String(refYear + 15) : '');
    }
  };

  // Réinitialise au changement de fiche
  useEffect(() => {
    applySearchPreset('self');
    setInseeResults([]);
    setInseeHasSearched(false);
    setInseeTotal(0);
    setInseeError(null);
    setSelectedDeptCode(detectedDeptInfo?.department.code ?? '');
    setAiResult(null);
    setExtractError(null);
    setCapturedFile(null);
    setPreviewUrl(null);
    setShowGeminiBridge(false);
    setArchivedSuccess(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person.id]);

  // Nettoyage preview URL
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Annule toute requête MatchID en cours au démontage
  useEffect(() => {
    return () => {
      matchIdAbortRef.current?.abort();
    };
  }, []);

  // Écouteur global paste (Cmd+V / Ctrl+V) dès que l'onglet Rechercher est ouvert
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTextField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);
      if (isTextField) return;

      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            acceptCapturedFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewUrl]);

  const acceptCapturedFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setExtractError('Format non pris en charge. Utilisez une image PNG, JPG ou WebP.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCapturedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setExtractError(null);
    setAiResult(null);
    setArchivedSuccess(false);
  };

  // Scoring et tri des résultats MatchID
  const scoredResults = useMemo(() => {
    return inseeResults
      .map((record) => ({
        record,
        relevance: scoreMatchIdResult(record, person, birthDept || undefined),
      }))
      .sort((a, b) => b.relevance.score - a.relevance.score);
  }, [inseeResults, person, birthDept]);

  const effectiveDept = useMemo(
    () => getDepartmentByCode(selectedDeptCode) ?? detectedDeptInfo?.department ?? null,
    [selectedDeptCode, detectedDeptInfo]
  );

  const referenceYear =
    person.birthYear ?? extractYearFromText(person.birthDateText) ?? yearEstimation.estimatedYear;

  const isBornBefore1875 = typeof referenceYear === 'number' && referenceYear < 1875;
  const showGermanPeriodBadge = isAlsaceMoselleGermanPeriod(effectiveDept?.code, referenceYear);

  const handleRunMatchId = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lastName.trim() && !firstName.trim()) {
      setInseeError({
        message: 'Veuillez renseigner au moins un nom ou un prénom.',
        fallbackUrl: 'https://deces.matchid.io/search',
      });
      return;
    }

    matchIdAbortRef.current?.abort();
    const controller = new AbortController();
    matchIdAbortRef.current = controller;

    setInseeLoading(true);
    setInseeError(null);
    setComparingRecord(null);
    setOpenAddMenuId(null);

    try {
      const response = await searchMatchId(
        {
          lastName: lastName.trim() || undefined,
          firstName: firstName.trim() || undefined,
          birthCity: birthCity.trim() || undefined,
          birthDepartment: birthDept.trim() || undefined,
          birthYearFrom: yearFrom.trim() || undefined,
          birthYearTo: yearTo.trim() || undefined,
          fuzzy: true,
          size: 20,
        },
        controller.signal
      );
      setInseeResults(response.persons);
      setInseeTotal(response.total);
      setInseeWebUrl(response.webFallbackUrl);
      setInseeHasSearched(true);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof MatchIdSearchError) {
        setInseeError({ message: err.message, fallbackUrl: err.webFallbackUrl });
      } else {
        setInseeError({
          message: 'Erreur inattendue lors de la recherche INSEE.',
          fallbackUrl: 'https://deces.matchid.io/search',
        });
      }
      setInseeResults([]);
      setInseeHasSearched(true);
    } finally {
      setInseeLoading(false);
    }
  };

  const openInseeComparison = (record: MatchIdPerson) => {
    setComparingRecord(record);
    setOpenAddMenuId(null);
    setCheckedInseeFields({
      middleNames: Boolean(record.middleNames && record.middleNames !== person.middleNames),
      birthDate: Boolean(record.birthDateText && record.birthDateText !== person.birthDateText),
      birthPlace: Boolean(record.birthPlace && record.birthPlace !== person.birthPlace),
      birthCoords:
        typeof record.birthLat === 'number' &&
        typeof record.birthLng === 'number' &&
        (person.birthLat !== record.birthLat || person.birthLng !== record.birthLng),
      deathDate: Boolean(record.deathDateText && record.deathDateText !== person.deathDateText),
      deathPlace: Boolean(record.deathPlace && record.deathPlace !== person.deathPlace),
      status: person.isLiving,
    });
  };

  const handleApplyInsee = async () => {
    if (!comparingRecord) return;
    setApplyingInsee(true);
    try {
      const updated: Person = { ...person };
      if (checkedInseeFields.middleNames && comparingRecord.middleNames) {
        updated.middleNames = comparingRecord.middleNames;
      }
      if (checkedInseeFields.birthDate && comparingRecord.birthDateText) {
        updated.birthDateText = comparingRecord.birthDateText;
        updated.birthYear = comparingRecord.birthYear;
      }
      if (checkedInseeFields.birthPlace && comparingRecord.birthPlace) {
        updated.birthPlace = comparingRecord.birthPlace;
      }
      if (
        checkedInseeFields.birthCoords &&
        typeof comparingRecord.birthLat === 'number' &&
        typeof comparingRecord.birthLng === 'number'
      ) {
        updated.birthLat = comparingRecord.birthLat;
        updated.birthLng = comparingRecord.birthLng;
      }
      if (checkedInseeFields.status) {
        updated.isLiving = false;
      }
      if (checkedInseeFields.deathDate && comparingRecord.deathDateText) {
        updated.isLiving = false;
        updated.deathDateText = comparingRecord.deathDateText;
        updated.deathYear = comparingRecord.deathYear;
      }
      if (checkedInseeFields.deathPlace && comparingRecord.deathPlace) {
        updated.isLiving = false;
        updated.deathPlace = comparingRecord.deathPlace;
      }
      const inseeMedia = buildInseeMediaItem(person.id, comparingRecord);
      await onCompletePersonFromArchive(updated, inseeMedia);
      setComparingRecord(null);
    } finally {
      setApplyingInsee(false);
    }
  };

  const handleAddInseeRelative = async (record: MatchIdPerson, kind: ArchiveAddKind) => {
    setOpenAddMenuId(null);
    setBusyRecordId(record.id);
    try {
      await onAddFromArchive(record, kind, person.id);
    } finally {
      setBusyRecordId(null);
    }
  };

  const hydrateAiSelections = (result: AiInvestigationResult) => {
    const updMap: Record<string, Record<string, boolean>> = {};
    const relMap: Record<string, RelativeKind> = {};
    for (const s of result.suggestions) {
      if (s.kind === 'update_person') {
        const d = s.data;
        updMap[s.id] = {
          birthDate: Boolean(d.birthDateText && d.birthDateText !== person.birthDateText),
          birthPlace: Boolean(d.birthPlace && d.birthPlace !== person.birthPlace),
          deathDate: Boolean(d.deathDateText && d.deathDateText !== person.deathDateText),
          deathPlace: Boolean(d.deathPlace && d.deathPlace !== person.deathPlace),
          occupation: Boolean(d.occupation && d.occupation !== person.occupation),
          actNotes: Boolean(d.address || (d.witnesses && d.witnesses.length > 0)),
        };
      } else {
        relMap[s.id] = s.relationToTarget ?? 'parent';
      }
    }
    setUpdateSelections(updMap);
    setRelativeChoices(relMap);
    setTransTab(result.transcription ? 'original' : result.translation ? 'translation' : 'original');
    setShowTranscription(true);
  };

  const handleRunAiExtraction = async () => {
    if (!capturedFile) return;
    setExtracting(true);
    setExtractError(null);
    try {
      const { imageBase64, mimeType } = await prepareDocumentForAi(capturedFile);
      const res = await invokeAiExtractDocument(person, familyContext, imageBase64, mimeType);
      setAiResult(res);
      hydrateAiSelections(res);
    } catch (err) {
      setExtractError(
        err instanceof Error ? err.message : "Erreur lors de l'analyse IA du document."
      );
      if (err instanceof AiEdgeError && err.shouldSuggestBridge) {
        setShowGeminiBridge(true);
      }
    } finally {
      setExtracting(false);
    }
  };

  const handleLoadGeminiJson = () => {
    setExtractError(null);
    try {
      const parsed = parseAiInvestigationResponse(geminiJson);
      setAiResult(parsed);
      hydrateAiSelections(parsed);
      setShowGeminiBridge(false);
      setGeminiJson('');
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'JSON Gemini invalide.');
    }
  };

  const buildAttachment = (suggestion?: AiSuggestion): AiDocumentAttachment | undefined => {
    if (!capturedFile || !saveScanToArchives) return undefined;
    return {
      file: capturedFile,
      saveToArchives: true,
      title: aiResult?.documentTitle || suggestion?.sourceTitle || `Archive — ${getDisplayName(person, false)}`,
      category: aiResult?.documentCategory || 'document',
      dateText: aiResult?.documentDateText,
      eventYear: aiResult?.documentEventYear,
      place: aiResult?.documentPlace,
      archiveRef: aiResult?.documentRef || suggestion?.sourceRef,
      summary: aiResult?.summary,
      transcription: aiResult?.transcription,
      translation: aiResult?.translation,
    };
  };

  const handleApplySuggestionUpdate = async (suggestion: AiSuggestion) => {
    const sel = updateSelections[suggestion.id] ?? {};
    const d = suggestion.data;
    const updated: Person = { ...person };

    if (sel.birthDate && d.birthDateText) {
      updated.birthDateText = d.birthDateText;
      if (d.birthYear) updated.birthYear = d.birthYear;
    }
    if (sel.birthPlace && d.birthPlace) {
      updated.birthPlace = d.birthPlace;
    }
    if (sel.deathDate && d.deathDateText) {
      updated.deathDateText = d.deathDateText;
      if (d.deathYear) updated.deathYear = d.deathYear;
      updated.isLiving = false;
    }
    if (sel.deathPlace && d.deathPlace) {
      updated.deathPlace = d.deathPlace;
      updated.isLiving = false;
    }
    if (sel.occupation && d.occupation) {
      updated.occupation = d.occupation;
    }
    if (sel.actNotes && (d.address || (d.witnesses && d.witnesses.length > 0))) {
      updated.bio = appendActNotesToBio(person.bio, {
        dateLabel: aiResult?.documentDateText ?? (aiResult?.documentEventYear ? String(aiResult.documentEventYear) : undefined),
        address: d.address,
        witnesses: d.witnesses,
      });
    }

    setBusySuggestionId(suggestion.id);
    try {
      await onApplyAiUpdate(person, updated, suggestion, buildAttachment(suggestion));
      setAiResult((prev) =>
        prev
          ? {
              ...prev,
              suggestions: prev.suggestions.map((s) =>
                s.id === suggestion.id ? { ...s, status: 'accepted' } : s
              ),
            }
          : prev
      );
      if (capturedFile && saveScanToArchives) setArchivedSuccess(true);
    } finally {
      setBusySuggestionId(null);
    }
  };

  const handleAddExtractedRelative = async (suggestion: AiSuggestion) => {
    const relation = relativeChoices[suggestion.id] ?? suggestion.relationToTarget ?? 'parent';
    const d = suggestion.data;
    const personData: Omit<Person, 'id'> = {
      firstName: d.firstName || 'Inconnu',
      middleNames: d.middleNames,
      lastName: d.lastName || person.lastName,
      maidenName: d.maidenName,
      gender: d.gender ?? 'U',
      birthDateText: d.birthDateText,
      birthYear: d.birthYear,
      birthPlace: d.birthPlace,
      deathDateText: d.deathDateText,
      deathYear: d.deathYear,
      deathPlace: d.deathPlace,
      isLiving: d.isLiving ?? false,
      occupation: d.occupation,
      bio:
        d.address || (d.witnesses && d.witnesses.length > 0)
          ? appendActNotesToBio(d.bio, {
              dateLabel: aiResult?.documentDateText,
              address: d.address,
              witnesses: d.witnesses,
            })
          : d.bio,
    };

    setBusySuggestionId(suggestion.id);
    try {
      await onConfirmAiRelative(
        person.id,
        relation,
        personData,
        suggestion,
        buildAttachment(suggestion)
      );
      setAiResult((prev) =>
        prev
          ? {
              ...prev,
              suggestions: prev.suggestions.map((s) =>
                s.id === suggestion.id ? { ...s, status: 'accepted' } : s
              ),
            }
          : prev
      );
      if (capturedFile && saveScanToArchives) setArchivedSuccess(true);
    } finally {
      setBusySuggestionId(null);
    }
  };

  const handleArchiveDocumentOnly = async () => {
    if (!capturedFile || archivingOnly) return;
    setArchivingOnly(true);
    try {
      await onArchiveExtractedDocument(person, {
        file: capturedFile,
        saveToArchives: true,
        title: aiResult?.documentTitle || `Archive — ${getDisplayName(person, false)}`,
        category: aiResult?.documentCategory || 'document',
        dateText: aiResult?.documentDateText,
        eventYear: aiResult?.documentEventYear,
        place: aiResult?.documentPlace,
        archiveRef: aiResult?.documentRef,
        summary: aiResult?.summary,
        transcription: aiResult?.transcription,
        translation: aiResult?.translation,
      });
      setArchivedSuccess(true);
    } finally {
      setArchivingOnly(false);
    }
  };

  const pendingSuggestions = aiResult?.suggestions.filter((s) => s.status !== 'dismissed') ?? [];

  return (
    <div className="space-y-6 pb-4">
      {/* =================================================================
          BRIQUE A — Recherche automatique INSEE / MatchID
         ================================================================= */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
            1 · Index INSEE / MatchID
          </h3>
          <div className="flex items-center gap-1 rounded-full border border-border bg-paper p-0.5">
            {(
              [
                { id: 'self', label: 'Fiche' },
                { id: 'parents', label: 'Parents' },
                { id: 'siblings', label: 'Fratrie' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => applySearchPreset(opt.id)}
                className={`h-6 rounded-full px-2 text-[10.5px] font-medium transition-colors ${
                  preset === opt.id ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {isBornBefore1875 && (
          <div className="flex items-start gap-2 rounded-xl border border-gold/40 bg-gold-soft/45 px-3 py-2 text-[11px] leading-relaxed text-[#6D5025]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Né avant 1875 : peu de chances de figurer dans le fichier INSEE (décès depuis 1970).
              Utilisez plutôt les archives ci-dessous.
            </span>
          </div>
        )}

        <form
          onSubmit={(e) => void handleRunMatchId(e)}
          className="space-y-2.5 rounded-xl border border-border bg-paper/70 p-3"
        >
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Nom"
              className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
            />
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Prénom (opt.)"
              className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-[1fr_56px_64px_64px] gap-1.5">
            <input
              type="text"
              value={birthCity}
              onChange={(e) => setBirthCity(e.target.value)}
              placeholder="Ville"
              className="h-8 rounded-lg border border-border bg-card px-2 text-xs text-ink focus:border-sage focus:outline-none"
            />
            <input
              type="text"
              value={birthDept}
              onChange={(e) => setBirthDept(e.target.value)}
              placeholder="Dépt"
              className="h-8 rounded-lg border border-border bg-card px-2 text-xs text-ink focus:border-sage focus:outline-none"
            />
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={yearFrom}
              onChange={(e) => setYearFrom(e.target.value.replace(/\D/g, ''))}
              placeholder="De"
              className="h-8 rounded-lg border border-border bg-card px-2 text-xs text-ink focus:border-sage focus:outline-none"
            />
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={yearTo}
              onChange={(e) => setYearTo(e.target.value.replace(/\D/g, ''))}
              placeholder="À"
              className="h-8 rounded-lg border border-border bg-card px-2 text-xs text-ink focus:border-sage focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={inseeLoading}
            className="inline-flex h-8.5 w-full items-center justify-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-semibold text-paper transition-colors hover:bg-sage-dark disabled:opacity-55"
          >
            {inseeLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            {inseeLoading ? 'Recherche INSEE (file 1 req/s)…' : 'Rechercher dans MatchID'}
          </button>
        </form>

        {inseeError && (
          <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-red-900">
            <p>{inseeError.message}</p>
            <a
              href={inseeError.fallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-red-800 underline"
            >
              Ouvrir sur deces.matchid.io <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}

        {/* Comparaison diff Actuel -> MatchID */}
        {comparingRecord && (
          <div className="space-y-2.5 rounded-xl border-2 border-sage/45 bg-card p-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="font-serif text-sm font-semibold text-ink">
                Comparer &amp; Appliquer
              </p>
              <button
                type="button"
                onClick={() => setComparingRecord(null)}
                className="text-[11px] text-muted hover:text-ink"
              >
                Annuler
              </button>
            </div>
            <div className="divide-y divide-border/70 rounded-lg border border-border bg-paper/60 text-[11px]">
              {[
                { key: 'birthDate', label: 'Naissance', cur: person.birthDateText || (person.birthYear ? String(person.birthYear) : '—'), next: comparingRecord.birthDateText || '—' },
                { key: 'birthPlace', label: 'Lieu naiss.', cur: person.birthPlace || '—', next: comparingRecord.birthPlace || '—' },
                { key: 'deathDate', label: 'Décès', cur: person.deathDateText || (person.deathYear ? String(person.deathYear) : '—'), next: comparingRecord.deathDateText || '—' },
                { key: 'deathPlace', label: 'Lieu décès', cur: person.deathPlace || '—', next: comparingRecord.deathPlace || '—' },
                { key: 'status', label: 'Statut', cur: person.isLiving ? 'En vie' : 'Décédé·e', next: 'Décédé·e' },
              ].map((row) => {
                const disabled = row.next === '—';
                return (
                  <label
                    key={row.key}
                    className={`flex items-start gap-2 px-2.5 py-1.5 ${
                      disabled ? 'opacity-40' : 'cursor-pointer hover:bg-card'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={Boolean(checkedInseeFields[row.key]) && !disabled}
                      onChange={(e) =>
                        setCheckedInseeFields((prev) => ({
                          ...prev,
                          [row.key]: e.target.checked,
                        }))
                      }
                      className="mt-0.5 accent-sage"
                    />
                    <div className="min-w-0 flex-1 grid grid-cols-2 gap-1.5">
                      <span className="truncate text-muted">
                        {row.label} : {row.cur}
                      </span>
                      <span className="truncate font-medium text-ink">{row.next}</span>
                    </div>
                  </label>
                );
              })}
            </div>
            <button
              type="button"
              disabled={applyingInsee}
              onClick={() => void handleApplyInsee()}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-sage text-xs font-semibold text-paper hover:bg-sage-dark disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {applyingInsee ? 'Application…' : 'Appliquer & archiver la source INSEE'}
            </button>
          </div>
        )}

        {/* Résultats scorés */}
        {inseeHasSearched && !inseeLoading && !inseeError && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-muted">
              <span>
                <strong className="text-ink">{inseeTotal}</strong> résultat
                {inseeTotal > 1 ? 's' : ''}
              </span>
              {inseeWebUrl && (
                <a
                  href={inseeWebUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sage hover:underline"
                >
                  MatchID <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            {scoredResults.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border-strong bg-paper/50 px-3 py-4 text-center text-[11.5px] text-muted">
                Aucun décès trouvé pour ces critères.
              </p>
            ) : (
              <div className="space-y-2">
                {scoredResults.map(({ record, relevance }) => {
                  const fullName = [record.firstName, record.middleNames, record.lastName]
                    .filter(Boolean)
                    .join(' ');
                  const dup = findDuplicatePerson(record, people);
                  const isBusy = busyRecordId === record.id;

                  return (
                    <article
                      key={record.id}
                      className="rounded-xl border border-border bg-card p-3 space-y-2 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-serif text-[14.5px] font-semibold leading-tight text-ink">
                            {fullName}{' '}
                            <span className="font-sans text-[10px] font-normal text-muted">
                              ({record.gender})
                            </span>
                          </h4>
                          <p className="mt-0.5 text-[11px] font-medium text-sage">
                            {record.birthDateText || record.birthYear || '?'} →{' '}
                            {record.deathDateText || record.deathYear || '?'}
                            {typeof record.age === 'number' && ` · ${record.age} ans`}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[9.5px] font-medium ${TIER_STYLES[relevance.tier]}`}
                        >
                          {relevance.label}
                        </span>
                      </div>

                      <div className="text-[11px] text-muted space-y-0.5">
                        <p>
                          {record.birthPlace || '—'} → {record.deathPlace || '—'}
                        </p>
                        {record.certificateId && (
                          <p className="font-medium text-[#7E6034]">
                            Acte INSEE n° {record.certificateId}
                          </p>
                        )}
                      </div>

                      {dup && dup.id !== person.id && (
                        <button
                          type="button"
                          onClick={() => onSelectPerson(dup.id)}
                          className="text-[10.5px] font-medium text-[#6D5025] underline"
                        >
                          Doublon possible : {getDisplayName(dup, false)}
                        </button>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => openInseeComparison(record)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-sage/35 bg-sage-soft/55 px-2.5 text-[11px] font-medium text-sage hover:bg-sage hover:text-paper"
                        >
                          <UserCheck className="h-3 w-3" />
                          Comparer &amp; Appliquer
                        </button>

                        <div className="relative">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setOpenAddMenuId((prev) => (prev === record.id ? null : record.id))
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-ink px-2.5 text-[11px] font-medium text-paper hover:bg-sage disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Plus className="h-3 w-3" />
                            )}
                            Ajouter comme proche
                            <ChevronDown className="h-3 w-3" />
                          </button>

                          {openAddMenuId === record.id && (
                            <div className="absolute left-0 top-[calc(100%+4px)] z-30 w-44 overflow-hidden rounded-xl border border-border bg-card py-1 shadow-[var(--shadow-panel)]">
                              {(
                                [
                                  { kind: 'parent', label: 'Parent' },
                                  { kind: 'child', label: 'Enfant' },
                                  { kind: 'sibling', label: 'Frère ou Sœur' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.kind}
                                  type="button"
                                  onClick={() => void handleAddInseeRelative(record, opt.kind)}
                                  className="flex w-full px-3 py-1.5 text-left text-xs text-ink hover:bg-sage-soft/60 hover:text-sage"
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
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
      </section>

      {/* =================================================================
          BRIQUE B — Archives départementales & Liens pré-remplis
         ================================================================= */}
      <section className="space-y-2.5 border-t border-border pt-5">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
          2 · Portails &amp; Archives en ligne
        </h3>

        {/* Bouton mis en valeur Archives départementales + sélecteur 101 dépts */}
        <div className="rounded-xl border border-gold/40 bg-gold-soft/35 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#6D5025]">
              <Landmark className="h-3.5 w-3.5" />
              Archives départementales
            </span>
            <select
              aria-label="Choisir un département"
              value={effectiveDept?.code ?? ''}
              onChange={(e) => setSelectedDeptCode(e.target.value)}
              className="h-7 max-w-[165px] rounded-lg border border-gold/35 bg-card px-2 text-[11px] text-ink focus:border-gold focus:outline-none"
            >
              <option value="">Choisir…</option>
              {FRENCH_DEPARTMENTS.map((dept) => (
                <option key={dept.code} value={dept.code}>
                  {dept.code} — {dept.name}
                </option>
              ))}
            </select>
          </div>

          {effectiveDept && (
            <a
              href={effectiveDept.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-between rounded-lg bg-ink px-3 py-2 text-xs font-medium text-paper transition-colors hover:bg-sage"
            >
              <span className="truncate">
                Archives départementales : {effectiveDept.name} ({effectiveDept.code})
              </span>
              <ExternalLink className="ml-2 h-3.5 w-3.5 shrink-0" />
            </a>
          )}

          {showGermanPeriodBadge && (
            <p className="rounded-lg border border-gold/45 bg-card/85 px-2.5 py-1.5 text-[11px] text-[#6D5025]">
              Période allemande (1871–1918) : actes en allemand
            </p>
          )}
        </div>

        {/* Grille compacte de liens pré-remplis */}
        <div className="grid grid-cols-2 gap-1.5">
          {archiveLinks.map((link) => (
            <a
              key={link.id}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-start justify-between gap-2 rounded-xl border border-border bg-paper/70 px-3 py-2 transition-colors hover:border-sage/45 hover:bg-sage-soft/40"
            >
              <div className="min-w-0">
                <p className="truncate text-[11.5px] font-medium text-ink group-hover:text-sage">
                  {link.label}
                </p>
                <p className="truncate text-[10px] text-muted">{link.subtitle}</p>
              </div>
              <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-muted group-hover:text-sage" />
            </a>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onOpenMairieRequest(person)}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted hover:text-sage hover:underline"
        >
          <FileText className="h-3.5 w-3.5" />
          Demander la copie intégrale en mairie (lettre prête à copier)
        </button>
      </section>

      {/* =================================================================
          BRIQUE C — Extraction IA depuis une capture d'acte
         ================================================================= */}
      <section className="space-y-3 border-t border-border pt-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
            3 · Lire une capture d&apos;acte (IA)
          </h3>
          <button
            type="button"
            onClick={() => setShowGeminiBridge((prev) => !prev)}
            className="text-[11px] font-medium text-[#7E6034] hover:underline"
          >
            Pont Gemini
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) acceptCapturedFile(file);
            e.target.value = '';
          }}
        />

        {/* Zone Drop / File / Cmd+V */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) acceptCapturedFile(file);
          }}
          className={`rounded-xl border border-dashed p-3 text-center transition-colors ${
            isDragging
              ? 'border-sage bg-sage-soft/50'
              : 'border-border-strong bg-paper/65'
          }`}
        >
          {previewUrl && capturedFile ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-3 text-left">
                <img
                  src={previewUrl}
                  alt="Aperçu de la capture"
                  className="h-14 w-14 shrink-0 rounded-lg border border-border object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-ink">{capturedFile.name}</p>
                  <p className="text-[10.5px] text-muted">
                    Prêt pour l&apos;analyse et l&apos;archivage
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (previewUrl) URL.revokeObjectURL(previewUrl);
                    setCapturedFile(null);
                    setPreviewUrl(null);
                    setAiResult(null);
                    setArchivedSuccess(false);
                  }}
                  aria-label="Retirer la capture"
                  className="rounded-full p-1 text-muted hover:bg-card hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                disabled={extracting}
                onClick={() => void handleRunAiExtraction()}
                className="inline-flex h-8.5 w-full items-center justify-center gap-1.5 rounded-lg bg-ink px-3 text-xs font-medium text-paper hover:bg-sage disabled:opacity-55"
              >
                {extracting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-gold-soft" />
                )}
                {extracting ? 'Analyse paléographique…' : 'Transcrire & Extraire (IA)'}
              </button>
            </div>
          ) : (
            <div className="py-2 space-y-2">
              <ClipboardPaste className="mx-auto h-5 w-5 text-muted" />
              <p className="text-[11.5px] text-ink">
                Collez une capture avec <strong>⌘V</strong> / <strong>Ctrl+V</strong>
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[11px] font-medium text-ink hover:bg-paper"
              >
                <Upload className="h-3 w-3 text-muted" />
                Choisir ou déposer une image
              </button>
            </div>
          )}
        </div>

        {/* Option d'archivage automatique */}
        {capturedFile && (
          <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-ink">
            <input
              type="checkbox"
              checked={saveScanToArchives}
              onChange={(e) => setSaveScanToArchives(e.target.checked)}
              className="accent-sage"
            />
            Enregistrer aussi ce scan dans mes Archives
          </label>
        )}

        {/* Fallback Pont Gemini */}
        {showGeminiBridge && (
          <div className="space-y-2 rounded-xl border border-gold/40 bg-gold-soft/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#6D5025]">
                Pont Gemini (sans clé API)
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(geminiPrompt);
                    setCopiedPrompt(true);
                    window.setTimeout(() => setCopiedPrompt(false), 2000);
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex h-6 items-center gap-1 rounded-full border border-gold/45 bg-card px-2.5 text-[10.5px] font-medium text-[#6D5025]"
              >
                {copiedPrompt ? <Check className="h-3 w-3 text-sage" /> : <Copy className="h-3 w-3" />}
                {copiedPrompt ? 'Copié' : 'Copier prompt'}
              </button>
            </div>
            <textarea
              rows={3}
              value={geminiJson}
              onChange={(e) => setGeminiJson(e.target.value)}
              placeholder="Collez ici la réponse JSON de Gemini…"
              className="w-full rounded-lg border border-gold/35 bg-card px-2.5 py-1.5 font-mono text-[10.5px] text-ink focus:border-gold focus:outline-none"
            />
            <button
              type="button"
              onClick={handleLoadGeminiJson}
              className="h-7 w-full rounded-lg bg-[#6D5025] text-[11px] font-medium text-paper"
            >
              Charger les données extraites
            </button>
          </div>
        )}

        {extractError && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900">
            {extractError}
          </p>
        )}

        {/* Écran de validation des données extraites */}
        {aiResult && (
          <div className="space-y-3 rounded-xl border border-border bg-card p-3.5 shadow-2xs">
            <p className="text-xs leading-relaxed text-ink">{aiResult.summary}</p>

            {/* 1. Transcription & Traduction */}
            {(aiResult.transcription || aiResult.translation) && (
              <div className="overflow-hidden rounded-lg border border-border bg-paper/60">
                <button
                  type="button"
                  onClick={() => setShowTranscription((prev) => !prev)}
                  className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-semibold text-ink"
                >
                  <span>Transcription &amp; Traduction</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-muted transition-transform ${
                      showTranscription ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {showTranscription && (
                  <div className="border-t border-border px-3 py-2 space-y-2">
                    {aiResult.transcription && aiResult.translation && (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setTransTab('original')}
                          className={`h-6 rounded-full px-2.5 text-[10.5px] font-medium ${
                            transTab === 'original' ? 'bg-ink text-paper' : 'text-muted'
                          }`}
                        >
                          Original
                        </button>
                        <button
                          type="button"
                          onClick={() => setTransTab('translation')}
                          className={`h-6 rounded-full px-2.5 text-[10.5px] font-medium ${
                            transTab === 'translation' ? 'bg-ink text-paper' : 'text-muted'
                          }`}
                        >
                          Traduction française
                        </button>
                      </div>
                    )}
                    <p className="max-h-40 overflow-y-auto whitespace-pre-wrap font-serif text-[12px] leading-relaxed text-ink/90">
                      {transTab === 'translation' && aiResult.translation
                        ? aiResult.translation
                        : aiResult.transcription || aiResult.translation}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Bouton Archiver ce document seul */}
            {capturedFile && !archivedSuccess && (
              <button
                type="button"
                disabled={archivingOnly}
                onClick={() => void handleArchiveDocumentOnly()}
                className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-gold/45 bg-gold-soft/55 px-3 text-[11.5px] font-medium text-[#6D5025] hover:bg-gold-soft disabled:opacity-50"
              >
                {archivingOnly ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
                Archiver ce scan dans mes Archives
              </button>
            )}
            {archivedSuccess && (
              <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sage">
                <Check className="h-3.5 w-3.5" />
                Scan enregistré dans vos Archives.
              </p>
            )}

            {/* 2 & 3. Suggestions update_person & add_relative */}
            {pendingSuggestions.map((s) => {
              const consistency = analyzeSuggestionConsistency(s, person, people);
              const isBusy = busySuggestionId === s.id;

              if (s.status === 'accepted') {
                return (
                  <div
                    key={s.id}
                    className="flex items-center gap-2 rounded-lg border border-sage/30 bg-sage-soft/50 px-3 py-2 text-[11px] text-sage"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Appliqué : {s.sourceTitle || (s.kind === 'update_person' ? 'Fiche mise à jour' : 'Proche ajouté')}
                  </div>
                );
              }

              if (s.kind === 'update_person') {
                const d = s.data;
                const sel = updateSelections[s.id] ?? {};
                const actNotesPreview = [
                  d.address ? `Adresse : ${d.address}` : null,
                  d.witnesses?.length ? `Témoins : ${d.witnesses.join(', ')}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ');

                const diffRows = [
                  { key: 'birthDate', label: 'Naissance', cur: person.birthDateText || '—', next: d.birthDateText || '' },
                  { key: 'birthPlace', label: 'Lieu naiss.', cur: person.birthPlace || '—', next: d.birthPlace || '' },
                  { key: 'deathDate', label: 'Décès', cur: person.deathDateText || '—', next: d.deathDateText || '' },
                  { key: 'deathPlace', label: 'Lieu décès', cur: person.deathPlace || '—', next: d.deathPlace || '' },
                  { key: 'occupation', label: 'Profession', cur: person.occupation || '—', next: d.occupation || '' },
                  { key: 'actNotes', label: 'Notes (bio)', cur: 'Ajout daté', next: actNotesPreview },
                ].filter((row) => Boolean(row.next));

                return (
                  <div
                    key={s.id}
                    className="space-y-2 rounded-lg border border-sage/35 bg-paper/70 p-2.5"
                  >
                    <p className="text-[11px] font-semibold text-sage">
                      Mise à jour de {person.firstName}
                    </p>
                    <div className="space-y-1">
                      {diffRows.map((row) => (
                        <label
                          key={row.key}
                          className="flex cursor-pointer items-start gap-2 text-[11px]"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(sel[row.key])}
                            onChange={(e) =>
                              setUpdateSelections((prev) => ({
                                ...prev,
                                [s.id]: { ...prev[s.id], [row.key]: e.target.checked },
                              }))
                            }
                            className="mt-0.5 accent-sage"
                          />
                          <span className="min-w-0 flex-1 text-ink">
                            <span className="text-muted">{row.label} :</span> {row.next}
                          </span>
                        </label>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleApplySuggestionUpdate(s)}
                      className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-sage text-[11.5px] font-semibold text-paper hover:bg-sage-dark disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Appliquer à la fiche
                    </button>
                  </div>
                );
              }

              const relValue = relativeChoices[s.id] ?? s.relationToTarget ?? 'parent';
              return (
                <div
                  key={s.id}
                  className="space-y-2 rounded-lg border border-border bg-paper/70 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-serif text-[13.5px] font-semibold text-ink">
                      {s.data.firstName || 'Inconnu'} {s.data.lastName || ''}
                    </span>
                    <select
                      value={relValue}
                      onChange={(e) =>
                        setRelativeChoices((prev) => ({
                          ...prev,
                          [s.id]: e.target.value as RelativeKind,
                        }))
                      }
                      className="h-6 rounded-md border border-border bg-card px-1.5 text-[10.5px] text-ink"
                    >
                      <option value="parent">Parent</option>
                      <option value="spouse">Conjoint</option>
                      <option value="child">Enfant</option>
                      <option value="sibling">Frère / Sœur</option>
                    </select>
                  </div>
                  <p className="text-[11px] text-muted">{s.reasoning}</p>
                  {consistency.duplicate && (
                    <p className="inline-flex items-center gap-1 text-[10.5px] text-[#6D5025]">
                      <AlertTriangle className="h-3 w-3" />
                      Doublon potentiel : {getDisplayName(consistency.duplicate, false)}
                    </p>
                  )}
                  {consistency.warnings.map((w, i) => (
                    <p key={i} className="text-[10.5px] text-amber-800">
                      {w}
                    </p>
                  ))}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleAddExtractedRelative(s)}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-ink text-[11.5px] font-medium text-paper hover:bg-sage disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Confirmer &amp; Ajouter à l&apos;arbre
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
