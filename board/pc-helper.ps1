# Orbitry full computer use: native helper. Reads one JSON command per stdin line, writes one JSON reply per line.
# Started only by pc-mcp.mjs while the user has turned on "Full computer use" for an agent.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); [Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Drawing, System.Windows.Forms, UIAutomationClient, UIAutomationTypes, WindowsBase
$refs = 'System.Drawing', 'System.Windows.Forms', [Windows.Automation.AutomationElement].Assembly.Location, [Windows.Automation.ControlType].Assembly.Location, [Windows.Rect].Assembly.Location
Add-Type -ReferencedAssemblies $refs -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.IO; using System.Threading;
using System.Runtime.InteropServices; using System.Text;
public static class Pc {
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [StructLayout(LayoutKind.Sequential)] struct PT{public int x,y;}
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(PT p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h,uint f);
  public static uint PointPid(int x,int y){ var h=GetAncestor(WindowFromPoint(new PT{x=x,y=y}),2); uint pid; GetWindowThreadProcessId(h,out pid); return pid; }
  [DllImport("user32.dll")] static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
  [DllImport("user32.dll")] static extern uint SendInput(uint n,INPUT[] i,int size);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT{public int dx,dy;public uint data,flags,time;public IntPtr extra;}
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT{public ushort vk,scan;public uint flags,time;public IntPtr extra;}
  [StructLayout(LayoutKind.Explicit)] struct U{[FieldOffset(0)]public MOUSEINPUT m;[FieldOffset(0)]public KEYBDINPUT k;}
  [StructLayout(LayoutKind.Sequential)] struct INPUT{public uint type;public U u;}
  public static volatile bool Killed, Injecting;
  public static int W, H;
  public static void Init(){
    SetProcessDPIAware(); W=GetSystemMetrics(0); H=GetSystemMetrics(1);
    // Kill switch: a real Esc press (not one we are injecting) stops all control until the next turn.
    var t=new Thread(()=>{ while(true){ if(!Injecting && (GetAsyncKeyState(0x1B)&0x8000)!=0) { Killed=true; Console.Out.WriteLine("{\"escape\":true}"); Console.Out.Flush(); return; } Thread.Sleep(25);} });
    t.IsBackground=true; t.Start();
  }
  // Chat apps, photos, players, mail and password managers are painted over, except where another window covers them.
  static readonly System.Text.RegularExpressions.Regex Own=new System.Text.RegularExpressions.Regex(@"^(discord\w*|telegram|whatsapp\w*|signal|slack|messenger|photos|microsoft\.photos|vlc|wmplayer|microsoft\.media\.player|outlook|olk|thunderbird|keepass(xc)?|1password|bitwarden|dashlane|lastpass|enpass)$",System.Text.RegularExpressions.RegexOptions.IgnoreCase);
  delegate bool Each(IntPtr h,IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct BOX{public int L,T,R,B;}
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f,IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h,int i);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h,int a,out BOX b,int n);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h,int a,out int v,int n);
  static Region Private(){
    var hide=new Region(); hide.MakeEmpty(); var over=new Region(); over.MakeEmpty();
    EnumWindows((h,l)=>{
      int cloaked=0; BOX b; if(!IsWindowVisible(h)||IsIconic(h)||(GetWindowLong(h,-20)&0x20)!=0)return true;
      DwmGetWindowAttribute(h,14,out cloaked,4); if(cloaked!=0||DwmGetWindowAttribute(h,9,out b,16)!=0||b.R<=b.L||b.B<=b.T)return true;
      var r=new Rectangle(b.L,b.T,b.R-b.L,b.B-b.T); uint pid; GetWindowThreadProcessId(h,out pid); string name="";
      try{using(var p=System.Diagnostics.Process.GetProcessById((int)pid))name=p.ProcessName;}catch{}
      if(Own.IsMatch(name)){var part=new Region(r);part.Exclude(over);hide.Union(part);part.Dispose();}
      over.Union(r); return true;
    },IntPtr.Zero);
    over.Dispose(); return hide;
  }
  // The named things in the active window, as assistive programs see them: name, kind, centre, size. Only what is really on
  // top at its centre counts. Menus and lists that opened as windows of their own are looked through too.
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h,out BOX b);
  public static string[][] Find(int lx,int ly,int lw,int lh){
    string[][] found=new string[0][]; Exception bad=null; var h=GetForegroundWindow();
    var t=new Thread(()=>{ try{ found=Look(h,new Rectangle(lx,ly,lw,lh)); }catch(Exception e){ bad=e; } }); t.IsBackground=true; t.Start();
    if(!t.Join(7000))throw new Exception("This window did not list its controls in time. Use the picture instead.");
    if(bad!=null)throw new Exception("This window cannot list its controls. Use the picture instead."); return found;
  }
  static string[][] Look(IntPtr front,Rectangle area){
    uint pid; GetWindowThreadProcessId(front,out pid); var roots=new System.Collections.Generic.List<IntPtr>{front};
    EnumWindows((h,l)=>{ uint p; GetWindowThreadProcessId(h,out p); int cloaked=0; BOX b; if(p!=pid||h==front||roots.Count>=6||!IsWindowVisible(h)||IsIconic(h))return true;
      DwmGetWindowAttribute(h,14,out cloaked,4); if(cloaked==0&&GetWindowRect(h,out b)&&b.R>b.L&&b.B>b.T)roots.Add(h); return true; },IntPtr.Zero);
    var list=new System.Collections.Generic.List<string[]>(); var seen=new System.Collections.Generic.HashSet<string>();
    var want=new System.Windows.Automation.CacheRequest{AutomationElementMode=System.Windows.Automation.AutomationElementMode.None,TreeFilter=System.Windows.Automation.Automation.ControlViewCondition};
    want.Add(System.Windows.Automation.AutomationElement.NameProperty);want.Add(System.Windows.Automation.AutomationElement.ControlTypeProperty);want.Add(System.Windows.Automation.AutomationElement.BoundingRectangleProperty);want.Add(System.Windows.Automation.AutomationElement.IsEnabledProperty);
    foreach(var root in roots){
      System.Windows.Automation.AutomationElementCollection all;
      try{ var top=System.Windows.Automation.AutomationElement.FromHandle(root); using(want.Activate())all=top.FindAll(System.Windows.Automation.TreeScope.Descendants,new System.Windows.Automation.PropertyCondition(System.Windows.Automation.AutomationElement.IsOffscreenProperty,false)); }
      catch{ if(root==front)throw; continue; }
      foreach(System.Windows.Automation.AutomationElement e in all){
        var c=e.Cached; var r=c.BoundingRectangle; if(r.IsEmpty||r.Width<2||r.Height<2||double.IsInfinity(r.Width))continue;
        string name=(c.Name??"").Trim(), kind=c.ControlType.ProgrammaticName.Replace("ControlType.",""); if(name==""&&kind!="Edit")continue;
        int x=(int)(r.X+r.Width/2),y=(int)(r.Y+r.Height/2); if(!area.Contains(x,y)||!roots.Contains(GetAncestor(WindowFromPoint(new PT{x=x,y=y}),2)))continue;
        if(!seen.Add(kind+"|"+name+"|"+x+"|"+y))continue;
        list.Add(new[]{name.Length>160?name.Substring(0,160):name,kind,x.ToString(),y.ToString(),((int)r.Width).ToString(),((int)r.Height).ToString(),c.IsEnabled?"1":""}); if(list.Count>=1500)return list.ToArray();
      }
    }
    return list.ToArray();
  }
  public static string Shot(int x0,int y0,int sw,int sh,int maxW,int grow=1){
    using(var bmp=new Bitmap(sw,sh)){
      using(var g=Graphics.FromImage(bmp)){ g.CopyFromScreen(x0,y0,0,0,bmp.Size); using(var hide=Private()){ hide.Translate(-x0,-y0); g.FillRegion(Brushes.Black,hide); } }
      int w=Math.Min(maxW,sw*grow), h=(int)Math.Round((double)sh*w/sw);
      using(var small=new Bitmap(bmp,w,h)) using(var ms=new MemoryStream()){
        var enc=Array.Find(ImageCodecInfo.GetImageEncoders(),e=>e.MimeType=="image/jpeg");
        var p=new EncoderParameters(1); p.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,grow>1?85L:70L);
        small.Save(ms,enc,p); return Convert.ToBase64String(ms.ToArray());
      }
    }
  }
  public static IntPtr Active(){return GetForegroundWindow();}
  public static string Foreground(out uint pid){
    var h=GetForegroundWindow(); var s=new StringBuilder(256); GetWindowText(h,s,256); GetWindowThreadProcessId(h,out pid); return s.ToString();
  }
  static INPUT M(uint flags,uint data=0){var i=new INPUT{type=0};i.u.m.flags=flags;i.u.m.data=data;return i;}
  static INPUT K(ushort vk,ushort scan,uint flags){var i=new INPUT{type=1};i.u.k.vk=vk;i.u.k.scan=scan;i.u.k.flags=flags;return i;}
  static void Send(params INPUT[] a){ Injecting=true; try{ SendInput((uint)a.Length,a,Marshal.SizeOf(typeof(INPUT))); Thread.Sleep(30);} finally{ Injecting=false; } }
  public static void Move(int x,int y){ SetCursorPos(x,y); Thread.Sleep(20); }
  public static void Click(string button,int count){
    uint d=button=="right"?8u:button=="middle"?0x20u:2u, u=d*2;
    for(int i=0;i<count;i++){ Send(M(d),M(u)); Thread.Sleep(60); }
  }
  public static void Down(){Send(M(2));} public static void Up(){Send(M(4));}
  public static void Scroll(int clicks,bool horizontal){ Send(M(horizontal?0x1000u:0x800u,(uint)(clicks*120))); }
  public static void Type(string text,IntPtr target){
    foreach(char c in text){ if(Killed)return; if(Active()!=target)throw new InvalidOperationException("Focus changed. Typing stopped."); if(c=='\r')continue; if(c=='\n'||c=='\t'){ushort v=(ushort)(c=='\n'?0x0D:0x09);Send(K(v,0,0),K(v,0,2));} else Send(K(0,c,4),K(0,c,4|2)); Thread.Sleep(8); }
  }
  public static void Keys(ushort[] vks){
    var a=new INPUT[vks.Length*2];
    for(int i=0;i<vks.Length;i++){ a[i]=K(vks[i],0,0); a[a.Length-1-i]=K(vks[i],0,2); }
    Send(a);
  }
}
'@
[Pc]::Init()
$VK = @{ ctrl=0x11; control=0x11; shift=0x10; alt=0x12; win=0x5B; super=0x5B; cmd=0x5B; enter=0x0D; return=0x0D; tab=0x09; esc=0x1B; escape=0x1B; space=0x20;
  backspace=0x08; delete=0x2E; del=0x2E; home=0x24; end=0x23; pageup=0x21; pagedown=0x22; up=0x26; down=0x28; left=0x25; right=0x27; insert=0x2D }
function Get-Vk([string]$k) {
  $k = $k.ToLower()
  if ($VK.ContainsKey($k)) { return $VK[$k] }
  if ($k -match '^f([1-9]|1[0-2])$') { return 0x6F + [int]$Matches[1] }
  if ($k.Length -eq 1) { return [int][char]$k.ToUpper() }
  throw "Unknown key: $k"
}
function Test-Password {
  try { $f = [Windows.Automation.AutomationElement]::FocusedElement; return [bool]$f.Current.IsPassword } catch { return $false }
}
[Console]::Out.WriteLine('{"ready":true,"w":' + [Pc]::W + ',"h":' + [Pc]::H + '}'); [Console]::Out.Flush()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $r = @{ ok = $true }
  try {
    $c = $line | ConvertFrom-Json
    if ([Pc]::Killed -and $c.op -ne 'status') { throw 'STOPPED: the user pressed Esc. Computer control is off for the rest of this turn.' }
    $activeWindow = [Pc]::Active()
    if ($c.op -in 'key','type') {
      if (!$activeWindow.ToInt64() -or $activeWindow.ToInt64() -ne $c.target) { throw 'Focus changed. Check the window again.' }
      if ($c.limit -and [Windows.Forms.Screen]::FromHandle($activeWindow).DeviceName -ne $c.limit) { throw 'Focused window is on another screen.' }
    }
    [uint32]$fpid = 0; $title = [Pc]::Foreground([ref]$fpid)
    $r.window = $title
    try { $r.proc = (Get-Process -Id $fpid).ProcessName } catch { $r.proc = '' }
    switch ($c.op) {
      'status' { $r.target = $activeWindow.ToInt64(); $r.display = [Windows.Forms.Screen]::FromHandle($activeWindow).DeviceName; $r.killed = [Pc]::Killed; if ($null -ne $c.x) { try { $r.pointProc = (Get-Process -Id ([Pc]::PointPid([int]$c.x, [int]$c.y))).ProcessName } catch { $r.pointProc = '' } } }
      'screenshot' { $r.image = [Pc]::Shot([int]$c.sx, [int]$c.sy, [int]$c.sw, [int]$c.sh, [int]$c.maxw); $r.thumb = [Pc]::Shot([int]$c.sx, [int]$c.sy, [int]$c.sw, [int]$c.sh, 240) }
      'zoom' { $r.image = [Pc]::Shot([int]$c.sx, [int]$c.sy, [int]$c.sw, [int]$c.sh, [int]$c.maxw, 4); $r.thumb = [Pc]::Shot([int]$c.sx, [int]$c.sy, [int]$c.sw, [int]$c.sh, 240) }
      'find' { $r.items = @([Pc]::Find([int]$c.sx, [int]$c.sy, [int]$c.sw, [int]$c.sh)); $r.display = [Windows.Forms.Screen]::FromHandle($activeWindow).DeviceName }
      'screens' { $r.screens = @([Windows.Forms.Screen]::AllScreens | ForEach-Object { @{ device = $_.DeviceName; x = $_.Bounds.X; y = $_.Bounds.Y; w = $_.Bounds.Width; h = $_.Bounds.Height } }); $r.cursor = @{ x = [Windows.Forms.Cursor]::Position.X; y = [Windows.Forms.Cursor]::Position.Y } }
      'move' { [Pc]::Move($c.x, $c.y) }
      'click' { [Pc]::Move($c.x, $c.y); [Pc]::Click([string]$c.button, [int]$c.count) }
      'drag' { [Pc]::Move($c.x, $c.y); [Pc]::Down(); foreach ($i in 1..10) { [Pc]::Move([int]($c.x + ($c.x2 - $c.x) * $i / 10), [int]($c.y + ($c.y2 - $c.y) * $i / 10)) }; [Pc]::Up() }
      'scroll' { [Pc]::Move($c.x, $c.y); [Pc]::Scroll([int]$c.clicks, [bool]$c.horizontal) }
      'type' { if (Test-Password) { throw 'Blocked: the focused field is a password box. Ask the user to type it.' }; [Pc]::Type([string]$c.text,$activeWindow) }
      'key' { $vks = @(([string]$c.keys -split '\+') | ForEach-Object { [uint16](Get-Vk $_.Trim()) }); [Pc]::Keys($vks) }
      default { throw "Unknown op $($c.op)" }
    }
    if ([Pc]::Killed) { throw 'STOPPED: the user pressed Esc. Computer control is off for the rest of this turn.' }
  } catch { $r = @{ ok = $false; error = $(if ($_.Exception.InnerException) { $_.Exception.InnerException.Message } else { $_.Exception.Message }); killed = [Pc]::Killed } }
  [Console]::Out.WriteLine(($r | ConvertTo-Json -Compress -Depth 4)); [Console]::Out.Flush()
}
