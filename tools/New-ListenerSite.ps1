param([Parameter(Mandatory=$true)][string]$SourceRoot)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root=(Resolve-Path -LiteralPath $SourceRoot).Path
$out=Join-Path $root 'Listener-Site.zip'
$stage=Join-Path $root ('site-stage-'+[guid]::NewGuid().ToString('N'))
$g=Join-Path $root 'prototypes/listener-gateway'
$c=Join-Path $root 'prototypes/listener-character'
foreach($dir in 'app/api/[...path]','app/bridge/[action]','lib','public/assets','db'){
    [IO.Directory]::CreateDirectory((Join-Path $stage $dir))|Out-Null
}
function Write-SiteText([string]$name,[string]$text) {
    [IO.File]::WriteAllText((Join-Path $stage $name),$text,[Text.UTF8Encoding]::new($false))
}
Copy-Item -LiteralPath "$root/LICENSE" -Destination $stage
Copy-Item -LiteralPath "$PSScriptRoot/listener-site/README.md" -Destination $stage
Copy-Item -LiteralPath "$PSScriptRoot/listener-site/owner.mjs" -Destination "$stage/lib"
Copy-Item -LiteralPath "$g/fixed-site-core.mjs" -Destination "$stage/lib/listener-bridge.mjs"
foreach($f in 'gateway.js','panel.css','stamp-panel.js','stamp-art.js','stamp-ui.css'){Copy-Item -LiteralPath "$g/$f" -Destination "$stage/public"}
foreach($f in 'style.css','appearance.js','animals.js','emoji-utils.js','preferences.js','illustrated-animals.js'){Copy-Item -LiteralPath "$c/$f" -Destination "$stage/public"}
# The release source contains only allowlisted stock illustrations.
foreach($f in (Get-ChildItem -LiteralPath "$c/assets" -Filter '*.png' -File)){
    if($f.Name -match '^(capybara-awake-v1|illustrated-(animals-(front-v2|side-step2-v1|side-v1|sleep-v1|v1)|(cat-black|cat-calico|dog-shiba-brown|dog-shiba-white|hamster-white|penguin-rockhopper|penguin-chick)-v1))\.png$'){
        Copy-Item -LiteralPath $f.FullName -Destination "$stage/public/assets"
    }
}
$html=[IO.File]::ReadAllText("$g/panel.html").Replace(' · ローカル試作','')
$html=$html.Replace('このPC内だけの連動試作です。参加すると共通表示に登場し、操作を反映します。外部公開はまだ行っていません。','配信者が受付を開いている間だけ参加できます。')
Write-SiteText 'lib/panel-html.ts' ('export const panelHtml = '+(ConvertTo-Json -InputObject $html -Compress)+';')
Write-SiteText 'app/route.ts' @'
import {panelHtml} from '../lib/panel-html';
export const dynamic='force-dynamic';
export function GET(){
 return new Response(panelHtml,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; media-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"}});
}
'@
Write-SiteText 'app/api/[...path]/route.ts' @'
import {env} from 'cloudflare:workers';
import {createListenerBridge} from '../../../lib/listener-bridge.mjs';
export const dynamic='force-dynamic';
function handle(request:Request){return createListenerBridge({db:env.DB,token:null})(request);}
export const GET=handle;
export const POST=handle;
'@
Write-SiteText 'app/bridge/[action]/route.ts' @'
import {env} from 'cloudflare:workers';
import {owner} from '../../../lib/owner.mjs';
export const dynamic='force-dynamic';
export function POST(request:Request){return owner(request,env.DB,(env as any).LISTENER_KEY_SHA256);}
'@
Write-SiteText 'db/schema.ts' @'
import {sqliteTable,text,integer} from 'drizzle-orm/sqlite-core';
export const listenerBridge=sqliteTable('listener_bridge',{
 slot:text('slot').primaryKey().notNull(),origin:text('origin').notNull(),lease:text('lease').notNull(),
 until:integer('lease_until').notNull(),end:integer('end_at').notNull()
});
'@
$archive=[IO.Compression.ZipFile]::Open($out,[IO.Compression.ZipArchiveMode]::Create)
try {
    foreach($file in [IO.Directory]::GetFiles($stage,'*',[IO.SearchOption]::AllDirectories)){
        $name=$file.Substring($stage.Length+1).Replace('\','/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file,$name)|Out-Null
    }
} finally { $archive.Dispose() }
foreach($file in [IO.Directory]::GetFiles($stage,'*',[IO.SearchOption]::AllDirectories)){[IO.File]::Delete($file)}
foreach($dir in ([IO.Directory]::GetDirectories($stage,'*',[IO.SearchOption]::AllDirectories)|Sort-Object Length -Descending)){[IO.Directory]::Delete($dir)}
[IO.Directory]::Delete($stage)
