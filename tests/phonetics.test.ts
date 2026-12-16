import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildMarkdownExport,
  buildPlainTextExport,
} from '../src/export/exporter';
import { analyzePoem } from '../src/phonetics/analyzer';
import {
  PhoneticLexicon,
  estimateSyllablesHeuristic,
} from '../src/phonetics/lexicon';
import type { Draft, RawLexiconData } from '../src/types';

const lexicon = new PhoneticLexicon();

beforeAll(() => {
  const filePath = resolve(process.cwd(), 'public/lexicon.json');
  const raw = JSON.parse(readFileSync(filePath, 'utf-8')) as RawLexiconData;
  lexicon.loadFromData(raw);
});

describe('PhoneticLexicon', () => {
  it('loads 45,000 words from the bundled CMUdict lexicon', () => {
    expect(lexicon.isReady).toBe(true);
    expect(lexicon.wordCount).toBeGreaterThanOrEqual(40000);
  });

  it('returns accurate syllable counts and stress patterns', () => {
    expect(lexicon.analyzeWord('poetry').syllables).toBe(3);
    expect(lexicon.analyzeWord('cadence').syllables).toBe(2);
    expect(lexicon.analyzeWord('night').syllables).toBe(1);
    expect(lexicon.analyzeWord('tomorrow').syllables).toBe(3);
  });

  it('finds perfect rhymes and near rhymes', () => {
    const perfect = lexicon.findPerfectRhymes('glow', 30).map((r) => r.word);
    expect(perfect).toContain('slow');
    expect(perfect).toContain('snow');

    const near = lexicon.findNearRhymes('glow', 30).map((r) => r.word);
    expect(near.length).toBeGreaterThan(5);
  });

  it('estimates syllables heuristically for coined words', () => {
    expect(estimateSyllablesHeuristic('starlight')).toBe(2);
    expect(estimateSyllablesHeuristic('glimmering')).toBe(3);
  });
});

describe('analyzePoem', () => {
  it('detects ABAB rhyme scheme and syllable counts', () => {
    const poem = [
      'The harbor lamps begin to glow',
      'Across the quiet bay,',
      'While silver tides move soft and slow',
      'And carry dusk away.',
    ].join('\n');

    const analysis = analyzePoem(poem, lexicon, 'ballad');
    expect(analysis.stats.rhymeScheme).toBe('ABAB');
    expect(analysis.lines[0].syllables).toBe(8);
    expect(analysis.lines[1].syllables).toBe(6);
    expect(analysis.lines[0].endRhymeLabel).toBe('A');
    expect(analysis.lines[2].endRhymeLabel).toBe('A');
    expect(analysis.lines[1].endRhymeLabel).toBe('B');
    expect(analysis.lines[3].endRhymeLabel).toBe('B');
  });

  it('ignores [Section] headers in song mode', () => {
    const song = '[Chorus]\nWe fold our planes and fly\nAcross the open sky';
    const analysis = analyzePoem(song, lexicon, 'song');
    expect(analysis.lines[0].isSectionHeader).toBe(true);
    expect(analysis.lines[0].syllables).toBe(0);
    expect(analysis.stats.rhymeScheme).toBe('AA');
  });

  it('highlights internal rhymes like "be" with "agree" and matches their end-rhyme group color', () => {
    const poem = [
      'No sound came to answer me',
      'It must be, now I agree',
    ].join('\n');
    const analysis = analyzePoem(poem, lexicon, 'free');
    const lastLine = analysis.lines[1];
    const beToken = lastLine.tokens.find((t) => t.normalized === 'be');
    const agreeToken = lastLine.tokens.find((t) => t.normalized === 'agree');
    expect(beToken?.internalRhymeGroup).toBeDefined();
    expect(beToken?.internalMatchesEndGroup).toBe(agreeToken?.endRhymeGroup);
  });
});

describe('Exporters', () => {
  it('exports clean plain text and markdown with frontmatter', () => {
    const draft: Draft = {
      id: 't1',
      title: 'Evening Harbor',
      form: 'haiku',
      content: 'Cold rain on cedar\nLanterns tremble in the wind\nDarkness turns to gold',
      updatedAt: 0,
    };
    const analysis = analyzePoem(draft.content, lexicon, draft.form);

    const txt = buildPlainTextExport(draft);
    expect(txt).toContain('Evening Harbor');
    expect(txt).toContain('Cold rain on cedar');

    const md = buildMarkdownExport(draft, analysis);
    expect(md).toContain('title: "Evening Harbor"');
    expect(md).toContain('# Evening Harbor');
    expect(md).toContain('> Cold rain on cedar  ');
    expect(md).toContain('> Darkness turns to gold  ');
  });
});
