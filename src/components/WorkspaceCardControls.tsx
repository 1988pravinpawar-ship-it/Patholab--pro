import React from 'react';
import { ArrowUp, ArrowDown, ArrowLeftRight, Minus, Plus, SlidersHorizontal } from 'lucide-react';
import type { WorkspaceCardConfig, WorkspaceCardId } from '../utils/workspaceCardLayout';

interface WorkspaceCardControlsProps {
  cardId: WorkspaceCardId;
  config?: WorkspaceCardConfig;
  editMode: boolean;
  language: 'mr' | 'en';
  allowMoveColumn?: boolean;
  allowReorder?: boolean;
  onAdjust?: (cardId: WorkspaceCardId, patch: Partial<WorkspaceCardConfig>) => void;
  onMoveOrder?: (cardId: WorkspaceCardId, direction: 'up' | 'down') => void;
  onToggleEditMode?: () => void;
}

export const WorkspaceCardControls: React.FC<WorkspaceCardControlsProps> = ({
  cardId,
  config,
  editMode,
  language,
  allowMoveColumn = true,
  allowReorder = true,
  onAdjust,
  onMoveOrder,
  onToggleEditMode,
}) => {
  const isMr = language === 'mr';
  if (!onAdjust && !onToggleEditMode) return null;

  if (!editMode) {
    if (!onToggleEditMode) return null;
    return (
      <button
        type="button"
        tabIndex={-1}
        onClick={onToggleEditMode}
        title={isMr ? 'या चौकटीचा आकार / जागा बदला' : 'Edit card size & position'}
        className="px-1.5 py-0.5 rounded-md bg-white/80 hover:bg-amber-50 text-[#475569] hover:text-[#92400E] border border-[#CBD5E1] text-[10px] font-bold flex items-center gap-0.5 cursor-pointer shrink-0 transition"
      >
        <SlidersHorizontal className="w-2.5 h-2.5" />
        <span>{isMr ? 'एडिट' : 'Edit'}</span>
      </button>
    );
  }

  const widthPct = config?.widthPct ?? 100;
  const maxHeightPx = config?.maxHeightPx ?? 0;

  return (
    <div className="flex flex-wrap items-center gap-1 bg-amber-50 border border-amber-400 rounded-lg px-1.5 py-0.5 text-[10px] font-extrabold text-[#78350F] shrink-0">
      {onAdjust && (
        <>
          <span className="hidden sm:inline">{isMr ? 'रुंदी:' : 'W:'}</span>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onAdjust(cardId, { widthPct: Math.max(50, widthPct - 10) })}
            className="w-5 h-5 rounded bg-white border border-amber-400 hover:bg-amber-100 flex items-center justify-center cursor-pointer"
            title={isMr ? 'रुंदी कमी करा' : 'Narrower'}
          >
            <Minus className="w-2.5 h-2.5" />
          </button>
          <span className="font-mono min-w-[28px] text-center">{widthPct}%</span>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onAdjust(cardId, { widthPct: Math.min(100, widthPct + 10) })}
            className="w-5 h-5 rounded bg-white border border-amber-400 hover:bg-amber-100 flex items-center justify-center cursor-pointer"
            title={isMr ? 'रुंदी वाढवा' : 'Wider'}
          >
            <Plus className="w-2.5 h-2.5" />
          </button>

          <span className="hidden sm:inline ml-0.5">{isMr ? 'उंची:' : 'H:'}</span>
          <button
            type="button"
            tabIndex={-1}
            onClick={() =>
              onAdjust(cardId, {
                maxHeightPx: maxHeightPx === 0 ? 320 : Math.max(160, maxHeightPx - 60),
              })
            }
            className="w-5 h-5 rounded bg-white border border-amber-400 hover:bg-amber-100 flex items-center justify-center cursor-pointer"
            title={isMr ? 'उंची कमी करा' : 'Shorter'}
          >
            <Minus className="w-2.5 h-2.5" />
          </button>
          <span className="font-mono min-w-[30px] text-center">
            {maxHeightPx > 0 ? `${maxHeightPx}` : 'Auto'}
          </span>
          <button
            type="button"
            tabIndex={-1}
            onClick={() =>
              onAdjust(cardId, {
                maxHeightPx: maxHeightPx === 0 ? 0 : maxHeightPx + 60 > 760 ? 0 : maxHeightPx + 60,
              })
            }
            className="w-5 h-5 rounded bg-white border border-amber-400 hover:bg-amber-100 flex items-center justify-center cursor-pointer"
            title={isMr ? 'उंची वाढवा / Auto' : 'Taller / Auto'}
          >
            <Plus className="w-2.5 h-2.5" />
          </button>
        </>
      )}

      {allowReorder && onMoveOrder && (
        <>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onMoveOrder(cardId, 'up')}
            className="w-5 h-5 rounded bg-white border border-amber-400 hover:bg-amber-100 flex items-center justify-center cursor-pointer"
            title={isMr ? 'वर हलवा' : 'Move Up'}
          >
            <ArrowUp className="w-2.5 h-2.5" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onMoveOrder(cardId, 'down')}
            className="w-5 h-5 rounded bg-white border border-amber-400 hover:bg-amber-100 flex items-center justify-center cursor-pointer"
            title={isMr ? 'खाली हलवा' : 'Move Down'}
          >
            <ArrowDown className="w-2.5 h-2.5" />
          </button>
        </>
      )}

      {allowMoveColumn && onAdjust && config && (
        <button
          type="button"
          tabIndex={-1}
          onClick={() =>
            onAdjust(cardId, { column: config.column === 'left' ? 'right' : 'left' })
          }
          className="px-1.5 h-5 rounded bg-white border border-amber-400 hover:bg-amber-100 flex items-center gap-0.5 cursor-pointer"
          title={isMr ? 'डावीकडे / उजवीकडे हलवा' : 'Move Left / Right'}
        >
          <ArrowLeftRight className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  );
};
