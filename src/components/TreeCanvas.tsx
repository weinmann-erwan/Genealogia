import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type Edge,
  type Node,
  type NodeTypes,
  type OnNodesChange,
} from '@xyflow/react';
import {
  ArrowDownUp,
  ArrowLeftRight,
  ArrowUpToLine,
  Compass,
  EyeOff,
  Frame,
  GitFork,
  Home,
  Map as MapIcon,
  Minus,
  Network,
  Plus,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DepthLimit, LayoutDirection, PersonNodeData, TreeMode } from '../types/genealogy';
import { PERSON_HEIGHT, PERSON_WIDTH } from '../utils/treeLayout';
import { GenerationMarkerNode } from './GenerationMarkerNode';
import { PersonNode } from './PersonNode';
import { UnionNode } from './UnionNode';

const nodeTypes: NodeTypes = {
  personNode: PersonNode,
  unionNode: UnionNode,
  generationMarkerNode: GenerationMarkerNode,
};

interface FocusRequest {
  personId: string;
  nonce: number;
}

const TREE_MODES: { id: TreeMode; label: string; icon: typeof GitFork; hint: string }[] = [
  {
    id: 'hourglass',
    label: 'Sablier',
    icon: GitFork,
    hint: 'Personne centrale, ses ancêtres, sa fratrie et ses descendants',
  },
  {
    id: 'ancestors',
    label: 'Ascendance',
    icon: ArrowUpToLine,
    hint: 'Pyramide stricte des ancêtres directs avec numéros Sosa',
  },
  {
    id: 'full',
    label: 'Complet',
    icon: Network,
    hint: "Tout l'arbre avec couples strictement soudés",
  },
];

const ANCESTOR_DEPTH_OPTIONS: { value: DepthLimit; label: string }[] = [
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 4, label: '4' },
  { value: 5, label: '5' },
  { value: 'all', label: 'Toutes' },
];

const DESCENDANT_DEPTH_OPTIONS: { value: DepthLimit; label: string }[] = [
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 'all', label: 'Toutes' },
];

interface TreeCanvasProps {
  nodes: Node[];
  edges: Edge[];
  isEmpty: boolean;
  direction: LayoutDirection;
  treeMode: TreeMode;
  ancestorDepth: DepthLimit;
  descendantDepth: DepthLimit;
  hideEmptyUnknowns: boolean;
  focusPersonName: string | null;
  canReturnHome: boolean;
  layoutNonce: number;
  focusRequest: FocusRequest | null;
  onNodesChange: OnNodesChange;
  onPersonClick: (personId: string) => void;
  onUnionClick: (unionId: string) => void;
  onPersonHover: (personId: string | null) => void;
  onPaneClick: () => void;
  onToggleDirection: (next: LayoutDirection) => void;
  onChangeTreeMode: (mode: TreeMode) => void;
  onChangeAncestorDepth: (depth: DepthLimit) => void;
  onChangeDescendantDepth: (depth: DepthLimit) => void;
  onToggleHideEmptyUnknowns: () => void;
  onReturnHome: () => void;
  onSwitchToFan?: () => void;
  onOpenPosterStudio?: () => void;
  onRelayout: () => void;
  onAddFirstMember: () => void;
  onTriggerImport: () => void;
}

export function TreeCanvas({
  nodes,
  edges,
  isEmpty,
  direction,
  treeMode,
  ancestorDepth,
  descendantDepth,
  hideEmptyUnknowns,
  focusPersonName,
  canReturnHome,
  layoutNonce,
  focusRequest,
  onNodesChange,
  onPersonClick,
  onUnionClick,
  onPersonHover,
  onPaneClick,
  onToggleDirection,
  onChangeTreeMode,
  onChangeAncestorDepth,
  onChangeDescendantDepth,
  onToggleHideEmptyUnknowns,
  onReturnHome,
  onSwitchToFan,
  onOpenPosterStudio,
  onRelayout,
  onAddFirstMember,
  onTriggerImport,
}: TreeCanvasProps) {
  const { zoomIn, zoomOut, fitView, setCenter } = useReactFlow();
  const [showMinimap, setShowMinimap] = useState(false);

  // Ajuster la vue après chargement, changement de mode/orientation ou recalcul
  useEffect(() => {
    if (nodes.length === 0) return;
    if (focusRequest && Date.now() - focusRequest.nonce < 300) return;
    const frame = window.requestAnimationFrame(() => {
      fitView({ padding: 0.2, duration: 360, maxZoom: 1.02 });
    });
    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutNonce]);

  // Centrer doucement la caméra sur un individu ciblé
  useEffect(() => {
    if (!focusRequest) return;
    const targetNode = nodes.find(
      (n) => n.id === focusRequest.personId && n.type === 'personNode'
    );
    if (!targetNode) return;

    const frame = window.requestAnimationFrame(() => {
      setCenter(
        targetNode.position.x + PERSON_WIDTH / 2,
        targetNode.position.y + PERSON_HEIGHT / 2,
        { zoom: 1.0, duration: 420 }
      );
    });
    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  return (
    <div className="relative h-full w-full flex-1 overflow-hidden bg-paper">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={(_event, node) => {
          if (node.type === 'personNode') {
            onPersonClick(node.id);
          } else if (node.type === 'unionNode') {
            onUnionClick(node.id);
          }
        }}
        onNodeMouseEnter={(_event, node) => {
          if (node.type === 'personNode') {
            onPersonHover(node.id);
          }
        }}
        onNodeMouseLeave={() => onPersonHover(null)}
        onPaneClick={onPaneClick}
        minZoom={0.12}
        maxZoom={1.9}
        nodesConnectable={false}
        edgesFocusable={false}
        deleteKeyCode={null}
        proOptions={{ hideAttribution: false }}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1.02 }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.2}
          color="#DDD6C7"
        />

        {showMinimap && !isEmpty && (
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            className="!mb-20 !mr-5"
            maskColor="rgba(250, 248, 245, 0.72)"
            nodeColor={(node) => {
              if (node.type === 'generationMarkerNode') return 'transparent';
              if (node.type === 'unionNode') return '#B08D57';
              const data = node.data as PersonNodeData | undefined;
              if (data?.isFocusPerson || data?.isSelected) return '#2D5A4C';
              if (data?.isInLineage) return '#4E7D6E';
              if (data?.lineageSide === 'maternal') return '#C8A972';
              return '#CFC6B4';
            }}
          />
        )}
      </ReactFlow>

      {/* État vide accueillant */}
      {isEmpty && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
          <div className="pointer-events-auto max-w-md rounded-2xl border border-border bg-card/95 px-8 py-9 text-center shadow-[var(--shadow-float)] backdrop-blur-sm animate-modal">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sage-soft text-sage border border-sage/20">
              <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" aria-hidden="true">
                <circle cx="12" cy="6.5" r="2.6" stroke="currentColor" strokeWidth="1.6" />
                <circle cx="6.5" cy="17.5" r="2.4" stroke="#B08D57" strokeWidth="1.6" />
                <circle cx="17.5" cy="17.5" r="2.4" stroke="#B08D57" strokeWidth="1.6" />
                <path
                  d="M12 9.1v3.2M12 12.3c0 1.8-5.5 1-5.5 2.8M12 12.3c0 1.8 5.5 1 5.5 2.8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <h2 className="mt-4 font-serif text-2xl font-semibold text-ink">
              Votre arbre est vide
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Commencez une nouvelle histoire familiale en créant une première fiche, ou importez
              une sauvegarde JSON existante.
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onAddFirstMember}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-sage px-4 text-xs font-semibold text-paper shadow-xs transition-colors hover:bg-sage-dark"
              >
                <Plus className="h-4 w-4" />
                Ajouter le premier membre de l'arbre
              </button>
              <button
                type="button"
                onClick={onTriggerImport}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-paper px-4 text-xs font-medium text-ink transition-colors hover:border-sage/45 hover:bg-sage-soft/45"
              >
                <Upload className="h-3.5 w-3.5 text-sage" />
                Importer un fichier JSON
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Contrôles de vue en haut à gauche : Sablier | Ascendance | Complet + profondeur */}
      {!isEmpty && (
        <div className="pointer-events-none absolute left-5 top-[66px] z-20 flex flex-col items-start gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            {/* Sélecteur de sous-mode */}
            <div
              role="group"
              aria-label="Mode d'affichage de l'arbre"
              className="flex items-center rounded-xl border border-border bg-card/95 p-1 shadow-[var(--shadow-card)] backdrop-blur-md"
            >
              {TREE_MODES.map((opt) => {
                const Icon = opt.icon;
                const isActive = treeMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeTreeMode(opt.id)}
                    title={opt.hint}
                    aria-pressed={isActive}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-all ${
                      isActive
                        ? 'bg-sage text-paper shadow-xs'
                        : 'text-ink hover:bg-paper'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Profondeur d'ancêtres */}
            {(treeMode === 'hourglass' || treeMode === 'ancestors') && (
              <div className="flex items-center gap-1.5 rounded-xl border border-border bg-card/95 px-2.5 py-1 shadow-[var(--shadow-card)] backdrop-blur-md">
                <span className="text-[10.5px] font-medium text-muted">Ancêtres</span>
                <div className="flex items-center gap-0.5 rounded-lg bg-paper p-0.5">
                  {ANCESTOR_DEPTH_OPTIONS.map((opt) => {
                    const active = ancestorDepth === opt.value;
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        onClick={() => onChangeAncestorDepth(opt.value)}
                        className={`h-6 rounded-md px-2 text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-card text-sage shadow-xs'
                            : 'text-muted hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Profondeur descendants */}
            {treeMode === 'hourglass' && (
              <div className="flex items-center gap-1.5 rounded-xl border border-border bg-card/95 px-2.5 py-1 shadow-[var(--shadow-card)] backdrop-blur-md">
                <span className="text-[10.5px] font-medium text-muted">Desc.</span>
                <div className="flex items-center gap-0.5 rounded-lg bg-paper p-0.5">
                  {DESCENDANT_DEPTH_OPTIONS.map((opt) => {
                    const active = descendantDepth === opt.value;
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        onClick={() => onChangeDescendantDepth(opt.value)}
                        className={`h-6 rounded-md px-2 text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-card text-sage shadow-xs'
                            : 'text-muted hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Légende discrète */}
          <div className="hidden sm:flex items-center gap-3.5 rounded-full border border-border/80 bg-card/85 px-3 py-1 text-[10.5px] text-muted backdrop-blur-sm">
            {focusPersonName && treeMode !== 'full' && (
              <span className="text-ink">
                Centre : <span className="font-serif font-semibold">{focusPersonName}</span>
              </span>
            )}
            {treeMode !== 'full' && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-1 rounded-full bg-sage" />
                  Paternelle
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-1 rounded-full bg-gold" />
                  Maternelle
                </span>
              </>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sage" />
              En vie
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-[2px] w-3.5 rounded bg-gold" />
              Union
            </span>
          </div>
        </div>
      )}

      {/* Barre de contrôles flottante en bas à droite */}
      {!isEmpty && (
        <div className="pointer-events-auto absolute bottom-5 right-5 z-[350] flex items-center gap-1 rounded-2xl border border-border bg-card/95 p-1.5 shadow-[var(--shadow-float)] backdrop-blur-md">
          {onOpenPosterStudio && (
            <>
              <button
                type="button"
                onClick={onOpenPosterStudio}
                title="Concevoir et exporter une affiche haute définition"
                className="flex h-9 items-center gap-1.5 rounded-xl bg-gold-soft px-2.5 text-xs font-medium text-[#6D5025] transition-colors hover:bg-gold/25"
              >
                <Frame className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Affiche</span>
              </button>
              <div className="mx-0.5 h-5 w-px bg-border" />
            </>
          )}
          {onSwitchToFan && (
            <>
              <button
                type="button"
                onClick={onSwitchToFan}
                title="Revenir à la roue d'ascendance"
                className="flex h-9 items-center gap-1.5 rounded-xl bg-sage-soft px-2.5 text-xs font-medium text-sage transition-colors hover:bg-sage hover:text-paper"
              >
                <span>Roue</span>
              </button>
              <div className="mx-0.5 h-5 w-px bg-border" />
            </>
          )}
          <button
            type="button"
            onClick={() => zoomOut({ duration: 200 })}
            title="Dézoomer"
            aria-label="Dézoomer"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-ink transition-colors hover:bg-paper"
          >
            <Minus className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => zoomIn({ duration: 200 })}
            title="Zoomer"
            aria-label="Zoomer"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-ink transition-colors hover:bg-paper"
          >
            <Plus className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => fitView({ padding: 0.2, duration: 360, maxZoom: 1.02 })}
            title="Ajuster la vue"
            aria-label="Ajuster la vue"
            className="flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-ink transition-colors hover:bg-paper"
          >
            <Compass className="h-4 w-4 text-sage" />
            <span className="hidden sm:inline">Centrer</span>
          </button>

          <button
            type="button"
            onClick={onReturnHome}
            disabled={!canReturnHome}
            title="Revenir à ma fiche"
            aria-label="Revenir à ma fiche"
            className="flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-ink transition-colors hover:bg-sage-soft/70 hover:text-sage disabled:opacity-40"
          >
            <Home className="h-4 w-4 text-sage" />
            <span className="hidden xl:inline">Ma fiche</span>
          </button>

          <div className="mx-1 h-5 w-px bg-border" />

          <button
            type="button"
            onClick={onToggleHideEmptyUnknowns}
            title='Masquer les fiches "Inconnu" sans dates ni médias (conserve les ponts)'
            aria-pressed={hideEmptyUnknowns}
            className={`flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors ${
              hideEmptyUnknowns ? 'bg-sage-soft text-sage' : 'text-ink hover:bg-paper'
            }`}
          >
            <EyeOff className="h-4 w-4" />
            <span className="hidden lg:inline">Masquer « Inconnu »</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMinimap((prev) => !prev)}
            title="Afficher / masquer la minimap"
            aria-pressed={showMinimap}
            className={`flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors ${
              showMinimap ? 'bg-sage-soft text-sage' : 'text-ink hover:bg-paper'
            }`}
          >
            <MapIcon className="h-4 w-4" />
            <span className="hidden xl:inline">Minimap</span>
          </button>

          <div className="mx-1 h-5 w-px bg-border" />

          <div
            role="group"
            aria-label="Orientation de l'arbre"
            className="flex items-center rounded-xl bg-paper p-0.5"
          >
            <button
              type="button"
              onClick={() => onToggleDirection('TB')}
              title="Vertical (Haut → Bas)"
              className={`flex h-8 items-center gap-1 rounded-[10px] px-2 text-xs font-medium transition-colors ${
                direction === 'TB'
                  ? 'bg-card text-sage shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <ArrowDownUp className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Haut → Bas</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleDirection('LR')}
              title="Horizontal (Gauche → Droite)"
              className={`flex h-8 items-center gap-1 rounded-[10px] px-2 text-xs font-medium transition-colors ${
                direction === 'LR'
                  ? 'bg-card text-sage shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Gauche → Droite</span>
            </button>
          </div>

          <div className="mx-1 h-5 w-px bg-border" />

          <button
            type="button"
            onClick={onRelayout}
            title="Re-calculer la mise en page"
            className="flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-ink transition-colors hover:bg-gold-soft/70 hover:text-[#6D5025]"
          >
            <RefreshCw className="h-3.5 w-3.5 text-gold" />
            <span className="hidden 2xl:inline">Re-calculer</span>
          </button>
        </div>
      )}
    </div>
  );
}
