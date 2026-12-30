import type { NodeProps } from '@xyflow/react';
import { memo } from 'react';
import type { GenerationMarkerNodeData } from '../types/genealogy';

function GenerationMarkerNodeComponent({ data }: NodeProps) {
  const { generation, label, sublabel, direction } = data as GenerationMarkerNodeData;
  const isCenter = generation === 0;

  if (direction === 'LR') {
    return (
      <div
        className="pointer-events-none select-none flex w-[224px] flex-col items-center justify-end pb-2"
        aria-hidden="true"
      >
        <span
          className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${
            isCenter ? 'text-sage' : 'text-gold'
          }`}
        >
          {label}
        </span>
        {sublabel && (
          <span
            className={`mt-0.5 truncate max-w-full font-serif text-[12px] ${
              isCenter ? 'font-semibold text-ink' : 'italic text-muted'
            }`}
          >
            {sublabel}
          </span>
        )}
        <span
          className={`mt-1.5 h-px w-24 ${isCenter ? 'bg-sage/45' : 'bg-border-strong/70'}`}
        />
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-none select-none flex h-[48px] w-[176px] flex-col items-end justify-center border-r pr-3.5 text-right ${
        isCenter ? 'border-sage/50' : 'border-border-strong/70'
      }`}
      aria-hidden="true"
    >
      <span
        className={`text-[10px] font-semibold uppercase tracking-[0.14em] leading-none ${
          isCenter ? 'text-sage' : 'text-gold'
        }`}
      >
        {label}
      </span>
      {sublabel && (
        <span
          className={`mt-1 truncate max-w-full font-serif text-[12px] leading-tight ${
            isCenter ? 'font-semibold text-ink' : 'italic text-muted'
          }`}
        >
          {sublabel}
        </span>
      )}
    </div>
  );
}

export const GenerationMarkerNode = memo(GenerationMarkerNodeComponent);
