import type { Draft, FormId, PoeticForm } from '../types';

export const POETIC_FORMS: Record<FormId, PoeticForm> = {
  free: {
    id: 'free',
    name: 'Free Verse',
    tagline: 'Open cadence, no fixed syllable or rhyme grid',
    targetSyllables: null,
    expectedScheme: null,
  },
  haiku: {
    id: 'haiku',
    name: 'Haiku',
    tagline: '5 – 7 – 5 syllables across 3 lines',
    targetSyllables: [5, 7, 5],
    expectedScheme: null,
  },
  sonnet: {
    id: 'sonnet',
    name: 'Sonnet',
    tagline: '14 lines · 10 syllables (iambic pentameter) · ABAB CDCD EFEF GG',
    targetSyllables: Array(14).fill(10),
    expectedScheme: 'ABAB CDCD EFEF GG',
  },
  limerick: {
    id: 'limerick',
    name: 'Limerick',
    tagline: '5 lines · 8-8-5-5-8 cadence · AABBA',
    targetSyllables: [8, 8, 5, 5, 8],
    expectedScheme: 'AABBA',
  },
  ballad: {
    id: 'ballad',
    name: 'Ballad Stanza',
    tagline: 'Alternating 8 / 6 syllables · ABCB',
    targetSyllables: [8, 6, 8, 6],
    expectedScheme: 'ABCB',
  },
  couplets: {
    id: 'couplets',
    name: 'Rhyming Couplets',
    tagline: 'Paired lines · AABB CCDD',
    targetSyllables: null,
    expectedScheme: 'AABB',
  },
  song: {
    id: 'song',
    name: 'Song / Lyrics',
    tagline: 'Supports [Verse], [Chorus], [Bridge] section headers',
    targetSyllables: null,
    expectedScheme: null,
  },
};

export const STARTER_DRAFTS: Draft[] = [
  {
    id: 'starter-lantern',
    title: 'Lanterns by the Pier',
    form: 'ballad',
    updatedAt: Date.now(),
    content: `The harbor lamps begin to glow
Across the quiet bay,
While silver tides move soft and slow
And carry dusk away.

A wooden boat begins to sway
Beside the weathered stone,
Where salt and shadow drift and play
Until the night is grown.

Click any word to hear its chime,
Its meter, and its grace—
Or weave a sudden slant of rhyme
Inside this quiet space.`,
  },
  {
    id: 'starter-song',
    title: 'Paper Planes (Lyric Sketch)',
    form: 'song',
    updatedAt: Date.now() - 60000,
    content: `[Verse 1]
Coffee cooling on the windowsill
Morning light is climbing up the hill
Half a melody inside my head
Chasing every quiet word you said

[Chorus]
We fold our paper planes and let them fly
Across the amber edges of the sky
No map to tell us where the currents bend
Just rhythm carrying us round the bend

[Bridge]
Soft static on the radio tonight
A steady pulse, a pocket full of light`,
  },
  {
    id: 'starter-haiku',
    title: 'Autumn Cedar',
    form: 'haiku',
    updatedAt: Date.now() - 120000,
    content: `Cold rain on cedar
Lanterns tremble in the wind
Darkness turns to gold`,
  },
];
