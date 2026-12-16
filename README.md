# Cadence — Poetry & Lyric Studio

A fast, tactile, zero-backend poetry and lyric writing studio built for GitHub Pages. Write poems or songs with live toggleable rhyme, syllable, meter, and alliteration highlighting—paired with an instant 45,000-word offline phonetic rhyme engine and live dictionary/thesaurus enrichment.

## Features

- **Live Syntax-Style Poetic Highlighting** (independently toggleable):
  - **End Rhymes** — color-coded rhyme families (`A`, `B`, `C`…) in both the editor and margin gutter
  - **Internal Rhymes** — spots rhyming words woven inside a line
  - **Near / Slant Rhymes** — dashed highlights for vowel assonance and consonant coda echoes
  - **Syllable Counter & Form Guides** — per-line syllable counts with target indicators for Haiku (5-7-5), Sonnet (10), Limerick, Ballad, Couplets, and Song (`[Verse]` / `[Chorus]`) structures
  - **Stress Marks & Alliteration** — optional inline scansion (`˘` / `´`) and alliteration underlines
- **Hybrid Offline + Live Rhyme & Dictionary Studio**:
  - **45,000-word bundled CMUdict phonetic lexicon** (`public/lexicon.json`, ~1.8 MB uncompressed / ~450 KB gzipped) for 0ms offline perfect rhymes, near rhymes, syllable counts, and stress patterns
  - **Syllable filtering** (`All`, `1`, `2`, `3`, `4+`) and one-click word insert/replace at your cursor
  - **Free Dictionary API + Datamuse API** enrichment for definitions, IPA phonetics, audio pronunciation, synonyms, vivid adjectives/nouns, and imagery associations
- **Cadence & Meter Visualizations**:
  - **Syllable Cadence Wave** SVG rhythm chart
  - **Rhyme Connection Arcs** SVG diagram
  - **Line-by-Line Scansion & Dominant Meter Detector** (Iambic, Trochaic, Anapestic, Dactylic)
- **Local Drafts & Export**:
  - Auto-saved multi-draft workspace in `localStorage`
  - Export as `.txt`, `.md` (with poetic metadata frontmatter), or copy with syllable/rhyme annotations
  - Warm **Archival Paper** (light) and **Midnight Desk** (dark) themes

## Local Development

```powershell
# Install dependencies
npm install

# (Optional) Rebuild the 45,000-word phonetic lexicon from CMUdict + wordfreq via uv
npm run build:lexicon

# Run dev server
npm run dev

# Run unit tests & production build
npm test
npm run build
```
