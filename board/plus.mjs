// Small helpers for the desktop app: Windows notifications and picking a part of the screen.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes} from 'node:crypto';
const NOTE=`Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$n=New-Object System.Windows.Forms.NotifyIcon
$n.Icon=if(Test-Path $env:TN_ICON){New-Object System.Drawing.Icon $env:TN_ICON}else{[System.Drawing.SystemIcons]::Information}
$n.Text='Orbitry';$n.Visible=$true;$n.ShowBalloonTip(8000,$env:TN_TITLE,$env:TN_TEXT,'None');Start-Sleep 9;$n.Dispose()`;
// Waits for a new picture on the clipboard, which is where the Windows snipping bar puts it.
const SNIP=`Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type -Name C -Namespace T -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();'
$was=[T.C]::GetClipboardSequenceNumber();Start-Process 'ms-screenclip:'
for($i=0;$i -lt 240;$i++){Start-Sleep -Milliseconds 250
if([T.C]::GetClipboardSequenceNumber() -ne $was){$was=[T.C]::GetClipboardSequenceNumber();try{$p=[System.Windows.Forms.Clipboard]::GetImage()}catch{$p=$null};if($p){$p.Save($env:TN_FILE,[System.Drawing.Imaging.ImageFormat]::Png);exit 0}}}
exit 1`;
export function createPlus({spawn,env,icon}){
  let snipping=null;
  const ps=(script,extra)=>spawn('powershell.exe',['-NoProfile','-NonInteractive','-STA','-ExecutionPolicy','Bypass','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{env:{...env(),...extra},windowsHide:true,stdio:'ignore'});
  const line=(v,n)=>String(v||'').replace(/[\p{Cc}]+/gu,' ').trim().slice(0,n);
  return {
    async handle(b){
      if(b.action==='notify'){const text=line(b.text,200);if(!text)return {error:'Nothing to say.'};ps(NOTE,{TN_ICON:icon,TN_TITLE:line(b.title,60)||'Orbitry',TN_TEXT:text}).on('error',()=>{});return {ok:true}}
      if(b.action==='snip'){
        if(snipping)return {error:'Already waiting for a snip.'};
        const file=path.join(os.tmpdir(),'orbitry-snip-'+randomBytes(6).toString('hex')+'.png');
        try{
          await new Promise((ok,no)=>{const p=snipping=ps(SNIP,{TN_FILE:file});p.on('error',no);p.on('close',ok)});
          if(!fs.existsSync(file))return {none:true};
          return {src:'data:image/png;base64,'+fs.readFileSync(file).toString('base64')};
        }catch{return {error:'Could not start the snip.'}}finally{snipping=null;fs.rmSync(file,{force:true})}
      }
      return {error:'Unknown action.'};
    }
  };
}
