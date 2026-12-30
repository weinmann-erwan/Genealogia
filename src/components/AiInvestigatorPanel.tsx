import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Plus,
  ScrollText,
  Sparkles,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  AiEdgeError,
  analyzeSuggestionConsistency,
  buildDocumentExtractionPrompt,
  buildFamilyContext,
  buildWebInvestigationPrompt,
  invokeAiExtractDocument,
  invokeAiInvestigate,
  parseAiInvestigationResponse,
  prepareDocumentForAi,
} from '../services/aiAssistantService';
import type {
  AiConfidence,
  AiDocumentAttachment,
  AiInvestigationResult,
  AiSuggestedPersonData,
  AiSuggestion,
} from '../types/aiAssistant';
import type { Gender, Person, RelativeKind, Union } from '../types/genealogy';
import { extractYearFromText, getDisplayName } from '../utils/formatters';

type AiMode = 'auto' | 'bridge';

interface AiInvestigatorPanelProps {
  person: Person;
  people: Person[];
  unions: Union[];
  onSelectPerson: (personId: string) => void;
  onApplyUpdate: (
    targetPerson: Person,
    updatedPerson: Person,
    suggestion: AiSuggestion,
    attachment?: AiDocumentAttachment
  ) => Promise<void>;
  onConfirmAddRelative: (
    sourcePersonId: string,
    relation: RelativeKind,
    personData: Omit<Person, 'id'>,
    suggestion: AiSuggestion,
    attachment?: AiDocumentAttachment
  ) => Promise<void>;
}

const CONFIDENCE_STYLES: Record<AiConfidence, { label: string; className: string }> = {
  high: {
    label: 'Haute',
    className: 'bg-sage-soft text-sage border-sage/30',
  },
  medium: {
    label: 'Moyenne — à vérifier',
    className: 'bg-gold-soft text-[#7E6034] border-gold/40',
  },
  low: {
    label: 'Hypothèse',
    className: 'bg-[#EEECE6] text-muted border-border-strong',
  },
};

const RELATION_LABELS: Record<RelativeKind, string> = {
  parent: 'Parent',
  spouse: 'Conjoint·e',
  child: 'Enfant',
  sibling: 'Frère / Sœur',
};

const DIFF_FIELD_DEFS: Array<{
  key: keyof AiSuggestedPersonData & keyof Person;
  label: string;
}> = [
  { key: 'firstName', label: 'Prénom' },
  { key: 'middleNames', label: 'Prénoms secondaires' },
  { key: 'lastName', label: 'Nom' },
  { key: 'maidenName', label: 'Nom de naissance' },
  { key: 'gender', label: 'Genre' },
  { key: 'birthDateText', label: 'Date de naissance' },
  { key: 'birthYear', label: 'Année de naissance' },
  { key: 'birthPlace', label: 'Lieu de naissance' },
  { key: 'deathDateText', label: 'Date de décès' },
  { key: 'deathYear', label: 'Année de décès' },
  { key: 'deathPlace', label: 'Lieu de décès' },
  { key: 'isLiving', label: 'Statut' },
  { key: 'occupation', label: 'Profession' },
  { key: 'bio', label: 'Biographie' },
];

function formatValue(key: keyof AiSuggestedPersonData, value: unknown): string {
  if (value === undefined || value === null || value === '') return '—';
  if (key === 'isLiving') return value ? 'En vie' : 'Décédé·e';
  return String(value);
}

export function AiInvestigatorPanel({
  person,
  people,
  unions,
  onSelectPerson,
  onApplyUpdate,
  onConfirmAddRelative,
}: AiInvestigatorPanelProps) {
  const [mode, setMode] = useState<AiMode>('auto');
  const [loadingLabel, setLoadingLabel] = useState<string | null>(null);
  const [edgeNotice, setEdgeNotice] = useState<{
    message: string;
    suggestBridge: boolean;
  } | null>(null);

  // Pièce jointe (glisser-déposer, sélecteur, ou Ctrl+V / Cmd+V)
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Mode Pont Gemini
  const [copiedKey, setCopiedKey] = useState<'web' | 'doc' | 'trans' | null>(null);
  const [bridgeJsonInput, setBridgeJsonInput] = useState('');
  const [bridgeError, setBridgeError] = useState<string | null>(null);

  // Résultat commun aux 2 modes
  const [result, setResult] = useState<AiInvestigationResult | null>(null);
  const [attachedFileForSave, setAttachedFileForSave] = useState<File | null>(null);
  const [showTranscription, setShowTranscription] = useState(true);

  // Réinitialise l'état si on change de fiche
  useEffect(() => {
    setResult(null);
    setEdgeNotice(null);
    setLoadingLabel(null);
    setBridgeJsonInput('');
    setBridgeError(null);
    setPendingFile(null);
    setFilePreviewUrl(null);
    setAttachedFileForSave(null);
  }, [person.id]);

  useEffect(() => {
    if (!filePreviewUrl) return;
    return () => {
      URL.revokeObjectURL(filePreviewUrl);
    };
  }, [filePreviewUrl]);

  const familyContext = useMemo(
    () => buildFamilyContext(person, people, unions),
    [person, people, unions]
  );

  const handleSetDocumentFile = (file: File) => {
    const allowed =
      file.type.startsWith('image/') || file.type === 'application/pdf';
    if (!allowed) {
      setEdgeNotice({
        message: 'Format non pris en charge. Utilisez PNG, JPG, WebP ou PDF.',
        suggestBridge: false,
      });
      return;
    }
    if (filePreviewUrl) {
      URL.revokeObjectURL(filePreviewUrl);
    }
    setPendingFile(file);
    setFilePreviewUrl(file.type.startsWith('image/') ? URL.createObjectURL(file) : null);
    setEdgeNotice(null);
  };

  const handlePasteInDropzone = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          event.preventDefault();
          const ext = blob.type.split('/')[1] || 'png';
          const file = new File([blob], `capture-acte-${Date.now()}.${ext}`, {
            type: blob.type,
          });
          handleSetDocumentFile(file);
          return;
        }
      }
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) handleSetDocumentFile(file);
  };

  const handleRunWebInvestigation = async () => {
    setLoadingLabel('Recherche dans les archives publiques et vérification des cohérences...');
    setEdgeNotice(null);
    setAttachedFileForSave(null);
    try {
      const res = await invokeAiInvestigate(person, familyContext);
      setResult(res);
    } catch (err) {
      if (err instanceof AiEdgeError) {
        setEdgeNotice({
          message: err.message,
          suggestBridge: err.shouldSuggestBridge,
        });
      } else {
        setEdgeNotice({
          message: err instanceof Error ? err.message : 'Erreur lors de la recherche IA.',
          suggestBridge: true,
        });
      }
    } finally {
      setLoadingLabel(null);
    }
  };

  const handleAnalyzeDocument = async () => {
    if (!pendingFile) return;
    setLoadingLabel("Lecture paléographique de l'acte et extraction des pistes...");
    setEdgeNotice(null);
    try {
      const { imageBase64, mimeType } = await prepareDocumentForAi(pendingFile);
      const res = await invokeAiExtractDocument(person, familyContext, imageBase64, mimeType);
      setResult(res);
      setAttachedFileForSave(pendingFile);
      setShowTranscription(true);
    } catch (err) {
      if (err instanceof AiEdgeError) {
        setEdgeNotice({
          message: err.message,
          suggestBridge: err.shouldSuggestBridge,
        });
      } else {
        setEdgeNotice({
          message: err instanceof Error ? err.message : "Erreur lors de l'analyse du document.",
          suggestBridge: true,
        });
      }
    } finally {
      setLoadingLabel(null);
    }
  };

  const copyText = async (text: string, key: 'web' | 'doc' | 'trans') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2400);
    } catch {
      // Clipboard indisponible
    }
  };

  const handleLoadBridgeJson = () => {
    setBridgeError(null);
    try {
      const parsed = parseAiInvestigationResponse(bridgeJsonInput);
      setResult(parsed);
      setAttachedFileForSave(pendingFile);
      setShowTranscription(Boolean(parsed.transcription));
    } catch (err) {
      setBridgeError(err instanceof Error ? err.message : 'JSON invalide.');
    }
  };

  const updateSuggestionStatus = (id: string, status: AiSuggestion['status']) => {
    setResult((prev) =>
      prev
        ? {
            ...prev,
            suggestions: prev.suggestions.map((s) => (s.id === id ? { ...s, status } : s)),
          }
        : prev
    );
  };

  const activeSuggestions = result?.suggestions.filter((s) => s.status !== 'dismissed') ?? [];
  const pendingCount = result?.suggestions.filter((s) => s.status === 'pending').length ?? 0;

  return (
    <div className="space-y-4">
      {/* Basculeur 2 modes */}
      <div
        role="tablist"
        aria-label="Mode d'enquête IA"
        className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-paper p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'auto'}
          onClick={() => setMode('auto')}
          className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-medium transition-colors ${
            mode === 'auto' ? 'bg-card text-sage shadow-xs' : 'text-muted hover:text-ink'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Automatique</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'bridge'}
          onClick={() => setMode('bridge')}
          className={`flex h-8 items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-medium transition-colors ${
            mode === 'bridge' ? 'bg-card text-sage shadow-xs' : 'text-muted hover:text-ink'
          }`}
        >
          <ClipboardPaste className="h-3.5 w-3.5" />
          <span>Pont Gemini</span>
        </button>
      </div>

      {/* MODE A : Automatique via Edge Function Supabase */}
      {mode === 'auto' && (
        <div className="space-y-3">
          <button
            type="button"
            disabled={Boolean(loadingLabel)}
            onClick={() => void handleRunWebInvestigation()}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-sage px-4 text-xs font-semibold text-paper shadow-xs transition-colors hover:bg-sage-dark disabled:opacity-55"
          >
            {loadingLabel ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Globe className="h-4 w-4" />
            )}
            <span>Lancer l'enquête web automatique</span>
          </button>

          <p className="text-[11px] leading-relaxed text-muted">
            Le contexte familial connu ({familyContext.length} proche
            {familyContext.length > 1 ? 's' : ''}) est transmis pour éliminer les homonymes.
          </p>

          {/* Zone glisser-déposer / collage Ctrl+V */}
          <div
            tabIndex={0}
            onPaste={handlePasteInDropzone}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors focus:outline-none focus:ring-2 focus:ring-sage/30 ${
              isDragging
                ? 'border-sage bg-sage-soft/50'
                : 'border-border-strong bg-paper/65 hover:border-sage/50'
            }`}
          >
            <ScrollText className="mx-auto h-6 w-6 text-gold" />
            <p className="mt-1.5 text-xs font-semibold text-ink">
              Analyser un acte ou une capture d'écran
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              Glissez un fichier (PNG, JPG, WebP, PDF), cliquez pour parcourir, ou cliquez ici et
              collez avec <kbd className="rounded border border-border bg-card px-1">Ctrl/⌘+V</kbd>.
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-ink transition-colors hover:border-sage/50 hover:bg-sage-soft/45">
                <Upload className="h-3.5 w-3.5 text-sage" />
                Choisir un fichier
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleSetDocumentFile(f);
                  }}
                />
              </label>
            </div>

            {pendingFile && (
              <div className="mt-3 flex items-center gap-2.5 rounded-lg border border-border bg-card p-2 text-left">
                {filePreviewUrl ? (
                  <img
                    src={filePreviewUrl}
                    alt="Aperçu acte"
                    className="h-11 w-14 shrink-0 rounded border border-border object-cover"
                  />
                ) : (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded bg-gold-soft text-[#7E6034]">
                    <FileText className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-ink">{pendingFile.name}</p>
                  <p className="text-[10.5px] text-muted">
                    {(pendingFile.size / (1024 * 1024)).toFixed(2)} Mo
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingFile(null);
                    setFilePreviewUrl(null);
                  }}
                  aria-label="Retirer le fichier"
                  className="rounded p-1 text-muted hover:bg-paper hover:text-red-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {pendingFile && (
              <button
                type="button"
                disabled={Boolean(loadingLabel)}
                onClick={() => void handleAnalyzeDocument()}
                className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-gold px-3 text-xs font-semibold text-paper transition-colors hover:bg-[#9C7B48] disabled:opacity-55"
              >
                {loadingLabel ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Analyser ce document
              </button>
            )}
          </div>

          {loadingLabel && (
            <div className="flex items-center gap-2.5 rounded-xl border border-sage/30 bg-sage-soft/55 px-3.5 py-3 text-xs font-medium text-sage">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              <span>{loadingLabel}</span>
            </div>
          )}

          {edgeNotice && (
            <div className="space-y-2.5 rounded-xl border border-gold/50 bg-gold-soft/55 p-3.5 text-xs text-[#5E451F]">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#8F6B35]" />
                <p className="leading-relaxed">{edgeNotice.message}</p>
              </div>
              {edgeNotice.suggestBridge && (
                <button
                  type="button"
                  onClick={() => setMode('bridge')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-semibold text-paper hover:bg-sage-dark"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Basculer vers le Pont Gemini (Gratuit)
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODE B : Pont Gemini (Zéro clé API) */}
      {mode === 'bridge' && (
        <div className="space-y-3.5">
          <div className="rounded-xl border border-border bg-paper/75 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-ink">
                1. Copier le prompt prêt à l’emploi
              </p>
              <a
                href="https://gemini.google.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sage hover:underline"
              >
                Ouvrir Gemini
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              Utilisez votre abonnement Gemini habituel (zéro clé API). Le prompt inclut déjà le
              contexte familial ({familyContext.length} proche
              {familyContext.length > 1 ? 's' : ''}) et le format JSON exact.
            </p>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() =>
                  void copyText(buildWebInvestigationPrompt(person, familyContext), 'web')
                }
                className="flex h-9 items-center justify-center gap-2 rounded-lg border border-sage/35 bg-card px-3 text-xs font-medium text-sage transition-colors hover:bg-sage hover:text-paper"
              >
                {copiedKey === 'web' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === 'web'
                  ? 'Prompt d’enquête copié !'
                  : "Copier le prompt d'enquête web"}
              </button>
              <button
                type="button"
                onClick={() =>
                  void copyText(buildDocumentExtractionPrompt(person, familyContext), 'doc')
                }
                className="flex h-9 items-center justify-center gap-2 rounded-lg border border-gold/45 bg-card px-3 text-xs font-medium text-[#6D5025] transition-colors hover:bg-gold hover:text-paper"
              >
                {copiedKey === 'doc' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === 'doc'
                  ? 'Prompt de lecture copié !'
                  : 'Copier le prompt de lecture d’acte'}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-paper/75 p-3.5 space-y-2.5">
            <p className="text-xs font-semibold text-ink">2. Coller la réponse JSON de Gemini</p>
            <textarea
              rows={6}
              value={bridgeJsonInput}
              onChange={(e) => setBridgeJsonInput(e.target.value)}
              placeholder='Collez ici la réponse de Gemini (même entourée de ```json ... ```)...'
              className="w-full rounded-lg border border-border bg-card p-2.5 font-mono text-[11px] leading-relaxed text-ink focus:border-sage focus:outline-none"
            />
            {bridgeError && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-800">
                {bridgeError}
              </p>
            )}
            <button
              type="button"
              onClick={handleLoadBridgeJson}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-semibold text-paper transition-colors hover:bg-sage-dark"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Charger les pistes
            </button>
          </div>
        </div>
      )}

      {/* SECTION COMMUNE : Pistes à confirmer */}
      {result && (
        <section className="space-y-3 border-t border-border pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
              Pistes à confirmer ({pendingCount})
            </h3>
            <button
              type="button"
              onClick={() => setResult(null)}
              className="text-[11px] text-muted hover:text-ink"
            >
              Effacer
            </button>
          </div>

          {/* Résumé */}
          <div className="rounded-xl border border-border bg-paper/75 p-3.5 text-xs leading-relaxed text-ink">
            {result.summary}
            {result.webSources && result.webSources.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-border/70 pt-2">
                {result.webSources.map((src, i) => (
                  <a
                    key={`${src.url}-${i}`}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[10.5px] font-medium text-sage hover:border-sage/50"
                  >
                    <ExternalLink className="h-2.5 w-2.5" />
                    <span className="max-w-[160px] truncate">{src.title}</span>
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Accordéon Transcription */}
          {result.transcription && (
            <div className="overflow-hidden rounded-xl border border-gold/40 bg-card">
              <div className="flex items-center justify-between bg-gold-soft/45 px-3.5 py-2">
                <button
                  type="button"
                  onClick={() => setShowTranscription((prev) => !prev)}
                  className="flex flex-1 items-center gap-1.5 text-left text-xs font-semibold text-[#6D5025]"
                >
                  {showTranscription ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  Transcription du document
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(result.transcription!, 'trans')}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-medium text-[#6D5025] hover:bg-card"
                >
                  {copiedKey === 'trans' ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedKey === 'trans' ? 'Copié' : 'Copier'}
                </button>
              </div>
              {showTranscription && (
                <p className="max-h-52 overflow-y-auto whitespace-pre-wrap px-3.5 py-3 font-serif text-xs leading-relaxed text-ink">
                  {result.transcription}
                </p>
              )}
            </div>
          )}

          {/* Cartes de suggestions */}
          {activeSuggestions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-paper/50 px-4 py-5 text-center text-xs italic text-muted">
              Aucune piste en attente.
            </p>
          ) : (
            <div className="space-y-3">
              {activeSuggestions.map((suggestion) => (
                <SuggestionCard
                  key={suggestion.id}
                  suggestion={suggestion}
                  targetPerson={person}
                  people={people}
                  attachment={
                    attachedFileForSave || result.transcription
                      ? attachedFileForSave
                        ? { file: attachedFileForSave, transcription: result.transcription }
                        : undefined
                      : undefined
                  }
                  transcriptionFallback={result.transcription}
                  onSelectPerson={onSelectPerson}
                  onDismiss={() => updateSuggestionStatus(suggestion.id, 'dismissed')}
                  onApplyUpdate={async (updatedPerson, att) => {
                    await onApplyUpdate(person, updatedPerson, suggestion, att);
                    updateSuggestionStatus(suggestion.id, 'accepted');
                  }}
                  onConfirmAddRelative={async (relation, personData, att) => {
                    await onConfirmAddRelative(person.id, relation, personData, suggestion, att);
                    updateSuggestionStatus(suggestion.id, 'accepted');
                  }}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

interface SuggestionCardProps {
  suggestion: AiSuggestion;
  targetPerson: Person;
  people: Person[];
  attachment?: AiDocumentAttachment;
  transcriptionFallback?: string;
  onSelectPerson: (personId: string) => void;
  onDismiss: () => void;
  onApplyUpdate: (updatedPerson: Person, attachment?: AiDocumentAttachment) => Promise<void>;
  onConfirmAddRelative: (
    relation: RelativeKind,
    personData: Omit<Person, 'id'>,
    attachment?: AiDocumentAttachment
  ) => Promise<void>;
}

function SuggestionCard({
  suggestion,
  targetPerson,
  people,
  attachment,
  transcriptionFallback,
  onSelectPerson,
  onDismiss,
  onApplyUpdate,
  onConfirmAddRelative,
}: SuggestionCardProps) {
  const confidenceStyle = CONFIDENCE_STYLES[suggestion.confidence];
  const consistency = useMemo(
    () => analyzeSuggestionConsistency(suggestion, targetPerson, people),
    [suggestion, targetPerson, people]
  );

  // Diff fields pour update_person (uniquement nouveaux ou différents)
  const diffFields = useMemo(() => {
    if (suggestion.kind !== 'update_person') return [];
    return DIFF_FIELD_DEFS.filter((def) => {
      const proposed = suggestion.data[def.key];
      if (proposed === undefined || proposed === null || proposed === '') return false;
      const current = targetPerson[def.key];
      return String(current ?? '') !== String(proposed);
    });
  }, [suggestion, targetPerson]);

  const [checkedKeys, setCheckedKeys] = useState<Record<string, boolean>>({});
  const [relation, setRelation] = useState<RelativeKind>(
    suggestion.relationToTarget ?? 'parent'
  );
  const [draft, setDraft] = useState<AiSuggestedPersonData>(suggestion.data);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const initial: Record<string, boolean> = {};
    for (const f of diffFields) initial[f.key] = true;
    setCheckedKeys(initial);
  }, [diffFields]);

  const enrichedAttachment = attachment
    ? { ...attachment, transcription: attachment.transcription ?? transcriptionFallback }
    : undefined;

  if (suggestion.status === 'accepted') {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-sage/30 bg-sage-soft/55 px-3.5 py-2.5 text-xs font-medium text-sage">
        <Check className="h-4 w-4 shrink-0" />
        <span>
          {suggestion.kind === 'update_person'
            ? 'Modifications appliquées à la fiche.'
            : `${suggestion.data.firstName ?? ''} ${suggestion.data.lastName ?? ''} ajouté·e à l'arbre.`}
        </span>
      </div>
    );
  }

  const handleConfirmUpdate = async () => {
    setSubmitting(true);
    try {
      const updated: Person = { ...targetPerson };
      for (const f of diffFields) {
        if (!checkedKeys[f.key]) continue;
        const val = suggestion.data[f.key];
        if (val !== undefined) {
          (updated as unknown as Record<string, unknown>)[f.key] = val;
        }
      }
      if (updated.birthDateText && !updated.birthYear) {
        updated.birthYear = extractYearFromText(updated.birthDateText);
      }
      if (updated.deathDateText && !updated.deathYear) {
        updated.deathYear = extractYearFromText(updated.deathDateText);
        updated.isLiving = false;
      }
      await onApplyUpdate(updated, enrichedAttachment);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmAdd = async () => {
    const firstName = draft.firstName?.trim() || 'Inconnu';
    const lastName = draft.lastName?.trim() || targetPerson.lastName;
    const gender: Gender = draft.gender ?? 'U';
    const isLiving =
      typeof draft.isLiving === 'boolean'
        ? draft.isLiving
        : !draft.deathDateText && !draft.deathYear;

    setSubmitting(true);
    try {
      await onConfirmAddRelative(
        relation,
        {
          firstName,
          middleNames: draft.middleNames?.trim() || undefined,
          lastName,
          maidenName: draft.maidenName?.trim() || undefined,
          gender,
          birthDateText: draft.birthDateText?.trim() || undefined,
          birthYear: draft.birthYear ?? extractYearFromText(draft.birthDateText),
          birthPlace: draft.birthPlace?.trim() || undefined,
          deathDateText: isLiving ? undefined : draft.deathDateText?.trim() || undefined,
          deathYear: isLiving
            ? undefined
            : draft.deathYear ?? extractYearFromText(draft.deathDateText),
          deathPlace: isLiving ? undefined : draft.deathPlace?.trim() || undefined,
          isLiving,
          occupation: draft.occupation?.trim() || undefined,
          bio: draft.bio?.trim() || undefined,
        },
        enrichedAttachment
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <article className="space-y-3 rounded-xl border border-border bg-card p-3.5 shadow-xs">
      {/* En-tête badge fiabilité + type */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-ink">
          {suggestion.kind === 'update_person'
            ? `Compléter ${targetPerson.firstName}`
            : `Nouveau proche (${RELATION_LABELS[relation]})`}
        </span>
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${confidenceStyle.className}`}
        >
          {confidenceStyle.label}
        </span>
      </div>

      {/* Raisonnement IA */}
      <p className="text-[11.5px] leading-relaxed text-muted">{suggestion.reasoning}</p>

      {/* Alertes doublon & incohérences biologiques */}
      {consistency.duplicate && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-gold/50 bg-gold-soft/55 px-2.5 py-1.5 text-[11px] text-[#6D5025]">
          <span className="inline-flex items-center gap-1.5 truncate">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Doublon potentiel avec <strong>{getDisplayName(consistency.duplicate)}</strong>
          </span>
          <button
            type="button"
            onClick={() => onSelectPerson(consistency.duplicate!.id)}
            className="shrink-0 font-semibold underline"
          >
            Voir
          </button>
        </div>
      )}

      {consistency.warnings.map((w, idx) => (
        <div
          key={idx}
          className="flex items-start gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-2.5 py-1.5 text-[11px] text-orange-900"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-600" />
          <span>{w}</span>
        </div>
      ))}

      {/* Corps selon le type de piste */}
      {suggestion.kind === 'update_person' ? (
        diffFields.length === 0 ? (
          <p className="rounded-lg bg-paper px-3 py-2 text-[11px] italic text-muted">
            Toutes les données proposées sont déjà identiques à la fiche actuelle.
          </p>
        ) : (
          <div className="divide-y divide-border/70 rounded-lg border border-border bg-paper/55">
            {diffFields.map((def) => (
              <label
                key={def.key}
                className="flex cursor-pointer items-start gap-2 px-2.5 py-2 text-[11px] hover:bg-card/80"
              >
                <input
                  type="checkbox"
                  checked={Boolean(checkedKeys[def.key])}
                  onChange={(e) =>
                    setCheckedKeys((prev) => ({ ...prev, [def.key]: e.target.checked }))
                  }
                  className="mt-0.5 accent-sage"
                />
                <div className="min-w-0 flex-1 grid grid-cols-2 gap-2">
                  <div>
                    <span className="block text-[9.5px] uppercase tracking-wider text-muted">
                      {def.label} (actuel)
                    </span>
                    <span className="text-ink/75">{formatValue(def.key, targetPerson[def.key])}</span>
                  </div>
                  <div>
                    <span className="block text-[9.5px] uppercase tracking-wider text-sage">
                      Proposé
                    </span>
                    <span className="font-medium text-ink">
                      {formatValue(def.key, suggestion.data[def.key])}
                    </span>
                  </div>
                </div>
              </label>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-2 rounded-lg border border-border bg-paper/55 p-2.5">
          <div>
            <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-muted">
              Lien avec {targetPerson.firstName}
            </label>
            <select
              value={relation}
              onChange={(e) => setRelation(e.target.value as RelativeKind)}
              className="h-8 w-full rounded-md border border-border bg-card px-2 text-xs text-ink focus:border-sage focus:outline-none"
            >
              <option value="parent">Parent</option>
              <option value="spouse">Conjoint·e</option>
              <option value="child">Enfant</option>
              <option value="sibling">Frère / Sœur</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={draft.firstName ?? ''}
              onChange={(e) => setDraft((prev) => ({ ...prev, firstName: e.target.value }))}
              placeholder="Prénom"
              className="h-8 rounded-md border border-border bg-card px-2 text-xs text-ink focus:border-sage focus:outline-none"
            />
            <input
              type="text"
              value={draft.lastName ?? ''}
              onChange={(e) => setDraft((prev) => ({ ...prev, lastName: e.target.value }))}
              placeholder="Nom"
              className="h-8 rounded-md border border-border bg-card px-2 text-xs text-ink focus:border-sage focus:outline-none"
            />
            <input
              type="text"
              value={draft.birthDateText ?? ''}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  birthDateText: e.target.value,
                  birthYear: extractYearFromText(e.target.value),
                }))
              }
              placeholder="Naissance"
              className="h-8 rounded-md border border-border bg-card px-2 text-xs text-ink focus:border-sage focus:outline-none"
            />
            <input
              type="text"
              value={draft.birthPlace ?? ''}
              onChange={(e) => setDraft((prev) => ({ ...prev, birthPlace: e.target.value }))}
              placeholder="Lieu de naissance"
              className="h-8 rounded-md border border-border bg-card px-2 text-xs text-ink focus:border-sage focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={draft.deathDateText ?? ''}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  deathDateText: e.target.value,
                  deathYear: extractYearFromText(e.target.value),
                  isLiving: e.target.value ? false : prev.isLiving,
                }))
              }
              placeholder="Décès (optionnel)"
              className="h-8 rounded-md border border-border bg-card px-2 text-xs text-ink focus:border-sage focus:outline-none"
            />
            <input
              type="text"
              value={draft.occupation ?? ''}
              onChange={(e) => setDraft((prev) => ({ ...prev, occupation: e.target.value }))}
              placeholder="Métier (optionnel)"
              className="h-8 rounded-md border border-border bg-card px-2 text-xs text-ink focus:border-sage focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Source */}
      {(suggestion.sourceTitle || suggestion.sourceRef || suggestion.sourceUrl) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-[#7E6034]">
          <span className="font-medium">
            Source : {suggestion.sourceTitle || suggestion.sourceRef}
          </span>
          {suggestion.sourceRef && suggestion.sourceTitle && (
            <span className="text-muted">({suggestion.sourceRef})</span>
          )}
          {suggestion.sourceUrl && (
            <a
              href={suggestion.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 text-sage underline"
            >
              Lien
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onDismiss}
          className="h-8 rounded-lg border border-border bg-paper px-3 text-[11.5px] font-medium text-muted hover:text-ink"
        >
          Ignorer
        </button>
        {suggestion.kind === 'update_person' ? (
          <button
            type="button"
            disabled={submitting || diffFields.length === 0}
            onClick={() => void handleConfirmUpdate()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sage px-3 text-[11.5px] font-semibold text-paper hover:bg-sage-dark disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UserCheck className="h-3.5 w-3.5" />
            )}
            Appliquer à la fiche
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirmAdd()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sage px-3 text-[11.5px] font-semibold text-paper hover:bg-sage-dark disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Confirmer & Ajouter à l'arbre
          </button>
        )}
      </div>
    </article>
  );
}
