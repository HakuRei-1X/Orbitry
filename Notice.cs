using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// Orbitry's own message window, shared by the app, setup and the uninstaller. Windows' message boxes are never used.
// Escape and the close button take the "safe" button. So does Enter, unless setup says otherwise: nothing is allowed by accident.
class Notice : Form {
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window,int attr,ref int value,int size);
  [DllImport("user32.dll")] static extern bool ReleaseCapture();
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h,int m,IntPtr w,IntPtr l);
  static readonly Color Back=Color.FromArgb(27,27,31),Fore=Color.FromArgb(230,231,236),Dim=Color.FromArgb(165,166,176),Line=Color.FromArgb(58,59,67);
  const int Head=42;
  int picked;
  readonly Image mark;
  Notice(string title,string text,string[] buttons,int main,int safe,int enter){
    AutoScaleDimensions=new SizeF(96,96);AutoScaleMode=AutoScaleMode.Dpi;DoubleBuffered=true;
    Text=title;Font=new Font("Segoe UI",10f);BackColor=Back;ForeColor=Fore;picked=safe;
    FormBorderStyle=FormBorderStyle.None;MaximizeBox=MinimizeBox=false;ShowInTaskbar=true;AccessibleDescription=text;
    try{Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);mark=new Icon(Icon,16,16).ToBitmap();}catch{}
    var name=new Label{Text=title,AutoSize=true,Location=new Point(mark==null?18:42,12),Font=new Font("Segoe UI Semibold",9.75f),ForeColor=Dim,UseMnemonic=false};Controls.Add(name);
    if(mark!=null)Controls.Add(new PictureBox{Image=mark,SizeMode=PictureBoxSizeMode.Zoom,Size=new Size(16,16),Location=new Point(18,13)});
    var words=new Label{Text=text,AutoSize=true,MaximumSize=new Size(430,0),Location=new Point(18,Head+10),UseMnemonic=false};Controls.Add(words);
    int w=Math.Max(340,words.PreferredWidth+40),y=words.Top+words.PreferredHeight+22,all=36;
    var made=new Button[buttons.Length];
    for(int i=0;i<buttons.Length;i++){int n=i;made[i]=Make(buttons[i],i==main);made[i].Click+=(o,e)=>{picked=n;Close();};all+=made[i].Width+(i>0?8:0);}
    w=Math.Max(w,all);int x=w-18;
    for(int i=buttons.Length-1;i>=0;i--){x-=made[i].Width;made[i].Location=new Point(x,y);x-=8;}
    foreach(var b in made)Controls.Add(b);
    var shut=new Button{Text="\u2715",FlatStyle=FlatStyle.Flat,Size=new Size(Head,Head-6),Location=new Point(w-Head-3,3),ForeColor=Dim,TabStop=false,AccessibleName="Close"};
    shut.FlatAppearance.BorderSize=0;shut.FlatAppearance.MouseOverBackColor=Color.FromArgb(196,43,28);shut.FlatAppearance.MouseDownBackColor=Color.FromArgb(160,36,24);
    shut.Click+=(o,e)=>Close();Controls.Add(shut);
    ClientSize=new Size(w,y+made[0].Height+18);AcceptButton=made[enter];CancelButton=made[safe];ActiveControl=made[enter];
    MouseDown+=Grab;name.MouseDown+=Grab;words.MouseDown+=Grab;
    Paint+=(o,e)=>{using(var p=new Pen(Line))e.Graphics.DrawRectangle(p,0,0,ClientSize.Width-1,ClientSize.Height-1);};
  }
  void Grab(object o,MouseEventArgs e){if(e.Button!=MouseButtons.Left)return;ReleaseCapture();SendMessage(Handle,0xA1,(IntPtr)2,IntPtr.Zero);}
  static Button Make(string text,bool main){
    var b=new Button{Text=text,UseMnemonic=false,FlatStyle=FlatStyle.Flat,AutoSize=false,Size=new Size(Math.Max(92,TextRenderer.MeasureText(text,new Font("Segoe UI",10f)).Width+28),34),BackColor=main?Fore:Color.FromArgb(38,38,44),ForeColor=main?Color.FromArgb(20,20,24):Fore};
    b.FlatAppearance.BorderColor=main?Fore:Color.FromArgb(70,71,80);b.FlatAppearance.MouseOverBackColor=main?Color.White:Color.FromArgb(54,54,62);
    // Shows which button Enter and Space press.
    b.GotFocus+=(o,e)=>b.FlatAppearance.BorderColor=Color.FromArgb(150,152,165);b.LostFocus+=(o,e)=>b.FlatAppearance.BorderColor=main?Fore:Color.FromArgb(70,71,80);
    return b;
  }
  protected override CreateParams CreateParams{get{var p=base.CreateParams;p.ClassStyle|=0x20000;return p;}} // shadow
  protected override void OnHandleCreated(EventArgs e){base.OnHandleCreated(e);int dark=1,round=3;try{DwmSetWindowAttribute(Handle,20,ref dark,4);DwmSetWindowAttribute(Handle,33,ref round,4);}catch{}}
  protected override void Dispose(bool all){if(all&&mark!=null)mark.Dispose();base.Dispose(all);}
  // Returns the number of the button that was pressed. Closing the window is the safe one.
  public static int Choose(IWin32Window owner,string title,string text,string[] buttons,int main,int safe,int enter=-1){
    using(var f=new Notice(title,text,buttons,main,safe,enter<0?safe:enter)){
      f.StartPosition=owner==null?FormStartPosition.CenterScreen:FormStartPosition.CenterParent;f.TopMost=owner==null;
      if(owner==null)f.Shown+=(o,e)=>f.Activate();
      f.ShowDialog(owner);return f.picked;
    }
  }
  public static bool Ask(IWin32Window owner,string title,string text,string yes,string no){return Choose(owner,title,text,new[]{no,yes},1,0)==1;}
  public static void Tell(string text){Choose(null,"Orbitry",text,new[]{"OK"},0,0);}
}
