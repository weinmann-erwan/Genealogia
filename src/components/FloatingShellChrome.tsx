import {
  Archive,
  BookOpen,
  CalendarRange,
  Compass,
  Download,
  GitBranch,
  LogOut,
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
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AppView, SaveStatus } from '../types/genealogy';

interface FloatingShellChromeProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  peopleCount: number;
  generationsCount: number;
  branchEndsCount: number;
  cleanupIssuesCount: number;
  saveStatus: SaveStatus;
  saveError?: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenCommandPalette: () => void;
  onOpenAddMember: () => void;
  onOpenArchiveSearch: () => void;
  onOpenBranchEnds: () => void;
  onOpenLineagePicker: () => void;
  onOpenCleanup: () => void;
  onExportJson: () => void;
  onTriggerImportJson: () => void;
  onExportGedcom: () => void;
  onTriggerImportGedcom: () => void;
  onResetDemo: () => void;
  onOpenClearTree: () => void;
  onSignOut: () => void;
  userEmail?: string;
}

const DOCK_ITEMS: { id: AppView; label: string; icon: typeof GitBranch }[] = [
  { id: 'tree', label: 'Arbre', icon: GitBranch },
  { id: 'archives', label: 'Archives', icon: Archive },
  { id: 'timeline', label: 'Frise', icon: CalendarRange },
  { id: 'map', label: 'Lieux', icon: MapPin },
  { id: 'stories', label: 'Récits', icon: BookOpen },
];

export function FloatingShellChrome({
  activeView,
  onChangeView,
  peopleCount,
  generationsCount,
  branchEndsCount,
  cleanupIssuesCount,
  saveStatus,
  saveError,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenCommandPalette,
  onOpenAddMember,
  onOpenArchiveSearch,
  onOpenBranchEnds,
  onOpenLineagePicker,
  onOpenCleanup,
  onExportJson,
  onTriggerImportJson,
  onExportGedcom,
  onTriggerImportGedcom,
  onResetDemo,
  onOpenClearTree,
  onSignOut,
  userEmail,
}: FloatingShellChromeProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setConfirmReset(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!confirmReset) return;
    const timer = window.setTimeout(() => setConfirmReset(false), 4500);
    return () => window.clearTimeout(timer);
  }, [confirmReset]);

  const syncDotClass =
    saveStatus === 'error'
      ? 'bg-red-600'
      : saveStatus === 'saving'
        ? 'bg-gold animate-pulse'
        : 'bg-sage';

  const syncTitle =
    saveStatus === 'error'
      ? saveError || 'Erreur réseau Supabase'
      : saveStatus === 'saving'
        ? 'Enregistrement dans Supabase…'
        : 'Synchronisé avec Supabase';

  return (
    <>
      {/* Haut gauche : Titre discret + pastille sync + micro Undo/Redo */}
      <div className="no-print pointer-events-none fixed left-5 top-4 z-[400] flex items-center gap-3">
        <div className="group pointer-events-auto flex items-center gap-2 rounded-full border border-transparent px-1 py-0.5 transition-colors hover:border-border/80 hover:bg-card/85 hover:backdrop-blur-md">
          <h1 className="font-serif text-[23px] font-medium leading-none tracking-tight text-ink">
            Lignées
          </h1>
          <span
            title={syncTitle}
            aria-label={syncTitle}
            className={`h-2 w-2 rounded-full transition-colors ${syncDotClass}`}
          />
          <span className="hidden max-w-0 overflow-hidden whitespace-nowrap text-[10.5px] text-muted transition-all duration-200 group-hover:max-w-[140px] group-hover:pr-2 sm:inline-block">
            {saveStatus === 'error'
              ? 'Erreur réseau'
              : saveStatus === 'saving'
                ? 'Enregistrement…'
                : `${peopleCount} ind. · ${generationsCount} gén.`}
          </span>
        </div>

        {(canUndo || canRedo) && (
          <div className="pointer-events-auto flex items-center rounded-full border border-border/80 bg-card/85 p-0.5 shadow-xs backdrop-blur-md">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Annuler (⌘Z)"
              aria-label="Annuler"
              className="flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-paper disabled:opacity-30"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Rétablir (⌘⇧Z)"
              aria-label="Rétablir"
              className="flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-paper disabled:opacity-30"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Haut droite : Pill Rechercher ⌘K + bouton rond paramètres */}
      <div className="no-print pointer-events-auto fixed right-5 top-4 z-[400] flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="inline-flex h-9 items-center gap-2.5 rounded-full border border-border bg-card/90 px-3.5 text-xs text-muted shadow-[var(--shadow-card)] backdrop-blur-md transition-colors hover:border-border-strong hover:text-ink"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Rechercher</span>
          <kbd className="hidden sm:inline-flex rounded border border-border bg-paper px-1.5 py-0.5 text-[10px] font-medium text-muted">
            ⌘K
          </kbd>
        </button>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setMenuOpen((prev) => !prev);
              setConfirmReset(false);
            }}
            aria-label="Menu des options"
            title="Actions & paramètres"
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card/90 text-ink shadow-[var(--shadow-card)] backdrop-blur-md transition-colors hover:border-border-strong hover:bg-card"
          >
            <MoreHorizontal className="h-4 w-4" />
            {cleanupIssuesCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full border-2 border-card bg-gold"
              />
            )}
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-[calc(100%+8px)] w-64 overflow-hidden rounded-2xl border border-border bg-card/98 py-1.5 shadow-[var(--shadow-panel)] backdrop-blur-md animate-modal">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenAddMember();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-sage hover:bg-sage-soft/60"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter un membre
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenArchiveSearch();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <Search className="h-3.5 w-3.5 text-gold" />
                Rechercher dans les archives (INSEE)
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenLineagePicker();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <BookOpen className="h-3.5 w-3.5 text-gold" />
                Composer un récit de lignée
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenBranchEnds();
                }}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Compass className="h-3.5 w-3.5 text-gold" />
                  Pistes à explorer
                </span>
                <span className="rounded-full bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-[#6D5025]">
                  {branchEndsCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenCleanup();
                }}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Sparkles className="h-3.5 w-3.5 text-sage" />
                  Nettoyer / Doublons
                </span>
                {cleanupIssuesCount > 0 && (
                  <span className="rounded-full bg-gold-soft px-1.5 py-0.5 text-[10px] font-semibold text-[#6D5025]">
                    {cleanupIssuesCount}
                  </span>
                )}
              </button>

              <div className="my-1.5 h-px bg-border" />
              <div className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Import / Export
              </div>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onTriggerImportJson();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-1.5 text-left text-xs text-ink hover:bg-paper"
              >
                <Upload className="h-3.5 w-3.5 text-sage" />
                Importer JSON (.json)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onExportJson();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-1.5 text-left text-xs text-ink hover:bg-paper"
              >
                <Download className="h-3.5 w-3.5 text-gold" />
                Exporter JSON (.json)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onTriggerImportGedcom();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-1.5 text-left text-xs text-ink hover:bg-paper"
              >
                <Upload className="h-3.5 w-3.5 text-sage" />
                Importer GEDCOM (.ged)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onExportGedcom();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-1.5 text-left text-xs text-ink hover:bg-paper"
              >
                <Download className="h-3.5 w-3.5 text-gold" />
                Exporter GEDCOM (.ged)
              </button>

              <div className="my-1.5 h-px bg-border" />

              <button
                type="button"
                onClick={() => {
                  if (!confirmReset) {
                    setConfirmReset(true);
                    return;
                  }
                  setConfirmReset(false);
                  setMenuOpen(false);
                  onResetDemo();
                }}
                className={`flex w-full items-center gap-2.5 px-3.5 py-1.5 text-left text-xs font-medium ${
                  confirmReset ? 'bg-gold-soft text-[#6D5025]' : 'text-ink hover:bg-paper'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5 text-gold" />
                {confirmReset ? 'Cliquer pour confirmer' : "Restaurer l'exemple"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenClearTree();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-1.5 text-left text-xs font-medium text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Vider l’arbre
              </button>

              <div className="my-1.5 h-px bg-border" />

              {userEmail && (
                <div className="truncate px-3.5 py-1 text-[10.5px] text-muted" title={userEmail}>
                  {userEmail}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-1.5 text-left text-xs font-medium text-ink hover:bg-paper"
              >
                <LogOut className="h-3.5 w-3.5 text-sage" />
                Se déconnecter
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bas gauche : Dock flottant à 5 onglets (Arbre · Archives · Frise · Lieux · Récits) */}
      <nav
        aria-label="Navigation principale"
        className="no-print pointer-events-auto fixed bottom-5 left-5 z-[400] flex items-center gap-0.5 rounded-2xl border border-border bg-card/92 p-1 shadow-[var(--shadow-float)] backdrop-blur-md"
      >
        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-all ${
                isActive
                  ? 'bg-ink text-paper shadow-xs'
                  : 'text-muted hover:bg-paper hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
