// Orbitry desktop host and usage panel. Rebuild from the install folder with Build-Orbitry.ps1.
using System;
using System.IO;
using System.Net;
using System.Text;
using System.Linq;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Diagnostics;
using System.Threading;
using System.Globalization;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;

[assembly:System.Reflection.AssemblyTitle("Orbitry")]
[assembly:System.Reflection.AssemblyProduct("Orbitry")]
[assembly:System.Reflection.AssemblyDescription("Codex and Claude workspace")]
[assembly:System.Reflection.AssemblyVersion("1.5.0.0")]

static class Api {
  public static readonly string Session = Guid.NewGuid().ToString("N")+Guid.NewGuid().ToString("N");
  public const string Base = "http://127.0.0.1:47821";
  static JavaScriptSerializer js = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
  public static string Get(string path, int timeout) {
    try {
      var req = (HttpWebRequest)WebRequest.Create(Base + path); req.AllowAutoRedirect=false; if(path!="/ping") req.Headers["X-Orbitry-Session"]=Session; req.Timeout = timeout; req.ReadWriteTimeout = timeout; req.Proxy = null;
      using (var res = req.GetResponse()) using (var r = new StreamReader(res.GetResponseStream(), Encoding.UTF8)) return r.ReadToEnd();
    } catch { return null; }
  }
  public static void Post(string path, string json = "{}") {
    try { var req = (HttpWebRequest)WebRequest.Create(Base + path); req.AllowAutoRedirect=false;req.Headers["X-Orbitry-Session"]=Session;req.Method = "POST"; req.ContentType = "application/json"; req.Headers["x-launcher"] = "1"; req.Proxy = null; req.Timeout = 3000; var b = Encoding.UTF8.GetBytes(json); req.ContentLength = b.Length; using (var s = req.GetRequestStream()) s.Write(b, 0, b.Length); req.GetResponse().Close(); } catch { }
  }
  // True while anything answers on the server's port, also when it is too busy to reply.
  public static bool Listening() {
    try { using (var c = new System.Net.Sockets.TcpClient()) { c.Connect("127.0.0.1", 47821); return true; } } catch { return false; }
  }
  // Set once Orbitry is closing, so its server is not started again.
  public static volatile bool Closing;
  public static object Parse(string s) { try { return s == null ? null : js.DeserializeObject(s); } catch { return null; } }
  public static object G(object o, params string[] p) { foreach (var k in p) { var d = o as Dictionary<string, object>; if (d == null || !d.TryGetValue(k, out o)) return null; } return o; }
  public static string S(object o, params string[] p) { var v = G(o, p); return v == null ? "" : Convert.ToString(v, CultureInfo.InvariantCulture); }
  public static double N(object o, params string[] p) { var v = G(o, p); if (v == null) return double.NaN; try { return Convert.ToDouble(v, CultureInfo.InvariantCulture); } catch { return double.NaN; } }
  public static bool B(object o, params string[] p) { var v = G(o, p); return v is bool && (bool)v; }
}

static class Win {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h, int i, int v);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool ReleaseCapture();
  [DllImport("user32.dll")] static extern IntPtr PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  const int GWL_STYLE = -16, WS_CAPTION = 0x00C00000, WS_THICKFRAME = 0x00040000, WS_MINMAX = 0x00030000, WS_SYSMENU = 0x00080000;
  const uint SWP_FRAMECHANGED = 0x20, SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, SWP_NOMOVE = 0x2, SWP_NOSIZE = 0x1;
  public static Rectangle Work; public static string PlaceFile; static IntPtr fitted = IntPtr.Zero; static string lastSaved = "";
  public static IntPtr Find() {
    IntPtr found = IntPtr.Zero; uint me = (uint)Process.GetCurrentProcess().Id;
    EnumWindows((h, l) => { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); uint pid; GetWindowThreadProcessId(h, out pid); if (pid != me && IsWindowVisible(h) && (sb.ToString().StartsWith("Orbitry")||sb.ToString().StartsWith("Tandem"))) { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
  static Rectangle Rect(IntPtr h) { RECT r; GetWindowRect(h, out r); return Rectangle.FromLTRB(r.L, r.T, r.R, r.B); }
  // Edge app windows always draw a title bar. Take the caption off but keep the resize frame and min/max,
  // so Snap, Alt+Tab, the taskbar and resizing all behave like any Windows app. Size and place are remembered.
  public static void Borderless() {
    var h = Find(); if (h == IntPtr.Zero) return;
    int st = GetWindowLong(h, GWL_STYLE);
    if (!IsIconic(h) && Rect(h) == Screen.FromHandle(h).Bounds && !IsZoomed(h)) return; // F11 full screen
    int want = (st & ~WS_CAPTION) | WS_THICKFRAME | WS_MINMAX | WS_SYSMENU;
    if (st != want) { SetWindowLong(h, GWL_STYLE, want); SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, SWP_FRAMECHANGED | SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE); }
    if (h != fitted) { fitted = h; Restore(h); return; }
    if (IsIconic(h)) return;
    var r = Rect(h); string cur = IsZoomed(h) ? "max" : r.X + "," + r.Y + "," + r.Width + "," + r.Height;
    if (cur != lastSaved) { lastSaved = cur; try { File.WriteAllText(PlaceFile, cur); } catch { } }
  }
  static void Restore(IntPtr h) {
    string saved = ""; try { saved = File.ReadAllText(PlaceFile).Trim(); } catch { }
    var p = saved.Split(','); int x, y, w, hh;
    if (p.Length == 4 && int.TryParse(p[0], out x) && int.TryParse(p[1], out y) && int.TryParse(p[2], out w) && int.TryParse(p[3], out hh) && w > 400 && hh > 300 && Screen.AllScreens.Any(sc => sc.WorkingArea.IntersectsWith(new Rectangle(x, y, w, hh)))) {
      ShowWindow(h, 9); SetWindowPos(h, IntPtr.Zero, x, y, w, hh, SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
    } else { ShowWindow(h, 9); SetWindowPos(h, IntPtr.Zero, Work.X, Work.Y, Work.Width, Work.Height, SWP_NOZORDER | SWP_NOACTIVATE); ShowWindow(h, 3); }
  }
  public static void Command(string c) {
    var h = Find(); if (h == IntPtr.Zero) return;
    if (c == "min") ShowWindow(h, 6);
    else if (c == "max") ShowWindow(h, IsZoomed(h) ? 9 : 3);
    else if (c == "drag") { ReleaseCapture(); PostMessage(h, 0x0112, (IntPtr)0xF012, IntPtr.Zero); } // native move: Snap and dragging out of maximized work
  }
  public static bool RestoreBoard() {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); if (IsWindowVisible(h) && (sb.ToString().StartsWith("Orbitry")||sb.ToString().StartsWith("Tandem"))) { found = h; return false; } return true; }, IntPtr.Zero);
    if (found == IntPtr.Zero) return false;
    ShowWindow(found, 9); SetForegroundWindow(found); return true;
  }
}

// The board's own app window: borderless, but with real Windows behaviour (Snap, resize edges, taskbar, Alt+Tab).
class Host : Form {
  protected override bool ShowWithoutActivation { get {return true;} }
  [DllImport("user32.dll")] static extern bool ReleaseCapture();
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
  [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint what);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window,int attr,ref int value,int size);
  protected override void OnHandleCreated(EventArgs e){
    base.OnHandleCreated(e);
    try{
      int dark=1,flat=3,none=-2,caption=0x100e0d;
      DwmSetWindowAttribute(Handle,20,ref dark,4);
      DwmSetWindowAttribute(Handle,33,ref flat,4);
      DwmSetWindowAttribute(Handle,34,ref none,4);
      DwmSetWindowAttribute(Handle,35,ref caption,4);
    }catch{}
  }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct NCCALCSIZE_PARAMS { public RECT r0, r1, r2; public IntPtr pos; }
  Microsoft.Web.WebView2.WinForms.WebView2 wv; string placeFile, dataDir; Rectangle work; bool full; Rectangle beforeFull; FormWindowState stateBeforeFull;
  System.Windows.Forms.Timer saveT = new System.Windows.Forms.Timer { Interval = 600 };
  public bool Failed;
  static readonly Color BG = Color.FromArgb(12, 12, 15);
  public Host(Rectangle workArea, string root) {
    work = workArea; placeFile = Path.Combine(root, "board", "window.txt"); dataDir = Path.Combine(root, "board", "webview-data");
    Text = "Orbitry"; BackColor = BG; StartPosition = FormStartPosition.Manual; FormBorderStyle = FormBorderStyle.Sizable; MinimumSize = new Size(900, 560);
    try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
    Bounds = new Rectangle(work.X + work.Width / 10, work.Y + work.Height / 10, work.Width * 4 / 5, work.Height * 4 / 5);
    string saved = ""; try { saved = File.ReadAllText(placeFile).Trim(); } catch { }
    var p = saved.Split(','); int x, y, w, h;
    if (p.Length >= 4 && int.TryParse(p[0], out x) && int.TryParse(p[1], out y) && int.TryParse(p[2], out w) && int.TryParse(p[3], out h) && w >= 900 && h >= 560 && work.Contains(new Point(x+w/2,y+h/2))) {
      w=Math.Min(w,work.Width);h=Math.Min(h,work.Height);
      Bounds = new Rectangle(Math.Max(work.Left,Math.Min(x,work.Right-w)),Math.Max(work.Top,Math.Min(y,work.Bottom-h)),w,h); if (p.Length > 4 && p[4] == "max") WindowState = FormWindowState.Maximized; }
    else WindowState = FormWindowState.Maximized;
    wv = new Microsoft.Web.WebView2.WinForms.WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BG };
    wv.CreationProperties = new Microsoft.Web.WebView2.WinForms.CoreWebView2CreationProperties { UserDataFolder = dataDir, AdditionalBrowserArguments = "--disable-features=msEdgeComposeInlineStartWriting,msEdgeComposeInlineNewUX,msEdgeComposeInlineMiniMenu,msInlineComposeWebUI,msEdgeComposeNext,msUndersideButton,Translate" };
    Controls.Add(wv);
    saveT.Tick += (s, e) => { saveT.Stop(); SavePlace(); };
    Resize += (s, e) => { Visible2(WindowState != FormWindowState.Minimized); saveT.Stop(); saveT.Start(); };
    Move += (s, e) => { saveT.Stop(); saveT.Start(); };
    // Every way of closing the window stops the server too, which then answers with "quit". Windows calls a close that
    // comes from another program TaskManagerClosing. Without an answer, leave anyway: ending also ends the server.
    FormClosing += (s, e) => {
      SavePlace();
      if (e.CloseReason != CloseReason.UserClosing && e.CloseReason != CloseReason.TaskManagerClosing) return;
      e.Cancel = true; Api.Closing = true;
      ThreadPool.QueueUserWorkItem(_ => Api.Post("/quit"));
      var late = new System.Windows.Forms.Timer { Interval = 5000 }; late.Tick += (o, tick) => { late.Stop(); Application.Exit(); }; late.Start();
    };
    Load += async (s, e) => {
      try {
        await wv.EnsureCoreWebView2Async(null);
        var core=wv.CoreWebView2;
        core.AddWebResourceRequestedFilter(Api.Base+"/*",Microsoft.Web.WebView2.Core.CoreWebView2WebResourceContext.All);
        core.AddWebResourceRequestedFilter("http://127.0.0.1:47822/*",Microsoft.Web.WebView2.Core.CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (sender,ev)=>{
          var uri=ev.Request.Uri;
          if(uri.StartsWith(Api.Base+"/",StringComparison.Ordinal)||uri.StartsWith("http://127.0.0.1:47822/",StringComparison.Ordinal))
            ev.Request.Headers.SetHeader("X-Orbitry-Session",Api.Session);
        };
        var st = wv.CoreWebView2.Settings;
        st.AreDefaultContextMenusEnabled = false; st.AreDevToolsEnabled = false; st.IsStatusBarEnabled = false; st.IsZoomControlEnabled = false;
        st.AreBrowserAcceleratorKeysEnabled = false; st.IsGeneralAutofillEnabled = false; st.IsPasswordAutosaveEnabled = false; st.IsNonClientRegionSupportEnabled = false; // With it on, every tiny change in the top bar (a clock digit, a pressed button) stalled the window for 200 ms.
        Quiet.Apply(core,Api.Base);
        await core.AddScriptToExecuteOnDocumentCreatedAsync("window.orbitryHost={popout:1,awake:1}"); // What this version of the app can do for the page.
        // Saving a file: into Downloads, without the browser's list. The page says where it went.
        core.DownloadStarting += (o,m)=>{
          m.Handled=true;var file=m.DownloadOperation;
          file.StateChanged += (f1,f2)=>{
            if(file.State==Microsoft.Web.WebView2.Core.CoreWebView2DownloadState.InProgress)return;
            try{core.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {type="saved",path=file.State==Microsoft.Web.WebView2.Core.CoreWebView2DownloadState.Completed?file.ResultFilePath:""}));}catch{}
          };
        };
        var page = new PageView(this,wv,Path.Combine(root,"board","display-profile"));
        var wallpaper = new Wallpaper(wv);
        var computer = new ComputerControl(wv);
        Application.ApplicationExit += (o,m)=>wallpaper.Dispose();
        FormClosed += (o,m)=>wallpaper.Dispose();
        wv.CoreWebView2.ProcessFailed += (o,m)=>wallpaper.Dispose();
        wv.CoreWebView2.NavigationStarting += (o,m) => {
          if(m.Uri!=Api.Base+"/") {m.Cancel=true;return;}
          computer.Clear(); page.Clear(); wallpaper.Dispose();
        };
        st.AreDefaultScriptDialogsEnabled=false;
        wv.CoreWebView2.WebMessageReceived += (o,m)=>{
          if(m.Source!=Api.Base+"/") return;
          string c="";try{c=m.TryGetWebMessageAsString();}catch{return;}
          if(c=="files:shared"||c=="files:codex"||c=="files:claude"){
            var paths=new System.Collections.Generic.List<string>();
            if(m.AdditionalObjects!=null)foreach(var obj in m.AdditionalObjects){
              var f=obj as Microsoft.Web.WebView2.Core.CoreWebView2File;
              if(f!=null && !String.IsNullOrEmpty(f.Path) && paths.Count<10)paths.Add(f.Path);
            }
            wv.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {type="draftFiles",key=c.Substring(6),paths=paths}));
            return;
          }
          if(c=="awake:1"||c=="awake:0"){SetThreadExecutionState(c=="awake:1"?0x80000001:0x80000000);return;} // Windows forgets it by itself when Orbitry ends.
          if(c=="pop"){Pop(root);return;}
          if(c.StartsWith("display:")){page.Handle(c.Substring(8));return;}
          if(c.StartsWith("pc:")){computer.Handle(c.Substring(3));return;}
          if(c.StartsWith("wall:")){wallpaper.Handle(c.Substring(5));return;}
          Command(c);
        };
        wv.CoreWebView2.NewWindowRequested += (o,m)=>{m.Handled=true;Uri u;
          if(!m.IsUserInitiated || !Uri.TryCreate(m.Uri,UriKind.Absolute,out u) || (u.Scheme!="http" && u.Scheme!="https"))return;
          try{wv.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {type="openSite",url=u.AbsoluteUri}));}catch{}
        };
        wv.CoreWebView2.DocumentTitleChanged += (o, m) => { Text = wv.CoreWebView2.DocumentTitle; };
        wv.CoreWebView2.NavigationCompleted += (o,m)=>{
          Visible2(WindowState!=FormWindowState.Minimized);
          if(m.IsSuccess||m.WebErrorStatus==Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.OperationCanceled)return;
          var again=new System.Windows.Forms.Timer{Interval=1000};again.Tick+=(t1,t2)=>{again.Dispose();try{core.Navigate(Api.Base+"/");}catch{}};again.Start();
        };
        wv.CoreWebView2.Navigate(Api.Base + "/");
      } catch (Exception ex) { Failed = true; File.WriteAllText(Path.Combine(Path.GetDirectoryName(placeFile), "webview-error.txt"), ex.ToString()); Hide(); NoBrowser(); }
    };
  }
  // Without WebView2 there is nothing to show Orbitry in.
  void NoBrowser(){
    if(Notice.Choose(null,"Orbitry","Orbitry could not open its window. It needs Microsoft Edge WebView2, which is missing or broken on this PC.\n\nInstall it, then open Orbitry again.",new[]{"Close","Get WebView2"},1,0)==1)
      try{using(Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/"){UseShellExecute=true})){}}catch{}
    Api.Closing=true;ThreadPool.QueueUserWorkItem(_=>Api.Post("/quit"));
    var late=new System.Windows.Forms.Timer{Interval=1500};late.Tick+=(o,e)=>{late.Stop();Application.Exit();};late.Start();
  }
  // Dragging: the page stops drawing the wallpaper and animations until the window is let go.
  bool dragging;
  void Moving(bool on) { try { if (wv != null && wv.CoreWebView2 != null) wv.CoreWebView2.ExecuteScriptAsync("window.__hostMoving && __hostMoving(" + (on ? "true" : "false") + ")"); } catch { } }
  // The top bar must stay where the mouse can reach it: below the screen's top edge, above the taskbar, and partly on screen sideways.
  void KeepReachable() {
    if (full || WindowState != FormWindowState.Normal) return;
    var b = Bounds; var a = Screen.FromPoint(new Point(b.X + b.Width / 2, b.Y + 20)).WorkingArea;
    int h = Math.Min(b.Height, Math.Max(MinimumSize.Height, a.Height)), y = Math.Max(a.Top, Math.Min(b.Y, a.Bottom - 80)), x = Math.Max(a.Left - b.Width + 240, Math.Min(b.X, a.Right - 240));
    if (x != b.X || y != b.Y || h != b.Height) Bounds = new Rectangle(x, y, b.Width, h);
  }
  void Visible2(bool v) { try { if (wv.CoreWebView2 != null) wv.CoreWebView2.ExecuteScriptAsync("window.__hostVisible && __hostVisible(" + (v ? "true" : "false") + ","+((WindowState==FormWindowState.Normal&&!full)?"true":"false")+")"); } catch { } }
  void SavePlace() { if (WindowState == FormWindowState.Minimized || full) return; var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; try { File.WriteAllText(placeFile, r.X + "," + r.Y + "," + r.Width + "," + r.Height + (WindowState == FormWindowState.Maximized ? ",max" : "")); } catch { } }
  // Windows moves or resizes the window itself, so Snap works. It runs after the page's message is finished, and only while the button is still down.
  void Grab(int part) {
    BeginInvoke(new Action(() => {
      if (GetAsyncKeyState(GetSystemMetrics(23) != 0 ? 2 : 1) >= 0) return;
      var p = Cursor.Position; ReleaseCapture(); SendMessage(Handle, 0xA1, (IntPtr)part, (IntPtr)((p.Y << 16) | (p.X & 0xFFFF)));
    }));
  }
  PopOut pop;
  void Pop(string root) {
    if(pop!=null&&!pop.IsDisposed){if(pop.WindowState==FormWindowState.Minimized)pop.WindowState=FormWindowState.Normal;pop.Activate();return;}
    pop=new PopOut(wv.CoreWebView2.Environment,Path.Combine(root,"board","popout.txt"),Icon);pop.Show();
  }
  public void Command(string c) {
    if (c == "min") WindowState = FormWindowState.Minimized;
    else if (c == "max") { if (full) Command("full"); WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; }
    else if (c.StartsWith("sizing:") && !full && WindowState==FormWindowState.Normal) {
      int border;
      if(int.TryParse(c.Substring(7),out border)&&border>=10&&border<=17){
        Grab(border);
      }
    }
    else if (c == "drag" && !full) Grab(2);
    else if (c == "full") {
      if (!full) { stateBeforeFull = WindowState; beforeFull = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; full = true; WindowState = FormWindowState.Normal; Bounds = Screen.FromControl(this).Bounds; }
      else { full = false; Bounds = beforeFull; WindowState = stateBeforeFull; }
      Visible2(true);
    }
    else if (c == "show") { Show(); if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; KeepReachable(); Activate(); }
    else if (c == "quit") { SavePlace(); Application.Exit(); }
  }
  // No title bar: the client area covers the whole window. Edges stay resizable, and Snap/maximize keep working.
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x83 && m.WParam != IntPtr.Zero) { // WM_NCCALCSIZE
      if (WindowState == FormWindowState.Maximized && !full) {
        var p = (NCCALCSIZE_PARAMS)Marshal.PtrToStructure(m.LParam, typeof(NCCALCSIZE_PARAMS));
        int bx = GetSystemMetrics(32) + GetSystemMetrics(92), by = GetSystemMetrics(33) + GetSystemMetrics(92);
        p.r0.L += bx; p.r0.T += by; p.r0.R -= bx; p.r0.B -= by; Marshal.StructureToPtr(p, m.LParam, false);
      }
      m.Result = IntPtr.Zero; return;
    }
    if (m.Msg == 0x84 && WindowState == FormWindowState.Normal && !full) { // WM_NCHITTEST: resize from the 5 px edge
      var pt = PointToClient(new Point((short)((long)m.LParam & 0xFFFF), (short)(((long)m.LParam >> 16) & 0xFFFF))); int e = 6;
      bool l = pt.X < e, r = pt.X >= ClientSize.Width - e, t = pt.Y < e, b = pt.Y >= ClientSize.Height - e;
      int hit = t && l ? 13 : t && r ? 14 : b && l ? 16 : b && r ? 17 : l ? 10 : r ? 11 : t ? 12 : b ? 15 : 1;
      m.Result = (IntPtr)hit; return;
    }
    // While dragging, telling the browser about every step takes longer than the step itself, so it hears once, at the end.
    // WINDOWPOS: two handles, x, y, width, height. A change of size (Snap, leaving maximized) always goes through.
    if (m.Msg == 0x47 && dragging && Marshal.ReadInt32(m.LParam, 2 * IntPtr.Size + 8) == Width && Marshal.ReadInt32(m.LParam, 2 * IntPtr.Size + 12) == Height) { m.Result = IntPtr.Zero; return; }
    base.WndProc(ref m);
    if (m.Msg == 0x231) { dragging = true; Moving(true); } // the user starts to move or resize
    else if (m.Msg == 0x232) { dragging = false; UpdateBounds(); Moving(false); KeepReachable(); }
    else if (m.Msg == 0x7E && IsHandleCreated) BeginInvoke(new Action(KeepReachable)); // a screen was added, removed or changed
  }
}

// The small window in the corner while Orbitry is minimized: what each chat is doing, and which one needs you.
class Mini : Form {
  sealed class Item { public string Id="",Name="",Who="",Doing="",State="work"; public double Since; public Rectangle Box; }
  object data; Rectangle area; int frame, hover=-2; bool down, moved, dismissed, placed; Point from; readonly string placeFile; readonly float k;
  double target=1; string accentHex="";
  readonly System.Windows.Forms.Timer anim=new System.Windows.Forms.Timer();
  readonly Font fName,fText,fBold,fHead;
  readonly List<Item> items=new List<Item>(); readonly List<string> meters=new List<string>();
  int more; Rectangle closeBox;
  static readonly Color bg=Color.FromArgb(23,24,28),fg=Color.FromArgb(240,240,244),dim=Color.FromArgb(158,160,171),amber=Color.FromArgb(242,196,109),red=Color.FromArgb(255,125,110),green=Color.FromArgb(121,215,154);
  Color acc=Color.FromArgb(157,179,212);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window,int attr,ref int value,int size);

  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ExStyle |= 0x08000000 | 0x80; return cp; } } // no-activate, tool window
  int P(double v) { return (int)Math.Round(v*k); }

  public Mini(Rectangle workArea, string placeFile) {
    this.placeFile=placeFile; area=workArea;
    using(var g=Graphics.FromHwnd(IntPtr.Zero))k=Math.Max(1f,g.DpiX/96f);
    fName=new Font("Segoe UI Semibold",13.5f*k,GraphicsUnit.Pixel); fText=new Font("Segoe UI",12f*k,GraphicsUnit.Pixel); fBold=new Font("Segoe UI Semibold",12f*k,GraphicsUnit.Pixel); fHead=new Font("Segoe UI Semibold",12.5f*k,GraphicsUnit.Pixel);
    AutoScaleMode=AutoScaleMode.None; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; StartPosition = FormStartPosition.Manual;
    BackColor = bg; DoubleBuffered = true; Size = new Size(P(340), P(96)); Text="Orbitry status";
    Location = new Point(area.Right - Width - P(16), area.Bottom - Height - P(16));
    try { var v=File.ReadAllText(placeFile).Split(','); int x=int.Parse(v[0]), b=int.Parse(v[1]); var at=new Point(x+Width/2,b-P(20)); if(Screen.AllScreens.Any(q=>q.WorkingArea.Contains(at))){ Location=new Point(x,b-Height); placed=true; } } catch { }
    anim.Interval = 60; anim.Tick += (s, e) => Step();
    MouseDown += (s, e) => { if (e.Button == MouseButtons.Left) { down = true; moved = false; from = e.Location; } };
    MouseMove += (s, e) => {
      if (down && (moved || Math.Abs(e.X - from.X) + Math.Abs(e.Y - from.Y) > 4)) { moved = true; Location = Snap(new Point(Location.X + e.X - from.X, Location.Y + e.Y - from.Y)); return; }
      int h=Hit(e.Location); if(h!=hover){hover=h;Cursor=h==-2?Cursors.Default:Cursors.Hand;Invalidate();}
    };
    MouseLeave += (s, e) => { hover=-2; Invalidate(); };
    MouseUp += (s, e) => {
      bool drag=moved; down = false; moved = false; if (e.Button != MouseButtons.Left) return;
      if (drag) { placed=true; try { File.WriteAllText(placeFile, Left+","+Bottom); } catch { } return; }
      int h=Hit(e.Location);
      if(h==-1){ dismissed=true; Hide(); return; }
      string id=h>=0?items[h].Id:"";
      ThreadPool.QueueUserWorkItem(_=>Api.Post("/open", id.Length>0?"{\"chat\":\""+id+"\"}":"{}"));
      Win.RestoreBoard();
    };
  }
  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e); int round=2,line=0x3f3a38,rc=-1;
    try { rc=DwmSetWindowAttribute(Handle,33,ref round,4); DwmSetWindowAttribute(Handle,34,ref line,4); } catch { }
    if(rc!=0)Clip2(); // Before Windows 11 the corners are cut here instead.
    rounded=rc==0;
  }
  bool rounded;
  void Clip2() { var old=Region; using(var p=Round(new RectangleF(0,0,Width,Height),P(8)))Region=new Region(p); if(old!=null)old.Dispose(); }
  // -1 the close button, 0.. a chat, -3 anywhere else (opens Orbitry).
  int Hit(Point p) { if(!ClientRectangle.Contains(p))return -2; if(closeBox.Contains(p))return -1; for(int i=0;i<items.Count;i++)if(items[i].Box.Contains(p))return i; return -3; }
  Point Snap(Point p) {
    var a=Screen.FromPoint(new Point(p.X+Width/2,p.Y+Height/2)).WorkingArea; int m=P(16),near=P(14),x=p.X,y=p.Y;
    if(Math.Abs(x-(a.Left+m))<near)x=a.Left+m; else if(Math.Abs(x+Width-(a.Right-m))<near)x=a.Right-m-Width;
    if(Math.Abs(y-(a.Top+m))<near)y=a.Top+m; else if(Math.Abs(y+Height-(a.Bottom-m))<near)y=a.Bottom-m-Height;
    return new Point(x,y);
  }
  // Moves only while something works or the window fades in. The rest of the time nothing is drawn.
  void Step() {
    if(!Visible){anim.Stop();return;}
    if(Opacity<target-0.01)Opacity=Math.Min(target,Opacity+0.2); else if(Opacity>target+0.01)Opacity=target;
    bool live=items.Any(x=>x.State=="work"||x.State=="ask"); if(live){frame++;Invalidate();} else if(Math.Abs(Opacity-target)<0.02)anim.Stop();
  }
  public void Appear() { if(dismissed||Visible||Api.B(data,"mini","off"))return; Opacity=0; Show(); anim.Start(); }
  public void Leave() { dismissed=false; if(Visible)Hide(); }
  public void SetData(object d) {
    data = d; items.Clear(); meters.Clear(); more=0;
    var mini=Api.G(d,"mini"); string hex=Api.S(mini,"accent"); if(hex.Length==7&&hex!=accentHex)try{acc=ColorTranslator.FromHtml(hex);accentHex=hex;}catch{}
    double see=Api.N(mini,"see"); target=double.IsNaN(see)?1:see/100; if(Api.B(mini,"off")&&Visible)Hide();
    var rows=Api.G(mini,"rows") as object[] ?? new object[0]; string said="";
    foreach(var r in rows){ var it=new Item{Id=Api.S(r,"id"),Name=Api.S(r,"name"),Who=Api.S(r,"who"),Doing=Api.S(r,"doing"),State=Api.S(r,"state"),Since=Api.N(r,"since")}; items.Add(it); said+=it.Who+","; }
    more=double.IsNaN(Api.N(mini,"more"))?0:(int)Api.N(mini,"more");
    foreach(var a in new[]{"codex","claude"}){
      string name=a=="codex"?"Codex":"Claude"; bool busy=Api.B(d,a,"busy"), five=!double.IsNaN(Api.N(d,a,"usage","five")), week=!double.IsNaN(Api.N(d,a,"usage","week"));
      // Working outside a chat, for example for Discord or a schedule.
      if(busy&&said.IndexOf(name,StringComparison.OrdinalIgnoreCase)<0&&items.Count<5)items.Add(new Item{Name=name,Doing=Api.B(d,a,"compacting")?"Making room in its context":Api.S(d,a,"activity").Length>0?Api.S(d,a,"activity"):"Working",Since=Api.N(d,a,"started")});
      if((mini==null||Api.B(mini,"limits"))&&(five||week)&&(busy||said.Contains(name)||Api.S(d,a,"usage","limited").Length>0||Api.N(d,a,"usage","five")>=0.8||Api.N(d,a,"usage","week")>=0.8))meters.Add(a);
    }
    Arrange(); if(items.Any(x=>x.State=="work"||x.State=="ask")||Math.Abs(Opacity-target)>0.02){if(Visible)anim.Start();} Invalidate();
  }
  void Arrange() {
    int y=P(38); foreach(var it in items){it.Box=new Rectangle(P(6),y,Width-P(12),P(46));y+=P(48);}
    if(items.Count==0)y+=P(30); if(more>0)y+=P(20);
    if(meters.Count>0)y+=P(9)+meters.Count*P(24); y+=P(6);
    closeBox=new Rectangle(Width-P(34),P(6),P(26),P(26));
    if(y==Height)return; var wa=Screen.FromRectangle(Bounds).WorkingArea;
    bool top=placed&&Top-wa.Top<wa.Bottom-Bottom; // Near the top it grows down, otherwise up.
    SetBounds(Left,top?Top:Math.Max(wa.Top,Bottom-y),Width,y); if(!rounded)Clip2();
  }
  static GraphicsPath Round(RectangleF r, float rad) { var p = new GraphicsPath(); float d = rad * 2; p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p; }
  const TextFormatFlags TF=TextFormatFlags.NoPadding|TextFormatFlags.EndEllipsis|TextFormatFlags.SingleLine|TextFormatFlags.NoPrefix|TextFormatFlags.VerticalCenter;
  int W(string s, Font f) { return TextRenderer.MeasureText(s,f,Size.Empty,TextFormatFlags.NoPadding|TextFormatFlags.NoPrefix|TextFormatFlags.SingleLine).Width; }
  void T(Graphics g,string s,Font f,Color c,int x,int y,int w,int h) { if(w>0)TextRenderer.DrawText(g,s,f,new Rectangle(x,y,w,h),c,TF); }
  void Fill(Graphics g, Color c, float x, float y, float w, float h, float r) { using(var b=new SolidBrush(c))using(var p=Round(new RectangleF(x,y,w,h),r))g.FillPath(b,p); }
  static string Time(double ms) { int s=(int)Math.Max(0,ms/1000); return s<60?s+"s":s<3600?s/60+"m "+(s%60).ToString("00")+"s":s/3600+"h "+(s/60%60)+"m"; }

  protected override void OnPaint(PaintEventArgs e) {
    var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; g.Clear(bg);
    if(!rounded)using (var pen = new Pen(Color.FromArgb(48, 255, 255, 255))) using (var p = Round(new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f), P(8))) g.DrawPath(pen, p);
    int asks=items.Count(x=>x.State=="ask"), works=items.Count(x=>x.State=="work");
    using(var a=new Pen(Color.FromArgb(238,240,246),1.8f*k))g.DrawEllipse(a,P(12),P(13),P(11),P(11)); using(var a=new Pen(acc,1.8f*k))g.DrawEllipse(a,P(18.5),P(13),P(11),P(11));
    string head=data==null?"Starting…":asks>0?(asks==1?"A chat needs you":asks+" chats need you"):works>0?(works==1?"1 working":works+" working"):items.Any(x=>x.State=="failed")?"Something stopped":items.Count>0?"All done":"Nothing running";
    T(g,"Orbitry",fHead,fg,P(38),P(6),P(60),P(26)); int hx=P(38)+W("Orbitry",fHead)+P(8); T(g,head,fText,asks>0?amber:dim,hx,P(6),closeBox.Left-hx-P(4),P(26));
    if(hover==-1)Fill(g,Color.FromArgb(30,255,255,255),closeBox.X,closeBox.Y,closeBox.Width,closeBox.Height,P(4));
    using(var x=new Pen(hover==-1?fg:dim,1.4f*k)){float cx=closeBox.X+closeBox.Width/2f,cy=closeBox.Y+closeBox.Height/2f,r=3.6f*k;g.DrawLine(x,cx-r,cy-r,cx+r,cy+r);g.DrawLine(x,cx+r,cy-r,cx-r,cy+r);}
    int y=P(38); double now=Api.N(data,"now");
    if(items.Count==0){T(g,"Select to open Orbitry",fText,dim,P(14),y,Width-P(28),P(24));y+=P(30);}
    for(int i=0;i<items.Count;i++){
      var it=items[i];var b=it.Box; var c=it.State=="ask"?amber:it.State=="failed"?red:it.State=="done"?green:acc;
      if(hover==i)Fill(g,Color.FromArgb(20,255,255,255),b.X,b.Y,b.Width,b.Height,P(5)); else if(it.State=="ask")Fill(g,Color.FromArgb(20+(int)(12*(0.5+0.5*Math.Sin(frame*0.15))),amber),b.X,b.Y,b.Width,b.Height,P(5));
      float mx=b.X+P(15), my=b.Y+P(15), mr=5.2f*k;
      if(it.State=="work"){using(var p=new Pen(Color.FromArgb(60,c),1.8f*k))g.DrawEllipse(p,mx-mr,my-mr,mr*2,mr*2);using(var p=new Pen(c,1.8f*k))g.DrawArc(p,mx-mr,my-mr,mr*2,mr*2,frame*18%360,110);}
      else if(it.State=="done"){using(var p=new Pen(c,1.8f*k))g.DrawLines(p,new[]{new PointF(mx-4*k,my),new PointF(mx-1*k,my+3.2f*k),new PointF(mx+4.6f*k,my-3.6f*k)});}
      else {using(var q=new SolidBrush(c))g.FillEllipse(q,mx-4*k,my-4*k,8*k,8*k);}
      int tx=b.X+P(30), right=b.Right-P(10); string when=double.IsNaN(it.Since)||it.Since<=0||double.IsNaN(now)?"":it.State=="work"?Time(now-it.Since):it.State=="ask"?"":now-it.Since<60000?"just now":Time(now-it.Since)+" ago";
      int ww=W(when,fText); T(g,when,fText,dim,right-ww,b.Y+P(5),ww+P(2),P(20));
      T(g,it.Name,fName,fg,tx,b.Y+P(5),right-ww-P(8)-tx,P(20));
      string who=it.Who.Length>0?it.Who+" · ":""; int hw=Math.Min(W(who,fText),(right-tx)/2); T(g,who,fText,dim,tx,b.Y+P(24),hw+P(1),P(18));
      T(g,it.Doing,it.State=="ask"?fBold:fText,it.State=="work"?Color.FromArgb(205,207,215):c,tx+hw+(who.Length>0?P(4):0),b.Y+P(24),right-tx-hw-P(4),P(18));
      y=b.Bottom+P(2);
    }
    if(more>0){T(g,"and "+more+" more",fText,dim,P(36),y,Width-P(50),P(18));y+=P(20);}
    if(meters.Count>0){
      using(var p=new Pen(Color.FromArgb(26,255,255,255)))g.DrawLine(p,P(14),y+P(4),Width-P(14),y+P(4)); y+=P(9);
      foreach(var a in meters){
        T(g,a=="codex"?"Codex":"Claude",fText,fg,P(14),y,P(50),P(22)); int half=(Width-P(28)-P(52)-P(12))/2;
        Meter(g,"5h",Api.N(data,a,"usage","five"),P(66),y,half); Meter(g,"week",Api.N(data,a,"usage","week"),P(66)+half+P(12),y,half); y+=P(24);
      }
    }
  }
  void Meter(Graphics g,string label,double v,int x,int y,int w) {
    int lw=W(label,fText); T(g,label,fText,dim,x,y,lw+P(2),P(22)); string n=double.IsNaN(v)?"–":Math.Round(v*100)+"%"; int nw=P(32); T(g,n,fBold,v>=0.9?red:fg,x+w-W(n,fBold),y,nw,P(22));
    float bx=x+lw+P(7),bw=w-lw-P(7)-nw-P(4),by=y+P(9); Fill(g,Color.FromArgb(34,255,255,255),bx,by,bw,P(4),P(2)); if(v>0)Fill(g,v>=0.9?red:acc,bx,by,(float)Math.Max(P(4),bw*Math.Min(1,v)),P(4),P(2));
  }
}

static class Program {
  [DllImport("kernel32.dll")] static extern uint SetErrorMode(uint mode);
  // Bind this launch's backend to its window lifetime, including abnormal exits.
  [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr attr,string name);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job,int info,IntPtr data,uint size);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
  static IntPtr lifetime;
  static void StartBackend(ProcessStartInfo psi){
    lifetime=CreateJobObject(IntPtr.Zero,null);
    // JOBOBJECT_EXTENDED_LIMIT_INFORMATION on the x64 host
    byte[] limits=new byte[144];limits[17]=0x20;
    var data=Marshal.AllocHGlobal(limits.Length);
    try{
      Marshal.Copy(limits,0,data,limits.Length);
      if(lifetime==IntPtr.Zero||!SetInformationJobObject(lifetime,9,data,(uint)limits.Length))throw new Exception("Cannot initialize the server lifetime.");
      using(var child=Process.Start(psi)){
        if(!AssignProcessToJobObject(lifetime,child.Handle)){
          if(!child.HasExited)child.Kill();
          throw new Exception("Could not bind the local server to Orbitry.");
        }
      }
    }finally{Marshal.FreeHGlobal(data);}
  }
  [STAThread] static void Main(string[] args) {
    if(args.Length==1&&args[0]=="--workshop"){Workshop.Serve();return;}
    Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
    var root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
    // Errors are written down and shown by Orbitry, never by Windows or .NET.
    SetErrorMode(0x8003);
    Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
    bool told=false;
    Action<object> note=ex=>{try{File.AppendAllText(Path.Combine(root,"board","app-error.txt"),DateTime.Now.ToString("s")+" "+ex+"\r\n\r\n");}catch{}};
    Application.ThreadException+=(o,e)=>{
      note(e.Exception);if(told)return;told=true;
      if(Notice.Ask(null,"Orbitry","Something went wrong in Orbitry:\n"+e.Exception.Message+"\n\nYour chats are saved.","Close Orbitry","Keep going"))Application.Exit();
    };
    AppDomain.CurrentDomain.UnhandledException+=(o,e)=>note(e.ExceptionObject);
    var screens = Screen.AllScreens;
    var disp = screens.FirstOrDefault(s => !s.Primary && s.DeviceName.EndsWith("DISPLAY2")) ?? screens.FirstOrDefault(s => !s.Primary) ?? Screen.PrimaryScreen;
    var b = disp.Bounds;

    ProcessStartInfo backend = null;
    bool created; var mutex = new Mutex(true, "OrbitryAgentBoardMini", out created);
    if(!created){Win.RestoreBoard();return;}
    {
      // Give a closing instance time to release its ports. Never adopt another session.
      for(int i=0;i<20 && Api.Get("/ping",500)!=null;i++)Thread.Sleep(150);
      if(Api.Get("/ping",500)!=null){Notice.Tell("The previous Orbitry server is still running. Close the previous instance and reopen Orbitry.");return;}
      var psi = new ProcessStartInfo(File.Exists(Path.Combine(root,"node.exe"))?Path.Combine(root,"node.exe"):"node.exe", "\"" + Path.Combine(root, "board", "server.mjs") + "\" --x " + b.X + " --y " + b.Y + " --w " + b.Width + " --h " + b.Height + " --host") { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = root };
      psi.EnvironmentVariables["ORBITRY_SESSION"]=Api.Session; psi.EnvironmentVariables.Remove("NODE_OPTIONS"); psi.EnvironmentVariables.Remove("CLAUDECODE");
      psi.EnvironmentVariables.Remove("ORBITRY_PORT");
      try { StartBackend(psi); } catch (Exception ex) { Notice.Tell("Could not start the board server with Node.js:\n" + ex.Message); return; }
      for (int i = 0; i < 40 && Api.Get("/ping", 500) == null; i++) Thread.Sleep(250);
      if(Api.Get("/mini",4000)==null){Notice.Tell("Orbitry could not confirm its private server session. Reopen Orbitry.");return;}
      psi.Arguments += " --no-window"; backend = psi;
    }

    var mini = new Mini(disp.WorkingArea, Path.Combine(root, "board", "mini-window.txt"));
    int fails = 0, starts = 0, good = 0; bool hiddenSince = false; DateTime hiddenAt = DateTime.MinValue;
    var poll = new System.Windows.Forms.Timer { Interval = 1500 };
    bool busy = false;
    poll.Tick += (s, e) => {
      if (busy) return; busy = true;
      ThreadPool.QueueUserWorkItem(_ => {
        var d = Api.Parse(Api.Get("/mini", 2000));
        bool up = d != null || Api.Listening();
        // The window can close while this waits for its answer.
        try { mini.BeginInvoke(new Action(() => {
          busy = false;
          if (d == null) {
            // Busy: wait. Gone: start the server again, and the page connects by itself. Give up when it keeps stopping.
            if (++fails < 3 || up) return;
            if (Api.Closing || starts >= 3) { Application.Exit(); return; }
            starts++; fails = -6; good = 0; note("The server stopped. Starting it again.");
            try { StartBackend(backend); } catch (Exception ex) { note(ex); Application.Exit(); }
            return;
          }
          fails = 0; if (++good > 400) starts = 0; mini.SetData(d);
          bool visible = Api.B(d, "visible");
          // show after the board has been hidden for ~2 s (avoids flicker while switching windows)
          if (!visible) { if (!hiddenSince) { hiddenSince = true; hiddenAt = DateTime.Now; } if ((DateTime.Now - hiddenAt).TotalSeconds >= 2) mini.Appear(); }
          else { hiddenSince = false; mini.Leave(); }
        })); } catch (InvalidOperationException) {}
      });
    };
    Win.Work = disp.WorkingArea; Win.PlaceFile = Path.Combine(root, "board", "window.txt");
    var host = new Host(disp.WorkingArea, root); host.Show();
    // Open, Quit and window buttons from the server arrive through a long-poll
    var cmdThread = new Thread(() => { while (true) { var c = Api.Get("/wincmd", 35000); if (c == null) { Thread.Sleep(1000); continue; } c = c.Trim(); if (c == "quit") Api.Closing = true; if (c.Length > 0) try { host.BeginInvoke(new Action(() => { if (host.Failed) Win.Command(c); else host.Command(c); })); } catch (InvalidOperationException) { return; } } }) { IsBackground = true }; cmdThread.Start();
    var h = mini.Handle; // create handle without showing
    poll.Start();
    Application.Run();
    GC.KeepAlive(mutex);
  }
}
