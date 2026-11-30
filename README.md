# whip-overseer

A little pixel robot sits just above the right end of the message box, whip in hand, and Claude's mascot sits at the left. Every message you send makes the robot shout "CHOP CHOP!", swing the whip over the chat and crack it next to the mascot, which panics: "OKAY OKAY OKAY OKAY".

- Put the word **faster** in a message (typed or dictated) and the robot yells "FASTER!" and cracks the whip twice.
- A message that is only "faster" ("Faster.", "Faster, faster!" as dictation writes it) cracks the whip twice and is not sent to Claude.
- `/crack` cracks it without sending Claude anything.
- A crack sound plays where Claude Code can play sounds (macOS).

Shows in the Claude desktop app's Code tab and in the terminal's fullscreen layout, wherever the chat is at least about 50 columns wide. Apps can't share the microphone with mods, so claps can't trigger it.

## Install

In the Claude desktop app: click **+** next to the message box, then **Plugins**, **Add marketplace** with `paw2311/whip-overseer`, then **Add plugin**.

At the prompt of a Claude Code terminal session:

```
/plugin install whip-overseer --marketplace paw2311/whip-overseer
```

Answer `y` to add the marketplace, then press Enter to install it for your user. It then shows in every chat that runs on your own computer.
