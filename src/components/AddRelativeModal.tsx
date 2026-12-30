import { Link2, Search, Upload, UserPlus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { uploadAvatar } from '../services/storageService';
import type {
  CreateRelativePayload,
  Gender,
  LinkRelativePayload,
  Person,
  RelativeKind,
  Union,
  UnionType,
} from '../types/genealogy';
import {
  extractYearFromText,
  formatLifespan,
  generateId,
  getDisplayName,
  getInitials,
  normalizeForSearch,
} from '../utils/formatters';
import { validateRelationLink } from '../utils/genealogyGraph';

interface AddRelativeModalProps {
  kind: RelativeKind | null;
  sourcePerson: Person | null;
  people: Person[];
  unions: Union[];
  onClose: () => void;
  onCreate: (payload: CreateRelativePayload) => Promise<void>;
  onLinkExisting: (payload: LinkRelativePayload) => Promise<void>;
}

const TITLES: Record<RelativeKind, string> = {
  parent: 'Ajouter un parent',
  spouse: 'Ajouter un conjoint',
  child: 'Ajouter un enfant',
  sibling: 'Ajouter un frère / une sœur',
};

export function AddRelativeModal({
  kind,
  sourcePerson,
  people,
  unions,
  onClose,
  onCreate,
  onLinkExisting,
}: AddRelativeModalProps) {
  const [mode, setMode] = useState<'create' | 'link'>('create');

  // Création
  const [firstName, setFirstName] = useState('');
  const [middleNames, setMiddleNames] = useState('');
  const [lastName, setLastName] = useState('');
  const [maidenName, setMaidenName] = useState('');
  const [gender, setGender] = useState<Gender>('U');
  const [isLiving, setIsLiving] = useState(true);
  const [birthDateText, setBirthDateText] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [deathDateText, setDeathDateText] = useState('');
  const [occupation, setOccupation] = useState('');
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);

  // Liaison existante
  const [searchQuery, setSearchQuery] = useState('');
  const [targetPersonId, setTargetPersonId] = useState<string>('');

  // Options d'union
  const [unionType, setUnionType] = useState<UnionType>('marriage');
  const [unionStartDateText, setUnionStartDateText] = useState('');
  const [unionStartPlace, setUnionStartPlace] = useState('');
  const [targetUnionId, setTargetUnionId] = useState<string>('');

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sourceUnions = useMemo(() => {
    if (!sourcePerson) return [];
    return unions.filter(
      (u) => u.partner1Id === sourcePerson.id || u.partner2Id === sourcePerson.id
    );
  }, [sourcePerson, unions]);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  useEffect(() => {
    if (!kind || !sourcePerson) return;
    setMode('create');
    setFirstName('');
    setMiddleNames('');
    setLastName(kind === 'spouse' ? '' : sourcePerson.lastName);
    setMaidenName('');
    setGender('U');
    setIsLiving(kind !== 'parent');
    setBirthDateText('');
    setBirthPlace(sourcePerson.birthPlace ?? '');
    setDeathDateText('');
    setOccupation('');
    setPendingAvatarFile(null);
    setAvatarPreviewUrl(null);
    setSearchQuery('');
    setTargetPersonId('');
    setUnionType('marriage');
    setUnionStartDateText('');
    setUnionStartPlace('');
    setTargetUnionId(sourceUnions[0]?.id ?? '');
    setError(null);
    setSaving(false);
  }, [kind, sourcePerson, sourceUnions]);

  const linkCandidates = useMemo(() => {
    if (!kind || !sourcePerson) return { eligible: [] as Person[], excludedCount: 0 };
    const dataSnapshot = { version: 2, people, unions, media: [] };
    const q = normalizeForSearch(searchQuery);
    const eligible: Person[] = [];
    let excludedCount = 0;

    for (const candidate of people) {
      if (candidate.id === sourcePerson.id) continue;
      const validationErr = validateRelationLink(dataSnapshot, {
        sourcePersonId: sourcePerson.id,
        targetPersonId: candidate.id,
        kind,
        targetUnionId: kind === 'child' && targetUnionId ? targetUnionId : undefined,
      });
      if (validationErr) {
        excludedCount += 1;
        continue;
      }

      if (q) {
        const haystack = normalizeForSearch(
          [candidate.firstName, candidate.middleNames, candidate.lastName, candidate.maidenName, candidate.birthPlace]
            .filter(Boolean)
            .join(' ')
        );
        if (!haystack.includes(q)) continue;
      }
      eligible.push(candidate);
    }

    eligible.sort((a, b) => a.lastName.localeCompare(b.lastName));
    return { eligible, excludedCount };
  }, [kind, sourcePerson, people, unions, searchQuery, targetUnionId]);

  useEffect(() => {
    if (!avatarPreviewUrl) return;
    return () => {
      URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  if (!kind || !sourcePerson) return null;

  const handleAvatarUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Veuillez choisir un fichier image (JPG, PNG, WebP).');
      return;
    }

    if (avatarPreviewUrl) {
      URL.revokeObjectURL(avatarPreviewUrl);
    }
    setPendingAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'link') {
      if (!targetPersonId) {
        setError('Veuillez sélectionner une personne dans la liste.');
        return;
      }

      const dataSnapshot = { version: 2, people, unions, media: [] };
      const validationError = validateRelationLink(dataSnapshot, {
        sourcePersonId: sourcePerson.id,
        targetPersonId,
        kind,
        targetUnionId: kind === 'child' && targetUnionId ? targetUnionId : undefined,
      });
      if (validationError) {
        setError(validationError);
        return;
      }

      setSaving(true);
      try {
        await onLinkExisting({
          kind,
          sourcePersonId: sourcePerson.id,
          targetPersonId,
          unionType: kind === 'spouse' || kind === 'parent' ? unionType : undefined,
          unionStartDateText: kind === 'spouse' ? unionStartDateText.trim() || undefined : undefined,
          unionStartPlace: kind === 'spouse' ? unionStartPlace.trim() || undefined : undefined,
          targetUnionId: kind === 'child' && targetUnionId ? targetUnionId : undefined,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Impossible de créer ce lien.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!firstName.trim() || !lastName.trim()) {
      setError('Veuillez renseigner au minimum le prénom et le nom.');
      return;
    }

    setSaving(true);
    try {
      const personId = generateId();
      let avatarPath: string | undefined;
      let resolvedAvatarUrl: string | undefined;

      if (pendingAvatarFile) {
        const uploaded = await uploadAvatar(personId, pendingAvatarFile);
        avatarPath = uploaded.path;
        resolvedAvatarUrl = uploaded.signedUrl;
      }

      await onCreate({
        kind,
        sourcePersonId: sourcePerson.id,
        personId,
        person: {
          firstName: firstName.trim(),
          middleNames: middleNames.trim() || undefined,
          lastName: lastName.trim(),
          maidenName: maidenName.trim() || undefined,
          gender,
          isLiving,
          birthDateText: birthDateText.trim() || undefined,
          birthYear: extractYearFromText(birthDateText),
          birthPlace: birthPlace.trim() || undefined,
          deathDateText: isLiving ? undefined : deathDateText.trim() || undefined,
          deathYear: isLiving ? undefined : extractYearFromText(deathDateText),
          occupation: occupation.trim() || undefined,
          avatarPath,
          avatarUrl: resolvedAvatarUrl,
        },
        unionType: kind === 'spouse' || kind === 'parent' ? unionType : undefined,
        unionStartDateText: kind === 'spouse' ? unionStartDateText.trim() || undefined : undefined,
        unionStartPlace: kind === 'spouse' ? unionStartPlace.trim() || undefined : undefined,
        targetUnionId: kind === 'child' && targetUnionId ? targetUnionId : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'ajout.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal"
      >
        <div className="flex items-start justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">{TITLES[kind]}</h2>
            <p className="mt-0.5 text-xs text-muted">
              Pour <span className="font-medium text-ink">{getDisplayName(sourcePerson)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sélecteur d'onglets : Créer / Lier existant */}
        <div className="flex border-b border-border bg-paper/60 px-6">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setError(null);
            }}
            className={`relative flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors ${
              mode === 'create' ? 'text-sage' : 'text-muted hover:text-ink'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Créer une nouvelle personne
            {mode === 'create' && (
              <span className="absolute bottom-0 left-2 right-2 h-[2px] rounded-t-full bg-sage" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('link');
              setError(null);
            }}
            className={`relative flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors ${
              mode === 'link' ? 'text-sage' : 'text-muted hover:text-ink'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            Lier une personne existante
            {mode === 'link' && (
              <span className="absolute bottom-0 left-2 right-2 h-[2px] rounded-t-full bg-sage" />
            )}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[74vh] space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          {kind === 'child' && sourceUnions.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">
                Rattacher à l'union
              </label>
              <select
                value={targetUnionId}
                onChange={(e) => setTargetUnionId(e.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              >
                {sourceUnions.map((u) => {
                  const otherId = u.partner1Id === sourcePerson.id ? u.partner2Id : u.partner1Id;
                  const other = otherId ? peopleById.get(otherId) : undefined;
                  const label = other
                    ? `Avec ${getDisplayName(other)}${u.startDateText ? ` (${u.startDateText})` : ''}`
                    : 'Parent seul (sans autre parent renseigné)';
                  return (
                    <option key={u.id} value={u.id}>
                      {label}
                    </option>
                  );
                })}
                <option value="">Nouvelle union / autre parent inconnu</option>
              </select>
            </div>
          )}

          {mode === 'create' ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Prénom <span className="text-gold">*</span>
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Nom <span className="text-gold">*</span>
                  </label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Prénoms secondaires
                  </label>
                  <input
                    type="text"
                    value={middleNames}
                    onChange={(e) => setMiddleNames(e.target.value)}
                    className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Nom de naissance
                  </label>
                  <input
                    type="text"
                    value={maidenName}
                    onChange={(e) => setMaidenName(e.target.value)}
                    placeholder="Optionnel"
                    className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">Genre</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as Gender)}
                    className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
                  >
                    <option value="U">Non renseigné</option>
                    <option value="F">Femme</option>
                    <option value="M">Homme</option>
                    <option value="X">Non binaire / X</option>
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={isLiving}
                      onChange={(e) => setIsLiving(e.target.checked)}
                      className="h-4 w-4 rounded border-border-strong accent-sage"
                    />
                    Personne en vie
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Date de naissance (libre)
                  </label>
                  <input
                    type="text"
                    value={birthDateText}
                    onChange={(e) => setBirthDateText(e.target.value)}
                    placeholder="Ex. vers 1902, 12 mai 1988"
                    className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Lieu de naissance
                  </label>
                  <input
                    type="text"
                    value={birthPlace}
                    onChange={(e) => setBirthPlace(e.target.value)}
                    placeholder="Ex. Metz (57)"
                    className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
                  />
                </div>
              </div>

              {!isLiving && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Date de décès (libre)
                  </label>
                  <input
                    type="text"
                    value={deathDateText}
                    onChange={(e) => setDeathDateText(e.target.value)}
                    placeholder="Ex. 11 août 1989"
                    className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">Métier</label>
                  <input
                    type="text"
                    value={occupation}
                    onChange={(e) => setOccupation(e.target.value)}
                    placeholder="Optionnel"
                    className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted">
                    Photo (JPEG 800×800)
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-paper px-3 text-xs font-medium text-ink hover:bg-sage-soft/45">
                      <Upload className="h-3.5 w-3.5 text-sage" />
                      <span>Importer</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={handleAvatarUpload}
                      />
                    </label>
                    {avatarPreviewUrl && (
                      <>
                        <img
                          src={avatarPreviewUrl}
                          alt="Aperçu"
                          className="h-9 w-9 rounded-full border border-border object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setPendingAvatarFile(null);
                            setAvatarPreviewUrl(null);
                          }}
                          className="text-[11px] text-muted hover:text-red-700"
                        >
                          Retirer
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {kind === 'sibling' && (
                <p className="rounded-lg border border-gold/35 bg-gold-soft/40 px-3 py-2 text-[11.5px] text-[#6D5025]">
                  Si aucun parent n’est encore renseigné pour {sourcePerson.firstName}, un lien
                  parental neutre sera créé automatiquement pour relier la fratrie.
                </p>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un membre existant à lier…"
                  className="h-10 w-full rounded-lg border border-border bg-paper pl-9 pr-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
                />
              </div>

              <div className="max-h-56 overflow-y-auto rounded-xl border border-border bg-paper/40 divide-y divide-border/70">
                {linkCandidates.eligible.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-muted">
                    Aucun membre compatible trouvé.
                    {linkCandidates.excludedCount > 0 && (
                      <p className="mt-1 text-[11px] italic">
                        ({linkCandidates.excludedCount} membre
                        {linkCandidates.excludedCount > 1 ? 's' : ''} exclu
                        {linkCandidates.excludedCount > 1 ? 's' : ''} car déjà lié
                        {linkCandidates.excludedCount > 1 ? 's' : ''} ou générant une boucle.)
                      </p>
                    )}
                  </div>
                ) : (
                  linkCandidates.eligible.map((candidate) => {
                    const isPicked = targetPersonId === candidate.id;
                    return (
                      <button
                        key={candidate.id}
                        type="button"
                        onClick={() => {
                          setTargetPersonId(candidate.id);
                          setError(null);
                        }}
                        className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors ${
                          isPicked ? 'bg-sage-soft text-sage' : 'hover:bg-card'
                        }`}
                      >
                        {candidate.avatarUrl ? (
                          <img
                            src={candidate.avatarUrl}
                            alt=""
                            className="h-8 w-8 rounded-full border border-border object-cover shrink-0"
                          />
                        ) : (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold/35 bg-gold-soft font-serif text-[11px] font-semibold text-[#7E6034]">
                            {getInitials(candidate)}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-serif text-sm font-semibold text-ink">
                            {getDisplayName(candidate)}
                          </div>
                          <div className="truncate text-[11px] text-muted">
                            {formatLifespan(candidate)}
                            {candidate.birthPlace ? ` · ${candidate.birthPlace}` : ''}
                          </div>
                        </div>
                        {isPicked && (
                          <span className="rounded-full bg-sage px-2 py-0.5 text-[10px] font-semibold text-paper">
                            Choisi
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
              {linkCandidates.eligible.length > 0 && linkCandidates.excludedCount > 0 && (
                <p className="text-[11px] italic text-muted">
                  Les liens déjà existants ou susceptibles de créer une boucle généalogique sont
                  masqués ({linkCandidates.excludedCount}).
                </p>
              )}
            </div>
          )}

          {kind === 'spouse' && (
            <div className="rounded-xl border border-gold/35 bg-gold-soft/40 p-3.5 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-[0.1em] text-[#7E6034]">
                Détails de l'union
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <select
                  value={unionType}
                  onChange={(e) => setUnionType(e.target.value as UnionType)}
                  className="h-9 rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
                >
                  <option value="marriage">Mariage</option>
                  <option value="pacs">PACS</option>
                  <option value="partnership">Union libre</option>
                  <option value="divorced">Divorcé / Séparé</option>
                  <option value="unknown">Inconnu</option>
                </select>
                <input
                  type="text"
                  value={unionStartDateText}
                  onChange={(e) => setUnionStartDateText(e.target.value)}
                  placeholder="Date d'union"
                  className="h-9 rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
                />
                <input
                  type="text"
                  value={unionStartPlace}
                  onChange={(e) => setUnionStartPlace(e.target.value)}
                  placeholder="Lieu"
                  className="h-9 rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg border border-border bg-card px-4 text-xs font-medium text-ink hover:bg-paper"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 rounded-lg bg-sage px-4 text-xs font-medium text-paper hover:bg-sage-dark disabled:opacity-50"
            >
              {saving
                ? 'Enregistrement…'
                : mode === 'link'
                  ? 'Créer le lien'
                  : 'Ajouter à l’arbre'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
