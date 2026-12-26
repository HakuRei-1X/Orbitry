using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

// One source, two programs: TandemSetup.exe (payload.zip embedded) installs or updates; Uninstall.exe (no payload,
// shipped inside the app folder) is what Settings > Apps > Installed apps runs.
// Flags: --silent (no prompts, no launch), --dir <folder> (install location), --uninstall [--delete-data], --verify (build check),
// --links <folder> (tests: shortcuts go there and Installed apps is left alone).
class Setup {
 const string Key=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Tandem", OldKey=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Orbitry";
 const string Manifest="install-files.txt";
 static string log;
 static bool silent;
 static void Record(string message) {
  try { File.AppendAllText(log, DateTime.Now.ToString("s")+" "+message+Environment.NewLine); }
  catch { /* Diagnostics must never block setup. */ }
 }
 // The last button is the main one: Enter and a silent run take it. Escape and the close button take the first one.
 static string Ask(string message,params string[] buttons) {
  if(silent) return buttons[buttons.Length-1];
  return buttons[Notice.Choose(null,"Tandem Setup",message,buttons,buttons.Length-1,0,buttons.Length-1)];
 }
 [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
 static string Arg(string[] args,string name){ int i=Array.IndexOf(args,name); return i>=0&&i+1<args.Length?args[i+1]:null; }
 static string Norm(string p){ return Path.GetFullPath(p).TrimEnd('\\')+"\\"; }

 // Shortcuts are made through Windows itself (IShellLink), because some PCs block Windows Script Host.
 // Replace links to this install, the previous registered Tandem, or a missing program.
 [ComImport,Guid("00021401-0000-0000-C000-000000000046")] class LinkObject {}
 [ComImport,InterfaceType(ComInterfaceType.InterfaceIsIUnknown),Guid("000214F9-0000-0000-C000-000000000046")] interface IShellLinkW {
  void GetPath([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder file,int max,IntPtr data,uint flags);
  void GetIDList(out IntPtr id); void SetIDList(IntPtr id);
  void GetDescription([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder name,int max); void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
  void GetWorkingDirectory([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder dir,int max); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
  void GetArguments([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder args,int max); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
  void GetHotkey(out short key); void SetHotkey(short key); void GetShowCmd(out int show); void SetShowCmd(int show);
  void GetIconLocation([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder icon,int max,out int index); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string icon,int index);
  void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path,uint reserved); void Resolve(IntPtr window,uint flags); void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
 }
 static string TargetOf(string link){
  var o=new LinkObject(); try { ((IPersistFile)o).Load(link,0); var s=new StringBuilder(1024); ((IShellLinkW)o).GetPath(s,s.Capacity,IntPtr.Zero,4); return s.ToString(); } finally { Marshal.FinalReleaseComObject(o); }
 }
 static bool Ours(string link,string dir){
  try { return File.Exists(link)&&Norm(Real(Path.GetDirectoryName(TargetOf(link)))).Equals(Norm(Real(dir)),StringComparison.OrdinalIgnoreCase); } catch { return false; }
 }
 static bool Dead(string link){ try { string t=TargetOf(link); return (Path.GetFileName(t).Equals("Tandem.exe",StringComparison.OrdinalIgnoreCase)||Path.GetFileName(t).Equals("Orbitry.exe",StringComparison.OrdinalIgnoreCase))&&!File.Exists(t); } catch { return false; } }
 static bool Previous(string link,string previous){
  return previous!=null&&Ours(link,previous)&&Path.GetFileName(TargetOf(link)).Equals("Tandem.exe",StringComparison.OrdinalIgnoreCase);
 }
 static void Shortcut(string dir,string folder,string previous=null) {
  Directory.CreateDirectory(folder);
  string link=Path.Combine(folder,"Tandem.lnk"),exe=Path.Combine(dir,"Tandem.exe");
  if(File.Exists(link)&&!Ours(link,dir)&&!Dead(link)&&!Previous(link,previous)) throw new IOException("Kept existing shortcut "+link);
  var o=new LinkObject();
  try { var s=(IShellLinkW)o; s.SetPath(exe); s.SetWorkingDirectory(dir); s.SetIconLocation(exe,0); s.SetDescription("Tandem"); ((IPersistFile)o).Save(link,true); }
  finally { Marshal.FinalReleaseComObject(o); }
  if(!File.Exists(link)) throw new IOException("Windows did not keep the shortcut.");
  Record("Shortcut "+link);
 }
 static string linksIn; // Test installs put their shortcuts here instead.
 static string Place(string name,Environment.SpecialFolder real){ return Path.Combine(linksIn==null?Environment.GetFolderPath(real):Path.Combine(linksIn,name),"Tandem.lnk"); }
 // Orbitry shortcuts go only after their replacements are in place.
 static string OldName(string link){ return Path.Combine(Path.GetDirectoryName(link),"Orbitry.lnk"); }
 static string StartLink(){ return Place("Start",Environment.SpecialFolder.Programs); }
 static string DeskLink(){ return Place("Desktop",Environment.SpecialFolder.DesktopDirectory); }
 static string[] Links(){ return new[]{ StartLink(), DeskLink() }; }
 // One step failing must not take the others with it.
 static bool Try(string what,Action a){ try { a(); return true; } catch(Exception ex){ Record(what+" failed: "+ex.Message); return false; } }

 // Everything running from this folder. Its local model lives elsewhere, but closes with Tandem.exe (AgentBoard.StartBackend).
 // Never look for llama-server by name: it may belong to another copy of Tandem.
 // The folder can have a second name (a link such as D:\Tandem), so both sides are compared by where they really are.
 [System.Runtime.InteropServices.DllImport("kernel32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode,SetLastError=true)] static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string name,uint access,uint share,IntPtr security,uint how,uint flags,IntPtr like);
 [System.Runtime.InteropServices.DllImport("kernel32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode,SetLastError=true)] static extern uint GetFinalPathNameByHandle(Microsoft.Win32.SafeHandles.SafeFileHandle h,System.Text.StringBuilder to,uint size,uint flags);
 static string Real(string p){
  try { using(var h=CreateFile(p,0,7,IntPtr.Zero,3,0x02000000,IntPtr.Zero)){
   if(h.IsInvalid) return p; var b=new System.Text.StringBuilder(2048); uint n=GetFinalPathNameByHandle(h,b,2048,0); if(n==0||n>=2048) return p;
   string r=b.ToString(); return r.StartsWith(@"\\?\UNC\")?@"\\"+r.Substring(8):r.StartsWith(@"\\?\")?r.Substring(4):r; } } catch { return p; }
 }
 static Process[] Running(string dir){
  string self=Process.GetCurrentProcess().Id.ToString(), root=Norm(dir), real=Norm(Real(dir));
  return Process.GetProcesses().Where(p=>{
   try { if(p.Id.ToString()==self) return false; string f=p.MainModule.FileName;
    return f.StartsWith(root,StringComparison.OrdinalIgnoreCase)||Real(f).StartsWith(real,StringComparison.OrdinalIgnoreCase); }
   catch { return false; }
  }).ToArray();
 }
 static void Stop(Process[] list){
  foreach(var p in list){ try { p.Kill(); p.WaitForExit(5000); } catch {} }
  if(list.Length>0) System.Threading.Thread.Sleep(500);
 }
 static long SizeKb(string dir){ try { return new DirectoryInfo(dir).EnumerateFiles("*",SearchOption.AllDirectories).Sum(f=>f.Length)/1024; } catch { return 0; } }

 // Versions 1.5.0 through 1.6.2 shipped Orbitry filenames. Keep chats and settings.
 static readonly string[] OldFiles={ "Orbitry.exe",@"board\orbitry-tools.mjs",@"board\icon\orbitry.ico",@"board\icon\orbitry.png",@"board\icon\orbitry.svg",@"core\target\release\orbitry-core.exe","orbitry-scene.dll",@"orbitry-sync\sync.mjs" };
 static void RemoveOld(string dir){
  foreach(var f in OldFiles){ string p=Path.Combine(dir,f); if(File.Exists(p)) Try("Old file "+f,()=>File.Delete(p)); }
  string sync=Path.Combine(dir,"orbitry-sync"); if(Directory.Exists(sync)&&!Directory.EnumerateFileSystemEntries(sync).Any()) Try("Old folder",()=>Directory.Delete(sync));
 }
 // A pin on the taskbar keeps working: it now opens the new program.
 static void Pins(string dir,string previous){
  string at=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),@"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"), exe=Path.Combine(dir,"Tandem.exe");
  if(!Directory.Exists(at)) return;
  foreach(var l in Directory.GetFiles(at,"*.lnk")) if(Previous(l,previous)||(Ours(l,dir)&&Path.GetFileName(TargetOf(l)).Equals("Orbitry.exe",StringComparison.OrdinalIgnoreCase))) Try("Taskbar pin",()=>Point(l,dir,exe));
 }
 static void Point(string link,string dir,string exe){
  var o=new LinkObject(); try { ((IPersistFile)o).Load(link,2); var s=(IShellLinkW)o; s.SetPath(exe); s.SetWorkingDirectory(dir); s.SetDescription("Tandem"); s.SetIconLocation(exe,0); ((IPersistFile)o).Save(link,true); } finally { Marshal.FinalReleaseComObject(o); }
 }
 static bool Has(string dir){ return File.Exists(Path.Combine(dir,"Tandem.exe"))||File.Exists(Path.Combine(dir,"Orbitry.exe")); }
 static string Registered(string key){
  try { using(var r=Registry.CurrentUser.OpenSubKey(key)){ string d=r==null?null:r.GetValue("InstallLocation") as string; if(!string.IsNullOrEmpty(d)&&Path.IsPathRooted(d)&&Has(d)) return Path.GetFullPath(d).TrimEnd('\\'); } } catch {}
  return null;
 }
 // Orbitry can leave a pre-1.5 Tandem registration behind. Conversion removes the Orbitry key.
 static string Home(){
  string installed=Registered(OldKey)??Registered(Key);
  if(installed!=null) return installed;
  string programs=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs"),old=Path.Combine(programs,"Orbitry"),now=Path.Combine(programs,"Tandem");
  return Has(old)||(!Has(now)&&Directory.Exists(Path.Combine(old,@"board\chats")))?old:now;
 }
 static void DropOldKey(string dir){
  string d=Registered(OldKey);
  if(d==null||Norm(Real(d)).Equals(Norm(Real(dir)),StringComparison.OrdinalIgnoreCase)) Registry.CurrentUser.DeleteSubKeyTree(OldKey,false);
 }

 static void Register(string dir){
  string exe=Path.Combine(dir,"Tandem.exe");
  using(var k=Registry.CurrentUser.CreateSubKey(Key)){
   k.SetValue("DisplayName","Tandem");
   k.SetValue("DisplayIcon",exe+",0");
   k.SetValue("DisplayVersion",FileVersionInfo.GetVersionInfo(exe).FileVersion??"1.0");
   k.SetValue("Publisher","Tandem");
   k.SetValue("InstallLocation",dir);
   k.SetValue("InstallDate",DateTime.Now.ToString("yyyyMMdd"));
   k.SetValue("UninstallString","\""+Path.Combine(dir,"Uninstall.exe")+"\" --uninstall");
   k.SetValue("QuietUninstallString","\""+Path.Combine(dir,"Uninstall.exe")+"\" --uninstall --silent");
   k.SetValue("EstimatedSize",(int)Math.Min(int.MaxValue,SizeKb(dir)),RegistryValueKind.DWord);
   k.SetValue("NoModify",1,RegistryValueKind.DWord);
   k.SetValue("NoRepair",1,RegistryValueKind.DWord);
  }
 }

 static int Install(string dir,bool test,string here){
  string exe=Path.Combine(dir,"Tandem.exe");
  bool update=Directory.Exists(dir);
  if(update&&test){ Record("Existing folder preserved"); return 2; }
  if(update){
   var r=Ask(Has(dir)
     ?"Tandem is already installed. Update it to this version?\n\nYour chats and settings are kept. Tandem closes if it is open.\n\n"+dir
     :"Install Tandem into this folder? Chats and settings already there are kept.\n\n"+dir,
     File.Exists(exe)?new[]{"Cancel","Open without updating","Update"}:Has(dir)?new[]{"Cancel","Update"}:new[]{"Cancel","Install"});
   if(r=="Open without updating") return Launch(dir,exe);
   if(r=="Cancel"){ Record("Cancelled"); return 1; }
   Stop(Running(dir));
  }else if(!test&&Ask("Install Tandem for this Windows account?\n\n"+dir+"\n\nAdds Tandem to the Start menu, the desktop and Installed apps. Requires Windows 10 or 11 (x64) and Microsoft Edge WebView2.","Cancel","Install")=="Cancel"){ Record("Cancelled"); return 1; }

  Record("Extracting Tandem");
  using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
  using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
   var files=zip.Entries.Where(e=>e.Name.Length>0).Select(e=>e.FullName.Replace('/','\\')).ToList();
   if(update){
    // Overwrite program files only; everything else in the folder (chats, settings, profiles) stays.
    string root=Norm(dir);
    foreach(var e in zip.Entries){
     if(e.Name.Length==0) continue;
     string target=Path.GetFullPath(Path.Combine(dir,e.FullName));
     if(!target.StartsWith(root,StringComparison.OrdinalIgnoreCase)) throw new IOException("Bad payload path "+e.FullName);
     Directory.CreateDirectory(Path.GetDirectoryName(target));
     e.ExtractToFile(target,true);
    }
   }else{
    string temp=dir+".install-"+Guid.NewGuid().ToString("N");
    zip.ExtractToDirectory(temp);
    Directory.CreateDirectory(Path.GetDirectoryName(dir));
    Directory.Move(temp,dir);
   }
   if(!test) File.WriteAllLines(Path.Combine(dir,Manifest),files);
  }
  Record("Installed");
  string warning="";
  if(test) Shortcut(dir,here);
  else{
   string previous=linksIn==null?Registered(Key):null;
   if(previous!=null&&Norm(previous).Equals(Norm(dir),StringComparison.OrdinalIgnoreCase)) previous=null;
   bool start=Try("Start menu",()=>Shortcut(dir,Path.GetDirectoryName(StartLink()),previous)),desk=Try("Desktop shortcut",()=>Shortcut(dir,Path.GetDirectoryName(DeskLink()),previous));
   foreach(var l in Links()) if((l==StartLink()?start:desk)&&Ours(l,dir)&&(Ours(OldName(l),dir)||Dead(OldName(l)))) Try("Old shortcut",()=>File.Delete(OldName(l)));
   else if(Ours(OldName(l),dir)) Try("Old shortcut",()=>Point(OldName(l),dir,exe)); // Another program owns the name Tandem there: the old shortcut stays and opens the new program.
   if(linksIn==null) Try("Taskbar pins",()=>Pins(dir,previous));
   RemoveOld(dir);
   if(linksIn==null) Try("Installed apps",()=>{ Register(dir); DropOldKey(dir); });
   if(!start||!desk) warning="\nWindows did not allow "+(start?"the desktop shortcut":desk?"the Start menu entry":"the Start menu entry and the desktop shortcut")+". You can open Tandem.exe from the folder above.\n";
   else warning="\nFind it in the Start menu under All apps, or on your desktop.\n";
  }
  if(test||silent) return 0;
  if(Ask("Tandem "+(update?"updated":"installed")+" successfully.\n\n"+dir+"\n"+warning+"\nOpen Tandem now?","Close","Open Tandem")=="Close") return 0;
  return Launch(dir,exe);
 }

 static int Launch(string dir,string exe){
  Record("Opening Tandem");
  using(var app=Process.Start(new ProcessStartInfo(exe){WorkingDirectory=dir,UseShellExecute=false})){
   if(app.WaitForExit(3500)){
    Record("Launcher exited with code "+app.ExitCode);
    if(app.ExitCode!=0) throw new Exception("Tandem closed during startup. Exit code "+app.ExitCode);
   }else Record("Tandem running after launch");
  }
  return 0;
 }

 static int Uninstall(string dir,bool deleteData){
  if(!File.Exists(Path.Combine(dir,"Tandem.exe"))&&!File.Exists(Path.Combine(dir,Manifest))) throw new IOException("Tandem is not installed in "+dir);
  if(!silent){
   var r=Ask("Remove Tandem?\n\nIf you keep your chats and settings, a later install picks them up. Downloaded local models are not removed.\n\n"+dir,"Cancel","Remove everything","Remove, keep my chats");
   if(r=="Cancel"){ Record("Uninstall cancelled"); return 1; }
   deleteData=r=="Remove everything";
  }
  Stop(Running(dir));
  foreach(var l in Links().Concat(Links().Select(OldName))) if(Ours(l,dir)) try { File.Delete(l); } catch {}
  if(linksIn==null) try { Registry.CurrentUser.DeleteSubKeyTree(Key,false); } catch {}
  string self=Process.GetCurrentProcess().MainModule.FileName, root=Norm(dir);
  if(deleteData){
   foreach(var f in Directory.EnumerateFiles(dir,"*",SearchOption.AllDirectories).ToList())
    if(!f.Equals(self,StringComparison.OrdinalIgnoreCase)) try { File.SetAttributes(f,FileAttributes.Normal); File.Delete(f); } catch {}
   // Local agent settings live beside the models folder (server.mjs); the models themselves stay.
   foreach(var name in new[]{"Tandem","Orbitry"}){ string shared=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),name);
    if(Directory.Exists(shared)) foreach(var f in Directory.GetFiles(shared,"local-agent-*.json")) try { File.Delete(f); } catch {}
   }
  }else{
   string list=Path.Combine(dir,Manifest);
   var files=File.Exists(list)?File.ReadAllLines(list):new string[0];
   foreach(var rel in files){
    string f=Path.GetFullPath(Path.Combine(dir,rel));
    if(f.StartsWith(root,StringComparison.OrdinalIgnoreCase)&&!f.Equals(self,StringComparison.OrdinalIgnoreCase)) try { File.Delete(f); } catch {}
   }
   try { File.Delete(list); } catch {}
  }
  // Remove folders left empty, deepest first.
  foreach(var d in Directory.EnumerateDirectories(dir,"*",SearchOption.AllDirectories).OrderByDescending(x=>x.Length).ToList())
   try { if(deleteData) Directory.Delete(d,true); else if(!Directory.EnumerateFileSystemEntries(d).Any()) Directory.Delete(d); } catch {}
  Record("Uninstalled"+(deleteData?" with data":", data kept"));
  // This program cannot delete itself while running: a hidden cmd finishes after it exits.
  string selfIn=self.StartsWith(root,StringComparison.OrdinalIgnoreCase)?"del /f /q \""+self+"\" & ":"";
  Process.Start(new ProcessStartInfo("cmd.exe","/c ping -n 3 127.0.0.1 >nul & "+selfIn+"rmdir \""+dir.TrimEnd('\\')+"\" 2>nul"){CreateNoWindow=true,UseShellExecute=false,WindowStyle=ProcessWindowStyle.Hidden});
  if(!silent) Ask("Tandem was removed."+(deleteData?"":"\n\nYour chats and settings are still in\n"+dir),"OK");
  return 0;
 }

 [STAThread] static int Main(string[] args) {
  SetProcessDPIAware(); Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
  bool test=args.Contains("--verify"), remove=args.Contains("--uninstall");
  silent=args.Contains("--silent"); linksIn=Arg(args,"--links");
  string stage=remove?"Uninstalling":"Starting setup";
  try {
   string here=AppDomain.CurrentDomain.BaseDirectory;
   log=Path.Combine(test?here:Path.GetTempPath(),"TandemSetup.log");
   Record(stage);
   string dir=Arg(args,"--dir");
   if(dir!=null) dir=Path.GetFullPath(dir).TrimEnd('\\');
   else if(test) dir=Path.Combine(here,"Verify");
   else if(remove&&Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip")==null) dir=here.TrimEnd('\\');
   else dir=Home();
   if(remove) return Uninstall(dir,args.Contains("--delete-data"));
   if(Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip")==null) throw new IOException("This is the uninstaller. Run TandemSetup.exe to install.");
   return Install(dir,test,here);
  }catch(Exception ex){
   Record(stage+" failed: "+ex.Message);
   if(!test) Ask(stage+" failed.\n\n"+ex.Message+"\n\nSetup log: "+log,"OK");
   return 2;
  }
 }
}
