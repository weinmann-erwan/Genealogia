import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MatchIdSearchError,
  buildInseeMediaItem,
  extractCityAndDept,
  findDuplicatePerson,
  searchMatchId,
  type MatchIdPerson,
  type MatchIdSearchParams,
} from '../services/matchIdService';
import type { MediaItem, Person, RelativeKind } from '../types/genealogy';
import {
  buildGallicaUrl,
  buildGeneanetUrl,
  buildMemoireDesHommesUrl,
} from '../utils/archiveLinks';
import { getDisplayName } from '../utils/formatters';

export type ArchiveAddKind = RelativeKind | 'standalone';
type PresetMode = 'verify' | 'parents' | 'siblings' | 'custom';

interface ArchiveSearchPanelProps {
  /** Personne courante si ouvert depuis PersonDrawer ; null en recherche libre */
  contextPerson: Person | null;
  people: Person[];
  compact?: boolean;
  onSelectPerson: (personId: string) => void;
  onCompletePerson: (updatedPerson: Person, inseeMedia: Omit<MediaItem, 'id'>) => Promise<void>;
  onAddRecord: (
    record: MatchIdPerson,
    linkKind: ArchiveAddKind,
    sourcePersonId?: string
  ) => Promise<void>;
  onOpenMairieRequest: (person: Person, certificateId?: string) => void;
}

interface CompareField {
  key: 'middleNames' | 'birthDate' | 'birthPlace' | 'birthCoords' | 'deathDate' | 'deathPlace' | 'status';
  label: string;
  currentValue: string;
  inseeValue: string;
  differs: boolean;
}

function cleanPlaceholder(val?: string): string {
  if (!val) return '';
  return val.trim().startsWith('[') ? '' : val.trim();
}

export function ArchiveSearchPanel({
  contextPerson,
  people,
  compact = false,
  onSelectPerson,
  onCompletePerson,
  onAddRecord,
  onOpenMairieRequest,
}: ArchiveSearchPanelProps) {
  const [presetMode, setPresetMode] = useState<PresetMode>(contextPerson ? 'verify' : 'custom');
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [birthCity, setBirthCity] = useState('');
  const [birthDepartment, setBirthDepartment] = useState('');
  const [birthYearFrom, setBirthYearFrom] = useState('');
  const [birthYearTo, setBirthYearTo] = useState('');
  const [deathYear, setDeathYear] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; fallbackUrl: string } | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [total, setTotal] = useState(0);
  const [results, setResults] = useState<MatchIdPerson[]>([]);
  const [webFallbackUrl, setWebFallbackUrl] = useState<string>('');

  // Menu déroulant "+ Ajouter à l'arbre"
  const [openAddMenuId, setOpenAddMenuId] = useState<string | null>(null);
  const [busyRecordId, setBusyRecordId] = useState<string | null>(null);

  // Vue de comparaison "Compléter [Prénom]"
  const [comparingRecord, setComparingRecord] = useState<MatchIdPerson | null>(null);
  const [selectedFields, setSelectedFields] = useState<Record<string, boolean>>({});
  const [applyingCompletion, setApplyingCompletion] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const lastSearchAtRef = useRef<number>(0);

  const applyPreset = (mode: PresetMode, person: Person | null) => {
    setPresetMode(mode);
    setError(null);
    setComparingRecord(null);
    setOpenAddMenuId(null);

    if (!person) {
      setLastName('');
      setFirstName('');
      setBirthCity('');
      setBirthDepartment('');
      setBirthYearFrom('');
      setBirthYearTo('');
      setDeathYear('');
      return;
    }

    const baseLast = cleanPlaceholder(person.maidenName || person.lastName);
    const baseFirst = cleanPlaceholder(person.firstName);
    const { city, departmentCode } = extractCityAndDept(person.birthPlace);

    if (mode === 'verify') {
      setLastName(baseLast);
      setFirstName(baseFirst);
      setBirthCity(city ?? '');
      setBirthDepartment(departmentCode ?? '');
      setBirthYearFrom(person.birthYear ? String(person.birthYear) : '');
      setBirthYearTo(person.birthYear ? String(person.birthYear) : '');
      setDeathYear(person.deathYear ? String(person.deathYear) : '');
    } else if (mode === 'parents') {
      setLastName(baseLast);
      setFirstName('');
      setBirthCity(city ?? '');
      setBirthDepartment(departmentCode ?? '');
      setBirthYearFrom(person.birthYear ? String(person.birthYear - 45) : '');
      setBirthYearTo(person.birthYear ? String(person.birthYear - 18) : '');
      setDeathYear('');
    } else if (mode === 'siblings') {
      setLastName(baseLast);
      setFirstName('');
      setBirthCity(city ?? '');
      setBirthDepartment(departmentCode ?? '');
      setBirthYearFrom(person.birthYear ? String(person.birthYear - 15) : '');
      setBirthYearTo(person.birthYear ? String(person.birthYear + 15) : '');
      setDeathYear('');
    }
  };

  useEffect(() => {
    applyPreset(contextPerson ? 'verify' : 'custom', contextPerson);
    setResults([]);
    setHasSearched(false);
    setTotal(0);
    setError(null);
  }, [contextPerson?.id]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const compareFields = useMemo<CompareField[]>(() => {
    if (!contextPerson || !comparingRecord) return [];
    const r = comparingRecord;
    const p = contextPerson;

    const currentCoords =
      typeof p.birthLat === 'number' && typeof p.birthLng === 'number'
        ? `${p.birthLat.toFixed(4)}, ${p.birthLng.toFixed(4)}`
        : '—';
    const inseeCoords =
      typeof r.birthLat === 'number' && typeof r.birthLng === 'number'
        ? `${r.birthLat.toFixed(4)}, ${r.birthLng.toFixed(4)}`
        : '—';

    return [
      {
        key: 'middleNames',
        label: 'Prénoms secondaires',
        currentValue: p.middleNames || '—',
        inseeValue: r.middleNames || '—',
        differs: Boolean(r.middleNames) && r.middleNames !== p.middleNames,
      },
      {
        key: 'birthDate',
        label: 'Date de naissance',
        currentValue: p.birthDateText || (p.birthYear ? String(p.birthYear) : '—'),
        inseeValue: r.birthDateText || (r.birthYear ? String(r.birthYear) : '—'),
        differs: Boolean(r.birthDateText) && r.birthDateText !== p.birthDateText,
      },
      {
        key: 'birthPlace',
        label: 'Lieu de naissance',
        currentValue: p.birthPlace || '—',
        inseeValue: r.birthPlace || '—',
        differs: Boolean(r.birthPlace) && r.birthPlace !== p.birthPlace,
      },
      {
        key: 'birthCoords',
        label: 'Coordonnées GPS',
        currentValue: currentCoords,
        inseeValue: inseeCoords,
        differs: typeof r.birthLat === 'number' && typeof r.birthLng === 'number' && inseeCoords !== currentCoords,
      },
      {
        key: 'deathDate',
        label: 'Date de décès',
        currentValue: p.deathDateText || (p.deathYear ? String(p.deathYear) : '—'),
        inseeValue: r.deathDateText || (r.deathYear ? String(r.deathYear) : '—'),
        differs: Boolean(r.deathDateText) && r.deathDateText !== p.deathDateText,
      },
      {
        key: 'deathPlace',
        label: 'Lieu de décès',
        currentValue: p.deathPlace || '—',
        inseeValue: r.deathPlace || '—',
        differs: Boolean(r.deathPlace) && r.deathPlace !== p.deathPlace,
      },
      {
        key: 'status',
        label: 'Statut',
        currentValue: p.isLiving ? 'En vie' : 'Décédé·e',
        inseeValue: 'Décédé·e',
        differs: p.isLiving,
      },
    ];
  }, [contextPerson, comparingRecord]);

  const openComparison = (record: MatchIdPerson) => {
    setComparingRecord(record);
    setOpenAddMenuId(null);
    if (!contextPerson) return;

    const defaults: Record<string, boolean> = {};
    if (record.middleNames && record.middleNames !== contextPerson.middleNames) defaults.middleNames = true;
    if (record.birthDateText && record.birthDateText !== contextPerson.birthDateText) defaults.birthDate = true;
    if (record.birthPlace && record.birthPlace !== contextPerson.birthPlace) defaults.birthPlace = true;
    if (typeof record.birthLat === 'number' && typeof record.birthLng === 'number') defaults.birthCoords = true;
    if (record.deathDateText && record.deathDateText !== contextPerson.deathDateText) defaults.deathDate = true;
    if (record.deathPlace && record.deathPlace !== contextPerson.deathPlace) defaults.deathPlace = true;
    if (contextPerson.isLiving) defaults.status = true;
    setSelectedFields(defaults);
  };

  const handleApplyCompletion = async () => {
    if (!contextPerson || !comparingRecord) return;
    setApplyingCompletion(true);
    try {
      const updated: Person = { ...contextPerson };
      if (selectedFields.middleNames && comparingRecord.middleNames) {
        updated.middleNames = comparingRecord.middleNames;
      }
      if (selectedFields.birthDate && comparingRecord.birthDateText) {
        updated.birthDateText = comparingRecord.birthDateText;
        updated.birthYear = comparingRecord.birthYear;
      }
      if (selectedFields.birthPlace && comparingRecord.birthPlace) {
        updated.birthPlace = comparingRecord.birthPlace;
      }
      if (
        selectedFields.birthCoords &&
        typeof comparingRecord.birthLat === 'number' &&
        typeof comparingRecord.birthLng === 'number'
      ) {
        updated.birthLat = comparingRecord.birthLat;
        updated.birthLng = comparingRecord.birthLng;
      }
      if (selectedFields.status) {
        updated.isLiving = false;
      }
      if (selectedFields.deathDate && comparingRecord.deathDateText) {
        updated.isLiving = false;
        updated.deathDateText = comparingRecord.deathDateText;
        updated.deathYear = comparingRecord.deathYear;
      }
      if (selectedFields.deathPlace && comparingRecord.deathPlace) {
        updated.isLiving = false;
        updated.deathPlace = comparingRecord.deathPlace;
      }

      const inseeMedia = buildInseeMediaItem(contextPerson.id, comparingRecord);
      await onCompletePerson(updated, inseeMedia);
      setComparingRecord(null);
    } finally {
      setApplyingCompletion(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lastName.trim() && !firstName.trim()) {
      setError({
        message: 'Veuillez renseigner au moins un nom ou un prénom.',
        fallbackUrl: 'https://deces.matchid.io/search',
      });
      return;
    }

    // Garde anti-rafale (500 ms minimum entre deux appels manuels)
    const now = Date.now();
    if (now - lastSearchAtRef.current < 500) return;
    lastSearchAtRef.current = now;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const params: MatchIdSearchParams = {
      lastName: lastName.trim() || undefined,
      firstName: firstName.trim() || undefined,
      birthCity: birthCity.trim() || undefined,
      birthDepartment: birthDepartment.trim() || undefined,
      birthYearFrom: birthYearFrom.trim() || undefined,
      birthYearTo: birthYearTo.trim() || undefined,
      deathYear: deathYear.trim() || undefined,
      fuzzy: true,
      size: 20,
    };

    setLoading(true);
    setError(null);
    setComparingRecord(null);
    setOpenAddMenuId(null);

    try {
      const response = await searchMatchId(params, controller.signal);
      setResults(response.persons);
      setTotal(response.total);
      setWebFallbackUrl(response.webFallbackUrl);
      setHasSearched(true);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof MatchIdSearchError) {
        setError({ message: err.message, fallbackUrl: err.webFallbackUrl });
      } else {
        setError({
          message: "Une erreur inattendue est survenue lors de la recherche INSEE.",
          fallbackUrl: 'https://deces.matchid.io/search',
        });
      }
      setResults([]);
      setHasSearched(true);
    } finally {
      setLoading(false);
    }
  };

  const handleAddClick = async (record: MatchIdPerson, linkKind: ArchiveAddKind) => {
    setOpenAddMenuId(null);
    setBusyRecordId(record.id);
    try {
      await onAddRecord(record, linkKind, contextPerson?.id);
    } finally {
      setBusyRecordId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* 3 modes pré-remplis en 1 clic quand ouvert depuis une fiche */}
      {contextPerson && (
        <div className="space-y-2">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
            Modes de recherche rapide (INSEE)
          </p>
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('verify', contextPerson)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                presetMode === 'verify'
                  ? 'border-sage bg-sage-soft text-sage'
                  : 'border-border bg-paper/70 text-ink hover:border-sage/45'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Vérifier / Compléter cette fiche</span>
            </button>
            <button
              type="button"
              onClick={() => applyPreset('parents', contextPerson)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                presetMode === 'parents'
                  ? 'border-sage bg-sage-soft text-sage'
                  : 'border-border bg-paper/70 text-ink hover:border-sage/45'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-gold" />
              <span>Chercher ses parents potentiels (INSEE)</span>
            </button>
            <button
              type="button"
              onClick={() => applyPreset('siblings', contextPerson)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                presetMode === 'siblings'
                  ? 'border-sage bg-sage-soft text-sage'
                  : 'border-border bg-paper/70 text-ink hover:border-sage/45'
              }`}
            >
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span>Chercher sa fratrie potentielle</span>
            </button>
          </div>

          {presetMode === 'parents' && (
            <div className="flex items-start gap-2 rounded-xl border border-gold/40 bg-gold-soft/50 p-3 text-[11px] leading-relaxed text-[#6D5025]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                La base INSEE recense uniquement les personnes <strong>décédées depuis 1970</strong>{' '}
                et ne prouve jamais le lien de parenté. Elle permet de repérer des pistes à
                confirmer ensuite par une copie intégrale d’acte en mairie.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Formulaire contrôlé MatchID */}
      <form
        onSubmit={(e) => void handleSearch(e)}
        className="space-y-3 rounded-xl border border-border bg-paper/70 p-3.5"
      >
        <div className={`grid gap-2.5 ${compact ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">Nom de famille</label>
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Ex. Weinmann"
              className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">Prénom</label>
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Optionnel"
              className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-muted">Ville de naissance</label>
            <input
              type="text"
              value={birthCity}
              onChange={(e) => setBirthCity(e.target.value)}
              placeholder="Ex. Metz"
              className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">Dépt.</label>
            <input
              type="text"
              value={birthDepartment}
              onChange={(e) => setBirthDepartment(e.target.value)}
              placeholder="57"
              className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">Né de</label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={birthYearFrom}
              onChange={(e) => setBirthYearFrom(e.target.value.replace(/\D/g, ''))}
              placeholder="1890"
              className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">Né à</label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={birthYearTo}
              onChange={(e) => setBirthYearTo(e.target.value.replace(/\D/g, ''))}
              placeholder="1935"
              className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted">Décès (an)</label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={deathYear}
              onChange={(e) => setDeathYear(e.target.value.replace(/\D/g, ''))}
              placeholder="1989"
              className="h-9 w-full rounded-lg border border-border bg-card px-2.5 text-xs text-ink focus:border-sage focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-semibold text-paper transition-colors hover:bg-sage-dark disabled:opacity-55"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
          {loading ? 'Recherche dans l’index INSEE…' : 'Lancer la recherche'}
        </button>
      </form>

      {/* Erreur réseau / CORS avec lien fallback */}
      {error && (
        <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-xs text-red-900">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <span>{error.message}</span>
          </div>
          <a
            href={error.fallbackUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-red-800 hover:bg-red-50"
          >
            <ExternalLink className="h-3 w-3" />
            Ouvrir la recherche sur deces.matchid.io
          </a>
        </div>
      )}

      {/* Mini-vue de comparaison côte à côte : Actuel vs INSEE */}
      {contextPerson && comparingRecord && (
        <div className="space-y-3 rounded-xl border-2 border-sage/45 bg-card p-4 shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="font-serif text-sm font-semibold text-ink">
                Compléter {contextPerson.firstName} avec l’INSEE
              </h4>
              <p className="text-[11px] text-muted">
                Cochez les champs à importer (la référence d’acte INSEE sera ajoutée aux archives).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setComparingRecord(null)}
              className="text-[11px] text-muted hover:text-ink"
            >
              Annuler
            </button>
          </div>

          <div className="divide-y divide-border/70 rounded-lg border border-border bg-paper/55">
            {compareFields.map((field) => {
              const disabled = field.inseeValue === '—';
              const checked = Boolean(selectedFields[field.key]) && !disabled;
              return (
                <label
                  key={field.key}
                  className={`flex items-start gap-2.5 px-3 py-2 text-[11.5px] ${
                    disabled ? 'opacity-45' : 'cursor-pointer hover:bg-card/80'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={checked}
                    onChange={(e) =>
                      setSelectedFields((prev) => ({ ...prev, [field.key]: e.target.checked }))
                    }
                    className="mt-0.5 accent-sage"
                  />
                  <div className="min-w-0 flex-1 grid grid-cols-2 gap-2">
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-muted">
                        {field.label} (actuel)
                      </span>
                      <span className="text-ink/80">{field.currentValue}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-sage">
                        INSEE {field.differs ? '• nouv.' : ''}
                      </span>
                      <span className="font-medium text-ink">{field.inseeValue}</span>
                    </div>
                  </div>
                </label>
              );
            })}
          </div>

          <button
            type="button"
            disabled={applyingCompletion}
            onClick={() => void handleApplyCompletion()}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-semibold text-paper hover:bg-sage-dark disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            {applyingCompletion ? 'Enregistrement…' : 'Appliquer la sélection & archiver la réf.'}
          </button>
        </div>
      )}

      {/* Résultats MatchID */}
      {hasSearched && !loading && !error && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-muted">
            <span>
              <strong className="text-ink">{total}</strong> résultat{total > 1 ? 's' : ''} INSEE
              {total > results.length ? ` (${results.length} affichés)` : ''}
            </span>
            {webFallbackUrl && (
              <a
                href={webFallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sage hover:underline"
              >
                Voir sur MatchID
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {results.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-strong bg-paper/50 px-4 py-6 text-center text-xs text-muted">
              Aucun décès INSEE trouvé pour ces critères. Essayez d’élargir la tranche d’années ou
              de retirer le prénom.
            </div>
          ) : (
            <div className="space-y-2.5">
              {results.map((record) => {
                const fullName = [record.firstName, record.middleNames, record.lastName]
                  .filter(Boolean)
                  .join(' ');
                const duplicate = findDuplicatePerson(record, people);
                const isSameAsContext = duplicate && contextPerson && duplicate.id === contextPerson.id;
                const isBusy = busyRecordId === record.id;

                return (
                  <article
                    key={record.id}
                    className="rounded-xl border border-border bg-card p-3.5 shadow-xs space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="font-serif text-[15px] font-semibold leading-snug text-ink">
                          {fullName}
                        </h4>
                        <p className="mt-0.5 text-xs font-medium text-sage">
                          {record.birthYear ?? '?'} – {record.deathYear ?? '?'}
                          {typeof record.age === 'number' && (
                            <span className="ml-1.5 font-normal text-muted">
                              ({record.age} ans)
                            </span>
                          )}
                        </p>
                      </div>

                      {typeof record.birthLat === 'number' && typeof record.birthLng === 'number' && (
                        <span
                          title="Coordonnées GPS incluses (ajout direct sur la carte)"
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-medium text-sage"
                        >
                          <MapPin className="h-2.5 w-2.5" />
                          GPS
                        </span>
                      )}
                    </div>

                    <div className="space-y-0.5 text-[11.5px] text-muted">
                      <p>
                        {record.birthPlace || 'Lieu de naissance inconnu'} →{' '}
                        {record.deathPlace || 'Lieu de décès inconnu'}
                      </p>
                      {record.certificateId && (
                        <p className="text-[11px] font-medium text-[#7E6034]">
                          Acte de décès n° {record.certificateId}
                        </p>
                      )}
                    </div>

                    {duplicate && !isSameAsContext && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-gold/40 bg-gold-soft/45 px-2.5 py-1.5 text-[11px] text-[#6D5025]">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          Doublon possible : {getDisplayName(duplicate)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectPerson(duplicate.id)}
                          className="shrink-0 font-semibold underline"
                        >
                          Voir
                        </button>
                      </div>
                    )}

                    {/* Actions directes */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {contextPerson && (
                        <button
                          type="button"
                          onClick={() => openComparison(record)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sage/35 bg-sage-soft/55 px-2.5 text-[11.5px] font-medium text-sage transition-colors hover:bg-sage hover:text-paper"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Compléter {contextPerson.firstName}
                        </button>
                      )}

                      {contextPerson ? (
                        <div className="relative">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setOpenAddMenuId((prev) => (prev === record.id ? null : record.id))
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-sage px-2.5 text-[11.5px] font-semibold text-paper transition-colors hover:bg-sage-dark disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" />
                            )}
                            Ajouter à l'arbre
                            <ChevronDown className="h-3 w-3" />
                          </button>

                          {openAddMenuId === record.id && (
                            <div className="absolute left-0 top-[calc(100%+4px)] z-30 w-56 overflow-hidden rounded-xl border border-border bg-card py-1 shadow-[var(--shadow-float)]">
                              {[
                                { kind: 'parent' as const, label: 'Ajouter comme Parent' },
                                { kind: 'sibling' as const, label: 'Ajouter comme Frère / Sœur' },
                                { kind: 'spouse' as const, label: 'Ajouter comme Conjoint' },
                                { kind: 'child' as const, label: 'Ajouter comme Enfant' },
                                {
                                  kind: 'standalone' as const,
                                  label: 'Personne indépendante (piste)',
                                },
                              ].map((opt) => (
                                <button
                                  key={opt.kind}
                                  type="button"
                                  onClick={() => void handleAddClick(record, opt.kind)}
                                  className="flex w-full items-center px-3 py-2 text-left text-xs text-ink hover:bg-sage-soft/60 hover:text-sage"
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAddClick(record, 'standalone')}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-sage px-3 text-[11.5px] font-semibold text-paper transition-colors hover:bg-sage-dark disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          Ajouter à l'arbre
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Section « Autres archives (Liens pré-remplis) » */}
      {contextPerson && (
        <section className="space-y-2.5 border-t border-border pt-4">
          <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
            Autres archives (liens pré-remplis)
          </h3>

          <div className="grid grid-cols-1 gap-2">
            <a
              href={buildGeneanetUrl(contextPerson)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-paper/65 px-3.5 py-2.5 transition-colors hover:border-sage/50 hover:bg-sage-soft/40"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Users className="h-4 w-4 shrink-0 text-sage" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink">Geneanet</p>
                  <p className="truncate text-[11px] text-muted">
                    Arbres publics et relevés collaboratifs
                  </p>
                </div>
              </div>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted" />
            </a>

            <a
              href={buildGallicaUrl(contextPerson)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-paper/65 px-3.5 py-2.5 transition-colors hover:border-sage/50 hover:bg-sage-soft/40"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <BookOpen className="h-4 w-4 shrink-0 text-gold" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink">Gallica / RetroNews (BnF)</p>
                  <p className="truncate text-[11px] text-muted">
                    Presse ancienne et archives numérisées
                  </p>
                </div>
              </div>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted" />
            </a>

            {typeof contextPerson.birthYear === 'number' && contextPerson.birthYear < 1925 && (
              <a
                href={buildMemoireDesHommesUrl(contextPerson)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-paper/65 px-3.5 py-2.5 transition-colors hover:border-sage/50 hover:bg-sage-soft/40"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-[#7E6034]" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">Mémoire des Hommes</p>
                    <p className="truncate text-[11px] text-muted">
                      Fiches militaires et conflits (né avant 1925)
                    </p>
                  </div>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted" />
              </a>
            )}

            <button
              type="button"
              onClick={() => onOpenMairieRequest(contextPerson)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-gold/45 bg-gold-soft/45 px-3.5 py-2.5 text-left transition-colors hover:bg-gold-soft/80"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText className="h-4 w-4 shrink-0 text-[#7E6034]" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-ink">
                    Demander l'acte officiel en mairie
                  </p>
                  <p className="truncate text-[11px] text-muted">
                    Modèle prêt à copier + lien service-public.fr
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-[11px] font-semibold text-[#7E6034]">Modèle</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
