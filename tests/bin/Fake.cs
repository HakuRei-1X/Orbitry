using System;using System.Diagnostics;using System.IO;using System.Reflection;
class P{static int Main(){
 var cl=Environment.CommandLine;int i;
 if(cl.StartsWith("\"")){i=cl.IndexOf('"',1)+1;}else{i=cl.IndexOf(' ');if(i<0)i=cl.Length;}
 var exe=Assembly.GetExecutingAssembly().Location;
 var who=Path.GetFileName(exe).Contains("codex")?"codex":"claude";
 var psi=new ProcessStartInfo(Environment.GetEnvironmentVariable("FAKE_NODE")??"node.exe","\""+Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(exe)),"fake.mjs")+"\" "+who+" "+cl.Substring(i));
 psi.UseShellExecute=false;var p=Process.Start(psi);p.WaitForExit();return p.ExitCode;}}
