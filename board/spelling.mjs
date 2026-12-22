import {core} from './core.mjs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

// Ask the local Windows dictionary about one word. No draft or command-line user data.
const script = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName PresentationFramework
$box = New-Object System.Windows.Controls.TextBox
$box.Language = [Windows.Markup.XmlLanguage]::GetLanguage('en-US')
$box.SpellCheck.IsEnabled = $true
while ($null -ne ($word = [Console]::ReadLine())) {
  $box.Text = $word
  $issue = $box.GetSpellingError(0)
  $list = @($issue.Suggestions | Where-Object { $_ } | Select-Object -First 5)
  [Console]::WriteLine((ConvertTo-Json -Compress -InputObject @{misspelled=($null -ne $issue);suggestions=$list}))
}
`;

// Reuse the dictionary for successive corrections, then release it when idle.
let worker;
function start() {
  const proc=spawn('powershell.exe',['-NoProfile','-NonInteractive','-STA','-Command',script],
    {windowsHide:true,stdio:['pipe','pipe','ignore']});
  const queue=[];
  let timer;
  function stop(){
    if(worker!==api)return;
    worker=null;
    clearTimeout(timer);
    proc.kill();
    for(const resolve of queue)resolve(null);
  }
  const api=word=>new Promise(resolve=>{
    if(queue.length>=8)return resolve(null);
    clearTimeout(timer);
    timer=setTimeout(stop,6000);
    queue.push(resolve);
    proc.stdin.write(word+'\n');
  });
  proc.on('error',stop);proc.on('exit',stop);proc.stdin.on('error',stop);
  createInterface({input:proc.stdout}).on('line',line=>{
    if(worker!==api)return;
    try{const result=JSON.parse(line);queue.shift()?.(result)}catch{stop();return}
    if(!queue.length){clearTimeout(timer);timer=setTimeout(stop,45000).unref()}
  });
  return api;
}
export function spelling(word) {
  if(typeof word!=='string'||!/^[a-zA-Z][a-zA-Z'’]{1,47}$/.test(word))return null;
  return core('/spelling',{word}).then(r=>r ? r.body : (worker??=start())(word));
}
