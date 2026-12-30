import { Handle, Position, type NodeProps } from '@xyflow/react';
import { memo } from 'react';
import type { UnionNodeData } from '../types/genealogy';
import { formatUnionType } from '../utils/formatters';

function UnionNodeComponent({ data }: NodeProps) {
  const { union, isInLineage, isDimmed } = data as UnionNodeData;

  const hasPartners = Boolean(union.partner1Id || union.partner2Id);
  const tooltipParts = hasPartners
    ? [formatUnionType(union.unionType)]
    : ['Fratrie (parents non renseignés)'];
  if (union.startDateText) tooltipParts.push(union.startDateText);
  if (union.startPlace) tooltipParts.push(union.startPlace);
  tooltipParts.push('Cliquer pour modifier');
  const tooltip = tooltipParts.join(' · ');

  const borderClass = isInLineage
    ? 'border-gold ring-2 ring-gold/25 scale-110 shadow-xs'
    : union.unionType === 'divorced'
      ? 'border-border-strong shadow-[0_1px_2px_rgba(31,36,33,0.1)]'
      : 'border-gold/65 shadow-[0_1px_2px_rgba(31,36,33,0.1)]';

  return (
    <div
      title={tooltip}
      className={`relative flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border bg-paper transition-all duration-200 hover:scale-125 hover:border-sage hover:shadow-md ${borderClass} ${
        isDimmed ? 'opacity-20' : 'opacity-100'
      }`}
    >
      <Handle
        id="t-left"
        type="target"
        position={Position.Left}
        isConnectable={false}
        className="!h-1 !w-1 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
      <Handle
        id="t-right"
        type="target"
        position={Position.Right}
        isConnectable={false}
        className="!h-1 !w-1 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
      <Handle
        id="t-top"
        type="target"
        position={Position.Top}
        isConnectable={false}
        className="!h-1 !w-1 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
      <Handle
        id="t-bottom"
        type="target"
        position={Position.Bottom}
        isConnectable={false}
        className="!h-1 !w-1 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />

      {!hasPartners ? (
        <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" aria-hidden="true">
          <circle cx="8" cy="12" r="2.6" fill="#2D5A4C" opacity="0.75" />
          <circle cx="16" cy="12" r="2.6" fill="#B08D57" opacity="0.85" />
          <path d="M10.6 12h2.8" stroke="#8C8370" strokeWidth="1.8" strokeDasharray="2 1.5" />
        </svg>
      ) : union.unionType === 'marriage' ? (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
          <circle cx="9.2" cy="12" r="4.6" stroke="#B08D57" strokeWidth="2" />
          <circle cx="14.8" cy="12" r="4.6" stroke="#2D5A4C" strokeWidth="2" />
        </svg>
      ) : union.unionType === 'pacs' ? (
        <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" aria-hidden="true">
          <rect
            x="6.5"
            y="6.5"
            width="11"
            height="11"
            rx="2"
            transform="rotate(45 12 12)"
            stroke="#2D5A4C"
            strokeWidth="2.1"
            fill="#EAF0ED"
          />
          <circle cx="12" cy="12" r="2" fill="#B08D57" />
        </svg>
      ) : union.unionType === 'partnership' ? (
        <span className="h-2 w-2 rounded-full border-[1.5px] border-sage bg-sage-soft" />
      ) : union.unionType === 'divorced' ? (
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
          <circle cx="8.2" cy="12" r="4" stroke="#8C8370" strokeWidth="1.9" />
          <circle cx="15.8" cy="12" r="4" stroke="#8C8370" strokeWidth="1.9" />
          <path d="M5 18L19 6" stroke="#9B4D42" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-gold/85" />
      )}

      <Handle
        id="s-bottom"
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        className="!h-1 !w-1 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
      <Handle
        id="s-right"
        type="source"
        position={Position.Right}
        isConnectable={false}
        className="!h-1 !w-1 !border-0 !bg-transparent opacity-0 pointer-events-none"
      />
    </div>
  );
}

export const UnionNode = memo(UnionNodeComponent);
