# The four thin edge windows and pointer pass input through. Only the command bar accepts clicks.
param([string]$Rgb='161,180,203',[int]$ParentPid=0,[string]$Agent='agent',[string]$StopFile='',[string]$AllowFile='',[string]$Name='')
$ErrorActionPreference='Stop'
if (!$AllowFile) { $AllowFile=Join-Path $PSScriptRoot "pc-screens-$Agent.txt" }
Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase,System.Xaml,System.Windows.Forms,System.Drawing
$refs = @([Windows.Window], [Windows.Media.Brush], [Windows.Threading.Dispatcher], [System.Xaml.XamlReader], [Windows.Forms.Screen], [Drawing.Rectangle]) | ForEach-Object { $_.Assembly.Location }
Add-Type -ReferencedAssemblies $refs -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Shapes;
using System.Windows.Threading;
using Screen=System.Windows.Forms.Screen;
using Box=System.Drawing.Rectangle;

public class ComputerGlow {
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h,int i);
  [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h,int i,int style);
  [DllImport("user32.dll")] static extern bool SetWindowDisplayAffinity(IntPtr h,uint affinity);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h,IntPtr z,int x,int y,int w,int height,uint flags);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  readonly Dispatcher ui=Dispatcher.CurrentDispatcher;
  readonly List<Border> choices=new List<Border>();
  readonly List<Window> windows=new List<Window>();
  readonly bool animate=SystemParameters.ClientAreaAnimation;
  readonly SolidColorBrush accent=new SolidColorBrush();
  readonly SolidColorBrush light=new SolidColorBrush();
  
  readonly string agent,name,stopFile,allowFile;
  string allowed;
  Window pointer;
  Ellipse ripple;
  Border tag;
  int lastX,lastY;

  public ComputerGlow(string id,string rgb,string stop,string allow,string shown){
    agent=id; stopFile=stop; allowFile=allow;
    name=shown!=""?shown:id=="claude"?"Claude":id=="codex"?"Codex":"Agent";
    SetAccent(rgb);
    try{allowed=File.ReadAllText(allow).Trim();}catch{allowed="all";}
    if(allowed=="")allowed="all";
  }
  void SetAccent(string rgb){
    var c=rgb.Split(',');
    byte r,g,b;
    if(c.Length!=3||!byte.TryParse(c[0],out r)||!byte.TryParse(c[1],out g)||!byte.TryParse(c[2],out b))return;
    accent.Color=Color.FromRgb(r,g,b);
    light.Color=Color.FromRgb((byte)((r+255)/2),(byte)((g+255)/2),(byte)((b+255)/2));
  }
  static Color Hex(string hex){return (Color)ColorConverter.ConvertFromString(hex);}
  static SolidColorBrush Paint(Color c){return new SolidColorBrush(c);}
  static SolidColorBrush Ink(string hex){return Paint(Hex(hex));}
  static Color Alpha(Color c,byte a){c.A=a;return c;}
  static DoubleAnimation Tween(double a,double b,double seconds,bool loop=false){
    var anim=new DoubleAnimation(a,b,TimeSpan.FromSeconds(seconds));
    anim.EasingFunction=new SineEase{EasingMode=EasingMode.EaseInOut};
    if(loop){anim.AutoReverse=true;anim.RepeatBehavior=RepeatBehavior.Forever;}
    return anim;
  }
  static LinearGradientBrush Gradient(double x,double y,params GradientStop[] stops){
    return new LinearGradientBrush(new GradientStopCollection(stops),new Point(0,0),new Point(x,y));
  }
  // Keep the desktop out of the animated surface: only a narrow strip is composited at each edge.
  Grid Edge(int side){
    var g=new Grid{ClipToBounds=true};
    bool horizontal=side%2==0;
    double x=horizontal?1:0,y=1-x;
    var mask=Gradient(y,x,new GradientStop(Alpha(Colors.White,242),0),
      new GradientStop(Alpha(Colors.White,150),.063),new GradientStop(Alpha(Colors.White,50),.21),
      new GradientStop(Alpha(Colors.White,12),.43),new GradientStop(Colors.Transparent,.79));
    var haze=new Border{Background=accent,OpacityMask=mask};
    g.Children.Add(haze);
    var bloom=Gradient(y,x,new GradientStop(Alpha(Colors.White,200),0),new GradientStop(Colors.Transparent,.08));
    g.Children.Add(new Border{Background=light,OpacityMask=bloom});
    // A tiled alpha mask keeps the small characters sharp and avoids a timer per glyph.
    for(int i=0;i<2;i++){
      var glyphs=new DrawingGroup();
      var random=new Random(27+side*3+i);
      using(var dc=glyphs.Open()){
        var face=new Typeface("Consolas");
        const string alphabet=".:+*-=";
        for(int row=0;row<4;row++){
          var line=new char[64];
          for(int col=0;col<line.Length;col++)line[col]=random.Next(10)<(4-row)?alphabet[random.Next(alphabet.Length)]:' ';
          var text=new FormattedText(new string(line),System.Globalization.CultureInfo.InvariantCulture,
            FlowDirection.LeftToRight,face,10,Paint(Alpha(Colors.White,(byte)(118-row*27))),1.0);
          dc.DrawText(text,new Point(0,9+row*10));
        }
      }
      var tile=new DrawingBrush(glyphs){TileMode=TileMode.Tile,ViewboxUnits=BrushMappingMode.Absolute,
        Viewbox=new Rect(0,0,352,52),ViewportUnits=BrushMappingMode.Absolute,Viewport=new Rect(0,0,352,52)};
      if(!horizontal)tile.Transform=new MatrixTransform(0,1,1,0,0,0);
      tile.Freeze();
      var layer=new Border{Background=light,OpacityMask=tile,Opacity=i==0?.7:.3};
      if(animate)layer.BeginAnimation(UIElement.OpacityProperty,Tween(i==0?.78:.12,i==0?.12:.78,2.8,true));
      g.Children.Add(layer);
    }
    if(side==1||side==2){
      g.RenderTransformOrigin=new Point(.5,.5);
      g.RenderTransform=new ScaleTransform(side==1?-1:1,side==2?-1:1);
    }
    if(animate)haze.BeginAnimation(UIElement.OpacityProperty,Tween(.67,1,2.1,true));
    return g;
  }
  FrameworkElement Icon(){
    bool claude=agent=="claude";
    var shape=new Polyline{Stroke=accent,StrokeThickness=claude?2:1.6,StrokeLineJoin=PenLineJoin.Round,
      StrokeStartLineCap=PenLineCap.Round,StrokeEndLineCap=PenLineCap.Round};
    var canvas=new Canvas{Width=22,Height=22};
    canvas.Children.Add(shape);
    int steps=claude?12:96;
    for(int i=0;i<=steps;i++){
      double a=i*Math.PI*2/steps,r=claude?(i%2==0?9:6.4):8.5+Math.Cos(8*a);
      if(claude)shape.Points.Add(new Point(11,11));
      shape.Points.Add(new Point(11+r*Math.Cos(a),11+r*Math.Sin(a)));
    }
    if(!claude)canvas.Children.Add(new System.Windows.Shapes.Path{Data=Geometry.Parse("M7.5,9 L10,11 7.5,13 M11.5,13 H15"),
      Stroke=accent,StrokeThickness=1.55,StrokeLineJoin=PenLineJoin.Round});
    return canvas;
  }
  static TextBlock Text(string s,double size,Brush ink){
    return new TextBlock{Text=s,FontFamily=new FontFamily("Segoe UI"),FontSize=size,FontWeight=FontWeights.SemiBold,
      Foreground=ink,VerticalAlignment=VerticalAlignment.Center,TextAlignment=TextAlignment.Center};
  }
  static Border Pill(UIElement content,Brush fill,double radius){
    return new Border{Background=fill,CornerRadius=new CornerRadius(radius),Child=content,VerticalAlignment=VerticalAlignment.Center};
  }
  static StackPanel Row(){return new StackPanel{Orientation=Orientation.Horizontal,VerticalAlignment=VerticalAlignment.Center};}
  static void ActionButton(Border b,Action action){
    b.Cursor=System.Windows.Input.Cursors.Hand;
    b.MouseEnter+=(s,e)=>b.Opacity=.78;
    b.MouseLeave+=(s,e)=>b.Opacity=1;
    b.MouseLeftButtonUp+=(s,e)=>{e.Handled=true;action();};
  }
  void Select(string value){
    try{File.WriteAllText(allowFile,value);}catch{return;}
    allowed=value;
    UpdateChoices();
  }
  void UpdateChoices(){
    foreach(Border b in choices){
      bool selected=(string)b.Tag==allowed;
      b.Background=selected?accent:Brushes.Transparent;
      ((TextBlock)b.Child).Foreground=selected?Ink("#111621"):Ink("#E0E4ED");
    }
  }
  void Stop(){
    try{File.WriteAllText(stopFile,agent);}
    catch{return;}
    ui.InvokeShutdown();
  }
  FrameworkElement Bar(int count){
    var row=Row();
    var signal=new Grid{Width=26,Height=26,Margin=new Thickness(0,0,7,0)};
    signal.Children.Add(Icon());
    if(animate)signal.BeginAnimation(UIElement.OpacityProperty,Tween(.72,1,1.5,true));
    row.Children.Add(signal);
    row.Children.Add(Text(name+" is using your computer",13,Brushes.White));
    if(count>1){
      var group=Row();
      var picker=Pill(group,Ink("#68000000"),14);
      picker.Padding=new Thickness(3);picker.Margin=new Thickness(14,0,0,0);
      group.Children.Add(new System.Windows.Shapes.Path{Data=Geometry.Parse("M1,1 H15 V10 H1 Z M8,10 V13 M4,13 H12"),
        Stroke=Ink("#CCD1DC"),StrokeThickness=1.35,VerticalAlignment=VerticalAlignment.Center,Margin=new Thickness(7,0,8,0)});
      for(int i=0;i<=count;i++){
        string value=i==0?"all":i.ToString();
        var choice=Pill(Text(i==0?"All":value,12,Brushes.White),Brushes.Transparent,12);
        choice.Tag=value;choice.Width=i==0?36:26;choice.Height=24;
        choice.ToolTip=Tip(i==0?"Allow all screens":"Limit to screen "+value);
        ActionButton(choice,()=>Select(value));choices.Add(choice);group.Children.Add(choice);
      }
      UpdateChoices();row.Children.Add(picker);
    }
    var esc=Pill(Text("Esc",11,Ink("#E5E8F1")),Ink("#16FFFFFF"),5);
    esc.BorderBrush=Ink("#36FFFFFF");esc.BorderThickness=new Thickness(1);
    esc.Padding=new Thickness(6,2,6,3);esc.Margin=new Thickness(14,0,8,0);esc.ToolTip=Tip("Press Esc to stop");
    row.Children.Add(esc);
    var stopRow=Row();
    stopRow.Children.Add(new Border{Background=Ink("#FF938C"),Width=9,Height=9,CornerRadius=new CornerRadius(2),Margin=new Thickness(0,0,6,0)});
    stopRow.Children.Add(Text("Stop",12,Ink("#FFB9B4")));
    var stop=Pill(stopRow,Ink("#66A43338"),16);
    stop.BorderBrush=Ink("#75FF8078");stop.BorderThickness=new Thickness(1);
    stop.Padding=new Thickness(12,0,12,0);stop.Height=31;stop.ToolTip=Tip("Stop computer use (Esc)");
    ActionButton(stop,Stop);row.Children.Add(stop);
    var pill=Pill(row,Gradient(0,1,new GradientStop(Hex("#DF292C36"),0),new GradientStop(Hex("#E511131C"),1)),25);
    pill.BorderThickness=new Thickness(1);
    pill.BorderBrush=Ink("#5AFFFFFF");
    pill.Padding=new Thickness(10,7,8,7);
    return new Viewbox{Child=pill,Stretch=Stretch.Uniform,StretchDirection=StretchDirection.DownOnly};
  }
  static ToolTip Tip(string text){
    return new ToolTip{Content=new TextBlock{Text=text,FontFamily=new FontFamily("Segoe UI"),FontSize=12,Foreground=Ink("#E6E7EC")},Background=Ink("#1B1B1F"),BorderBrush=Ink("#3A3B43"),BorderThickness=new Thickness(1),Padding=new Thickness(9,5,9,6),HasDropShadow=false};
  }
  Canvas Pointer(){
    var marker=new Canvas{Width=212,Height=124};
    ripple=new Ellipse{Width=48,Height=48,Stroke=accent,StrokeThickness=2,Opacity=0,RenderTransformOrigin=new Point(.5,.5)};
    Canvas.SetLeft(ripple,82);Canvas.SetTop(ripple,38);marker.Children.Add(ripple);
    var arrow=new System.Windows.Shapes.Path{
      Data=Geometry.Parse("M1,1 L24,13 Q25,14 23,15 L15,16 L11,24 Q10,26 9,24 Z"),
      Stroke=Brushes.White,StrokeThickness=1.6,StrokeLineJoin=PenLineJoin.Round,
      Fill=accent,
      Effect=new DropShadowEffect{Color=Colors.Black,BlurRadius=5,ShadowDepth=1,Opacity=.78}};
    Canvas.SetLeft(arrow,105);Canvas.SetTop(arrow,61);marker.Children.Add(arrow);
    tag=Pill(Text(name,12,Ink("#12151D")),accent,11);
    tag.Padding=new Thickness(10,3,10,4);
    tag.Effect=new DropShadowEffect{Color=Colors.Black,BlurRadius=6,ShadowDepth=1,Opacity=.55};
    Canvas.SetLeft(tag,125);Canvas.SetTop(tag,82);marker.Children.Add(tag);
    return marker;
  }
  void Mark(string message){
    if(message.StartsWith("rgb ")){SetAccent(message.Substring(4));return;}
    if(message=="idle"||message=="active"){
      if(animate)foreach(var window in windows){
        var layer=(FrameworkElement)window.Content;
        if(message=="idle")layer.BeginAnimation(UIElement.OpacityProperty,Tween(layer.Opacity,0,.56));
        else if(layer.Opacity<1)layer.BeginAnimation(UIElement.OpacityProperty,Tween(layer.Opacity,1,.16));
      }
      return;
    }
    string[] parts=message.Split(' ');
    int x,y;
    if(parts.Length!=3||!int.TryParse(parts[1],out x)||!int.TryParse(parts[2],out y))return;
    var monitor=Screen.FromPoint(new System.Drawing.Point(x,y)).Bounds;
    if(!monitor.Contains(x,y))return;
    lastX=x;lastY=y;
    double scale=Scale(pointer);
    Canvas.SetLeft(tag,x+100*scale>monitor.Right?15:125);
    Canvas.SetTop(tag,y+55*scale>monitor.Bottom?15:82);
    Position(pointer,x-(int)Math.Round(106*scale),y-(int)Math.Round(62*scale),212*scale,124*scale);
    if(!pointer.IsVisible)pointer.Show();
    if(animate){
      if(parts[0]=="click"||parts[0]=="drag"){
        var zoom=new ScaleTransform();
        ripple.RenderTransform=zoom;
        zoom.BeginAnimation(ScaleTransform.ScaleXProperty,Tween(.2,1.2,.48));
        zoom.BeginAnimation(ScaleTransform.ScaleYProperty,Tween(.2,1.2,.48));
        ripple.BeginAnimation(UIElement.OpacityProperty,Tween(1,0,.48));
      }
      tag.BeginAnimation(UIElement.OpacityProperty,Tween(.5,1,.16));
    }
  }
  static double Scale(Window w){return HwndSource.FromHwnd(new WindowInteropHelper(w).Handle).CompositionTarget.TransformToDevice.M11;}
  static void Position(Window w,int x,int y,double width,double height){
    SetWindowPos(new WindowInteropHelper(w).Handle,new IntPtr(-1),x,y,(int)Math.Round(width),(int)Math.Round(height),0x10);
  }
  Window Overlay(FrameworkElement content,bool interactive){
    var w=new Window{WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,AllowsTransparency=true,
      Background=Brushes.Transparent,ShowInTaskbar=false,ShowActivated=false,Topmost=true,Content=content,
      WindowStartupLocation=WindowStartupLocation.Manual,Width=1,Height=1,UseLayoutRounding=true};
    var h=new WindowInteropHelper(w).EnsureHandle();
    SetWindowLong(h,-20,GetWindowLong(h,-20)|0x8000080|(interactive?0:0x20));
    SetWindowDisplayAffinity(h,0x11);
    HwndSource.FromHwnd(h).AddHook(NoActivate);
    windows.Add(w);
    if(animate)content.BeginAnimation(UIElement.OpacityProperty,Tween(0,1,.28));
    return w;
  }
  static IntPtr NoActivate(IntPtr hwnd,int msg,IntPtr wp,IntPtr lp,ref bool handled){
    if(msg==0x21){handled=true;return new IntPtr(3);}
    return IntPtr.Zero;
  }
  void Frame(Box rect,int count){
    for(int i=0;i<4;i++){
      var edge=Overlay(Edge(i),false);
      int d=(int)Math.Round(52*Scale(edge));
      Position(edge,i==1?rect.Right-d:rect.Left,i==2?rect.Bottom-d:rect.Top,
        i%2==0?rect.Width:d,i%2==0?d:rect.Height);
      edge.Show();
    }
    var bar=Bar(count);
    var window=Overlay(bar,true);
    double scale=Scale(window);
    bar.Measure(new Size((rect.Width-16)/scale,60));
    int width=(int)Math.Ceiling(bar.DesiredSize.Width*scale);
    int height=(int)Math.Ceiling(bar.DesiredSize.Height*scale);
    Position(window,rect.X+(rect.Width-width)/2,rect.Y+(int)(14*scale),width,height);
    window.Show();
  }
  public void Run(int parent){
    SetProcessDPIAware();
    var screens=Screen.AllScreens;
    foreach(var s in screens)Frame(s.Bounds,screens.Length);
    pointer=Overlay(Pointer(),false);
    var clock=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(60)};
    int tick=0;
    clock.Tick+=(s,e)=>{
      if(pointer.IsVisible){
        var p=System.Windows.Forms.Cursor.Position;
        if(Math.Abs(p.X-lastX)>3||Math.Abs(p.Y-lastY)>3)pointer.Hide();
      }
      if(parent>0&&++tick%15==0){
        try{using(var process=System.Diagnostics.Process.GetProcessById(parent)){if(process.HasExited)ui.InvokeShutdown();}}
        catch(ArgumentException){ui.InvokeShutdown();}
      }
    };
    clock.Start();
    var input=new Thread(new ThreadStart(delegate{
      try{
        string line;
        while((line=Console.ReadLine())!=null){
          string message=line;
          ui.BeginInvoke(new Action(()=>Mark(message)));
        }
      }catch(IOException){}
    }));
    input.IsBackground=true;input.Start();
    Dispatcher.Run();
  }
}
'@
$glow=[ComputerGlow]::new($Agent,$Rgb,$StopFile,$AllowFile,$Name)
$glow.Run($ParentPid)

