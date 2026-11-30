/** One whip crack request: `count` goes up by one per crack. */
export type Crack = { count: number; isFaster: boolean; isPlaying?: boolean }

/** What the hooks module hands the scene drawn beside the prompt. */
export type SceneProps = { count: number; isFaster: boolean }

declare module 'claude-code' {
  interface PluginState {
    'whip-overseer': { crack: Crack }
  }
}
