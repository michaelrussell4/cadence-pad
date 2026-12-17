import type { PoemAnalysis } from '../types';

export const RHYME_PALETTE = [
  '#7c3aed', // amethyst violet
  '#2563eb', // cobalt sapphire
  '#0d9488', // studio teal
  '#db2777', // berry rose
  '#4f46e5', // royal indigo
  '#d97706', // warm amber
  '#059669', // emerald
  '#9333ea', // orchid purple
  '#0284c7', // cerulean
  '#e11d48', // crimson
];

export function rhymeColor(groupIdx: number): string {
  return RHYME_PALETTE[groupIdx % RHYME_PALETTE.length];
}

export function internalRhymeColor(groupIdx: number): string {
  return RHYME_PALETTE[(groupIdx + 4) % RHYME_PALETTE.length];
}

export function nearRhymeColor(groupIdx: number): string {
  return RHYME_PALETTE[(groupIdx + 7) % RHYME_PALETTE.length];
}

/**
 * Renders the Cadence Wave: an SVG syllable rhythm chart across all content lines
 * with optional target-syllable reference markers.
 */
export function renderCadenceWaveSvg(analysis: PoemAnalysis): string {
  const activeLines = analysis.lines.filter(
    (l) => !l.isEmpty && !l.isSectionHeader,
  );
  if (activeLines.length === 0) {
    return `<div class="viz-empty">Write a few lines to see your syllable cadence wave.</div>`;
  }

  const maxSyl = Math.max(
    10,
    ...activeLines.map((l) => Math.max(l.syllables, l.targetSyllables ?? 0)),
  );
  const width = 320;
  const height = 112;
  const padX = 14;
  const padTop = 14;
  const padBottom = 22;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;
  const stepX = activeLines.length > 1 ? innerW / (activeLines.length - 1) : 0;
  const barW = Math.max(5, Math.min(18, innerW / Math.max(activeLines.length * 1.6, 1)));

  const points: Array<{ x: number; y: number; syl: number; target: number | null; group: number | null; lineNum: number }> = [];

  for (let i = 0; i < activeLines.length; i++) {
    const l = activeLines[i];
    const x =
      activeLines.length === 1 ? width / 2 : padX + i * stepX;
    const y = padTop + innerH - (l.syllables / maxSyl) * innerH;
    points.push({
      x,
      y,
      syl: l.syllables,
      target: l.targetSyllables,
      group: l.endRhymeGroup,
      lineNum: l.lineIndex + 1,
    });
  }

  const bars = points
    .map((p) => {
      const barH = Math.max(2, padTop + innerH - p.y);
      const fill = p.group !== null ? rhymeColor(p.group) : 'var(--accent)';
      return `<rect x="${(p.x - barW / 2).toFixed(1)}" y="${p.y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="3" fill="${fill}" opacity="0.28"><title>Line ${p.lineNum}: ${p.syl} syllables</title></rect>`;
    })
    .join('');

  const polyline =
    points.length > 1
      ? `<polyline fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" />`
      : '';

  const dots = points
    .map((p) => {
      const fill = p.group !== null ? rhymeColor(p.group) : 'var(--accent)';
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.4" fill="${fill}" stroke="var(--surface)" stroke-width="1.5"><title>Line ${p.lineNum}: ${p.syl} syllables</title></circle>`;
    })
    .join('');

  // Target guide polyline if form has syllable targets
  const targetPts = points.filter((p) => p.target !== null);
  let targetGuide = '';
  if (targetPts.length > 1) {
    const tCoords = targetPts
      .map((p) => {
        const ty = padTop + innerH - ((p.target ?? 0) / maxSyl) * innerH;
        return `${p.x.toFixed(1)},${ty.toFixed(1)}`;
      })
      .join(' ');
    targetGuide = `<polyline fill="none" stroke="var(--ink-muted)" stroke-width="1.2" stroke-dasharray="4 3" points="${tCoords}" />`;
  }

  return `
    <svg class="cadence-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Syllable cadence wave">
      <line x1="${padX}" y1="${padTop + innerH}" x2="${width - padX}" y2="${padTop + innerH}" stroke="var(--border)" stroke-width="1" />
      ${targetGuide}
      ${bars}
      ${polyline}
      ${dots}
      <text x="${padX}" y="${height - 5}" font-size="9" fill="var(--ink-muted)">Line 1</text>
      <text x="${width - padX}" y="${height - 5}" text-anchor="end" font-size="9" fill="var(--ink-muted)">Line ${activeLines.length} · max ${maxSyl} syl</text>
    </svg>
  `;
}

/**
 * Renders curved SVG Rhyme Arcs connecting rhyming line-endings.
 */
export function renderRhymeArcsSvg(analysis: PoemAnalysis): string {
  const activeLines = analysis.lines.filter(
    (l) => !l.isEmpty && !l.isSectionHeader,
  );
  if (activeLines.length < 2) {
    return `<div class="viz-empty">Add rhyming lines to map rhyme arcs.</div>`;
  }

  const width = 320;
  const height = 84;
  const padX = 16;
  const baseY = 62;
  const innerW = width - padX * 2;
  const stepX = innerW / Math.max(1, activeLines.length - 1);

  const arcs: string[] = [];
  const lastSeenByGroup = new Map<number, number>();

  for (let i = 0; i < activeLines.length; i++) {
    const l = activeLines[i];
    if (l.endRhymeGroup !== null) {
      const prev = lastSeenByGroup.get(l.endRhymeGroup);
      if (prev !== undefined) {
        const x1 = padX + prev * stepX;
        const x2 = padX + i * stepX;
        const span = x2 - x1;
        const arcH = Math.min(48, Math.max(16, span * 0.38));
        const cx = (x1 + x2) / 2;
        const cy = baseY - arcH;
        const color = rhymeColor(l.endRhymeGroup);
        arcs.push(
          `<path d="M ${x1.toFixed(1)} ${baseY} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${baseY}" fill="none" stroke="${color}" stroke-width="2" opacity="0.85" />`,
        );
      }
      lastSeenByGroup.set(l.endRhymeGroup, i);
    }
  }

  const nodes = activeLines
    .map((l, i) => {
      const x = padX + i * stepX;
      const color =
        l.endRhymeGroup !== null ? rhymeColor(l.endRhymeGroup) : 'var(--border-strong)';
      const label = l.endRhymeLabel || '·';
      return `
        <circle cx="${x.toFixed(1)}" cy="${baseY}" r="4" fill="${color}" />
        <text x="${x.toFixed(1)}" y="${baseY + 15}" text-anchor="middle" font-size="9.5" font-weight="600" fill="${color}">${label}</text>
      `;
    })
    .join('');

  return `
    <svg class="rhyme-arcs-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Rhyme connection arcs">
      <line x1="${padX}" y1="${baseY}" x2="${width - padX}" y2="${baseY}" stroke="var(--border)" stroke-width="1" />
      ${arcs.join('')}
      ${nodes}
    </svg>
  `;
}
