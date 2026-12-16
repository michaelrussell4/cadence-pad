import type { RawLexiconData, RhymeMatch, WordPhonetics } from '../types';

/**
 * Fallback heuristic syllable counter for out-of-vocabulary words
 * (proper nouns, coined words, compounds).
 */
export function estimateSyllablesHeuristic(rawWord: string): number {
  const word = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!word) return 0;
  if (word.length <= 3) return 1;

  let cleaned = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
  cleaned = cleaned.replace(/^y/, '');
  const matches = cleaned.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

/**
 * Fallback orthographic rhyme key for OOV words so rare/coined words
 * can still participate in rhyme grouping.
 */
function estimateRhymeKeyHeuristic(word: string): {
  rhymeKey: string;
  vowelKey: string;
  codaKey: string;
} {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  const m = clean.match(/([aeiouy]+)([^aeiouy]*)$/);
  if (!m) {
    return { rhymeKey: `~${clean}`, vowelKey: '~', codaKey: '_' };
  }
  return {
    rhymeKey: `~${m[1]}${m[2]}`,
    vowelKey: `~${m[1]}`,
    codaKey: m[2] ? `~${m[2]}` : '_',
  };
}

export function normalizeWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^['’]+|['’]+$/g, '')
    .replace(/’/g, "'")
    .replace(/[^a-z']/g, '');
}

export class PhoneticLexicon {
  private data: RawLexiconData | null = null;
  private byRhyme = new Map<number, string[]>();
  private byVowel = new Map<number, string[]>();
  private byCoda = new Map<number, string[]>();
  private ready = false;

  get isReady(): boolean {
    return this.ready;
  }

  get wordCount(): number {
    return this.data?.meta.count ?? 0;
  }

  loadFromData(data: RawLexiconData): void {
    this.data = data;
    this.byRhyme.clear();
    this.byVowel.clear();
    this.byCoda.clear();

    for (const [word, tuple] of Object.entries(data.words)) {
      const [, , rhymeIdx, vowelIdx, codaIdx] = tuple;

      let rList = this.byRhyme.get(rhymeIdx);
      if (!rList) {
        rList = [];
        this.byRhyme.set(rhymeIdx, rList);
      }
      rList.push(word);

      let vList = this.byVowel.get(vowelIdx);
      if (!vList) {
        vList = [];
        this.byVowel.set(vowelIdx, vList);
      }
      vList.push(word);

      let cList = this.byCoda.get(codaIdx);
      if (!cList) {
        cList = [];
        this.byCoda.set(codaIdx, cList);
      }
      cList.push(word);
    }

    this.ready = true;
  }

  async load(url = './lexicon.json'): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to load lexicon (${res.status})`);
    }
    const json = (await res.json()) as RawLexiconData;
    this.loadFromData(json);
  }

  analyzeWord(rawWord: string): WordPhonetics {
    const normalized = normalizeWord(rawWord);
    if (!normalized) {
      return {
        word: rawWord,
        normalized: '',
        syllables: 0,
        stress: '',
        rhymeKey: '',
        vowelKey: '',
        codaKey: '_',
        rank: 999999,
        inLexicon: false,
      };
    }

    if (this.data) {
      const entry =
        this.data.words[normalized] ??
        (normalized.endsWith("'s") ? this.data.words[normalized.slice(0, -2)] : undefined);

      if (entry) {
        const [syllables, stress, rhymeIdx, vowelIdx, codaIdx, rank] = entry;
        return {
          word: rawWord,
          normalized,
          syllables,
          stress,
          rhymeKey: this.data.rhymeKeys[rhymeIdx] ?? '',
          vowelKey: this.data.vowelKeys[vowelIdx] ?? '',
          codaKey: this.data.codaKeys[codaIdx] ?? '_',
          rank,
          inLexicon: true,
        };
      }
    }

    // Fallback for out-of-vocabulary words
    const syllables = estimateSyllablesHeuristic(normalized);
    const stress = syllables === 1 ? '1' : '1' + '0'.repeat(syllables - 1);
    const { rhymeKey, vowelKey, codaKey } = estimateRhymeKeyHeuristic(normalized);

    return {
      word: rawWord,
      normalized,
      syllables,
      stress,
      rhymeKey,
      vowelKey,
      codaKey,
      rank: 999999,
      inLexicon: false,
    };
  }

  findPerfectRhymes(rawWord: string, limit = 80): RhymeMatch[] {
    if (!this.data) return [];
    const norm = normalizeWord(rawWord);
    const entry = this.data.words[norm];
    if (!entry) return [];

    const rhymeIdx = entry[2];
    const candidates = this.byRhyme.get(rhymeIdx) ?? [];
    const results: RhymeMatch[] = [];

    for (const w of candidates) {
      if (w === norm) continue;
      const t = this.data.words[w];
      if (!t) continue;
      results.push({
        word: w,
        syllables: t[0],
        stress: t[1],
        kind: 'perfect',
        score: 100000 - t[5],
      });
      if (results.length >= limit) break;
    }

    return results;
  }

  findNearRhymes(rawWord: string, limit = 60): RhymeMatch[] {
    if (!this.data) return [];
    const norm = normalizeWord(rawWord);
    const entry = this.data.words[norm];
    if (!entry) return [];

    const [, , rhymeIdx, vowelIdx, codaIdx] = entry;
    const seen = new Set<string>([norm]);
    const scored: RhymeMatch[] = [];

    // 1. Assonance (same stressed vowel nucleus, different rhyme tail)
    const vowelPeers = this.byVowel.get(vowelIdx) ?? [];
    for (let i = 0; i < vowelPeers.length && scored.length < limit * 2; i++) {
      const w = vowelPeers[i];
      if (seen.has(w)) continue;
      const t = this.data.words[w];
      if (!t || t[2] === rhymeIdx) continue;
      // Prefer words that also share ending consonant family or short cadence
      const sameCoda = t[4] === codaIdx;
      const rankScore = Math.max(1, 50000 - t[5]);
      scored.push({
        word: w,
        syllables: t[0],
        stress: t[1],
        kind: 'near-vowel',
        score: rankScore + (sameCoda ? 35000 : 0),
      });
      seen.add(w);
    }

    // 2. Consonance (same ending coda, different vowel)
    if (this.data.codaKeys[codaIdx] !== '_') {
      const codaPeers = this.byCoda.get(codaIdx) ?? [];
      for (let i = 0; i < codaPeers.length && scored.length < limit * 3; i++) {
        const w = codaPeers[i];
        if (seen.has(w)) continue;
        const t = this.data.words[w];
        if (!t || t[2] === rhymeIdx) continue;
        const rankScore = Math.max(1, 45000 - t[5]);
        scored.push({
          word: w,
          syllables: t[0],
          stress: t[1],
          kind: 'near-coda',
          score: rankScore,
        });
        seen.add(w);
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }
}
