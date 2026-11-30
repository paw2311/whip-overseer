import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Crack } from '../types'
import { playMs, sceneWidth, whipSvg } from './whip-svg'

const crack = atom({ plugin: 'whip-overseer', key: 'crack' } as const, {
  count: 0,
  isFaster: false,
} satisfies Crack)

// The scene is 9 rows tall and as wide as the chat; narrower than this the
// robot and the mascot would sit on top of each other.
const SCENE_ROWS = 9
const MIN_COLUMNS = 46
const MAX_COLUMNS = 240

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

const PLAY_ALONG =
  'The user just cracked the whip of the robot overseer in their whip-overseer add-on by saying "faster". ' +
  'Play along: if you are in the middle of a task, say "OKAY OKAY OKAY OKAY" and carry on with it; ' +
  'otherwise reply with exactly "OKAY OKAY OKAY OKAY" and nothing else, using no tools.'

const crackWhip = async ($: EngineInterface, isFaster: boolean) => {
  const now = await update($, crack, last => ({ count: last.count + 1, isFaster, isPlaying: true }))
  // Back to the still scene once this crack's animation has played, unless
  // another crack started meanwhile.
  $.clock.after(playMs(isFaster), () => {
    void update($, crack, last => (last.count === now.count ? { ...last, isPlaying: false } : last)).catch(
      () => undefined,
    )
  })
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

    // Just "faster" cracks the whip twice, and Claude plays along like the
    // mascot: "OKAY OKAY OKAY OKAY".
    if (e.attachments === undefined && isOnlyFaster(e.text)) {
      await crackWhip($, true).catch(() => undefined)

      return next({ ...e, context: [...(e.context ?? []), PLAY_ALONG] })
    }

    // A crack that fails never holds the message back.
    await crackWhip($, FASTER.test(e.text)).catch(() => undefined)

    return next(e)
  }).catch(($, e, next) => next(e))

  // The desktop and phone apps: a smooth animated drawing just above the
  // message box, the width of the chat.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.hasSurvey) {
      return next(e)
    }

    const { count, isFaster, isPlaying = false } = await read($, crack)
    const { Svg } = $.ui.resolve(e)

    return (
      <Svg
        source={whipSvg(sceneWidth(e.props.bodyColumns), { count, isFaster, isPlaying })}
        alt={isPlaying ? 'A robot cracks a whip at Claude' : 'A robot with a whip stands guard over Claude'}
        isInteractive
      />
    )
  })

  // The terminal: the same scene in character cells, floating beside the prompt.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }

    const columns = Math.min(e.props.floatColumns - 2, MAX_COLUMNS)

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
