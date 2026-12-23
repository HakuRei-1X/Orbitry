using System;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using System.Drawing;
using System.Drawing.Imaging;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Separate native surface. A visited site never receives the board's WebView bridge.
// Each open tab keeps its own page, so going back to a tab does not load it again. The oldest are closed when there are too many,
// and pages out of sight are put to sleep after a while.
sealed class PageView {
  sealed class Site { public WebView2 Web; public Task Ready; public string Id="",Asked=""; public bool Loaded; public int Generation; public DateTime Seen=DateTime.UtcNow; }
  const int Most=5;
  readonly Form host;
  readonly WebView2 board;
  readonly string folder;
  readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 24 * 1024 * 1024 };
  readonly List<Site> sites=new List<Site>();
  readonly Timer rest=new Timer{Interval=15000};
  Site now,spare;
  bool busy, show;
  public PageView(Form host, WebView2 board, string folder) { this.host=host; this.board=board; this.folder=folder; rest.Tick+=(o,e)=>Sleep(); }
  public void Hide() { show=false; if(now!=null){ now.Seen=DateTime.UtcNow; now.Web.Hide(); } }
  void Close(Site s) { if(s==null)return; if(now==s){Hide();now=null;} if(spare==s)spare=null; sites.Remove(s); s.Generation++; try{host.Controls.Remove(s.Web);s.Web.Dispose();}catch{} }
  public void Clear() { Hide(); foreach(var s in sites.ToArray())Close(s); Close(spare); rest.Stop(); }
  async void Sleep() {
    // A page made ready in advance is a whole browser. Let it go when nobody opened a site.
    if(spare!=null && (DateTime.UtcNow-spare.Seen).TotalSeconds>60)Close(spare);
    if(spare==null && sites.Count==0)rest.Stop();
    foreach(var s in sites.ToArray()) if(!(s==now&&show) && s.Loaded && (DateTime.UtcNow-s.Seen).TotalSeconds>60)
      try{ if(!s.Web.IsDisposed && s.Web.CoreWebView2!=null && !s.Web.Visible && !s.Web.CoreWebView2.IsSuspended && !s.Web.CoreWebView2.IsDocumentPlayingAudio)await s.Web.CoreWebView2.TrySuspendAsync(); }catch{}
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
  void Tell(Site s){ var c=s.Web.CoreWebView2; Report(new {type="pageReady",id=s.Id,url=c.Source,back=c.CanGoBack,forward=c.CanGoForward}); }
  Site Create() {
    var s=new Site{Web=new WebView2{Visible=false,DefaultBackgroundColor=Color.FromArgb(24,24,26)}};
    s.Web.CreationProperties=new CoreWebView2CreationProperties{UserDataFolder=folder};
    s.Web.Bounds=new Rectangle(board.Left,board.Top,600,600);
    host.Controls.Add(s.Web);s.Ready=Init(s);return s;
  }
  async Task Init(Site s) {
    var w=s.Web;
    await w.EnsureCoreWebView2Async(null);
    if(w.IsDisposed)return;
    var core=w.CoreWebView2; var st=core.Settings;
    st.IsWebMessageEnabled=false; st.AreHostObjectsAllowed=false; st.IsStatusBarEnabled=false;
    st.AreDevToolsEnabled=false; st.IsPasswordAutosaveEnabled=false; st.IsGeneralAutofillEnabled=false;
    st.AreDefaultScriptDialogsEnabled=false;
    Quiet.Apply(core,null); Quiet.Menu(w,core);
    // No find bar, print window or zoom box. The usual keys for a page are kept.
    st.AreBrowserAcceleratorKeysEnabled=false;
    w.KeyDown+=(o,e)=>{ try{
      if(e.Control && !e.Shift && e.KeyCode==Keys.F){ if(s==now){board.Focus();Report(new {type="pageFind",id=s.Id});} }
      else if(e.Control && e.Shift && e.KeyCode==Keys.S){ if(s==now)Report(new {type="pageMark",id=s.Id}); }
      else if(e.KeyCode==Keys.F5 || e.Control && e.KeyCode==Keys.R)core.Reload();
      else if(e.Alt && e.KeyCode==Keys.Left && core.CanGoBack)core.GoBack();
      else if(e.Alt && e.KeyCode==Keys.Right && core.CanGoForward)core.GoForward();
      else return; e.Handled=true;
    }catch{} };
    await core.AddScriptToExecuteOnDocumentCreatedAsync("window.print=()=>{}");
    if(w.IsDisposed)return;
    core.DownloadStarting+=(o,e)=>{ e.Cancel=true; if(s==now)Report(new {type="pageError",error="Open this page in Brave to download files."}); };
    core.NewWindowRequested+=(o,e)=>{e.Handled=true;if(e.IsUserInitiated && Allowed(e.Uri))core.Navigate(e.Uri);};
    core.NavigationStarting+=(o,e)=>{
      if(!Allowed(e.Uri)){e.Cancel=true;return;}
      s.Loaded=false; s.Generation++;
      Report(new {type="pageLoading",id=s.Id});
    };
    core.NavigationCompleted+=(o,e)=>{
      if(w.IsDisposed || s.Asked=="")return;
      s.Loaded=e.IsSuccess;
      if(!s.Loaded) { if(e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled && s==now)
        Report(new {type="pageError",id=s.Id,error="This page could not load. Check your connection or open in Brave."});return;}
      Tell(s);
    };
    try{ var find=core.Find; find.MatchCountChanged+=(o,e)=>FoundAt(s,find); find.ActiveMatchIndexChanged+=(o,e)=>FoundAt(s,find); }catch{}
    core.HistoryChanged+=(o,e)=>{ if(!w.IsDisposed && s.Loaded)Tell(s); };
    core.ProcessFailed+=(o,e)=>{ bool mine=s==now; s.Loaded=false; host.BeginInvoke(new Action(()=>Close(s))); if(mine)Report(new {type="pageError",error="Page stopped. Press Reload to open it again."}); };
  }
  // Where the visible parts of a page are and what they are called, so one can be clicked on its picture. What was typed is left out.
  const string Things=@"(()=>{const out=[],W=innerWidth,H=innerHeight,cut=(s,n)=>String(s||'').replace(/\s+/g,' ').trim().slice(0,n);
for(const e of document.querySelectorAll('body *')){if(out.length>=1500)break;const r=e.getBoundingClientRect();
if(r.width<6||r.height<6||r.right<0||r.bottom<0||r.left>W||r.top>H||(r.width>W*.96&&r.height>H*.96)||/^(SCRIPT|STYLE|BR|OPTION|PATH|G)$/i.test(e.tagName))continue;
const st=getComputedStyle(e);if(st.visibility==='hidden'||st.opacity==='0')continue;
const field=/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName)||e.isContentEditable;
out.push([r.left/W,r.top/H,r.width/W,r.height/H,e.tagName.toLowerCase(),cut(e.id,40),cut(typeof e.className==='string'?e.className.split(/\s+/).slice(0,2).join('.'):'',50),cut(e.getAttribute('aria-label')||e.getAttribute('placeholder')||e.getAttribute('alt')||(field?'':e.textContent.length<400?e.textContent:''),60)]);}
return out;})()";
  Site finding;
  async Task Find(Site s,string text,string way) {
    CoreWebView2Find find;
    try{ find=s.Web.CoreWebView2.Find; }catch{ Report(new {type="pageError",error="Finding text needs a newer WebView2."}); return; }
    if(finding!=null && finding!=s && !finding.Web.IsDisposed)try{finding.Web.CoreWebView2.Find.Stop();}catch{}
    if(String.IsNullOrEmpty(text)){ finding=null; find.Stop(); Report(new {type="pageFound",id=s.Id,at=0,of=0}); return; }
    if(way=="next")find.FindNext(); else if(way=="back")find.FindPrevious();
    else {
      var o=s.Web.CoreWebView2.Environment.CreateFindOptions();
      o.FindTerm=text.Length>200?text.Substring(0,200):text; o.SuppressDefaultFindDialog=true; o.ShouldHighlightAllMatches=true;
      if(finding==s)find.Stop(); finding=s; told=""; await find.StartAsync(o);
    }
    FoundAt(s,find);
  }
  string told="";
  void FoundAt(Site s,CoreWebView2Find find) { try{ if(s!=now || finding!=s)return; int at=find.ActiveMatchIndex, of=find.MatchCount; string say=s.Id+at+"/"+of; if(say==told)return; told=say; Report(new {type="pageFound",id=s.Id,at=at,of=of}); }catch{} }
  public async void Handle(string raw) {
    try {
      var msg=Api.Parse(raw);string op=Api.S(msg,"op");
      if(op=="hide"){Hide();return;}
      if(op=="clear"){Clear();return;}
      if(op=="drop"){string gone=Api.S(msg,"id");Close(sites.FirstOrDefault(x=>x.Id==gone));return;}
      if(op=="warm"){if(sites.Count==0 && spare==null){spare=Create();rest.Start();}return;}
      if(op=="view"){
        string url=Api.S(msg,"url"), id=Api.S(msg,"id");
        if(!Allowed(url)){Hide();Report(new {type="pageError",error="Choose an HTTP or HTTPS site."});return;}
        double scale=Api.N(msg,"scale");
        if(!(scale>0 && scale<10)) return;
        var s=sites.FirstOrDefault(x=>x.Id==id);
        if(s==null){ s=spare??Create(); spare=null; s.Id=id; sites.Add(s); }
        s.Seen=DateTime.UtcNow; rest.Start();
        while(sites.Count>Most)Close(sites.Where(x=>x!=s).OrderBy(x=>x.Seen).First());
        var b=Rectangle.Intersect(board.Bounds,new Rectangle(board.Left+(int)Math.Round(Api.N(msg,"x")*scale), board.Top+(int)Math.Round(Api.N(msg,"y")*scale),
          (int)Math.Round(Api.N(msg,"width")*scale),(int)Math.Round(Api.N(msg,"height")*scale)));
        if(b.Width<40 || b.Height<40){Hide();return;}
        var before=now; now=s; show=true;
        if(s.Web.Bounds!=b)s.Web.Bounds=b;
        await s.Ready;
        if(s.Web.IsDisposed)return;
        if(before!=null && before!=s && before!=now && !before.Web.IsDisposed)before.Web.Hide();
        if(!show||s!=now){if(s!=now)s.Web.Hide();return;}
        if(s.Asked!=url) { s.Asked=url; s.Loaded=false; s.Web.CoreWebView2.Navigate(url); }
        else if(s.Loaded)Tell(s);
        if(!s.Web.Visible)s.Web.Show();
        s.Web.BringToFront();
        foreach(var x in sites)if(x!=s && x.Web.Visible)x.Web.Hide();
        return;
      }
      if(op=="refresh" && now==null){Report(new {type="pageGone"});return;}
      if(now==null || !show || !now.Web.Visible || now.Web.CoreWebView2==null)return;
      var core=now.Web.CoreWebView2; var now0=now;
      if(op=="back" && core.CanGoBack)core.GoBack();
      else if(op=="forward" && core.CanGoForward)core.GoForward();
      else if(op=="refresh")core.Reload();
      else if(op=="find")await Find(now0,Api.S(msg,"text"),Api.S(msg,"way"));
      else if(op=="capture" && !busy && now.Loaded && now.Id==Api.S(msg,"id")){
        busy=true;
        try {
          string source=core.Source, agent=Api.S(msg,"agent");
          if(!Allowed(source) || (agent!="claude" && agent!="codex"))return;
          int count=Api.B(msg,"motion")?3:1, original=now0.Generation;
          var frames=new List<string>();
          object things=null;
          if(count==1)try{ string found=await core.ExecuteScriptAsync(Things); if(found.Length<600000)things=json.DeserializeObject(found); }catch{}
          for(int i=0;i<count;i++){
            if(i>0)await Task.Delay(320);
            if(original!=now0.Generation || now!=now0 || !show || !now0.Loaded || now0.Web.IsDisposed || !now0.Web.Visible || core.Source!=source) throw new InvalidOperationException();
            using(var stream=new MemoryStream()){
              await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
              if(original!=now0.Generation || now!=now0 || !show || core.Source!=source)throw new InvalidOperationException();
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
          Report(new {type="capture",agent=agent,id=now0.Id,frames=frames,things=things,origin=new Uri(source).GetLeftPart(UriPartial.Authority)});
        } finally {busy=false;}
      }
    } catch(Exception) { Report(new {type="pageError",error="Page changed or capture was unavailable. Wait for the site to load, then retry."}); }
  }
}
