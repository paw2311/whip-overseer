# whip-voice: clap your hands or say "faster", and it is sent to Claude, so the
# robot cracks the whip.
#
# Listens on the default microphone (WhipEar.cs: Windows' own speech
# recognition for the word, a clap detector for claps). When it hears either,
# and the Claude app is the window in front, it types the word into Claude's
# message box and presses Enter. In any other window it does nothing, and a
# clap right after you typed or moved the mouse is ignored, so typing never
# sets it off. Nothing leaves the computer. Stop it with Ctrl+C or by closing
# the window.
#
# Runs in Windows PowerShell 5.1, which every Windows has. Paste into it:
#
#   & ([scriptblock]::Create((irm https://raw.githubusercontent.com/paw2311/whip-overseer/main/voice/whip-voice.ps1)))
#
# Or download this folder and run, with any of the options below:
#
#   powershell -ExecutionPolicy Bypass -File whip-voice.ps1 -Claps 2

param(
  # The word that is said and sent.
  [string]$Word = 'faster',
  # How sure speech recognition must be, 0 to 1. Raise it if background talk
  # sends the word by mistake; lower it if it misses you.
  [double]$MinConfidence = 0.6,
  # 1: one clap sends it; 2: two quick claps do, for a noisy room.
  [ValidateSet(1, 2)][int]$Claps = 1,
  # How loud a clap must be, 0 to 1. Lower it (0.15) if claps are missed;
  # raise it (0.5) if bangs and knocks set it off.
  [double]$ClapLevel = 0.3,
  [switch]$NoClaps,
  [switch]$NoVoice
)

$ErrorActionPreference = 'Stop'

if ($PSVersionTable.PSEdition -eq 'Core') {
  Write-Host 'Please run this in Windows PowerShell, not PowerShell 7.' -ForegroundColor Yellow
  return
}

Add-Type -AssemblyName System.Windows.Forms

# Compiled once per PowerShell window; after an update, open a new window.
if (-not ('WhipEar' -as [type])) {
  $local = if ($PSScriptRoot) { Join-Path $PSScriptRoot 'WhipEar.cs' }
  $source = if ($local -and (Test-Path $local)) {
    Get-Content -Raw $local
  } else {
    Invoke-RestMethod 'https://raw.githubusercontent.com/paw2311/whip-overseer/main/voice/WhipEar.cs'
  }
  Add-Type -TypeDefinition $source -ReferencedAssemblies System.Speech
}

[WhipEar]::ClapsNeeded = $Claps
[WhipEar]::ClapLevel = $ClapLevel
$listening = @()

if (-not $NoVoice) {
  $problem = [WhipEar]::StartSpeech($Word, $MinConfidence)
  if ($problem) { Write-Host $problem -ForegroundColor Yellow } else { $listening += "say `"$Word`"" }
}

if (-not $NoClaps) {
  $problem = [WhipEar]::StartClaps()
  if ($problem) {
    Write-Host $problem -ForegroundColor Yellow
  } else {
    $listening += $(if ($Claps -eq 2) { 'clap twice' } else { 'clap' })
  }
}

if ($listening.Count -eq 0) {
  Write-Host 'Nothing to listen with. Check that a microphone is plugged in and allowed in Windows Settings > Privacy > Microphone.' -ForegroundColor Red
  [WhipEar]::Stop()
  return
}

Write-Host ("Listening. In Claude, {0}. Ctrl+C to stop." -f ($listening -join ' or ')) -ForegroundColor Cyan

try {
  while ($true) {
    $heard = [WhipEar]::Next()

    if ($null -eq $heard) {
      Start-Sleep -Milliseconds 40
      continue
    }

    $kind, $level = $heard -split ' '
    $what = if ($kind -eq 'clap') { "a clap (level $level)" } else { "`"$Word`" ($level sure)" }

    if ($kind -eq 'clap' -and [WhipEar]::IdleMs() -lt 1200) {
      Write-Host "Heard $what, but you were typing, so nothing was sent." -ForegroundColor DarkGray
    } elseif ([WhipEar]::ClaudeInFront()) {
      [System.Windows.Forms.SendKeys]::SendWait("${Word}{ENTER}")
      Write-Host "CRACK! Heard $what and sent `"$Word`" to Claude." -ForegroundColor Green
    } else {
      Write-Host "Heard $what, but Claude isn't the window in front, so nothing was sent." -ForegroundColor DarkGray
    }
  }
} finally {
  [WhipEar]::Stop()
}
