import { FileText, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { uploadMediaFile } from '../services/storageService';
import type { ArchiveCategory, MediaItem, MediaType, Person } from '../types/genealogy';
import {
  extractYearFromText,
  getDisplayName,
  isPdfRef,
} from '../utils/formatters';

interface MediaModalProps {
  isOpen: boolean;
  personId?: string;
  people?: Person[];
  initialItem: MediaItem | null;
  onClose: () => void;
  onSave: (payload: Omit<MediaItem, 'id'>, existingId?: string) => Promise<void>;
}

const ACCEPTED_TYPES =
  'image/jpeg,image/png,image/webp,application/pdf,audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,video/mp4';

const CATEGORY_OPTIONS: { value: ArchiveCategory; label: string }[] = [
  { value: 'acte_naissance', label: 'Acte de naissance' },
  { value: 'mariage', label: 'Acte de mariage' },
  { value: 'deces', label: 'Acte de décès' },
  { value: 'notaire', label: 'Acte notarié' },
  { value: 'recensement', label: 'Recensement' },
  { value: 'photo', label: 'Photographie' },
  { value: 'presse', label: 'Presse / Journal' },
  { value: 'document', label: 'Autre document' },
];

export function MediaModal({
  isOpen,
  personId,
  people,
  initialItem,
  onClose,
  onSave,
}: MediaModalProps) {
  const [selectedPersonId, setSelectedPersonId] = useState(personId ?? '');
  const [type, setType] = useState<MediaType>('act_scan');
  const [category, setCategory] = useState<ArchiveCategory>('document');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [dateText, setDateText] = useState('');
  const [eventYearText, setEventYearText] = useState('');
  const [place, setPlace] = useState('');
  const [archiveRef, setArchiveRef] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [existingFilePath, setExistingFilePath] = useState<string | undefined>(undefined);
  const [existingDisplayUrl, setExistingDisplayUrl] = useState<string | undefined>(undefined);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [transcription, setTranscription] = useState('');
  const [translation, setTranslation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const defaultPersonId =
      initialItem?.personId ?? personId ?? people?.[0]?.id ?? '';
    setSelectedPersonId(defaultPersonId);
    setType(initialItem?.type ?? 'act_scan');
    setCategory(
      initialItem?.category ?? (initialItem?.type === 'photo' ? 'photo' : 'document')
    );
    setTitle(initialItem?.title ?? '');
    setSummary(initialItem?.summary ?? '');
    setDateText(initialItem?.dateText ?? '');
    setEventYearText(initialItem?.eventYear ? String(initialItem.eventYear) : '');
    setPlace(initialItem?.place ?? '');
    setArchiveRef(initialItem?.archiveRef ?? '');
    setExternalUrl(initialItem?.externalUrl ?? '');
    setExistingFilePath(initialItem?.filePath);
    setExistingDisplayUrl(initialItem?.url);
    setPendingFile(null);
    setPendingPreviewUrl(null);
    setTranscription(initialItem?.transcription ?? '');
    setTranslation(initialItem?.translation ?? '');
    setError(null);
    setSaving(false);
  }, [isOpen, initialItem, personId, people]);

  useEffect(() => {
    if (!pendingPreviewUrl) return;
    return () => {
      URL.revokeObjectURL(pendingPreviewUrl);
    };
  }, [pendingPreviewUrl]);

  if (!isOpen) return null;

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
      setError('Ce fichier dépasse 50 Mo. Veuillez choisir un fichier plus court.');
      return;
    }

    if (pendingPreviewUrl) {
      URL.revokeObjectURL(pendingPreviewUrl);
    }

    setPendingFile(file);
    setPendingPreviewUrl(URL.createObjectURL(file));
    setError(null);

    if (file.type.startsWith('audio/')) {
      setType('audio');
    } else if (file.type.startsWith('video/')) {
      setType('video');
    } else if (file.type === 'application/pdf') {
      setType('act_scan');
    } else if (file.type.startsWith('image/') && !initialItem) {
      setType(category === 'photo' ? 'photo' : 'act_scan');
    }
  };

  const handleClearFile = () => {
    setPendingFile(null);
    if (pendingPreviewUrl) {
      URL.revokeObjectURL(pendingPreviewUrl);
      setPendingPreviewUrl(null);
    }
    setExistingFilePath(undefined);
    setExistingDisplayUrl(externalUrl.trim() || undefined);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Veuillez indiquer un titre pour ce document d'archive.");
      return;
    }
    const targetPersonId = selectedPersonId || personId;
    if (!targetPersonId) {
      setError('Veuillez sélectionner la personne liée à cette archive.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      let filePath = existingFilePath;
      let resolvedUrl = existingDisplayUrl;

      if (pendingFile) {
        const uploaded = await uploadMediaFile(targetPersonId, pendingFile);
        filePath = uploaded.path;
        resolvedUrl = uploaded.signedUrl;
      }

      const trimmedExternal = externalUrl.trim() || undefined;
      if (!filePath && trimmedExternal) {
        resolvedUrl = trimmedExternal;
      }

      const parsedYear = /^\d{4}$/.test(eventYearText.trim())
        ? Number.parseInt(eventYearText.trim(), 10)
        : extractYearFromText(dateText);

      await onSave(
        {
          personId: targetPersonId,
          type,
          category,
          title: title.trim(),
          summary: summary.trim() || undefined,
          dateText: dateText.trim() || undefined,
          eventYear: parsedYear,
          place: place.trim() || undefined,
          archiveRef: archiveRef.trim() || undefined,
          filePath,
          externalUrl: trimmedExternal,
          url: filePath ? resolvedUrl : trimmedExternal,
          transcription: transcription.trim() || undefined,
          translation: translation.trim() || undefined,
        },
        initialItem?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'enregistrement.");
    } finally {
      setSaving(false);
    }
  };

  const activePreviewUrl =
    pendingPreviewUrl ?? existingDisplayUrl ?? (externalUrl.trim() || undefined);
  const activeIsPdf = pendingFile
    ? pendingFile.type === 'application/pdf'
    : isPdfRef(existingFilePath) || isPdfRef(activePreviewUrl);

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 className="font-serif text-xl font-medium text-ink">
            {initialItem ? "Modifier l'archive" : 'Ajouter une archive'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[82vh] space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          {/* Personne liée si liste fournie */}
          {people && people.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">
                Personne liée <span className="text-gold">*</span>
              </label>
              <select
                value={selectedPersonId}
                onChange={(e) => setSelectedPersonId(e.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              >
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {getDisplayName(p, false)}
                    {p.birthYear ? ` (${p.birthYear})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Catégorie</label>
              <select
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value as ArchiveCategory;
                  setCategory(nextCat);
                  if (nextCat === 'photo') setType('photo');
                  else if (nextCat === 'document' || nextCat === 'presse') setType('document');
                  else setType('act_scan');
                }}
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-muted">
                Titre <span className="text-gold">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex. Acte de naissance d'Albert Weinmann, Portrait de 1952…"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-muted">
              Résumé éditorial court
            </label>
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Une phrase décrivant l'intérêt de cette pièce…"
              className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Date (texte)</label>
              <input
                type="text"
                value={dateText}
                onChange={(e) => setDateText(e.target.value)}
                placeholder="Ex. 11 août 1989"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Année (tri)</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={eventYearText}
                onChange={(e) => setEventYearText(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Ex. 1989"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Lieu</label>
              <input
                type="text"
                value={place}
                onChange={(e) => setPlace(e.target.value)}
                placeholder="Ex. Bouxwiller (67)"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Type technique</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as MediaType)}
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              >
                <option value="act_scan">Scan d'acte</option>
                <option value="photo">Photographie</option>
                <option value="document">Document / Réf.</option>
                <option value="audio">Audio</option>
                <option value="video">Vidéo</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-muted">
                Référence d'archive
              </label>
              <input
                type="text"
                value={archiveRef}
                onChange={(e) => setArchiveRef(e.target.value)}
                placeholder="Ex. AD67 — Acte n° 42"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
          </div>

          {/* Upload fichier original dans Supabase Storage */}
          <div className="space-y-2.5 rounded-xl border border-border bg-paper/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-ink">
                  Fichier d'archive (bucket privé family-media)
                </p>
                <p className="text-[11px] text-muted">
                  JPG, PNG, WebP, PDF, MP3, M4A ou MP4 — résolution d’origine préservée.
                </p>
              </div>
              <label className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-sage/35 bg-card px-3 text-xs font-medium text-sage transition-colors hover:bg-sage hover:text-paper">
                <Upload className="h-3.5 w-3.5" />
                Choisir un fichier
                <input
                  type="file"
                  accept={ACCEPTED_TYPES}
                  className="hidden"
                  onChange={handleFileSelect}
                />
              </label>
            </div>

            {(pendingFile || existingFilePath) && (
              <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-2.5">
                {activeIsPdf ? (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-gold-soft text-[#7E6034]">
                    <FileText className="h-5 w-5" />
                  </div>
                ) : activePreviewUrl && (type === 'photo' || type === 'act_scan') ? (
                  <img
                    src={activePreviewUrl}
                    alt="Aperçu"
                    className="h-12 w-16 shrink-0 rounded border border-border bg-paper object-cover"
                  />
                ) : null}

                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-ink">
                    {pendingFile ? pendingFile.name : existingFilePath?.split('/').pop()}
                  </p>
                  <p className="text-[11px] text-muted">
                    {pendingFile
                      ? `${(pendingFile.size / (1024 * 1024)).toFixed(2)} Mo — prêt à envoyer`
                      : 'Stocké dans family-media'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleClearFile}
                  className="text-xs text-muted hover:text-red-700"
                >
                  Retirer
                </button>
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] text-muted">
                Ou lien externe optionnel (URL)
              </label>
              <input
                type="text"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://archives.departement.fr/…"
                className="h-9 w-full rounded-lg border border-border bg-card px-3 text-xs text-ink focus:border-sage focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">
                Transcription originale
              </label>
              <textarea
                rows={4}
                value={transcription}
                onChange={(e) => setTranscription(e.target.value)}
                placeholder="Texte fidèle de l'acte (français, allemand, latin…)"
                className="w-full rounded-lg border border-border bg-paper px-3 py-2 font-serif text-sm leading-relaxed text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">
                Traduction française (optionnelle)
              </label>
              <textarea
                rows={4}
                value={translation}
                onChange={(e) => setTranslation(e.target.value)}
                placeholder="Traduction si l'acte est en allemand ou en latin…"
                className="w-full rounded-lg border border-border bg-paper px-3 py-2 font-serif text-sm leading-relaxed text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-full border border-border bg-card px-4 text-xs font-medium text-ink hover:bg-paper"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 rounded-full bg-ink px-5 text-xs font-medium text-paper hover:bg-sage disabled:opacity-50"
            >
              {saving
                ? pendingFile
                  ? 'Envoi en cours…'
                  : 'Enregistrement…'
                : initialItem
                  ? 'Mettre à jour'
                  : "Ajouter l'archive"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
