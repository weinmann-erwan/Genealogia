import { Link2, Search, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { uploadAvatar } from '../services/storageService';
import type {
  CreateMemberPayload,
  Gender,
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

interface AddMemberModalProps {
  isOpen: boolean;
  people: Person[];
  unions: Union[];
  onClose: () => void;
  onCreate: (payload: CreateMemberPayload) => Promise<void>;
}

const ROLE_LABELS: Record<RelativeKind, string> = {
  parent: 'Parent',
  spouse: 'Conjoint',
  child: 'Enfant',
  sibling: 'Frère / Sœur',
};

export function AddMemberModal({ isOpen, people, unions, onClose, onCreate }: AddMemberModalProps) {
  const [firstName, setFirstName] = useState('');
  const [middleNames, setMiddleNames] = useState('');
  const [lastName, setLastName] = useState('');
  const [maidenName, setMaidenName] = useState('');
  const [gender, setGender] = useState<Gender>('U');
  const [isLiving, setIsLiving] = useState(true);
  const [birthDateText, setBirthDateText] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [deathDateText, setDeathDateText] = useState('');
  const [deathPlace, setDeathPlace] = useState('');
  const [occupation, setOccupation] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);

  // Section optionnelle de rattachement
  const [attachEnabled, setAttachEnabled] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [existingPersonId, setExistingPersonId] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<RelativeKind>('child');
  const [unionType, setUnionType] = useState<UnionType>('marriage');
  const [unionStartDateText, setUnionStartDateText] = useState('');
  const [unionStartPlace, setUnionStartPlace] = useState('');
  const [targetUnionId, setTargetUnionId] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFirstName('');
    setMiddleNames('');
    setLastName('');
    setMaidenName('');
    setGender('U');
    setIsLiving(true);
    setBirthDateText('');
    setBirthPlace('');
    setDeathDateText('');
    setDeathPlace('');
    setOccupation('');
    setAvatarUrl('');
    setPendingAvatarFile(null);
    setAvatarPreviewUrl(null);
    setAttachEnabled(false);
    setMemberQuery('');
    setExistingPersonId(people[0]?.id ?? '');
    setNewMemberRole('child');
    setUnionType('marriage');
    setUnionStartDateText('');
    setUnionStartPlace('');
    setTargetUnionId('');
    setError(null);
    setSaving(false);
  }, [isOpen, people]);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const filteredPeople = useMemo(() => {
    const q = normalizeForSearch(memberQuery);
    return people
      .filter((p) => {
        if (!q) return true;
        return normalizeForSearch(
          [p.firstName, p.middleNames, p.lastName, p.maidenName, p.birthPlace]
            .filter(Boolean)
            .join(' ')
        ).includes(q);
      })
      .sort((a, b) => a.lastName.localeCompare(b.lastName));
  }, [people, memberQuery]);

  const existingPersonUnions = useMemo(() => {
    if (!existingPersonId) return [];
    return unions.filter(
      (u) => u.partner1Id === existingPersonId || u.partner2Id === existingPersonId
    );
  }, [existingPersonId, unions]);

  useEffect(() => {
    if (existingPersonUnions.length > 0 && !targetUnionId) {
      setTargetUnionId(existingPersonUnions[0].id);
    } else if (existingPersonUnions.length === 0) {
      setTargetUnionId('');
    }
  }, [existingPersonUnions, targetUnionId]);

  useEffect(() => {
    if (!avatarPreviewUrl) return;
    return () => {
      URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  if (!isOpen) return null;

  const selectedTarget = existingPersonId ? peopleById.get(existingPersonId) : undefined;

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
    if (!firstName.trim() || !lastName.trim()) {
      setError('Veuillez renseigner au minimum le prénom et le nom.');
      return;
    }

    if (attachEnabled && !existingPersonId) {
      setError('Sélectionnez le membre existant auquel rattacher cette personne.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const personId = generateId();
      let avatarPath: string | undefined = avatarUrl.trim() || undefined;
      let resolvedAvatarUrl: string | undefined = avatarUrl.trim() || undefined;

      if (pendingAvatarFile) {
        const uploaded = await uploadAvatar(personId, pendingAvatarFile);
        avatarPath = uploaded.path;
        resolvedAvatarUrl = uploaded.signedUrl;
      }

      await onCreate({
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
          deathPlace: isLiving ? undefined : deathPlace.trim() || undefined,
          occupation: occupation.trim() || undefined,
          avatarPath,
          avatarUrl: resolvedAvatarUrl,
        },
        attach:
          attachEnabled && existingPersonId
            ? {
                existingPersonId,
                newMemberRole,
                unionType:
                  newMemberRole === 'spouse' || newMemberRole === 'parent' ? unionType : undefined,
                unionStartDateText:
                  newMemberRole === 'spouse' ? unionStartDateText.trim() || undefined : undefined,
                unionStartPlace:
                  newMemberRole === 'spouse' ? unionStartPlace.trim() || undefined : undefined,
                targetUnionId:
                  newMemberRole === 'child' && targetUnionId ? targetUnionId : undefined,
              }
            : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Ajouter un membre"
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal"
      >
        <div className="flex items-start justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">Ajouter un membre</h2>
            <p className="mt-0.5 text-xs text-muted">
              Créez une nouvelle fiche individuelle, libre ou directement rattachée à l’arbre.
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

        <form onSubmit={handleSubmit} className="max-h-[80vh] space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          {/* Identité */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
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
              <label className="mb-1 block text-xs font-medium text-muted">
                Prénoms secondaires
              </label>
              <input
                type="text"
                value={middleNames}
                onChange={(e) => setMiddleNames(e.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Nom <span className="text-gold">*</span>
              </label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Nom de naissance</label>
              <input
                type="text"
                value={maidenName}
                onChange={(e) => setMaidenName(e.target.value)}
                placeholder="Optionnel"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Genre</label>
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
          </div>

          {/* Dates & lieux */}
          <div className="rounded-xl border border-border bg-paper/60 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                Repères de vie
              </span>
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-muted">Date de naissance (libre)</label>
                <input
                  type="text"
                  value={birthDateText}
                  onChange={(e) => setBirthDateText(e.target.value)}
                  placeholder="Ex. 26 janvier 1934, vers 1902"
                  className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink focus:border-sage focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted">Lieu de naissance</label>
                <input
                  type="text"
                  value={birthPlace}
                  onChange={(e) => setBirthPlace(e.target.value)}
                  placeholder="Ex. Metz (57)"
                  className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink focus:border-sage focus:outline-none"
                />
              </div>
            </div>

            {!isLiving && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-muted">Date de décès (libre)</label>
                  <input
                    type="text"
                    value={deathDateText}
                    onChange={(e) => setDeathDateText(e.target.value)}
                    placeholder="Ex. 11 août 1989"
                    className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink focus:border-sage focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted">Lieu de décès</label>
                  <input
                    type="text"
                    value={deathPlace}
                    onChange={(e) => setDeathPlace(e.target.value)}
                    placeholder="Ex. Metz (57)"
                    className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink focus:border-sage focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Métier & Photo */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Métier</label>
              <input
                type="text"
                value={occupation}
                onChange={(e) => setOccupation(e.target.value)}
                placeholder="Optionnel"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Photo de profil (JPEG 800×800 vers Storage)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder={pendingAvatarFile ? pendingAvatarFile.name : 'https://…'}
                  className="h-10 flex-1 rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
                />
                <label className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-ink hover:bg-sage-soft/45">
                  <Upload className="h-3.5 w-3.5 text-sage" />
                  <span>Photo</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleAvatarUpload}
                  />
                </label>
              </div>
              {(avatarPreviewUrl || avatarUrl) && (
                <div className="mt-2 flex items-center gap-2.5">
                  <img
                    src={avatarPreviewUrl ?? avatarUrl}
                    alt="Aperçu"
                    className="h-9 w-9 rounded-full border border-border object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPendingAvatarFile(null);
                      setAvatarPreviewUrl(null);
                      setAvatarUrl('');
                    }}
                    className="text-[11px] text-muted hover:text-red-700"
                  >
                    Retirer la photo
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Section optionnelle : rattacher à un membre existant */}
          {people.length > 0 && (
            <div className="rounded-xl border border-gold/40 bg-gold-soft/30 p-4 space-y-3">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#6D5025]">
                  <Link2 className="h-3.5 w-3.5" />
                  Rattacher directement à un membre existant
                </span>
                <input
                  type="checkbox"
                  checked={attachEnabled}
                  onChange={(e) => setAttachEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-gold/60 accent-sage"
                />
              </label>

              {attachEnabled && (
                <div className="space-y-3 pt-1">
                  {/* Recherche et sélection du membre */}
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted" />
                      <input
                        type="text"
                        value={memberQuery}
                        onChange={(e) => setMemberQuery(e.target.value)}
                        placeholder="Filtrer les membres existants…"
                        className="h-9 w-full rounded-lg border border-border bg-card pl-8 pr-3 text-xs text-ink focus:border-sage focus:outline-none"
                      />
                    </div>
                    <div className="max-h-36 overflow-y-auto rounded-lg border border-border bg-card divide-y divide-border/60">
                      {filteredPeople.length === 0 ? (
                        <p className="px-3 py-3 text-center text-xs text-muted">
                          Aucun membre trouvé.
                        </p>
                      ) : (
                        filteredPeople.map((person) => {
                          const isSelected = existingPersonId === person.id;
                          return (
                            <button
                              key={person.id}
                              type="button"
                              onClick={() => {
                                setExistingPersonId(person.id);
                                setTargetUnionId('');
                              }}
                              className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors ${
                                isSelected ? 'bg-sage-soft text-sage font-medium' : 'hover:bg-paper'
                              }`}
                            >
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-gold/35 bg-gold-soft font-serif text-[10px] font-semibold text-[#7E6034]">
                                {getInitials(person)}
                              </span>
                              <span className="truncate font-serif text-[13px] text-ink">
                                {getDisplayName(person)}
                              </span>
                              <span className="ml-auto shrink-0 text-[11px] text-muted">
                                {formatLifespan(person)}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Type de lien */}
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-muted">
                      Rôle du nouveau membre par rapport à{' '}
                      <span className="font-semibold text-ink">
                        {selectedTarget ? getDisplayName(selectedTarget) : 'ce membre'}
                      </span>
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {(['parent', 'spouse', 'child', 'sibling'] as RelativeKind[]).map((role) => (
                        <button
                          key={role}
                          type="button"
                          onClick={() => setNewMemberRole(role)}
                          className={`h-8 rounded-lg border text-xs font-medium transition-colors ${
                            newMemberRole === role
                              ? 'border-sage bg-sage text-paper'
                              : 'border-border bg-card text-ink hover:bg-paper'
                          }`}
                        >
                          {ROLE_LABELS[role]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {selectedTarget && (
                    <p className="text-[11.5px] italic text-muted">
                      {firstName.trim() || 'Ce nouveau membre'} sera ajouté·e comme{' '}
                      <span className="font-medium text-ink">
                        {ROLE_LABELS[newMemberRole].toLowerCase()}
                      </span>{' '}
                      de <span className="font-medium text-ink">{getDisplayName(selectedTarget)}</span>.
                    </p>
                  )}

                  {newMemberRole === 'spouse' && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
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
                        placeholder="Lieu d'union"
                        className="h-9 rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
                      />
                    </div>
                  )}

                  {newMemberRole === 'child' && existingPersonUnions.length > 0 && (
                    <div>
                      <label className="mb-1 block text-xs text-muted">Rattacher à l'union</label>
                      <select
                        value={targetUnionId}
                        onChange={(e) => setTargetUnionId(e.target.value)}
                        className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
                      >
                        {existingPersonUnions.map((u) => {
                          const otherId =
                            u.partner1Id === existingPersonId ? u.partner2Id : u.partner1Id;
                          const other = otherId ? peopleById.get(otherId) : undefined;
                          return (
                            <option key={u.id} value={u.id}>
                              {other
                                ? `Avec ${getDisplayName(other)}${u.startDateText ? ` (${u.startDateText})` : ''}`
                                : 'Parent seul (sans autre parent renseigné)'}
                            </option>
                          );
                        })}
                        <option value="">Nouvelle union / autre parent inconnu</option>
                      </select>
                    </div>
                  )}
                </div>
              )}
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
              {saving ? 'Enregistrement…' : 'Ajouter à l’arbre'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
