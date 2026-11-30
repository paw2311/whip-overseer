# whip-overseer

A little pixel robot sits just above the right end of the message box, whip in hand, and Claude's mascot sits at the left. Every message you send makes the robot shout "CHOP CHOP!", swing the whip over the chat and crack it next to the mascot, which panics: "OKAY OKAY OKAY OKAY".

- Put the word **faster** in a message (typed or dictated) and the robot yells "FASTER!" and cracks the whip twice.
- A message that is only "faster" ("Faster.", "Faster, faster!" as dictation writes it) cracks the whip twice, and Claude answers just "OKAY OKAY OKAY OKAY".
- `/crack` cracks it without sending Claude anything.
- A crack sound plays where Claude Code can play sounds (macOS).

In the Claude desktop and phone apps the scene is a smooth animated drawing the width of the chat, in the band just above the message box. In the terminal's fullscreen layout it is drawn in characters beside the prompt. Chats that run in the cloud are not drawn by the apps, so it shows in chats that run on your own computer. Mods can't use the microphone, so for voice use the helper below.

## Install

In the Claude desktop app: click **+** next to the message box, then **Plugins**, **Add marketplace** with `paw2311/whip-overseer`, then **Add plugin**.

At the prompt of a Claude Code terminal session:

```
/plugin install whip-overseer --marketplace paw2311/whip-overseer
```

Answer `y` to add the marketplace, then press Enter to install it for your user. It then shows in every chat that runs on your own computer.

## Say "faster" instead of typing it (Windows)

`voice/whip-voice.ps1` listens on your microphone with Windows' own speech recognition. When you say "faster" while the Claude app is the window in front, it types "faster" into the message box and presses Enter, so the robot cracks the whip. In any other window it does nothing, and nothing leaves your computer.

Open **Windows PowerShell** (not PowerShell 7) and run:

```
powershell -ExecutionPolicy Bypass -Command "& ([scriptblock]::Create((irm https://raw.githubusercontent.com/paw2311/whip-overseer/main/voice/whip-voice.ps1)))"
```

Leave that window open while you use Claude; close it or press Ctrl+C to stop. It only reacts to the one word, and only when it is fairly sure. If background talk sets it off, download `whip-voice.ps1` and run it stricter: `powershell -ExecutionPolicy Bypass -File whip-voice.ps1 -MinConfidence 0.8`.
