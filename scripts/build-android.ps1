param(
  [switch]$Release
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# JDK: usa JAVA_HOME si existe, si no busca el JDK 21 local instalado por Lucerna.
function Test-Jdk([string]$path) {
  if (-not $path) { return $false }
  $java = Join-Path $path 'bin\java.exe'
  return (Test-Path $java)
}

if (-not (Test-Jdk $env:JAVA_HOME)) {
  $candidates = @()
  $localJdk = Join-Path $env:LOCALAPPDATA 'jdk21'
  if (Test-Path $localJdk) {
    $candidates += Get-ChildItem $localJdk -Directory | ForEach-Object { $_.FullName }
  }
  $studioJbr = 'C:\Program Files\Android\Android Studio\jbr'
  if (Test-Jdk $studioJbr) { $candidates += $studioJbr }
  $found = $candidates | Where-Object { Test-Jdk $_ } | Select-Object -First 1
  if (-not $found) {
    throw 'No se encontro un JDK. Instala JDK 21 o define JAVA_HOME.'
  }
  $env:JAVA_HOME = $found
}

if (-not $env:ANDROID_HOME) {
  $sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
  if (Test-Path $sdk) { $env:ANDROID_HOME = $sdk }
}
if ($env:ANDROID_HOME) {
  $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
}

Write-Host "JAVA_HOME    = $env:JAVA_HOME"
Write-Host "ANDROID_HOME = $env:ANDROID_HOME"

npm run android:sync
if ($LASTEXITCODE -ne 0) { throw 'Fallo la sincronizacion web a Android.' }

Push-Location android
try {
  if ($Release) {
    .\gradlew.bat assembleRelease
  } else {
    .\gradlew.bat assembleDebug
  }
  $code = $LASTEXITCODE
} finally {
  Pop-Location
}
if ($code -ne 0) { throw "Gradle termino con codigo $code." }

$apk = if ($Release) {
  'android\app\build\outputs\apk\release\app-release-unsigned.apk'
} else {
  'android\app\build\outputs\apk\debug\app-debug.apk'
}
Write-Host "APK generado: $apk" -ForegroundColor Green
