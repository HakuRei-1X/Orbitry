using System;
using System.Linq;
using System.Diagnostics;
using System.Collections.Generic;
using System.Windows.Automation;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.WinForms;

// One local window, one reviewed accessibility action. No background input or network listener.
sealed class ComputerControl {
  readonly WebView2 board;
  readonly Dictionary<string,IntPtr> windows=new Dictionary<string,IntPtr>();
  readonly Dictionary<string,Action> actions=new Dictionary<string,Action>();
  string ticket="",agent="",window="";
  bool busy;
  int generation;
  public ComputerControl(WebView2 view){board=view;}
  public void Clear(){generation++;ticket="";windows.Clear();actions.Clear();}
  static string Key(){return Guid.NewGuid().ToString("N");}
  void Reply(object data){
    if(!board.IsDisposed&&board.CoreWebView2!=null&&board.CoreWebView2.Source==Api.Base+"/")
      board.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(data));
  }
  static string Label(string text){
    var value=new string((text??"").Where(c=>!Char.IsControl(c)&&Char.GetUnicodeCategory(c)!=System.Globalization.UnicodeCategory.Format).Take(90).ToArray());
    return value.Trim();
  }
  static readonly int self=Process.GetCurrentProcess().Id,session=Process.GetCurrentProcess().SessionId;
  static bool Eligible(AutomationElement e){
    var c=e.Current;
    return c.IsEnabled&&!c.IsOffscreen&&!c.IsPassword&&c.ProcessId!=self;
  }
  internal static Dictionary<string,Action> Scan(IntPtr handle,string title){
    var root=AutomationElement.FromHandle(handle);
    if(Label(root.Current.Name)!=title)throw new InvalidOperationException();
    var result=new Dictionary<string,Action>();
    var condition=new OrCondition(new PropertyCondition(AutomationElement.IsInvokePatternAvailableProperty,true),
      new PropertyCondition(AutomationElement.IsTogglePatternAvailableProperty,true),
      new PropertyCondition(AutomationElement.IsSelectionItemPatternAvailableProperty,true));
    foreach(AutomationElement element in root.FindAll(TreeScope.Descendants,condition)){
      if(result.Count>=80)break;
      try{
        if(!Eligible(element))continue;
        var name=Label(element.Current.Name);if(name=="")continue;
        var target=element;
        object p;Action run;string verb;
        if(target.TryGetCurrentPattern(TogglePattern.Pattern,out p)){run=((TogglePattern)p).Toggle;verb="Toggle";}
        else if(target.TryGetCurrentPattern(SelectionItemPattern.Pattern,out p)){run=((SelectionItemPattern)p).Select;verb="Select";}
        else if(target.TryGetCurrentPattern(InvokePattern.Pattern,out p)){run=((InvokePattern)p).Invoke;verb="Press";}
        else continue;
        string label=(result.Count+1)+" · "+verb+" · "+name;
        result.Add(label,()=>{
          if(!Eligible(target)||Label(target.Current.Name)!=name||Label(root.Current.Name)!=title||
             !Automation.Compare(root,AutomationElement.FromHandle(handle)))throw new InvalidOperationException();
          var parent=target;
          for(int i=0;i<100&&parent!=null;i++){
            if(Automation.Compare(root,parent)){run();return;}
            parent=TreeWalker.RawViewWalker.GetParent(parent);
          }
          throw new InvalidOperationException();
        });
      }catch(ElementNotAvailableException){}
    }
    return result;
  }
  public async void Handle(string raw){
    if(raw.Length>2048)return;
    var msg=Api.Parse(raw);string op=Api.S(msg,"op"),k=Api.S(msg,"agent");
    if(k!="codex"&&k!="claude"&&k!="local")return;
    if(op=="end"){if(k==agent)Clear();return;}
    if(busy){Reply(new{type="pc",agent=k,error="Another window is being inspected. Try again."});return;}
    int gen=generation;
    try{
      busy=true;
      if(op=="list"){
        Clear();gen=generation;agent=k;
        var list=new List<object>();

        foreach(var proc in Process.GetProcesses())using(proc)try{
          if(proc.Id==self||proc.MainWindowHandle==IntPtr.Zero||proc.SessionId!=session)continue;
          string title=Label(proc.MainWindowTitle);if(title=="")continue;
          string key=Key();windows[key]=proc.MainWindowHandle;list.Add(new{key,title});
        }catch{}
        Reply(new{type="pc",agent=k,windows=list});return;
      }
      if(k!=agent)throw new InvalidOperationException();
      if(op=="scan"){
        IntPtr handle;
        if(!windows.TryGetValue(Api.S(msg,"key"),out handle))throw new InvalidOperationException();
        string title=Api.S(msg,"title");
        actions.Clear();ticket="";
        var found=await Task.Run(()=>Scan(handle,title));
        if(gen!=generation)return;
        foreach(var pair in found)actions.Add(pair.Key,pair.Value);
        ticket=Key();window=title;
        Reply(new{type="pc",agent=k,ticket,controls=actions.Keys.ToArray()});return;
      }
      Action execute;string label=Api.S(msg,"label");
      if(op!="run"||ticket==""||Api.S(msg,"ticket")!=ticket||!actions.TryGetValue(label,out execute))throw new InvalidOperationException();
      ticket="";actions.Clear();
      var approved=MessageBox.Show(board,k+" requests one action in\n"+window+"\n\n"+label+"\n\nAllow once?","Tandem · Computer use",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes;
      if(approved&&gen==generation)await Task.Run(execute);
      if(gen==generation)Reply(new{type="pc",agent=k,done=approved});
    }catch{if(gen==generation)Reply(new{type="pc",agent=k,error="The window changed or cannot be controlled. Choose it again."});}
    finally{busy=false;}
  }
}
