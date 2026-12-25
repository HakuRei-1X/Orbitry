//! Wallpaper Engine draws a scene in its own window. This takes that window's finished frames through Windows
//! Graphics Capture and shows them on a DirectComposition layer underneath Orbitry's page. A frame never leaves
//! the graphics card. Every export returns quietly on failure: Orbitry then uses its older copying path.
use std::ffi::c_void;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use windows::core::{Interface, Result};
use windows::Foundation::{TimeSpan, TypedEventHandler};
use windows::Graphics::Capture::{Direct3D11CaptureFramePool, GraphicsCaptureItem, GraphicsCaptureSession};
use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
use windows::Graphics::DirectX::DirectXPixelFormat;
use windows::Win32::Foundation::{HMODULE, HWND};
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_HARDWARE;
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Direct2D::Common::{D2D1_BORDER_MODE_HARD, D2D_RECT_F};
use windows::Win32::Graphics::DirectComposition::*;
use windows::Win32::Graphics::Dxgi::Common::*;
use windows::Win32::Graphics::Dxgi::*;
use windows::Win32::System::WinRT::Direct3D11::{CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess};
use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;
use windows_numerics::Matrix3x2;


const SAMPLE_W: u32 = 32;
const SAMPLE_H: u32 = 18;

struct Gpu {
    device: ID3D11Device,
    context: ID3D11DeviceContext,
    chain: IDXGISwapChain1,
    comp: IDCompositionDesktopDevice,
    target: IDCompositionTarget,
    picture: IDCompositionVisual2,
    // The same picture again, blurred and cut to the title bar: frosted glass for the page's top bar.
    bar: IDCompositionVisual2,
    frost: IDCompositionVisual2,
    size: (u32, u32),
    host: (u32, u32),
    blur: f32,
    strip: [f32; 4],
    glass: f32,
}
// The device is multithread protected and every use goes through the mutex below.
unsafe impl Send for Gpu {}

struct Winrt(IDirect3DDevice);
// Windows marks this object as free-threaded; the frame pool is created free-threaded for the same reason.
unsafe impl Send for Winrt {}
unsafe impl Sync for Winrt {}

struct Shared {
    winrt: Winrt,
    gpu: Mutex<Gpu>,
    frames: AtomicU64,
    paused: AtomicBool,
}

pub struct Scene {
    shared: Arc<Shared>,
    pool: Direct3D11CaptureFramePool,
    session: GraphicsCaptureSession,
    token: i64,
}

impl Gpu {
    /// Fills the window and keeps the picture's shape, cropping evenly, like `object-fit: cover`.
    unsafe fn place(&self) -> Result<()> {
        let (sw, sh) = (self.size.0.max(1) as f32, self.size.1.max(1) as f32);
        let (w, h) = (self.host.0.max(1) as f32, self.host.1.max(1) as f32);
        // A blurred picture fades at its edges, so it is drawn slightly larger.
        let k = (w / sw).max(h / sh) * if self.blur > 0.0 { 1.05 } else { 1.0 };
        let m = Matrix3x2 { M11: k, M12: 0.0, M21: 0.0, M22: k, M31: (w - sw * k) / 2.0, M32: (h - sh * k) / 2.0 };
        self.picture.SetTransform2(&m)?;
        self.frost.SetTransform2(&m)?;
        self.soften(&self.picture, self.blur / k)?;
        let [x, y, wide, high] = self.strip;
        let shown = self.glass > 0.0 && wide > 0.0 && high > 0.0;
        if shown { self.frost.SetContent(&self.chain)? } else { self.frost.SetContent(None)? }
        self.soften(&self.frost, if shown { self.glass / k } else { 0.0 })?;
        self.bar.SetClip2(&D2D_RECT_F { left: x, top: y, right: x + wide, bottom: y + high })?;
        self.comp.Commit()
    }
    unsafe fn soften(&self, visual: &IDCompositionVisual2, blur: f32) -> Result<()> {
        if blur <= 0.0 { return visual.SetEffect(None); }
        let effect = self.comp.cast::<IDCompositionDevice3>()?.CreateGaussianBlurEffect()?;
        effect.SetStandardDeviation2(blur)?;
        effect.SetBorderMode(D2D1_BORDER_MODE_HARD)?;
        visual.SetEffect(&effect)
    }
    unsafe fn show(&mut self, texture: &ID3D11Texture2D) -> Result<()> {
        let back: ID3D11Texture2D = self.chain.GetBuffer(0)?;
        let area = D3D11_BOX { left: 0, top: 0, front: 0, right: self.size.0, bottom: self.size.1, back: 1 };
        self.context.CopySubresourceRegion(&back, 0, 0, 0, 0, texture, 0, Some(&area));
        self.chain.Present(0, DXGI_PRESENT(0)).ok()
    }
    unsafe fn resize(&mut self, w: u32, h: u32) -> Result<()> {
        self.chain.ResizeBuffers(0, w, h, DXGI_FORMAT_UNKNOWN, DXGI_SWAP_CHAIN_FLAG(0))?;
        self.size = (w, h);
        self.place()
    }
}

impl Scene {
    unsafe fn new(host: HWND, source: HWND, w: u32, h: u32, fps: u32) -> Result<Scene> {
        let mut device = None;
        let mut context = None;
        D3D11CreateDevice(None, D3D_DRIVER_TYPE_HARDWARE, HMODULE::default(), D3D11_CREATE_DEVICE_BGRA_SUPPORT, None, D3D11_SDK_VERSION, Some(&mut device), None, Some(&mut context))?;
        let (device, context) = (device.unwrap(), context.unwrap());
        let _ = device.cast::<ID3D11Multithread>()?.SetMultithreadProtected(true);
        let dxgi: IDXGIDevice1 = device.cast()?;
        dxgi.SetMaximumFrameLatency(1)?;

        let interop: IGraphicsCaptureItemInterop = windows::core::factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()?;
        let item: GraphicsCaptureItem = interop.CreateForWindow(source)?;
        let size = item.Size()?;
        let (sw, sh) = (size.Width.max(1) as u32, size.Height.max(1) as u32);

        let factory: IDXGIFactory2 = dxgi.GetAdapter()?.GetParent()?;
        let desc = DXGI_SWAP_CHAIN_DESC1 {
            Width: sw, Height: sh, Format: DXGI_FORMAT_B8G8R8A8_UNORM,
            SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
            BufferUsage: DXGI_USAGE_RENDER_TARGET_OUTPUT, BufferCount: 2, Scaling: DXGI_SCALING_STRETCH,
            SwapEffect: DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL, AlphaMode: DXGI_ALPHA_MODE_IGNORE, ..Default::default()
        };
        let chain = factory.CreateSwapChainForComposition(&device, &desc, None)?;
        let comp: IDCompositionDesktopDevice = DCompositionCreateDevice3(&dxgi)?;
        let target = comp.CreateTargetForHwnd(host, false)?;
        let (root, picture, bar, frost) = (comp.CreateVisual()?, comp.CreateVisual()?, comp.CreateVisual()?, comp.CreateVisual()?);
        picture.SetContent(&chain)?;
        picture.SetBitmapInterpolationMode(DCOMPOSITION_BITMAP_INTERPOLATION_MODE_LINEAR)?;
        root.AddVisual(&picture, false, None)?;
        bar.AddVisual(&frost, false, None)?;
        root.AddVisual(&bar, true, &picture)?;
        target.SetRoot(&root)?;
        let gpu = Gpu { device, context, chain, comp, target, picture, bar, frost, size: (sw, sh), host: (w, h), blur: 0.0, strip: [0.0; 4], glass: 0.0 };
        gpu.place()?;

        let winrt: IDirect3DDevice = CreateDirect3D11DeviceFromDXGIDevice(&dxgi)?.cast()?;
        let pool = Direct3D11CaptureFramePool::CreateFreeThreaded(&winrt, DirectXPixelFormat::B8G8R8A8UIntNormalized, 2, size)?;
        let session = pool.CreateCaptureSession(&item)?;
        let _ = session.SetIsCursorCaptureEnabled(false);
        let _ = session.SetIsBorderRequired(false);
        let _ = session.SetMinUpdateInterval(interval(fps));
        let shared = Arc::new(Shared { winrt: Winrt(winrt), gpu: Mutex::new(gpu), frames: AtomicU64::new(0), paused: AtomicBool::new(false) });
        let on = shared.clone();
        let token = pool.FrameArrived(&TypedEventHandler::new(move |pool: windows::core::Ref<Direct3D11CaptureFramePool>, _| {
            let Some(pool) = pool.as_ref() else { return Ok(()) };
            // Taking the frame out of the pool is what lets the next one arrive.
            let Ok(frame) = pool.TryGetNextFrame() else { return Ok(()) };
            // Wallpaper Engine's window changed size: this frame still has the old size, the next one fits.
            let now = frame.ContentSize()?;
            let (w, h) = (now.Width.max(1) as u32, now.Height.max(1) as u32);
            if let Ok(mut gpu) = on.gpu.lock() {
                if gpu.size != (w, h) {
                    let _ = frame.Close();
                    unsafe { gpu.resize(w, h) }?;
                    return pool.Recreate(&on.winrt.0, DirectXPixelFormat::B8G8R8A8UIntNormalized, 2, now);
                }
            }
            if !on.paused.load(Ordering::Relaxed) {
                let texture: ID3D11Texture2D = frame.Surface()?.cast::<IDirect3DDxgiInterfaceAccess>().and_then(|a| unsafe { a.GetInterface() })?;
                if let Ok(mut gpu) = on.gpu.lock() {
                    if unsafe { gpu.show(&texture) }.is_ok() { on.frames.fetch_add(1, Ordering::Relaxed); }
                }
            }
            let _ = frame.Close();
            Ok(())
        }))?;
        session.StartCapture()?;
        Ok(Scene { shared, pool, session, token })
    }

    /// A 32x18 copy of the current picture, for picking the accent colour.
    unsafe fn sample(&self, out: *mut u8) -> Result<()> {
        let gpu = self.shared.gpu.lock().map_err(|_| windows::core::Error::empty())?;
        let front: ID3D11Texture2D = gpu.chain.GetBuffer(1)?;
        let desc = D3D11_TEXTURE2D_DESC { Width: 1, Height: 1, MipLevels: 1, ArraySize: 1, Format: DXGI_FORMAT_B8G8R8A8_UNORM, SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 }, Usage: D3D11_USAGE_STAGING, CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32, ..Default::default() };
        let desc = D3D11_TEXTURE2D_DESC { Width: SAMPLE_W, Height: SAMPLE_H, ..desc };
        let mut small = None;
        gpu.device.CreateTexture2D(&desc, None, Some(&mut small))?;
        let small = small.unwrap();
        for y in 0..SAMPLE_H {
            for x in 0..SAMPLE_W {
                let (l, t) = ((2 * x + 1) * gpu.size.0 / (2 * SAMPLE_W), (2 * y + 1) * gpu.size.1 / (2 * SAMPLE_H));
                gpu.context.CopySubresourceRegion(&small, 0, x, y, 0, &front, 0, Some(&D3D11_BOX { left: l, top: t, front: 0, right: l + 1, bottom: t + 1, back: 1 }));
            }
        }
        let mut map = D3D11_MAPPED_SUBRESOURCE::default();
        gpu.context.Map(&small, 0, D3D11_MAP_READ, 0, Some(&mut map))?;
        for y in 0..SAMPLE_H as usize {
            std::ptr::copy_nonoverlapping((map.pData as *const u8).add(y * map.RowPitch as usize), out.add(y * SAMPLE_W as usize * 4), SAMPLE_W as usize * 4);
        }
        gpu.context.Unmap(&small, 0);
        Ok(())
    }
}

impl Drop for Scene {
    fn drop(&mut self) {
        let _ = self.pool.RemoveFrameArrived(self.token);
        let _ = self.session.Close();
        let _ = self.pool.Close();
        if let Ok(gpu) = self.shared.gpu.lock() {
            unsafe {
                let _ = gpu.target.SetRoot(None);
                let _ = gpu.comp.Commit();
            }
        }
    }
}

fn interval(fps: u32) -> TimeSpan {
    // Slightly under one frame, so a 60 Hz source is not cut to every third frame by rounding.
    TimeSpan { Duration: 10_000_000 / fps.clamp(5, 240) as i64 - 20_000 }
}
fn with(p: *mut c_void, f: impl FnOnce(&Scene) -> bool) -> i32 {
    if p.is_null() { return 0; }
    catch_unwind(AssertUnwindSafe(|| f(unsafe { &*(p as *const Scene) }))).unwrap_or(false) as i32
}

/// Null when this PC cannot do it. `error` receives the reason.
#[no_mangle]
pub unsafe extern "system" fn scene_open(host: HWND, source: HWND, w: i32, h: i32, fps: i32, error: *mut i32) -> *mut c_void {
    match catch_unwind(|| Scene::new(host, source, w.max(1) as u32, h.max(1) as u32, fps.max(1) as u32)) {
        Ok(Ok(s)) => Box::into_raw(Box::new(s)) as *mut c_void,
        Ok(Err(e)) => { if !error.is_null() { *error = e.code().0; } std::ptr::null_mut() }
        Err(_) => { if !error.is_null() { *error = -1; } std::ptr::null_mut() }
    }
}
#[no_mangle]
pub extern "system" fn scene_size(p: *mut c_void, w: i32, h: i32) -> i32 {
    with(p, |s| s.shared.gpu.lock().map(|mut g| { g.host = (w.max(1) as u32, h.max(1) as u32); unsafe { g.place() }.is_ok() }).unwrap_or(false))
}
/// Blur in pixels for the whole picture, and one blurred rectangle (the title bar).
#[no_mangle]
pub extern "system" fn scene_look(p: *mut c_void, blur: f32, x: f32, y: f32, w: f32, h: f32, glass: f32) -> i32 {
    with(p, |s| s.shared.gpu.lock().map(|mut g| { g.blur = blur.clamp(0.0, 64.0); g.strip = [x, y, w, h]; g.glass = glass.clamp(0.0, 64.0); unsafe { g.place() }.is_ok() }).unwrap_or(false))
}
#[no_mangle]
pub extern "system" fn scene_rate(p: *mut c_void, fps: i32) -> i32 { with(p, |s| s.session.SetMinUpdateInterval(interval(fps.max(1) as u32)).is_ok()) }
#[no_mangle]
pub extern "system" fn scene_pause(p: *mut c_void, on: i32) -> i32 { with(p, |s| { s.shared.paused.store(on != 0, Ordering::Relaxed); true }) }
#[no_mangle]
pub extern "system" fn scene_frames(p: *mut c_void) -> i64 { if p.is_null() { 0 } else { unsafe { (&*(p as *const Scene)).shared.frames.load(Ordering::Relaxed) as i64 } } }
/// `out` holds 32 x 18 x 4 bytes, blue first.
#[no_mangle]
pub extern "system" fn scene_sample(p: *mut c_void, out: *mut u8) -> i32 { with(p, |s| !out.is_null() && unsafe { s.sample(out) }.is_ok()) }
#[no_mangle]
pub unsafe extern "system" fn scene_close(p: *mut c_void) {
    if !p.is_null() { let _ = catch_unwind(AssertUnwindSafe(|| drop(Box::from_raw(p as *mut Scene)))); }
}
