# Builds TrailLedger and installs it on the Android phone plugged in over USB,
# then starts the dev server the app loads its code from.
#
#   powershell -ExecutionPolicy Bypass -File scripts\android.ps1
#
# Expects Java 17 and the Android SDK in their per-user locations (see README).
# Uses CMake 3.31.6: the ninja in older CMake can't handle the long paths some
# native libraries create under this folder.

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent

if (-not $env:JAVA_HOME) {
  $jdk = Get-ChildItem "$env:LOCALAPPDATA\Programs\jdk17" -Directory -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $jdk) { throw 'Java 17 not found. Set JAVA_HOME to a JDK 17.' }
  $env:JAVA_HOME = $jdk.FullName
}
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"

$cmake = "$env:ANDROID_HOME\cmake\3.31.6"
if (-not (Test-Path $cmake)) { throw "CMake 3.31.6 not found in $cmake. Install it: android sdk install cmake/3.31.6" }

# The android folder is generated (git-ignored); create it if it's missing.
if (-not (Test-Path "$root\android\gradlew.bat")) {
  Push-Location $root
  npx expo prebuild --platform android --no-install
  Pop-Location
}
$esc = { param($p) $p -replace '\\', '\\' }
Set-Content "$root\android\local.properties" -Encoding ascii -Value @(
  "sdk.dir=$(& $esc $env:ANDROID_HOME)",
  "cmake.dir=$(& $esc $cmake)"
)

$devices = adb devices | Select-String "`tdevice$"
if (-not $devices) { throw 'No phone found. Plug it in with USB debugging on and tap Allow on the phone.' }

Push-Location $root
try { npx expo run:android } finally { Pop-Location }
