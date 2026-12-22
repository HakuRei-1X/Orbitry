using System;
using System.IO;
using System.Windows.Forms;
using System.Drawing;
using System.Drawing.Imaging;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Separate native surface. A visited site never receives the board's WebView bridge.
sealed class PageView {
  readonly Form host;
  readonly WebView2 board;
  readonly string folder;
  readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 24 * 1024 * 1024 };
  WebView2 web;
  Task ready;
  string requested = "", currentId = "";
  bool busy, loaded, show;
  int generation;
  public PageView(Form host, WebView2 board, string folder) { this.host=host; this.board=board; this.folder=folder; }
  public void Hide() { show=false; if(web!=null) web.Hide(); }
  public void Clear() {
    Hide(); generation++; loaded=false; requested="";currentId="";
    if(web!=null){ web.Dispose(); web=null; ready=null; }
  }
  static bool Allowed(string address) {
    Uri uri;
    if (!Uri.TryCreate(address,UriKind.Absolute,out uri) || (uri.Scheme!="https" && uri.Scheme!="http") || !String.IsNullOrEmpty(uri.UserInfo)) return false;
    return !(uri.IsLoopback && (uri.Port==47821 || uri.Port==47822));
  }
  void Report(object obj) {
    if(board.IsDisposed || board.CoreWebView2==null || board.CoreWebView2.Source!=Api.Base+"/") return;
    board.CoreWebView2.PostWebMessageAsJson(json.Serialize(obj));
  }
  async Task Init(WebView2 w) {
    await w.EnsureCoreWebView2Async(null);
    if(w!=web || w.IsDisposed)return;
    var core=w.CoreWebView2; var st=core.Settings;
    st.IsWebMessageEnabled=false; st.AreHostObjectsAllowed=false; st.IsStatusBarEnabled=false;
    st.AreDevToolsEnabled=false; st.IsPasswordAutosaveEnabled=false; st.IsGeneralAutofillEnabled=false;
    st.AreDefaultScriptDialogsEnabled=false;
    core.PermissionRequested+=(o,e)=>{e.State=CoreWebView2PermissionState.Deny;};
    core.DownloadStarting+=(o,e)=>{ e.Cancel=true; Report(new {type="pageError",error="Open this page in Brave to download files."}); };
    core.NewWindowRequested+=(o,e)=>{e.Handled=true;if(e.IsUserInitiated && Allowed(e.Uri))core.Navigate(e.Uri);};
    core.NavigationStarting+=(o,e)=>{
      if(!Allowed(e.Uri)){e.Cancel=true;return;}
      loaded=false; generation++;
      Report(new {type="pageLoading",id=currentId});
    };
    core.NavigationCompleted+=(o,e)=>{
      if(w!=web)return;
      loaded=e.IsSuccess;
      if(!loaded) { if(e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled)
        Report(new {type="pageError",id=currentId,error="This page could not load. Check your connection or open in Brave."});return;}
      Report(new {type="pageReady",id=currentId,url=core.Source,back=core.CanGoBack,forward=core.CanGoForward});
    };
    core.HistoryChanged+=(o,e)=>{
      if(w==web && loaded)Report(new {type="pageReady",id=currentId,url=core.Source,back=core.CanGoBack,forward=core.CanGoForward});
    };
    core.ProcessFailed+=(o,e)=>{if(w==web){loaded=false;Report(new {type="pageError",error="Page stopped. Close this tab and open it again."});}};
  }
  public async void Handle(string raw) {
    try {
      var msg=Api.Parse(raw);string op=Api.S(msg,"op");
      if(op=="hide"){Hide();return;}
      if(op=="clear"){Clear();return;}
      if(op=="view"){
        string url=Api.S(msg,"url"), id=Api.S(msg,"id");
        if(!Allowed(url)){Hide();Report(new {type="pageError",error="Choose an HTTP or HTTPS site."});return;}
        if (web==null) {
          web=new WebView2{Visible=false,DefaultBackgroundColor=Color.FromArgb(24,24,26)};
          web.CreationProperties=new CoreWebView2CreationProperties{UserDataFolder=folder};
          host.Controls.Add(web);web.BringToFront();ready=Init(web);
        }
        double scale=Api.N(msg,"scale");
        if(!(scale>0 && scale<10)) return;
        var b=new Rectangle(board.Left+(int)Math.Round(Api.N(msg,"x")*scale), board.Top+(int)Math.Round(Api.N(msg,"y")*scale),
          (int)Math.Round(Api.N(msg,"width")*scale),(int)Math.Round(Api.N(msg,"height")*scale));
        web.Bounds=Rectangle.Intersect(board.Bounds,b);
        if(web.Width<40 || web.Height<40){Hide();return;}
        show=true;requested=url;currentId=id;
        var w=web;
        await ready;
        if(!show||w!=web||w.IsDisposed||requested!=url||currentId!=id)return;
        if(w.Tag as string != id+"\n"+url) {
          w.Tag=id+"\n"+url; loaded=false; w.CoreWebView2.Navigate(url);
        }
        w.Show();w.BringToFront();return;
      }
      if(web==null || !show || !web.Visible || web.CoreWebView2==null)return;
      var core=web.CoreWebView2;
      if(op=="back" && core.CanGoBack)core.GoBack();
      else if(op=="forward" && core.CanGoForward)core.GoForward();
      else if(op=="refresh")core.Reload();
      else if(op=="capture" && !busy && loaded && currentId==Api.S(msg,"id")){
        busy=true;
        try {
          string source=core.Source, agent=Api.S(msg,"agent");
          if(!Allowed(source) || (agent!="claude" && agent!="codex"))return;
          int count=Api.B(msg,"motion")?3:1, original=generation;
          var frames=new List<string>();
          for(int i=0;i<count;i++){
            if(i>0)await Task.Delay(320);
            if(original!=generation || !show || !loaded || web==null || !web.Visible || core.Source!=source) throw new InvalidOperationException();
            using(var stream=new MemoryStream()){
              await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
              if(original!=generation || !show || core.Source!=source)throw new InvalidOperationException();
              stream.Position=0;
              using(var image=Image.FromStream(stream)){
                double ratio=Math.Min(1.0,2000.0/Math.Max(image.Width,image.Height));
                using(var copy=new Bitmap((int)(image.Width*ratio),(int)(image.Height*ratio)))
                using(var g=Graphics.FromImage(copy))
                using(var jpeg=new MemoryStream()){
                  g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                  g.DrawImage(image,0,0,copy.Width,copy.Height);
                  copy.Save(jpeg,ImageFormat.Jpeg);
                  frames.Add("data:image/jpeg;base64,"+Convert.ToBase64String(jpeg.ToArray()));
                }
              }
            }
          }
          Report(new {type="capture",agent=agent,id=currentId,frames=frames,origin=new Uri(source).GetLeftPart(UriPartial.Authority)});
        } finally {busy=false;}
      }
    } catch(Exception) { Report(new {type="pageError",error="Page changed or capture was unavailable. Wait for the site to load, then retry."}); }
  }
}
