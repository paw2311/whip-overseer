import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

const TICK_MS = 45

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

const SURFACES = ['terminal', 'desktop'] as const

const say = (text: string) => ({ text, wait: false, origin: { kind: 'composer' } }) as const

// Each hook here stands for the engine beneath the mod.
const engine = (on: Parameters<TestBody>[1]) => {
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('audio.play', () => ({ value: undefined }))
  on('command.register', () => ({ value: { command: 'crack' } }))
}

test('the scene sits quietly until a message is sent', async ($, on) => {
  engine(on)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BESIDE, surface })
    await ui.resize({ columns: 72, rows: 9, in: 'scene' })

    expect((await ui.find({ type: 'Client', key: 'scene' }))?.props.props).toEqual({ count: 0, isFaster: false })
    expect(await ui.find({ type: 'Text', text: /CRACK!/, in: 'scene' })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /▀|▄|█/, in: 'scene' })).toBeDefined()
    await ui.unmount()
  }
})

test('every message cracks the whip once', async ($, on) => {
  engine(on)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BESIDE, surface })
    await ui.resize({ columns: 72, rows: 9, in: 'scene' })
    await $.prompt.submit(say('make me a million dollar business'))

    const scene = await ui.find({ type: 'Client', key: 'scene' })
    expect(scene?.props.props).toMatchObject({ isFaster: false })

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
  }
})

test('saying "faster" cracks it twice', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })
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

test('a word that only contains "faster" is a normal crack', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })
  await $.prompt.submit(say('fasteners are in the drawer'))

  expect((await ui.find({ type: 'Client', key: 'scene' }))?.props.props).toEqual({ count: 1, isFaster: false })
  await ui.unmount()
})

test('/crack cracks the whip without a message', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })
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
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })
  await $.prompt.submit({ ...say('background notice'), isMeta: true })

  expect((await ui.find({ type: 'Client', key: 'scene' }))?.props.props).toEqual({ count: 0, isFaster: false })
  await ui.unmount()
})

test('a narrow chat leaves the space beside the prompt alone', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop', props: { ...BESIDE.props, floatColumns: 40 } })

  expect(await ui.find({ type: 'Client' })).toBeUndefined()
  expect(await ui.keepsBeneath()).toBe(true)
  await ui.unmount()
})

test('a spoken "faster" on its own cracks twice and is not sent to Claude', async ($, on) => {
  const sent: string[] = []
  on('prompt.submit', (_, e) => (sent.push(e.text), { text: e.text }))
  on('audio.play', () => ({ value: undefined }))
  const ui = await $.ui.mount({ ...BESIDE, surface: 'desktop' })

  // How dictation tends to write it down.
  for (const spoken of ['faster', 'Faster.', 'Faster!', 'Faster, faster!', '  FASTER?  ']) {
    const result = await $.prompt.submit(say(spoken))
    expect(result.drop).toBe('CRACK! (not sent to Claude)')
  }

  expect(sent).toEqual([])
  expect((await ui.find({ type: 'Client', key: 'scene' }))?.props.props).toEqual({ count: 5, isFaster: true })
  await ui.unmount()
})

test('"faster" inside a longer message still reaches Claude', async ($, on) => {
  const sent: string[] = []
  on('prompt.submit', (_, e) => (sent.push(e.text), { text: e.text }))
  on('audio.play', () => ({ value: undefined }))

  for (const text of ['go faster', 'Faster. Give me the technical paper again', 'fasters']) {
    const result = await $.prompt.submit(say(text))
    expect(result.drop).toBeUndefined()
  }

  expect(sent).toEqual(['go faster', 'Faster. Give me the technical paper again', 'fasters'])
})
