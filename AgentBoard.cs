// Tandem desktop host and usage panel. Rebuild from the install folder with Build-Tandem.ps1.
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

[assembly:System.Reflection.AssemblyTitle("Tandem")]
[assembly:System.Reflection.AssemblyProduct("Tandem")]
[assembly:System.Reflection.AssemblyDescription("Codex and Claude workspace")]
[assembly:System.Reflection.AssemblyVersion("1.0.4.0")]

static class Api {
  public static readonly string Session = Guid.NewGuid().ToString("N")+Guid.NewGuid().ToString("N");
  public const string Base = "http://127.0.0.1:47821";
  static JavaScriptSerializer js = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
  public static string Get(string path, int timeout) {
    try {
      var req = (HttpWebRequest)WebRequest.Create(Base + path); req.AllowAutoRedirect=false; if(path!="/ping") req.Headers["X-Tandem-Session"]=Session; req.Timeout = timeout; req.ReadWriteTimeout = timeout; req.Proxy = null;
      using (var res = req.GetResponse()) using (var r = new StreamReader(res.GetResponseStream(), Encoding.UTF8)) return r.ReadToEnd();
    } catch { return null; }
  }
  public static void Post(string path) {
    try { var req = (HttpWebRequest)WebRequest.Create(Base + path); req.AllowAutoRedirect=false;req.Headers["X-Tandem-Session"]=Session;req.Method = "POST"; req.ContentType = "application/json"; req.Headers["x-launcher"] = "1"; req.Proxy = null; req.Timeout = 3000; var b = Encoding.UTF8.GetBytes("{}"); req.ContentLength = b.Length; using (var s = req.GetRequestStream()) s.Write(b, 0, b.Length); req.GetResponse().Close(); } catch { }
  }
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
    EnumWindows((h, l) => { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); uint pid; GetWindowThreadProcessId(h, out pid); if (pid != me && IsWindowVisible(h) && sb.ToString().StartsWith("Tandem")) { found = h; return false; } return true; }, IntPtr.Zero);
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
    EnumWindows((h, l) => { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); if (IsWindowVisible(h) && sb.ToString().StartsWith("Tandem")) { found = h; return false; } return true; }, IntPtr.Zero);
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
    Text = "Tandem"; BackColor = BG; StartPosition = FormStartPosition.Manual; FormBorderStyle = FormBorderStyle.Sizable; MinimumSize = new Size(900, 560);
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
    FormClosing += (s, e) => { SavePlace(); if (e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Api.Post("/quit"); } };
    Load += async (s, e) => {
      try {
        await wv.EnsureCoreWebView2Async(null);
        var core=wv.CoreWebView2;
        core.AddWebResourceRequestedFilter(Api.Base+"/*",Microsoft.Web.WebView2.Core.CoreWebView2WebResourceContext.All);
        core.AddWebResourceRequestedFilter("http://127.0.0.1:47822/*",Microsoft.Web.WebView2.Core.CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (sender,ev)=>{
          var uri=ev.Request.Uri;
          if(uri.StartsWith(Api.Base+"/",StringComparison.Ordinal)||uri.StartsWith("http://127.0.0.1:47822/",StringComparison.Ordinal))
            ev.Request.Headers.SetHeader("X-Tandem-Session",Api.Session);
        };
        var st = wv.CoreWebView2.Settings;
        st.AreDefaultContextMenusEnabled = false; st.AreDevToolsEnabled = false; st.IsStatusBarEnabled = false; st.IsZoomControlEnabled = false;
        st.AreBrowserAcceleratorKeysEnabled = false; st.IsGeneralAutofillEnabled = false; st.IsPasswordAutosaveEnabled = false; st.IsNonClientRegionSupportEnabled = true;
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
        wv.CoreWebView2.NavigationCompleted += (o,m)=>Visible2(WindowState!=FormWindowState.Minimized);
        wv.CoreWebView2.Navigate(Api.Base + "/");
      } catch (Exception ex) { Failed = true; File.WriteAllText(Path.Combine(Path.GetDirectoryName(placeFile), "webview-error.txt"), ex.ToString()); Api.Post("/open-edge"); Hide(); }
    };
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
  public void Command(string c) {
    if (c == "min") WindowState = FormWindowState.Minimized;
    else if (c == "max") { if (full) Command("full"); WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; }
    else if (c.StartsWith("sizing:") && !full && WindowState==FormWindowState.Normal) {
      int border;
      if(int.TryParse(c.Substring(7),out border)&&border>=10&&border<=17){
        ReleaseCapture();SendMessage(Handle,0xA1,(IntPtr)border,IntPtr.Zero);
      }
    }
    else if (c == "drag") { ReleaseCapture(); SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero); }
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

class Mini : Form {
  object data; Rectangle area; int frame; bool dragging; Point dragFrom; bool moved;
  System.Windows.Forms.Timer anim = new System.Windows.Forms.Timer();
  Font fName = new Font("Segoe UI Semibold", 10f), fSmall = new Font("Segoe UI", 8.25f), fBold = new Font("Segoe UI Semibold", 8.25f), fHead = new Font("Segoe UI Semibold", 8.5f);
  Color bg = Color.FromArgb(22, 22, 26), fg = Color.FromArgb(236, 236, 240), dim = Color.FromArgb(140, 140, 150), coral = Color.FromArgb(217, 119, 87), red = Color.FromArgb(255, 125, 110), green = Color.FromArgb(121, 215, 154), blue = Color.FromArgb(143, 195, 255);

  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ExStyle |= 0x08000000 | 0x80; return cp; } } // no-activate, tool window

  public Mini(Rectangle workArea) {
    area = workArea; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; StartPosition = FormStartPosition.Manual;
    BackColor = bg; Size = new Size(372, 188); DoubleBuffered = true; Cursor = Cursors.Hand;
    Location = new Point(area.Right - Width - 18, area.Bottom - Height - 18);
    using (var p = Round(new RectangleF(0, 0, Width, Height), 16)) Region = new Region(p);
    anim.Interval = 80; anim.Tick += (s, e) => { frame++; if (Visible) Invalidate(); }; anim.Start();
    MouseDown += (s, e) => { if (e.Button == MouseButtons.Left) { dragging = true; moved = false; dragFrom = e.Location; } };
    MouseMove += (s, e) => { if (dragging && (Math.Abs(e.X - dragFrom.X) + Math.Abs(e.Y - dragFrom.Y) > 4)) { moved = true; Location = new Point(Location.X + e.X - dragFrom.X, Location.Y + e.Y - dragFrom.Y); } };
    MouseUp += (s, e) => { dragging = false; if (!moved && e.Button == MouseButtons.Left) { if (!Win.RestoreBoard()) Api.Post("/open"); } };
  }
  public void SetData(object d) { data = d; FitHeight(); Invalidate(); }

  const int LocalTop = 184;
  object[] Locals() { return Api.G(data, "local", "rows") as object[] ?? new object[0]; }
  static bool HasMeter(object m) { return !double.IsNaN(Api.N(m, "ctx", "pct")) || !double.IsNaN(Api.N(m, "tps")); }
  // Grow upwards so the bottom edge stays where the user put it.
  void FitHeight() {
    int h = 188;
    if (Api.G(data, "local") != null) {
      h = LocalTop + 12; var rows = Locals();
      foreach (var m in rows) h += HasMeter(m) ? 54 : 26;
      if (rows.Length == 0) h += 26;
      if (Api.N(data, "local", "more") > 0) h += 18;
    }
    if (h == Height) return;
    var wa = Screen.FromRectangle(Bounds).WorkingArea;
    int top = Math.Max(wa.Top, Bottom - h);
    SetBounds(Left, top, Width, h);
    var old = Region; using (var p = Round(new RectangleF(0, 0, Width, Height), 16)) Region = new Region(p);
    if (old != null) old.Dispose();
  }

  static GraphicsPath Round(RectangleF r, float rad) { var p = new GraphicsPath(); float d = rad * 2; p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p; }
  static GraphicsPath Badge(float cx, float cy, float R, float amp) { var p = new GraphicsPath(); var pts = new PointF[97]; for (int i = 0; i < pts.Length; i++) { double a = i / 96.0 * Math.PI * 2, r = R + amp * Math.Cos(8 * a); pts[i] = new PointF(cx + (float)(r * Math.Cos(a)), cy + (float)(r * Math.Sin(a))); } p.AddPolygon(pts); return p; }

  void T(Graphics g, string s, Font f, Color c, float x, float y) { TextRenderer.DrawText(g, s, f, new Point((int)x, (int)y), c, TextFormatFlags.NoPadding); }
  void TR(Graphics g, string s, Font f, Color c, float right, float y) { var sz = TextRenderer.MeasureText(s, f, Size.Empty, TextFormatFlags.NoPadding); TextRenderer.DrawText(g, s, f, new Point((int)(right - sz.Width), (int)y), c, TextFormatFlags.NoPadding); }

  protected override void OnPaint(PaintEventArgs e) {
    var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; g.Clear(bg);
    using (var pen = new Pen(Color.FromArgb(40, 255, 255, 255))) using (var p = Round(new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f), 16)) g.DrawPath(pen, p);
    { float sh = (float)(0.6 * Math.Sin(frame * 0.06)); float R = 6.3f, sw = 2.2f, cy = 20f, ax = 17.6f - sh, bx = 24.4f + sh; using (var pw = new Pen(Color.FromArgb(238, 240, 246), sw)) g.DrawEllipse(pw, ax - R, cy - R, 2 * R, 2 * R); using (var pc = new Pen(coral, sw)) g.DrawEllipse(pc, bx - R, cy - R, 2 * R, 2 * R); float o = R + sw / 2, n = R - sw / 2; var pa = new GraphicsPath(); pa.AddEllipse(ax - o, cy - o, 2 * o, 2 * o); var pb = new GraphicsPath(); pb.AddEllipse(bx - o, cy - o, 2 * o, 2 * o); var ia = new GraphicsPath(); ia.AddEllipse(ax - n, cy - n, 2 * n, 2 * n); var ib = new GraphicsPath(); ib.AddEllipse(bx - n, cy - n, 2 * n, 2 * n); using (var lens = new Region(pa)) using (var inner = new Region(ia)) { lens.Intersect(pb); inner.Intersect(ib); lens.Exclude(inner); using (var bp = new SolidBrush(Color.FromArgb(244, 182, 156))) g.FillRegion(bp, lens); } }
    T(g, "tandem", fHead, dim, 40, 13);
    TR(g, "Click to open  \u2197", fSmall, dim, Width - 16, 14);
    if (data == null) { T(g, "Connecting to the board server...", fSmall, dim, 18, 60); return; }
    Row(g, "codex", "Codex", 44); Row(g, "claude", "Claude", 114);
    if (Api.G(data, "local") == null) return;
    int y = LocalTop; var rows = Locals();
    using (var pen = new Pen(Color.FromArgb(22, 255, 255, 255))) g.DrawLine(pen, 18, y - 10, Width - 18, y - 10);
    if (rows.Length == 0) { Chip(g, y, dim); T(g, "Local models  \u00B7  off", fSmall, dim, 52, y + 3); return; }
    foreach (var m in rows) { LocalRow(g, m, y); y += HasMeter(m) ? 54 : 26; }
    var more = Api.N(data, "local", "more"); if (more > 0) T(g, "+" + (int)more + " more", fSmall, dim, 52, y);
  }

  static readonly Color sea = Color.FromArgb(135, 223, 205);
  void Chip(Graphics g, int y, Color c) {
    using (var pen = new Pen(c, 1.4f)) { using (var p = Round(new RectangleF(36, y + 4, 10, 10), 2.5f)) g.DrawPath(pen, p); for (int i = 0; i < 2; i++) { int o = 39 + i * 4; g.DrawLine(pen, o, y + 1.5f, o, y + 4); g.DrawLine(pen, o, y + 14, o, y + 16.5f); } }
  }
  void LocalRow(Graphics g, object m, int y) {
    var state = Api.S(m, "state"); bool busy = Api.B(m, "busy"), on = state == "Running" || state == "Connected";
    float pulse = (float)(0.5 + 0.5 * Math.Sin(frame * 0.35));
    var dot = busy ? sea : on ? green : Color.FromArgb(90, 90, 98);
    if (busy) using (var b = new SolidBrush(Color.FromArgb((int)(70 * pulse), dot))) g.FillEllipse(b, 13, y + 2, 14, 14);
    using (var b = new SolidBrush(dot)) g.FillEllipse(b, 16, y + 5, 8, 8);
    Chip(g, y, state == "Off" ? dim : sea);
    T(g, Clip(Api.S(m, "name"), 30), fName, fg, 52, y);
    TR(g, state, fBold, busy ? sea : on ? green : dim, Width - 16, y + 2);
    if (!HasMeter(m)) return;
    int w = (Width - 52) / 2; double pct = Api.N(m, "ctx", "pct"), tps = Api.N(m, "tps");
    if (!double.IsNaN(pct)) Bar(g, "context", pct, 18, y + 38, w, sea);
    if (!double.IsNaN(tps)) { T(g, "last speed", fSmall, dim, 18 + w + 16, y + 22); TR(g, tps.ToString(tps < 10 ? "0.0" : "0", CultureInfo.InvariantCulture) + " tok/s", fBold, fg, 18 + w + 16 + w, y + 22); }
  }

  void Row(Graphics g, string k, string name, int y) {
    var a = Api.G(data, k); bool busy = Api.B(a, "busy"), pcActive = Api.B(a, "pc", "active");
    var acc = k == "claude" ? coral : Color.FromArgb(240, 240, 244);
    // status dot: pulses while working
    float pulse = (float)(0.5 + 0.5 * Math.Sin(frame * 0.35));
    var dotC = busy ? (k == "claude" ? coral : blue) : pcActive ? green : Color.FromArgb(90, 90, 98);
    if (busy || pcActive) using (var b = new SolidBrush(Color.FromArgb((int)(70 * pulse), dotC))) g.FillEllipse(b, 13, y + 2, 14, 14);
    using (var b = new SolidBrush(dotC)) g.FillEllipse(b, 16, y + 5, 8, 8);
    if (k == "claude") { using (var pen = new Pen(coral, 1.6f)) for (int i = 0; i < 6; i++) { double an = i / 6.0 * Math.PI * 2 + (busy ? frame * 0.12 : 0); g.DrawLine(pen, 41, y + 9, 41 + (float)(6 * Math.Cos(an)), y + 9 + (float)(6 * Math.Sin(an))); } }
    else using (var pen = new Pen(acc, 1.4f)) using (var bd = Badge(41, y + 9, 6, 0.8f)) g.DrawPath(pen, bd);
    T(g, name, fName, fg, 52, y);
    var model = Api.S(a, "model");
    var nameW = TextRenderer.MeasureText(name, fName, Size.Empty, TextFormatFlags.NoPadding).Width;
    T(g, model, fSmall, dim, 52 + nameW + 8, y + 3);
    string st; Color sc;
    var limited = Api.S(a, "usage", "limited");
    if (busy) { var secs = (int)((Api.N(data, "now") - Api.N(a, "started")) / 1000); st = (Api.B(a, "compacting") ? "Compacting " : "Working ") + (secs / 60) + ":" + (secs % 60).ToString("00"); sc = k == "claude" ? coral : blue; }
    else if (limited.Length > 0) { st = limited; sc = red; }
    else if (pcActive) { var m = Api.S(a, "pc", "model"); st = "Active on PC" + (m.Length > 0 ? "  \u00B7  " + Short(m) : ""); sc = green; }
    else { var last = Api.N(a, "pc", "last"); st = double.IsNaN(last) ? "Idle" : "Idle  \u00B7  last active " + Ago(Api.N(data, "now") - last); sc = dim; }
    TR(g, st, fBold, sc, Width - 16, y + 2);
    var act = Api.S(a, "activity"); if (busy && act.Length > 0) { T(g, Clip(act, 52), fSmall, dim, 52, y + 19); }
    // usage bars
    Bar(g, "5h", Api.N(a, "usage", "five"), 18, y + 40, (Width - 52) / 2, acc);
    Bar(g, "week", Api.N(a, "usage", "week"), 18 + (Width - 52) / 2 + 16, y + 40, (Width - 52) / 2, acc);
  }
  void Bar(Graphics g, string label, double v, int x, int y, int w, Color acc) {
    T(g, label, fSmall, dim, x, y - 16);
    TR(g, double.IsNaN(v) ? "--" : Math.Round(v * 100) + "%", fBold, fg, x + w, y - 16);
    using (var b = new SolidBrush(Color.FromArgb(26, 255, 255, 255))) using (var p = Round(new RectangleF(x, y, w, 5), 2.5f)) g.FillPath(b, p);
    if (!double.IsNaN(v) && v > 0) using (var b = new SolidBrush(v >= 0.9 ? red : acc)) using (var p = Round(new RectangleF(x, y, Math.Max(5, (float)(w * Math.Min(1, v))), 5), 2.5f)) g.FillPath(b, p);
  }
  static string Short(string m) { return m.Replace("claude-", "").Replace("-5-5", " 5.5").Replace("-5-2", " 5.2"); }
  static string Clip(string s, int n) { return s.Length > n ? s.Substring(0, n - 1) + "\u2026" : s; }
  static string Ago(double ms) { var s = ms / 1000; return s < 60 ? "just now" : s < 3600 ? (int)(s / 60) + " min ago" : s < 86400 ? (int)(s / 3600) + " h ago" : (int)(s / 86400) + " d ago"; }
}

static class Program {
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
          throw new Exception("Could not bind the local server to Tandem.");
        }
      }
    }finally{Marshal.FreeHGlobal(data);}
  }
  [STAThread] static void Main() {
    Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
    var root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
    var screens = Screen.AllScreens;
    var disp = screens.FirstOrDefault(s => !s.Primary && s.DeviceName.EndsWith("DISPLAY2")) ?? screens.FirstOrDefault(s => !s.Primary) ?? Screen.PrimaryScreen;
    var b = disp.Bounds;

    bool created; var mutex = new Mutex(true, "TandemAgentBoardMini", out created);
    if(!created){Win.RestoreBoard();return;}
    {
      // Give a closing instance time to release its ports. Never adopt another session.
      for(int i=0;i<20 && Api.Get("/ping",500)!=null;i++)Thread.Sleep(150);
      if(Api.Get("/ping",500)!=null){MessageBox.Show("The previous Tandem server is still running. Close the previous instance and reopen Tandem.","Tandem");return;}
      var psi = new ProcessStartInfo(File.Exists(Path.Combine(root,"node.exe"))?Path.Combine(root,"node.exe"):"node.exe", "\"" + Path.Combine(root, "board", "server.mjs") + "\" --x " + b.X + " --y " + b.Y + " --w " + b.Width + " --h " + b.Height + " --host") { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = root };
      psi.EnvironmentVariables["TANDEM_SESSION"]=Api.Session; psi.EnvironmentVariables.Remove("NODE_OPTIONS"); psi.EnvironmentVariables.Remove("CLAUDECODE");
      psi.EnvironmentVariables.Remove("TANDEM_PORT");
      try { StartBackend(psi); } catch (Exception ex) { MessageBox.Show("Could not start the board server with Node.js:\n" + ex.Message, "Tandem"); return; }
      for (int i = 0; i < 40 && Api.Get("/ping", 500) == null; i++) Thread.Sleep(250);
      if(Api.Get("/mini",4000)==null){MessageBox.Show("Tandem could not confirm its private server session. Reopen Tandem.","Tandem");return;}
    }

    var mini = new Mini(disp.WorkingArea);
    int fails = 0; bool hiddenSince = false; DateTime hiddenAt = DateTime.MinValue;
    var poll = new System.Windows.Forms.Timer { Interval = 1500 };
    bool busy = false;
    poll.Tick += (s, e) => {
      if (busy) return; busy = true;
      ThreadPool.QueueUserWorkItem(_ => {
        var d = Api.Parse(Api.Get("/mini", 2000));
        mini.BeginInvoke(new Action(() => {
          busy = false;
          if (d == null) { if (++fails >= 4) Application.Exit(); return; }
          fails = 0; mini.SetData(d);
          bool visible = Api.B(d, "visible");
          // show after the board has been hidden for ~2 s (avoids flicker while switching windows)
          if (!visible) { if (!hiddenSince) { hiddenSince = true; hiddenAt = DateTime.Now; } if ((DateTime.Now - hiddenAt).TotalSeconds >= 2 && !mini.Visible) mini.Show(); }
          else { hiddenSince = false; if (mini.Visible) mini.Hide(); }
        }));
      });
    };
    Win.Work = disp.WorkingArea; Win.PlaceFile = Path.Combine(root, "board", "window.txt");
    var host = new Host(disp.WorkingArea, root); host.Show();
    // Open, Quit and window buttons from the server arrive through a long-poll
    var cmdThread = new Thread(() => { while (true) { var c = Api.Get("/wincmd", 35000); if (c == null) { Thread.Sleep(1000); continue; } c = c.Trim(); if (c.Length > 0) host.BeginInvoke(new Action(() => { if (host.Failed) Win.Command(c); else host.Command(c); })); } }) { IsBackground = true }; cmdThread.Start();
    var h = mini.Handle; // create handle without showing
    poll.Start();
    Application.Run();
    GC.KeepAlive(mutex);
  }
}
