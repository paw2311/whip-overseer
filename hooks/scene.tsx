import type { ClientModule, ClientSurface, RenderElement } from 'claude-code'

import type { SceneProps } from '../types'

// The scene: Claude's little mascot at the left edge of the chat, the robot
// overseer at the right holding a whip. A new `count` in the props swings the
// whip once (twice when `isFaster`), cracks it next to the mascot and makes the
// mascot panic.
//
// Everything is pixel art: a canvas two pixels tall per character cell, turned
// into half-block characters at the end, with the speech bubbles and CRACK!
// written over it as text.

type SceneState = { seen: number; frame: number; isFaster: boolean }
type Point = { x: number; y: number }
type Cell = { ch: string; color?: string; bg?: string; isBold?: boolean }
type Grid = (Cell | undefined)[][]
type Canvas = (string | undefined)[][]

const TICK_MS = 45
const ROWS = 9
const PIXEL_ROWS = ROWS * 2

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

// '.' is see-through. Each sprite has an even number of rows.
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
// The spark where the tip snaps.
const SPARK: readonly Point[] = [
  { x: 0, y: 0 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: 0, y: 1 },
  { x: -2, y: -2 },
  { x: 2, y: -2 },
  { x: -2, y: 2 },
  { x: 2, y: 2 },
]

const MASCOT_WIDTH = 10
const ROBOT_WIDTH = 8
const MASCOT_TOP = PIXEL_ROWS - MASCOT.length
const ROBOT_TOP = PIXEL_ROWS - ROBOT.length
// The scene needs this much room between the mascot and the robot.
const MIN_SPAN = 24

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

// Where the whip's tip and the curve's pull are at each keyframe, in pixels:
// up over the robot's head, back, a long swing over the chat, down to snap
// beside the mascot, then dragged back along the floor.
const keyframes = (hand: Point, target: number): { tip: Point; ctrl: Point }[] => {
  const along = (share: number) => Math.round(target + (hand.x - target) * share)
  const floor = PIXEL_ROWS - 1

  return [
    { tip: { x: hand.x - 4, y: floor }, ctrl: { x: hand.x - 2, y: floor - 1 } },
    { tip: { x: hand.x + 3, y: 0 }, ctrl: { x: hand.x - 6, y: 4 } },
    { tip: { x: hand.x + 8, y: 2 }, ctrl: { x: hand.x + 1, y: -4 } },
    { tip: { x: along(0.6), y: -1 }, ctrl: { x: hand.x + 4, y: -8 } },
    { tip: { x: along(0.3), y: 2 }, ctrl: { x: along(0.75), y: -8 } },
    { tip: { x: target + 3, y: 9 }, ctrl: { x: along(0.5), y: -6 } },
    { tip: { x: target + 2, y: 12 }, ctrl: { x: along(0.5), y: -2 } },
    { tip: { x: target + 6, y: floor }, ctrl: { x: along(0.5), y: 8 } },
    { tip: { x: along(0.5), y: floor }, ctrl: { x: along(0.7), y: floor } },
    { tip: { x: hand.x - 12, y: floor }, ctrl: { x: hand.x - 6, y: floor } },
  ]
}

const plot = (canvas: Canvas, x: number, y: number, color: string) => {
  const row = canvas[y]

  if (row !== undefined && x >= 0 && x < row.length) {
    row[x] = color
  }
}

const drawSprite = (canvas: Canvas, sprite: readonly string[], left: number, top: number) => {
  sprite.forEach((line, y) => {
    ;[...line].forEach((key, x) => {
      const color = PALETTE[key]

      if (color !== undefined) {
        plot(canvas, left + x, top + y, color)
      }
    })
  })
}

// A quadratic curve from the hand to the tip, one pixel thick, two near the
// handle so the whip tapers towards its tip.
const drawCurve = (canvas: Canvas, from: Point, ctrl: Point, to: Point, color: string) => {
  const span = Math.abs(to.x - from.x) + Math.abs(ctrl.x - from.x) + Math.abs(to.y - from.y) + Math.abs(ctrl.y - from.y)
  const steps = Math.max(16, span * 3)

  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const x = Math.round((1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * ctrl.x + t * t * to.x)
    const y = Math.round((1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * ctrl.y + t * t * to.y)
    plot(canvas, x, y, color)

    if (t < 0.2) {
      plot(canvas, x, y + 1, color)
    }
  }
}

const toCells = (canvas: Canvas, columns: number): Grid =>
  Array.from({ length: ROWS }, (_, row) =>
    Array.from({ length: columns }, (_, x): Cell | undefined => {
      const above = canvas[row * 2]?.[x]
      const below = canvas[row * 2 + 1]?.[x]

      if (above !== undefined && above === below) return { ch: '█', color: above }
      if (above !== undefined && below !== undefined) return { ch: '▀', color: above, bg: below }
      if (above !== undefined) return { ch: '▀', color: above }
      if (below !== undefined) return { ch: '▄', color: below }

      return undefined
    }),
  )

const write = (grid: Grid, text: string, left: number, top: number, style: Omit<Cell, 'ch'>) => {
  const row = grid[top]

  ;[...text].forEach((ch, i) => {
    if (row !== undefined && left + i >= 0 && left + i < row.length) {
      row[left + i] = { ...style, ch }
    }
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

// The mascot stands where the chat's text starts, clear of whatever cuts the
// scene off at the left; with nothing to measure, as far left as is safe.
const mascotLeft = (surface: ClientSurface<SceneState>, columns: number) => {
  const cut = surface.beneath
    .filter(shape => shape.kind === 'interface' && shape.x <= 0)
    .reduce((edge, shape) => Math.max(edge, shape.x + shape.columns), 0)
  const text = surface.beneath.filter(shape => shape.kind === 'conversation').map(shape => shape.x)
  const textLeft = text.length > 0 ? Math.min(...text) : undefined
  const left = Math.max(cut + 1, textLeft ?? (cut > 0 ? cut + 1 : 2))
  const furthest = columns - ROBOT_WIDTH - 2 - MIN_SPAN - MASCOT_WIDTH

  return Math.max(0, Math.min(left, furthest))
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

  if (columns < MASCOT_WIDTH + MIN_SPAN + ROBOT_WIDTH + 4 || surface.rows < ROWS) {
    return <Box />
  }

  const { frame, isFaster } = state
  const isActive = frame >= 0
  const impacts = impactsOf(isFaster)
  const isHit = isActive && isWithin(frame, impacts, 8)
  const isStill = surface.isMotionReduced
  const canvas: Canvas = Array.from({ length: PIXEL_ROWS }, () => new Array<string | undefined>(columns).fill(undefined))

  // The characters, the mascot jumping side to side while it is hit.
  const mascotX = mascotLeft(surface, columns)
  const robotX = columns - ROBOT_WIDTH - 1
  const shake = isHit && !isStill ? (frame % 2 === 0 ? -1 : 1) : 0
  drawSprite(canvas, isHit ? MASCOT_HIT : MASCOT, mascotX + shake, MASCOT_TOP)
  drawSprite(canvas, ROBOT, robotX, ROBOT_TOP)

  // The whip, with fading trails behind it while it comes down.
  const hand = { x: robotX - 1, y: ROBOT_TOP + 6 }
  const keys = keyframes(hand, mascotX + MASCOT_WIDTH)
  const key = isStill ? REST_KEY : whipKeyAt(frame, isFaster)

  for (const back of [3, 2, 1]) {
    const trail = keys[key - back]

    if (key >= 3 && key <= IMPACT_KEY && trail !== undefined) {
      drawCurve(canvas, hand, trail.ctrl, trail.tip, TRAIL)
    }
  }

  const whip = keys[key]

  if (whip !== undefined) {
    drawCurve(canvas, hand, whip.ctrl, whip.tip, WHIP)
  }

  const impact = keys[IMPACT_KEY]

  if (isActive && isWithin(frame, impacts, 3) && impact !== undefined) {
    SPARK.forEach(dot => plot(canvas, impact.tip.x + dot.x, impact.tip.y + dot.y, CRACK))
  }

  const grid = toCells(canvas, columns)
  const mascotRow = MASCOT_TOP / 2
  const robotRow = ROBOT_TOP / 2

  // CRACK! where the tip snaps, and both of them talking.
  if (isActive && isWithin(frame, impacts, 10)) {
    write(grid, 'CRACK!', mascotX + MASCOT_WIDTH + 2 + (frame % 2), mascotRow - 1, { color: CRACK, isBold: true })
  }

  if (isActive && frame >= 1 && frame < (isFaster ? 40 : 30)) {
    const words = isFaster ? ' FASTER! ' : ' CHOP CHOP! '
    write(grid, words, columns - words.length, robotRow - 2, { color: BUBBLE_FG, bg: BUBBLE_BG, isBold: true })
    write(grid, '▼', robotX + 3, robotRow - 1, { color: BUBBLE_BG })
  }

  if (isActive && frame >= IMPACT_KEY + 1) {
    const words = isFaster ? ' OKAY OKAY OKAY OKAY OKAY!! ' : ' OKAY OKAY OKAY OKAY '
    write(grid, words, mascotX, mascotRow - 2, { color: BUBBLE_FG, bg: BUBBLE_BG, isBold: true })
    write(grid, '▼', mascotX + 4, mascotRow - 1, { color: BUBBLE_BG })
  }

  return drawGrid(grid, surface, columns)
}

export default Scene
