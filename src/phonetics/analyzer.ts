import { POETIC_FORMS } from '../data/forms';
import type {
  FormId,
  LineAnalysis,
  PoemAnalysis,
  TokenSpan,
  WordPhonetics,
} from '../types';
import { PhoneticLexicon } from './lexicon';

const WORD_OR_SEP_RE = /([A-Za-z]+(?:['’][A-Za-z]+)*)|([^A-Za-z]+)/g;
const SECTION_HEADER_RE = /^\s*\[[^\]]+\]\s*$/;

const WEAK_FUNCTION_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'of', 'for',
  'is', 'are', 'was', 'were', 'it', 'as', 'with', 'that', 'this',
  'his', 'her', 'its', 'our', 'your',
]);

function rhymeLabelForIndex(idx: number): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (idx < letters.length) return letters[idx];
  return `${letters[idx % letters.length]}${Math.floor(idx / letters.length)}`;
}

function stressToScansion(stress: string): string {
  let out = '';
  for (const ch of stress) {
    out += ch === '1' || ch === '2' ? '´' : '˘';
  }
  return out;
}

function detectDominantMeter(stressLines: string[]): string {
  const combined = stressLines.filter((s) => s.length >= 4);
  if (combined.length === 0) return 'Free / Unmeasured';

  const patterns: Record<string, string> = {
    Iambic: '01',
    Trochaic: '10',
    Anapestic: '001',
    Dactylic: '100',
  };

  let bestName = 'Mixed / Free';
  let bestScore = 0.62; // minimum correlation threshold

  for (const [name, foot] of Object.entries(patterns)) {
    let matches = 0;
    let total = 0;
    for (const line of combined) {
      for (let i = 0; i < line.length; i++) {
        const actual = line[i] === '0' ? '0' : '1';
        const expected = foot[i % foot.length];
        if (actual === expected) matches++;
        total++;
      }
    }
    const ratio = total > 0 ? matches / total : 0;
    if (ratio > bestScore) {
      bestScore = ratio;
      bestName = name;
    }
  }

  if (bestName === 'Mixed / Free') return bestName;

  // Estimate average feet per line
  const avgLen =
    combined.reduce((acc, s) => acc + s.length, 0) / combined.length;
  const footLen = bestName === 'Iambic' || bestName === 'Trochaic' ? 2 : 3;
  const feet = Math.round(avgLen / footLen);
  const footNames: Record<number, string> = {
    2: 'Dimeter',
    3: 'Trimeter',
    4: 'Tetrameter',
    5: 'Pentameter',
    6: 'Hexameter',
  };
  return footNames[feet] ? `${bestName} ${footNames[feet]}` : bestName;
}

export function analyzePoem(
  text: string,
  lexicon: PhoneticLexicon,
  formId: FormId = 'free',
): PoemAnalysis {
  const rawLines = text.split('\n');
  const form = POETIC_FORMS[formId];

  const lines: LineAnalysis[] = [];
  const lineEndPhonetics: Array<WordPhonetics | null> = [];
  const allWordTokensByLine: Array<Array<{ token: TokenSpan; phon: WordPhonetics }>> = [];

  let stanzaIndex = 0;
  let inStanza = false;
  let contentLineCounter = 0;
  let totalWords = 0;
  let totalSyllables = 0;
  const uniqueWords = new Set<string>();

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const trimmed = raw.trim();
    const isEmpty = trimmed.length === 0;
    const isSectionHeader = SECTION_HEADER_RE.test(raw);

    if (isEmpty) {
      if (inStanza) {
        stanzaIndex++;
        inStanza = false;
      }
      lines.push({
        lineIndex: i,
        stanzaIndex,
        text: raw,
        isEmpty: true,
        isSectionHeader: false,
        syllables: 0,
        targetSyllables: null,
        stressPattern: '',
        scansion: '',
        endWord: null,
        endRhymeGroup: null,
        endRhymeLabel: '',
        nearRhymePartner: null,
        nearRhymeGroup: null,
        tokens: raw ? [{ text: raw, start: 0, end: raw.length, isWord: false }] : [],
      });
      lineEndPhonetics.push(null);
      allWordTokensByLine.push([]);
      continue;
    }

    if (isSectionHeader) {
      lines.push({
        lineIndex: i,
        stanzaIndex,
        text: raw,
        isEmpty: false,
        isSectionHeader: true,
        syllables: 0,
        targetSyllables: null,
        stressPattern: '',
        scansion: '',
        endWord: null,
        endRhymeGroup: null,
        endRhymeLabel: '',
        nearRhymePartner: null,
        nearRhymeGroup: null,
        tokens: [{ text: raw, start: 0, end: raw.length, isWord: false }],
      });
      lineEndPhonetics.push(null);
      allWordTokensByLine.push([]);
      continue;
    }

    inStanza = true;
    const tokens: TokenSpan[] = [];
    const wordEntries: Array<{ token: TokenSpan; phon: WordPhonetics }> = [];
    let lineSyllables = 0;
    let lineStress = '';

    WORD_OR_SEP_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = WORD_OR_SEP_RE.exec(raw)) !== null) {
      const full = match[0];
      const start = match.index;
      const end = start + full.length;
      if (match[1]) {
        const phon = lexicon.analyzeWord(full);
        const span: TokenSpan = {
          text: full,
          start,
          end,
          isWord: true,
          normalized: phon.normalized,
          syllables: phon.syllables,
          stress: phon.stress,
        };
        tokens.push(span);
        wordEntries.push({ token: span, phon });
        lineSyllables += phon.syllables;
        lineStress += phon.stress;
        totalWords++;
        if (phon.normalized) uniqueWords.add(phon.normalized);
      } else {
        tokens.push({ text: full, start, end, isWord: false });
      }
    }

    totalSyllables += lineSyllables;

    // Detect alliteration within line (initial letter on >=3 words or >=2 non-stop words)
    const initialBuckets = new Map<string, TokenSpan[]>();
    for (const { token, phon } of wordEntries) {
      if (!phon.normalized || WEAK_FUNCTION_WORDS.has(phon.normalized)) continue;
      const first = phon.normalized[0];
      if (!/[a-z]/.test(first)) continue;
      const bucket = initialBuckets.get(first) ?? [];
      bucket.push(token);
      initialBuckets.set(first, bucket);
    }
    for (const bucket of initialBuckets.values()) {
      if (bucket.length >= 2) {
        // Highlight if at least 2 content words share initial sound within a line
        // and either 3+ occurrences or close proximity
        if (bucket.length >= 3 || bucket[1].start - bucket[0].end <= 14) {
          for (const t of bucket) t.isAlliteration = true;
        }
      }
    }

    const lastEntry = wordEntries.length > 0 ? wordEntries[wordEntries.length - 1] : null;
    if (lastEntry) {
      lastEntry.token.isLineEndWord = true;
    }

    let targetSyllables: number | null = null;
    if (form.targetSyllables && form.targetSyllables.length > 0) {
      targetSyllables =
        form.targetSyllables[contentLineCounter % form.targetSyllables.length];
    }
    contentLineCounter++;

    lines.push({
      lineIndex: i,
      stanzaIndex,
      text: raw,
      isEmpty: false,
      isSectionHeader: false,
      syllables: lineSyllables,
      targetSyllables,
      stressPattern: lineStress,
      scansion: stressToScansion(lineStress),
      endWord: lastEntry?.phon.normalized ?? null,
      endRhymeGroup: null,
      endRhymeLabel: '',
      nearRhymePartner: null,
      nearRhymeGroup: null,
      tokens,
    });
    lineEndPhonetics.push(lastEntry?.phon ?? null);
    allWordTokensByLine.push(wordEntries);
  }

  // 1. Detect End-Rhyme Groups (perfect rhymes among line-ending words)
  const rhymeKeyToLines = new Map<string, number[]>();
  for (let i = 0; i < lines.length; i++) {
    const phon = lineEndPhonetics[i];
    if (!phon || !phon.rhymeKey) continue;
    const arr = rhymeKeyToLines.get(phon.rhymeKey) ?? [];
    arr.push(i);
    rhymeKeyToLines.set(phon.rhymeKey, arr);
  }

  let nextGroupId = 0;
  const rhymeKeyToGroup = new Map<string, number>();

  for (let i = 0; i < lines.length; i++) {
    const phon = lineEndPhonetics[i];
    if (!phon || !phon.rhymeKey) continue;
    const members = rhymeKeyToLines.get(phon.rhymeKey);
    if (!members || members.length < 2) continue;

    // Require at least two distinct end words or repeated refrain to form a rhyme family
    let groupId = rhymeKeyToGroup.get(phon.rhymeKey);
    if (groupId === undefined) {
      groupId = nextGroupId++;
      rhymeKeyToGroup.set(phon.rhymeKey, groupId);
    }

    const label = rhymeLabelForIndex(groupId);
    lines[i].endRhymeGroup = groupId;
    lines[i].endRhymeLabel = label;

    const lineEntries = allWordTokensByLine[i];
    const lastToken = lineEntries[lineEntries.length - 1]?.token;
    if (lastToken) {
      lastToken.endRhymeGroup = groupId;
      lastToken.endRhymeLabel = label;
    }
  }

  // 2. Detect Near / Slant End Rhymes for lines that didn't get a perfect end rhyme
  let nearGroupCounter = 0;
  const assignedNear = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].endRhymeGroup !== null || assignedNear.has(i)) continue;
    const phonA = lineEndPhonetics[i];
    if (!phonA || !phonA.vowelKey) continue;

    // Look within +/- 4 lines in the same stanza
    for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
      if (lines[j].stanzaIndex !== lines[i].stanzaIndex) break;
      if (lines[j].endRhymeGroup !== null || assignedNear.has(j)) continue;
      const phonB = lineEndPhonetics[j];
      if (!phonB) continue;

      const sameVowel = phonA.vowelKey === phonB.vowelKey && phonA.vowelKey !== '~';
      const sameCoda =
        phonA.codaKey === phonB.codaKey &&
        phonA.codaKey !== '_' &&
        phonA.codaKey.length >= 1;

      if (sameVowel || sameCoda) {
        const ng = nearGroupCounter++;
        assignedNear.add(i);
        assignedNear.add(j);
        lines[i].nearRhymePartner = j;
        lines[j].nearRhymePartner = i;
        lines[i].nearRhymeGroup = ng;
        lines[j].nearRhymeGroup = ng;

        const tokA = allWordTokensByLine[i].at(-1)?.token;
        const tokB = allWordTokensByLine[j].at(-1)?.token;
        if (tokA) tokA.nearRhymeGroup = ng;
        if (tokB) tokB.nearRhymeGroup = ng;
        break;
      }
    }
  }

  // 3. Detect Internal Rhymes (same rhymeKey within same line, distinct words)
  let internalCounter = 0;
  for (let i = 0; i < lines.length; i++) {
    const entries = allWordTokensByLine[i];
    if (entries.length < 2) continue;

    const byKey = new Map<string, Array<{ token: TokenSpan; phon: WordPhonetics }>>();
    for (const item of entries) {
      if (!item.phon.rhymeKey || item.phon.normalized.length < 2) {
        continue;
      }
      const list = byKey.get(item.phon.rhymeKey) ?? [];
      list.push(item);
      byKey.set(item.phon.rhymeKey, list);
    }

    for (const [rhymeKey, list] of byKey.entries()) {
      const distinctWords = new Set(list.map((x) => x.phon.normalized));
      const hasContentWord = list.some(
        (x) => !WEAK_FUNCTION_WORDS.has(x.phon.normalized),
      );
      if (distinctWords.size >= 2 && hasContentWord) {
        const matchingEndGroup = rhymeKeyToGroup.get(rhymeKey);
        const ig = internalCounter++;
        for (const item of list) {
          if (item.token.endRhymeGroup === undefined) {
            item.token.internalRhymeGroup = ig;
            if (matchingEndGroup !== undefined) {
              item.token.internalMatchesEndGroup = matchingEndGroup;
            }
          }
        }
      }
    }
  }

  // Build stanza-grouped rhyme scheme string
  const stanzaSchemes: string[] = [];
  let currentStanzaScheme = '';
  let prevStanza = -1;
  for (const line of lines) {
    if (line.isEmpty || line.isSectionHeader) continue;
    if (prevStanza !== -1 && line.stanzaIndex !== prevStanza) {
      if (currentStanzaScheme) stanzaSchemes.push(currentStanzaScheme);
      currentStanzaScheme = '';
    }
    prevStanza = line.stanzaIndex;
    currentStanzaScheme += line.endRhymeLabel || '·';
  }
  if (currentStanzaScheme) stanzaSchemes.push(currentStanzaScheme);

  const nonEmptyLines = lines.filter((l) => !l.isEmpty && !l.isSectionHeader);
  const stanzaIds = new Set(nonEmptyLines.map((l) => l.stanzaIndex));
  const dominantMeter = detectDominantMeter(
    nonEmptyLines.map((l) => l.stressPattern),
  );

  return {
    lines,
    rhymeGroupCount: nextGroupId,
    stats: {
      lines: rawLines.length,
      nonEmptyLines: nonEmptyLines.length,
      stanzas: stanzaIds.size,
      words: totalWords,
      uniqueWords: uniqueWords.size,
      totalSyllables,
      avgSyllablesPerLine:
        nonEmptyLines.length > 0
          ? Number((totalSyllables / nonEmptyLines.length).toFixed(1))
          : 0,
      rhymeScheme: stanzaSchemes.join('  ') || '—',
      dominantMeter,
      estimatedSeconds: Math.max(1, Math.round(totalWords / 2.2)),
    },
  };
}
