using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

// The browser inside Orbitry has windows of its own: permission questions, sign-in boxes, download lists, a right-click menu.
// None of them may appear. What Orbitry needs is answered here, everything else is refused.
static class Quiet {
  static void Try(Action a){try{a();}catch{}} // An older WebView2 does not know every event.
  // own: the address of Orbitry's page, or null for websites, which get nothing.
  public static void Apply(CoreWebView2 core,string own){
    core.PermissionRequested+=(o,e)=>{
      bool ours=own!=null&&e.Uri.TrimEnd('/')==own;
      e.State=ours&&(e.PermissionKind==CoreWebView2PermissionKind.ClipboardRead||e.PermissionKind==CoreWebView2PermissionKind.Autoplay)?CoreWebView2PermissionState.Allow:CoreWebView2PermissionState.Deny;
      Try(()=>e.Handled=true);Try(()=>e.SavesInProfile=false);
    };
    // An answer given to the old question may still be saved.
    if(own!=null)Try(()=>{var _=core.Profile.SetPermissionStateAsync(CoreWebView2PermissionKind.ClipboardRead,own,CoreWebView2PermissionState.Allow);});
    Try(()=>core.Settings.IsBuiltInErrorPageEnabled=false);
    Try(()=>core.BasicAuthenticationRequested+=(o,e)=>{e.Cancel=true;});
    Try(()=>core.ClientCertificateRequested+=(o,e)=>{e.Cancel=true;e.Handled=true;});
    Try(()=>core.ServerCertificateErrorDetected+=(o,e)=>{e.Action=CoreWebView2ServerCertificateErrorAction.Cancel;});
    Try(()=>core.LaunchingExternalUriScheme+=(o,e)=>{e.Cancel=true;});
    Try(()=>core.ScreenCaptureStarting+=(o,e)=>{e.Cancel=true;e.Handled=true;});
    Try(()=>core.SaveAsUIShowing+=(o,e)=>{e.SuppressDefaultDialog=true;e.Cancel=true;});
    Try(()=>core.NotificationReceived+=(o,e)=>{e.Handled=true;});
  }

  // The right-click menu on websites, in Orbitry's colors. Only what works inside Orbitry is offered.
  static readonly HashSet<string> Known=new HashSet<string>{"back","forward","reload","undo","redo","cut","copy","paste","pasteAndMatchStyle","selectAll","openLinkInNewWindow","copyLinkLocation","copyImage","copyImageLocation","copyVideoFrame"};
  sealed class Colors:ProfessionalColorTable {
    static readonly Color bg=Color.FromArgb(27,27,31),on=Color.FromArgb(48,49,56),line=Color.FromArgb(58,59,67);
    public override Color ToolStripDropDownBackground{get{return bg;}}
    public override Color ImageMarginGradientBegin{get{return bg;}} public override Color ImageMarginGradientMiddle{get{return bg;}} public override Color ImageMarginGradientEnd{get{return bg;}}
    public override Color MenuItemSelected{get{return on;}} public override Color MenuItemBorder{get{return on;}}
    public override Color MenuItemSelectedGradientBegin{get{return on;}} public override Color MenuItemSelectedGradientEnd{get{return on;}}
    public override Color MenuBorder{get{return line;}} public override Color SeparatorDark{get{return line;}} public override Color SeparatorLight{get{return bg;}}
  }
  static ContextMenuStrip open;
  public static void Menu(Control web,CoreWebView2 core){
    Try(()=>core.ContextMenuRequested+=(o,e)=>{
      e.Handled=true;
      var menu=new ContextMenuStrip{ShowImageMargin=false,Renderer=new ToolStripProfessionalRenderer(new Colors()){RoundedEdges=false},Font=new Font("Segoe UI",9.75f),ForeColor=Color.FromArgb(230,231,236),Padding=new Padding(2,4,2,4)};
      bool gap=false;
      foreach(var item in e.MenuItems){
        if(item.Kind==CoreWebView2ContextMenuItemKind.Separator){gap=menu.Items.Count>0;continue;}
        if(item.Kind!=CoreWebView2ContextMenuItemKind.Command||!Known.Contains(item.Name)||!item.IsEnabled)continue;
        if(gap){menu.Items.Add(new ToolStripSeparator());gap=false;}
        int id=item.CommandId;string text=item.Name=="openLinkInNewWindow"?"Open link":item.Label;
        menu.Items.Add(new ToolStripMenuItem(text,null,(a,b)=>e.SelectedCommandId=id){Padding=new Padding(4,3,4,3)});
      }
      if(menu.Items.Count==0){menu.Dispose();return;}
      if(open!=null)open.Close();open=menu;
      var wait=e.GetDeferral();
      // The click arrives after "closed", so answer the browser one step later.
      menu.Closed+=(a,b)=>web.BeginInvoke(new Action(()=>{Try(()=>wait.Complete());if(open==menu)open=null;menu.Dispose();}));
      menu.Show(web,e.Location);
    });
  }
}
