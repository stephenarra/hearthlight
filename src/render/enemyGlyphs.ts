import type { EnemyKind } from '../game/types';

export interface EnemyGlyphLayer {
  d: string;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
}

export interface EnemyGlyphSpec {
  viewBox: string;
  layers: EnemyGlyphLayer[];
}

/**
 * High-contrast 64×64 dip-pen & watercolor ink emblems shared between
 * HUD forecast chips and 3D diorama wave badges.
 * Built for instant silhouette readability from afar — distinct from
 * the muted full-bust portraits in public/art/enemies/portraits/.
 */
const BASE_GLYPHS: Record<EnemyKind, EnemyGlyphSpec> = {
  // Boar: heavy head seen from the front, bristled crest, broad snout and upturned tusks.
  boar: {
    viewBox: '0 0 64 64',
    layers: [
      { d: 'M14 22 L6 6 L23 14 Z M50 22 L58 6 L41 14 Z', fill: '#4A2E22' },
      { d: 'M13.5 18 L10 10 L19 14.5 Z M50.5 18 L54 10 L45 14.5 Z', fill: '#B98A6A' },
      { d: 'M20 14 L23 5 L27 11 L30 2 L33 10 L37 3 L39 11 L43 6 L45 15 Z', fill: '#2C1B15' },
      { d: 'M11 31 C11 18 20 10 32 10 C44 10 53 18 53 31 C53 42 47 55 32 58 C17 55 11 42 11 31 Z', fill: '#5C3A2A' },
      { d: 'M15 30 C16 20 23 14 32 13 C25 19 22 27 22 38 C18 37 15 34 15 30 Z', fill: '#7D5440' },
      { d: 'M17 24 L29 29 L27 33 C22 33 18 30 17 24 Z M47 24 L35 29 L37 33 C42 33 46 30 47 24 Z', fill: '#2A1812' },
      { d: 'M21.5 27.5 L27.5 30 L25.5 32 C23.5 31.5 22 30 21.5 27.5 Z M42.5 27.5 L36.5 30 L38.5 32 C40.5 31.5 42 30 42.5 27.5 Z', fill: '#F0B94E' },
      { d: 'M20 45 C20 38 25 35.5 32 35.5 C39 35.5 44 38 44 45 C44 51 39 54 32 54 C25 54 20 51 20 45 Z', fill: '#B27F66' },
      { d: 'M25 44 C25 41 28.5 41 28.5 44.5 C28.5 48 25 47.5 25 44 Z M39 44 C39 41 35.5 41 35.5 44.5 C35.5 48 39 47.5 39 44 Z', fill: '#2F1A14' },
      { d: 'M21 52 C14 51 9 45 10 35 C13 42 17 45 23 46 Z M43 52 C50 51 55 45 54 35 C51 42 47 45 41 46 Z', fill: '#F6E7C6', stroke: '#5A3E28', strokeWidth: 1.2 },
    ],
  },

  // Mole: rounded velvet head, pink pointed nose and big digging claws over a heap of earth.
  mole: {
    viewBox: '0 0 64 64',
    layers: [
      { d: 'M12 50 C10 26 17 8 32 8 C47 8 54 26 52 50 Z', fill: '#3B3644' },
      { d: 'M17 40 C16 24 22 13 31 12 C25 20 23 30 24 42 Z', fill: '#5E5869' },
      { d: 'M23 30 C23 25 27 22 32 22 C37 22 41 25 41 30 C41 36 36 40 32 41 C28 40 23 36 23 30 Z', fill: '#77707F' },
      { d: 'M27 30 C27 26 37 26 37 30 C37 33.5 34 36 32 36 C30 36 27 33.5 27 30 Z', fill: '#E79C93', stroke: '#6B3A3A', strokeWidth: 1 },
      { d: 'M21 22 C22 20 25 20 26 22 C25 24 22 24 21 22 Z M43 22 C42 20 39 20 38 22 C39 24 42 24 43 22 Z', fill: '#F0B94E' },
      { d: 'M29 41 L35 41 L34.4 46 L32 45 L29.6 46 Z', fill: '#FFF4DC' },
      { d: 'M23 34 L11 31 M23 36 L11 37 M41 34 L53 31 M41 36 L53 37', fill: 'none', stroke: '#1F1A26', strokeWidth: 1 },
      { d: 'M2 60 C6 51 17 47 32 47 C47 47 58 51 62 60 Z', fill: '#7A5636' },
      { d: 'M8 57 C14 51 22 50 30 50 C24 53 18 55 14 59 Z', fill: '#9C7148' },
      { d: 'M7 47 C7 41 12 39 17 41 C21 43 21 48 19 51 C14 53 8 52 7 47 Z M57 47 C57 41 52 39 47 41 C43 43 43 48 45 51 C50 53 56 52 57 47 Z', fill: '#D98E84' },
      { d: 'M8 49 L6 57 L11 52 L11 60 L15 52 L17 59 L19 50 Z M56 49 L58 57 L53 52 L53 60 L49 52 L47 59 L45 50 Z', fill: '#FBEBCB', stroke: '#5A3E28', strokeWidth: 0.9 },
    ],
  },

  // Cunning weasel head in 3/4 profile (tall sharp ears, long tapered snout, sly amber eye).
  weasel: {
    viewBox: '0 0 64 64',
    layers: [
      // Back tall pointed ear
      {
        d: 'M34 25 L43 5 L47 26 Z',
        fill: '#3B2B23',
      },
      // Main head, sharp front ear, sleek snout pointing left & draped cloak shoulders
      {
        d: 'M6 35 C10 31.5 17 28 24 25 L26 5 L38 21 C44 21 48 25 49 31 C50 35 49 39 46 42 C49 46 52 51 54 57 L14 57 C17 50 20 44 21 39 C15 39.5 10 39 6 37.5 C4.5 36.8 4.4 35.8 6 35 Z',
        fill: '#3B2B23',
      },
      // Warm inner ear washes so the twin pointed ears pop even at small size
      {
        d: 'M28.3 22 L28.5 11.2 L35 20.5 Z',
        fill: '#C8A57E',
      },
      {
        d: 'M38.5 22 L42 11.5 L44.6 22 Z',
        fill: '#A88662',
      },
      // Sleek snout wash highlight & dark nose tip
      {
        d: 'M8 34.8 C12.5 32.8 18 30.8 24 28.8 C20 31.6 14 33.8 8.5 35.6 Z',
        fill: '#755E4E',
      },
      {
        d: 'M5.2 35.5 C6.8 34 9.2 34.1 10.1 35.6 C9.3 37.1 6.8 37.3 5.2 36.4 Z',
        fill: '#231712',
      },
      // Sly narrowed warm amber eye
      {
        d: 'M24.5 29.2 L35.5 29.6 L34.2 33.5 C30.5 34.5 26.2 33.1 24.5 29.2 Z',
        fill: '#EAC27A',
      },
      {
        d: 'M30.6 30.1 L32.8 30.1 L32.2 33 L30.2 32.5 Z',
        fill: '#2B1B15',
      },
      // Folded cloak collar wash
      {
        d: 'M17 46 C26 42 36 42 46 47 L49 54 C38 49 26 49 15 54 Z',
        fill: '#867160',
      },
    ],
  },

  // Broad round-eared stoat brute bust + chunky spiked club.
  stoat: {
    viewBox: '0 0 64 64',
    layers: [
      // Heavy spiked wooden club angled on the right
      {
        d: 'M43 53 L50 18 L57 20 L49 55 Z',
        fill: '#7B4E31',
      },
      {
        d: 'M47 22 L42 18 L48 16 L50 8 L55 15 L62 13 L58 20 L62 25 L56 26 L49 28 Z',
        fill: '#8D5836',
        stroke: '#3D2418',
        strokeWidth: 1.1,
      },
      // Round ears (contrasts sharply against weasel's tall pointed ears)
      {
        d: 'M15 9 C18.8 9 21.8 12 21.8 15.8 C21.8 19.6 18.8 22.6 15 22.6 C11.2 22.6 8.2 19.6 8.2 15.8 C8.2 12 11.2 9 15 9 Z',
        fill: '#3B2B23',
      },
      {
        d: 'M37 9 C40.8 9 43.8 12 43.8 15.8 C43.8 19.6 40.8 22.6 37 22.6 C33.2 22.6 30.2 19.6 30.2 15.8 C30.2 12 33.2 9 37 9 Z',
        fill: '#3B2B23',
      },
      // Broad rounded head & stout shoulders
      {
        d: 'M6 56 C6 43 11 36 16 33 C11 29 10 21 15 17 C21 12 31 12 37 17 C42 21 41 29 36 33 C41 36 45 43 45 56 Z',
        fill: '#3B2B23',
      },
      // Subtle inner ear washes
      {
        d: 'M14.8 12.6 C16.6 12.6 18 14 18 15.8 C18 17.6 16.6 19 14.8 19 C13 19 11.6 17.6 11.6 15.8 C11.6 14 13 12.6 14.8 12.6 Z',
        fill: '#8C725D',
      },
      {
        d: 'M37.2 12.6 C39 12.6 40.4 14 40.4 15.8 C40.4 17.6 39 19 37.2 19 C35.4 19 34 17.6 34 15.8 C34 14 35.4 12.6 37.2 12.6 Z',
        fill: '#8C725D',
      },
      // Heavy pale brow ridge & glaring eyes
      {
        d: 'M15 24 L25 27 L24 29.8 L14 27 Z',
        fill: '#E2CFB1',
      },
      {
        d: 'M37 24 L27 27 L28 29.8 L38 27 Z',
        fill: '#E2CFB1',
      },
      {
        d: 'M16.5 28.4 L23.5 30.4 L17.5 32 Z',
        fill: '#EFC678',
      },
      {
        d: 'M35.5 28.4 L28.5 30.4 L34.5 32 Z',
        fill: '#EFC678',
      },
      // Short broad snout
      {
        d: 'M20 33.4 C23 31.2 29 31.2 32 33.4 C31 37.4 28 39.2 26 39.2 C24 39.2 21 37.4 20 33.4 Z',
        fill: '#9C8470',
      },
      {
        d: 'M23.2 33.8 C24.8 32.8 27.2 32.8 28.8 33.8 C28.4 35.8 23.6 35.8 23.2 33.8 Z',
        fill: '#231712',
      },
    ],
  },

  // Wide spread-winged flying crow — unmistakable bird silhouette from far away.
  crow: {
    viewBox: '0 0 64 64',
    layers: [
      {
        d: 'M32 19 C26 17 19 10 2 8 C9 18 12 25 18 31 C11 33 8 36 5 40 C14 38 22 36 27 39 L24 54 C28 52 30 51 32 57 C34 51 36 52 40 54 L37 39 C42 36 50 38 59 40 C56 36 53 33 46 31 C52 25 55 18 62 8 C45 10 38 17 32 19 Z',
        fill: '#253147',
      },
      // Rounded crow head rising smoothly into the beak
      {
        d: 'M25.5 23 C25.5 18 28.4 15 32 15 C35.6 15 38.5 18 38.5 23 C38.5 26 36 28 32 28 C28 28 25.5 26 25.5 23 Z',
        fill: '#253147',
      },
      // Soft cerulean-slate feather wash
      {
        d: 'M10 14 C17 17 23 22 26 28 C19 25 14 21 10 14 Z',
        fill: '#4C6482',
      },
      {
        d: 'M54 14 C47 17 41 22 38 28 C45 25 50 21 54 14 Z',
        fill: '#4C6482',
      },
      // Crisp pale beak anchored directly onto the top of the head
      {
        d: 'M27.6 17.6 L32 8 L36.4 17.6 Z',
        fill: '#E8D2A4',
      },
      // Bright pale eye dot
      {
        d: 'M32 19.6 C33.5 19.6 34.7 20.8 34.7 22.3 C34.7 23.8 33.5 25 32 25 C30.5 25 29.3 23.8 29.3 22.3 C29.3 20.8 30.5 19.6 32 19.6 Z',
        fill: '#F7E7B8',
      },
    ],
  },

  // The Lantern Thief (boss): pointed hood, twin ivory horns, and glowing amber lantern on hook staff.
  stoat_boss: {
    viewBox: '0 0 64 64',
    layers: [
      // Hooded cloak & spiked shoulders
      {
        d: 'M7 56 C7 42 11 35 16 32 L11 26 L18 25 C17 17 23 10 31 7 C36 6 39 10 38 15 C41 20 42 25 43 32 C47 36 50 43 50 56 Z',
        fill: '#332328',
      },
      // Deep shadow cavity inside the hood
      {
        d: 'M18 33 C18 24 22 19 28 19 C34 19 38 24 38 33 C36 38 20 38 18 33 Z',
        fill: '#1A1114',
      },
      // Twin curved ivory horns emerging cleanly in front of the hood
      {
        d: 'M21 21 C18 16 14 12 13 8 C17 11 22 14 25 19 Z',
        fill: '#EAE0C8',
        stroke: '#3B2823',
        strokeWidth: 1,
      },
      {
        d: 'M34 21 C37 16 40 12 42 8 C40 13 38 17 37 22 Z',
        fill: '#EAE0C8',
        stroke: '#3B2823',
        strokeWidth: 1,
      },
      // Piercing glowing ember eyes
      {
        d: 'M21 27.5 L26.5 29.8 L22 31.2 Z',
        fill: '#F2B861',
      },
      {
        d: 'M35 27.5 L29.5 29.8 L34 31.2 Z',
        fill: '#F2B861',
      },
      // Crooked lantern staff & warm glowing stolen lantern
      {
        d: 'M52 56 L52 12 Q52 8 47 8 L46 14',
        fill: 'none',
        stroke: '#3B2820',
        strokeWidth: 3.4,
      },
      {
        d: 'M43 21 L53 21 L51 35 L45 35 Z',
        fill: '#F4CE74',
        stroke: '#3B2820',
        strokeWidth: 1.8,
      },
      {
        d: 'M41 21 L48 16 L55 21 Z',
        fill: '#3B2820',
      },
      {
        d: 'M43 35 L53 35 L51 38 L45 38 Z',
        fill: '#3B2820',
      },
    ],
  },

  // The Pale Stag (boss): pale bone skull with wide sweeping branched antlers.
  briarback_boss: {
    viewBox: '0 0 64 64',
    layers: [
      // Dark shaggy neck & briar-spined shoulders
      {
        d: 'M14 57 C14 45 20 39 24 34 L25 27 L39 27 L40 34 L46 31 L45 38 L52 38 L47 45 C49 49 50 53 50 57 Z',
        fill: '#362628',
      },
      // Tall wide branched antlers (aged ivory with soft sepia ink edge)
      {
        d: 'M27 28 C21 25 14 20 9 11 L13 13 L15 5 L18 15 L22 10 L23 20 L28 24 Z',
        fill: '#E8DEC6',
        stroke: '#4A2F2A',
        strokeWidth: 1.1,
      },
      {
        d: 'M37 28 C43 25 50 20 55 11 L51 13 L49 5 L46 15 L42 10 L41 20 L36 24 Z',
        fill: '#E8DEC6',
        stroke: '#4A2F2A',
        strokeWidth: 1.1,
      },
      // Pale bone stag skull
      {
        d: 'M24 26 L40 26 L38 39 L34 48 L30 48 L26 39 Z',
        fill: '#EFE5CE',
        stroke: '#3D2724',
        strokeWidth: 1.2,
      },
      // Muted crimson diamond brow mark & hollow eye slits
      {
        d: 'M32 28 L35 32 L32 36 L29 32 Z',
        fill: '#9E3C32',
      },
      {
        d: 'M26.5 36.5 L30.5 38 L27.5 39.8 Z',
        fill: '#3A2524',
      },
      {
        d: 'M37.5 36.5 L33.5 38 L36.5 39.8 Z',
        fill: '#3A2524',
      },
    ],
  },

  // Crow Matriarch (boss): regal indigo-plum raven silhouette with gilded feathered crest.
  crow_boss: {
    viewBox: '0 0 64 64',
    layers: [
      // Wide dramatic spread wings in deep indigo-plum
      {
        d: 'M32 22 C24 19 15 10 2 6 C7 19 11 28 19 35 C10 37 6 41 4 46 C14 43 22 40 27 42 L22 57 C27 54 30 53 32 60 C34 53 37 54 42 57 L37 42 C42 40 50 43 60 46 C58 41 54 37 45 35 C53 28 57 19 62 6 C49 10 40 19 32 22 Z',
        fill: '#2C213D',
      },
      // Plum inner wing feather wash
      {
        d: 'M10 13 C18 17 24 23 27 30 C19 27 13 21 10 13 Z',
        fill: '#563D73',
      },
      {
        d: 'M54 13 C46 17 40 23 37 30 C45 27 51 21 54 13 Z',
        fill: '#563D73',
      },
      // Rounded regal head
      {
        d: 'M24.5 25 C24.5 19.5 27.8 16 32 16 C36.2 16 39.5 19.5 39.5 25 C39.5 28.5 36.2 31 32 31 C27.8 31 24.5 28.5 24.5 25 Z',
        fill: '#2C213D',
      },
      // Gilded crown / crest plumes
      {
        d: 'M22 19 L25 9 L29 16 L32 5 L35 16 L39 9 L42 19 C38 17 26 17 22 19 Z',
        fill: '#E5BD62',
        stroke: '#3A281A',
        strokeWidth: 1.1,
      },
      // Pale ivory beak
      {
        d: 'M27.8 20.5 L32 12 L36.2 20.5 Z',
        fill: '#F1DFB6',
      },
      // Warm glowing amber eye dot
      {
        d: 'M32 22 C33.8 22 35.1 23.3 35.1 25 C35.1 26.7 33.8 28 32 28 C30.2 28 28.9 26.7 28.9 25 C28.9 23.3 30.2 22 32 22 Z',
        fill: '#FFE285',
      },
      // Gilded wing-edge collar band
      {
        d: 'M17 29 C23 32 27 34 32 34 C37 34 41 32 47 29 C42 36 37 38 32 38 C27 38 22 36 17 29 Z',
        fill: '#CFA24E',
      },
    ],
  },

  // Gale Warden (boss): sleek slate-teal winged sentinel with sweeping pale-cyan wingtips & tail.
  gale_boss: {
    viewBox: '0 0 64 64',
    layers: [
      // Trailing swirling ribbon tail feathers
      {
        d: 'M28 34 C25 43 19 48 16 58 C23 54 28 48 31 40 C33 49 39 54 46 58 C43 49 39 43 36 34 Z',
        fill: '#2C4B54',
      },
      // Sleek swept-back slate-teal wings
      {
        d: 'M32 20 C24 14 14 9 3 15 C11 20 17 26 22 34 L32 30 L42 34 C47 26 53 20 61 15 C50 9 40 14 32 20 Z',
        fill: '#2E515C',
      },
      // Sweeping pale-cyan wingtips
      {
        d: 'M3 15 C10 12 17 13 24 17 C16 17 10 19 5 22 Z',
        fill: '#9AD8DC',
      },
      {
        d: 'M61 15 C54 12 47 13 40 17 C48 17 54 19 59 22 Z',
        fill: '#9AD8DC',
      },
      // Streamlined torso & hooded crest head
      {
        d: 'M26 22 C26 14 29 9 32 6 C35 9 38 14 38 22 C38 30 35.5 36 32 42 C28.5 36 26 30 26 22 Z',
        fill: '#254049',
      },
      // Pale-cyan wind crest & chest chevron
      {
        d: 'M27.5 29 L32 36 L36.5 29 L32 32 Z',
        fill: '#8ED0D6',
      },
      {
        d: 'M29.4 17 L32 10.5 L34.6 17 Z',
        fill: '#DFF4F4',
      },
      // Glowing cyan eyes
      {
        d: 'M27.5 20.5 L31 22 L28.2 23.8 Z',
        fill: '#A6F2F2',
      },
      {
        d: 'M36.5 20.5 L33 22 L35.8 23.8 Z',
        fill: '#A6F2F2',
      },
    ],
  },

  // Rootbound Brute (boss): hulking moss-and-bark giant with massive upward shoulder roots.
  brute_boss: {
    viewBox: '0 0 64 64',
    layers: [
      // Massive asymmetric sweeping shoulder roots / antlers
      {
        d: 'M19 28 C12 24 8 15 6 5 L12 11 L13 4 L17 15 L23 19 L25 28 Z',
        fill: '#4C3627',
        stroke: '#261A12',
        strokeWidth: 1.1,
      },
      {
        d: 'M45 28 C52 24 56 15 58 5 L52 11 L51 4 L47 15 L41 19 L39 28 Z',
        fill: '#4C3627',
        stroke: '#261A12',
        strokeWidth: 1.1,
      },
      // Hulking broad-shouldered bark torso
      {
        d: 'M10 58 C10 42 12 31 19 26 C24 22 40 22 45 26 C52 31 54 42 54 58 Z',
        fill: '#3B2B21',
      },
      // Mossy shoulder mantles
      {
        d: 'M12 36 C12 27 19 23 26 25 C25 31 21 35 12 36 Z',
        fill: '#5E7C4B',
      },
      {
        d: 'M52 36 C52 27 45 23 38 25 C39 31 43 35 52 36 Z',
        fill: '#5E7C4B',
      },
      // Sunken bark crown head
      {
        d: 'M22 39 C21 29 25 23 32 23 C39 23 43 29 42 39 C40 44 24 44 22 39 Z',
        fill: '#2E2119',
      },
      // Heavy mossy brow ridge
      {
        d: 'M22 29 C27 26 37 26 42 29 L40 33 C34 31 30 31 24 33 Z',
        fill: '#6E8F56',
      },
      // Glowing warm amber eyes under brow
      {
        d: 'M25.5 34.5 L30.2 35.8 L26.4 38 Z',
        fill: '#FFB652',
      },
      {
        d: 'M38.5 34.5 L33.8 35.8 L37.6 38 Z',
        fill: '#FFB652',
      },
      // Vertical bark rib crevices
      {
        d: 'M23 47 L26 57 M32 45 L32 57 M41 47 L38 57',
        fill: 'none',
        stroke: '#241912',
        strokeWidth: 2,
      },
    ],
  },
};

export const ENEMY_GLYPHS = BASE_GLYPHS;

let grainPatternCanvas: HTMLCanvasElement | null = null;
function getInkGrainCanvas(): HTMLCanvasElement {
  if (grainPatternCanvas) return grainPatternCanvas;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  const id = g.createImageData(64, 64);
  for (let i = 0; i < id.data.length; i += 4) {
    const px = (i / 4) % 64;
    const py = Math.floor(i / 4 / 64);
    const n = Math.sin(px * 12.9898 + py * 78.233) * 43758.5453;
    const r = n - Math.floor(n);
    const v = 225 + Math.floor((r - 0.5) * 52);
    id.data[i] = v;
    id.data[i + 1] = Math.max(0, v - 8);
    id.data[i + 2] = Math.max(0, v - 16);
    id.data[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  grainPatternCanvas = c;
  return c;
}

/**
 * Draws the enemy emblem centered at (cx, cy) scaled to `size` pixels as a
 * textured walnut-ink watercolor stamp (soft parchment bleed halo + paper grain,
 * no hard sticker outline).
 */
export function drawEnemyGlyph(
  ctx: CanvasRenderingContext2D,
  kind: EnemyKind,
  cx: number,
  cy: number,
  size: number,
): void {
  const spec = ENEMY_GLYPHS[kind];
  const off = document.createElement('canvas');
  const pad = Math.ceil(size * 0.14);
  const dim = Math.ceil(size) + pad * 2;
  off.width = dim;
  off.height = dim;
  const octx = off.getContext('2d')!;
  const scale = size / 64;

  octx.save();
  octx.translate(pad, pad);
  octx.scale(scale, scale);
  octx.lineJoin = 'round';
  octx.lineCap = 'round';
  for (const layer of spec.layers) {
    const path = new Path2D(layer.d);
    if (layer.fill !== 'none') {
      octx.fillStyle = layer.fill;
      octx.fill(path);
    }
    if (layer.stroke && layer.strokeWidth) {
      octx.strokeStyle = layer.stroke;
      octx.lineWidth = layer.strokeWidth;
      octx.stroke(path);
    }
  }
  octx.restore();

  // Gently stamp cold-press watercolor tooth across the painted silhouette without washing out the dark ink.
  octx.save();
  octx.globalCompositeOperation = 'source-atop';
  octx.globalAlpha = 0.14;
  const pat = octx.createPattern(getInkGrainCanvas(), 'repeat');
  if (pat) {
    octx.fillStyle = pat;
    octx.fillRect(0, 0, dim, dim);
  }
  octx.restore();

  ctx.save();
  // Soft warm parchment bleed halo separates the silhouette from colored washes without a hard sticker stroke.
  ctx.shadowColor = 'rgba(248, 240, 222, 0.88)';
  ctx.shadowBlur = Math.max(4, size * 0.08);
  ctx.drawImage(off, cx - dim / 2, cy - dim / 2);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.94;
  ctx.drawImage(off, cx - dim / 2, cy - dim / 2);
  ctx.restore();
}
