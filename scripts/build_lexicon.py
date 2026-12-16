#!/usr/bin/env python3
"""Build a compact offline phonetic lexicon for Cadence (Poetry & Lyric Studio).

Uses CMU Pronouncing Dictionary (via `pronouncing`) ranked by English word
frequency (`wordfreq`) to output `public/lexicon.json`.

Format of `public/lexicon.json`:
{
  "meta": { "count": N, "version": 1 },
  "rhymeKeys": [...],   // indexed list of perfect-rhyme phoneme tails
  "vowelKeys": [...],   // indexed list of stressed vowel nuclei (assonance)
  "codaKeys": [...],    // indexed list of ending consonant codas (consonance)
  "words": {
    "word": [syllables, stressStr, rhymeIdx, vowelIdx, codaIdx, freqRank]
  }
}
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import pronouncing
from wordfreq import top_n_list, zipf_frequency

WORD_RE = re.compile(r"^[a-z]+(?:'[a-z]+)?$")
VOWEL_RE = re.compile(r"^([A-Z]+)([012])$")

TARGET_WORDS = 45000


def parse_phones(phones: str) -> tuple[int, str, str, str, str]:
    """Return (syllables, stress_pattern, rhyme_key, vowel_key, coda_key)."""
    parts = phones.split()
    stresses: list[str] = []
    vowel_indices: list[int] = []
    last_primary = -1

    for idx, p in enumerate(parts):
        m = VOWEL_RE.match(p)
        if m:
            stresses.append(m.group(2))
            vowel_indices.append(idx)
            if m.group(2) == "1":
                last_primary = idx

    syllables = max(1, len(stresses))
    stress_str = "".join(stresses) or "1"

    # Anchor for perfect rhyme: last primary stressed vowel, else last vowel
    anchor = last_primary if last_primary != -1 else (vowel_indices[-1] if vowel_indices else 0)
    rhyme_parts = []
    for p in parts[anchor:]:
        m = VOWEL_RE.match(p)
        # Strip stress digits from rhyme tail so secondary/primary match cleanly
        rhyme_parts.append(m.group(1) if m else p)
    rhyme_key = " ".join(rhyme_parts)

    # Stressed vowel nucleus (for assonance / slant rhymes)
    anchor_phone = parts[anchor]
    am = VOWEL_RE.match(anchor_phone)
    vowel_key = am.group(1) if am else anchor_phone

    # Ending consonant coda after the last vowel (for consonance / near rhymes)
    last_v = vowel_indices[-1] if vowel_indices else len(parts) - 1
    coda_parts = parts[last_v + 1 :]
    coda_key = " ".join(coda_parts) if coda_parts else "_"

    return syllables, stress_str, rhyme_key, vowel_key, coda_key


def main() -> None:
    out_path = Path(__file__).resolve().parent.parent / "public" / "lexicon.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    # Gather candidate words from CMUdict + top English words
    cmu_words = set(pronouncing.cmudict.dict().keys())
    ranked = top_n_list("en", 120000)

    selected: list[tuple[str, float]] = []
    seen: set[str] = set()

    for w in ranked:
        lw = w.lower()
        if lw in seen or lw not in cmu_words or not WORD_RE.match(lw):
            continue
        seen.add(lw)
        selected.append((lw, zipf_frequency(lw, "en")))
        if len(selected) >= TARGET_WORDS:
            break

    # Also include poetic/literary words in CMUdict if we haven't hit target
    if len(selected) < TARGET_WORDS:
        for lw in sorted(cmu_words):
            if lw in seen or not WORD_RE.match(lw):
                continue
            z = zipf_frequency(lw, "en")
            if z >= 1.5:
                seen.add(lw)
                selected.append((lw, z))
                if len(selected) >= TARGET_WORDS:
                    break

    selected.sort(key=lambda item: (-item[1], item[0]))

    rhyme_index: dict[str, int] = {}
    vowel_index: dict[str, int] = {}
    coda_index: dict[str, int] = {}
    words_map: dict[str, list] = {}

    for rank, (word, _zipf) in enumerate(selected):
        phones_list = pronouncing.phones_for_word(word)
        if not phones_list:
            continue
        syllables, stress_str, rhyme_key, vowel_key, coda_key = parse_phones(phones_list[0])

        if rhyme_key not in rhyme_index:
            rhyme_index[rhyme_key] = len(rhyme_index)
        if vowel_key not in vowel_index:
            vowel_index[vowel_key] = len(vowel_index)
        if coda_key not in coda_index:
            coda_index[coda_key] = len(coda_index)

        words_map[word] = [
            syllables,
            stress_str,
            rhyme_index[rhyme_key],
            vowel_index[vowel_key],
            coda_index[coda_key],
            rank,
        ]

    payload = {
        "meta": {"count": len(words_map), "version": 1},
        "rhymeKeys": list(rhyme_index.keys()),
        "vowelKeys": list(vowel_index.keys()),
        "codaKeys": list(coda_index.keys()),
        "words": words_map,
    }

    with out_path.open("w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))

    size_kb = out_path.stat().st_size / 1024
    print(f"Wrote {len(words_map):,} words to {out_path} ({size_kb:.1f} KB)")
    print(
        f"Unique rhyme keys: {len(rhyme_index):,}, "
        f"vowel keys: {len(vowel_index):,}, coda keys: {len(coda_index):,}"
    )


if __name__ == "__main__":
    main()
