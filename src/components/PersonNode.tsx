import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Crosshair, FileText, MapPin } from 'lucide-react';
import { memo } from 'react';
import type { PersonNodeData } from '../types/genealogy';
import {
  formatLifespan,
  formatPrimaryLocation,
  getDisplayName,
  getInitials,
  getMaidenPrefix,
} from '../utils/formatters';

function PersonNodeComponent({ data }: NodeProps) {
  const {
    person,
    direction,
    mediaCount,
    isSelected,
    isHovered,
    isInLineage,
    isDimmed,
    isFocusPerson,
    sosaNumber,
    lineageSide,
    hiddenParentsCount,
    hiddenChildrenCount,
    onSetFocus,
    onExpandParents,
    onExpandChildren,
  } = data as PersonNodeData;

  const fullName = getDisplayName(person, false);
  const initials = getInitials(person);
  const lifespan = formatLifespan(person);
  const location = formatPrimaryLocation(person);

  const avatarTone =
    person.gender === 'F'
      ? 'bg-gold-soft text-[#7E6034] border-gold/30'
      : person.gender === 'M'
        ? 'bg-sage-soft text-sage border-sage/25'
        : 'bg-[#EEECE6] text-ink border-border-strong';

  const frameClasses = isFocusPerson
    ? 'border-2 border-sage bg-[#FFFEFB] ring-2 ring-sage/20 shadow-[var(--shadow-card-hover)]'
    : isSelected
      ? 'border-sage ring-2 ring-sage/25 bg-card shadow-[var(--shadow-card-hover)] -translate-y-0.5'
      : isInLineage
        ? 'border-sage/70 bg-card shadow-[var(--shadow-card-hover)]'
        : isHovered
          ? 'border-gold/70 bg-card shadow-[var(--shadow-card-hover)]'
          : 'border-border bg-card hover:border-border-strong shadow-[var(--shadow-card)]';

  const leftAccentClass =
    lineageSide === 'paternal'
      ? isInLineage || isSelected
        ? 'bg-sage'
        : 'bg-sage/65'
      : lineageSide === 'maternal'
        ? isInLineage || isSelected
          ? 'bg-gold'
          : 'bg-gold/75'
        : isFocusPerson || isSelected
          ? 'bg-sage'
          : isInLineage
            ? 'bg-gold'
            : '';

  const parentBadgePositionClass =
    direction === 'TB'
      ? '-top-3 left-1/2 -translate-x-1/2'
      : '-left-3 top-1/2 -translate-x-1/2 -translate-y-1/2';

  const childBadgePositionClass =
    direction === 'TB'
      ? '-bottom-3 left-1/2 -translate-x-1/2'
      : '-right-3 top-1/2 translate-x-1/2 -translate-y-1/2';

  return (
    <div
      className={`group relative flex h-[92px] w-[224px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all duration-200 select-none ${frameClasses} ${
        isDimmed ? 'opacity-28' : 'opacity-100'
      }`}
    >
      {/* Nuance de bordure gauche paternelle (vert sauge) / maternelle (doré) / active */}
      {leftAccentClass && (
        <span
          aria-hidden="true"
          className={`absolute left-0 top-2 bottom-2 w-[3.5px] rounded-r-full ${leftAccentClass}`}
        />
      )}

      {/* Badge « Centre » pour la personne focale */}
      {isFocusPerson && (
        <span className="pointer-events-none absolute -top-2.5 left-3 z-10 rounded-full bg-sage px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-paper shadow-xs">
          Centre
        </span>
      )}

      {/* Badge extension ancêtres cachés */}
      {hiddenParentsCount > 0 && onExpandParents && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onExpandParents(person.id);
          }}
          title={`Afficher ${hiddenParentsCount} parent${hiddenParentsCount > 1 ? 's' : ''} masqué${hiddenParentsCount > 1 ? 's' : ''}`}
          className={`nodrag nopan absolute ${parentBadgePositionClass} z-20 inline-flex items-center whitespace-nowrap rounded-full border border-sage/35 bg-paper px-2 py-0.5 text-[9.5px] font-semibold text-sage shadow-xs transition-colors hover:border-sage hover:bg-sage hover:text-paper`}
        >
          +{hiddenParentsCount} parent{hiddenParentsCount > 1 ? 's' : ''}
        </button>
      )}

      {/* Badge extension descendants cachés */}
      {hiddenChildrenCount > 0 && onExpandChildren && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onExpandChildren(person.id);
          }}
          title={`Afficher ${hiddenChildrenCount} enfant${hiddenChildrenCount > 1 ? 's' : ''} masqué${hiddenChildrenCount > 1 ? 's' : ''}`}
          className={`nodrag nopan absolute ${childBadgePositionClass} z-20 inline-flex items-center whitespace-nowrap rounded-full border border-gold/45 bg-paper px-2 py-0.5 text-[9.5px] font-semibold text-[#7E6034] shadow-xs transition-colors hover:border-gold hover:bg-gold hover:text-paper`}
        >
          +{hiddenChildrenCount} enfant{hiddenChildrenCount > 1 ? 's' : ''}
        </button>
      )}

      {/* Bouton hover discret « Centrer l'arbre ici » */}
      {!isFocusPerson && onSetFocus && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSetFocus(person.id);
          }}
          title="Centrer l'arbre ici"
          aria-label={`Centrer l'arbre sur ${fullName}`}
          className="nodrag nopan absolute right-1.5 top-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card/95 text-muted opacity-0 shadow-xs transition-all hover:border-sage hover:bg-sage hover:text-paper group-hover:opacity-100 focus:opacity-100"
        >
          <Crosshair className="h-3 w-3" />
        </button>
      )}

      {/* Handles directionnels complets (TB + LR + couples soudés) */}
      <Handle
        id="t-top"
        type="target"
        position={Position.Top}
        isConnectable={false}
        className="!h-1.5 !w-1.5 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
      <Handle
        id="s-top"
        type="source"
        position={Position.Top}
        isConnectable={false}
        className="!h-1.5 !w-1.5 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
      <Handle
        id="t-bottom"
        type="target"
        position={Position.Bottom}
        isConnectable={false}
        className="!h-1.5 !w-1.5 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
      <Handle
        id="s-bottom"
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        className="!h-1.5 !w-1.5 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
      <Handle
        id="t-left"
        type="target"
        position={Position.Left}
        isConnectable={false}
        className="!h-1.5 !w-1.5 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
      <Handle
        id="s-left"
        type="source"
        position={Position.Left}
        isConnectable={false}
        className="!h-1.5 !w-1.5 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
      <Handle
        id="t-right"
        type="target"
        position={Position.Right}
        isConnectable={false}
        className="!h-1.5 !w-1.5 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
      <Handle
        id="s-right"
        type="source"
        position={Position.Right}
        isConnectable={false}
        className="!h-1.5 !w-1.5 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />

      {/* Avatar ou monogramme éditorial compact */}
      <div className="relative shrink-0">
        {person.avatarUrl ? (
          <img
            src={person.avatarUrl}
            alt={fullName}
            className="h-11 w-11 rounded-full border border-border object-cover shadow-xs"
          />
        ) : (
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-full border font-serif text-[15px] font-medium tracking-wide ${avatarTone}`}
          >
            {initials}
          </div>
        )}
        {person.isLiving && (
          <span
            title="Personne en vie"
            className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card bg-sage"
          />
        )}
      </div>

      {/* Informations principales */}
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-start justify-between gap-1">
          <h3 className="truncate font-serif text-[13.5px] font-semibold leading-tight text-ink">
            {fullName}
          </h3>
          <div className="flex shrink-0 items-center gap-1 transition-opacity group-hover:opacity-0">
            {sosaNumber !== undefined && (
              <span
                title={`Numéro Sosa-Stradonitz : ${sosaNumber}`}
                className="inline-flex items-center rounded bg-paper px-1 py-0.5 text-[9px] font-semibold tabular-nums text-muted border border-border/80"
              >
                {sosaNumber}
              </span>
            )}
            {mediaCount > 0 && (
              <span
                title={`${mediaCount} document${mediaCount > 1 ? 's' : ''} d'archive`}
                className="inline-flex items-center gap-0.5 rounded-full bg-gold-soft px-1.5 py-0.5 text-[9.5px] font-medium text-[#7E6034]"
              >
                <FileText className="h-2.5 w-2.5" />
                {mediaCount}
              </span>
            )}
          </div>
        </div>

        {person.maidenName && (
          <p className="truncate font-serif text-[10.5px] leading-tight italic text-muted">
            {getMaidenPrefix(person.gender)} {person.maidenName}
          </p>
        )}

        <p className="text-[11px] font-medium tracking-tight text-sage leading-tight">{lifespan}</p>

        {location && (
          <p className="flex items-center gap-1 truncate text-[10.5px] text-muted leading-tight">
            <MapPin className="h-2.5 w-2.5 shrink-0 text-gold" />
            <span className="truncate">{location}</span>
          </p>
        )}
      </div>
    </div>
  );
}

export const PersonNode = memo(PersonNodeComponent);
