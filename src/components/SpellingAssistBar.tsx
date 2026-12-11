import React, { useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import { detectSpellingIssues, applySpellingFix } from '../utils/textFormatting';

interface SpellingAssistBarProps {
  value: string;
  onApply: (fixedValue: string) => void;
  language?: 'en' | 'mr';
  compact?: boolean;
}

export const SpellingAssistBar: React.FC<SpellingAssistBarProps> = ({
  value,
  onApply,
  language = 'en',
  compact = false,
}) => {
  const isMr = language === 'mr';
  const issues = useMemo(() => detectSpellingIssues(value), [value]);

  if (issues.length === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 bg-[#FFFBEB] border border-[#F59E0B]/40 rounded-lg px-2.5 ${
        compact ? 'py-1 text-xs mt-1' : 'py-1.5 text-xs sm:text-sm mt-1.5'
      }`}
    >
      <span className="inline-flex items-center gap-1 font-bold text-[#92400E]">
        <Sparkles className="w-3.5 h-3.5 text-[#D97706]" />
        <span>{isMr ? 'स्पेलिंग दुरुस्ती:' : 'Spelling Fix:'}</span>
      </span>
      {issues.map((issue) => (
        <button
          key={`${issue.wrong}-${issue.suggestion}`}
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onApply(applySpellingFix(value, issue.wrong, issue.suggestion));
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-[#FEF3C7] text-[#17324D] border border-[#D97706]/40 font-bold cursor-pointer transition shadow-2xs"
          title={
            isMr
              ? `"${issue.wrong}" बदलून "${issue.suggestion}" करा`
              : `Replace "${issue.wrong}" with "${issue.suggestion}"`
          }
        >
          <span className="line-through text-[#B91C1C]/75 font-normal">{issue.wrong}</span>
          <span>→</span>
          <span className="text-[#0F766E]">{issue.suggestion}</span>
        </button>
      ))}
    </div>
  );
};
