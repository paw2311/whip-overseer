import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

const TICK_MS = 45

// The terminal's scene, floating beside the prompt.
const BESIDE = {
  plugin: 'whip-overseer',
  component: 'BesidePrompt',
  props: {
    maxColumns: 20,
    floatRows: 20,
    floatColumns: 100,
    isWorking: false,
    view: {},
  },
} as const

// The desktop and phone apps' scene, in the band above the message box.
const BAND = {
  plugin: 'whip-overseer',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const say = (text: string) => ({ text, wait: false, origin: { kind: 'composer' } }) as const

// Each hook here stands for the engine beneath the mod.
const engine = (on: Parameters<TestBody>[1]) => {
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('audio.play', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'crack' } }))

  return mock.clock(on)
}

const sceneOf = async (ui: { find: (q: { type: string }) => Promise<{ props: Record<string, unknown> } | undefined> }) =>
  String((await ui.find({ type: 'Svg' }))?.props.source ?? '')

test('the app shows the robot and the mascot standing still until a message is sent', async ($, on) => {
  engine(on)

  for (const surface of ['desktop', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const scene = await sceneOf(ui)

    expect(scene).toContain('<svg')
    expect(scene).not.toContain('<animate')
    expect(scene).not.toContain('CRACK!')
    await ui.unmount()
  }
})

test('every message plays one crack in the app, then the scene rests again', async ($, on) => {
  const clock = engine(on)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await $.prompt.submit(say('make me a million dollar business'))

  const playing = await sceneOf(ui)
  expect(playing).toContain('<animate')
  expect(playing).toContain('CHOP CHOP!')
  expect(playing).toContain('CRACK!')
  expect(playing).toContain('OKAY OKAY OKAY OKAY')
  expect(playing).not.toContain('FASTER!')

  await clock.advance(5000)
  const resting = await sceneOf(ui)
  expect(resting).not.toContain('<animate')
  expect(resting).not.toContain('CRACK!')
  await ui.unmount()
})

test('a new crack starts its animation over', async ($, on) => {
  const clock = engine(on)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await $.prompt.submit(say('one'))
  const first = await sceneOf(ui)
  await clock.advance(1000)
  await $.prompt.submit(say('two'))
  const second = await sceneOf(ui)

  expect(second).not.toBe(first)
  expect(second).toContain('<animate')

  // The first crack's timer does not cut the second one short.
  await clock.advance(2500)
  expect(await sceneOf(ui)).toContain('<animate')
  await ui.unmount()
})

test('saying "faster" plays the double crack in the app', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await $.prompt.submit(say('Faster, please'))
  const scene = await sceneOf(ui)

  expect(scene).toContain('FASTER!')
  expect(scene).toContain('OKAY!!')
  await ui.unmount()
})

test('the app scene steps aside for a survey and is not drawn on the terminal band', async ($, on) => {
  engine(on)
  const survey = await $.ui.mount({ ...BAND, surface: 'desktop', props: { ...BAND.props, hasSurvey: true } })
  expect(await survey.find({ type: 'Svg' })).toBeUndefined()
  await survey.unmount()

  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await terminal.find({ type: 'Svg' })).toBeUndefined()
  await terminal.unmount()
})

test('the terminal scene sits quietly until a message is sent', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'terminal' })
  await ui.resize({ columns: 72, rows: 9, in: 'scene' })

  expect((await ui.find({ type: 'Client', key: 'scene' }))?.props.props).toEqual({ count: 0, isFaster: false })
  expect(await ui.find({ type: 'Text', text: /CRACK!/, in: 'scene' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /▀|▄|█/, in: 'scene' })).toBeDefined()
  await ui.unmount()
})

test('every message cracks the whip once on the terminal', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'terminal' })
  await ui.resize({ columns: 72, rows: 9, in: 'scene' })
  await $.prompt.submit(say('make me a million dollar business'))

  expect((await ui.find({ type: 'Client', key: 'scene' }))?.props.props).toMatchObject({ isFaster: false })

  await ui.advance(TICK_MS * 2)
  expect(await ui.find({ type: 'Text', text: /CHOP CHOP!/, in: 'scene' })).toBeDefined()
  await ui.advance(TICK_MS * 4)
  expect(await ui.find({ type: 'Text', text: /CRACK!/, in: 'scene' })).toBeDefined()
  await ui.advance(TICK_MS * 4)
  expect(await ui.find({ type: 'Text', text: /OKAY OKAY OKAY OKAY/, in: 'scene' })).toBeDefined()

  // Long after the one crack, everything is calm again.
  await ui.advance(TICK_MS * 60)
  expect(await ui.find({ type: 'Text', text: /CRACK!|OKAY/, in: 'scene' })).toBeUndefined()
  await ui.unmount()
})

test('saying "faster" cracks it twice on the terminal', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'terminal' })
  await ui.resize({ columns: 72, rows: 9, in: 'scene' })
  await $.prompt.submit(say('Faster, please'))

  expect((await ui.find({ type: 'Client', key: 'scene' }))?.props.props).toMatchObject({ isFaster: true })
  await ui.advance(TICK_MS * 2)
  expect(await ui.find({ type: 'Text', text: /FASTER!/, in: 'scene' })).toBeDefined()

  // Frame 20: the first crack is over, the second one is still ringing.
  await ui.advance(TICK_MS * 18)
  expect(await ui.find({ type: 'Text', text: /CRACK!/, in: 'scene' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /OKAY!!/, in: 'scene' })).toBeDefined()
  await ui.unmount()
})

test('the app leaves the space beside the prompt to the band', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })

  expect(await ui.find({ type: 'Client' })).toBeUndefined()
  expect(await ui.keepsBeneath()).toBe(true)
  await ui.unmount()
})

test('a narrow terminal leaves the space beside the prompt alone', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'terminal', props: { ...BESIDE.props, floatColumns: 40 } })

  expect(await ui.find({ type: 'Client' })).toBeUndefined()
  expect(await ui.keepsBeneath()).toBe(true)
  await ui.unmount()
})

test('a word that only contains "faster" is a normal crack', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'terminal' })
  await $.prompt.submit(say('fasteners are in the drawer'))

  expect((await ui.find({ type: 'Client', key: 'scene' }))?.props.props).toEqual({ count: 1, isFaster: false })
  await ui.unmount()
})

test('/crack cracks the whip without a message', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'terminal' })
  const ran = await $.command.run({
    command: 'crack',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 100 },
  })

  expect(ran.text).toBe('CRACK!')
  expect((await ui.find({ type: 'Client', key: 'scene' }))?.props.props).toEqual({ count: 1, isFaster: true })
  await ui.unmount()
})

test('prompts the person did not type do not crack it', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'terminal' })
  await $.prompt.submit({ ...say('background notice'), isMeta: true })

  expect((await ui.find({ type: 'Client', key: 'scene' }))?.props.props).toEqual({ count: 0, isFaster: false })
  await ui.unmount()
})

test('a spoken "faster" on its own cracks twice and Claude only answers OKAY', async ($, on) => {
  const sent: { text: string; context: readonly string[] }[] = []
  on('prompt.submit', (_, e) => (sent.push({ text: e.text, context: e.context ?? [] }), { text: e.text }))
  on('audio.play', () => ({ value: undefined }))
  mock.clock(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'terminal' })

  // How dictation tends to write it down.
  const spoken = ['faster', 'Faster.', 'Faster!', 'Faster, faster!', '  FASTER?  ']

  for (const text of spoken) {
    const result = await $.prompt.submit(say(text))
    expect(result.drop).toBeUndefined()
  }

  expect(sent.map(one => one.text)).toEqual(spoken)
  sent.forEach(one => expect(one.context.join(' ')).toContain('OKAY OKAY OKAY OKAY'))
  expect((await ui.find({ type: 'Client', key: 'scene' }))?.props.props).toEqual({ count: 5, isFaster: true })
  await ui.unmount()
})

test('"faster" inside a longer message reaches Claude as it is', async ($, on) => {
  const sent: { text: string; context: readonly string[] }[] = []
  on('prompt.submit', (_, e) => (sent.push({ text: e.text, context: e.context ?? [] }), { text: e.text }))
  on('audio.play', () => ({ value: undefined }))
  mock.clock(on)

  for (const text of ['go faster', 'Faster. Give me the technical paper again', 'fasters']) {
    const result = await $.prompt.submit(say(text))
    expect(result.drop).toBeUndefined()
  }

  expect(sent).toEqual([
    { text: 'go faster', context: [] },
    { text: 'Faster. Give me the technical paper again', context: [] },
    { text: 'fasters', context: [] },
  ])
})
