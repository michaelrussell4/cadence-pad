import type {
  DatamuseEnrichment,
  DictionaryMeaning,
  DictionaryResult,
} from '../types';
import { normalizeWord } from '../phonetics/lexicon';

const dictCache = new Map<string, DictionaryResult>();
const datamuseCache = new Map<string, DatamuseEnrichment>();

interface RawDictEntry {
  word: string;
  phonetic?: string;
  phonetics?: Array<{ text?: string; audio?: string }>;
  meanings?: Array<{
    partOfSpeech?: string;
    definitions?: Array<{ definition?: string; example?: string }>;
    synonyms?: string[];
    antonyms?: string[];
  }>;
}

interface DatamuseItem {
  word: string;
  score?: number;
  defs?: string[];
}

export async function fetchDictionary(rawWord: string): Promise<DictionaryResult> {
  const word = normalizeWord(rawWord);
  if (!word) {
    return { word: rawWord, meanings: [], source: 'none' };
  }

  const cached = dictCache.get(word);
  if (cached) return cached;

  // Primary: Free Dictionary API
  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
    );
    if (res.ok) {
      const entries = (await res.json()) as RawDictEntry[];
      const first = entries[0];
      if (first) {
        const phonetic =
          first.phonetic ||
          first.phonetics?.find((p) => p.text)?.text ||
          undefined;
        const audioUrl =
          first.phonetics?.find((p) => p.audio && p.audio.length > 0)?.audio ||
          undefined;

        const meanings: DictionaryMeaning[] = (first.meanings ?? []).map((m) => ({
          partOfSpeech: m.partOfSpeech ?? 'word',
          definitions: (m.definitions ?? [])
            .filter((d) => d.definition)
            .slice(0, 4)
            .map((d) => ({
              definition: d.definition!,
              example: d.example,
            })),
          synonyms: (m.synonyms ?? []).slice(0, 10),
          antonyms: (m.antonyms ?? []).slice(0, 8),
        }));

        const result: DictionaryResult = {
          word,
          phonetic,
          audioUrl,
          meanings,
          source: 'dictionaryapi',
        };
        dictCache.set(word, result);
        return result;
      }
    }
  } catch {
    // Fall through to Datamuse fallback
  }

  // Fallback: Datamuse definitions (`sp=word&md=d`)
  try {
    const res = await fetch(
      `https://api.datamuse.com/words?sp=${encodeURIComponent(word)}&md=d&max=1`,
    );
    if (res.ok) {
      const items = (await res.json()) as DatamuseItem[];
      const first = items[0];
      if (first && first.defs && first.defs.length > 0) {
        const grouped = new Map<string, string[]>();
        for (const rawDef of first.defs) {
          const [pos, text] = rawDef.split('\t');
          const label =
            pos === 'n'
              ? 'noun'
              : pos === 'v'
                ? 'verb'
                : pos === 'adj'
                  ? 'adjective'
                  : pos === 'adv'
                    ? 'adverb'
                    : pos || 'word';
          const list = grouped.get(label) ?? [];
          if (text) list.push(text);
          grouped.set(label, list);
        }

        const meanings: DictionaryMeaning[] = Array.from(grouped.entries()).map(
          ([partOfSpeech, defs]) => ({
            partOfSpeech,
            definitions: defs.slice(0, 4).map((definition) => ({ definition })),
            synonyms: [],
            antonyms: [],
          }),
        );

        const result: DictionaryResult = {
          word,
          meanings,
          source: 'datamuse',
        };
        dictCache.set(word, result);
        return result;
      }
    }
  } catch {
    // Offline or network error
  }

  const empty: DictionaryResult = { word, meanings: [], source: 'none' };
  dictCache.set(word, empty);
  return empty;
}

async function queryDatamuse(params: string): Promise<string[]> {
  try {
    const res = await fetch(`https://api.datamuse.com/words?${params}&max=28`);
    if (!res.ok) return [];
    const items = (await res.json()) as DatamuseItem[];
    return items
      .map((i) => i.word)
      .filter((w) => w && !w.includes(' '));
  } catch {
    return [];
  }
}

export async function fetchDatamuseEnrichment(
  rawWord: string,
): Promise<DatamuseEnrichment> {
  const word = normalizeWord(rawWord);
  if (!word) {
    return {
      nearRhymes: [],
      synonyms: [],
      antonyms: [],
      soundsLike: [],
      triggers: [],
      adjectives: [],
      nouns: [],
    };
  }

  const cached = datamuseCache.get(word);
  if (cached) return cached;

  const q = encodeURIComponent(word);
  const [nearRhymes, synonyms, antonyms, soundsLike, triggers, adjectives, nouns] =
    await Promise.all([
      queryDatamuse(`rel_nry=${q}`),
      queryDatamuse(`ml=${q}`),
      queryDatamuse(`rel_ant=${q}`),
      queryDatamuse(`sl=${q}`),
      queryDatamuse(`rel_trg=${q}`),
      queryDatamuse(`rel_jjb=${q}`),
      queryDatamuse(`rel_jja=${q}`),
    ]);

  const result: DatamuseEnrichment = {
    nearRhymes: nearRhymes.filter((w) => w !== word),
    synonyms: synonyms.filter((w) => w !== word),
    antonyms: antonyms.filter((w) => w !== word),
    soundsLike: soundsLike.filter((w) => w !== word),
    triggers: triggers.filter((w) => w !== word),
    adjectives: adjectives.filter((w) => w !== word),
    nouns: nouns.filter((w) => w !== word),
  };

  datamuseCache.set(word, result);
  return result;
}
