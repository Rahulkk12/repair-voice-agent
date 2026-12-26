param([Parameter(Mandatory=$true)][string]$TextFile,[Parameter(Mandatory=$true)][string]$OutputFile)
Add-Type -AssemblyName System.Speech
$speech = New-Object System.Speech.Synthesis.SpeechSynthesizer
$speech.Rate = 1
$speech.SetOutputToWaveFile($OutputFile)
$speech.Speak([System.IO.File]::ReadAllText($TextFile))
$speech.Dispose()
