import { Trash2, Upload, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { uploadAvatar } from '../services/storageService';
import type { Gender, Person } from '../types/genealogy';
import { extractYearFromText } from '../utils/formatters';

interface PersonFormModalProps {
  person: Person | null;
  onClose: () => void;
  onSave: (person: Person) => Promise<void>;
  onRequestDelete: (personId: string) => void;
}

export function PersonFormModal({
  person,
  onClose,
  onSave,
  onRequestDelete,
}: PersonFormModalProps) {
  const [firstName, setFirstName] = useState('');
  const [middleNames, setMiddleNames] = useState('');
  const [lastName, setLastName] = useState('');
  const [maidenName, setMaidenName] = useState('');
  const [gender, setGender] = useState<Gender>('U');
  const [isLiving, setIsLiving] = useState(true);
  const [birthDateText, setBirthDateText] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [deathDateText, setDeathDateText] = useState('');
  const [deathYear, setDeathYear] = useState('');
  const [deathPlace, setDeathPlace] = useState('');
  const [occupation, setOccupation] = useState('');
  const [avatarPath, setAvatarPath] = useState<string | undefined>(undefined);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [bio, setBio] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!person) return;
    setFirstName(person.firstName);
    setMiddleNames(person.middleNames ?? '');
    setLastName(person.lastName);
    setMaidenName(person.maidenName ?? '');
    setGender(person.gender);
    setIsLiving(person.isLiving);
    setBirthDateText(person.birthDateText ?? '');
    setBirthYear(person.birthYear ? String(person.birthYear) : '');
    setBirthPlace(person.birthPlace ?? '');
    setDeathDateText(person.deathDateText ?? '');
    setDeathYear(person.deathYear ? String(person.deathYear) : '');
    setDeathPlace(person.deathPlace ?? '');
    setOccupation(person.occupation ?? '');
    setAvatarPath(person.avatarPath);
    setAvatarUrl(person.avatarUrl ?? '');
    setPendingAvatarFile(null);
    setAvatarPreviewUrl(null);
    setBio(person.bio ?? '');
    setError(null);
    setSaving(false);
  }, [person]);

  useEffect(() => {
    if (!avatarPreviewUrl) return;
    return () => {
      URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  if (!person) return null;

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
      setError('Le prénom et le nom sont obligatoires.');
      return;
    }

    const parsedBirthYear = birthYear.trim()
      ? Number.parseInt(birthYear.trim(), 10)
      : extractYearFromText(birthDateText);
    const parsedDeathYear = isLiving
      ? undefined
      : deathYear.trim()
        ? Number.parseInt(deathYear.trim(), 10)
        : extractYearFromText(deathDateText);

    setSaving(true);
    setError(null);
    try {
      let nextAvatarPath = avatarPath;
      let nextAvatarUrl = avatarUrl.trim() || undefined;

      if (pendingAvatarFile) {
        const uploaded = await uploadAvatar(person.id, pendingAvatarFile);
        nextAvatarPath = uploaded.path;
        nextAvatarUrl = uploaded.signedUrl;
      } else if (nextAvatarUrl && nextAvatarUrl.startsWith('http') && !nextAvatarUrl.includes('/storage/v1/object/sign/')) {
        nextAvatarPath = nextAvatarUrl;
      } else if (!nextAvatarUrl) {
        nextAvatarPath = undefined;
      }

      await onSave({
        id: person.id,
        firstName: firstName.trim(),
        middleNames: middleNames.trim() || undefined,
        lastName: lastName.trim(),
        maidenName: maidenName.trim() || undefined,
        gender,
        isLiving,
        birthDateText: birthDateText.trim() || undefined,
        birthYear: Number.isFinite(parsedBirthYear) ? parsedBirthYear : undefined,
        birthPlace: birthPlace.trim() || undefined,
        birthLat: person.birthLat,
        birthLng: person.birthLng,
        deathDateText: isLiving ? undefined : deathDateText.trim() || undefined,
        deathYear: Number.isFinite(parsedDeathYear) ? parsedDeathYear : undefined,
        deathPlace: isLiving ? undefined : deathPlace.trim() || undefined,
        occupation: occupation.trim() || undefined,
        avatarPath: nextAvatarPath,
        avatarUrl: nextAvatarUrl,
        bio: bio.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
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
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl animate-modal"
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 className="font-serif text-xl font-semibold text-ink">Modifier la fiche complète</h2>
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">
                Prénom <span className="text-gold">*</span>
              </label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">
                Prénoms secondaires
              </label>
              <input
                type="text"
                value={middleNames}
                onChange={(e) => setMiddleNames(e.target.value)}
                placeholder="Ex. Martin"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Nom de naissance</label>
              <input
                type="text"
                value={maidenName}
                onChange={(e) => setMaidenName(e.target.value)}
                placeholder="Si différent"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Genre</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              >
                <option value="F">Femme (F)</option>
                <option value="M">Homme (M)</option>
                <option value="X">Non binaire (X)</option>
                <option value="U">Non renseigné (U)</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-paper/60 p-4 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-[0.1em] text-sage">
              Naissance
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-muted">Date (texte libre)</label>
                <input
                  type="text"
                  value={birthDateText}
                  onChange={(e) => {
                    const next = e.target.value;
                    setBirthDateText(next);
                    const detected = extractYearFromText(next);
                    if (detected && !birthYear) setBirthYear(String(detected));
                  }}
                  placeholder="Ex. 26 janvier 1934"
                  className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink focus:border-sage focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted">Année (tri)</label>
                <input
                  type="number"
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  placeholder="1934"
                  className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink focus:border-sage focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted">Lieu</label>
                <input
                  type="text"
                  value={birthPlace}
                  onChange={(e) => setBirthPlace(e.target.value)}
                  placeholder="Ville, département"
                  className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink focus:border-sage focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-paper/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-[0.1em] text-muted">
                Statut & Décès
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

            {!isLiving && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs text-muted">Date (texte libre)</label>
                  <input
                    type="text"
                    value={deathDateText}
                    onChange={(e) => {
                      const next = e.target.value;
                      setDeathDateText(next);
                      const detected = extractYearFromText(next);
                      if (detected && !deathYear) setDeathYear(String(detected));
                    }}
                    placeholder="Ex. 11 août 1989"
                    className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink focus:border-sage focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted">Année (tri)</label>
                  <input
                    type="number"
                    value={deathYear}
                    onChange={(e) => setDeathYear(e.target.value)}
                    placeholder="1989"
                    className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink focus:border-sage focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted">Lieu</label>
                  <input
                    type="text"
                    value={deathPlace}
                    onChange={(e) => setDeathPlace(e.target.value)}
                    placeholder="Ville"
                    className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-ink focus:border-sage focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">
                Profession / Métier
              </label>
              <input
                type="text"
                value={occupation}
                onChange={(e) => setOccupation(e.target.value)}
                placeholder="Ex. Archiviste"
                className="h-10 w-full rounded-lg border border-border bg-paper px-3 text-sm text-ink focus:border-sage focus:bg-card focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">
                Portrait (JPEG 800×800 vers Storage)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={avatarPath && !avatarPath.startsWith('http') ? '' : avatarUrl}
                  onChange={(e) => {
                    setAvatarUrl(e.target.value);
                    setAvatarPath(e.target.value.trim() || undefined);
                  }}
                  placeholder={
                    pendingAvatarFile
                      ? pendingAvatarFile.name
                      : avatarPath && !avatarPath.startsWith('http')
                        ? 'Stocké dans family-media'
                        : 'https://…'
                  }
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
                      setAvatarPath(undefined);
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

          <div>
            <label className="mb-1.5 block text-xs font-medium text-muted">Biographie</label>
            <textarea
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full rounded-lg border border-border bg-paper px-3 py-2.5 text-sm leading-relaxed text-ink focus:border-sage focus:bg-card focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestDelete(person.id);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Supprimer ce membre
            </button>

            <div className="flex items-center gap-2.5">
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
                {saving ? 'Sauvegarde…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
