import {
  AlertCircle,
  BookOpen,
  CalendarRange,
  Check,
  ChevronDown,
  Compass,
  Download,
  FileCode2,
  GitBranch,
  LogOut,
  Map as MapIcon,
  MapPin,
  MoreHorizontal,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppView, Person, SaveStatus } from '../types/genealogy';
import {
  formatLifespan,
  formatPrimaryLocation,
  getDisplayName,
  getInitials,
  normalizeForSearch,
} from '../utils/formatters';

interface TopBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  people: Person[];
  generationsCount: number;
  branchEndsCount: number;
  cleanupIssuesCount: number;
  saveStatus: SaveStatus;
  saveError?: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenAddMember: () => void;
  onOpenArchiveSearch: () => void;
  onOpenBranchEnds: () => void;
  onOpenLineagePicker: () => void;
  onOpenCleanup: () => void;
  onSelectSearchResult: (personId: string) => void;
  onExportJson: () => void;
  onTriggerImportJson: () => void;
  onExportGedcom: () => void;
  onTriggerImportGedcom: () => void;
  onResetDemo: () => void;
  onOpenClearTree: () => void;
  onSignOut: () => void;
  userEmail?: string;
}

const VIEW_OPTIONS: { id: AppView; label: string; icon: typeof GitBranch }[] = [
  { id: 'tree', label: 'Arbre', icon: GitBranch },
  { id: 'map', label: 'Carte', icon: MapIcon },
  { id: 'timeline', label: 'Frise', icon: CalendarRange },
];

export function TopBar({
  activeView,
  onChangeView,
  people,
  generationsCount,
  branchEndsCount,
  cleanupIssuesCount,
  saveStatus,
  saveError,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenAddMember,
  onOpenArchiveSearch,
  onOpenBranchEnds,
  onOpenLineagePicker,
  onOpenCleanup,
  onSelectSearchResult,
  onExportJson,
  onTriggerImportJson,
  onExportGedcom,
  onTriggerImportGedcom,
  onResetDemo,
  onOpenClearTree,
  onSignOut,
  userEmail,
}: TopBarProps) {
  const [query, setQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isTransferMenuOpen, setIsTransferMenuOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const searchWrapperRef = useRef<HTMLDivElement>(null);
  const transferMenuRef = useRef<HTMLDivElement>(null);
  const menuWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchWrapperRef.current && !searchWrapperRef.current.contains(target)) {
        setIsDropdownOpen(false);
      }
      if (transferMenuRef.current && !transferMenuRef.current.contains(target)) {
        setIsTransferMenuOpen(false);
      }
      if (menuWrapperRef.current && !menuWrapperRef.current.contains(target)) {
        setIsMenuOpen(false);
        setConfirmReset(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!confirmReset) return;
    const timer = window.setTimeout(() => setConfirmReset(false), 4500);
    return () => window.clearTimeout(timer);
  }, [confirmReset]);

  const results = useMemo(() => {
    const normalized = normalizeForSearch(query);
    if (!normalized) return [];

    return people
      .filter((person) => {
        const haystack = normalizeForSearch(
          [
            person.firstName,
            person.middleNames,
            person.lastName,
            person.maidenName,
            person.birthPlace,
            person.deathPlace,
            person.occupation,
          ]
            .filter(Boolean)
            .join(' ')
        );
        return haystack.includes(normalized);
      })
      .sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999))
      .slice(0, 8);
  }, [people, query]);

  const handlePickResult = (personId: string) => {
    onSelectSearchResult(personId);
    setQuery('');
    setIsDropdownOpen(false);
  };

  return (
    <header className="relative z-[500] flex h-[68px] shrink-0 items-center justify-between gap-2.5 border-b border-border bg-card/95 px-4 sm:px-5 backdrop-blur-md">
      {/* Identité éditoriale + statut cloud */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sage text-paper shadow-xs">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
            <circle cx="12" cy="6.5" r="2.6" stroke="currentColor" strokeWidth="1.7" />
            <circle cx="6.5" cy="17.5" r="2.4" stroke="#E0C38E" strokeWidth="1.7" />
            <circle cx="17.5" cy="17.5" r="2.4" stroke="#E0C38E" strokeWidth="1.7" />
            <path
              d="M12 9.1v3.2M12 12.3c0 1.8-5.5 1-5.5 2.8M12 12.3c0 1.8 5.5 1 5.5 2.8"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="leading-none">
          <h1 className="font-serif text-[19px] font-semibold tracking-tight text-ink">
            Lignées
          </h1>
          <div className="mt-1 flex items-center gap-1.5 text-[10px]">
            {saveStatus === 'error' ? (
              <span
                title={saveError ?? 'Erreur réseau ou de synchronisation'}
                className="inline-flex items-center gap-1 font-medium text-red-700"
              >
                <AlertCircle className="h-3 w-3" />
                <span className="hidden sm:inline">Erreur réseau</span>
              </span>
            ) : saveStatus === 'saving' ? (
              <span className="inline-flex items-center gap-1 text-muted">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold" />
                <span className="hidden sm:inline">Enregistrement...</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-muted">
                <Check className="h-3 w-3 text-sage" />
                <span className="hidden sm:inline">Synchronisé</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Sélecteur de vue (segmented control) : Arbre | Carte | Frise */}
      <nav
        aria-label="Vues de l'archive"
        className="flex shrink-0 items-center rounded-xl border border-border bg-paper p-0.5"
      >
        {VIEW_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const isActive = activeView === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeView(opt.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 sm:px-3 text-xs font-medium transition-all ${
                isActive
                  ? 'bg-card text-sage shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{opt.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Recherche instantanée */}
      <div ref={searchWrapperRef} className="relative hidden md:block w-full max-w-xs flex-1">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted" />
          <input
            type="text"
            value={query}
            onFocus={() => setIsDropdownOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsDropdownOpen(true);
            }}
            placeholder="Rechercher un nom, un lieu…"
            aria-label="Rechercher une personne"
            className="h-9 w-full rounded-full border border-border bg-paper pl-8.5 pr-8 text-xs text-ink placeholder:text-muted/80 transition-colors focus:border-sage focus:bg-card focus:outline-none focus:ring-2 focus:ring-sage/15"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Effacer la recherche"
              className="absolute right-2 rounded-full p-0.5 text-muted hover:bg-black/5 hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {isDropdownOpen && query.trim().length > 0 && (
          <div className="absolute left-0 right-0 top-[calc(100%+8px)] overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-float)] animate-modal">
            {results.length === 0 ? (
              <div className="px-4 py-5 text-center text-xs text-muted">
                Aucune fiche ne correspond à « {query.trim()} ».
              </div>
            ) : (
              <ul className="max-h-80 overflow-y-auto divide-y divide-border/70">
                {results.map((person) => {
                  const location = formatPrimaryLocation(person);
                  return (
                    <li key={person.id}>
                      <button
                        type="button"
                        onClick={() => handlePickResult(person.id)}
                        className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-sage-soft/60"
                      >
                        {person.avatarUrl ? (
                          <img
                            src={person.avatarUrl}
                            alt=""
                            className="h-8 w-8 rounded-full border border-border object-cover shrink-0"
                          />
                        ) : (
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold/30 bg-gold-soft font-serif text-xs font-semibold text-[#7E6034]">
                            {getInitials(person)}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-serif text-[14px] font-semibold text-ink">
                            {getDisplayName(person, false)}
                            {person.maidenName && (
                              <span className="ml-1.5 font-serif text-xs font-normal italic text-muted">
                                ({person.maidenName})
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-muted">
                            <span className="text-sage font-medium">{formatLifespan(person)}</span>
                            {location && (
                              <>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1 truncate">
                                  <MapPin className="h-3 w-3 shrink-0 text-gold" />
                                  {location}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Actions globales */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="hidden 2xl:flex items-center gap-1.5 rounded-full border border-border bg-paper px-3 py-1.5 text-[11px] text-muted">
          <span className="font-semibold text-ink">{people.length}</span>
          <span>ind.</span>
          <span className="text-gold">·</span>
          <span className="font-semibold text-ink">{generationsCount}</span>
          <span>gén.</span>
        </div>

        {/* Annuler / Rétablir */}
        <div className="flex items-center rounded-lg border border-border bg-paper p-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Annuler (Ctrl+Z / Cmd+Z)"
            aria-label="Annuler"
            className="flex h-8 w-8 items-center justify-center rounded-md text-ink transition-colors hover:bg-card disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Rétablir (Ctrl+Y / Cmd+Shift+Z)"
            aria-label="Rétablir"
            className="flex h-8 w-8 items-center justify-center rounded-md text-ink transition-colors hover:bg-card disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Badge Pistes à explorer (bouts de branches) */}
        <button
          type="button"
          onClick={onOpenBranchEnds}
          title="Voir les bouts de branches sans parents renseignés"
          className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-ink transition-colors hover:border-gold/60 hover:bg-gold-soft/45"
        >
          <Compass className="h-3.5 w-3.5 text-gold" />
          <span className="hidden 2xl:inline">Pistes à explorer</span>
          <span className="rounded-full bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-[#6D5025]">
            {branchEndsCount}
          </span>
        </button>

        {/* Bouton Rechercher dans les archives */}
        <button
          type="button"
          onClick={onOpenArchiveSearch}
          title="Rechercher dans les archives INSEE / MatchID"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gold/45 bg-gold-soft/55 px-2.5 text-xs font-medium text-[#6D5025] transition-colors hover:bg-gold-soft"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden 2xl:inline">Rechercher dans les archives</span>
        </button>

        {/* Bouton principal + Ajouter un membre */}
        <button
          type="button"
          onClick={onOpenAddMember}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sage px-3 text-xs font-semibold text-paper shadow-xs transition-colors hover:bg-sage-dark"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Ajouter un membre</span>
        </button>

        {/* Menu Import / Export (JSON + GEDCOM) */}
        <div ref={transferMenuRef} className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => {
              setIsTransferMenuOpen((prev) => !prev);
              setIsMenuOpen(false);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-ink transition-colors hover:border-sage/50 hover:bg-sage-soft/45"
          >
            <FileCode2 className="h-3.5 w-3.5 text-gold" />
            <span className="hidden xl:inline">Import / Export</span>
            <ChevronDown className="h-3 w-3 text-muted" />
          </button>

          {isTransferMenuOpen && (
            <div className="absolute right-0 top-[calc(100%+8px)] w-60 overflow-hidden rounded-xl border border-border bg-card py-1.5 shadow-[var(--shadow-float)] animate-modal">
              <div className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Sauvegarde Lignées
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsTransferMenuOpen(false);
                  onTriggerImportJson();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <Upload className="h-3.5 w-3.5 text-sage" />
                Importer JSON (.json)
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsTransferMenuOpen(false);
                  onExportJson();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <Download className="h-3.5 w-3.5 text-gold" />
                Exporter JSON (.json)
              </button>

              <div className="my-1.5 h-px bg-border" />

              <div className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Standard GEDCOM 5.5.1
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsTransferMenuOpen(false);
                  onTriggerImportGedcom();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <Upload className="h-3.5 w-3.5 text-sage" />
                Importer GEDCOM (.ged)
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsTransferMenuOpen(false);
                  onExportGedcom();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <Download className="h-3.5 w-3.5 text-gold" />
                Exporter GEDCOM (.ged)
              </button>
            </div>
          )}
        </div>

        {/* Menu options secondaires / compte */}
        <div ref={menuWrapperRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setIsMenuOpen((prev) => !prev);
              setIsTransferMenuOpen(false);
              setConfirmReset(false);
            }}
            aria-label="Plus d'options"
            title="Options de l'arbre"
            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-ink transition-colors hover:bg-paper"
          >
            <MoreHorizontal className="h-4 w-4" />
            {cleanupIssuesCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-gold"
              />
            )}
          </button>

          {isMenuOpen && (
            <div className="absolute right-0 top-[calc(100%+8px)] w-56 overflow-hidden rounded-xl border border-border bg-card py-1.5 shadow-[var(--shadow-float)] animate-modal">
              <div className="sm:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onTriggerImportJson();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
                >
                  <Upload className="h-3.5 w-3.5 text-sage" />
                  Importer JSON (.json)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onExportJson();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
                >
                  <Download className="h-3.5 w-3.5 text-gold" />
                  Exporter JSON (.json)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onTriggerImportGedcom();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
                >
                  <Upload className="h-3.5 w-3.5 text-sage" />
                  Importer GEDCOM (.ged)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onExportGedcom();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
                >
                  <Download className="h-3.5 w-3.5 text-gold" />
                  Exporter GEDCOM (.ged)
                </button>
                <div className="my-1 h-px bg-border" />
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenLineagePicker();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <BookOpen className="h-3.5 w-3.5 text-gold" />
                Récits de lignée
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenCleanup();
                }}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Sparkles className="h-3.5 w-3.5 text-sage" />
                  Nettoyer l'arbre
                </span>
                {cleanupIssuesCount > 0 && (
                  <span className="rounded-full bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-[#6D5025]">
                    {cleanupIssuesCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!confirmReset) {
                    setConfirmReset(true);
                    return;
                  }
                  setConfirmReset(false);
                  setIsMenuOpen(false);
                  onResetDemo();
                }}
                className={`flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium transition-colors ${
                  confirmReset ? 'bg-gold-soft text-[#6D5025]' : 'text-ink hover:bg-paper'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5 text-gold" />
                {confirmReset ? 'Cliquer pour confirmer' : "Restaurer l'exemple"}
              </button>

              <div className="my-1 h-px bg-border" />

              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenClearTree();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Vider l'arbre
              </button>

              <div className="my-1 h-px bg-border" />

              {userEmail && (
                <div className="truncate px-3.5 py-1 text-[10.5px] text-muted" title={userEmail}>
                  {userEmail}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  onSignOut();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <LogOut className="h-3.5 w-3.5 text-sage" />
                Se déconnecter
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
