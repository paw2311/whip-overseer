// The desktop and phone apps' scene: one SVG, the width of the chat, with the
// pixel-art mascot at the left and the robot at the right. A crack is the same
// SVG with animations in it, which play once when it is drawn: a smooth
// leather whip that winds up, swings over the chat with motion trails, snaps
// beside the mascot (CRACK!), and is pulled back along the floor.
//
// Plain SVG only: shapes, text and SMIL animations, no links or pictures.

export type SceneCrack = { count: number; isFaster: boolean; isPlaying: boolean }

type Point = { x: number; y: number }
type Key = { tip: Point; ctrl: Point }

export const SCENE_HEIGHT = 136
const PIXEL = 7
const FLOOR = 132

// Raw colors that read on light and dark themes alike: dark shapes carry a
// light edge, light text a dark one.
const COLORS: Readonly<Record<string, string>> = {
  o: '#D97757', // mascot
  k: '#141414', // eyes and boots
  h: '#C0392B', // robot's hat
  w: '#F3E9DC', // robot's face
  r: '#E8743B', // robot's body
  b: '#7A4A2A', // whip handle
}
const LEATHER = '#3D2817'
const HALO = 'rgba(255,255,255,0.55)'
const TRAIL = '#9C8B7A'
const GOLD = '#F2B400'
const INK = '#1F1F1F'

const MASCOT = [
  '..oooooo..',
  '.oooooooo.',
  'oooooooooo',
  'oooooooooo',
  'oooooooooo',
  '.oooooooo.',
  '.o.o..o.o.',
  '.o.o..o.o.',
]
const ROBOT = [
  '..hhhh..',
  '.hhhhhh.',
  '.wwwwww.',
  '.wkwwkw.',
  '.wwwwww.',
  '..rrrr..',
  'brrrrrrr',
  '.rrrrrr.',
  '.rr..rr.',
  '.kk..kk.',
]

// Normal eyes, two pixels tall; squeezed shut while it is hit.
const EYES_OPEN: readonly Point[] = [
  { x: 2, y: 2 },
  { x: 2, y: 3 },
  { x: 7, y: 2 },
  { x: 7, y: 3 },
]
const EYES_SHUT: readonly Point[] = [
  { x: 1, y: 3 },
  { x: 2, y: 3 },
  { x: 7, y: 3 },
  { x: 8, y: 3 },
]

const sprite = (rows: readonly string[], left: number, top: number) =>
  rows
    .flatMap((row, y) =>
      [...row].map((key, x) => {
        const color = COLORS[key]

        return color === undefined
          ? ''
          : `<rect x="${left + x * PIXEL}" y="${top + y * PIXEL}" width="${PIXEL}" height="${PIXEL}" fill="${color}"/>`
      }),
    )
    .join('')

const pixels = (points: readonly Point[], left: number, top: number, color: string) =>
  points
    .map(p => `<rect x="${left + p.x * PIXEL}" y="${top + p.y * PIXEL}" width="${PIXEL}" height="${PIXEL}" fill="${color}"/>`)
    .join('')

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// A speech bubble whose tail points down at `tailX`, its box ending at `right`
// or starting at `left`.
const bubble = (words: string, at: { left?: number; right?: number }, top: number, tailX: number) => {
  const width = words.length * 8 + 16
  const left = at.left ?? (at.right ?? 0) - width

  return (
    `<rect x="${left}" y="${top}" width="${width}" height="22" rx="4" fill="${INK}" stroke="#ffffff" stroke-width="1.5"/>` +
    `<path d="M${tailX - 6} ${top + 21} L${tailX} ${top + 29} L${tailX + 6} ${top + 21} Z" fill="${INK}"/>` +
    `<text x="${left + width / 2}" y="${top + 15.5}" text-anchor="middle" font-family="ui-monospace,Consolas,Menlo,monospace" font-size="13" font-weight="700" fill="#ffffff">${escape(words)}</text>`
  )
}

// Opacity that is 1 only inside the given windows of time (seconds) over the
// whole animation, 0 elsewhere.
const shownDuring = (windows: readonly [number, number][], total: number) => {
  const times: number[] = [0]
  const values: number[] = [0]

  for (const [from, to] of windows) {
    times.push(from, from + 0.001, to, to + 0.001)
    values.push(0, 1, 1, 0)
  }

  times.push(total)
  values.push(0)

  return `<animate attributeName="opacity" dur="${total}s" fill="freeze" calcMode="linear" values="${values.join(';')}" keyTimes="${times
    .map(t => Math.min(1, t / total).toFixed(4))
    .join(';')}"/>`
}

export const sceneWidth = (bodyColumns: number) => Math.max(480, Math.round(bodyColumns * 10))

export const whipSvg = (width: number, crack: SceneCrack) => {
  const mascotLeft = 24
  const mascotTop = FLOOR - MASCOT.length * PIXEL
  const robotLeft = width - 20 - 8 * PIXEL
  const robotTop = FLOOR - ROBOT.length * PIXEL
  const hand = { x: robotLeft + 1, y: robotTop + 6 * PIXEL + 3 }
  const target = mascotLeft + 10 * PIXEL + 8
  const along = (share: number) => Math.round(target + (hand.x - target) * share)

  const rest: Key = { tip: { x: hand.x - 90, y: FLOOR - 1 }, ctrl: { x: hand.x - 40, y: FLOOR + 2 } }
  const windUp: Key = { tip: { x: hand.x + 26, y: 10 }, ctrl: { x: hand.x - 50, y: 34 } }
  const back: Key = { tip: { x: hand.x + 44, y: 40 }, ctrl: { x: hand.x + 20, y: -6 } }
  const over: Key = { tip: { x: along(0.62), y: 10 }, ctrl: { x: hand.x + 10, y: -22 } }
  const reach: Key = { tip: { x: along(0.3), y: 22 }, ctrl: { x: along(0.78), y: -22 } }
  const down: Key = { tip: { x: target + 16, y: FLOOR - 56 }, ctrl: { x: along(0.5), y: -18 } }
  const snap: Key = { tip: { x: target + 2, y: FLOOR - 30 }, ctrl: { x: along(0.5), y: 0 } }
  const drop: Key = { tip: { x: target + 40, y: FLOOR - 1 }, ctrl: { x: along(0.5), y: 50 } }
  const drag: Key = { tip: { x: along(0.5), y: FLOOR - 1 }, ctrl: { x: along(0.72), y: FLOOR + 4 } }

  const swing: [number, Key][] = [
    [0, rest],
    [0.18, windUp],
    [0.33, back],
    [0.48, over],
    [0.57, reach],
    [0.645, down],
    [0.705, snap],
  ]
  const second: [number, Key][] = [
    [0.85, drop],
    [1.0, back],
    [1.15, over],
    [1.24, reach],
    [1.315, down],
    [1.375, snap],
  ]
  const timeline = crack.isFaster ? [...swing, ...second] : swing
  const lastSnap = timeline[timeline.length - 1]?.[0] ?? 0.705
  timeline.push([lastSnap + 0.195, drop], [lastSnap + 0.465, drag], [lastSnap + 0.795, rest])
  const impacts = crack.isFaster ? [0.705, 1.375] : [0.705]
  const total = lastSnap + 2.1

  const path = (key: Key) => `M${hand.x} ${hand.y} Q${key.ctrl.x} ${key.ctrl.y} ${key.tip.x} ${key.tip.y}`
  // keyTimes must end at exactly 1, or the browser ignores the animation.
  const whipEnd = timeline[timeline.length - 1]?.[0] ?? 1.5
  const morph = (delay: number) =>
    crack.isPlaying
      ? `<animate attributeName="d" begin="${delay}s" dur="${whipEnd}s" fill="freeze" calcMode="spline" values="${timeline
          .map(([, key]) => path(key))
          .join(';')}" keyTimes="${timeline.map(([t]) => (t / whipEnd).toFixed(4)).join(';')}" keySplines="${timeline
          .slice(1)
          .map(() => '0.45 0 0.55 1')
          .join(';')}"/>`
      : ''

  const whip =
    `<path d="${path(rest)}" fill="none" stroke="${TRAIL}" stroke-width="2" stroke-linecap="round" opacity="0.18">${morph(0.08)}</path>` +
    `<path d="${path(rest)}" fill="none" stroke="${TRAIL}" stroke-width="2.2" stroke-linecap="round" opacity="0.35">${morph(0.04)}</path>` +
    `<path d="${path(rest)}" fill="none" stroke="${HALO}" stroke-width="5" stroke-linecap="round">${morph(0)}</path>` +
    `<path d="${path(rest)}" fill="none" stroke="${LEATHER}" stroke-width="2.4" stroke-linecap="round">${morph(0)}</path>`

  const shake = crack.isPlaying
    ? `<animateTransform attributeName="transform" type="translate" dur="${total}s" fill="freeze" values="0 0;${impacts
        .map(() => '0 0;-4 0;4 0;-3 0;3 0;0 0')
        .join(';')};0 0" keyTimes="0;${impacts
        .map(t => [t, t + 0.06, t + 0.12, t + 0.18, t + 0.24, t + 0.3].map(s => (s / total).toFixed(4)).join(';'))
        .join(';')};1"/>`
    : ''
  const hits = impacts.map((t): [number, number] => [t, t + 0.5])
  const eyesOpen = crack.isPlaying
    ? `<g>${pixels(EYES_OPEN, mascotLeft, mascotTop, COLORS.k ?? INK)}<animate attributeName="opacity" dur="${total}s" fill="freeze" values="1;${hits
        .map(() => '1;0;0;1')
        .join(';')};1" keyTimes="0;${hits
        .map(([from, to]) => [from, from + 0.001, to, to + 0.001].map(s => (s / total).toFixed(4)).join(';'))
        .join(';')};1"/></g>`
    : pixels(EYES_OPEN, mascotLeft, mascotTop, COLORS.k ?? INK)
  const eyesShut = crack.isPlaying
    ? `<g opacity="0">${pixels(EYES_SHUT, mascotLeft, mascotTop, COLORS.k ?? INK)}${shownDuring(hits, total)}</g>`
    : ''

  const mascot = `<g>${sprite(MASCOT, mascotLeft, mascotTop)}${eyesOpen}${eyesShut}${shake}</g>`
  const robot = sprite(ROBOT, robotLeft, robotTop)

  let effects = ''

  if (crack.isPlaying) {
    const pops = impacts.map((t): [number, number] => [t, t + 0.75])
    const sparks = impacts.map((t): [number, number] => [t, t + 0.22])
    const cx = snap.tip.x
    const cy = snap.tip.y
    const rays = [0, 45, 90, 135, 180, 225, 270, 315]
      .map(deg => {
        const a = (deg * Math.PI) / 180
        const x1 = (cx + Math.cos(a) * 5).toFixed(1)
        const y1 = (cy + Math.sin(a) * 5).toFixed(1)
        const x2 = (cx + Math.cos(a) * 13).toFixed(1)
        const y2 = (cy + Math.sin(a) * 13).toFixed(1)

        return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${GOLD}" stroke-width="2.5" stroke-linecap="round"/>`
      })
      .join('')
    const shout = crack.isFaster ? 'FASTER!' : 'CHOP CHOP!'
    const panic = crack.isFaster ? 'OKAY OKAY OKAY OKAY OKAY!!' : 'OKAY OKAY OKAY OKAY'

    effects =
      `<g opacity="0">${rays}${shownDuring(sparks, total)}</g>` +
      `<g opacity="0"><text x="${cx + 20}" y="${cy + 2}" font-family="ui-monospace,Consolas,Menlo,monospace" font-size="24" font-weight="800" fill="${GOLD}" stroke="${INK}" stroke-width="3" paint-order="stroke" transform="rotate(-6 ${cx + 20} ${cy + 2})">CRACK!</text>${shownDuring(pops, total)}</g>` +
      `<g opacity="0">${bubble(shout, { right: width - 6 }, robotTop - 34, robotLeft + 24)}${shownDuring([[0.05, total - 0.4]], total)}</g>` +
      `<g opacity="0">${bubble(panic, { left: mascotLeft - 10 }, mascotTop - 34, mascotLeft + 20)}${shownDuring([[(impacts[0] ?? 0.705) + 0.1, total - 0.2]], total)}</g>`
  }

  // The count makes each crack's drawing new, so its animations start over.
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${SCENE_HEIGHT}" viewBox="0 0 ${width} ${SCENE_HEIGHT}">` +
    // Whole pixels, with no seams between the squares of the pixel art.
    `<g shape-rendering="crispEdges">${mascot}${robot}</g>` +
    `<!-- crack ${crack.count}${crack.isPlaying ? ' playing' : ''} -->` +
    `${whip}${effects}</svg>`
  )
}

// How long a crack's animation runs, in milliseconds.
export const playMs = (isFaster: boolean) => Math.round(((isFaster ? 1.375 : 0.705) + 2.1) * 1000) + 300
