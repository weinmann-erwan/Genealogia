import type { Session } from '@supabase/supabase-js';
import {
  applyNodeChanges,
  ReactFlowProvider,
  type Edge,
  type Node,
  type OnNodesChange,
} from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddMemberModal } from './components/AddMemberModal';
import { AddRelativeModal } from './components/AddRelativeModal';
import { ArtifactLightbox } from './components/ArtifactLightbox';
import { ArtifactsView } from './components/ArtifactsView';
import { AuthGate } from './components/AuthGate';
import { BranchEndsModal } from './components/BranchEndsModal';
import { CleanupModal } from './components/CleanupModal';
import { ClearTreeModal } from './components/ClearTreeModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { DeletePersonModal } from './components/DeletePersonModal';
import { FanChartView } from './components/FanChartView';
import { FloatingShellChrome } from './components/FloatingShellChrome';
import { GedcomImportModal } from './components/GedcomImportModal';
import { GlobalArchiveSearchModal } from './components/GlobalArchiveSearchModal';
import { LineagePairPickerModal } from './components/LineagePairPickerModal';
import { LineageStoryModal } from './components/LineageStoryModal';
import { MairieRequestModal } from './components/MairieRequestModal';
import { MediaModal } from './components/MediaModal';
import { MigrationModal } from './components/MigrationModal';
import { NarrativesView } from './components/NarrativesView';
import { PersonDrawer, type DrawerTab } from './components/PersonDrawer';
import { PersonFormModal } from './components/PersonFormModal';
import { PlacesView } from './components/PlacesView';
import { PosterStudioModal } from './components/PosterStudioModal';
import { SupabaseConfigGuide } from './components/SupabaseConfigGuide';
import { TimelineEntryModal } from './components/TimelineEntryModal';
import { TimelineView } from './components/TimelineView';
import { Toast, type ToastMessage } from './components/Toast';
import { TreeCanvas } from './components/TreeCanvas';
import { UnionEditModal } from './components/UnionEditModal';
import type { ArchiveAddKind } from './components/ArchiveSearchPanel';
import { getSupabaseClient, isSupabaseConfigured } from './lib/supabase';
import {
  attachSignedUrls,
  batchUpdatePersonCoordinates,
  clearAllData,
  createNarrativeChapter,
  createTimelineEntry,
  deleteNarrativeChapter,
  deleteTimelineEntry,
  exportGenealogyJson,
  fetchNarrativeChapters,
  fetchTimelineEntries,
  importGedcomIntoSupabase,
  importGenealogyJson,
  loadGenealogyData,
  resetToDemoData,
  syncGenealogyDiff,
  updateNarrativeChapter,
  updatePersonCoordinates,
  updateTimelineEntry,
} from './services/dataService';
import {
  detectLocalBackup,
  migrateLocalBackupToSupabase,
  type LocalBackupDetection,
} from './services/localMigration';
import { findBranchEnds } from './services/aiAssistantService';
import { buildInseeMediaItem, type MatchIdPerson } from './services/matchIdService';
import { clearSignedUrlCache, uploadMediaFile } from './services/storageService';
import type { AiDocumentAttachment, AiSuggestion } from './types/aiAssistant';
import type {
  AppView,
  CreateMemberPayload,
  CreateRelativePayload,
  DepthLimit,
  GedcomParseResult,
  GenealogyData,
  LayoutDirection,
  LinkRelativePayload,
  MediaItem,
  NarrativeChapter,
  Person,
  PersonNodeData,
  RelativeKind,
  SaveStatus,
  TimelineEntry,
  TreeDisplayStyle,
  TreeMode,
  UnionType,
} from './types/genealogy';
import { getDisplayName, getTodayIsoDate } from './utils/formatters';
import { generateGedcom, parseGedcom, readGedcomFile } from './utils/gedcom';
import { geocodePlace } from './utils/geocoding';
import {
  applyAddMediaItem,
  applyCreateMember,
  applyCreateRelative,
  applyDeleteMediaItem,
  applyDeletePerson,
  applyLinkExistingRelative,
  applyUnlinkChild,
  applyUnlinkParent,
  applyUnlinkSibling,
  applyUnlinkSpouse,
  applyUpdateMediaItem,
  applyUpdateUnion,
  applyUpsertPerson,
  cloneGenealogyData,
  getDeletionImpact,
} from './utils/genealogyGraph';
import {
  analyzeTreeHealth,
  applyDeleteUselessUnknowns,
  applyMarkAncestorsDeceased,
  applyMergeAllCertainDuplicates,
  applyMergePersons,
} from './utils/treeCleanup';
import {
  applyLineageVisuals,
  buildTreeLayout,
  computeDirectLineage,
  countGenerations,
  resolveDefaultFocusPersonId,
  type TreeLayoutOptions,
} from './utils/treeLayout';

const MAX_HISTORY = 20;
const FOCUS_PERSON_STORAGE_KEY = 'lignees_focus_person_id';
const HOME_PERSON_STORAGE_KEY = 'lignees_home_person_id';

function readStoredId(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStoredId(key: string, value: string | null): void {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // Non bloquant
  }
}

interface CommitOptions {
  focusPersonId?: string;
  skipRelayout?: boolean;
  recordHistory?: boolean;
  deleteRemovedFiles?: boolean;
}

function GenealogyWorkspace({ session }: { session: Session }) {
  const [activeView, setActiveView] = useState<AppView>('tree');
  const [data, setData] = useState<GenealogyData | null>(null);
  const [timelineEntries, setTimelineEntries] = useState<TimelineEntry[]>([]);
  const [narrativeChapters, setNarrativeChapters] = useState<NarrativeChapter[]>([]);
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [timelineEntryModalState, setTimelineEntryModalState] = useState<{
    isOpen: boolean;
    entry: TimelineEntry | null;
  }>({ isOpen: false, entry: null });
  const [requestedPlace, setRequestedPlace] = useState<{ label: string; nonce: number } | null>(
    null
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [past, setPast] = useState<GenealogyData[]>([]);
  const [future, setFuture] = useState<GenealogyData[]>([]);
  const [localBackup, setLocalBackup] = useState<LocalBackupDetection | null>(null);
  const [gedcomPreview, setGedcomPreview] = useState<{
    fileName: string;
    result: GedcomParseResult;
  } | null>(null);

  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [direction, setDirection] = useState<LayoutDirection>('TB');
  const [treeDisplayStyle, setTreeDisplayStyle] = useState<TreeDisplayStyle>('fan');
  const [treeMode, setTreeMode] = useState<TreeMode>('hourglass');
  const [ancestorDepth, setAncestorDepth] = useState<DepthLimit>(3);
  const [descendantDepth, setDescendantDepth] = useState<DepthLimit>(2);
  const [hideEmptyUnknowns, setHideEmptyUnknowns] = useState(false);
  const [focusPersonId, setFocusPersonId] = useState<string | null>(() =>
    readStoredId(FOCUS_PERSON_STORAGE_KEY)
  );
  const [homePersonId, setHomePersonId] = useState<string | null>(() =>
    readStoredId(HOME_PERSON_STORAGE_KEY)
  );
  const [layoutNonce, setLayoutNonce] = useState(0);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);

  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [drawerTabRequest, setDrawerTabRequest] = useState<{ tab: DrawerTab; nonce: number } | null>(null);
  const [hoveredPersonId, setHoveredPersonId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ personId: string; nonce: number } | null>(null);

  // Modales
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [isPosterStudioOpen, setIsPosterStudioOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isGlobalArchiveSearchOpen, setIsGlobalArchiveSearchOpen] = useState(false);
  const [isBranchEndsOpen, setIsBranchEndsOpen] = useState(false);
  const [isCleanupModalOpen, setIsCleanupModalOpen] = useState(false);
  const [isLineagePickerOpen, setIsLineagePickerOpen] = useState(false);
  const [lineageStoryPair, setLineageStoryPair] = useState<{
    fromId: string;
    toId: string;
  } | null>(null);
  const [mairieModalState, setMairieModalState] = useState<{
    person: Person | null;
    certificateId?: string;
  }>({ person: null });
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [addingRelativeKind, setAddingRelativeKind] = useState<RelativeKind | null>(null);
  const [editingUnionId, setEditingUnionId] = useState<string | null>(null);
  const [deletingPersonId, setDeletingPersonId] = useState<string | null>(null);
  const [isClearTreeOpen, setIsClearTreeOpen] = useState(false);
  const [mediaModalState, setMediaModalState] = useState<{
    isOpen: boolean;
    item: MediaItem | null;
    personId?: string;
  }>({ isOpen: false, item: null });
  const [lightboxState, setLightboxState] = useState<{
    activeId: string;
    itemIds: string[];
    initialAnnotationId?: string | null;
  } | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastCounter = useRef(1);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gedcomInputRef = useRef<HTMLInputElement>(null);

  const dataRef = useRef<GenealogyData | null>(null);
  const pastRef = useRef<GenealogyData[]>([]);
  const futureRef = useRef<GenealogyData[]>([]);
  const directionRef = useRef<LayoutDirection>('TB');
  const treeModeRef = useRef<TreeMode>('hourglass');
  const ancestorDepthRef = useRef<DepthLimit>(3);
  const descendantDepthRef = useRef<DepthLimit>(2);
  const hideEmptyUnknownsRef = useRef(false);
  const focusPersonIdRef = useRef<string | null>(focusPersonId);
  const homePersonIdRef = useRef<string | null>(homePersonId);
  const nodesRef = useRef<Node[]>([]);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  useEffect(() => {
    pastRef.current = past;
  }, [past]);
  useEffect(() => {
    futureRef.current = future;
  }, [future]);
  useEffect(() => {
    directionRef.current = direction;
  }, [direction]);
  useEffect(() => {
    treeModeRef.current = treeMode;
  }, [treeMode]);
  useEffect(() => {
    ancestorDepthRef.current = ancestorDepth;
  }, [ancestorDepth]);
  useEffect(() => {
    descendantDepthRef.current = descendantDepth;
  }, [descendantDepth]);
  useEffect(() => {
    hideEmptyUnknownsRef.current = hideEmptyUnknowns;
  }, [hideEmptyUnknowns]);
  useEffect(() => {
    focusPersonIdRef.current = focusPersonId;
    writeStoredId(FOCUS_PERSON_STORAGE_KEY, focusPersonId);
  }, [focusPersonId]);
  useEffect(() => {
    homePersonIdRef.current = homePersonId;
    writeStoredId(HOME_PERSON_STORAGE_KEY, homePersonId);
  }, [homePersonId]);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  const notify = useCallback(
    (
      kind: ToastMessage['kind'],
      text: string,
      action?: { label: string; onClick: () => void }
    ) => {
      setToast({
        id: toastCounter.current++,
        kind,
        text,
        actionLabel: action?.label,
        onAction: action?.onClick,
      });
    },
    []
  );

  const recomputeLayout = useCallback(
    (nextData: GenealogyData, overrides: Partial<TreeLayoutOptions> = {}) => {
      const resolvedFocusId = resolveDefaultFocusPersonId(
        nextData,
        overrides.focusPersonId !== undefined ? overrides.focusPersonId : focusPersonIdRef.current
      );
      const resolvedHomeId = resolveDefaultFocusPersonId(nextData, homePersonIdRef.current);

      if (resolvedFocusId !== focusPersonIdRef.current) {
        focusPersonIdRef.current = resolvedFocusId;
        setFocusPersonId(resolvedFocusId);
      }
      if (resolvedHomeId !== homePersonIdRef.current) {
        homePersonIdRef.current = resolvedHomeId;
        setHomePersonId(resolvedHomeId);
      }

      const layoutOptions: TreeLayoutOptions = {
        mode: overrides.mode ?? treeModeRef.current,
        focusPersonId: resolvedFocusId,
        ancestorDepth: overrides.ancestorDepth ?? ancestorDepthRef.current,
        descendantDepth: overrides.descendantDepth ?? descendantDepthRef.current,
        direction: overrides.direction ?? directionRef.current,
        hideEmptyUnknowns: overrides.hideEmptyUnknowns ?? hideEmptyUnknownsRef.current,
      };

      const built = buildTreeLayout(nextData, layoutOptions);
      setNodes(built.nodes);
      nodesRef.current = built.nodes;
      setEdges(built.edges);
      setLayoutNonce((n) => n + 1);
    },
    []
  );

  const fetchInitialData = useCallback(async () => {
    setLoadError(null);
    setSaveStatus('saving');
    try {
      const [loaded, loadedEntries, loadedChapters] = await Promise.all([
        loadGenealogyData(),
        fetchTimelineEntries().catch(() => [] as TimelineEntry[]),
        fetchNarrativeChapters().catch(() => [] as NarrativeChapter[]),
      ]);
      setData(loaded);
      dataRef.current = loaded;
      setTimelineEntries(loadedEntries);
      setNarrativeChapters(loadedChapters);
      setActiveChapterId((curr) =>
        curr && loadedChapters.some((c) => c.id === curr) ? curr : loadedChapters[0]?.id ?? null
      );
      setSaveStatus('saved');
      setSaveError(null);
      recomputeLayout(loaded);

      // Si la base cloud est vide et qu'une sauvegarde locale V1 existe, proposer la migration
      if (loaded.people.length === 0) {
        const detected = detectLocalBackup();
        if (detected) {
          setLocalBackup(detected);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur de chargement Supabase.';
      setLoadError(message);
      setSaveStatus('error');
      setSaveError(message);
    }
  }, [recomputeLayout]);

  useEffect(() => {
    void fetchInitialData();
  }, [fetchInitialData]);

  const commitData = useCallback(
    async (nextData: GenealogyData, options: CommitOptions = {}) => {
      const {
        focusPersonId,
        skipRelayout = false,
        recordHistory = true,
        deleteRemovedFiles = false,
      } = options;
      const previous = dataRef.current;
      if (!previous) return;

      setSaveStatus('saving');
      setSaveError(null);
      try {
        await syncGenealogyDiff(previous, nextData, { deleteRemovedFiles });
        setSaveStatus('saved');

        if (recordHistory) {
          setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), cloneGenealogyData(previous)]);
          setFuture([]);
        }

        setData(nextData);
        dataRef.current = nextData;

        if (!skipRelayout) {
          recomputeLayout(nextData, focusPersonId ? { focusPersonId } : {});
        }

        if (focusPersonId) {
          setSelectedPersonId(focusPersonId);
          setFocusRequest({ personId: focusPersonId, nonce: Date.now() });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Erreur réseau lors de la sauvegarde.';
        setSaveStatus('error');
        setSaveError(message);
        notify('error', message);
        throw err;
      }
    },
    [recomputeLayout, notify]
  );

  const handleUndo = useCallback(async () => {
    const currentPast = pastRef.current;
    const currentData = dataRef.current;
    if (currentPast.length === 0 || !currentData) return;

    const previous = currentPast[currentPast.length - 1];
    const remainingPast = currentPast.slice(0, -1);

    setSaveStatus('saving');
    setSaveError(null);
    try {
      await syncGenealogyDiff(currentData, previous, { deleteRemovedFiles: false });
      const resolved = await attachSignedUrls(previous);
      setSaveStatus('saved');
      setPast(remainingPast);
      setFuture((prev) => [cloneGenealogyData(currentData), ...prev].slice(0, MAX_HISTORY));
      setData(resolved);
      dataRef.current = resolved;
      setSelectedPersonId((sel) =>
        sel && resolved.people.some((p) => p.id === sel) ? sel : null
      );
      recomputeLayout(resolved);
      notify('info', 'Dernière action annulée.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Impossible d’annuler cette action.';
      setSaveStatus('error');
      setSaveError(message);
      notify('error', message);
    }
  }, [recomputeLayout, notify]);

  const handleRedo = useCallback(async () => {
    const currentFuture = futureRef.current;
    const currentData = dataRef.current;
    if (currentFuture.length === 0 || !currentData) return;

    const next = currentFuture[0];
    const remainingFuture = currentFuture.slice(1);

    setSaveStatus('saving');
    setSaveError(null);
    try {
      await syncGenealogyDiff(currentData, next, { deleteRemovedFiles: false });
      const resolved = await attachSignedUrls(next);
      setSaveStatus('saved');
      setFuture(remainingFuture);
      setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), cloneGenealogyData(currentData)]);
      setData(resolved);
      dataRef.current = resolved;
      setSelectedPersonId((sel) =>
        sel && resolved.people.some((p) => p.id === sel) ? sel : null
      );
      recomputeLayout(resolved);
      notify('info', 'Action rétablie.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Impossible de rétablir cette action.';
      setSaveStatus('error');
      setSaveError(message);
      notify('error', message);
    }
  }, [recomputeLayout, notify]);

  // Raccourcis clavier : Ctrl/Cmd+Z, Ctrl+Y / Cmd+Shift+Z, Échap (sans fermer les modales d'édition)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTextInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }

      if (event.key === 'Escape') {
        if (lightboxState) {
          return;
        } else if (isCommandPaletteOpen) {
          setIsCommandPaletteOpen(false);
        } else if (isLineagePickerOpen) {
          setIsLineagePickerOpen(false);
        } else if (lineageStoryPair) {
          setLineageStoryPair(null);
        } else if (isCleanupModalOpen) {
          setIsCleanupModalOpen(false);
        } else if (isClearTreeOpen) {
          setIsClearTreeOpen(false);
        } else if (isBranchEndsOpen) {
          setIsBranchEndsOpen(false);
        } else if (deletingPersonId) {
          setDeletingPersonId(null);
        } else if (
          mediaModalState.isOpen ||
          timelineEntryModalState.isOpen ||
          editingUnionId ||
          addingRelativeKind ||
          editingPerson ||
          isAddMemberOpen ||
          isPosterStudioOpen ||
          isGlobalArchiveSearchOpen ||
          Boolean(mairieModalState.person) ||
          Boolean(localBackup) ||
          Boolean(gedcomPreview)
        ) {
          return;
        } else if (selectedPersonId) {
          setSelectedPersonId(null);
        }
        return;
      }

      if (isTextInput) return;

      const isMod = event.metaKey || event.ctrlKey;
      if (!isMod) return;

      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        void handleUndo();
      } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
        event.preventDefault();
        void handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    lightboxState,
    isCommandPaletteOpen,
    mediaModalState.isOpen,
    timelineEntryModalState.isOpen,
    isLineagePickerOpen,
    lineageStoryPair,
    isCleanupModalOpen,
    isClearTreeOpen,
    isBranchEndsOpen,
    deletingPersonId,
    editingUnionId,
    addingRelativeKind,
    editingPerson,
    isAddMemberOpen,
    isPosterStudioOpen,
    isGlobalArchiveSearchOpen,
    mairieModalState.person,
    localBackup,
    gedcomPreview,
    selectedPersonId,
    handleUndo,
    handleRedo,
  ]);

  const selectedPerson = useMemo(() => {
    if (!data || !selectedPersonId) return null;
    return data.people.find((p) => p.id === selectedPersonId) ?? null;
  }, [data, selectedPersonId]);

  const editingUnion = useMemo(() => {
    if (!data || !editingUnionId) return null;
    return data.unions.find((u) => u.id === editingUnionId) ?? null;
  }, [data, editingUnionId]);

  const deletionImpact = useMemo(() => {
    if (!data || !deletingPersonId) return null;
    return getDeletionImpact(data, deletingPersonId);
  }, [data, deletingPersonId]);

  const generationsCount = useMemo(() => {
    if (!data) return 0;
    return countGenerations(data.people, data.unions);
  }, [data]);

  const branchEnds = useMemo(() => {
    if (!data) return [];
    return findBranchEnds(data.people, data.unions);
  }, [data]);

  const healthReport = useMemo(() => {
    if (!data) return null;
    return analyzeTreeHealth(data);
  }, [data]);

  const focusPersonName = useMemo(() => {
    if (!data || !focusPersonId) return null;
    const found = data.people.find((p) => p.id === focusPersonId);
    return found ? getDisplayName(found, false) : null;
  }, [data, focusPersonId]);

  const onNodesChange: OnNodesChange = useCallback((changes) => {
    setNodes((prev) => applyNodeChanges(changes, prev));
  }, []);

  const handleSetFocusPerson = useCallback(
    (personId: string) => {
      const currentData = dataRef.current;
      if (!currentData) return;
      focusPersonIdRef.current = personId;
      setFocusPersonId(personId);
      recomputeLayout(currentData, { focusPersonId: personId });
      setFocusRequest({ personId, nonce: Date.now() });
    },
    [recomputeLayout]
  );

  const handleFocusPerson = useCallback(
    (personId: string) => {
      setSelectedPersonId(personId);
      const isVisible = nodesRef.current.some(
        (n) => n.id === personId && n.type === 'personNode'
      );
      if (!isVisible && dataRef.current) {
        focusPersonIdRef.current = personId;
        setFocusPersonId(personId);
        recomputeLayout(dataRef.current, { focusPersonId: personId });
      }
      setFocusRequest({ personId, nonce: Date.now() });
    },
    [recomputeLayout]
  );

  const handleExpandParents = useCallback(
    (personId: string) => {
      handleSetFocusPerson(personId);
    },
    [handleSetFocusPerson]
  );

  const handleExpandChildren = useCallback(
    (personId: string) => {
      handleSetFocusPerson(personId);
    },
    [handleSetFocusPerson]
  );

  const handleReturnHome = useCallback(() => {
    const currentData = dataRef.current;
    if (!currentData) return;
    const targetHome = resolveDefaultFocusPersonId(currentData, homePersonIdRef.current);
    if (!targetHome) return;
    handleSetFocusPerson(targetHome);
    setSelectedPersonId(targetHome);
  }, [handleSetFocusPerson]);

  const handleChangeTreeMode = useCallback(
    (nextMode: TreeMode) => {
      if (nextMode === treeModeRef.current || !dataRef.current) return;
      treeModeRef.current = nextMode;
      setTreeMode(nextMode);
      recomputeLayout(dataRef.current, { mode: nextMode });
    },
    [recomputeLayout]
  );

  const handleChangeAncestorDepth = useCallback(
    (nextDepth: DepthLimit) => {
      if (nextDepth === ancestorDepthRef.current || !dataRef.current) return;
      ancestorDepthRef.current = nextDepth;
      setAncestorDepth(nextDepth);
      recomputeLayout(dataRef.current, { ancestorDepth: nextDepth });
    },
    [recomputeLayout]
  );

  const handleChangeDescendantDepth = useCallback(
    (nextDepth: DepthLimit) => {
      if (nextDepth === descendantDepthRef.current || !dataRef.current) return;
      descendantDepthRef.current = nextDepth;
      setDescendantDepth(nextDepth);
      recomputeLayout(dataRef.current, { descendantDepth: nextDepth });
    },
    [recomputeLayout]
  );

  const handleToggleHideEmptyUnknowns = useCallback(() => {
    if (!dataRef.current) return;
    const nextValue = !hideEmptyUnknownsRef.current;
    hideEmptyUnknownsRef.current = nextValue;
    setHideEmptyUnknowns(nextValue);
    recomputeLayout(dataRef.current, { hideEmptyUnknowns: nextValue });
  }, [recomputeLayout]);

  const handleToggleDirection = useCallback(
    (nextDir: LayoutDirection) => {
      if (nextDir === direction || !data) return;
      setDirection(nextDir);
      directionRef.current = nextDir;
      recomputeLayout(data, { direction: nextDir });
    },
    [data, direction, recomputeLayout]
  );

  const handleRelayout = useCallback(() => {
    if (!data) return;
    recomputeLayout(data);
    notify('info', 'Mise en page recalculée.');
  }, [data, recomputeLayout, notify]);

  const activeFocusId = hoveredPersonId ?? selectedPersonId;
  const activeLineage = useMemo(() => {
    if (!data || !activeFocusId) return null;
    return computeDirectLineage(activeFocusId, data.people, data.unions);
  }, [data, activeFocusId]);

  const displayGraph = useMemo(() => {
    const styled = applyLineageVisuals(nodes, edges, activeLineage, selectedPersonId, hoveredPersonId);
    const enrichedNodes = styled.nodes.map((node) => {
      if (node.type !== 'personNode') return node;
      const nd = node.data as PersonNodeData;
      return {
        ...node,
        data: {
          ...nd,
          onSetFocus: handleSetFocusPerson,
          onExpandParents: handleExpandParents,
          onExpandChildren: handleExpandChildren,
        } satisfies PersonNodeData,
      };
    });
    return { nodes: enrichedNodes, edges: styled.edges };
  }, [
    nodes,
    edges,
    activeLineage,
    selectedPersonId,
    hoveredPersonId,
    handleSetFocusPerson,
    handleExpandParents,
    handleExpandChildren,
  ]);

  // Géocodage automatique discret lorsqu'un birthPlace est créé ou modifié
  const autoGeocodePersonPlace = useCallback(
    async (personId: string, birthPlace?: string) => {
      const trimmed = birthPlace?.trim();
      if (!trimmed) {
        try {
          await updatePersonCoordinates(personId, { lat: null, lng: null });
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  people: prev.people.map((p) =>
                    p.id === personId ? { ...p, birthLat: undefined, birthLng: undefined } : p
                  ),
                }
              : prev
          );
        } catch {
          // Non bloquant
        }
        return;
      }

      const coords = await geocodePlace(trimmed);
      if (!coords) return;

      try {
        await updatePersonCoordinates(personId, coords);
        setData((prev) => {
          if (!prev) return prev;
          const updated = {
            ...prev,
            people: prev.people.map((p) =>
              p.id === personId && p.birthPlace?.trim() === trimmed
                ? { ...p, birthLat: coords.lat, birthLng: coords.lng }
                : p
            ),
          };
          dataRef.current = updated;
          return updated;
        });
      } catch {
        // Non bloquant
      }
    },
    []
  );

  const handleBatchUpdateCoords = useCallback(
    async (updates: { id: string; lat: number; lng: number }[]) => {
      if (updates.length === 0) return;
      setSaveStatus('saving');
      setSaveError(null);
      try {
        await batchUpdatePersonCoordinates(updates);
        const byId = new Map(updates.map((u) => [u.id, u]));
        setData((prev) => {
          if (!prev) return prev;
          const updated = {
            ...prev,
            people: prev.people.map((p) => {
              const hit = byId.get(p.id);
              return hit ? { ...p, birthLat: hit.lat, birthLng: hit.lng } : p;
            }),
          };
          dataRef.current = updated;
          return updated;
        });
        setSaveStatus('saved');
        notify('success', `${updates.length} lieu${updates.length > 1 ? 'x' : ''} localisé${updates.length > 1 ? 's' : ''} sur la carte.`);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Erreur de sauvegarde des coordonnées.';
        setSaveStatus('error');
        setSaveError(message);
        notify('error', message);
      }
    },
    [notify]
  );

  // Actions CRUD synchronisées avec Supabase
  const handleCreateMember = useCallback(
    async (payload: CreateMemberPayload) => {
      if (!data) return;
      const { data: next, createdPerson } = applyCreateMember(data, payload);
      await commitData(next, { focusPersonId: createdPerson.id });
      notify('success', `${getDisplayName(createdPerson)} ajouté·e à l'arbre.`);
      if (createdPerson.birthPlace) {
        void autoGeocodePersonPlace(createdPerson.id, createdPerson.birthPlace);
      }
    },
    [data, commitData, notify, autoGeocodePersonPlace]
  );

  const handleSavePerson = useCallback(
    async (person: Person) => {
      if (!data) return;
      const prevPerson = data.people.find((p) => p.id === person.id);
      const placeChanged = (prevPerson?.birthPlace ?? '') !== (person.birthPlace ?? '');
      const personToSave: Person = placeChanged
        ? { ...person, birthLat: undefined, birthLng: undefined }
        : person;
      const next = applyUpsertPerson(data, personToSave);
      await commitData(next, { focusPersonId: person.id });
      notify('success', 'Fiche enregistrée.');
      if (placeChanged) {
        void autoGeocodePersonPlace(person.id, person.birthPlace);
      }
    },
    [data, commitData, notify, autoGeocodePersonPlace]
  );

  const handleSaveBio = useCallback(
    async (person: Person, bio: string) => {
      if (!data) return;
      const next = applyUpsertPerson(data, { ...person, bio });
      await commitData(next, { skipRelayout: true });
      setNodes((prev) =>
        prev.map((node) =>
          node.id === person.id && node.type === 'personNode'
            ? { ...node, data: { ...node.data, person: { ...person, bio } } }
            : node
        )
      );
      notify('success', 'Biographie sauvegardée.');
    },
    [data, commitData, notify]
  );

  const handleSaveAiStory = useCallback(
    async (person: Person, aiStory: string) => {
      const currentData = dataRef.current;
      if (!currentData) return;
      const latestPerson = currentData.people.find((p) => p.id === person.id) ?? person;
      const trimmed = aiStory.trim() || undefined;
      const updatedPerson: Person = { ...latestPerson, aiStory: trimmed };
      const next = applyUpsertPerson(currentData, updatedPerson);
      await commitData(next, { skipRelayout: true });
      setNodes((prev) =>
        prev.map((node) =>
          node.id === person.id && node.type === 'personNode'
            ? { ...node, data: { ...node.data, person: updatedPerson } }
            : node
        )
      );
      notify('success', 'Histoire enregistrée dans Supabase.');
    },
    [commitData, notify]
  );

  const handleConfirmDeletePerson = useCallback(
    async (personId: string) => {
      if (!data) return;
      const removed = data.people.find((p) => p.id === personId);
      const next = applyDeletePerson(data, personId);
      setDeletingPersonId(null);
      if (selectedPersonId === personId) {
        setSelectedPersonId(null);
      }
      // Note : on supprime aussi les fichiers Storage associés lorsque la personne est retirée
      await commitData(next, { deleteRemovedFiles: true });
      const label = removed ? getDisplayName(removed) : 'Membre';
      notify('info', `${label} supprimé`, {
        label: 'Annuler',
        onClick: () => {
          void handleUndo();
        },
      });
    },
    [data, selectedPersonId, commitData, notify, handleUndo]
  );

  const handleCreateRelative = useCallback(
    async (payload: CreateRelativePayload) => {
      if (!data) return;
      const { data: next, createdPerson } = applyCreateRelative(data, payload);
      await commitData(next, { focusPersonId: createdPerson.id });
      notify('success', `${getDisplayName(createdPerson)} ajouté·e à l'arbre.`);
      if (createdPerson.birthPlace) {
        void autoGeocodePersonPlace(createdPerson.id, createdPerson.birthPlace);
      }
    },
    [data, commitData, notify, autoGeocodePersonPlace]
  );

  const handleLinkExistingRelative = useCallback(
    async (payload: LinkRelativePayload) => {
      if (!data) return;
      const next = applyLinkExistingRelative(data, payload);
      await commitData(next, { focusPersonId: payload.sourcePersonId });
      notify('success', 'Lien de parenté créé.');
    },
    [data, commitData, notify]
  );

  const handleUnlinkParent = useCallback(
    async (childId: string, parentId: string) => {
      if (!data) return;
      const next = applyUnlinkParent(data, childId, parentId);
      await commitData(next);
      notify('info', 'Lien parental retiré.', {
        label: 'Annuler',
        onClick: () => {
          void handleUndo();
        },
      });
    },
    [data, commitData, notify, handleUndo]
  );

  const handleUnlinkSpouse = useCallback(
    async (unionId: string) => {
      if (!data) return;
      const next = applyUnlinkSpouse(data, unionId);
      await commitData(next);
      notify('info', 'Union déliée.', {
        label: 'Annuler',
        onClick: () => {
          void handleUndo();
        },
      });
    },
    [data, commitData, notify, handleUndo]
  );

  const handleUnlinkChild = useCallback(
    async (unionId: string, childId: string) => {
      if (!data) return;
      const next = applyUnlinkChild(data, unionId, childId);
      await commitData(next);
      notify('info', 'Lien enfant retiré.', {
        label: 'Annuler',
        onClick: () => {
          void handleUndo();
        },
      });
    },
    [data, commitData, notify, handleUndo]
  );

  const handleUnlinkSibling = useCallback(
    async (unionId: string, siblingId: string) => {
      if (!data) return;
      const next = applyUnlinkSibling(data, unionId, siblingId);
      await commitData(next);
      notify('info', 'Membre retiré de la fratrie.', {
        label: 'Annuler',
        onClick: () => {
          void handleUndo();
        },
      });
    },
    [data, commitData, notify, handleUndo]
  );

  const handleSaveUnion = useCallback(
    async (
      unionId: string,
      updates: { unionType: UnionType; startDateText?: string; startPlace?: string }
    ) => {
      if (!data) return;
      const next = applyUpdateUnion(data, unionId, updates);
      await commitData(next);
      notify('success', 'Union mise à jour.');
    },
    [data, commitData, notify]
  );

  const handleSaveMedia = useCallback(
    async (payload: Omit<MediaItem, 'id'>, existingId?: string) => {
      if (!data) return;
      const next = existingId
        ? applyUpdateMediaItem(data, { ...payload, id: existingId })
        : applyAddMediaItem(data, payload);
      await commitData(next, { skipRelayout: true, deleteRemovedFiles: Boolean(existingId) });
      const updatedCount = next.media.filter((m) => m.personId === payload.personId).length;
      setNodes((prev) =>
        prev.map((node) =>
          node.id === payload.personId && node.type === 'personNode'
            ? { ...node, data: { ...node.data, mediaCount: updatedCount } }
            : node
        )
      );
      notify('success', existingId ? 'Archive mise à jour.' : 'Archive ajoutée.');
    },
    [data, commitData, notify]
  );

  const handleDeleteMedia = useCallback(
    async (mediaId: string) => {
      if (!data) return;
      const removed = data.media.find((m) => m.id === mediaId);
      const next = applyDeleteMediaItem(data, mediaId);
      await commitData(next, { skipRelayout: true, deleteRemovedFiles: true });
      if (removed) {
        const updatedCount = next.media.filter((m) => m.personId === removed.personId).length;
        setNodes((prev) =>
          prev.map((node) =>
            node.id === removed.personId && node.type === 'personNode'
              ? { ...node, data: { ...node.data, mediaCount: updatedCount } }
              : node
          )
        );
      }
      notify('info', 'Archive et fichier retirés.');
    },
    [data, commitData, notify]
  );

  const handleUpdateMediaItem = useCallback(
    async (updated: MediaItem) => {
      const currentData = dataRef.current;
      if (!currentData) return;
      const next = applyUpdateMediaItem(currentData, updated);
      await commitData(next, { skipRelayout: true });
      notify('success', 'Archive mise à jour dans Supabase.');
    },
    [commitData, notify]
  );

  const handleSaveTranscription = useCallback(
    async (item: MediaItem, transcription: string) => {
      if (!data) return;
      const next = applyUpdateMediaItem(data, { ...item, transcription });
      await commitData(next, { skipRelayout: true });
      notify('success', 'Transcription enregistrée.');
    },
    [data, commitData, notify]
  );

  const handleSaveTimelineEntry = useCallback(
    async (payload: Omit<TimelineEntry, 'id'>, existingId?: string) => {
      setSaveStatus('saving');
      setSaveError(null);
      try {
        if (existingId) {
          const updated = await updateTimelineEntry({ ...payload, id: existingId });
          setTimelineEntries((prev) =>
            prev
              .map((item) => (item.id === existingId ? updated : item))
              .sort((a, b) => a.yearStart - b.yearStart)
          );
          notify('success', 'Moment de la frise mis à jour.');
        } else {
          const created = await createTimelineEntry(payload);
          setTimelineEntries((prev) =>
            [...prev, created].sort((a, b) => a.yearStart - b.yearStart)
          );
          notify('success', 'Moment ajouté à la chronique.');
        }
        setSaveStatus('saved');
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Erreur lors de l'enregistrement du moment.";
        setSaveStatus('error');
        setSaveError(message);
        notify('error', message);
        throw err;
      }
    },
    [notify]
  );

  const handleDeleteTimelineEntry = useCallback(
    async (entryId: string) => {
      setSaveStatus('saving');
      setSaveError(null);
      try {
        await deleteTimelineEntry(entryId);
        setTimelineEntries((prev) => prev.filter((item) => item.id !== entryId));
        setSaveStatus('saved');
        notify('info', 'Moment retiré de la frise.');
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Erreur lors de la suppression du moment.';
        setSaveStatus('error');
        setSaveError(message);
        notify('error', message);
        throw err;
      }
    },
    [notify]
  );

  const handleSaveNarrativeChapter = useCallback(
    async (
      payload: Omit<NarrativeChapter, 'id' | 'createdAt' | 'updatedAt'>,
      existingId?: string
    ): Promise<NarrativeChapter> => {
      setSaveStatus('saving');
      setSaveError(null);
      try {
        let saved: NarrativeChapter;
        if (existingId) {
          const existing = narrativeChapters.find((c) => c.id === existingId);
          saved = await updateNarrativeChapter({
            ...payload,
            id: existingId,
            createdAt: existing?.createdAt ?? new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          setNarrativeChapters((prev) =>
            prev
              .map((c) => (c.id === existingId ? saved : c))
              .sort((a, b) => {
                const s = a.seriesTitle.localeCompare(b.seriesTitle, 'fr');
                if (s !== 0) return s;
                return a.chapterNumber - b.chapterNumber;
              })
          );
          notify('success', 'Chapitre enregistré.');
        } else {
          saved = await createNarrativeChapter(payload);
          setNarrativeChapters((prev) =>
            [...prev, saved].sort((a, b) => {
              const s = a.seriesTitle.localeCompare(b.seriesTitle, 'fr');
              if (s !== 0) return s;
              return a.chapterNumber - b.chapterNumber;
            })
          );
          notify('success', 'Nouveau chapitre créé.');
        }
        setSaveStatus('saved');
        return saved;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Erreur lors de l'enregistrement du chapitre.";
        setSaveStatus('error');
        setSaveError(message);
        notify('error', message);
        throw err;
      }
    },
    [narrativeChapters, notify]
  );

  const handleDeleteNarrativeChapter = useCallback(
    async (chapterId: string) => {
      setSaveStatus('saving');
      setSaveError(null);
      try {
        await deleteNarrativeChapter(chapterId);
        setNarrativeChapters((prev) => {
          const remaining = prev.filter((c) => c.id !== chapterId);
          setActiveChapterId((curr) =>
            curr === chapterId ? remaining[0]?.id ?? null : curr
          );
          return remaining;
        });
        setSaveStatus('saved');
        notify('info', 'Chapitre supprimé.');
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Erreur lors de la suppression du chapitre.';
        setSaveStatus('error');
        setSaveError(message);
        notify('error', message);
        throw err;
      }
    },
    [notify]
  );

  // Compléter une fiche existante avec un résultat INSEE / MatchID + archiver la référence
  const handleCompletePersonFromArchive = useCallback(
    async (updatedPerson: Person, inseeMedia: Omit<MediaItem, 'id'>) => {
      if (!data) return;
      const prevPerson = data.people.find((p) => p.id === updatedPerson.id);
      const placeChanged = (prevPerson?.birthPlace ?? '') !== (updatedPerson.birthPlace ?? '');
      let next = applyUpsertPerson(data, updatedPerson);

      const alreadyArchived =
        Boolean(inseeMedia.archiveRef) &&
        next.media.some(
          (m) => m.personId === updatedPerson.id && m.archiveRef === inseeMedia.archiveRef
        );
      if (!alreadyArchived) {
        next = applyAddMediaItem(next, inseeMedia);
      }

      await commitData(next, { focusPersonId: updatedPerson.id });
      notify(
        'success',
        `${getDisplayName(updatedPerson)} mis·e à jour avec la référence INSEE.`
      );
      if (
        placeChanged &&
        updatedPerson.birthPlace &&
        (typeof updatedPerson.birthLat !== 'number' || typeof updatedPerson.birthLng !== 'number')
      ) {
        void autoGeocodePersonPlace(updatedPerson.id, updatedPerson.birthPlace);
      }
    },
    [data, commitData, notify, autoGeocodePersonPlace]
  );

  const handleInvestigateBranchEnd = useCallback((personId: string) => {
    setSelectedPersonId(personId);
    setFocusRequest({ personId, nonce: Date.now() });
    setDrawerTabRequest({ tab: 'ai', nonce: Date.now() });
  }, []);

  // Validation 1 clic : appliquer les champs proposés par l'IA sur la fiche cible
  const handleApplyAiUpdate = useCallback(
    async (
      targetPerson: Person,
      updatedPerson: Person,
      suggestion: AiSuggestion,
      attachment?: AiDocumentAttachment
    ) => {
      if (!data) return;
      const placeChanged = (targetPerson.birthPlace ?? '') !== (updatedPerson.birthPlace ?? '');
      const normalizedUpdate: Person = placeChanged
        ? { ...updatedPerson, birthLat: undefined, birthLng: undefined }
        : updatedPerson;

      let next = applyUpsertPerson(data, normalizedUpdate);

      let uploadedPath: string | undefined;
      let uploadedSignedUrl: string | undefined;
      const shouldSaveScan = Boolean(attachment?.file) && attachment?.saveToArchives !== false;
      if (shouldSaveScan && attachment?.file) {
        const uploaded = await uploadMediaFile(targetPerson.id, attachment.file);
        uploadedPath = uploaded.path;
        uploadedSignedUrl = uploaded.signedUrl;
      }

      if (suggestion.sourceTitle || suggestion.sourceRef || suggestion.sourceUrl || uploadedPath) {
        next = applyAddMediaItem(next, {
          personId: targetPerson.id,
          type: uploadedPath ? 'act_scan' : 'document',
          category: attachment?.category,
          title: attachment?.title || suggestion.sourceTitle || 'Source — Enquête IA',
          summary: attachment?.summary,
          dateText: attachment?.dateText,
          eventYear: attachment?.eventYear,
          place: attachment?.place,
          archiveRef: attachment?.archiveRef || suggestion.sourceRef,
          externalUrl: suggestion.sourceUrl,
          filePath: uploadedPath,
          url: uploadedSignedUrl ?? suggestion.sourceUrl,
          transcription: attachment?.transcription || suggestion.reasoning,
          translation: attachment?.translation,
        });
      }

      await commitData(next, { focusPersonId: targetPerson.id });
      notify('success', `Fiche de ${targetPerson.firstName} mise à jour.`);
      if (placeChanged && updatedPerson.birthPlace) {
        void autoGeocodePersonPlace(targetPerson.id, updatedPerson.birthPlace);
      }
    },
    [data, commitData, notify, autoGeocodePersonPlace]
  );

  // Validation 1 clic : créer un proche proposé par l'IA et l'attacher à l'arbre
  const handleConfirmAiRelative = useCallback(
    async (
      sourcePersonId: string,
      relation: RelativeKind,
      personData: Omit<Person, 'id'>,
      suggestion: AiSuggestion,
      attachment?: AiDocumentAttachment
    ) => {
      if (!data) return;

      const created = applyCreateRelative(data, {
        kind: relation,
        sourcePersonId,
        person: personData,
        unionType: relation === 'spouse' ? 'marriage' : 'unknown',
      });

      let next = created.data;
      let uploadedPath: string | undefined;
      let uploadedSignedUrl: string | undefined;
      const shouldSaveScan = Boolean(attachment?.file) && attachment?.saveToArchives !== false;
      if (shouldSaveScan && attachment?.file) {
        const uploaded = await uploadMediaFile(created.createdPerson.id, attachment.file);
        uploadedPath = uploaded.path;
        uploadedSignedUrl = uploaded.signedUrl;
      }

      if (suggestion.sourceTitle || suggestion.sourceRef || suggestion.sourceUrl || uploadedPath) {
        next = applyAddMediaItem(next, {
          personId: created.createdPerson.id,
          type: uploadedPath ? 'act_scan' : 'document',
          category: attachment?.category,
          title: attachment?.title || suggestion.sourceTitle || 'Source — Enquête IA',
          summary: attachment?.summary,
          dateText: attachment?.dateText,
          eventYear: attachment?.eventYear,
          place: attachment?.place,
          archiveRef: attachment?.archiveRef || suggestion.sourceRef,
          externalUrl: suggestion.sourceUrl,
          filePath: uploadedPath,
          url: uploadedSignedUrl ?? suggestion.sourceUrl,
          transcription: attachment?.transcription || suggestion.reasoning,
          translation: attachment?.translation,
        });
      }

      await commitData(next);
      notify(
        'success',
        `${getDisplayName(created.createdPerson)} ajouté·e à l'arbre.`,
        {
          label: 'Voir la fiche',
          onClick: () => {
            handleFocusPerson(created.createdPerson.id);
          },
        }
      );

      if (created.createdPerson.birthPlace) {
        void autoGeocodePersonPlace(created.createdPerson.id, created.createdPerson.birthPlace);
      }
    },
    [data, commitData, notify, handleFocusPerson, autoGeocodePersonPlace]
  );

  // Archivage direct d'une capture d'acte dans Storage (`family-media`) + `media_items`
  const handleArchiveExtractedDocument = useCallback(
    async (targetPerson: Person, attachment: AiDocumentAttachment) => {
      if (!data) return;
      const uploaded = await uploadMediaFile(targetPerson.id, attachment.file);
      const next = applyAddMediaItem(data, {
        personId: targetPerson.id,
        type: 'act_scan',
        category: attachment.category ?? 'document',
        title: attachment.title || `Archive — ${getDisplayName(targetPerson, false)}`,
        summary: attachment.summary,
        dateText: attachment.dateText,
        eventYear: attachment.eventYear,
        place: attachment.place,
        archiveRef: attachment.archiveRef,
        filePath: uploaded.path,
        url: uploaded.signedUrl,
        transcription: attachment.transcription,
        translation: attachment.translation,
      });
      await commitData(next, { skipRelayout: true });
      notify('success', 'Document archivé dans votre collection.');
    },
    [data, commitData, notify]
  );

  // Ajout rapide en 1 clic d'un résultat INSEE / MatchID (avec GPS + référence acte)
  const handleAddFromArchive = useCallback(
    async (record: MatchIdPerson, linkKind: ArchiveAddKind, sourcePersonId?: string) => {
      if (!data) return;

      const newPersonData: Omit<Person, 'id'> = {
        firstName: record.firstName,
        middleNames: record.middleNames,
        lastName: record.lastName,
        gender: record.gender,
        birthDateText: record.birthDateText,
        birthYear: record.birthYear,
        birthPlace: record.birthPlace,
        birthLat: record.birthLat,
        birthLng: record.birthLng,
        deathDateText: record.deathDateText,
        deathYear: record.deathYear,
        deathPlace: record.deathPlace,
        isLiving: false,
      };

      const created =
        linkKind === 'standalone' || !sourcePersonId
          ? applyCreateMember(data, { person: newPersonData })
          : applyCreateRelative(data, {
              kind: linkKind,
              sourcePersonId,
              person: newPersonData,
              unionType: linkKind === 'spouse' ? 'marriage' : 'unknown',
            });

      const mediaItem = buildInseeMediaItem(created.createdPerson.id, record);
      const next = applyAddMediaItem(created.data, mediaItem);

      await commitData(next);
      notify(
        'success',
        `${getDisplayName(created.createdPerson)} ajouté·e à l'arbre.`,
        {
          label: 'Voir la fiche',
          onClick: () => {
            handleFocusPerson(created.createdPerson.id);
          },
        }
      );
    },
    [data, commitData, notify, handleFocusPerson]
  );

  const handleExportJson = useCallback(() => {
    if (!data) return;
    const json = exportGenealogyJson(data);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lignees-archive-${getTodayIsoDate()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify('success', 'Archive JSON exportée depuis Supabase.');
  }, [data, notify]);

  const handleTriggerImport = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleTriggerImportGedcom = useCallback(() => {
    gedcomInputRef.current?.click();
  }, []);

  const handleExportGedcom = useCallback(() => {
    if (!data) return;
    const gedcomText = generateGedcom(data);
    const blob = new Blob([gedcomText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lignees-archive-${getTodayIsoDate()}.ged`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify('success', 'Fichier GEDCOM 5.5.1 (.ged) exporté.');
  }, [data, notify]);

  const handleGedcomFileSelected = useCallback(
    async (file: File) => {
      try {
        const text = await readGedcomFile(file);
        const result = parseGedcom(text);
        setGedcomPreview({ fileName: file.name, result });
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Fichier GEDCOM invalide.');
      }
    },
    [notify]
  );

  const handleConfirmGedcomImport = useCallback(
    async (mode: 'merge' | 'replace') => {
      if (!gedcomPreview || !dataRef.current) return;
      setSaveStatus('saving');
      setSaveError(null);
      try {
        const previous = dataRef.current;
        const next = await importGedcomIntoSupabase(gedcomPreview.result.data, previous, mode);
        setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), cloneGenealogyData(previous)]);
        setFuture([]);
        setData(next);
        dataRef.current = next;
        setSelectedPersonId(null);
        setSaveStatus('saved');
        recomputeLayout(next);
        notify(
          'success',
          `GEDCOM importé (${gedcomPreview.result.stats.peopleCount} individus, ${gedcomPreview.result.stats.unionsCount} unions).`
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "Échec de l'import GEDCOM.";
        setSaveStatus('error');
        setSaveError(message);
        notify('error', message);
        throw err;
      }
    },
    [gedcomPreview, recomputeLayout, notify]
  );

  const handleImportFile = useCallback(
    async (file: File) => {
      if (!dataRef.current) return;
      setSaveStatus('saving');
      setSaveError(null);
      try {
        const text = await file.text();
        const previous = dataRef.current;
        const imported = await importGenealogyJson(text, previous);
        setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), cloneGenealogyData(previous)]);
        setFuture([]);
        setData(imported);
        dataRef.current = imported;
        setSelectedPersonId(null);
        setSaveStatus('saved');
        recomputeLayout(imported);
        notify('success', `Import cloud réussi : ${imported.people.length} individus.`);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Échec de l’import JSON.';
        setSaveStatus('error');
        setSaveError(message);
        notify('error', message);
      }
    },
    [recomputeLayout, notify]
  );

  const handleResetDemo = useCallback(async () => {
    if (!dataRef.current) return;
    setSaveStatus('saving');
    setSaveError(null);
    try {
      const previous = dataRef.current;
      const demo = await resetToDemoData(previous);
      setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), cloneGenealogyData(previous)]);
      setFuture([]);
      setData(demo);
      dataRef.current = demo;
      setSelectedPersonId(null);
      setSaveStatus('saved');
      recomputeLayout(demo);
      notify('info', 'Jeu de données d’exemple restauré dans Supabase.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur de réinitialisation.';
      setSaveStatus('error');
      setSaveError(message);
      notify('error', message);
    }
  }, [recomputeLayout, notify]);

  const handleClearTree = useCallback(async () => {
    if (!dataRef.current) return;
    setSaveStatus('saving');
    setSaveError(null);
    try {
      const previous = dataRef.current;
      const empty = await clearAllData(previous, { deleteFiles: true });
      setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), cloneGenealogyData(previous)]);
      setFuture([]);
      setData(empty);
      dataRef.current = empty;
      setSelectedPersonId(null);
      setHoveredPersonId(null);
      setSaveStatus('saved');
      recomputeLayout(empty);
      notify('info', 'L’arbre cloud a été vidé.', {
        label: 'Annuler',
        onClick: () => {
          void handleUndo();
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Impossible de vider la base.';
      setSaveStatus('error');
      setSaveError(message);
      notify('error', message);
    }
  }, [recomputeLayout, notify, handleUndo]);

  const handleMigrateLocal = useCallback(
    async (onProgress: (label: string) => void) => {
      if (!localBackup) return;
      const migrated = await migrateLocalBackupToSupabase(
        localBackup.data,
        localBackup.keys,
        onProgress
      );
      setLocalBackup(null);
      setData(migrated);
      dataRef.current = migrated;
      setSaveStatus('saved');
      setSaveError(null);
      recomputeLayout(migrated);
      notify('success', `Migration terminée : ${migrated.people.length} membres importés.`);
    },
    [localBackup, recomputeLayout, notify]
  );

  // Handlers de nettoyage et fusion des doublons (synchronisés avec Supabase + Undo/Redo)
  const handleMergePersons = useCallback(
    async (keepId: string, removeId: string) => {
      if (!dataRef.current) return;
      const next = applyMergePersons(dataRef.current, keepId, removeId);
      if (focusPersonIdRef.current === removeId) {
        focusPersonIdRef.current = keepId;
        setFocusPersonId(keepId);
      }
      if (homePersonIdRef.current === removeId) {
        homePersonIdRef.current = keepId;
        setHomePersonId(keepId);
      }
      if (selectedPersonId === removeId) {
        setSelectedPersonId(keepId);
      }
      await commitData(next, { deleteRemovedFiles: false });
      const kept = next.people.find((p) => p.id === keepId);
      notify(
        'success',
        `Fiches fusionnées dans ${kept ? getDisplayName(kept, false) : 'la fiche conservée'}.`,
        {
          label: 'Annuler',
          onClick: () => {
            void handleUndo();
          },
        }
      );
    },
    [selectedPersonId, commitData, notify, handleUndo]
  );

  const handleMergeAllCertain = useCallback(async () => {
    if (!dataRef.current) return;
    const { data: next, mergedCount, idRemap } = applyMergeAllCertainDuplicates(dataRef.current);
    if (mergedCount === 0) return;

    const currentFocus = focusPersonIdRef.current;
    if (currentFocus && idRemap.has(currentFocus)) {
      const remapped = idRemap.get(currentFocus)!;
      focusPersonIdRef.current = remapped;
      setFocusPersonId(remapped);
    }
    const currentHome = homePersonIdRef.current;
    if (currentHome && idRemap.has(currentHome)) {
      const remapped = idRemap.get(currentHome)!;
      homePersonIdRef.current = remapped;
      setHomePersonId(remapped);
    }
    if (selectedPersonId && idRemap.has(selectedPersonId)) {
      setSelectedPersonId(idRemap.get(selectedPersonId)!);
    }

    await commitData(next, { deleteRemovedFiles: false });
    notify(
      'success',
      `${mergedCount} doublon${mergedCount > 1 ? 's' : ''} certain${mergedCount > 1 ? 's' : ''} fusionné${mergedCount > 1 ? 's' : ''}.`,
      {
        label: 'Annuler',
        onClick: () => {
          void handleUndo();
        },
      }
    );
  }, [selectedPersonId, commitData, notify, handleUndo]);

  const handleMarkAncestorsDeceased = useCallback(
    async (personIds: string[]) => {
      if (!dataRef.current || personIds.length === 0) return;
      const next = applyMarkAncestorsDeceased(dataRef.current, personIds);
      await commitData(next);
      notify(
        'success',
        `${personIds.length} ancêtre${personIds.length > 1 ? 's' : ''} marqué${personIds.length > 1 ? 's' : ''} comme décédé${personIds.length > 1 ? 's' : ''}.`,
        {
          label: 'Annuler',
          onClick: () => {
            void handleUndo();
          },
        }
      );
    },
    [commitData, notify, handleUndo]
  );

  const handleDeleteUselessUnknowns = useCallback(
    async (personIds: string[]) => {
      if (!dataRef.current || personIds.length === 0) return;
      const removedSet = new Set(personIds);
      const next = applyDeleteUselessUnknowns(dataRef.current, personIds);
      if (selectedPersonId && removedSet.has(selectedPersonId)) {
        setSelectedPersonId(null);
      }
      await commitData(next, { deleteRemovedFiles: true });
      notify(
        'info',
        `${personIds.length} fiche${personIds.length > 1 ? 's' : ''} « Inconnu » supprimée${personIds.length > 1 ? 's' : ''}.`,
        {
          label: 'Annuler',
          onClick: () => {
            void handleUndo();
          },
        }
      );
    },
    [selectedPersonId, commitData, notify, handleUndo]
  );

  const handleSignOut = useCallback(async () => {
    clearSignedUrlCache();
    await getSupabaseClient().auth.signOut();
  }, []);

  if (loadError) {
    return (
      <div className="flex h-full items-center justify-center bg-paper p-6">
        <div className="max-w-md rounded-2xl border border-red-200 bg-card p-8 text-center shadow-[var(--shadow-float)]">
          <p className="font-serif text-xl font-semibold text-ink">
            Impossible de charger vos archives
          </p>
          <p className="mt-2 text-xs leading-relaxed text-red-800">{loadError}</p>
          <div className="mt-5 flex justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void fetchInitialData()}
              className="h-9 rounded-lg bg-sage px-4 text-xs font-semibold text-paper hover:bg-sage-dark"
            >
              Réessayer
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="h-9 rounded-lg border border-border bg-paper px-4 text-xs font-medium text-ink hover:bg-card"
            >
              Se déconnecter
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex h-full items-center justify-center bg-paper text-muted">
        <div className="text-center">
          <p className="font-serif text-2xl text-ink">Lignées</p>
          <p className="mt-1 text-xs uppercase tracking-[0.14em]">
            Chargement des archives privées…
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-paper">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImportFile(file);
          e.target.value = '';
        }}
      />

      <input
        ref={gedcomInputRef}
        type="file"
        accept=".ged,.gedcom,text/plain"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleGedcomFileSelected(file);
          e.target.value = '';
        }}
      />

      <div className={lineageStoryPair || isPosterStudioOpen ? 'contents print:hidden' : 'contents'}>
      <FloatingShellChrome
        activeView={activeView}
        onChangeView={setActiveView}
        peopleCount={data.people.length}
        generationsCount={generationsCount}
        branchEndsCount={branchEnds.length}
        cleanupIssuesCount={healthReport?.totalIssuesCount ?? 0}
        saveStatus={saveStatus}
        saveError={saveError}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={() => void handleUndo()}
        onRedo={() => void handleRedo()}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onOpenAddMember={() => setIsAddMemberOpen(true)}
        onOpenArchiveSearch={() => setIsGlobalArchiveSearchOpen(true)}
        onOpenBranchEnds={() => setIsBranchEndsOpen(true)}
        onOpenLineagePicker={() => setIsLineagePickerOpen(true)}
        onOpenCleanup={() => setIsCleanupModalOpen(true)}
        onExportJson={handleExportJson}
        onTriggerImportJson={handleTriggerImport}
        onExportGedcom={handleExportGedcom}
        onTriggerImportGedcom={handleTriggerImportGedcom}
        onResetDemo={() => void handleResetDemo()}
        onOpenClearTree={() => setIsClearTreeOpen(true)}
        onSignOut={() => void handleSignOut()}
        userEmail={session.user.email}
      />

      <main className="relative h-full w-full min-h-0 flex-1 overflow-hidden">
        {activeView === 'tree' && treeDisplayStyle === 'fan' && (
          <FanChartView
            people={data.people}
            unions={data.unions}
            focusPersonId={focusPersonId}
            selectedPersonId={selectedPersonId}
            onSelectPerson={setSelectedPersonId}
            onSwitchToGraph={() => {
              setTreeDisplayStyle('graph');
              recomputeLayout(data);
            }}
            onOpenPosterStudio={() => setIsPosterStudioOpen(true)}
            onAddFirstMember={() => setIsAddMemberOpen(true)}
            onTriggerImport={handleTriggerImport}
          />
        )}

        {activeView === 'tree' && treeDisplayStyle === 'graph' && (
          <TreeCanvas
            nodes={displayGraph.nodes}
            edges={displayGraph.edges}
            isEmpty={data.people.length === 0}
            direction={direction}
            treeMode={treeMode}
            ancestorDepth={ancestorDepth}
            descendantDepth={descendantDepth}
            hideEmptyUnknowns={hideEmptyUnknowns}
            focusPersonName={focusPersonName}
            canReturnHome={Boolean(homePersonId && data.people.some((p) => p.id === homePersonId))}
            layoutNonce={layoutNonce}
            focusRequest={focusRequest}
            onNodesChange={onNodesChange}
            onPersonClick={setSelectedPersonId}
            onUnionClick={setEditingUnionId}
            onPersonHover={setHoveredPersonId}
            onPaneClick={() => setSelectedPersonId(null)}
            onToggleDirection={handleToggleDirection}
            onChangeTreeMode={handleChangeTreeMode}
            onChangeAncestorDepth={handleChangeAncestorDepth}
            onChangeDescendantDepth={handleChangeDescendantDepth}
            onToggleHideEmptyUnknowns={handleToggleHideEmptyUnknowns}
            onReturnHome={handleReturnHome}
            onSwitchToFan={() => setTreeDisplayStyle('fan')}
            onOpenPosterStudio={() => setIsPosterStudioOpen(true)}
            onRelayout={handleRelayout}
            onAddFirstMember={() => setIsAddMemberOpen(true)}
            onTriggerImport={handleTriggerImport}
          />
        )}

        {activeView === 'archives' && (
          <ArtifactsView
            people={data.people}
            media={data.media}
            onOpenArtifact={(item, orderedList) =>
              setLightboxState({
                activeId: item.id,
                itemIds: orderedList.map((i) => i.id),
              })
            }
            onSelectPerson={setSelectedPersonId}
            onOpenAddArchive={() =>
              setMediaModalState({
                isOpen: true,
                item: null,
                personId: selectedPerson?.id ?? focusPersonId ?? data.people[0]?.id,
              })
            }
          />
        )}

        {activeView === 'stories' && (
          <NarrativesView
            chapters={narrativeChapters}
            activeChapterId={activeChapterId}
            people={data.people}
            unions={data.unions}
            media={data.media}
            focusPersonId={focusPersonId}
            selectedPersonId={selectedPersonId}
            onChangeActiveChapter={setActiveChapterId}
            onSelectPerson={setSelectedPersonId}
            onOpenArtifact={(item, orderedList, annotationId) =>
              setLightboxState({
                activeId: item.id,
                itemIds: orderedList.map((i) => i.id),
                initialAnnotationId: annotationId ?? null,
              })
            }
            onOpenLineagePicker={() => setIsLineagePickerOpen(true)}
            onSaveChapter={handleSaveNarrativeChapter}
            onDeleteChapter={handleDeleteNarrativeChapter}
          />
        )}

        {activeView === 'map' && (
          <PlacesView
            people={data.people}
            unions={data.unions}
            media={data.media}
            focusPersonId={focusPersonId}
            requestedPlace={requestedPlace}
            personDrawerOpen={Boolean(selectedPerson)}
            onSelectPerson={setSelectedPersonId}
            onOpenArtifact={(item, orderedList) =>
              setLightboxState({
                activeId: item.id,
                itemIds: orderedList.map((i) => i.id),
              })
            }
            onBatchUpdateCoords={handleBatchUpdateCoords}
          />
        )}

        {activeView === 'timeline' && (
          <TimelineView
            people={data.people}
            unions={data.unions}
            media={data.media}
            entries={timelineEntries}
            selectedPersonId={selectedPersonId}
            onSelectPerson={setSelectedPersonId}
            onOpenArtifact={(item, orderedList) =>
              setLightboxState({
                activeId: item.id,
                itemIds: orderedList.map((i) => i.id),
              })
            }
            onOpenAddEntry={() => setTimelineEntryModalState({ isOpen: true, entry: null })}
            onEditEntry={(entry) => setTimelineEntryModalState({ isOpen: true, entry })}
          />
        )}

        {selectedPerson && (
          <PersonDrawer
            person={selectedPerson}
            focusPersonId={focusPersonId}
            focusPersonName={focusPersonName}
            people={data.people}
            unions={data.unions}
            media={data.media}
            chapters={narrativeChapters}
            requestedTab={drawerTabRequest}
            onClose={() => setSelectedPersonId(null)}
            onSelectPerson={handleFocusPerson}
            onSetFocusPerson={handleSetFocusPerson}
            onOpenEditPerson={setEditingPerson}
            onRequestDeletePerson={setDeletingPersonId}
            onSaveBio={handleSaveBio}
            onSaveAiStory={handleSaveAiStory}
            onOpenLineageStory={(fromId, toId) => setLineageStoryPair({ fromId, toId })}
            onOpenChapter={(chapterId) => {
              setActiveChapterId(chapterId);
              setActiveView('stories');
            }}
            onOpenAddRelative={setAddingRelativeKind}
            onEditUnion={setEditingUnionId}
            onUnlinkParent={handleUnlinkParent}
            onUnlinkSpouse={handleUnlinkSpouse}
            onUnlinkChild={handleUnlinkChild}
            onUnlinkSibling={handleUnlinkSibling}
            onOpenAddMedia={() => setMediaModalState({ isOpen: true, item: null })}
            onOpenEditMedia={(item) => setMediaModalState({ isOpen: true, item })}
            onDeleteMedia={handleDeleteMedia}
            onSaveTranscription={handleSaveTranscription}
            onPreviewMedia={(item) => {
              const personItems = data.media.filter((m) => m.personId === item.personId);
              setLightboxState({
                activeId: item.id,
                itemIds: personItems.length > 0 ? personItems.map((m) => m.id) : [item.id],
              });
            }}
            onCompletePersonFromArchive={handleCompletePersonFromArchive}
            onAddFromArchive={handleAddFromArchive}
            onOpenMairieRequest={(targetPerson, certificateId) =>
              setMairieModalState({ person: targetPerson, certificateId })
            }
            onApplyAiUpdate={handleApplyAiUpdate}
            onConfirmAiRelative={handleConfirmAiRelative}
            onArchiveExtractedDocument={handleArchiveExtractedDocument}
          />
        )}
      </main>
      </div>

      <AddMemberModal
        isOpen={isAddMemberOpen}
        people={data.people}
        unions={data.unions}
        onClose={() => setIsAddMemberOpen(false)}
        onCreate={handleCreateMember}
      />

      <PersonFormModal
        person={editingPerson}
        onClose={() => setEditingPerson(null)}
        onSave={handleSavePerson}
        onRequestDelete={setDeletingPersonId}
      />

      <AddRelativeModal
        kind={addingRelativeKind}
        sourcePerson={selectedPerson}
        people={data.people}
        unions={data.unions}
        onClose={() => setAddingRelativeKind(null)}
        onCreate={handleCreateRelative}
        onLinkExisting={handleLinkExistingRelative}
      />

      <UnionEditModal
        union={editingUnion}
        people={data.people}
        onClose={() => setEditingUnionId(null)}
        onSave={handleSaveUnion}
        onUnlinkCouple={handleUnlinkSpouse}
      />

      <DeletePersonModal
        impact={deletionImpact}
        onClose={() => setDeletingPersonId(null)}
        onConfirm={handleConfirmDeletePerson}
      />

      <ClearTreeModal
        isOpen={isClearTreeOpen}
        peopleCount={data.people.length}
        unionsCount={data.unions.length}
        mediaCount={data.media.length}
        onClose={() => setIsClearTreeOpen(false)}
        onExportFirst={handleExportJson}
        onConfirmClear={handleClearTree}
      />

      <MediaModal
        isOpen={mediaModalState.isOpen}
        personId={mediaModalState.personId ?? selectedPerson?.id ?? focusPersonId ?? data.people[0]?.id}
        people={data.people}
        initialItem={mediaModalState.item}
        onClose={() => setMediaModalState({ isOpen: false, item: null })}
        onSave={handleSaveMedia}
      />

      <TimelineEntryModal
        isOpen={timelineEntryModalState.isOpen}
        initialEntry={timelineEntryModalState.entry}
        people={data.people}
        media={data.media}
        onClose={() => setTimelineEntryModalState({ isOpen: false, entry: null })}
        onSave={handleSaveTimelineEntry}
        onDelete={handleDeleteTimelineEntry}
      />

      {localBackup && (
        <MigrationModal
          peopleCount={localBackup.data.people.length}
          unionsCount={localBackup.data.unions.length}
          mediaCount={localBackup.data.media.length}
          onMigrate={handleMigrateLocal}
          onDismiss={() => setLocalBackup(null)}
        />
      )}

      <GedcomImportModal
        fileName={gedcomPreview?.fileName ?? null}
        parseResult={gedcomPreview?.result ?? null}
        onClose={() => setGedcomPreview(null)}
        onConfirm={handleConfirmGedcomImport}
      />

      <GlobalArchiveSearchModal
        isOpen={isGlobalArchiveSearchOpen}
        people={data.people}
        onClose={() => setIsGlobalArchiveSearchOpen(false)}
        onSelectPerson={handleFocusPerson}
        onCompletePerson={handleCompletePersonFromArchive}
        onAddRecord={handleAddFromArchive}
        onOpenMairieRequest={(targetPerson, certificateId) =>
          setMairieModalState({ person: targetPerson, certificateId })
        }
      />

      <MairieRequestModal
        person={mairieModalState.person}
        certificateId={mairieModalState.certificateId}
        onClose={() => setMairieModalState({ person: null })}
      />

      <BranchEndsModal
        isOpen={isBranchEndsOpen}
        branchEnds={branchEnds}
        onClose={() => setIsBranchEndsOpen(false)}
        onInvestigate={handleInvestigateBranchEnd}
      />

      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        people={data.people}
        unions={data.unions}
        media={data.media}
        chapters={narrativeChapters}
        focusPersonId={focusPersonId}
        onClose={() => setIsCommandPaletteOpen(false)}
        onSelectPerson={(personId) => {
          setSelectedPersonId(personId);
          setActiveView('tree');
          handleFocusPerson(personId);
        }}
        onSelectPlace={(placeLabel) => {
          setSelectedPersonId(null);
          setActiveView('map');
          setRequestedPlace({ label: placeLabel, nonce: Date.now() });
        }}
        onSelectChapter={(chapterId) => {
          setActiveChapterId(chapterId);
          setActiveView('stories');
        }}
        onPreviewMedia={(item) =>
          setLightboxState({
            activeId: item.id,
            itemIds: data.media.map((m) => m.id),
          })
        }
        onOpenLineageStory={(fromId, toId) => setLineageStoryPair({ fromId, toId })}
        onOpenLineagePicker={() => setIsLineagePickerOpen(true)}
      />

      <CleanupModal
        isOpen={isCleanupModalOpen}
        report={healthReport}
        onClose={() => setIsCleanupModalOpen(false)}
        onMergePair={handleMergePersons}
        onMergeAllCertain={handleMergeAllCertain}
        onMarkDeceased={handleMarkAncestorsDeceased}
        onDeleteUnknowns={handleDeleteUselessUnknowns}
        onOpenPerson={handleFocusPerson}
      />

      <LineagePairPickerModal
        isOpen={isLineagePickerOpen}
        people={data.people}
        unions={data.unions}
        defaultFromId={focusPersonId}
        onClose={() => setIsLineagePickerOpen(false)}
        onStartStory={(fromId, toId) => {
          setIsLineagePickerOpen(false);
          setLineageStoryPair({ fromId, toId });
        }}
      />

      <LineageStoryModal
        isOpen={Boolean(lineageStoryPair)}
        fromPersonId={lineageStoryPair?.fromId ?? null}
        toPersonId={lineageStoryPair?.toId ?? null}
        focusPersonId={focusPersonId}
        people={data.people}
        unions={data.unions}
        media={data.media}
        onClose={() => setLineageStoryPair(null)}
        onChangePair={() => {
          setLineageStoryPair(null);
          setIsLineagePickerOpen(true);
        }}
        onOpenPerson={handleFocusPerson}
        onSaveAiStory={handleSaveAiStory}
        onPreviewMedia={(item) => {
          const personItems = data.media.filter((m) => m.personId === item.personId);
          setLightboxState({
            activeId: item.id,
            itemIds: personItems.length > 0 ? personItems.map((m) => m.id) : [item.id],
          });
        }}
      />

      <ArtifactLightbox
        items={
          lightboxState
            ? lightboxState.itemIds
                .map((id) => data.media.find((m) => m.id === id))
                .filter((m): m is MediaItem => Boolean(m))
            : []
        }
        activeItemId={lightboxState?.activeId ?? null}
        initialAnnotationId={lightboxState?.initialAnnotationId ?? null}
        people={data.people}
        unions={data.unions}
        onClose={() => setLightboxState(null)}
        onChangeActive={(nextId) =>
          setLightboxState((prev) =>
            prev ? { ...prev, activeId: nextId, initialAnnotationId: null } : null
          )
        }
        onEditMedia={(item) =>
          setMediaModalState({ isOpen: true, item, personId: item.personId })
        }
        onUpdateMedia={handleUpdateMediaItem}
        onSelectPerson={(personId) => {
          setActiveView('tree');
          handleFocusPerson(personId);
        }}
      />

      <PosterStudioModal
        isOpen={isPosterStudioOpen}
        people={data.people}
        unions={data.unions}
        defaultFocusPersonId={focusPersonId}
        onClose={() => setIsPosterStudioOpen(false)}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabaseClient();

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setAuthReady(true);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      setAuthReady(true);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  if (!isSupabaseConfigured) {
    return <SupabaseConfigGuide />;
  }

  if (!authReady) {
    return (
      <div className="flex h-full items-center justify-center bg-paper text-muted">
        <div className="text-center">
          <p className="font-serif text-2xl text-ink">Lignées</p>
          <p className="mt-1 text-xs uppercase tracking-[0.14em]">Vérification de session…</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return <AuthGate />;
  }

  return (
    <ReactFlowProvider>
      <GenealogyWorkspace session={session} />
    </ReactFlowProvider>
  );
}
