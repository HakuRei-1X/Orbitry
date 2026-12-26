$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force PrivateSetup | Out-Null
# Package separately so a running desktop never locks the build output.
# Static CRT: a clean Windows has no VC++ Redistributable (vcruntime140.dll).
$ver=([regex]'AssemblyVersion\("([\d.]+)"\)').Match([IO.File]::ReadAllText("$PWD\AgentBoard.cs")).Groups[1].Value
if(!$ver){throw 'App version not found in AgentBoard.cs'}
if((Get-Content -Raw board\version.json | ConvertFrom-Json).version+'.0' -ne $ver){throw 'board\version.json and AgentBoard.cs have different versions'}
$env:RUSTFLAGS="-C target-feature=+crt-static"
# Keep this PC's folder names out of the program.
$cargo=if($env:CARGO_HOME){$env:CARGO_HOME}else{"$HOME\.cargo"}
if("$cargo$PWD" -notmatch ' '){$env:RUSTFLAGS+=" --remap-path-prefix=$cargo=cargo --remap-path-prefix=$PWD=orbitry"}
# Version info so Task Manager and file properties show "Orbitry Core" instead of a bare file name.
$rc=Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Recurse -Filter rc.exe -ErrorAction SilentlyContinue | ? FullName -match '\\x64\\' | Sort-Object FullName | Select-Object -Last 1
if($rc){
 $res="$PWD\PrivateSetup\orbitry-core-$ver.res"
 if(!(Test-Path $res)){
  $v=$ver.Replace('.',',')
@"
1 VERSIONINFO FILEVERSION $v PRODUCTVERSION $v FILEOS 0x40004 FILETYPE 1
BEGIN BLOCK "StringFileInfo" BEGIN BLOCK "040904B0" BEGIN
VALUE "CompanyName", "Orbitry"
VALUE "FileDescription", "Orbitry Core"
VALUE "FileVersion", "$ver"
VALUE "OriginalFilename", "orbitry-core.exe"
VALUE "ProductName", "Orbitry"
VALUE "ProductVersion", "$ver"
END END BLOCK "VarFileInfo" BEGIN VALUE "Translation", 0x409, 1200 END END
"@ | Set-Content -Encoding ascii "$PWD\PrivateSetup\orbitry-core.rc"
  & $rc.FullName /nologo /fo $res "$PWD\PrivateSetup\orbitry-core.rc"
  if($LASTEXITCODE){throw 'Version resource failed'}
 }
 $env:RUSTFLAGS+=" -C link-arg=$res"
}else{Write-Warning 'rc.exe not found: orbitry-core.exe ships without version info'}
& cargo build --release --locked --manifest-path core\Cargo.toml --target-dir PrivateSetup\cargo-target --bin orbitry-core
if($LASTEXITCODE){throw "Installer core compile failed"}
& cargo build --release --locked --manifest-path scene\Cargo.toml --target-dir PrivateSetup\scene-target
if($LASTEXITCODE){throw "Wallpaper layer compile failed"}
$base=Join-Path $PWD ("PrivateSetup\"+(Get-Date -Format yyyyMMdd-HHmmss))
$d="$base\app"
New-Item -ItemType Directory -Path "$d\board\icon","$d\orbitry-sync" | Out-Null
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /platform:x64 /r:System.Web.Extensions.dll /r:WPF\UIAutomationClient.dll /r:WPF\UIAutomationTypes.dll /r:WPF\WindowsBase.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:Microsoft.Web.WebView2.WinForms.dll /r:Microsoft.Web.WebView2.Core.dll /win32icon:board\icon\orbitry.ico "/out:$d\Orbitry.exe" AgentBoard.cs Notice.cs Quiet.cs PageView.cs Wallpaper.cs Workshop.cs FrameSurface.cs SceneWindow.cs ComputerControl.cs PopOut.cs
if($LASTEXITCODE){throw "Desktop compile failed"}
Copy-Item Microsoft.Web.WebView2.Core.dll,Microsoft.Web.WebView2.WinForms.dll,WebView2Loader.dll $d
Copy-Item PrivateSetup\scene-target\release\orbitry_scene.dll "$d\orbitry-scene.dll"
$node=(Get-Command node.exe).Source
Copy-Item $node $d
# Some Node installs come without their LICENSE, so look next to every node.exe on PATH.
$nodeCandidates=@((Get-Command node.exe).Source)
$w=where.exe node 2>$null; if($w){$nodeCandidates+=$w}
$nodeLic=$null
foreach($n in ($nodeCandidates|Sort-Object -Unique)){
  $c=Join-Path (Split-Path $n) 'LICENSE'
  if((Test-Path $c) -and -not (Get-Item $c).PSIsContainer){$nodeLic=$c;break}
}
if($nodeLic){Copy-Item $nodeLic "$d\Node-LICENSE.txt"}else{throw 'No Node LICENSE found next to any node.exe. Orbitry ships Node, so its license must be included.'}
Copy-Item LICENSE,NOTICE,THIRD-PARTY-NOTICES.txt $d
$runtime = 'shellwords.mjs setup.mjs welcome.js welcome.css run.mjs usage-history.mjs trim.mjs plus.mjs plus.js draw.js daily.js go.js daily.css desk.mjs work.mjs mcp.mjs mcp-bridge.mjs pc.mjs kids.mjs work.js work.css pop.html media.js plus.css care.mjs care.js project.mjs project.js pages.js flow.js lab.js lab.css lab.mjs studio.mjs studio-desk.mjs studio.js studio.css blender.py bigsafe.mjs site.mjs hunt.mjs nda.mjs think.mjs subs.mjs whatsnew.json versions.mjs versions.js versions.css github.mjs version.json connect.js connect.mjs ai.css ai.js archive.js display.css display.js asks.css asks.js carousel.js chat-log.mjs learn.mjs recall.mjs harness.mjs harness-guard.mjs private.mjs private-hook.mjs allow.mjs jobs.mjs opencode.mjs checkpoints.mjs core.mjs crossagent.mjs extras.mjs fun.css fun.js fun.mjs gpu.mjs helpers.css helpers.js index.html library.css library.js menus.css menus.js profiles.js library.mjs local-agent.mjs local-chat.mjs local-history.mjs localproxy.mjs mobile.html model-tools.mjs parallel.mjs pc-glow.ps1 pc-helper.ps1 pc-mcp.mjs picker.css picker.js providers.mjs runtime.mjs server.mjs spelling.js spelling.mjs surface.css surface.js tabs.css tabs.js orbitry-tools.mjs team-dialog.css team-dialog.js team-view.css team-view.js team.mjs tool-loop.mjs browse.css browse.js profile.css fonts.css guide.js guide.css vault.mjs names.mjs' -split ' '
New-Item -ItemType Directory -Force -Path "$d\board\skills" | Out-Null
Copy-Item -Recurse -LiteralPath "board\skills\ask-user" -Destination "$d\board\skills\ask-user"
Copy-Item -Recurse -LiteralPath "board\skills\code-commenting" -Destination "$d\board\skills\code-commenting"
Copy-Item -Recurse -LiteralPath "board\canvas" -Destination "$d\board\canvas"
Copy-Item -Recurse -LiteralPath "board\fonts" -Destination "$d\board\fonts"
foreach ($name in $runtime) { Copy-Item -LiteralPath "board\$name" -Destination "$d\board" }
New-Item -ItemType Directory -Path "$d\core\target\release" | Out-Null
Copy-Item -LiteralPath 'PrivateSetup\cargo-target\release\orbitry-core.exe' -Destination "$d\core\target\release"
Copy-Item board\icon\orbitry.ico,board\icon\orbitry.png,board\icon\orbitry.svg "$d\board\icon"
Copy-Item orbitry-sync\sync.mjs "$d\orbitry-sync"
'Orbitry desktop for Windows x64. Launch Orbitry.exe. Requires Microsoft Edge WebView2 Runtime. Node.js is included. For Qwen or DeepSeek open Local models and enter the address of your local OpenAI-compatible server, then press Connect. Models and model servers are separate. Codex and Claude Code require their respective CLIs on PATH and your own sign-in. Wallpaper Engine and ffmpeg are optional. Install Wallpaper Engine separately through Steam, start it, then open your profile menu > Wallpaper, choose a live wallpaper and press Refresh. Phone access is disabled. To uninstall use Settings > Apps > Installed apps > Orbitry > Uninstall, or run Uninstall.exe in this folder; you can keep or delete your chats and settings. Downloaded local models are kept.' | Set-Content "$d\README.txt"
function SetupInfo($title,$file){
 "[assembly:System.Reflection.AssemblyTitle(""$title"")][assembly:System.Reflection.AssemblyProduct(""Orbitry"")][assembly:System.Reflection.AssemblyCompany(""Orbitry"")][assembly:System.Reflection.AssemblyVersion(""$ver"")][assembly:System.Reflection.AssemblyFileVersion(""$ver"")]" | Set-Content -Encoding utf8 $file
}
SetupInfo 'Orbitry Uninstall' "$base\UninstallInfo.cs"
SetupInfo 'Orbitry Setup' "$base\SetupInfo.cs"
# Same source without the payload: the uninstaller that Installed apps runs.
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /r:Microsoft.CSharp.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /win32icon:board\icon\orbitry.ico "/out:$d\Uninstall.exe" OrbitrySetup.cs Notice.cs "$base\UninstallInfo.cs"
if($LASTEXITCODE){throw "Uninstaller compile failed"}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($d,"$base\payload.zip")
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /r:Microsoft.CSharp.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /win32icon:board\icon\orbitry.ico "/resource:$base\payload.zip,payload.zip" "/out:$base\OrbitrySetup.exe" OrbitrySetup.cs Notice.cs "$base\SetupInfo.cs"
if($LASTEXITCODE){throw "Setup compile failed"}
$p=Start-Process -FilePath "$base\OrbitrySetup.exe" -ArgumentList '--verify' -WindowStyle Hidden -PassThru -Wait
if($p.ExitCode){throw "Extraction failed"}
Get-ChildItem $d -File -Recurse | ForEach-Object {if((Get-FileHash $_.FullName).Hash -ne (Get-FileHash ($_.FullName.Replace($d,"$base\Verify"))).Hash){throw "Hash mismatch"}}
$base
