$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path -Parent $PSScriptRoot
$groups = [ordered]@{
    '.' = 'LICENSE かんたん接続ガイド.txt NuGet.Config Build-ListenerDesktopOverlay.ps1 Start-ListenerDesktopOverlay.cmd Start-ListenerCharactersAll.cmd'
    'prototypes/listener-desktop-overlay' = 'app.manifest ListenerDesktopOverlay.csproj ListenerQr.cs ListenerShareWindow.cs OwnedServiceJob.cs ParticipationControl.cs Program.cs SetupPage.cs TaskbarLayout.cs'
    'prototypes/listener-character' = 'animals.js appearance.js characters.js emoji-utils.js illustrated-animals.js index.html listener-ui.js preferences.js style.css'
    'prototypes/listener-character/assets' = 'capybara-awake-v1.png illustrated-animals-front-v2.png illustrated-animals-side-step2-v1.png illustrated-animals-side-v1.png illustrated-animals-sleep-v1.png illustrated-animals-v1.png illustrated-cat-black-v1.png illustrated-cat-calico-v1.png illustrated-dog-shiba-brown-v1.png illustrated-dog-shiba-white-v1.png illustrated-hamster-white-v1.png illustrated-penguin-chick-v1.png illustrated-penguin-rockhopper-v1.png'
    'prototypes/listener-gateway' = 'admin.html connection-log.cjs fixed-site-core.mjs fixed-site-schema.sql fixed-tunnel.cjs gateway.js model.cjs overlay.css overlay.html overlay.js panel.css panel.html rig.js server.cjs settings.cjs stamp-art.js stamp-display.css stamp-display.js stamp-panel.js stamp-ui.css stamps.cjs unified-service.cjs world.cjs'
    'tests' = 'listener-settings-check.cjs listener-stamps-check.cjs listener-gateway-check.cjs listener-release-browser-check.cjs listener-unified-service-check.cjs listener-fixed-site-check.cjs listener-fixed-helper-check.cjs listener-public-check.cjs'
    'tests/ListenerControlChecks' = 'ListenerControlChecks.csproj Program.cs ReadQr.cs'
    'tools' = 'New-ListenerSource.ps1 New-ListenerSite.ps1'
    'tools/listener-site' = 'README.md owner.mjs'
}
$output = Join-Path $root 'data/listener-release'
[IO.Directory]::CreateDirectory($output) | Out-Null
$name = 'Listener-source-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff')
$stage = Join-Path $output $name
New-Item -ItemType Directory -Path $stage | Out-Null
foreach ($group in $groups.Keys) {
    $target = Join-Path $stage $group
    [IO.Directory]::CreateDirectory($target) | Out-Null
    foreach ($file in $groups[$group].Split(' ')) {
        $source = Get-Item -LiteralPath (Join-Path (Join-Path $root $group) $file)
        if ($source.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Unexpected link: $file" }
        Copy-Item -LiteralPath $source.FullName -Destination $target
    }
}
$readme = Join-Path $root 'tools/Listener-README.md'
if (!(Test-Path -LiteralPath $readme)) { $readme = Join-Path $root 'README.md' }
Copy-Item -LiteralPath $readme -Destination (Join-Path $stage 'README.md')
$guide=Join-Path $root 'tools/別添・接続テスト.md'
if (!(Test-Path -LiteralPath $guide)) { $guide=Join-Path $root '別添・接続テスト.md' }
Copy-Item -LiteralPath $guide -Destination $stage
& (Join-Path $PSScriptRoot 'New-ListenerSite.ps1') -SourceRoot $stage
[IO.File]::WriteAllLines((Join-Path $stage '.gitignore'), @('/data/','**/bin/','**/obj/','/.packages/','/.dotnet-home/','.env*','*.key','*.user','*.pfx','*.p12','node_modules/'))
Add-Type -AssemblyName System.IO.Compression
$archive=[IO.Compression.ZipFile]::Open("$stage.zip",[IO.Compression.ZipArchiveMode]::Create)
try {
    foreach($file in [IO.Directory]::GetFiles($stage,'*',[IO.SearchOption]::AllDirectories)){
        $entry=$file.Substring($stage.Length+1).Replace('\','/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file,$entry)|Out-Null
    }
} finally { $archive.Dispose() }
Write-Output "$stage.zip"
