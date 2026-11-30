# whip-voice: say "faster" and it is sent to Claude, so the robot cracks the whip.
#
# Listens on the default microphone with Windows' own speech recognition.
# When it hears the word, and the Claude app is the window in front, it types
# the word into Claude's message box and presses Enter. In any other window it
# does nothing. Nothing leaves the computer. Stop it with Ctrl+C or by closing
# the window.
#
# Runs in Windows PowerShell 5.1 (powershell.exe), which every Windows has.
#
#   powershell -ExecutionPolicy Bypass -File whip-voice.ps1
#   powershell -ExecutionPolicy Bypass -File whip-voice.ps1 -Word "crack"

param(
  [string]$Word = 'faster',
  # How sure the recognizer must be, 0 to 1. Raise it if background talk
  # sends the word by mistake; lower it if it misses you.
  [double]$MinConfidence = 0.6
)

$ErrorActionPreference = 'Stop'

if ($PSVersionTable.PSEdition -eq 'Core') {
  Write-Host 'Please run this in Windows PowerShell (powershell.exe), not PowerShell 7.' -ForegroundColor Yellow
  exit 1
}

Add-Type -AssemblyName System.Speech
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class WhipWindow {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
}
'@

# Whether the window in front belongs to the Claude app.
function Test-ClaudeInFront {
  $processId = 0
  [void][WhipWindow]::GetWindowThreadProcessId([WhipWindow]::GetForegroundWindow(), [ref]$processId)
  $process = Get-Process -Id $processId -ErrorAction SilentlyContinue

  return $null -ne $process -and $process.ProcessName -match '^claude'
}

try {
  $recognizer = New-Object System.Speech.Recognition.SpeechRecognitionEngine
} catch {
  $recognizer = New-Object System.Speech.Recognition.SpeechRecognitionEngine([System.Globalization.CultureInfo]'en-US')
}

try {
  $recognizer.SetInputToDefaultAudioDevice()
} catch {
  Write-Host 'No microphone found. Plug one in or turn it on in Windows Settings > Privacy > Microphone, then run this again.' -ForegroundColor Red
  exit 1
}

# The word itself, and ordinary dictation alongside it so other speech is
# heard as other words instead of being forced into the trigger word.
$command = New-Object System.Speech.Recognition.Grammar((New-Object System.Speech.Recognition.GrammarBuilder($Word)))
$command.Name = 'whip'
$command.Priority = 10
$recognizer.LoadGrammar($command)

try {
  $recognizer.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
} catch {
  # Some Windows languages have no dictation; the word alone still works.
}

$pattern = '^\s*' + [regex]::Escape($Word) + '[\s.,!?]*$'

Write-Host "Listening for `"$Word`". Click into Claude's message box, then just say it. Ctrl+C to stop." -ForegroundColor Cyan

while ($true) {
  $heard = $recognizer.Recognize([TimeSpan]::FromSeconds(30))

  if ($null -eq $heard -or $heard.Text -notmatch $pattern -or $heard.Confidence -lt $MinConfidence) {
    continue
  }

  if (Test-ClaudeInFront) {
    [System.Windows.Forms.SendKeys]::SendWait("${Word}{ENTER}")
    Write-Host ("CRACK! Sent `"{0}`" to Claude ({1:P0} sure)" -f $Word, $heard.Confidence) -ForegroundColor Green
  } else {
    Write-Host "Heard `"$Word`", but Claude isn't the window in front, so nothing was sent." -ForegroundColor DarkGray
  }
}
