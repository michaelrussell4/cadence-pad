import { POETIC_FORMS } from '../data/forms';
import type { Draft, PoemAnalysis } from '../types';

function slugify(title: string): string {
  const clean = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'untitled-poem';
}

export function buildPlainTextExport(draft: Draft): string {
  const heading = draft.title.trim();
  if (!heading) return draft.content;
  return `${heading}\n${'='.repeat(Math.min(48, heading.length))}\n\n${draft.content}\n`;
}

export function buildMarkdownExport(
  draft: Draft,
  analysis: PoemAnalysis,
  includeNotes = true,
): string {
  const title = draft.title.trim() || 'Untitled';
  const formName = POETIC_FORMS[draft.form].name;
  const dateStr = new Date().toISOString().slice(0, 10);

  const bodyLines = draft.content
    .split('\n')
    .map((line) => (line.trim().length > 0 ? `${line}  ` : ''))
    .join('\n');

  let md = `---\ntitle: "${title.replace(/"/g, '\\"')}"\nform: "${formName}"\ndate: "${dateStr}"\nrhyme_scheme: "${analysis.stats.rhymeScheme}"\nmeter: "${analysis.stats.dominantMeter}"\n---\n\n# ${title}\n\n${bodyLines}\n`;

  if (includeNotes) {
    md += `\n---\n\n*Written in Cadence · ${analysis.stats.words} words · ${analysis.stats.totalSyllables} syllables · Rhyme scheme: \`${analysis.stats.rhymeScheme}\` · Meter: ${analysis.stats.dominantMeter}*\n`;
  }

  return md;
}

export function buildAnnotatedText(draft: Draft, analysis: PoemAnalysis): string {
  const lines = analysis.lines.map((line) => {
    if (line.isEmpty) return '';
    if (line.isSectionHeader) return line.text;
    const syl = String(line.syllables).padStart(2, ' ');
    const rhyme = line.endRhymeLabel ? `[${line.endRhymeLabel}]` : '   ';
    return `${syl} | ${rhyme}  ${line.text}`;
  });
  return `${draft.title || 'Untitled'}\n\n${lines.join('\n')}`;
}

export function downloadFile(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportDraftAsTxt(draft: Draft): void {
  downloadFile(`${slugify(draft.title)}.txt`, buildPlainTextExport(draft));
}

export function exportDraftAsMarkdown(
  draft: Draft,
  analysis: PoemAnalysis,
): void {
  downloadFile(
    `${slugify(draft.title)}.md`,
    buildMarkdownExport(draft, analysis),
    'text/markdown;charset=utf-8',
  );
}
