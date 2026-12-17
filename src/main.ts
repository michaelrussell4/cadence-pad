import './styles.css';
import { fetchDatamuseEnrichment, fetchDictionary } from './api/lookup';
import {
  buildAnnotatedText,
  exportDraftAsMarkdown,
  exportDraftAsTxt,
} from './export/exporter';
import { analyzePoem } from './phonetics/analyzer';
import { PhoneticLexicon, normalizeWord } from './phonetics/lexicon';
import type {
  DatamuseEnrichment,
  DictionaryResult,
  Draft,
  HighlightOptions,
  PoemAnalysis,
} from './types';
import {
  internalRhymeColor,
  nearRhymeColor,
  renderCadenceWaveSvg,
  renderRhymeArcsSvg,
  rhymeColor,
} from './visualizations/charts';

const STORAGE_PAD_KEY = 'cadence.pad.v2';
const STORAGE_THEME_KEY = 'cadence.theme.v1';

const lexicon = new PhoneticLexicon();

type AccordionKey = 'perfect' | 'near' | 'definitions' | 'thesaurus' | 'imagery';

interface AppState {
  pad: Draft;
  highlights: HighlightOptions;
  activeTab: 'lookup' | 'visuals';
  selectedWord: string;
  selectedWordRange: { start: number; end: number } | null;
  syllableFilter: number | 'all';
  theme: 'paper' | 'midnight';
  openSections: Record<AccordionKey, boolean>;
  dictResult: DictionaryResult | null;
  datamuse: DatamuseEnrichment | null;
  loadingApi: boolean;
  analysis: PoemAnalysis;
}

function loadPad(): Draft {
  try {
    const raw = localStorage.getItem(STORAGE_PAD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Draft>;
      return {
        id: 'pad',
        title: typeof parsed.title === 'string' ? parsed.title : '',
        form: 'free',
        content: typeof parsed.content === 'string' ? parsed.content : '',
        updatedAt: Date.now(),
      };
    }
  } catch {
    // ignore
  }
  return {
    id: 'pad',
    title: '',
    form: 'free',
    content: '',
    updatedAt: Date.now(),
  };
}

function savePad(pad: Draft): void {
  try {
    localStorage.setItem(
      STORAGE_PAD_KEY,
      JSON.stringify({ title: pad.title, content: pad.content }),
    );
  } catch {
    // ignore storage quota errors
  }
}

const initialPad = loadPad();
const initialTheme =
  (localStorage.getItem(STORAGE_THEME_KEY) as 'paper' | 'midnight') || 'paper';

const state: AppState = {
  pad: initialPad,
  highlights: {
    endRhymes: true,
    internalRhymes: true,
    nearRhymes: true,
    syllables: true,
    stressMarks: false,
    alliteration: false,
  },
  activeTab: 'lookup',
  selectedWord: '',
  selectedWordRange: null,
  syllableFilter: 'all',
  theme: initialTheme,
  openSections: {
    perfect: true,
    near: true,
    definitions: false,
    thesaurus: true,
    imagery: false,
  },
  dictResult: null,
  datamuse: null,
  loadingApi: false,
  analysis: analyzePoem(initialPad.content, lexicon, 'free'),
};

document.documentElement.setAttribute('data-theme', state.theme);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let toastTimer: number | undefined;
function showToast(msg: string): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), 2200);
}

function recomputeAnalysis(): void {
  state.analysis = analyzePoem(state.pad.content, lexicon, 'free');
}

function renderBackdropHtml(): string {
  const hl = state.highlights;
  return (
    state.analysis.lines
      .map((line) => {
        if (line.isEmpty) return '';
        if (line.isSectionHeader) {
          return `<span class="hl-section">${escapeHtml(line.text)}</span>`;
        }
        return line.tokens
          .map((tok) => {
            const safe = escapeHtml(tok.text);
            if (!tok.isWord) return safe;

            const classes: string[] = [];
            let style = '';

            if (hl.endRhymes && tok.endRhymeGroup !== undefined) {
              const color = rhymeColor(tok.endRhymeGroup);
              classes.push('hl-end-rhyme');
              style = `background:${color}24;border-bottom:2px solid ${color};`;
            } else if (hl.nearRhymes && tok.nearRhymeGroup !== undefined) {
              const color = nearRhymeColor(tok.nearRhymeGroup);
              classes.push('hl-near');
              style = `background:${color}16;border-bottom:2px dashed ${color};`;
            } else if (
              hl.internalRhymes &&
              tok.internalRhymeGroup !== undefined
            ) {
              const color =
                tok.internalMatchesEndGroup !== undefined
                  ? rhymeColor(tok.internalMatchesEndGroup)
                  : internalRhymeColor(tok.internalRhymeGroup);
              classes.push('hl-internal');
              style = `background:${color}1f;border-bottom:2px dotted ${color};`;
            }

            if (hl.alliteration && tok.isAlliteration) {
              classes.push('hl-allit');
            }

            let stressAttr = '';
            if (hl.stressMarks && tok.stress) {
              const marks = tok.stress
                .replace(/1|2/g, '´')
                .replace(/0/g, '˘');
              classes.push('hl-word-stress');
              stressAttr = ` data-stress="${marks}"`;
            }

            if (classes.length === 0) return safe;
            return `<span class="${classes.join(' ')}"${style ? ` style="${style}"` : ''}${stressAttr}>${safe}</span>`;
          })
          .join('');
      })
      .join('\n') + '\n'
  );
}

function renderGutterHtml(): string {
  const hl = state.highlights;
  return state.analysis.lines
    .map((line) => {
      if (line.isEmpty || line.isSectionHeader) {
        return `<div class="gutter-line"></div>`;
      }
      const sylPart = hl.syllables
        ? `<span class="syl-badge" title="${line.syllables} syllables">${line.syllables}</span>`
        : '';

      const rhymePart =
        hl.endRhymes && line.endRhymeGroup !== null
          ? `<span class="rhyme-pill" style="background:${rhymeColor(line.endRhymeGroup)}" title="Rhyme group ${line.endRhymeLabel}">${line.endRhymeLabel}</span>`
          : hl.nearRhymes && line.nearRhymeGroup !== null
            ? `<span class="rhyme-pill" style="background:${nearRhymeColor(line.nearRhymeGroup)}" title="Near/slant rhyme pair">~</span>`
            : `<span style="width:19px;display:inline-block"></span>`;

      return `<div class="gutter-line">${sylPart}${rhymePart}</div>`;
    })
    .join('');
}

function renderStatsHtml(): string {
  const s = state.analysis.stats;
  const uniquePct =
    s.words > 0 ? Math.round((s.uniqueWords / s.words) * 100) : 0;
  return `
    <div class="stat-strip">
      <span class="stat-item"><strong>${s.words}</strong> words${s.words > 0 ? ` (${uniquePct}% unique)` : ''}</span>
      <span class="stat-item"><strong>${s.totalSyllables}</strong> syl (${s.avgSyllablesPerLine}/line)</span>
      <span class="stat-item">Scheme: <strong>${escapeHtml(s.rhymeScheme)}</strong></span>
      <span class="stat-item">Meter: <strong>${escapeHtml(s.dominantMeter)}</strong></span>
      <span class="stat-item">~${s.estimatedSeconds}s read</span>
    </div>
    <span class="lexicon-pill">${lexicon.isReady ? `${lexicon.wordCount.toLocaleString()} words ready` : 'Loading lexicon…'}</span>
  `;
}

function renderSidebarContent(): string {
  if (state.activeTab === 'visuals') {
    const activeLines = state.analysis.lines.filter(
      (l) => !l.isEmpty && !l.isSectionHeader,
    );
    const scansionRows = activeLines
      .map(
        (l) => `
      <div class="scansion-row">
        <span class="syl-badge">${l.syllables}</span>
        <span class="scansion-beats" title="${escapeHtml(l.text)}">${l.scansion || '·'}</span>
        <span class="scansion-preview">${escapeHtml(l.text.slice(0, 26))}</span>
      </div>`,
      )
      .join('');

    return `
      <div class="panel-section">
        <div class="section-label">
          <span>Syllable Cadence Wave</span>
          <span>Avg ${state.analysis.stats.avgSyllablesPerLine} syl/line</span>
        </div>
        <div class="viz-box">${renderCadenceWaveSvg(state.analysis)}</div>
      </div>

      <div class="panel-section">
        <div class="section-label">
          <span>Rhyme Connection Arcs</span>
          <span>${escapeHtml(state.analysis.stats.rhymeScheme)}</span>
        </div>
        <div class="viz-box">${renderRhymeArcsSvg(state.analysis)}</div>
      </div>

      <div class="panel-section">
        <div class="section-label">
          <span>Meter &amp; Stress Scansion</span>
          <span>${escapeHtml(state.analysis.stats.dominantMeter)}</span>
        </div>
        <div class="scansion-list">
          ${scansionRows || '<div class="viz-empty">Type lines to inspect stress beats (˘ unstressed · ´ stressed).</div>'}
        </div>
      </div>
    `;
  }

  // Tab 1: Rhyme & Dictionary Studio
  const word = normalizeWord(state.selectedWord);
  const phon = lexicon.analyzeWord(word);
  const allPerfect = word ? lexicon.findPerfectRhymes(word, 90) : [];
  const allNearLocal = word ? lexicon.findNearRhymes(word, 50) : [];

  const filterFn = (syl: number): boolean => {
    if (state.syllableFilter === 'all') return true;
    if (state.syllableFilter === 4) return syl >= 4;
    return syl === state.syllableFilter;
  };

  const perfect = allPerfect.filter((m) => filterFn(m.syllables)).slice(0, 42);

  const nearSet = new Set<string>();
  const nearCombined: Array<{ word: string; syllables: number }> = [];
  for (const w of state.datamuse?.nearRhymes ?? []) {
    const p = lexicon.analyzeWord(w);
    if (!filterFn(p.syllables)) continue;
    if (!nearSet.has(w) && w !== word) {
      nearSet.add(w);
      nearCombined.push({ word: w, syllables: p.syllables });
    }
  }
  for (const m of allNearLocal) {
    if (!filterFn(m.syllables)) continue;
    if (!nearSet.has(m.word) && m.word !== word) {
      nearSet.add(m.word);
      nearCombined.push({ word: m.word, syllables: m.syllables });
    }
  }
  const nearShown = nearCombined.slice(0, 32);

  const scansion = phon.stress.replace(/1|2/g, '´').replace(/0/g, '˘');
  const rhythmText = phon.stress
    .split('')
    .map((s) => (s === '0' ? 'da' : 'DUM'))
    .join('-');

  const dict = state.dictResult;
  const defCount = dict?.meanings.reduce((acc, m) => acc + m.definitions.length, 0) ?? 0;
  const meaningsHtml =
    dict && dict.meanings.length > 0
      ? dict.meanings
          .map(
            (m) => `
          <div class="def-group">
            <div class="def-pos">${escapeHtml(m.partOfSpeech)}</div>
            ${m.definitions
              .slice(0, 3)
              .map(
                (d) => `
              <div class="def-item">
                ${escapeHtml(d.definition)}
                ${d.example ? `<div class="def-example">“${escapeHtml(d.example)}”</div>` : ''}
              </div>`,
              )
              .join('')}
          </div>`,
          )
          .join('')
      : state.loadingApi
        ? `<div class="hint-micro">Fetching definitions…</div>`
        : `<div class="hint-micro">No dictionary definition found for “${escapeHtml(word)}”.</div>`;

  const synonyms = Array.from(
    new Set([
      ...(dict?.meanings.flatMap((m) => m.synonyms) ?? []),
      ...(state.datamuse?.synonyms ?? []),
    ]),
  ).slice(0, 24);

  const antonyms = Array.from(
    new Set([
      ...(dict?.meanings.flatMap((m) => m.antonyms) ?? []),
      ...(state.datamuse?.antonyms ?? []),
    ]),
  ).slice(0, 18);

  const modifiers = [
    ...(state.datamuse?.adjectives ?? []).slice(0, 10),
    ...(state.datamuse?.nouns ?? []).slice(0, 8),
  ].slice(0, 16);

  const triggers = (state.datamuse?.triggers ?? []).slice(0, 14);

  return `
    <form class="lookup-form" id="lookup-form">
      <input
        id="lookup-input"
        class="lookup-input"
        type="text"
        value="${escapeHtml(state.selectedWord)}"
        placeholder="Look up rhymes, synonyms, definitions…"
        autocomplete="off"
      />
      <button type="submit" class="btn btn-primary">Look up</button>
    </form>

    ${
      word
        ? `
      <div class="word-hero">
        <div class="word-hero-top">
          <span class="word-hero-title">${escapeHtml(word)}</span>
        </div>
        <div class="word-meta-row">
          <span class="meta-tag">${phon.syllables} ${phon.syllables === 1 ? 'syllable' : 'syllables'}</span>
          ${scansion ? `<span class="meta-tag" title="Stress pattern">${scansion} · ${rhythmText}</span>` : ''}
          ${dict?.phonetic ? `<span class="meta-tag">${escapeHtml(dict.phonetic)}</span>` : ''}
        </div>
        <div class="hint-micro">Click a word chip to insert/replace · Alt+Click to inspect it</div>
      </div>

      <div class="filter-row" role="group" aria-label="Filter rhymes by syllable count">
        ${(['all', 1, 2, 3, 4] as const)
          .map(
            (val) => `
          <button
            type="button"
            class="filter-pill ${state.syllableFilter === val ? 'active' : ''}"
            data-syl-filter="${val}"
          >${val === 'all' ? 'All syl' : val === 4 ? '4+ syl' : `${val} syl`}</button>`,
          )
          .join('')}
      </div>

      <details class="studio-accordion" data-acc="perfect" ${state.openSections.perfect ? 'open' : ''}>
        <summary>
          <span class="accordion-title-wrap">Perfect Rhymes</span>
          <span class="accordion-count">${perfect.length}</span>
        </summary>
        <div class="accordion-body">
          <div class="chip-grid">
            ${
              perfect.length > 0
                ? perfect
                    .map(
                      (m) => `
                  <button type="button" class="word-chip" data-insert-word="${escapeHtml(m.word)}" title="Insert “${escapeHtml(m.word)}” (Alt+Click to inspect)">
                    <span>${escapeHtml(m.word)}</span>
                    <span class="chip-syl">${m.syllables}</span>
                  </button>`,
                    )
                    .join('')
                : `<span class="hint-micro">No perfect rhymes match this filter.</span>`
            }
          </div>
        </div>
      </details>

      <details class="studio-accordion" data-acc="near" ${state.openSections.near ? 'open' : ''}>
        <summary>
          <span class="accordion-title-wrap">Near &amp; Slant Rhymes</span>
          <span class="accordion-count">${nearShown.length}</span>
        </summary>
        <div class="accordion-body">
          <div class="chip-grid">
            ${
              nearShown.length > 0
                ? nearShown
                    .map(
                      (m) => `
                  <button type="button" class="word-chip near" data-insert-word="${escapeHtml(m.word)}" title="Insert “${escapeHtml(m.word)}” (Alt+Click to inspect)">
                    <span>${escapeHtml(m.word)}</span>
                    <span class="chip-syl">${m.syllables}</span>
                  </button>`,
                    )
                    .join('')
                : `<span class="hint-micro">No near rhymes found.</span>`
            }
          </div>
        </div>
      </details>

      <details class="studio-accordion" data-acc="thesaurus" ${state.openSections.thesaurus ? 'open' : ''}>
        <summary>
          <span class="accordion-title-wrap">Synonyms &amp; Antonyms</span>
          <span class="accordion-count">${synonyms.length + antonyms.length}</span>
        </summary>
        <div class="accordion-body">
          ${
            synonyms.length > 0
              ? `
            <div class="sub-label">Synonyms</div>
            <div class="chip-grid">
              ${synonyms
                .map(
                  (w) => `
                <button type="button" class="word-chip" data-insert-word="${escapeHtml(w)}">
                  <span>${escapeHtml(w)}</span>
                </button>`,
                )
                .join('')}
            </div>`
              : ''
          }
          ${
            antonyms.length > 0
              ? `
            <div class="sub-label">Antonyms</div>
            <div class="chip-grid">
              ${antonyms
                .map(
                  (w) => `
                <button type="button" class="word-chip near" data-insert-word="${escapeHtml(w)}">
                  <span>${escapeHtml(w)}</span>
                </button>`,
                )
                .join('')}
            </div>`
              : ''
          }
          ${
            synonyms.length === 0 && antonyms.length === 0
              ? `<span class="hint-micro">${state.loadingApi ? 'Loading synonyms & antonyms…' : 'No synonyms or antonyms found.'}</span>`
              : ''
          }
        </div>
      </details>

      <details class="studio-accordion" data-acc="definitions" ${state.openSections.definitions ? 'open' : ''}>
        <summary>
          <span class="accordion-title-wrap">Definitions</span>
          <span class="accordion-count">${defCount}</span>
        </summary>
        <div class="accordion-body">
          ${meaningsHtml}
        </div>
      </details>

      <details class="studio-accordion" data-acc="imagery" ${state.openSections.imagery ? 'open' : ''}>
        <summary>
          <span class="accordion-title-wrap">Modifiers &amp; Imagery</span>
          <span class="accordion-count">${modifiers.length + triggers.length}</span>
        </summary>
        <div class="accordion-body">
          ${
            modifiers.length > 0
              ? `
            <div class="sub-label">Vivid Pairings</div>
            <div class="chip-grid">
              ${modifiers
                .map(
                  (w) => `
                <button type="button" class="word-chip" data-insert-word="${escapeHtml(w)}">
                  <span>${escapeHtml(w)}</span>
                </button>`,
                )
                .join('')}
            </div>`
              : ''
          }
          ${
            triggers.length > 0
              ? `
            <div class="sub-label">Associated Imagery</div>
            <div class="chip-grid">
              ${triggers
                .map(
                  (w) => `
                <button type="button" class="word-chip" data-insert-word="${escapeHtml(w)}">
                  <span>${escapeHtml(w)}</span>
                </button>`,
                )
                .join('')}
            </div>`
              : ''
          }
          ${
            modifiers.length === 0 && triggers.length === 0
              ? `<span class="hint-micro">${state.loadingApi ? 'Loading imagery…' : 'No modifiers or imagery suggestions found.'}</span>`
              : ''
          }
        </div>
      </details>
    `
        : `<div class="viz-empty">Click any word in your writing or search above to explore rhymes, synonyms, antonyms, and definitions.</div>`
    }
  `;
}

function updateLiveViews(): void {
  const backdrop = document.getElementById('editor-backdrop');
  const gutter = document.getElementById('editor-gutter');
  const footer = document.getElementById('pad-footer');
  const studioBody = document.getElementById('studio-body');

  if (backdrop) backdrop.innerHTML = renderBackdropHtml();
  if (gutter) {
    gutter.innerHTML = renderGutterHtml();
    gutter.classList.toggle('compact', !state.highlights.syllables);
  }
  if (footer) footer.innerHTML = renderStatsHtml();
  if (studioBody && state.activeTab === 'visuals') {
    studioBody.innerHTML = renderSidebarContent();
  }
}

function updateSidebarOnly(): void {
  const studioBody = document.getElementById('studio-body');
  if (studioBody) {
    studioBody.innerHTML = renderSidebarContent();
    bindSidebarEvents();
  }
}

let activeLookupSeq = 0;
async function inspectWord(
  rawWord: string,
  range: { start: number; end: number } | null = null,
): Promise<void> {
  const clean = normalizeWord(rawWord);
  if (!clean) return;

  state.selectedWordRange = range;
  if (clean === state.selectedWord && state.dictResult?.word === clean) {
    return;
  }

  state.selectedWord = clean;
  state.loadingApi = true;
  state.dictResult = null;
  state.datamuse = null;
  if (state.activeTab === 'lookup') {
    updateSidebarOnly();
  }

  const seq = ++activeLookupSeq;
  const [dict, dm] = await Promise.all([
    fetchDictionary(clean),
    fetchDatamuseEnrichment(clean),
  ]);

  if (seq !== activeLookupSeq) return;
  state.dictResult = dict;
  state.datamuse = dm;
  state.loadingApi = false;
  if (state.activeTab === 'lookup') {
    updateSidebarOnly();
  }
}

function getWordAtCursor(
  text: string,
  pos: number,
): { word: string; start: number; end: number } | null {
  let start = pos;
  let end = pos;
  const isWordChar = (c: string) => /[A-Za-z'’]/.test(c);

  while (start > 0 && isWordChar(text[start - 1])) start--;
  while (end < text.length && isWordChar(text[end])) end++;

  if (start === end) return null;
  const word = text.slice(start, end);
  const norm = normalizeWord(word);
  if (!norm) return null;
  return { word: norm, start, end };
}

function insertOrReplaceWord(word: string): void {
  const textarea = document.getElementById(
    'poem-textarea',
  ) as HTMLTextAreaElement | null;
  if (!textarea) return;

  const value = textarea.value;
  let start = textarea.selectionStart;
  let end = textarea.selectionEnd;

  if (start === end && state.selectedWordRange) {
    const slice = value.slice(
      state.selectedWordRange.start,
      state.selectedWordRange.end,
    );
    if (normalizeWord(slice) === state.selectedWord) {
      start = state.selectedWordRange.start;
      end = state.selectedWordRange.end;
    }
  }

  let replacement = word;
  if (end > start && /^[A-Z]/.test(value[start])) {
    replacement = word[0].toUpperCase() + word.slice(1);
  }

  const next = value.slice(0, start) + replacement + value.slice(end);
  textarea.value = next;
  const nextCursor = start + replacement.length;
  textarea.focus();
  textarea.setSelectionRange(nextCursor, nextCursor);

  state.pad.content = next;
  state.pad.updatedAt = Date.now();
  savePad(state.pad);
  state.selectedWordRange = { start, end: nextCursor };
  recomputeAnalysis();
  updateLiveViews();
  showToast(`Inserted “${replacement}”`);
}

function bindSidebarEvents(): void {
  const form = document.getElementById('lookup-form');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById(
      'lookup-input',
    ) as HTMLInputElement | null;
    if (input?.value.trim()) {
      void inspectWord(input.value.trim(), null);
    }
  });

  document.querySelectorAll('[data-syl-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const raw = btn.getAttribute('data-syl-filter');
      state.syllableFilter = raw === 'all' ? 'all' : Number(raw);
      updateSidebarOnly();
    });
  });

  document.querySelectorAll('[data-acc]').forEach((el) => {
    el.addEventListener('toggle', () => {
      const key = el.getAttribute('data-acc') as AccordionKey;
      state.openSections[key] = (el as HTMLDetailsElement).open;
    });
  });

  document.querySelectorAll('[data-insert-word]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const w = btn.getAttribute('data-insert-word');
      if (!w) return;
      if ((e as MouseEvent).altKey || (e as MouseEvent).shiftKey) {
        void inspectWord(w, null);
      } else {
        insertOrReplaceWord(w);
      }
    });
  });
}

const ICON_SUN = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>`;
const ICON_MOON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
const ICON_WAVE = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 15c3-8 6-8 9 0s6 8 9-6"/></svg>`;

function renderApp(): void {
  const app = document.getElementById('app');
  if (!app) return;

  app.innerHTML = `
    <header class="topbar">
      <div class="brand-group">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">${ICON_WAVE}</span>
          <span>Cadence</span>
        </div>
        <span class="brand-sub">Poetry &amp; Lyric Studio</span>
      </div>

      <div class="topbar-controls">
        <button type="button" class="btn btn-ghost" id="clear-pad-btn" title="Clear page">Clear</button>
        <button type="button" class="btn" id="copy-annotated-btn" title="Copy with syllable & rhyme annotations">Copy Annotated</button>
        <button type="button" class="btn" id="export-txt-btn">.txt</button>
        <button type="button" class="btn btn-primary" id="export-md-btn">Export .md</button>
        <button type="button" class="icon-btn" id="theme-toggle" aria-label="Toggle dark mode" title="${state.theme === 'paper' ? 'Switch to dark mode' : 'Switch to light mode'}">
          ${state.theme === 'paper' ? ICON_MOON : ICON_SUN}
        </button>
      </div>
    </header>

    <main class="workspace">
      <section class="pad-card" aria-label="Poetry and lyric writing pad">
        <div class="pad-header">
          <div class="title-row">
            <input
              id="poem-title-input"
              class="poem-title-input"
              type="text"
              value="${escapeHtml(state.pad.title)}"
              placeholder="Title…"
            />
          </div>

          <div class="highlight-bar" role="group" aria-label="Live highlight toggles">
            ${(
              [
                ['endRhymes', 'End Rhymes'],
                ['internalRhymes', 'Internal Rhymes'],
                ['nearRhymes', 'Near Rhymes'],
                ['syllables', 'Syllables'],
                ['stressMarks', 'Stress Marks'],
                ['alliteration', 'Alliteration'],
              ] as Array<[keyof HighlightOptions, string]>
            )
              .map(
                ([key, label]) => `
              <button
                type="button"
                class="toggle-chip ${state.highlights[key] ? 'active' : ''}"
                data-toggle-hl="${key}"
                aria-pressed="${state.highlights[key]}"
              >
                <span class="dot"></span>
                <span>${label}</span>
              </button>`,
              )
              .join('')}
          </div>
        </div>

        <div class="editor-shell">
          <div id="editor-gutter" class="gutter ${state.highlights.syllables ? '' : 'compact'}" aria-hidden="true">
            ${renderGutterHtml()}
          </div>
          <div class="editor-stage">
            <div id="editor-backdrop" class="editor-backdrop" aria-hidden="true">${renderBackdropHtml()}</div>
            <textarea
              id="poem-textarea"
              class="editor-textarea"
              spellcheck="true"
              placeholder="Start writing…"
            >${escapeHtml(state.pad.content)}</textarea>
          </div>
        </div>

        <footer class="pad-footer" id="pad-footer">
          ${renderStatsHtml()}
        </footer>
      </section>

      <aside class="studio-card" aria-label="Rhyme studio and visualizations">
        <div class="studio-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="studio-tab ${state.activeTab === 'lookup' ? 'active' : ''}"
            data-tab="lookup"
            aria-selected="${state.activeTab === 'lookup'}"
          >Rhyme &amp; Dictionary</button>
          <button
            type="button"
            role="tab"
            class="studio-tab ${state.activeTab === 'visuals' ? 'active' : ''}"
            data-tab="visuals"
            aria-selected="${state.activeTab === 'visuals'}"
          >Cadence &amp; Meter</button>
        </div>
        <div class="studio-body" id="studio-body">
          ${renderSidebarContent()}
        </div>
      </aside>
    </main>

    <div class="toast" id="toast" role="status" aria-live="polite"></div>
  `;

  const textarea = document.getElementById(
    'poem-textarea',
  ) as HTMLTextAreaElement;
  const titleInput = document.getElementById(
    'poem-title-input',
  ) as HTMLInputElement;

  let cursorTimer: number | undefined;
  const handleCursorInspect = () => {
    window.clearTimeout(cursorTimer);
    cursorTimer = window.setTimeout(() => {
      const hit = getWordAtCursor(textarea.value, textarea.selectionStart);
      if (hit) {
        void inspectWord(hit.word, { start: hit.start, end: hit.end });
      }
    }, 180);
  };

  textarea.addEventListener('input', () => {
    state.pad.content = textarea.value;
    state.pad.updatedAt = Date.now();
    savePad(state.pad);
    recomputeAnalysis();
    updateLiveViews();
  });

  textarea.addEventListener('click', handleCursorInspect);
  textarea.addEventListener('keyup', (e) => {
    if (
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(
        e.key,
      )
    ) {
      handleCursorInspect();
    }
  });

  titleInput.addEventListener('input', () => {
    state.pad.title = titleInput.value;
    state.pad.updatedAt = Date.now();
    savePad(state.pad);
  });

  document.querySelectorAll('[data-toggle-hl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-toggle-hl') as keyof HighlightOptions;
      state.highlights[key] = !state.highlights[key];
      btn.classList.toggle('active', state.highlights[key]);
      btn.setAttribute('aria-pressed', String(state.highlights[key]));
      updateLiveViews();
    });
  });

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.getAttribute('data-tab') as 'lookup' | 'visuals';
      document
        .querySelectorAll('[data-tab]')
        .forEach((b) => b.classList.toggle('active', b === btn));
      updateSidebarOnly();
    });
  });

  document.getElementById('clear-pad-btn')?.addEventListener('click', () => {
    if (!state.pad.content && !state.pad.title) return;
    state.pad.title = '';
    state.pad.content = '';
    state.selectedWord = '';
    state.selectedWordRange = null;
    savePad(state.pad);
    recomputeAnalysis();
    renderApp();
    showToast('Cleared page');
  });

  document.getElementById('export-txt-btn')?.addEventListener('click', () => {
    exportDraftAsTxt(state.pad);
    showToast('Exported .txt file');
  });

  document.getElementById('export-md-btn')?.addEventListener('click', () => {
    exportDraftAsMarkdown(state.pad, state.analysis);
    showToast('Exported .md file');
  });

  document
    .getElementById('copy-annotated-btn')
    ?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(
          buildAnnotatedText(state.pad, state.analysis),
        );
        showToast('Copied annotated poem to clipboard');
      } catch {
        showToast('Clipboard permission denied');
      }
    });

  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    state.theme = state.theme === 'paper' ? 'midnight' : 'paper';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem(STORAGE_THEME_KEY, state.theme);
    renderApp();
  });

  bindSidebarEvents();
}

async function bootstrap(): Promise<void> {
  renderApp();
  try {
    await lexicon.load('./lexicon.json');
    recomputeAnalysis();
    updateLiveViews();
  } catch (err) {
    console.error('Lexicon load error:', err);
    showToast('Offline lexicon unavailable — using heuristic mode');
  }
}

void bootstrap();
