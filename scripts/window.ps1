$ErrorActionPreference = "Stop"
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Probe {
  private delegate bool Visitor(IntPtr handle, IntPtr ctx);
  [DllImport("user32.dll")] static extern bool EnumWindows(Visitor callback, IntPtr ctx);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr handle);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr handle, out uint process);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr handle, out Rect rect);
  [DllImport("user32.dll")] static extern int GetWindowRgnBox(IntPtr handle, out Rect rect);
  struct Rect { public int left,top,right,bottom; }
  public static int Width(uint pid) {
    int width=0;
    EnumWindows(delegate(IntPtr h,IntPtr context) {
      uint id;
      Rect rect;
      GetWindowThreadProcessId(h,out id);
      if (id==pid && IsWindowVisible(h)) {
        // Measure the visible region, not the transparent WebView2 host.
        // Windows without a clipping region return ERROR (0).
        if (GetWindowRgnBox(h,out rect)==0 && !GetWindowRect(h,out rect)) return true;
        if (rect.bottom-rect.top>=20) width=Math.Max(width,rect.right-rect.left);
      }
      return true;
    },IntPtr.Zero);
    return width;
  }
}
'@
[Console]::WriteLine("ready")
while ($line = [Console]::ReadLine()) {
  $parts = $line.Split(' ')
  $start = [Diagnostics.Stopwatch]::StartNew()
  do {
    $width = [Probe]::Width([uint32]$parts[0])
    if ($width -ge [int]$parts[1]) { break }
    Start-Sleep -Milliseconds 10
  } while ($start.ElapsedMilliseconds -lt 12000)
  [Console]::WriteLine($width)
}
