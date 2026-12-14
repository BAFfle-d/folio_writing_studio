import type { BookProject, BookSection } from '../types/studio';
import { countWords } from './manuscriptLogic';

const now = '2026-12-10T10:00:00.000Z';

function sec(
  id: string,
  bookId: string,
  part: BookSection['part'],
  order: number,
  title: string,
  content: string,
  extra: Partial<BookSection> = {}
): BookSection {
  return {
    id,
    bookId,
    part,
    order,
    title,
    content,
    wordCount: countWords(content),
    createdAt: now,
    updatedAt: now,
    ...extra,
  };
}

export function createStarterBooks(): BookProject[] {
  const novelSections: BookSection[] = [
    sec(
      'salt-front-1',
      'book-salt-glass',
      'front',
      0,
      'Dedication & Epigraph',
      'For everyone who kept a lamp lit along the breakwater.\n\n"The sea remembers every keel that crosses it, though it never keeps a ledger."',
      { subtitle: 'Front Matter' }
    ),
    sec(
      'salt-ch-1',
      'book-salt-glass',
      'body',
      0,
      'Chapter 1',
      `Before the harbor bell rang five, Mara had already walked the length of the stone jetty twice. A thin seam of silver fog rested between the water and the slate sky, so still that the mooring ropes hung like plumb lines.

She carried the leather satchel from her grandfather's workshop, careful to keep the brass instruments seperate from the salt damp. Inside the inner pocket lay the the notebook whose final pages had been torn out during the winter of 1974.

* * *

At the end of the pier, the keeper's lantern flickered once and steadied. Someone else had come down to meet the morning tide.`,
      {
        subtitle: 'The Breakwater at Dawn',
        notes: 'Establish Mara’s sensory world and introduce the missing notebook pages.',
        targetWords: 1200,
      }
    ),
    sec(
      'salt-ch-2',
      'book-salt-glass',
      'body',
      1,
      'Chapter 2',
      `The keeper's house smelled of cedar kindling, boiled chicory, and old varnish. Arthur laid a heavy brass key beside the porcelain sugar bowl without looking up from his chart.

"You waited seven years to ask for that," he said, his thumb tracing the shoal line south of Gull Point.

"Seven winters," Mara corrected him. "Summers don't count when the causeway is open."

Arthur finally raised his eyes. Behind his spectacles, the pale reflection of the windowpane made him look as though he were peering through sea glass.`,
      {
        subtitle: 'The Brass Key',
        notes: 'Dialogue tension between Mara and Arthur regarding the causeway.',
        targetWords: 1500,
      }
    ),
    sec(
      'salt-ch-3',
      'book-salt-glass',
      'body',
      2,
      'Chapter 3',
      `Up the seventy-two iron steps of the tower, the wind found every hairline crack in the mortar. Mara set the satchel on the lens-room bench and turned the brass key in the chart drawer.

Three bound logbooks rested inside, each stamped with the anchor emblem of the Northern Survey. Between the pages of the third volume, folded neatly into quarters, was a charcoal rubbing of the sunken bell.`,
      {
        subtitle: 'Seventy-Two Steps',
        notes: 'Discovery of the Northern Survey logbooks.',
        targetWords: 1400,
      }
    ),
    sec(
      'salt-back-1',
      'book-salt-glass',
      'back',
      0,
      'Author Note',
      'The Northern Survey vessels described in this work are fictional composites drawn from nineteenth-century maritime almanacs.',
      { subtitle: 'Historical Sources' }
    ),
  ];

  const playSections: BookSection[] = [
    sec(
      'play-front-1',
      'book-winter-stage',
      'front',
      0,
      'Cast & Setting',
      `CHARACTERS

CLARA (40s) — House archivist, sharp-tongued, wears a wool cardigan over evening trousers.
JULIAN (50s) — Former matinee lead, meticulous, carries a worn leather prompt book.
LENA (20s) — Lighting technician, pragmatic, speaks from the catwalk or stage left.

SETTING
The stage of the Lyric Theatre, late November, two hours after the final curtain.`,
      { subtitle: 'Dramatis Personae' }
    ),
    sec(
      'play-act1-s1',
      'book-winter-stage',
      'body',
      0,
      'Act I, Scene 1',
      `INT. LYRIC THEATRE STAGE - NIGHT

A single ghost light burns center stage. A bentwood chair rests beside a stack of bound prompt books.

CLARA enters from the wings carrying a thermos and two paper cups.

CLARA
You told the stage manager you left at ten.

JULIAN
(without looking up)
I told him I left the dressing room at ten. Technically accurate.

CLARA
(setting the thermos down)
The radiator in the box office still knocks like a bad cue. Drink this before the tea goes cold.

JULIAN
Did you find the 1968 prompt copy?

LENA
(calling from the catwalk)
House right worklight is staying on until midnight, Clara. Don't trip on the cable.`,
      {
        subtitle: 'The Ghost Light',
        notes: 'Keep pacing brisk; ghost light should remain the sole warm pool on stage.',
      }
    ),
    sec(
      'play-act2-s1',
      'book-winter-stage',
      'body',
      1,
      'Act II, Scene 1',
      `INT. LYRIC THEATRE STAGE - LATER

The prompt books are spread across the floorboards in a wide arc.

JULIAN
Look at the margin in Act Three. That isn't the director's hand.

CLARA
No. That's pencil—my mother's shorthand. She cut four pages on opening night.

BLACKOUT.`,
      {
        subtitle: 'Margin Notes',
        notes: 'Reveal of the shorthand cut.',
      }
    ),
  ];

  const lyricSections: BookSection[] = [
    sec(
      'lyric-front-1',
      'book-midnight-stanzas',
      'front',
      0,
      'Liner Notes',
      'Written on upright piano and nylon-string guitar between coastal rainstorms. All bar counts follow 6/8 or 4/4 phrasing.',
      { subtitle: 'Collection Preface' }
    ),
    sec(
      'lyric-track-1',
      'book-midnight-stanzas',
      'body',
      0,
      '01. Copper Wire Waltz',
      `[Verse 1]
Rain on the dormer and rust on the gate
Counting the trains that arrive a bit late
Steam from the kettle curls up to the beam
Half of the house is asleep in a dream

[Chorus]
Hold the chord gently and let the wire sing
Winter remembers the promises of spring
Spinning the dial through the static and snow
Wait for the signal before you let go

[Bridge]
Three miles of copper across the dark bay
Carrying every small word that we say`,
      {
        subtitle: 'Side A · Track 1',
        tempo: '96 BPM',
        keySignature: 'D Minor',
        notes: 'Fingerpicked arpeggio; let the chorus lift on the third beat.',
      }
    ),
    sec(
      'lyric-track-2',
      'book-midnight-stanzas',
      'body',
      1,
      '02. Harbor Radio',
      `[Verse 1]
Amber bulbs glowing above the pier
Every old station is coming in clear
Ships in the channel are trading their lights
Drawing slow arcs through the coldest of nights

[Chorus]
Tune to the weather and stay on the line
Salt on the window and cedar and pine
Nothing is lost that the tide brings to shore
Open the latch on the boathouse door`,
      {
        subtitle: 'Side A · Track 2',
        tempo: '112 BPM',
        keySignature: 'G Major',
        notes: 'Steady brush snare; warm baritone vocal.',
      }
    ),
  ];

  const makeBook = (
    id: string,
    title: string,
    subtitle: string,
    author: string,
    mode: BookProject['mode'],
    trimId: string,
    themeId: BookProject['themeId'],
    coverImage: string,
    synopsis: string,
    sections: BookSection[]
  ): BookProject => ({
    id,
    title,
    subtitle,
    author,
    mode,
    trimId,
    themeId,
    coverImage,
    synopsis,
    wordCount: sections.reduce((sum, s) => sum + s.wordCount, 0),
    sectionCount: sections.length,
    createdAt: now,
    updatedAt: now,
    sections,
  });

  return [
    makeBook(
      'book-salt-glass',
      'The Salt Glass',
      'A Novel of the Northern Survey',
      'Clara Vance',
      'prose',
      'kdp-6x9',
      'classic-serif',
      '/src/assets/images/cover_salt_glass_1797208246612.jpg',
      'Seven winters after her grandfather vanished from Gull Point, Mara returns to unlock the keeper’s tower and recover the missing survey logbooks.',
      novelSections
    ),
    makeBook(
      'book-winter-stage',
      'Lanterns for the Matinee',
      'A Two-Act Stage Play',
      'Julian Mercer',
      'play',
      'script-8.5x11',
      'stage-script',
      '/src/assets/images/cover_winter_stage_1797208246673.jpg',
      'After the final curtain of a historic repertory theatre, an archivist and an aging lead actor uncover a censored 1968 prompt book.',
      playSections
    ),
    makeBook(
      'book-midnight-stanzas',
      'Midnight Stanzas',
      'Collected Lyrics & Acoustic Folios',
      'Rowan Hale',
      'lyrics',
      'kdp-5x8',
      'lyric-broadside',
      '/src/assets/images/cover_midnight_stanzas_1797208247108.jpg',
      'A twelve-song cycle pairing coastal imagery with waltz-time meter and acoustic arrangements.',
      lyricSections
    ),
  ];
}
