using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;

// Reads finished frames of one window through Windows Graphics Capture (ffmpeg gfxcapture, run hidden).
// Unlike PrintWindow it never returns a frame Wallpaper Engine is still drawing, so scenes don't flicker.
sealed class WgcReader : IDisposable {
  readonly Process p; readonly NamedPipeServerStream pipe; readonly AutoResetEvent fresh=new AutoResetEvent(false); readonly int n; readonly byte[][] bufs; readonly object gate=new object();
  int ready=-1; long seq; volatile bool done;
  public static string Ffmpeg(){
    foreach(var d in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')){try{if(d.Length>0&&File.Exists(Path.Combine(d,"ffmpeg.exe")))return Path.Combine(d,"ffmpeg.exe");}catch{}}
    var links=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Microsoft\WinGet\Links\ffmpeg.exe");
    return File.Exists(links)?links:null;
  }
  public readonly int Fps;public readonly bool Named;
  // Frames are 8 MB each. A named pipe with a 1 MB buffer moves them with far fewer wake-ups than redirected
  // output (4 KB buffer). named=false keeps the redirected output, used when the named pipe gives no frames.
  public WgcReader(string ff,IntPtr h,int w,int ht,int fps,bool named=true){
    Fps=fps;Named=named;
    n=w*ht*4;bufs=new[]{new byte[n],new byte[n]};
    var src="gfxcapture=hwnd="+h.ToInt64()+":capture_cursor=0:max_framerate="+fps+":width="+w+":height="+ht+":resize_mode=scale,hwdownload,format=bgra";
    string name="Orbitry-"+Guid.NewGuid().ToString("N"),target=named?@"-y \\.\pipe\"+name:"pipe:1";
    if(named)pipe=new NamedPipeServerStream(name,PipeDirection.In,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,1<<20,0);
    try{
      // passthrough: never repeat an unchanged frame just to fill the frame rate.
      p=Process.Start(new ProcessStartInfo(ff,"-nostdin -hide_banner -loglevel quiet -f lavfi -i \""+src+"\" -fps_mode passthrough -f rawvideo -pix_fmt bgra "+target){UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,RedirectStandardOutput=!named});
    }catch{if(pipe!=null)pipe.Dispose();throw;}
    new Thread(Loop){IsBackground=true,Name="Orbitry capture"}.Start();
  }
  void Loop(){
    try{
      Stream o;
      if(Named){
        var link=pipe.BeginWaitForConnection(null,null);
        while(!link.AsyncWaitHandle.WaitOne(100))if(done||p.HasExited){done=true;return;}
        pipe.EndWaitForConnection(link);o=pipe;
      }else o=p.StandardOutput.BaseStream;
      int w=0;
      while(!done){
        var b=bufs[w];int got=0;
        while(got<n){int r=o.Read(b,got,n-got);if(r<=0){done=true;return;}got+=r;}
        lock(gate){ready=w;seq++;}
        fresh.Set();
        w=1-w;
      }
    }catch{done=true;}
  }
  public void Wait(int ms){fresh.WaitOne(ms);}
  public bool Alive{get{return !done;}}
  public long Seq{get{return seq;}}
  // Copies the newest finished frame into dst when there is one newer than last.
  public bool Take(IntPtr dst,ref long last){
    lock(gate){if(ready<0||seq==last)return false;Marshal.Copy(bufs[ready],0,dst,n);last=seq;return true;}
  }
  public void Dispose(){done=true;try{if(!p.HasExited)p.Kill();}catch{}try{if(pipe!=null)pipe.Dispose();}catch{}try{p.Dispose();}catch{}}
}

// orbitry-scene.dll (scene/, Rust) shows a scene's window underneath the page. Frames stay on the graphics card.
// Without the file, or on a PC that cannot do it, WgcReader above copies them instead.
static class SceneLayer {
  const string Dll="orbitry-scene.dll";
  [DllImport(Dll)]public static extern IntPtr scene_open(IntPtr host,IntPtr source,int w,int h,int fps,out int error);
  [DllImport(Dll)]public static extern int scene_size(IntPtr p,int w,int h);
  [DllImport(Dll)]public static extern int scene_look(IntPtr p,float blur,float x,float y,float w,float h,float stripBlur);
  [DllImport(Dll)]public static extern int scene_rate(IntPtr p,int fps);
  [DllImport(Dll)]public static extern int scene_pause(IntPtr p,int on);
  [DllImport(Dll)]public static extern long scene_frames(IntPtr p);
  [DllImport(Dll)]public static extern int scene_sample(IntPtr p,byte[] bgra);
  [DllImport(Dll)]public static extern void scene_close(IntPtr p);
}

// Only an installed, running Wallpaper Engine may render scenes. The board supplies
// a library ID. It cannot supply an executable path, command line or window handle.
sealed class Wallpaper : IDisposable {
  sealed class Item {
    public string id, title, kind, video, preview;
    [ScriptIgnore] public string project;
  }
  readonly WebView2 board;
  readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 8 * 1024 * 1024 };
  List<Item> items = new List<Item>();
  Scene active;
  int scan;
  readonly Workshop shop;
  public Wallpaper(WebView2 board) { this.board=board; shop=new Workshop(board,Post); }
  public void Dispose() { scan++; Stop(); shop.Dispose(); }
  void Stop() {
    var old=active; active=null;
    if(old!=null)old.Stop();
  }
  void Post(object message) {
    if(!board.IsDisposed && board.CoreWebView2!=null && board.CoreWebView2.Source==Api.Base+"/")
      board.CoreWebView2.PostWebMessageAsJson(json.Serialize(message));
  }
  static string Engine() {
    foreach(string name in new[]{"wallpaper64","wallpaper32"})
      foreach(var p in Process.GetProcessesByName(name))using(p) {
        try {
          string exe=p.MainModule.FileName;
          if(String.Equals(Path.GetFileName(Path.GetDirectoryName(exe)), "wallpaper_engine",StringComparison.OrdinalIgnoreCase))return exe;
        }catch{}
      }
    return "";
  }
  static bool Normal(string path) {
    try {return (File.GetAttributes(path)&FileAttributes.ReparsePoint)==0;}catch{return false;}
  }
  static string Asset(string dir,string file,params string[] allowed) {
    if(String.IsNullOrWhiteSpace(file)||file.IndexOfAny(new[]{'\\','/',':'})>=0||file.IndexOfAny(Path.GetInvalidFileNameChars())>=0)return "";
    string path=Path.Combine(dir,file);
    return allowed.Contains(Path.GetExtension(path).ToLowerInvariant()) && File.Exists(path) && Normal(path) ? path : "";
  }
  static Item Read(string dir,string group) {
    if(!Normal(dir))return null;
    string project=Asset(dir,"project.json",".json");
    if(project=="" || new FileInfo(project).Length>5*1024*1024)return null;
    var meta=new JavaScriptSerializer{MaxJsonLength=5*1024*1024}.DeserializeObject(File.ReadAllText(project));
    string kind=Api.S(meta,"type").ToLowerInvariant(), file=Api.S(meta,"file"), rating=Api.S(meta,"contentrating").ToLowerInvariant();
    if((rating!="" && rating!="everyone") || (kind!="scene" && kind!="video"))return null;
    var video=kind=="video"?Asset(dir,file,".mp4",".webm"):"";
    if(kind=="video" && video=="")return null;
    if(kind=="scene" && (Path.GetFileName(file)!=file || file.IndexOf(':')>=0 || !file.EndsWith(".json",StringComparison.OrdinalIgnoreCase) ||
      (Asset(dir,"scene.pkg",".pkg")=="" && Asset(dir,file,".json")=="")))return null;
    string title=Api.S(meta,"title").Trim();
    if(title.Length==0)title=Path.GetFileName(dir);
    return new Item{id=group+"/"+Path.GetFileName(dir),title=title.Substring(0,Math.Min(150,title.Length)),kind=kind,project=project,video=video,preview=Asset(dir,Api.S(meta,"preview"),".jpeg",".jpg",".png",".webp",".gif")};
  }
  static string InstalledApp() {
    string fallback=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),@"Steam");
    var roots=new List<string>();
    try {
      string steam=Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath","") as string;
      if(!String.IsNullOrEmpty(steam))roots.Add(steam);
    } catch {}
    roots.Add(fallback);
    foreach(string root in roots.ToArray())try {
      string vdf=Path.Combine(root,@"steamapps\libraryfolders.vdf");
      if(!File.Exists(vdf)||new FileInfo(vdf).Length>1048576)continue;
      foreach(string line in File.ReadLines(vdf)){
        string[] fields=line.Split('"');
        if(fields.Length>=5&&fields[1]=="path")roots.Add(fields[3].Replace(@"\\",@"\"));
      }
    } catch {}
    foreach(string root in roots)try {
      if(root.Length<3||root[1]!=':'||!Path.IsPathRooted(root))continue;
      string dir=Path.Combine(root,@"steamapps\common\wallpaper_engine");
      if(File.Exists(Path.Combine(dir,"wallpaper64.exe"))||File.Exists(Path.Combine(dir,"wallpaper32.exe")))return dir;
    } catch {}
    return Path.Combine(fallback,@"steamapps\common\wallpaper_engine");
  }
  static List<Item> Load(string exe,string selected) {
    string app=exe!=""?Path.GetDirectoryName(exe):InstalledApp();
    string steam=Directory.GetParent(app).Parent.FullName;
    var dirs=new Dictionary<string,string>{{"default",Path.Combine(app,@"projects\defaultprojects")},{"workshop",Path.Combine(steam,@"workshop\content\431960")},{"local",Path.Combine(app,@"projects\myprojects")}};
    var list=new List<Item>();
    foreach(var dir in dirs)try {
      if(!Directory.Exists(dir.Value))continue;
      foreach(string folder in Directory.EnumerateDirectories(dir.Value))try {
        if(selected.Length>0 && dir.Key+"/"+Path.GetFileName(folder)!=selected)continue;
        var item=Read(folder,dir.Key);
        if(item!=null){list.Add(item);if(selected.Length>0)return list;}
      }catch{}
    }catch{}
    return list.OrderBy(i=>i.title,StringComparer.CurrentCultureIgnoreCase).ToList();
  }
  // Wallpaper Engine plays everything in one program, so Windows has one volume for all of it. Its own commands can address
  // one window or one monitor, which keeps Orbitry's scene and the desktop wallpapers apart.
  // The scene window being played, for showing the same picture in a second place.
  public static event Action<IntPtr> Playing; public static IntPtr Now;
  static void Play(IntPtr h){Now=h;var f=Playing;if(f!=null)f(h);}
  static readonly object talking=new object();
  static void Tell(string exe,string where,int volume){
    using(var p=Process.Start(new ProcessStartInfo(exe,"-control applyProperties -properties RAW~({\"volume\":"+volume+"})~END "+where){UseShellExecute=false,CreateNoWindow=true}))p.WaitForExit(3000);
  }
  // What the person chose for a desktop wallpaper in Wallpaper Engine, or its usual 50.
  static int DesktopVolume(string exe,int monitor){
    try{
      var all=new JavaScriptSerializer{MaxJsonLength=64*1024*1024}.DeserializeObject(File.ReadAllText(Path.Combine(Path.GetDirectoryName(exe),"config.json")).TrimStart('\uFEFF'));
      string screen="Monitor"+monitor,file=Api.S(all,Environment.UserName,"general","wallpaperconfig","selectedwallpapers",screen,"file");
      double v=Api.N(all,Environment.UserName,"wproperties",file,screen,"volume");
      if(v>=0&&v<=100)return (int)v;
    }catch{}
    return 50;
  }
  static object Sound(string exe,Scene scene,object msg){
    string id=Api.S(msg,"id");
    if(exe=="")return new {type="wallAudio",id=id,error="Wallpaper Engine is closed"};
    try{
      lock(talking){
        double level=Api.N(msg,"level");
        if(scene!=null&&level>=0&&level<=100)Tell(exe,"-location "+scene.Title,(int)level);
        if(Api.G(msg,"desktop") is bool){bool on=Api.B(msg,"desktop");for(int i=0;i<Screen.AllScreens.Length;i++)Tell(exe,"-monitor "+i,on?DesktopVolume(exe,i):0);}
        bool? muted=null;
        foreach(var p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(exe)))using(p){var m=RendererAudio.Muted((uint)p.Id,Api.B(msg,"open"));if(m!=null)muted=m;}
        return new {type="wallAudio",id=id,playing=muted!=null,engineMuted=muted==true,silent=scene!=null&&scene.Silent()};
      }
    }catch(Exception e){return new {type="wallAudio",id=id,error="Could not change the sound ("+e.GetType().Name+")"};}
  }
  public async void Handle(string raw) {
    if(raw.Length>2048)return;
    object msg=Api.Parse(raw);
    var op=Api.S(msg,"op");var id=Api.S(msg,"id");
    try {
      if(op=="audio"){
        var on=active!=null&&active.Id==id?active:null;string exe=Engine();
        object reply=await System.Threading.Tasks.Task.Run(()=>Sound(exe,on,msg));
        Post(reply);return;
      }
      if(op=="shop"||op=="get"){string on=Engine();shop.Send(msg,on!=""?Path.GetDirectoryName(on):InstalledApp());return;}
      if(op=="stop"){Stop();return;}
      if(op=="ack"){if(active!=null&&active.Id==id)active.Ack(Api.S(msg,"stream"),(int)Api.N(msg,"slot"));return;}
      if(op=="list"){
        int generation=++scan;
        string exe=Engine();
        var found=await Task.Run(()=>Load(exe,id??""));
        if(scan!=generation)return;
        items=found;
        Post(new {type="wallLibrary",running=exe!="",selected=!String.IsNullOrEmpty(id),items=items});return;
      }
      if(op=="look"){if(active!=null&&active.Id==id)active.Look(msg);return;}
      if(op=="park"||op=="resume"){if(active!=null&&active.Id==id)active.Parked=op=="park";return;}
      if(op=="pace"){if(active!=null)active.Fps=Api.N(msg,"fps")==30?30:60;return;}
      if(op!="open")return;
      if(active!=null && active.Id==id && !active.Finished)return;
      Stop();
      string engine=Engine();
      // If Wallpaper Engine is closed, start the installed copy and wait for it.
      if(engine==""){
        string app=Path.Combine(InstalledApp(),Environment.Is64BitOperatingSystem?"wallpaper64.exe":"wallpaper32.exe");
        if(File.Exists(app)&&Normal(app)){
          Post(new {type="wallStatus",id=id,text="Starting Wallpaper Engine..."});
          try{using(Process.Start(new ProcessStartInfo(app){WorkingDirectory=Path.GetDirectoryName(app),UseShellExecute=false})){}}catch{}
          engine=await System.Threading.Tasks.Task.Run(()=>{for(int i=0;i<80;i++){var e=Engine();if(e!="")return e;Thread.Sleep(250);}return "";});
          if(engine!="")await System.Threading.Tasks.Task.Delay(2500); // let it finish loading before -control commands
          if(active!=null)return; // another wallpaper was chosen meanwhile
        }
      }
      var item=items.Find(i=>i.id==id && i.kind=="scene");
      var checkedItem=item==null?null:Read(Path.GetDirectoryName(item.project),id.Split('/')[0]);
      if(engine=="" || checkedItem==null || checkedItem.kind!="scene") {
        Post(new {type="wallError",id=id,error="Start Wallpaper Engine and choose an installed scene."});return;
      }
      active=new Scene(this,engine,item,Api.N(msg,"fps")==30?30:60);
      active.Start();
    } catch {Post(new {type="wallError",id=id,error="This wallpaper is unavailable. Refresh your library and try again."});}
  }

  // The renderer is a separate, uniquely named pop-out. Never read a desktop,
  // user window or the user's active wallpaper. Two alternating slots bound the work in flight.
  sealed class Scene {
    [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern IntPtr FindWindow(string c,string n);
    [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
    [DllImport("user32.dll")]static extern bool SetWindowPos(IntPtr h,IntPtr z,int x,int y,int w,int height,uint flags);
    [DllImport("user32.dll")]static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
    int W,H;
    public volatile int Fps;
    readonly long[] inUse=new long[2];
    readonly string stream=Guid.NewGuid().ToString("N");
    CoreWebView2SharedBuffer buffer;
    IntPtr mapping;
    readonly string title="Orbitry-"+Guid.NewGuid().ToString("N"),exe,project;
    readonly Wallpaper owner;
    public readonly string Id;
    volatile bool stop;
    public volatile bool Parked;
    public volatile bool Finished;
    IntPtr handle;
    uint processId;
    public Scene(Wallpaper parent,string engine,Item item,int fps){
      owner=parent;exe=engine;project=item.project;Id=item.id;Fps=fps;
      Fit();
      owner.board.Resize+=Resized;
    }
    // Match the visible aspect ratio, at most the pixels of a 1080p picture.
    void Fit(){
      var size=owner.board.ClientSize;
      int cw=Math.Max(320,size.Width), ch=Math.Max(180,size.Height);
      double scale=Math.Min(1.0,Math.Sqrt(1920.0*1080/cw/ch));
      W=(int)(cw*scale)&~1;H=(int)(ch*scale)&~1;
    }
    // The layer follows the window at once. The scene itself is drawn again in the new shape when the size settles.
    long resizedAt;
    void Resized(object sender,EventArgs e){
      var size=owner.board.ClientSize;
      if(stop||size.Width<200||size.Height<150)return; // minimized
      lock(gate)if(layer!=IntPtr.Zero)SceneLayer.scene_size(layer,size.Width,size.Height);
      Interlocked.Exchange(ref resizedAt,Environment.TickCount|1);
    }
    bool Settled(){
      long at=Interlocked.Read(ref resizedAt);
      return at!=0&&unchecked(Environment.TickCount-(int)at)>350&&Interlocked.CompareExchange(ref resizedAt,0,at)==at;
    }

    readonly object gate=new object();
    IntPtr layer;
    public void Look(object msg){
      Func<string,float> n=k=>{var v=Api.N(msg,k);return double.IsNaN(v)?0f:(float)v;};
      lock(gate)if(layer!=IntPtr.Zero)SceneLayer.scene_look(layer,n("blur"),n("x"),n("y"),n("w"),n("h"),n("glass"));
    }
    void CloseLayer(){if(handle!=IntPtr.Zero&&Now==handle)Play(IntPtr.Zero);lock(gate){var p=layer;layer=IntPtr.Zero;if(p!=IntPtr.Zero)SceneLayer.scene_close(p);}}
    // True when it ran until the scene was stopped. False: use the copying path.
    bool OnGraphicsCard(IntPtr h){
      try{
        int error=0;
        owner.board.Invoke(new Action(()=>{
          if(stop)return;
          var form=owner.board.FindForm();var size=owner.board.ClientSize;
          lock(gate)layer=SceneLayer.scene_open(form.Handle,h,size.Width,size.Height,Fps,out error);
          if(layer!=IntPtr.Zero)owner.board.DefaultBackgroundColor=Color.Transparent;
        }));
        if(stop)return true;
        if(layer==IntPtr.Zero)return false;
      }catch{CloseLayer();return stop;}
      var clock=Stopwatch.StartNew();
      Func<long> frames=()=>{lock(gate)return layer==IntPtr.Zero?0:SceneLayer.scene_frames(layer);};
      while(!stop&&frames()==0){if(clock.ElapsedMilliseconds>4000){CloseLayer();return false;}Thread.Sleep(20);}
      if(stop)return true;
      Send(new {type="wallNative",id=Id,width=W,height=H});
      Play(h);
      int fps=Fps,samples=0;bool parked=false,tray=false;long last=frames(),lastAt=clock.ElapsedMilliseconds,sampleAt=0;
      while(!stop){
        Thread.Sleep(Parked?150:60);
        if(!Owned(h))throw new InvalidOperationException();
        lock(gate){
          if(layer==IntPtr.Zero)break;
          if(parked!=Parked){parked=Parked;SceneLayer.scene_pause(layer,parked?1:0);}
          if(fps!=Fps){fps=Fps;SceneLayer.scene_rate(layer,fps);}
        }
        if(parked)continue;
        long now=clock.ElapsedMilliseconds;
        if(!tray&&now>2000){tray=true;SceneWindow.KeepInTray(h,exe,title);}
        if(Settled()){
          owner.board.Invoke(new Action(Fit));
          SetWindowPos(h,(IntPtr)1,0,0,W,H,16|2);
        }
        if(samples<2&&now>=sampleAt){
          var px=new byte[32*18*4];int ok;
          lock(gate)ok=layer==IntPtr.Zero?0:SceneLayer.scene_sample(layer,px);
          samples++;sampleAt=now+2000;
          if(ok!=0)Send(new {type="wallSample",id=Id,data=Convert.ToBase64String(px)});
        }
        if(now-lastAt>=2000){
          long f=frames();
          Send(new {type="wallRate",id=Id,fps=(int)Math.Round(1000.0*(f-last)/(now-lastAt)),height=H});
          last=f;lastAt=now;
        }
      }
      return true;
    }

    void Share(){
      try{
        var core=owner.board.CoreWebView2;
        if(core.Source!=Api.Base+"/")throw new InvalidOperationException();
        buffer=core.Environment.CreateSharedBuffer((ulong)(W*H*4*2));
        mapping=buffer.FileMappingHandle.DangerousGetHandle();
        if(mapping==IntPtr.Zero||mapping==(IntPtr)(-1))throw new InvalidOperationException();
        core.PostSharedBufferToScript(buffer,CoreWebView2SharedBufferAccess.ReadOnly,
          owner.json.Serialize(new {type="orbitryWallpaper",id=Id,stream=stream,width=W,height=H}));
      }catch{
        if(buffer!=null)buffer.Close();
        buffer=null;mapping=IntPtr.Zero;
        double ratio=Math.Min(1.0,Math.Sqrt(1280.0*720/W/H));
        W=(int)(W*ratio)&~1;H=(int)(H*ratio)&~1;
      }
    }
    public void Start(){new Thread(Render){Name="Orbitry scene",IsBackground=false}.Start();}
    public void Ack(string key,int slot){
      if(key==stream && (slot==0||slot==1))Interlocked.Exchange(ref inUse[slot],0);
    }
    void Pump(IntPtr h){
      uint length=(uint)(W*H*4);
      using(var first=new FrameSurface(W,H,mapping,0))
      using(var second=mapping==IntPtr.Zero?null:new FrameSurface(W,H,mapping,length))
      using(var backup=second==null?new Bitmap(W,H,W*4,PixelFormat.Format32bppRgb,first.Pixels):null)
      using(var encoded=second==null?new MemoryStream(256000):null){
        var timer=Stopwatch.StartNew();
        int failures=0,slot=0,iteration=0;
        WgcReader wgc=null;long wgcSeq=0,lastFrame=0;
        if(second!=null){var ff=WgcReader.Ffmpeg();if(ff!=null){try{wgc=new WgcReader(ff,h,W,H,Fps);}catch{wgc=null;}}}
        try{
        double next=0;
        while(!stop){
          var clock=timer.ElapsedMilliseconds+1;
          if(Parked){
            bool restart=false;
            while(Parked&&!stop){
              if(wgc!=null&&timer.ElapsedMilliseconds-clock>3000){
                wgc.Dispose();wgc=null;restart=true;
              }
              Thread.Sleep(32);
            }
            if(stop)break;
            if(restart&&Owned(h)){
              try{wgc=new WgcReader(WgcReader.Ffmpeg(),h,W,H,Fps);wgcSeq=0;}catch{wgc=null;}
            }
            next=lastFrame=timer.ElapsedMilliseconds;failures=0;
            continue;
          }
          if(!Owned(h))throw new InvalidOperationException();
          if(iteration==20)SceneWindow.KeepInTray(h,exe,title);
          // The shared picture has a fixed size, so a new window shape needs a new scene.
          if(Settled()){Send(new {type="wallResize",id=Id});}
          long pending=Interlocked.Read(ref inUse[slot]);
          if(pending!=0 && clock-pending<1000){Thread.Sleep(2);continue;}
          // The capture rate is fixed when the helper starts, so a new frame rate needs a new helper.
          if(wgc!=null&&wgc.Fps!=Fps){
            bool named=wgc.Named;wgc.Dispose();wgc=null;wgcSeq=0;lastFrame=clock;
            try{wgc=new WgcReader(WgcReader.Ffmpeg(),h,W,H,Fps,named);}catch{}
            continue;
          }
          if(wgc!=null){
            if(!wgc.Alive || clock-lastFrame>4000){
              bool retry=wgc.Named&&wgc.Seq==0;wgc.Dispose();wgc=null; // no frames: fall back to snapshots
              if(retry)try{wgc=new WgcReader(WgcReader.Ffmpeg(),h,W,H,Fps,false);wgcSeq=0;lastFrame=clock;}catch{wgc=null;}
              continue;
            }
            if(!wgc.Take((slot==0?first:second).Pixels,ref wgcSeq)){wgc.Wait(20);continue;}
            lastFrame=clock;
          }
          else if(!(slot==0?first:second).Read(h)){
            if(++failures>100&&!Parked)throw new InvalidOperationException();
            Thread.Sleep(18);continue;
          }
          if(stop)break;
          // A window snapshot of a DirectX window sometimes comes back black (not yet presented).
          // Showing it makes the scene flicker, so keep the previous frame and try again shortly.
          if(wgc==null && Blank((slot==0?first:second).Pixels)){Thread.Sleep(4);continue;}
          // Wallpaper Engine draws a scene layer by layer, and a snapshot can land mid-draw (only the
          // background, or no character), and that state can last a couple of grabs. Such a frame differs
          // sharply from the last one shown: hold it and grab again. Only a change that lasts 150 ms is real.
          Sig((slot==0?first:second).Pixels,cand);
          if(wgc==null && haveShown && clock>relaxUntil && Diff(cand,shown)>Jump){
            if(jumpSince==0)jumpSince=clock;
            if(clock-jumpSince<150){Thread.Sleep(8);continue;}
            relaxUntil=clock+2000; // it was real motion: a fast scene must not stutter, so stop holding for a while
          }
          jumpSince=0;Array.Copy(cand,shown,cand.Length);haveShown=true;
          failures=0;
          Interlocked.Exchange(ref inUse[slot],clock);
          if(second!=null){
            Send(new {type="wallFrame",id=Id,stream=stream,slot=slot});
            slot=1-slot;
          }else{
            encoded.SetLength(0);backup.Save(encoded,ImageFormat.Jpeg);
            Send(new {type="wallFrame",id=Id,stream=stream,slot=0,src="data:image/jpeg;base64,"+Convert.ToBase64String(encoded.GetBuffer(),0,(int)encoded.Length)});
          }
          iteration++;
          if(wgc!=null)continue; // the helper already paces frames; a second timer here only made motion uneven
          int target=second==null?30:Fps;
          double elapsed=timer.Elapsed.TotalMilliseconds;
          next=Math.Max(next+1000.0/target,elapsed-2);
          if(next-elapsed>=1)Thread.Sleep((int)(next-elapsed));
        }
        } finally { if(wgc!=null)wgc.Dispose(); }
      }
    }
    const int Jump=24; // normal motion changes 2-5 between grabs; half-drawn frames 36-142
    readonly int[] shown=new int[192],cand=new int[192];
    bool haveShown;
    long jumpSince,relaxUntil;
    // A 16x12 grid of brightness samples (R+G+B), enough to tell a half-drawn frame from the last good one.
    void Sig(IntPtr px,int[] o){
      int i=0;
      for(int gy=0;gy<12;gy++)for(int gx=0;gx<16;gx++){
        int v=Marshal.ReadInt32(px,((H*(2*gy+1)/24)*W+(W*(2*gx+1)/32))*4);
        o[i++]=(v&255)+((v>>8)&255)+((v>>16)&255);
      }
    }
    static int Diff(int[] a,int[] b){long s=0;for(int i=0;i<a.Length;i++)s+=Math.Abs(a[i]-b[i]);return (int)(s/a.Length);}
    // True when nearly every sampled pixel is pure black: the snapshot missed the frame.
    bool Blank(IntPtr px){
      int dark=0,n=0;
      for(int gy=1;gy<12;gy++)for(int gx=1;gx<16;gx++){
        int v=Marshal.ReadInt32(px,((H*gy/12)*W+(W*gx/16))*4)&0xFFFFFF;
        n++;if(v==0)dark++;
      }
      return dark>=n-2;
    }
    public void Stop(){stop=true;owner.board.Resize-=Resized;CloseLayer();Close();}
    bool Owned(IntPtr h) {
      if(h==IntPtr.Zero || h!=FindWindow(null,title))return false;
      uint pid;GetWindowThreadProcessId(h,out pid);
      return pid!=0 && pid==processId;
    }
    // True when the scene's package lists no sound file. Loose or unreadable scenes count as unknown.
    public bool Silent(){
      try{
        using(var r=new BinaryReader(File.OpenRead(Path.Combine(Path.GetDirectoryName(project),"scene.pkg")))){
          Func<string> text=()=>{int n=r.ReadInt32();if(n<0||n>4096)throw new InvalidDataException();return System.Text.Encoding.UTF8.GetString(r.ReadBytes(n)).ToLowerInvariant();};
          text();int count=r.ReadInt32();
          for(int i=0;i<count;i++){string name=text();r.ReadInt64();if(name.EndsWith(".mp3")||name.EndsWith(".ogg")||name.EndsWith(".wav")||name.EndsWith(".flac"))return false;}
          return true;
        }
      }catch{return false;}
    }
    public string Title{get{return title;}}
    void Close(){
      var h=Interlocked.Exchange(ref handle,IntPtr.Zero);
      if(Owned(h))PostMessage(h,16,IntPtr.Zero,IntPtr.Zero);
    }
    void Send(object message) {
      if(stop)return;
      owner.board.BeginInvoke(new Action(()=>{
        if(!stop && owner.active==this && !owner.board.IsDisposed)owner.Post(message);
      }));
    }
    void Render(){
      try {
        if(stop)return;
        int x=SystemInformation.VirtualScreen.Right+64, y=SystemInformation.VirtualScreen.Top+40;
        string args="-control openWallpaper -file \""+project+"\" -playInWindow \""+title+"\" -width "+W+" -height "+H+" -x "+x+" -y "+y+" -borderless";
        using(Process.Start(new ProcessStartInfo(exe,args){WorkingDirectory=Path.GetDirectoryName(exe),UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden})){}
        // Complete discovery even if cancelled during startup, so the pop-out is closed.
        for(int i=0;i<300;i++){
          var h=FindWindow(null,title);
          if(h!=IntPtr.Zero){
            uint pid;GetWindowThreadProcessId(h,out pid);
            using(var p=Process.GetProcessById((int)pid))
              if(!String.Equals(p.MainModule.FileName,exe,StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException();
            processId=pid;handle=h;SceneWindow.KeepInTray(h,exe,title);break;
          }
          Thread.Sleep(40);
        }
        if(stop)return;
        if(!Owned(handle)||!SetWindowPos(handle,(IntPtr)1,x,y,W,H,16))throw new InvalidOperationException();
        Thread.CurrentThread.IsBackground=true;
        Thread.Sleep(50);
        if(!stop&&!OnGraphicsCard(handle)&&!stop){
          owner.board.Invoke(new Action(Share));
          Pump(handle);
        }
      }catch{
        try{Send(new {type="wallError",id=Id,error="The scene stopped. Start Wallpaper Engine or choose a video."});}catch{}
      }finally{
        CloseLayer();Close();Finished=true;
        if(buffer!=null)try{owner.board.BeginInvoke(new Action(()=>{try{buffer.Close();}catch{}}));}catch{}
      }
    }
  }
}


// Use only the audio session for the verified Wallpaper Engine renderer, never master volume.
static class RendererAudio {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Devices {}
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Enumerator {void Skip(); void GetDefaultAudioEndpoint(int flow,int role,out Device device);}
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Device {void Activate(ref Guid id,int ctx,IntPtr args,[MarshalAs(UnmanagedType.IUnknown)] out object manager);}
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Manager {void Skip();void Skip2();void GetSessionEnumerator(out Sessions sessions);}
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Sessions {void GetCount(out int n);void GetSession(int n,[MarshalAs(UnmanagedType.IUnknown)] out object session);}
  [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Session {
    void State();void Name();void SetName();void Icon();void SetIcon();void Group();void SetGroup();void Register();void Unregister();void Id();void Instance();
    [PreserveSig] int GetProcessId(out uint pid);
  }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Volume {
    void SetMasterVolume(float value,ref Guid ctx);void GetMasterVolume(out float value);
    void SetMute([MarshalAs(UnmanagedType.Bool)]bool value,ref Guid ctx);void GetMute([MarshalAs(UnmanagedType.Bool)]out bool value);
  }
  // Whether Windows has this program muted, or null when it has no sound open. "open" lifts that mute.
  public static bool? Muted(uint pid,bool open){
    var devices=(Enumerator)new Devices(); Device device=null;object manager=null;Sessions sessions=null;
    try {
      devices.GetDefaultAudioEndpoint(0,1,out device);
      Guid key=typeof(Manager).GUID,ctx=Guid.Empty;
      device.Activate(ref key,23,IntPtr.Zero,out manager);
      ((Manager)manager).GetSessionEnumerator(out sessions);
      int n;sessions.GetCount(out n);
      for(int i=0;i<n;i++){
        object entry;sessions.GetSession(i,out entry);
        try {
          uint owner;
          if(((Session)entry).GetProcessId(out owner)!=0||owner!=pid)continue;
          var volume=(Volume)entry;
          bool muted;volume.GetMute(out muted);
          if(muted&&open){volume.SetMute(false,ref ctx);muted=false;}
          return muted;
        }finally{Marshal.ReleaseComObject(entry);}
      }
      return null;
    }finally{
      foreach(object obj in new object[]{sessions,manager,device,devices})if(obj!=null)Marshal.ReleaseComObject(obj);
    }
  }
}
