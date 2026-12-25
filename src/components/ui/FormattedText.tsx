import React from 'react';

/** Текст шага: куски в `обратных кавычках` показываем как код */
export const FormattedText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {text.split(/(`[^`]+`)/g).map((part, i) =>
      part.length > 2 && part.startsWith('`') && part.endsWith('`') ? (
        <code key={i} className="px-1.5 py-0.5 rounded-md bg-subtle border border-line font-mono text-[0.9em]">{part.slice(1, -1)}</code>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    )}
  </>
);
