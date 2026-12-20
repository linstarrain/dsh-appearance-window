param(
  [string]$Action = 'place',
  [string]$Title = 'DSH 外观设置',
  [string]$ProcessName = 'msedge',
  [string]$Side = 'auto',
  [int]$X = -999999,
  [int]$Y = -999999,
  [int]$Width = 0,
  [int]$Height = 0,
  [int]$Topmost = 1,
  [int]$FitSide = 0,
  [int]$TimeoutMs = 9000,
  [int]$IncludeHidden = 0
)

$script:IncludeHidden = ($IncludeHidden -eq 1)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class DshAppearanceWin32 {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  public struct RECT { public int Left, Top, Right, Bottom; }
  public static bool Match(IntPtr h, string part, string procName, bool includeHidden) {
    if(!includeHidden && !IsWindowVisible(h)) return false;
    var sb = new StringBuilder(512);
    GetWindowText(h, sb, sb.Capacity);
    string t = sb.ToString();
    if(t.IndexOf(part, StringComparison.Ordinal) < 0) return false;
    if(!string.IsNullOrEmpty(procName)) {
      uint pid; GetWindowThreadProcessId(h, out pid);
      try {
        var p = System.Diagnostics.Process.GetProcessById((int)pid);
        if(!string.Equals(p.ProcessName, procName, StringComparison.OrdinalIgnoreCase)) return false;
      } catch { return false; }
    }
    return true;
  }
  public static IntPtr FindWindowByTitle(string part, string procName, bool includeHidden) {
    IntPtr found = IntPtr.Zero;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if(Match(h, part, procName, includeHidden)) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static IntPtr FindLargestWindow(string part, string procName, bool includeHidden) {
    IntPtr best = IntPtr.Zero;
    long bestArea = -1;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if(Match(h, part, procName, includeHidden)) {
        RECT r; GetWindowRect(h, out r);
        long area = (long)(r.Right - r.Left) * (r.Bottom - r.Top);
        if(area > bestArea) { bestArea = area; best = h; }
      }
      return true;
    }, IntPtr.Zero);
    return best;
  }
  public static IntPtr[] FindAllByTitle(string part, string procName, bool includeHidden) {
    var list = new List<IntPtr>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if(Match(h, part, procName, includeHidden)) list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list.ToArray();
  }
}
"@

function Get-Rect([IntPtr]$h) {
  $r = New-Object DshAppearanceWin32+RECT
  [void][DshAppearanceWin32]::GetWindowRect($h, [ref]$r)
  return [pscustomobject]@{ x = $r.Left; y = $r.Top; w = ($r.Right - $r.Left); h = ($r.Bottom - $r.Top) }
}

function Find-Target([int]$timeout) {
  $deadline = (Get-Date).AddMilliseconds($timeout)
  $inc = ($script:IncludeHidden -eq $true)
  while ($true) {
    $h = [DshAppearanceWin32]::FindWindowByTitle($Title, $ProcessName, $inc)
    if ($h -ne [IntPtr]::Zero) { return $h }
    if ((Get-Date) -ge $deadline) { return [IntPtr]::Zero }
    Start-Sleep -Milliseconds 140
  }
}

function Out-Json($obj) {
  $obj | ConvertTo-Json -Compress -Depth 4
}

if ($Action -eq 'closeall') {
  $all = [DshAppearanceWin32]::FindAllByTitle($Title, $ProcessName, $true)
  foreach ($h in $all) { [void][DshAppearanceWin32]::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) }
  Out-Json @{ ok = $true; closed = $all.Length }
  exit 0
}

if ($Action -eq 'hide') {
  $h = Find-Target 2500
  if ($h -eq [IntPtr]::Zero) { Out-Json @{ ok = $false; error = 'window not found'; action = 'hide' }; exit 1 }
  [void][DshAppearanceWin32]::ShowWindow($h, 0)
  Out-Json @{ ok = $true; action = 'hide' }
  exit 0
}

$hwnd = Find-Target $(if ($Action -eq 'place') { $TimeoutMs } else { 2500 })
if ($hwnd -eq [IntPtr]::Zero) {
  Out-Json @{ ok = $false; error = 'window not found'; action = $Action; title = $Title }
  exit 1
}

if ($Action -eq 'focus') {
  [void][DshAppearanceWin32]::ShowWindow($hwnd, 9)
  [void][DshAppearanceWin32]::SetForegroundWindow($hwnd)
  if ($Topmost -ge 0) {
    $ins = if ($Topmost -eq 1) { [IntPtr](-1) } else { [IntPtr](-2) }
    [void][DshAppearanceWin32]::SetWindowPos($hwnd, $ins, 0, 0, 0, 0, 0x0013)
  }
  $r = Get-Rect $hwnd
  Out-Json @{ ok = $true; action = 'focus'; x = $r.x; y = $r.y; width = $r.w; height = $r.h }
  exit 0
}

if ($Action -eq 'topmost') {
  $ins = if ($Topmost -eq 1) { [IntPtr](-1) } else { [IntPtr](-2) }
  $ok = [DshAppearanceWin32]::SetWindowPos($hwnd, $ins, 0, 0, 0, 0, 0x0013)
  Out-Json @{ ok = [bool]$ok; action = 'topmost'; topmost = $Topmost }
  exit 0
}

if ($Action -eq 'place') {
  $r0 = Get-Rect $hwnd
  $screen = [System.Windows.Forms.Screen]::FromHandle($hwnd)
  $wa = $screen.WorkingArea
  $w = if ($Width -gt 0) { $Width } else { 432 }
  $h = if ($Height -gt 0) { $Height } else { 760 }
  $w = [Math]::Min($w, [Math]::Max(300, $wa.Width - 16))
  $h = [Math]::Min($h, [Math]::Max(320, $wa.Height - 16))
  if ($X -ne -999999 -and $Y -ne -999999) {
    $x = $X
    $y = $Y
  } else {
    $mainH = [DshAppearanceWin32]::FindLargestWindow('DeepSeek Harness', '', $false)
    if ($mainH -eq [IntPtr]::Zero) {
      $p = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'DeepSeek Harness' -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
      if ($p) { $mainH = [IntPtr]$p.MainWindowHandle }
    }
    if ($mainH -ne [IntPtr]::Zero) {
      $mr = Get-Rect $mainH
      $freeLeft = $mr.x - $wa.Left
      $freeRight = ($wa.Left + $wa.Width) - ($mr.x + $mr.w)
      if ($Side -eq 'left') { $useLeft = $true }
      elseif ($Side -eq 'right') { $useLeft = $false }
      else { $useLeft = ($freeLeft -gt $freeRight) }
      if ($FitSide -eq 1 -and $X -eq -999999) {
        $avail = if ($useLeft) { $freeLeft } else { $freeRight }
        if ($avail -gt 120) {
          $fit = [Math]::Max(420, $avail - 24)
          if ($w -gt $fit) { $w = $fit }
        }
      }
      if ($useLeft) { $x = $mr.x - $w - 12 } else { $x = $mr.x + $mr.w + 12 }
      $y = $mr.y + [int](($mr.h - $h) / 2)
    } else {
      $x = $wa.Left + [int](($wa.Width - $w) / 2)
      $y = $wa.Top + [int](($wa.Height - $h) / 2)
    }
  }
  $x = [Math]::Max($wa.Left + 8, [Math]::Min($x, $wa.Left + $wa.Width - $w - 8))
  $y = [Math]::Max($wa.Top + 8, [Math]::Min($y, $wa.Top + $wa.Height - $h - 8))
  $ins = if ($Topmost -eq 1) { [IntPtr](-1) } else { [IntPtr](-2) }
  if (-not [DshAppearanceWin32]::IsWindowVisible($hwnd)) { [void][DshAppearanceWin32]::ShowWindow($hwnd, 5) }
  [void][DshAppearanceWin32]::SetWindowPos($hwnd, $ins, $x, $y, $w, $h, 0x0060)
  [void][DshAppearanceWin32]::SetForegroundWindow($hwnd)
  $r = Get-Rect $hwnd
  Out-Json @{ ok = $true; action = 'place'; x = $r.x; y = $r.y; width = $r.w; height = $r.h; topmost = $Topmost; work = @{ left = $wa.Left; top = $wa.Top; width = $wa.Width; height = $wa.Height } }
  exit 0
}

Out-Json @{ ok = $false; error = 'unknown action'; action = $Action }
exit 2