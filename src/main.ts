import './styles.css';
import { fetchDatamuseEnrichment, fetchDictionary } from './api/lookup';
import { POETIC_FORMS, STARTER_DRAFTS } from './data/forms';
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
  FormId,
  HighlightOptions,
  PoemAnalysis,
} from './types';
import {
  renderCadenceWaveSvg,
  renderRhymeArcsSvg,
  rhymeColor,
} from './visualizations/charts';

const STORAGE_DRAFTS_KEY = 'cadence.drafts.v1';
const STORAGE_ACTIVE_KEY = 'cadence.activeDraft.v1';
const STORAGE_THEME_KEY = 'cadence.theme.v1';

const lexicon = new PhoneticLexicon();

interface AppState {
  drafts: Draft[];
  activeDraftId: string;
  highlights: HighlightOptions;
  activeTab: 'lookup' | 'visuals';
  selectedWord: string;
  selectedWordRange: { start: number; end: number } | null;
  syllableFilter: number | 'all';
  theme: 'paper' | 'midnight';
  drawerOpen: boolean;
  dictResult: DictionaryResult | null;
  datamuse: DatamuseEnrichment | null;
  loadingApi: boolean;
  analysis: PoemAnalysis;
}

function loadDrafts(): Draft[] {
  try {
    const raw = localStorage.getItem(STORAGE_DRAFTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Draft[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return structuredClone(STARTER_DRAFTS);
}

function saveDrafts(drafts: Draft[], activeId: string): void {
  try {
    localStorage.setItem(STORAGE_DRAFTS_KEY, JSON.stringify(drafts));
    localStorage.setItem(STORAGE_ACTIVE_KEY, activeId);
  } catch {
    // ignore storage quota errors
  }
}

const initialDrafts = loadDrafts();
const initialActiveId =
  localStorage.getItem(STORAGE_ACTIVE_KEY) &&
  initialDrafts.some((d) => d.id === localStorage.getItem(STORAGE_ACTIVE_KEY))
    ? localStorage.getItem(STORAGE_ACTIVE_KEY)!
    : initialDrafts[0].id;

const initialTheme =
  (localStorage.getItem(STORAGE_THEME_KEY) as 'paper' | 'midnight') || 'paper';

const state: AppState = {
  drafts: initialDrafts,
  activeDraftId: initialActiveId,
  highlights: {
    endRhymes: true,
    internalRhymes: true,
    nearRhymes: true,
    syllables: true,
    stressMarks: false,
    alliteration: false,
  },
  activeTab: 'lookup',
  selectedWord: 'glow',
  selectedWordRange: null,
  syllableFilter: 'all',
  theme: initialTheme,
  drawerOpen: false,
  dictResult: null,
  datamuse: null,
  loadingApi: false,
  analysis: analyzePoem(
    initialDrafts.find((d) => d.id === initialActiveId)?.content ?? '',
    lexicon,
    initialDrafts.find((d) => d.id === initialActiveId)?.form ?? 'free',
  ),
};

document.documentElement.setAttribute('data-theme', state.theme);

function getActiveDraft(): Draft {
  return (
    state.drafts.find((d) => d.id === state.activeDraftId) ?? state.drafts[0]
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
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
  const draft = getActiveDraft();
  state.analysis = analyzePoem(draft.content, lexicon, draft.form);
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
              style = `background:${color}22;border-bottom:2px solid ${color};`;
            } else if (hl.nearRhymes && tok.nearRhymeGroup !== undefined) {
              classes.push('hl-near');
            } else if (
              hl.internalRhymes &&
              tok.internalRhymeGroup !== undefined
            ) {
              classes.push('hl-internal');
            }

            if (hl.alliteration && tok.isAlliteration) {
              classes.push('hl-allit');
            }

            const stressHtml =
              hl.stressMarks && tok.stress
                ? `<span class="hl-stress-tag">${tok.stress
                    .replace(/1|2/g, '´')
                    .replace(/0/g, '˘')}</span>`
                : '';

            if (classes.length === 0 && !stressHtml) return safe;
            return `<span class="${classes.join(' ')}"${style ? ` style="${style}"` : ''}>${safe}</span>${stressHtml}`;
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
        ? (() => {
            let cls = 'syl-badge';
            if (line.targetSyllables !== null) {
              cls += line.syllables === line.targetSyllables ? ' match' : ' off';
            }
            const title =
              line.targetSyllables !== null
                ? `${line.syllables} / ${line.targetSyllables} target syllables`
                : `${line.syllables} syllables`;
            return `<span class="${cls}" title="${title}">${line.syllables}</span>`;
          })()
        : '';

      const rhymePart =
        hl.endRhymes && line.endRhymeGroup !== null
          ? `<span class="rhyme-pill" style="background:${rhymeColor(line.endRhymeGroup)}" title="Rhyme group ${line.endRhymeLabel}">${line.endRhymeLabel}</span>`
          : hl.nearRhymes && line.nearRhymePartner !== null
            ? `<span class="rhyme-pill" style="background:var(--warn)" title="Near/slant rhyme">~</span>`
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
      <span class="stat-item"><strong>${s.words}</strong> words (${uniquePct}% unique)</span>
      <span class="stat-item"><strong>${s.totalSyllables}</strong> syl (${s.avgSyllablesPerLine}/line)</span>
      <span class="stat-item">Scheme: <strong>${escapeHtml(s.rhymeScheme)}</strong></span>
      <span class="stat-item">Meter: <strong>${escapeHtml(s.dominantMeter)}</strong></span>
      <span class="stat-item">~${s.estimatedSeconds}s read</span>
    </div>
    <span class="lexicon-pill">${lexicon.isReady ? `${lexicon.wordCount.toLocaleString()} words offline` : 'Loading lexicon…'}</span>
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

  // Merge Datamuse near rhymes + local near rhymes
  const nearSet = new Set<string>();
  const nearCombined: Array<{ word: string; syllables: number; isApi?: boolean }> = [];
  for (const w of state.datamuse?.nearRhymes ?? []) {
    const p = lexicon.analyzeWord(w);
    if (!filterFn(p.syllables)) continue;
    if (!nearSet.has(w) && w !== word) {
      nearSet.add(w);
      nearCombined.push({ word: w, syllables: p.syllables, isApi: true });
    }
  }
  for (const m of allNearLocal) {
    if (!filterFn(m.syllables)) continue;
    if (!nearSet.has(m.word) && m.word !== word) {
      nearSet.add(m.word);
      nearCombined.push({ word: m.word, syllables: m.syllables });
    }
  }

  const scansion = phon.stress
    .replace(/1|2/g, '´')
    .replace(/0/g, '˘');
  const rhythmText = phon.stress
    .split('')
    .map((s) => (s === '0' ? 'da' : 'DUM'))
    .join('-');

  const dict = state.dictResult;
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
  ).slice(0, 20);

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
        placeholder="Look up rhymes, syllables, definitions…"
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
          ${
            dict?.audioUrl
              ? `<button type="button" class="audio-btn" id="play-audio-btn" data-audio="${escapeHtml(dict.audioUrl)}">🔊 Hear</button>`
              : ''
          }
        </div>
        <div class="word-meta-row">
          <span class="meta-tag">${phon.syllables} ${phon.syllables === 1 ? 'syllable' : 'syllables'}</span>
          ${scansion ? `<span class="meta-tag" title="Stress pattern">${scansion} · ${rhythmText}</span>` : ''}
          ${dict?.phonetic ? `<span class="meta-tag">${escapeHtml(dict.phonetic)}</span>` : ''}
        </div>
        <div class="hint-micro">Click any chip below to insert/replace in your poem · Alt+Click to inspect it</div>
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

      <div class="panel-section">
        <div class="section-label">
          <span>Perfect Rhymes</span>
          <span>${perfect.length} shown</span>
        </div>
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

      <div class="panel-section">
        <div class="section-label">
          <span>Near &amp; Slant Rhymes</span>
          <span>${nearCombined.slice(0, 30).length} shown</span>
        </div>
        <div class="chip-grid">
          ${
            nearCombined.length > 0
              ? nearCombined
                  .slice(0, 30)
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

      <div class="panel-section">
        <div class="section-label">
          <span>Definitions</span>
          <span>${dict?.source === 'dictionaryapi' ? 'Free Dictionary API' : dict?.source === 'datamuse' ? 'Datamuse' : ''}</span>
        </div>
        <div>${meaningsHtml}</div>
      </div>

      ${
        synonyms.length > 0
          ? `
        <div class="panel-section">
          <div class="section-label"><span>Synonyms &amp; Means Like</span></div>
          <div class="chip-grid">
            ${synonyms
              .map(
                (w) => `
              <button type="button" class="word-chip" data-insert-word="${escapeHtml(w)}">
                <span>${escapeHtml(w)}</span>
              </button>`,
              )
              .join('')}
          </div>
        </div>`
          : ''
      }

      ${
        modifiers.length > 0
          ? `
        <div class="panel-section">
          <div class="section-label"><span>Vivid Modifiers &amp; Pairings</span></div>
          <div class="chip-grid">
            ${modifiers
              .map(
                (w) => `
              <button type="button" class="word-chip" data-insert-word="${escapeHtml(w)}">
                <span>${escapeHtml(w)}</span>
              </button>`,
              )
              .join('')}
          </div>
        </div>`
          : ''
      }

      ${
        triggers.length > 0
          ? `
        <div class="panel-section">
          <div class="section-label"><span>Imagery &amp; Associations</span></div>
          <div class="chip-grid">
            ${triggers
              .map(
                (w) => `
              <button type="button" class="word-chip" data-insert-word="${escapeHtml(w)}">
                <span>${escapeHtml(w)}</span>
              </button>`,
              )
              .join('')}
          </div>
        </div>`
          : ''
      }
    `
        : `<div class="viz-empty">Click any word in your poem or search above to see rhymes, syllables, and definitions.</div>`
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

  const draft = getActiveDraft();
  const value = textarea.value;
  let start = textarea.selectionStart;
  let end = textarea.selectionEnd;

  // If user has a tracked word under cursor and no explicit selection, replace that word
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

  // Preserve leading capitalization if replacing a capitalized word
  let replacement = word;
  if (end > start && /^[A-Z]/.test(value[start])) {
    replacement = word[0].toUpperCase() + word.slice(1);
  }

  const next = value.slice(0, start) + replacement + value.slice(end);
  textarea.value = next;
  const nextCursor = start + replacement.length;
  textarea.focus();
  textarea.setSelectionRange(nextCursor, nextCursor);

  draft.content = next;
  draft.updatedAt = Date.now();
  saveDrafts(state.drafts, state.activeDraftId);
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

  document.getElementById('play-audio-btn')?.addEventListener('click', (e) => {
    const url = (e.currentTarget as HTMLElement).getAttribute('data-audio');
    if (url) {
      const audio = new Audio(url);
      void audio.play().catch(() => showToast('Unable to play audio clip'));
    }
  });

  document.querySelectorAll('[data-syl-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const raw = btn.getAttribute('data-syl-filter');
      state.syllableFilter = raw === 'all' ? 'all' : Number(raw);
      updateSidebarOnly();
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

function renderApp(): void {
  const app = document.getElementById('app');
  if (!app) return;

  const draft = getActiveDraft();
  const formMeta = POETIC_FORMS[draft.form];

  app.innerHTML = `
    <header class="topbar">
      <div class="brand-group">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">❧</span>
          <span>Cadence</span>
        </div>
        <button type="button" class="btn" id="open-drawer-btn" title="Manage drafts">
          Drafts (${state.drafts.length})
        </button>
        <select id="form-select" class="select" aria-label="Poetic form">
          ${Object.values(POETIC_FORMS)
            .map(
              (f) =>
                `<option value="${f.id}" ${f.id === draft.form ? 'selected' : ''}>${f.name}</option>`,
            )
            .join('')}
        </select>
      </div>

      <div class="topbar-controls">
        <button type="button" class="btn" id="copy-annotated-btn" title="Copy with syllable & rhyme annotations">Copy Annotated</button>
        <button type="button" class="btn" id="export-txt-btn">Export .txt</button>
        <button type="button" class="btn btn-primary" id="export-md-btn">Export .md</button>
        <button type="button" class="btn btn-ghost" id="theme-toggle-btn" title="Switch theme">
          ${state.theme === 'paper' ? '☾ Midnight' : '☀ Paper'}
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
              value="${escapeHtml(draft.title)}"
              placeholder="Untitled poem or song…"
            />
          </div>
          <div class="form-hint">${escapeHtml(formMeta.tagline)}</div>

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
              placeholder="Begin writing a verse, chorus, or stanza…&#10;Click any word to explore rhymes, syllables, and definitions."
            >${escapeHtml(draft.content)}</textarea>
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

    <div class="drawer-backdrop ${state.drawerOpen ? 'open' : ''}" id="drawer-backdrop"></div>
    <aside class="drawer ${state.drawerOpen ? 'open' : ''}" id="drafts-drawer" aria-label="Saved drafts">
      <div class="drawer-header">
        <strong style="font-family:var(--font-serif);font-size:1.15rem">Your Drafts</strong>
        <button type="button" class="btn btn-primary" id="new-draft-btn">+ New</button>
      </div>
      <div class="drawer-list">
        ${state.drafts
          .map(
            (d) => `
          <div class="draft-item ${d.id === state.activeDraftId ? 'active' : ''}" data-select-draft="${escapeHtml(d.id)}">
            <div>
              <div class="draft-item-title">${escapeHtml(d.title || 'Untitled')}</div>
              <div class="draft-item-sub">${POETIC_FORMS[d.form].name} · ${d.content.split(/\s+/).filter(Boolean).length} words</div>
            </div>
            ${
              state.drafts.length > 1
                ? `<button type="button" class="btn btn-ghost" data-delete-draft="${escapeHtml(d.id)}" title="Delete draft">✕</button>`
                : ''
            }
          </div>`,
          )
          .join('')}
      </div>
      <button type="button" class="btn" id="close-drawer-btn">Close</button>
    </aside>

    <div class="toast" id="toast" role="status" aria-live="polite"></div>
  `;

  // Bind core events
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
    const active = getActiveDraft();
    active.content = textarea.value;
    active.updatedAt = Date.now();
    saveDrafts(state.drafts, state.activeDraftId);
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
    const active = getActiveDraft();
    active.title = titleInput.value;
    active.updatedAt = Date.now();
    saveDrafts(state.drafts, state.activeDraftId);
  });

  document.getElementById('form-select')?.addEventListener('change', (e) => {
    const active = getActiveDraft();
    active.form = (e.target as HTMLSelectElement).value as FormId;
    saveDrafts(state.drafts, state.activeDraftId);
    recomputeAnalysis();
    renderApp();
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

  document.getElementById('export-txt-btn')?.addEventListener('click', () => {
    exportDraftAsTxt(getActiveDraft());
    showToast('Exported .txt file');
  });

  document.getElementById('export-md-btn')?.addEventListener('click', () => {
    exportDraftAsMarkdown(getActiveDraft(), state.analysis);
    showToast('Exported .md file');
  });

  document
    .getElementById('copy-annotated-btn')
    ?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(
          buildAnnotatedText(getActiveDraft(), state.analysis),
        );
        showToast('Copied annotated poem to clipboard');
      } catch {
        showToast('Clipboard permission denied');
      }
    });

  document.getElementById('theme-toggle-btn')?.addEventListener('click', () => {
    state.theme = state.theme === 'paper' ? 'midnight' : 'paper';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem(STORAGE_THEME_KEY, state.theme);
    renderApp();
  });

  // Draft drawer events
  const toggleDrawer = (open: boolean) => {
    state.drawerOpen = open;
    document.getElementById('drafts-drawer')?.classList.toggle('open', open);
    document.getElementById('drawer-backdrop')?.classList.toggle('open', open);
  };

  document
    .getElementById('open-drawer-btn')
    ?.addEventListener('click', () => toggleDrawer(true));
  document
    .getElementById('close-drawer-btn')
    ?.addEventListener('click', () => toggleDrawer(false));
  document
    .getElementById('drawer-backdrop')
    ?.addEventListener('click', () => toggleDrawer(false));

  document.getElementById('new-draft-btn')?.addEventListener('click', () => {
    const created: Draft = {
      id: `draft-${Date.now()}`,
      title: 'Untitled Verse',
      form: 'free',
      content: '',
      updatedAt: Date.now(),
    };
    state.drafts.unshift(created);
    state.activeDraftId = created.id;
    state.drawerOpen = false;
    saveDrafts(state.drafts, state.activeDraftId);
    recomputeAnalysis();
    renderApp();
  });

  document.querySelectorAll('[data-select-draft]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-delete-draft]')) return;
      const id = el.getAttribute('data-select-draft');
      if (!id) return;
      state.activeDraftId = id;
      state.drawerOpen = false;
      saveDrafts(state.drafts, state.activeDraftId);
      recomputeAnalysis();
      renderApp();
    });
  });

  document.querySelectorAll('[data-delete-draft]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-delete-draft');
      if (!id || state.drafts.length <= 1) return;
      state.drafts = state.drafts.filter((d) => d.id !== id);
      if (state.activeDraftId === id) {
        state.activeDraftId = state.drafts[0].id;
      }
      saveDrafts(state.drafts, state.activeDraftId);
      recomputeAnalysis();
      renderApp();
    });
  });

  bindSidebarEvents();
}

async function bootstrap(): Promise<void> {
  renderApp();
  try {
    await lexicon.load('./lexicon.json');
    recomputeAnalysis();
    updateLiveViews();
    void inspectWord(state.selectedWord, null);
  } catch (err) {
    console.error('Lexicon load error:', err);
    showToast('Offline lexicon unavailable — using heuristic mode');
  }
}

void bootstrap();
