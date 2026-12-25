using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// Search and download Wallpaper Engine wallpapers through Steam, with the account that is signed in to Steam on this PC.
// Orbitry starts itself a second time for this ("Orbitry.exe --workshop"), only while the Workshop list is in use:
// Steam ties a program to one app for as long as it runs. No password or key is involved.
sealed class Workshop : IDisposable {
  readonly Control ui;readonly Action<object> post;
  Process helper;
  public Workshop(Control ui,Action<object> post){this.ui=ui;this.post=post;}
  public void Send(object message,string app){
    try{
      if(helper==null||helper.HasExited){
        var start=new ProcessStartInfo(Application.ExecutablePath,"--workshop"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,StandardOutputEncoding=Encoding.UTF8};
        start.EnvironmentVariables["SteamAppId"]=start.EnvironmentVariables["SteamGameId"]=Steam.App.ToString();
        start.EnvironmentVariables["ORBITRY_WALLPAPER_ENGINE"]=app;
        var p=helper=Process.Start(start);
        p.OutputDataReceived+=(o,e)=>{if(e.Data!=null)Say(Api.Parse(e.Data));};
        p.BeginOutputReadLine();
      }
      var line=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(message)+"\n");
      helper.StandardInput.BaseStream.Write(line,0,line.Length);helper.StandardInput.BaseStream.Flush();
    }catch{Say(new Dictionary<string,object>{{"type","shopError"},{"error","Could not reach Steam. Try again."}});}
  }
  void Say(object message){
    if(message==null)return;
    try{ui.BeginInvoke(new Action(()=>post(message)));}catch{}
  }
  public void Dispose(){try{if(helper!=null&&!helper.HasExited)helper.StandardInput.Close();}catch{}helper=null;}

  static class Steam {
    public const uint App=431960;
    const string Dll="steam_api64.dll";
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]public static extern IntPtr LoadLibrary(string path);
    [DllImport(Dll)]public static extern int SteamAPI_InitFlat(byte[] error);
    [DllImport(Dll)][return:MarshalAs(UnmanagedType.I1)]public static extern bool SteamAPI_IsSteamRunning();
    [DllImport(Dll)]public static extern void SteamAPI_RunCallbacks();
    [DllImport(Dll)]public static extern void SteamAPI_Shutdown();
    [DllImport(Dll)]public static extern IntPtr SteamAPI_SteamUGC_v020();
    [DllImport(Dll)]public static extern IntPtr SteamAPI_SteamUtils_v010();
    [DllImport(Dll)][return:MarshalAs(UnmanagedType.I1)]public static extern bool SteamAPI_ISteamUtils_IsAPICallCompleted(IntPtr u,ulong call,out byte failed);
    [DllImport(Dll)][return:MarshalAs(UnmanagedType.I1)]public static extern bool SteamAPI_ISteamUtils_GetAPICallResult(IntPtr u,ulong call,byte[] data,int size,int kind,out byte failed);
    [DllImport(Dll)]public static extern ulong SteamAPI_ISteamUGC_CreateQueryAllUGCRequestPage(IntPtr u,int order,int matching,uint creator,uint consumer,uint page);
    [DllImport(Dll)]public static extern byte SteamAPI_ISteamUGC_SetSearchText(IntPtr u,ulong q,byte[] text);
    [DllImport(Dll)]public static extern byte SteamAPI_ISteamUGC_SetRankedByTrendDays(IntPtr u,ulong q,uint days);
    [DllImport(Dll)]public static extern byte SteamAPI_ISteamUGC_AddRequiredTag(IntPtr u,ulong q,byte[] tag);
    [DllImport(Dll)]public static extern byte SteamAPI_ISteamUGC_AddExcludedTag(IntPtr u,ulong q,byte[] tag);
    [DllImport(Dll)]public static extern ulong SteamAPI_ISteamUGC_SendQueryUGCRequest(IntPtr u,ulong q);
    [DllImport(Dll)]public static extern byte SteamAPI_ISteamUGC_GetQueryUGCResult(IntPtr u,ulong q,uint i,byte[] details);
    [DllImport(Dll)]public static extern byte SteamAPI_ISteamUGC_GetQueryUGCPreviewURL(IntPtr u,ulong q,uint i,byte[] url,uint size);
    [DllImport(Dll)]public static extern byte SteamAPI_ISteamUGC_ReleaseQueryUGCRequest(IntPtr u,ulong q);
    [DllImport(Dll)]public static extern ulong SteamAPI_ISteamUGC_SubscribeItem(IntPtr u,ulong id);
    [DllImport(Dll)]public static extern byte SteamAPI_ISteamUGC_DownloadItem(IntPtr u,ulong id,byte first);
    [DllImport(Dll)]public static extern uint SteamAPI_ISteamUGC_GetItemState(IntPtr u,ulong id);
    [DllImport(Dll)]public static extern byte SteamAPI_ISteamUGC_GetItemDownloadInfo(IntPtr u,ulong id,out ulong done,out ulong total);
  }

  // ---- the helper process ----
  sealed class Get {public ulong Id,Call;public bool Asked;public int Shown=-1;public long Since;}
  static readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=8*1024*1024};
  static Stream output;
  static void Out(object o){var b=Encoding.UTF8.GetBytes(json.Serialize(o)+"\n");output.Write(b,0,b.Length);output.Flush();}
  static byte[] Z(string s){return Encoding.UTF8.GetBytes(s+"\0");}
  static string Text(byte[] b,int at,int max){int n=0;while(n<max&&b[at+n]!=0)n++;return Encoding.UTF8.GetString(b,at,n);}
  public static void Serve(){
    output=Console.OpenStandardOutput();
    var inbox=new Queue<object>();bool closed=false;
    new Thread(()=>{
      try{using(var r=new StreamReader(Console.OpenStandardInput(),new UTF8Encoding(false))){string l;while((l=r.ReadLine())!=null)lock(inbox)inbox.Enqueue(Api.Parse(l));}}catch{}
      closed=true;
    }){IsBackground=true}.Start();
    try{
      var bin=Path.Combine(Environment.GetEnvironmentVariable("ORBITRY_WALLPAPER_ENGINE")??"","bin","steam_api64.dll");
      if(!File.Exists(bin)||Steam.LoadLibrary(bin)==IntPtr.Zero){Out(new {type="shopError",error="Install Wallpaper Engine in Steam to browse its Workshop."});return;}
      if(!Steam.SteamAPI_IsSteamRunning()&&!StartSteam()){Out(new {type="shopError",error="Steam could not be started."});return;}
      int state=-1;
      // A Steam that is just starting refuses for a while, also while nobody is signed in yet.
      for(int i=0;i<60&&!closed;i++){state=Steam.SteamAPI_InitFlat(new byte[1024]);if(state==0)break;if(i==0)Out(new {type="shopStatus",text="Waiting for Steam…"});Thread.Sleep(500);}
      if(state!=0){Out(new {type="shopError",error="Sign in to Steam with the account that owns Wallpaper Engine, then try again."});return;}
    }catch(Exception){Out(new {type="shopError",error="This version of Wallpaper Engine is not supported for downloads."});return;}
    try{Loop(inbox,()=>closed);}finally{Steam.SteamAPI_Shutdown();}
  }
  static bool StartSteam(){
    try{
      var exe=Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamExe","") as string;
      if(String.IsNullOrEmpty(exe)||!File.Exists(exe))return false;
      using(Process.Start(new ProcessStartInfo(exe.Replace('/','\\'),"-silent"){UseShellExecute=false})){}
      for(int i=0;i<80;i++){if(Steam.SteamAPI_IsSteamRunning())return true;Thread.Sleep(250);}
    }catch{}
    return false;
  }
  static void Loop(Queue<object> inbox,Func<bool> closed){
    IntPtr ugc=Steam.SteamAPI_SteamUGC_v020(),utils=Steam.SteamAPI_SteamUtils_v010();
    var gets=new List<Get>();ulong query=0,call=0;object asked=null;
    var clock=Stopwatch.StartNew();long used=0;
    while(true){
      Steam.SteamAPI_RunCallbacks();
      object msg=null;lock(inbox)if(inbox.Count>0)msg=inbox.Dequeue();
      if(msg!=null){
        used=clock.ElapsedMilliseconds;
        ulong id;
        if(Api.S(msg,"op")=="shop"){
          if(query!=0)Steam.SteamAPI_ISteamUGC_ReleaseQueryUGCRequest(ugc,query);
          asked=msg;query=Ask(ugc,msg);call=Steam.SteamAPI_ISteamUGC_SendQueryUGCRequest(ugc,query);
        }else if(Api.S(msg,"op")=="get"&&UInt64.TryParse(Api.S(msg,"item"),NumberStyles.None,CultureInfo.InvariantCulture,out id)&&!gets.Exists(g=>g.Id==id))
          gets.Add(new Get{Id=id,Call=Steam.SteamAPI_ISteamUGC_SubscribeItem(ugc,id),Since=used});
      }
      byte failed;
      if(call!=0&&Steam.SteamAPI_ISteamUtils_IsAPICallCompleted(utils,call,out failed)){
        var r=new byte[280];
        bool ok=Steam.SteamAPI_ISteamUtils_GetAPICallResult(utils,call,r,r.Length,3401,out failed)&&failed==0&&BitConverter.ToInt32(r,8)==1;
        call=0;
        if(ok)Out(Results(ugc,query,asked,BitConverter.ToUInt32(r,12),BitConverter.ToUInt32(r,16)));
        else Out(new {type="shopError",error="Steam did not answer the search. Try again."});
        Steam.SteamAPI_ISteamUGC_ReleaseQueryUGCRequest(ugc,query);query=0;
      }
      foreach(var g in gets.ToArray()){
        if(!g.Asked){
          if(!Steam.SteamAPI_ISteamUtils_IsAPICallCompleted(utils,g.Call,out failed))continue;
          var r=new byte[16];
          if(!Steam.SteamAPI_ISteamUtils_GetAPICallResult(utils,g.Call,r,r.Length,1313,out failed)||failed!=0||BitConverter.ToInt32(r,0)!=1){
            gets.Remove(g);Out(new {type="shopGet",item=g.Id.ToString(),error="Steam could not add this wallpaper."});continue;
          }
          g.Asked=true;g.Since=clock.ElapsedMilliseconds;Steam.SteamAPI_ISteamUGC_DownloadItem(ugc,g.Id,1);
        }
        uint s=Steam.SteamAPI_ISteamUGC_GetItemState(ugc,g.Id);
        // 4 installed, 8 needs update, 16 downloading, 32 waiting
        if((s&4)!=0&&(s&(8|16|32))==0){gets.Remove(g);Out(new {type="shopGet",item=g.Id.ToString(),done=true});continue;}
        ulong done,total;int part=0;
        if(Steam.SteamAPI_ISteamUGC_GetItemDownloadInfo(ugc,g.Id,out done,out total)!=0&&total>0)part=(int)(100*done/total);
        if(part!=g.Shown){g.Shown=part;g.Since=clock.ElapsedMilliseconds;Out(new {type="shopGet",item=g.Id.ToString(),part=part});}
        else if(clock.ElapsedMilliseconds-g.Since>180000){gets.Remove(g);Out(new {type="shopGet",item=g.Id.ToString(),error="The download stopped. Check Steam's downloads."});}
      }
      if(gets.Count==0&&(closed()||(call==0&&clock.ElapsedMilliseconds-used>120000)))return;
      Thread.Sleep(call!=0?15:gets.Count>0?120:60);
    }
  }
  static ulong Ask(IntPtr ugc,object msg){
    string text=Api.S(msg,"text"),kind=Api.S(msg,"kind"),sort=Api.S(msg,"sort");
    // 0 votes, 1 newest, 3 popular lately, 11 best match for the words
    int order=text!=""&&sort=="popular"?11:sort=="new"?1:sort=="top"?0:3;
    double page=Api.N(msg,"page");
    ulong q=Steam.SteamAPI_ISteamUGC_CreateQueryAllUGCRequestPage(ugc,order,0,Steam.App,Steam.App,(uint)(page>=1&&page<=1000?page:1));
    if(order==3)Steam.SteamAPI_ISteamUGC_SetRankedByTrendDays(ugc,q,7);
    if(text!="")Steam.SteamAPI_ISteamUGC_SetSearchText(ugc,q,Z(text));
    // The same limits as the installed list: rated for everyone, scenes and videos.
    Steam.SteamAPI_ISteamUGC_AddRequiredTag(ugc,q,Z("Everyone"));
    if(kind=="scene"||kind=="video")Steam.SteamAPI_ISteamUGC_AddRequiredTag(ugc,q,Z(kind=="scene"?"Scene":"Video"));
    foreach(var tag in new[]{"Web","Application","Preset","Asset","Mature","Questionable"})Steam.SteamAPI_ISteamUGC_AddExcludedTag(ugc,q,Z(tag));
    return q;
  }
  static object Results(IntPtr ugc,ulong q,object asked,uint count,uint total){
    var items=new List<object>();
    var d=new byte[16384];var url=new byte[1024];
    for(uint i=0;i<count;i++){
      if(Steam.SteamAPI_ISteamUGC_GetQueryUGCResult(ugc,q,i,d)==0||BitConverter.ToInt32(d,8)!=1)continue;
      ulong id=BitConverter.ToUInt64(d,0);
      Array.Clear(url,0,url.Length);Steam.SteamAPI_ISteamUGC_GetQueryUGCPreviewURL(ugc,q,i,url,(uint)url.Length);
      string picture=Text(url,0,1023),tags=","+Text(d,8187,1024)+",";
      Uri u;if(!Uri.TryCreate(picture,UriKind.Absolute,out u)||u.Scheme!="https")picture="";
      uint s=Steam.SteamAPI_ISteamUGC_GetItemState(ugc,id);
      items.Add(new {item=id.ToString(),title=Text(d,24,128),picture=picture,kind=tags.IndexOf(",Video,",StringComparison.OrdinalIgnoreCase)>=0?"video":"scene",size=(long)BitConverter.ToInt32(d,9492),installed=(s&4)!=0});
    }
    return new {type="shopList",text=Api.S(asked,"text"),kind=Api.S(asked,"kind"),sort=Api.S(asked,"sort"),page=(int)Api.N(asked,"page"),total=total,items=items};
  }
}
