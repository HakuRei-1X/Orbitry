using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// One chat in a small window of its own that can stay on top. It shows a small page that talks to the main page,
// so the chat itself keeps living in one place.
class PopOut : Form {
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window,int attr,ref int value,int size);
  readonly string place; readonly WebView2 web;
  static readonly Color BG=Color.FromArgb(18,18,21);
  protected override void OnHandleCreated(EventArgs e){
    base.OnHandleCreated(e);
    try{ int dark=1,caption=0x151212; DwmSetWindowAttribute(Handle,20,ref dark,4); DwmSetWindowAttribute(Handle,35,ref caption,4); }catch{}
  }
  public PopOut(CoreWebView2Environment env,string placeFile,Icon icon) {
    place=placeFile; Text="Orbitry chat"; BackColor=BG; StartPosition=FormStartPosition.Manual; MinimumSize=new Size(320,320); TopMost=true;
    if(icon!=null)Icon=icon;
    var area=Screen.PrimaryScreen.WorkingArea; Bounds=new Rectangle(area.Right-440,area.Bottom-640,420,620);
    try{ var p=File.ReadAllText(place).Trim().Split(','); int x=int.Parse(p[0]),y=int.Parse(p[1]),w=int.Parse(p[2]),h=int.Parse(p[3]); var r=new Rectangle(x,y,Math.Max(320,w),Math.Max(320,h));
      foreach(var s in Screen.AllScreens)if(s.WorkingArea.Contains(new Point(r.X+r.Width/2,r.Y+20))){Bounds=r;break;} if(p.Length>4)TopMost=p[4]=="1"; }catch{}
    web=new WebView2{Dock=DockStyle.Fill,DefaultBackgroundColor=BG}; Controls.Add(web);
    FormClosing+=(s,e)=>{ try{ var r=WindowState==FormWindowState.Normal?Bounds:RestoreBounds; File.WriteAllText(place,r.X+","+r.Y+","+r.Width+","+r.Height+","+(TopMost?"1":"0")); }catch{} };
    Load+=async (s,e)=>{ try{ await web.EnsureCoreWebView2Async(env); if(!IsDisposed)Ready(web.CoreWebView2); }catch{ Close(); } };
  }
  void Ready(CoreWebView2 core) {
    string page=Api.Base+"/pop.html";
    core.AddWebResourceRequestedFilter(Api.Base+"/*",CoreWebView2WebResourceContext.All);
    core.WebResourceRequested+=(o,e)=>{ if(e.Request.Uri.StartsWith(Api.Base+"/",StringComparison.Ordinal))e.Request.Headers.SetHeader("X-Orbitry-Session",Api.Session); };
    var st=core.Settings; st.AreDefaultContextMenusEnabled=false; st.AreDevToolsEnabled=false; st.IsStatusBarEnabled=false; st.IsZoomControlEnabled=false; st.AreDefaultScriptDialogsEnabled=false;
    st.AreBrowserAcceleratorKeysEnabled=false; st.IsGeneralAutofillEnabled=false; st.IsPasswordAutosaveEnabled=false;
    Quiet.Apply(core,Api.Base);
    core.NavigationStarting+=(o,e)=>{ if(e.Uri!=page)e.Cancel=true; };
    core.NewWindowRequested+=(o,e)=>{ e.Handled=true; };
    core.DocumentTitleChanged+=(o,e)=>{ Text=core.DocumentTitle; };
    core.WebMessageReceived+=(o,e)=>{
      if(e.Source!=page)return; string c="";try{c=e.TryGetWebMessageAsString();}catch{return;}
      if(c=="top:1")TopMost=true; else if(c=="top:0")TopMost=false; else if(c=="close")Close(); else if(c=="ready")core.PostWebMessageAsString(TopMost?"top:1":"top:0");
    };
    core.Navigate(page);
  }
}
