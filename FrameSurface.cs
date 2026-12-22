using System;
using System.Runtime.InteropServices;

// A top-down 32-bit Windows DIB. The GPU reads BGRX from the same mapping
// used for the renderer window, without JPEG compression or Base64 transport.
sealed class FrameSurface : IDisposable {
  [StructLayout(LayoutKind.Sequential)]
  struct Header {
    public uint Size;public int Width,Height;public ushort Planes,BitCount;
    public uint Compression,ImageSize;public int X,Y;public uint Used,Important;
  }
  [DllImport("gdi32.dll")]static extern IntPtr CreateCompatibleDC(IntPtr target);
  [DllImport("gdi32.dll")]static extern bool DeleteDC(IntPtr target);
  [DllImport("gdi32.dll")]static extern IntPtr SelectObject(IntPtr target,IntPtr bmp);
  [DllImport("gdi32.dll")]static extern IntPtr CreateDIBSection(IntPtr target,ref Header header,uint usage,out IntPtr pixels,IntPtr mapping,uint offset);
  [DllImport("gdi32.dll")]static extern bool DeleteObject(IntPtr o);
  [DllImport("gdi32.dll")]static extern bool GdiFlush();
  [DllImport("user32.dll")]static extern bool PrintWindow(IntPtr window,IntPtr dc,uint flags);
  IntPtr dc,bmp,old;
  public readonly IntPtr Pixels;
  public FrameSurface(int width,int height,IntPtr mapping,uint offset) {
    var head=new Header{Size=(uint)Marshal.SizeOf(typeof(Header)),Width=width,Height=-height,Planes=1,BitCount=32};
    dc=CreateCompatibleDC(IntPtr.Zero);
    bmp=CreateDIBSection(dc,ref head,0,out Pixels,mapping,offset);
    if(dc==IntPtr.Zero||bmp==IntPtr.Zero){Dispose();throw new InvalidOperationException("Could not allocate the live wallpaper surface.");}
    old=SelectObject(dc,bmp);
    if(old==IntPtr.Zero){Dispose();throw new InvalidOperationException("Could not select the live wallpaper surface.");}
  }
  public bool Read(IntPtr hwnd){bool ok=PrintWindow(hwnd,dc,3);GdiFlush();return ok;}
  public void Dispose(){
    if(old!=IntPtr.Zero){SelectObject(dc,old);old=IntPtr.Zero;}
    if(bmp!=IntPtr.Zero){DeleteObject(bmp);bmp=IntPtr.Zero;}
    if(dc!=IntPtr.Zero){DeleteDC(dc);dc=IntPtr.Zero;}
  }
}
