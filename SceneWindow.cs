using System;
using System.Diagnostics;
using System.Text;
using System.Runtime.InteropServices;

// Only touch a verified renderer started by Orbitry, never the user's Wallpaper Engine desktop or settings.
public static class SceneWindow {
  [ComImport,Guid("56FDF342-FD6D-11D0-958A-006097C9A090"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ITaskbarList {
    void HrInit();void AddTab(IntPtr hwnd);void DeleteTab(IntPtr hwnd);void ActivateTab(IntPtr hwnd);void SetActiveAlt(IntPtr hwnd);
  }
  [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr h,StringBuilder name,int size);
  [DllImport("user32.dll",SetLastError=true)]static extern int GetWindowLong(IntPtr h,int index);
  [DllImport("user32.dll",SetLastError=true)]static extern int SetWindowLong(IntPtr h,int index,int bits);
  [DllImport("user32.dll")]static extern bool SetWindowPos(IntPtr h,IntPtr next,int x,int y,int width,int height,uint flags);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern IntPtr FindWindow(string cls,string title);
  const int Extended=-20, Tool=0x80, App=0x40000, NoActivate=0x08000000;
  public static bool KeepInTray(IntPtr h,string path,string expected) {
    if(h==IntPtr.Zero||!expected.StartsWith("Orbitry-",StringComparison.Ordinal)||expected.Length!=40)return false;
    Guid id;if(!Guid.TryParseExact(expected.Substring(8),"N",out id))return false;
    uint pid;GetWindowThreadProcessId(h,out pid);
    var title=new StringBuilder(128);GetWindowText(h,title,title.Capacity);
    if(title.ToString()!=expected || FindWindow(null,expected)!=h || pid==0)return false;
    using(var p=Process.GetProcessById((int)pid)){
      if((p.ProcessName!="wallpaper64" && p.ProcessName!="wallpaper32")||!String.Equals(p.MainModule.FileName,path,StringComparison.OrdinalIgnoreCase))return false;
    }
    var flags=GetWindowLong(h,Extended);
    var desired=(flags|Tool|NoActivate)&~App;
    if(flags!=desired) {
      SetWindowLong(h,Extended,desired);
      SetWindowPos(h,IntPtr.Zero,0,0,0,0,1|2|4|16|32);
    }
    ITaskbarList taskbar=null;
    try {
      taskbar=(ITaskbarList)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("56FDF344-FD6D-11D0-958A-006097C9A090")));
      taskbar.HrInit();taskbar.DeleteTab(h);
    }catch{}finally{if(taskbar!=null)Marshal.ReleaseComObject(taskbar);}
    return (GetWindowLong(h,Extended)&(Tool|App|NoActivate))==(Tool|NoActivate);
  }
}

