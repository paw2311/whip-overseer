import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Crack } from '../types'

const crack = atom({ plugin: 'whip-overseer', key: 'crack' } as const, {
  count: 0,
  isFaster: false,
} satisfies Crack)

// The scene is 9 rows tall; narrower than this the robot and the mascot
// would sit on top of each other.
const SCENE_ROWS = 9
const MIN_COLUMNS = 34
const MAX_COLUMNS = 72
// Room left on the far side so the mascot is not cut by the chat's left edge.
const LEFT_MARGIN = 14

const FASTER = /\bfaster\b/i

// A message that is nothing but "faster", however dictation writes it down:
// "Faster.", "faster!", "Faster, faster!"
const isOnlyFaster = (text: string) => {
  const words = text
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word !== '')

  return words.length > 0 && words.every(word => word === 'faster')
}

const crackWhip = async ($: EngineInterface, isFaster: boolean) => {
  await update($, crack, last => ({ count: last.count + 1, isFaster }))
  // Plays where the engine has a player (macOS); elsewhere it is skipped.
  void $.audio
    .play({ asset: isFaster ? 'sounds/crack-double.wav' : 'sounds/crack.wav' })
    .catch(() => undefined)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'crack',
      description: 'Crack the whip without sending Claude a message',
    })

    return next(e)
  })


  on('command.run', { command: 'crack' }, async $ => {
    await crackWhip($, true)

    return { text: 'CRACK!' }
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.isMeta !== undefined || e.command !== undefined) {
      return next(e)
    }

    // Just "faster" is meant for the robot, not for Claude.
    if (e.attachments === undefined && isOnlyFaster(e.text)) {
      await crackWhip($, true).catch(() => undefined)

      return { drop: 'CRACK! (not sent to Claude)' }
    }

    // A crack that fails never holds the message back.
    await crackWhip($, FASTER.test(e.text)).catch(() => undefined)

    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'terminal' && e.surface !== 'desktop') {
      return next(e)
    }

    const columns = Math.min(e.props.floatColumns - LEFT_MARGIN, MAX_COLUMNS)

    if (columns < MIN_COLUMNS) {
      return next(e)
    }

    const { count, isFaster } = await read($, crack)
    const { Box, Client } = $.ui.resolve(e)

    return (
      <Box width={0}>
        <Box
          position="absolute"
          anchor="above"
          right={0}
          width={columns}
          height={SCENE_ROWS}
        >
          <Client
            key="scene"
            module="./scene.tsx"
            props={{ count, isFaster }}
            width={columns}
            height={SCENE_ROWS}
          />
        </Box>
      </Box>
    )
  })
}
