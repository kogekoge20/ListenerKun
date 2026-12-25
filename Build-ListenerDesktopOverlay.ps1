$ErrorActionPreference='Stop'
$taskRoot=$PSScriptRoot
$env:DOTNET_CLI_HOME=Join-Path $taskRoot '.dotnet-home'
$env:NUGET_PACKAGES=Join-Path $taskRoot '.packages'
$env:DOTNET_CLI_TELEMETRY_OPTOUT='1'
dotnet build (Join-Path $taskRoot 'prototypes/listener-desktop-overlay/ListenerDesktopOverlay.csproj') -c Release --configfile (Join-Path $taskRoot 'NuGet.Config') --nologo
if($LASTEXITCODE -ne 0){throw 'Desktop overlay build failed.'}
