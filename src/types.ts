export type RawLexiconTuple = [
  syllables: number,
  stress: string,
  rhymeIdx: number,
  vowelIdx: number,
  codaIdx: number,
  rank: number,
];

export interface RawLexiconData {
  meta: { count: number; version: number };
  rhymeKeys: string[];
  vowelKeys: string[];
  codaKeys: string[];
  words: Record<string, RawLexiconTuple>;
}

export interface WordPhonetics {
  word: string;
  normalized: string;
  syllables: number;
  stress: string;
  rhymeKey: string;
  vowelKey: string;
  codaKey: string;
  rank: number;
  inLexicon: boolean;
}

export interface RhymeMatch {
  word: string;
  syllables: number;
  stress: string;
  kind: 'perfect' | 'near-vowel' | 'near-coda' | 'api-near';
  score: number;
}

export interface HighlightOptions {
  endRhymes: boolean;
  internalRhymes: boolean;
  nearRhymes: boolean;
  syllables: boolean;
  stressMarks: boolean;
  alliteration: boolean;
}

export interface TokenSpan {
  text: string;
  start: number;
  end: number;
  isWord: boolean;
  normalized?: string;
  syllables?: number;
  stress?: string;
  endRhymeGroup?: number;
  endRhymeLabel?: string;
  internalRhymeGroup?: number;
  internalMatchesEndGroup?: number;
  nearRhymeGroup?: number;
  isAlliteration?: boolean;
  isLineEndWord?: boolean;
}

export interface LineAnalysis {
  lineIndex: number;
  stanzaIndex: number;
  text: string;
  isEmpty: boolean;
  isSectionHeader: boolean;
  syllables: number;
  targetSyllables: number | null;
  stressPattern: string;
  scansion: string;
  endWord: string | null;
  endRhymeGroup: number | null;
  endRhymeLabel: string;
  nearRhymePartner: number | null;
  nearRhymeGroup: number | null;
  tokens: TokenSpan[];
}

export interface PoemStats {
  lines: number;
  nonEmptyLines: number;
  stanzas: number;
  words: number;
  uniqueWords: number;
  totalSyllables: number;
  avgSyllablesPerLine: number;
  rhymeScheme: string;
  dominantMeter: string;
  estimatedSeconds: number;
}

export interface PoemAnalysis {
  lines: LineAnalysis[];
  stats: PoemStats;
  rhymeGroupCount: number;
}

export type FormId =
  | 'free'
  | 'haiku'
  | 'sonnet'
  | 'limerick'
  | 'ballad'
  | 'couplets'
  | 'song';

export interface PoeticForm {
  id: FormId;
  name: string;
  tagline: string;
  targetSyllables: number[] | null;
  expectedScheme: string | null;
}

export interface Draft {
  id: string;
  title: string;
  form: FormId;
  content: string;
  updatedAt: number;
}

export interface DictionaryDefinition {
  definition: string;
  example?: string;
}

export interface DictionaryMeaning {
  partOfSpeech: string;
  definitions: DictionaryDefinition[];
  synonyms: string[];
  antonyms: string[];
}

export interface DictionaryResult {
  word: string;
  phonetic?: string;
  audioUrl?: string;
  meanings: DictionaryMeaning[];
  source: 'dictionaryapi' | 'datamuse' | 'none';
}

export interface DatamuseEnrichment {
  nearRhymes: string[];
  synonyms: string[];
  antonyms: string[];
  soundsLike: string[];
  triggers: string[];
  adjectives: string[];
  nouns: string[];
}
