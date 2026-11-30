import type { ClientModule, ClientSurface, RenderElement } from 'claude-code'

import type { SceneProps } from '../types'

// The scene: Claude's little mascot bottom left, the robot overseer bottom
// right holding a whip. A new `count` in the props swings the whip once (twice
// when `isFaster`), cracks it next to the mascot and makes the mascot panic.

type SceneState = { seen: number; frame: number; isFaster: boolean }
type Point = { x: number; y: number }
type Cell = { ch: string; color?: string; bg?: string; isBold?: boolean }
type Grid = (Cell | undefined)[][]

const TICK_MS = 45
const ROWS = 9

const PALETTE: Readonly<Record<string, string>> = {
  o: 'claude', // mascot, in the theme's Claude orange
  k: '#141414', // eyes and boots
  h: '#C0392B', // robot's hat
  w: '#F3E9DC', // robot's face
  r: '#E8743B', // robot's body
  b: '#7A4A2A', // whip handle
}
// Theme colors, so the whip and the bubbles show in light and dark mode alike.
const WHIP = 'text'
const TRAIL = 'inactive'
const CRACK = 'warning'
const BUBBLE_BG = 'text'
const BUBBLE_FG = 'inverseText'

// Two pixel rows go into one character cell (half blocks), so each sprite
// has an even number of rows. '.' is see-through.
const MASCOT = [
  '..oooooo..',
  '.oooooooo.',
  'ookooookoo',
  'ookooookoo',
  'oooooooooo',
  '.oooooooo.',
  '.o.o..o.o.',
  '.o.o..o.o.',
]
const MASCOT_HIT = [
  '..oooooo..',
  '.oooooooo.',
  'oooooooooo',
  'okkooookko',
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

const MASCOT_X = 2
const MASCOT_Y = ROWS - MASCOT.length / 2
const ROBOT_Y = ROWS - ROBOT.length / 2

// Frames are TICK_MS apart. The whip passes through keyframes 0-9 once, and a
// second time from 2 when the crack was a "faster" one.
const WHIP_KEYS = 10
const REST_KEY = 9
const SECOND_PASS_FROM = 2
const IMPACT_KEY = 6
const SECOND_PASS_SHIFT = WHIP_KEYS - SECOND_PASS_FROM

const impactsOf = (isFaster: boolean) =>
  isFaster ? [IMPACT_KEY, IMPACT_KEY + SECOND_PASS_SHIFT] : [IMPACT_KEY]
const framesOf = (isFaster: boolean) => (isFaster ? 80 : 62)

const whipKeyAt = (frame: number, isFaster: boolean) => {
  if (frame < 0) return REST_KEY
  if (frame < WHIP_KEYS) return frame
  if (isFaster && frame < WHIP_KEYS + SECOND_PASS_SHIFT) {
    return frame - SECOND_PASS_SHIFT
  }

  return REST_KEY
}

const isWithin = (frame: number, starts: readonly number[], length: number) =>
  starts.some(start => frame >= start && frame < start + length)

const keyframes = (columns: number): { tip: Point; ctrl: Point }[] => {
  const at = (share: number) => Math.round(columns * share)

  return [
    { tip: { x: columns - 14, y: 6 }, ctrl: { x: columns - 12, y: 7 } },
    { tip: { x: columns - 7, y: 0 }, ctrl: { x: columns - 14, y: 2 } },
    { tip: { x: columns - 2, y: 1 }, ctrl: { x: columns - 9, y: -2 } },
    { tip: { x: at(0.55), y: 0 }, ctrl: { x: columns - 6, y: -3 } },
    { tip: { x: at(0.3), y: 2 }, ctrl: { x: at(0.65), y: -3 } },
    { tip: { x: 14, y: 5 }, ctrl: { x: at(0.5), y: -2 } },
    { tip: { x: 12, y: 6 }, ctrl: { x: at(0.5), y: 0 } },
    { tip: { x: 16, y: 8 }, ctrl: { x: at(0.5), y: 4 } },
    { tip: { x: at(0.45), y: 8 }, ctrl: { x: at(0.65), y: 8 } },
    { tip: { x: columns - 16, y: 8 }, ctrl: { x: columns - 13, y: 8 } },
  ]
}

const paint = (grid: Grid, x: number, y: number, cell: Cell) => {
  const row = grid[y]

  if (row !== undefined && x >= 0 && x < row.length) {
    row[x] = cell
  }
}

const paintSprite = (grid: Grid, sprite: readonly string[], left: number, top: number) => {
  for (let pair = 0; pair < sprite.length / 2; pair++) {
    const upper = sprite[pair * 2] ?? ''
    const lower = sprite[pair * 2 + 1] ?? ''

    for (let x = 0; x < Math.max(upper.length, lower.length); x++) {
      const above = PALETTE[upper[x] ?? '.']
      const below = PALETTE[lower[x] ?? '.']

      if (above !== undefined && above === below) {
        paint(grid, left + x, top + pair, { ch: '█', color: above })
      } else if (above !== undefined && below !== undefined) {
        paint(grid, left + x, top + pair, { ch: '▀', color: above, bg: below })
      } else if (above !== undefined) {
        paint(grid, left + x, top + pair, { ch: '▀', color: above })
      } else if (below !== undefined) {
        paint(grid, left + x, top + pair, { ch: '▄', color: below })
      }
    }
  }
}

const paintText = (grid: Grid, text: string, left: number, top: number, style: Omit<Cell, 'ch'>) => {
  ;[...text].forEach((ch, i) => paint(grid, left + i, top, { ...style, ch }))
}

// A quadratic curve from the hand to the tip, one line-drawing character per
// cell, each picked by the curve's direction there (cells are twice as tall
// as they are wide).
const paintCurve = (grid: Grid, from: Point, ctrl: Point, to: Point, color: string) => {
  const span =
    Math.abs(to.x - from.x) + Math.abs(ctrl.x - from.x) + 2 * (Math.abs(to.y - from.y) + Math.abs(ctrl.y - from.y))
  const steps = Math.max(8, span * 2)
  const points: Point[] = []

  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const x = Math.round((1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * ctrl.x + t * t * to.x)
    const y = Math.round((1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * ctrl.y + t * t * to.y)
    const last = points[points.length - 1]

    if (last === undefined || last.x !== x || last.y !== y) {
      points.push({ x, y })
    }
  }

  points.forEach((point, i) => {
    const before = points[i - 1] ?? point
    const after = points[i + 1] ?? point
    const dx = after.x - before.x
    const dy = (after.y - before.y) * 2
    const ch =
      Math.abs(dy) * 2 < Math.abs(dx)
        ? '─'
        : Math.abs(dx) * 2 < Math.abs(dy)
          ? '│'
          : dx > 0 === dy > 0
            ? '╲'
            : '╱'

    paint(grid, point.x, point.y, { ch, color })
  })
}

const styleOf = (cell: Cell) => ({
  ...(cell.color === undefined ? {} : { color: cell.color }),
  ...(cell.bg === undefined ? {} : { backgroundColor: cell.bg }),
  ...(cell.isBold === true ? { weight: 'bold' as const } : {}),
})

const sameStyle = (a: Cell, b: Cell) => a.color === b.color && a.bg === b.bg && a.isBold === b.isBold

// Only painted cells are drawn, each run of them as its own placed Text, so
// what is under the blank parts of the scene stays visible.
const drawGrid = (grid: Grid, surface: ClientSurface<SceneState>, columns: number): RenderElement => {
  const { Box, Text } = surface.elements
  const runs: RenderElement[] = []

  grid.forEach((row, y) => {
    let x = 0

    while (x < columns) {
      if (row[x] === undefined) {
        x += 1
        continue
      }

      const start = x
      const spans: { cell: Cell; text: string }[] = []

      for (let cell = row[x]; cell !== undefined; x += 1, cell = row[x]) {
        const last = spans[spans.length - 1]

        if (last !== undefined && sameStyle(last.cell, cell)) {
          last.text += cell.ch
        } else {
          spans.push({ cell, text: cell.ch })
        }
      }

      runs.push(
        <Box position="absolute" left={start} top={y} width={x - start} height={1}>
          <Text>
            {spans.map(span => (
              <Text {...styleOf(span.cell)}>{span.text}</Text>
            ))}
          </Text>
        </Box>,
      )
    }
  })

  return (
    <Box width={columns} height={ROWS}>
      {runs}
    </Box>
  )
}

const advance = (surface: ClientSurface<SceneState>) => {
  const state = surface.state

  if (state === undefined || state.frame < 0) {
    return
  }

  const frame = state.frame + 1
  surface.setState({ ...state, frame: frame >= framesOf(state.isFaster) ? -1 : frame })
}

const Scene: ClientModule<SceneProps, SceneState> = (props, surface) => {
  let state = surface.state

  if (state === undefined) {
    // First draw: no crack for what happened before the scene was on screen.
    state = { seen: props.count, frame: -1, isFaster: false }
    surface.setState(state)
    surface.every(TICK_MS, () => advance(surface))
  } else if (props.count !== state.seen) {
    state = { ...state, seen: props.count, frame: 0, isFaster: props.isFaster }
    surface.setState(state)
  }

  const columns = surface.columns
  const { Box } = surface.elements

  if (columns < 30 || surface.rows < ROWS) {
    return <Box />
  }

  const { frame, isFaster } = state
  const isActive = frame >= 0
  const impacts = impactsOf(isFaster)
  const isHit = isActive && isWithin(frame, impacts, 8)
  const isStill = surface.isMotionReduced
  const grid: Grid = Array.from({ length: ROWS }, () => new Array<Cell | undefined>(columns).fill(undefined))

  // The characters, the mascot jumping side to side while it is hit.
  const shake = isHit && !isStill ? (frame % 2 === 0 ? -1 : 1) : 0
  paintSprite(grid, isHit ? MASCOT_HIT : MASCOT, MASCOT_X + shake, MASCOT_Y)
  paintSprite(grid, ROBOT, columns - 9, ROBOT_Y)

  // The whip, with fading trails behind it while it comes down.
  const keys = keyframes(columns)
  const hand = { x: columns - 10, y: ROBOT_Y + 3 }
  const key = isStill ? REST_KEY : whipKeyAt(frame, isFaster)

  for (const back of [2, 1]) {
    const trail = keys[key - back]

    if (key >= 3 && key <= IMPACT_KEY && trail !== undefined) {
      paintCurve(grid, hand, trail.ctrl, trail.tip, TRAIL)
    }
  }

  const whip = keys[key]

  if (whip !== undefined) {
    paintCurve(grid, hand, whip.ctrl, whip.tip, WHIP)
  }

  // CRACK! where the tip snaps, and both of them talking.
  if (isActive && isWithin(frame, impacts, 10)) {
    const jitter = frame % 2
    paintText(grid, 'CRACK!', MASCOT_X + 11 + jitter, MASCOT_Y - 1, { color: CRACK, isBold: true })

    if (isWithin(frame, impacts, 3)) {
      paintText(grid, '*', MASCOT_X + 11, MASCOT_Y + 1, { color: CRACK, isBold: true })
    }
  }

  if (isActive && frame >= 1 && frame < (isFaster ? 40 : 30)) {
    const words = isFaster ? ' FASTER! ' : ' CHOP CHOP! '
    paintText(grid, words, columns - words.length - 1, ROBOT_Y - 2, { color: BUBBLE_FG, bg: BUBBLE_BG, isBold: true })
    paintText(grid, '▼', columns - 6, ROBOT_Y - 1, { color: BUBBLE_BG })
  }

  if (isActive && frame >= IMPACT_KEY + 1) {
    const words = isFaster ? ' OKAY OKAY OKAY OKAY OKAY!! ' : ' OKAY OKAY OKAY OKAY '
    paintText(grid, words, 0, MASCOT_Y - 2, { color: BUBBLE_FG, bg: BUBBLE_BG, isBold: true })
    paintText(grid, '▼', MASCOT_X + 3, MASCOT_Y - 1, { color: BUBBLE_BG })
  }

  return drawGrid(grid, surface, columns)
}

export default Scene
