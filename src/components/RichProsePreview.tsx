import React from 'react';

interface RichProsePreviewProps {
  content: string;
  sectionId?: string;
  activeSectionId?: string;
  spokenParagraphIndex?: number | null;
  maxBlocks?: number;
  compact?: boolean;
  paragraphStyle?: 'indented' | 'spaced';
  textAlign?: 'justify' | 'left';
  dropCaps?: boolean;
  sceneOrnament?: string;
}

export function renderInlineNodes(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRe = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-zinc-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('__') && token.endsWith('__')) {
      nodes.push(
        <u key={key++} className="underline decoration-zinc-500 underline-offset-2">
          {token.slice(2, -2)}
        </u>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

const SCENE_BREAK_MARKERS = new Set([
  '* * *',
  '***',
  '---',
  '• • •',
  '❦',
  '— — —',
]);

export const RichProsePreview: React.FC<RichProsePreviewProps> = ({
  content,
  sectionId,
  activeSectionId,
  spokenParagraphIndex = null,
  maxBlocks,
  compact = false,
  paragraphStyle = 'spaced',
  textAlign = 'left',
  dropCaps = false,
  sceneOrnament = '* * *',
}) => {
  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let isFirstParagraph = true;

  for (let i = 0; i < lines.length; i++) {
    if (maxBlocks !== undefined && elements.length >= maxBlocks) break;

    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const leadingTabs =
      rawLine.match(/^\t+/)?.[0].length ?? (rawLine.startsWith('    ') ? 1 : 0);

    const isSpoken =
      spokenParagraphIndex !== null &&
      spokenParagraphIndex === i &&
      (!sectionId || !activeSectionId || sectionId === activeSectionId);

    if (SCENE_BREAK_MARKERS.has(trimmed)) {
      elements.push(
        <div
          key={`break-${i}`}
          className={`text-center tracking-[0.3em] text-zinc-400 ${compact ? 'py-1.5 text-[10px]' : 'py-3'}`}
        >
          {sceneOrnament}
        </div>
      );
      isFirstParagraph = true;
      continue;
    }

    const figMatch = trimmed.match(/^\[Figure:\s*(.+)\]$/i);
    if (figMatch) {
      elements.push(
        <figure
          key={`fig-${i}`}
          className={`border border-dashed border-zinc-300 rounded-md bg-[#FAF9F6] text-center ${
            compact ? 'px-2.5 py-2 my-1.5 text-[9.5px]' : 'px-4 py-3 my-3 text-xs'
          } text-zinc-600`}
        >
          <div className="uppercase tracking-widest text-[9px] font-medium text-zinc-400 mb-0.5">
            Figure
          </div>
          <figcaption className="italic">{figMatch[1]}</figcaption>
        </figure>
      );
      isFirstParagraph = true;
      continue;
    }

    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|[\s:-]+\|/.test(lines[i + 1].trim())
    ) {
      const rows: string[][] = [];
      let j = i;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        const rowLine = lines[j].trim();
        if (!/^\|[\s|:-]+\|$/.test(rowLine)) {
          rows.push(
            rowLine
              .slice(1, -1)
              .split('|')
              .map((c) => c.trim())
          );
        }
        j++;
      }
      i = j - 1;
      if (rows.length > 0) {
        const headers = rows[0];
        const bodyRows = rows.slice(1);
        elements.push(
          <div key={`tbl-${i}`} className="overflow-x-auto my-2">
            <table
              className={`w-full border-collapse border border-zinc-300 ${
                compact ? 'text-[9px]' : 'text-xs'
              }`}
            >
              <thead>
                <tr className="bg-[#FAF9F6]">
                  {headers.map((h, hi) => (
                    <th
                      key={hi}
                      className={`border border-zinc-300 font-semibold text-left text-zinc-800 ${
                        compact ? 'px-1.5 py-1' : 'px-3 py-1.5'
                      }`}
                    >
                      {renderInlineNodes(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className={`border border-zinc-300 text-zinc-700 align-top ${
                          compact ? 'px-1.5 py-1' : 'px-3 py-1.5'
                        }`}
                      >
                        {renderInlineNodes(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        isFirstParagraph = true;
        continue;
      }
    }

    if (/^###\s+/.test(trimmed)) {
      elements.push(
        <h4
          key={`h3-${i}`}
          className={`font-display font-semibold text-zinc-900 ${
            compact ? 'text-[11px] pt-1.5' : 'text-lg pt-2'
          }`}
        >
          {renderInlineNodes(trimmed.replace(/^###\s+/, ''))}
        </h4>
      );
      isFirstParagraph = true;
      continue;
    }

    if (/^##?\s+/.test(trimmed)) {
      elements.push(
        <h3
          key={`h2-${i}`}
          className={`font-display font-semibold text-zinc-900 ${
            compact ? 'text-xs pt-2' : 'text-xl pt-3'
          }`}
        >
          {renderInlineNodes(trimmed.replace(/^##?\s+/, ''))}
        </h3>
      );
      isFirstParagraph = true;
      continue;
    }

    if (trimmed.startsWith('> ')) {
      elements.push(
        <blockquote
          key={`quote-${i}`}
          className={`italic text-zinc-600 border-l-2 border-zinc-300 pl-3 ${
            compact ? 'text-[10px] my-1' : 'text-[16px] my-2'
          }`}
        >
          {renderInlineNodes(trimmed.slice(2))}
        </blockquote>
      );
      isFirstParagraph = true;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      let j = i;
      while (j < lines.length && /^[-*]\s+/.test(lines[j].trim())) {
        items.push(lines[j].trim().replace(/^[-*]\s+/, ''));
        j++;
      }
      i = j - 1;
      elements.push(
        <ul
          key={`ul-${i}`}
          className={`list-disc pl-5 space-y-1 text-zinc-800 ${
            compact ? 'text-[10px]' : ''
          }`}
        >
          {items.map((item, li) => (
            <li key={li}>{renderInlineNodes(item)}</li>
          ))}
        </ul>
      );
      isFirstParagraph = true;
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      let j = i;
      while (j < lines.length && /^\d+\.\s+/.test(lines[j].trim())) {
        items.push(lines[j].trim().replace(/^\d+\.\s+/, ''));
        j++;
      }
      i = j - 1;
      elements.push(
        <ol
          key={`ol-${i}`}
          className={`list-decimal pl-5 space-y-1 text-zinc-800 ${
            compact ? 'text-[10px]' : ''
          }`}
        >
          {items.map((item, li) => (
            <li key={li}>{renderInlineNodes(item)}</li>
          ))}
        </ol>
      );
      isFirstParagraph = true;
      continue;
    }

    const indentClass =
      leadingTabs === 0 && paragraphStyle === 'indented' && !isFirstParagraph
        ? compact
          ? 'indent-4'
          : 'indent-7'
        : '';
    const dropCapClass =
      leadingTabs === 0 && dropCaps && isFirstParagraph
        ? compact
          ? 'first-letter:float-left first-letter:text-[1.95em] first-letter:font-semibold first-letter:pr-[2px] first-letter:leading-[0.86] first-letter:mt-[2px]'
          : 'first-letter:float-left first-letter:text-4xl first-letter:font-semibold first-letter:pr-1.5 first-letter:leading-[0.85]'
        : '';

    elements.push(
      <p
        key={`p-${i}`}
        style={
          leadingTabs > 0
            ? { paddingLeft: `${leadingTabs * (compact ? 14 : 28)}px` }
            : undefined
        }
        className={`rounded px-1.5 py-0.5 transition-colors ${
          textAlign === 'justify' ? 'text-justify' : 'text-left'
        } ${indentClass} ${dropCapClass} ${
          isSpoken ? 'bg-[#1D4ED8]/10 ring-1 ring-[#1D4ED8]/30' : ''
        }`}
      >
        {renderInlineNodes(trimmed)}
      </p>
    );
    isFirstParagraph = false;
  }

  return (
    <div
      className={`${
        paragraphStyle === 'spaced'
          ? compact
            ? 'space-y-2'
            : 'space-y-4'
          : compact
            ? 'space-y-0.5'
            : 'space-y-1'
      }`}
    >
      {elements}
    </div>
  );
};
