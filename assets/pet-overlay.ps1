param(
  [ValidateSet('fullscreen','edge-top','edge-bottom','edge-left','edge-right','corner','zoomies','rare-swim')]
  [string]$Action = 'fullscreen',
  [Parameter(Mandatory=$true)][string]$Image,
  [double]$Scale = 1.0,
  [int]$DurationMs = 5800,
  [string]$LogPath = ''
)

# DSH pet full-screen overlay: borderless, transparent, topmost, click-through, no-activate.
# Starts on demand, plays one animation, closes itself. ASCII-only for Windows PowerShell 5.1.

$ErrorActionPreference = 'Stop'
$script:logFile = $LogPath

function Write-Log([string]$msg) {
  if (-not $script:logFile) { return }
  try {
    $dir = Split-Path -Parent $script:logFile
    if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    Add-Content -LiteralPath $script:logFile -Value ("[{0}] [pid {1}] {2}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss.fff'), $PID, $msg) -Encoding UTF8
  } catch {}
}

try {
  $Source = @"
using System;
using System.Runtime.InteropServices;
public static class DshPetWin32 {
  [DllImport("user32.dll", EntryPoint="GetWindowLongPtrW")]
  static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll", EntryPoint="SetWindowLongPtrW")]
  static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);
  [DllImport("user32.dll")]
  static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("user32.dll")]
  static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

  public static long GetExStyle(IntPtr hwnd) {
    return GetWindowLongPtr64(hwnd, -20).ToInt64();
  }
  public static long MakeClickThrough(IntPtr hwnd) {
    long WS_EX_LAYERED = 0x80000;
    long WS_EX_TRANSPARENT = 0x20;
    long WS_EX_NOACTIVATE = 0x08000000;
    long WS_EX_TOOLWINDOW = 0x80;
    long WS_EX_APPWINDOW = 0x40000;
    long v = GetWindowLongPtr64(hwnd, -20).ToInt64();
    v |= (WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW);
    v &= ~WS_EX_APPWINDOW;
    SetWindowLongPtr64(hwnd, -20, new IntPtr(v));
    // SWP_NOSIZE(1)|SWP_NOMOVE(2)|SWP_NOACTIVATE(16)|SWP_FRAMECHANGED(32)
    SetWindowPos(hwnd, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0020);
    return GetWindowLongPtr64(hwnd, -20).ToInt64();
  }
  public static void ShowTopmostNoActivate(IntPtr hwnd) {
    // SW_SHOWNOACTIVATE = 4
    ShowWindow(hwnd, 4);
    // HWND_TOPMOST=-1, SWP_NOSIZE|SWP_NOMOVE|SWP_NOACTIVATE|SWP_SHOWWINDOW
    SetWindowPos(hwnd, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x0040);
  }
}
"@
  if (-not ('DshPetWin32' -as [type])) { Add-Type -TypeDefinition $Source }

  Add-Type -AssemblyName PresentationFramework
  Add-Type -AssemblyName PresentationCore
  Add-Type -AssemblyName WindowsBase

  if (-not (Test-Path -LiteralPath $Image)) { throw "image not found: $Image" }
  $fullImg = (Resolve-Path -LiteralPath $Image).Path
  if ($DurationMs -lt 2500) { $DurationMs = 2500 }
  if ($DurationMs -gt 12000) { $DurationMs = 12000 }
  if ($Scale -lt 0.6) { $Scale = 0.6 }
  if ($Scale -gt 2.0) { $Scale = 2.0 }

  $screenW = [double][System.Windows.SystemParameters]::PrimaryScreenWidth
  $screenH = [double][System.Windows.SystemParameters]::PrimaryScreenHeight
  if ($screenW -lt 200 -or $screenH -lt 200) { throw "bad primary screen size" }
  Write-Log ("start action={0} image={1} scale={2} dur={3} screen={4}x{5}" -f $Action, (Split-Path -Leaf $fullImg), $Scale, $DurationMs, $screenW, $screenH)

  $bmp = New-Object System.Windows.Media.Imaging.BitmapImage
  $bmp.BeginInit()
  $bmp.CacheOption = [System.Windows.Media.Imaging.BitmapCacheOption]::OnLoad
  $bmp.UriSource = New-Object System.Uri($fullImg)
  $bmp.EndInit()
  $bmp.Freeze()

  $iw = [double]$bmp.PixelWidth
  $ih = [double]$bmp.PixelHeight
  if ($iw -lt 1 -or $ih -lt 1) { throw "bad image size" }

  # Base art height in DIPs
  switch ($Action) {
    'fullscreen' { $baseH = $screenH * 0.56 * $Scale }
    'corner'     { $baseH = $screenH * 0.26 * $Scale }
    'zoomies'    { $baseH = $screenH * 0.30 * $Scale }
    'rare-swim'  { $baseH = $screenH * 0.34 * $Scale }
    default      { $baseH = $screenH * 0.25 * $Scale }  # edge peeks: 0.6-2.0x -> small head / big head
  }
  $imgH = [Math]::Max(120.0, $baseH)
  $imgW = $imgH * $iw / $ih

  $win = New-Object System.Windows.Window
  $win.Title = 'DSH Pet Overlay'
  $win.WindowStyle = [System.Windows.WindowStyle]::None
  $win.AllowsTransparency = $true
  $win.Background = [System.Windows.Media.Brushes]::Transparent
  $win.Topmost = $true
  $win.ShowInTaskbar = $false
  $win.ShowActivated = $false
  $win.Focusable = $false
  $win.ResizeMode = [System.Windows.ResizeMode]::NoResize
  $win.WindowStartupLocation = [System.Windows.WindowStartupLocation]::Manual
  $win.Left = 0
  $win.Top = 0
  $win.Width = $screenW
  $win.Height = $screenH

  $root = New-Object System.Windows.Controls.Canvas
  $root.Background = [System.Windows.Media.Brushes]::Transparent
  $root.IsHitTestVisible = $false
  $win.Content = $root

  $img = New-Object System.Windows.Controls.Image
  $img.Source = $bmp
  $img.Width = $imgW
  $img.Height = $imgH
  $img.Stretch = [System.Windows.Media.Stretch]::Fill
  $img.IsHitTestVisible = $false
  $img.RenderTransformOrigin = New-Object System.Windows.Point(0.5, 0.5)
  $img.Opacity = 0.0

  $scaleTx = New-Object System.Windows.Media.ScaleTransform(1.0, 1.0)
  $rotTx = New-Object System.Windows.Media.RotateTransform(0.0)
  $transTx = New-Object System.Windows.Media.TranslateTransform(0.0, 0.0)
  $grp = New-Object System.Windows.Media.TransformGroup
  [void]$grp.Children.Add($scaleTx)
  [void]$grp.Children.Add($rotTx)
  [void]$grp.Children.Add($transTx)
  $img.RenderTransform = $grp

  # Base canvas position (animation translates from here)
  $baseLeft = 0.0
  $baseTop = 0.0
  switch ($Action) {
    'fullscreen'  { $baseLeft = ($screenW - $imgW) / 2.0; $baseTop = ($screenH - $imgH) / 2.0 }
    'edge-top'    { $baseLeft = ($screenW - $imgW) / 2.0; $baseTop = -$imgH * 0.50 }
    'edge-bottom' { $baseLeft = ($screenW - $imgW) / 2.0; $baseTop = $screenH - $imgH * 0.50 }
    'edge-left'   { $baseLeft = -$imgW * 0.50; $baseTop = ($screenH - $imgH) * 0.58 }
    'edge-right'  { $baseLeft = $screenW - $imgW * 0.50; $baseTop = ($screenH - $imgH) * 0.58 }
    'corner'      { $baseLeft = -$imgW * 0.50; $baseTop = -$imgH * 0.50 }
    'zoomies'     { $baseLeft = -$imgW * 0.50; $baseTop = $screenH * 0.68 - $imgH * 0.50 }
    'rare-swim'   { $baseLeft = $screenW + $imgW * 0.08; $baseTop = $screenH * 0.30 }
  }
  [System.Windows.Controls.Canvas]::SetLeft($img, $baseLeft)
  [System.Windows.Controls.Canvas]::SetTop($img, $baseTop)
  [void]$root.Children.Add($img)

  function New-Anim([double]$totalMs) {
    $a = New-Object System.Windows.Media.Animation.DoubleAnimationUsingKeyFrames
    $a.Duration = [System.Windows.Duration]::new([TimeSpan]::FromMilliseconds($totalMs))
    $a.FillBehavior = [System.Windows.Media.Animation.FillBehavior]::HoldEnd
    return $a
  }
  function Add-Key($anim, [double]$ms, [double]$val, [string]$ease = 'CubicOut') {
    if ($ms -lt 0) { $ms = 0 }
    $kf = New-Object System.Windows.Media.Animation.EasingDoubleKeyFrame
    $kf.KeyTime = [System.Windows.Media.Animation.KeyTime]::FromTimeSpan([TimeSpan]::FromMilliseconds($ms))
    $kf.Value = [double]$val
    if ($ease -eq 'Linear') {
      # no easing function
    } elseif ($ease -eq 'CubicInOut') {
      $e = New-Object System.Windows.Media.Animation.CubicEase
      $e.EasingMode = [System.Windows.Media.Animation.EasingMode]::EaseInOut
      $kf.EasingFunction = $e
    } elseif ($ease -eq 'CubicIn') {
      $e = New-Object System.Windows.Media.Animation.CubicEase
      $e.EasingMode = [System.Windows.Media.Animation.EasingMode]::EaseIn
      $kf.EasingFunction = $e
    } elseif ($ease -eq 'BackOut') {
      $e = New-Object System.Windows.Media.Animation.BackEase
      $e.EasingMode = [System.Windows.Media.Animation.EasingMode]::EaseOut
      $e.Amplitude = 0.22
      $kf.EasingFunction = $e
    } elseif ($ease -eq 'BounceOut') {
      $e = New-Object System.Windows.Media.Animation.BounceEase
      $e.EasingMode = [System.Windows.Media.Animation.EasingMode]::EaseOut
      $e.Bounciness = 2.0
      $e.Bounces = 2.0
      $kf.EasingFunction = $e
    } else {
      $e = New-Object System.Windows.Media.Animation.CubicEase
      $e.EasingMode = [System.Windows.Media.Animation.EasingMode]::EaseOut
      $kf.EasingFunction = $e
    }
    [void]$anim.KeyFrames.Add($kf)
  }
  function Apply-Anim($obj, $prop, $anim) {
    $obj.BeginAnimation($prop, $anim)
  }

  $dur = [double]$DurationMs
  $enterMs = [Math]::Min(820.0, $dur * 0.18)
  $leaveMs = [Math]::Min(900.0, $dur * 0.20)
  $holdEnd = $dur - $leaveMs
  $mid1 = $enterMs + ($holdEnd - $enterMs) * 0.30
  $mid2 = $enterMs + ($holdEnd - $enterMs) * 0.65

  $opAnim = New-Anim $dur
  Add-Key $opAnim 0 0.0
  Add-Key $opAnim ([Math]::Min(320.0, $enterMs)) 1.0
  Add-Key $opAnim ($holdEnd - 120.0) 1.0
  Add-Key $opAnim $dur 0.0 'CubicIn'
  Apply-Anim $img ([System.Windows.UIElement]::OpacityProperty) $opAnim

  $sxAnim = New-Anim $dur
  $syAnim = New-Anim $dur
  $txAnim = New-Anim $dur
  $tyAnim = New-Anim $dur
  $rotAnim = New-Anim $dur

  switch ($Action) {
    'fullscreen' {
      $push = $screenH * 0.56
      Add-Key $sxAnim 0 0.32; Add-Key $sxAnim $enterMs 1.07 'BackOut'; Add-Key $sxAnim ($enterMs + 320.0) 1.0
      Add-Key $sxAnim $mid1 1.025 'CubicInOut'; Add-Key $sxAnim $mid2 1.012 'CubicInOut'; Add-Key $sxAnim ($holdEnd - 120.0) 1.04 'CubicOut'; Add-Key $sxAnim $dur 0.40 'CubicIn'
      Add-Key $syAnim 0 0.32; Add-Key $syAnim $enterMs 1.07 'BackOut'; Add-Key $syAnim ($enterMs + 320.0) 1.0
      Add-Key $syAnim $mid1 1.025 'CubicInOut'; Add-Key $syAnim $mid2 1.012 'CubicInOut'; Add-Key $syAnim ($holdEnd - 120.0) 1.04 'CubicOut'; Add-Key $syAnim $dur 0.40 'CubicIn'
      Add-Key $txAnim 0 0.0; Add-Key $txAnim $mid1 (-$screenW * 0.016) 'CubicInOut'; Add-Key $txAnim $mid2 ($screenW * 0.014) 'CubicInOut'; Add-Key $txAnim ($holdEnd - 120.0) 0.0; Add-Key $txAnim $dur 0.0
      Add-Key $tyAnim 0 $push 'CubicOut'; Add-Key $tyAnim $enterMs 0.0 'CubicOut'; Add-Key $tyAnim ($mid1) (-$screenH * 0.018) 'CubicInOut'; Add-Key $tyAnim ($mid2) ($screenH * 0.010) 'CubicInOut'; Add-Key $tyAnim ($holdEnd - 120.0) 0.0 'CubicInOut'; Add-Key $tyAnim $dur $push 'CubicIn'
      Add-Key $rotAnim 0 -2.5; Add-Key $rotAnim $enterMs -3.5 'CubicOut'; Add-Key $rotAnim $mid1 2.4 'CubicInOut'; Add-Key $rotAnim $mid2 -2.0 'CubicInOut'; Add-Key $rotAnim ($holdEnd - 120.0) 4.0 'CubicOut'; Add-Key $rotAnim $dur 8.0 'CubicIn'
    }
    'edge-top' {
      $start = -$imgH * 0.82; $peek = $imgH * 0.30
      Add-Key $sxAnim 0 0.92; Add-Key $sxAnim $enterMs 1.04 'BackOut'; Add-Key $sxAnim $mid1 0.98 'CubicInOut'; Add-Key $sxAnim $mid2 1.03 'CubicInOut'; Add-Key $sxAnim ($holdEnd - 100.0) 1.0; Add-Key $sxAnim $dur 0.92
      Add-Key $syAnim 0 0.92; Add-Key $syAnim $enterMs 1.04 'BackOut'; Add-Key $syAnim $mid1 0.98 'CubicInOut'; Add-Key $syAnim $mid2 1.03 'CubicInOut'; Add-Key $syAnim ($holdEnd - 100.0) 1.0; Add-Key $syAnim $dur 0.92
      Add-Key $txAnim 0 0.0; Add-Key $txAnim $mid1 (-$imgW * 0.055) 'CubicInOut'; Add-Key $txAnim $mid2 ($imgW * 0.055) 'CubicInOut'; Add-Key $txAnim ($holdEnd - 100.0) 0.0; Add-Key $txAnim $dur 0.0
      Add-Key $tyAnim 0 $start 'CubicOut'; Add-Key $tyAnim $enterMs $peek 'BackOut'; Add-Key $tyAnim $mid1 ($peek - $imgH * 0.05) 'CubicInOut'; Add-Key $tyAnim $mid2 ($peek + $imgH * 0.07) 'CubicInOut'; Add-Key $tyAnim ($holdEnd - 100.0) ($peek + $imgH * 0.02) 'CubicInOut'; Add-Key $tyAnim $dur $start 'CubicIn'
      Add-Key $rotAnim 0 5.0; Add-Key $rotAnim $enterMs 4.0; Add-Key $rotAnim $mid1 -5.0 'CubicInOut'; Add-Key $rotAnim $mid2 4.0 'CubicInOut'; Add-Key $rotAnim ($holdEnd - 100.0) -2.0; Add-Key $rotAnim $dur 6.0 'CubicIn'
    }
    'edge-bottom' {
      $start = $imgH * 0.82; $peek = -$imgH * 0.30
      Add-Key $sxAnim 0 0.92; Add-Key $sxAnim $enterMs 1.04 'BackOut'; Add-Key $sxAnim $mid1 0.98 'CubicInOut'; Add-Key $sxAnim $mid2 1.03 'CubicInOut'; Add-Key $sxAnim ($holdEnd - 100.0) 1.0; Add-Key $sxAnim $dur 0.92
      Add-Key $syAnim 0 0.92; Add-Key $syAnim $enterMs 1.04 'BackOut'; Add-Key $syAnim $mid1 0.98 'CubicInOut'; Add-Key $syAnim $mid2 1.03 'CubicInOut'; Add-Key $syAnim ($holdEnd - 100.0) 1.0; Add-Key $syAnim $dur 0.92
      Add-Key $txAnim 0 0.0; Add-Key $txAnim $mid1 ($imgW * 0.055) 'CubicInOut'; Add-Key $txAnim $mid2 (-$imgW * 0.055) 'CubicInOut'; Add-Key $txAnim ($holdEnd - 100.0) 0.0; Add-Key $txAnim $dur 0.0
      Add-Key $tyAnim 0 $start 'CubicOut'; Add-Key $tyAnim $enterMs $peek 'BackOut'; Add-Key $tyAnim $mid1 ($peek + $imgH * 0.05) 'CubicInOut'; Add-Key $tyAnim $mid2 ($peek - $imgH * 0.07) 'CubicInOut'; Add-Key $tyAnim ($holdEnd - 100.0) ($peek - $imgH * 0.02) 'CubicInOut'; Add-Key $tyAnim $dur $start 'CubicIn'
      Add-Key $rotAnim 0 -5.0; Add-Key $rotAnim $enterMs -4.0; Add-Key $rotAnim $mid1 5.0 'CubicInOut'; Add-Key $rotAnim $mid2 -4.0 'CubicInOut'; Add-Key $rotAnim ($holdEnd - 100.0) 2.0; Add-Key $rotAnim $dur -6.0 'CubicIn'
    }
    'edge-left' {
      $start = -$imgW * 0.82; $peek = $imgW * 0.30
      Add-Key $sxAnim 0 0.92; Add-Key $sxAnim $enterMs 1.04 'BackOut'; Add-Key $sxAnim $mid1 0.98 'CubicInOut'; Add-Key $sxAnim $mid2 1.03 'CubicInOut'; Add-Key $sxAnim ($holdEnd - 100.0) 1.0; Add-Key $sxAnim $dur 0.92
      Add-Key $syAnim 0 0.92; Add-Key $syAnim $enterMs 1.04 'BackOut'; Add-Key $syAnim $mid1 0.98 'CubicInOut'; Add-Key $syAnim $mid2 1.03 'CubicInOut'; Add-Key $syAnim ($holdEnd - 100.0) 1.0; Add-Key $syAnim $dur 0.92
      Add-Key $txAnim 0 $start 'CubicOut'; Add-Key $txAnim $enterMs $peek 'BackOut'; Add-Key $txAnim $mid1 ($peek - $imgW * 0.05) 'CubicInOut'; Add-Key $txAnim $mid2 ($peek + $imgW * 0.07) 'CubicInOut'; Add-Key $txAnim ($holdEnd - 100.0) ($peek + $imgW * 0.02) 'CubicInOut'; Add-Key $txAnim $dur $start 'CubicIn'
      Add-Key $tyAnim 0 0.0; Add-Key $tyAnim $mid1 (-$imgH * 0.06) 'CubicInOut'; Add-Key $tyAnim $mid2 ($imgH * 0.05) 'CubicInOut'; Add-Key $tyAnim ($holdEnd - 100.0) 0.0; Add-Key $tyAnim $dur 0.0
      Add-Key $rotAnim 0 4.0; Add-Key $rotAnim $enterMs 5.0; Add-Key $rotAnim $mid1 -5.0 'CubicInOut'; Add-Key $rotAnim $mid2 4.0 'CubicInOut'; Add-Key $rotAnim ($holdEnd - 100.0) -2.0; Add-Key $rotAnim $dur 5.0 'CubicIn'
    }
    'edge-right' {
      $start = $imgW * 0.82; $peek = -$imgW * 0.30
      Add-Key $sxAnim 0 0.92; Add-Key $sxAnim $enterMs 1.04 'BackOut'; Add-Key $sxAnim $mid1 0.98 'CubicInOut'; Add-Key $sxAnim $mid2 1.03 'CubicInOut'; Add-Key $sxAnim ($holdEnd - 100.0) 1.0; Add-Key $sxAnim $dur 0.92
      Add-Key $syAnim 0 0.92; Add-Key $syAnim $enterMs 1.04 'BackOut'; Add-Key $syAnim $mid1 0.98 'CubicInOut'; Add-Key $syAnim $mid2 1.03 'CubicInOut'; Add-Key $syAnim ($holdEnd - 100.0) 1.0; Add-Key $syAnim $dur 0.92
      Add-Key $txAnim 0 $start 'CubicOut'; Add-Key $txAnim $enterMs $peek 'BackOut'; Add-Key $txAnim $mid1 ($peek + $imgW * 0.05) 'CubicInOut'; Add-Key $txAnim $mid2 ($peek - $imgW * 0.07) 'CubicInOut'; Add-Key $txAnim ($holdEnd - 100.0) ($peek - $imgW * 0.02) 'CubicInOut'; Add-Key $txAnim $dur $start 'CubicIn'
      Add-Key $tyAnim 0 0.0; Add-Key $tyAnim $mid1 (-$imgH * 0.06) 'CubicInOut'; Add-Key $tyAnim $mid2 ($imgH * 0.05) 'CubicInOut'; Add-Key $tyAnim ($holdEnd - 100.0) 0.0; Add-Key $tyAnim $dur 0.0
      Add-Key $rotAnim 0 -4.0; Add-Key $rotAnim $enterMs -5.0; Add-Key $rotAnim $mid1 5.0 'CubicInOut'; Add-Key $rotAnim $mid2 -4.0 'CubicInOut'; Add-Key $rotAnim ($holdEnd - 100.0) 2.0; Add-Key $rotAnim $dur -5.0 'CubicIn'
    }
    'corner' {
      $startX = -$imgW * 0.86; $startY = -$imgH * 0.86; $endX = $imgW * 0.34; $endY = $imgH * 0.34
      Add-Key $sxAnim 0 0.8; Add-Key $sxAnim $enterMs 1.06 'BackOut'; Add-Key $sxAnim $mid1 0.99 'CubicInOut'; Add-Key $sxAnim $mid2 1.04 'CubicInOut'; Add-Key $sxAnim $dur 0.82
      Add-Key $syAnim 0 0.8; Add-Key $syAnim $enterMs 1.06 'BackOut'; Add-Key $syAnim $mid1 0.99 'CubicInOut'; Add-Key $syAnim $mid2 1.04 'CubicInOut'; Add-Key $syAnim $dur 0.82
      Add-Key $txAnim 0 $startX 'CubicOut'; Add-Key $txAnim $enterMs $endX 'BackOut'; Add-Key $txAnim $mid1 ($endX - $imgW * 0.05) 'CubicInOut'; Add-Key $txAnim $mid2 ($endX + $imgW * 0.05) 'CubicInOut'; Add-Key $txAnim ($holdEnd - 100.0) $endX 'CubicInOut'; Add-Key $txAnim $dur $startX 'CubicIn'
      Add-Key $tyAnim 0 $startY 'CubicOut'; Add-Key $tyAnim $enterMs $endY 'BackOut'; Add-Key $tyAnim $mid1 ($endY - $imgH * 0.05) 'CubicInOut'; Add-Key $tyAnim $mid2 ($endY + $imgH * 0.06) 'CubicInOut'; Add-Key $tyAnim ($holdEnd - 100.0) $endY 'CubicInOut'; Add-Key $tyAnim $dur $startY 'CubicIn'
      Add-Key $rotAnim 0 8.0; Add-Key $rotAnim $enterMs -5.0; Add-Key $rotAnim $mid1 4.0 'CubicInOut'; Add-Key $rotAnim $mid2 -4.0 'CubicInOut'; Add-Key $rotAnim $dur 8.0 'CubicIn'
    }
    'zoomies' {
      $startX = -$imgW * 1.15; $endX = $screenW + $imgW * 1.15
      Add-Key $sxAnim 0 0.88; Add-Key $sxAnim ($dur * 0.45) 1.06 'CubicOut'; Add-Key $sxAnim $dur 0.88
      Add-Key $syAnim 0 0.88; Add-Key $syAnim ($dur * 0.45) 1.06 'CubicOut'; Add-Key $syAnim $dur 0.88
      Add-Key $txAnim 0 $startX 'CubicInOut'; Add-Key $txAnim $dur $endX 'CubicInOut'
      Add-Key $tyAnim 0 0.0; Add-Key $tyAnim ($dur * 0.14) (-$screenH * 0.11) 'CubicOut'; Add-Key $tyAnim ($dur * 0.28) 0.0 'CubicIn'; Add-Key $tyAnim ($dur * 0.42) (-$screenH * 0.085) 'CubicOut'; Add-Key $tyAnim ($dur * 0.56) 0.0 'CubicIn'; Add-Key $tyAnim ($dur * 0.70) (-$screenH * 0.095) 'CubicOut'; Add-Key $tyAnim ($dur * 0.84) 0.0 'CubicIn'; Add-Key $tyAnim $dur 0.0
      Add-Key $rotAnim 0 0.0; Add-Key $rotAnim $dur 720.0 'Linear'
    }
    'rare-swim' {
      # 稀有动物（鲨鱼/鳄鱼/蓝鲸）：从右往左大只滑过，只做平滑位移+轻微起伏，不旋转不抖动
      $startX = 0.0
      $endX = -($screenW + $imgW * 1.18)
      Add-Key $sxAnim 0 0.86; Add-Key $sxAnim ($dur * 0.22) 1.0 'CubicOut'; Add-Key $sxAnim ($dur * 0.55) 1.06 'CubicInOut'; Add-Key $sxAnim $dur 0.9 'CubicInOut'
      Add-Key $syAnim 0 0.86; Add-Key $syAnim ($dur * 0.22) 1.0 'CubicOut'; Add-Key $syAnim ($dur * 0.55) 1.06 'CubicInOut'; Add-Key $syAnim $dur 0.9 'CubicInOut'
      Add-Key $txAnim 0 $startX 'Linear'; Add-Key $txAnim ($dur * 0.18) ($startX + ($endX - $startX) * 0.12) 'CubicInOut'; Add-Key $txAnim ($dur * 0.82) ($startX + ($endX - $startX) * 0.88) 'CubicInOut'; Add-Key $txAnim $dur $endX 'CubicInOut'
      Add-Key $tyAnim 0 0.0; Add-Key $tyAnim ($dur * 0.16) (-$screenH * 0.035) 'CubicInOut'; Add-Key $tyAnim ($dur * 0.32) ($screenH * 0.028) 'CubicInOut'; Add-Key $tyAnim ($dur * 0.48) (-$screenH * 0.032) 'CubicInOut'; Add-Key $tyAnim ($dur * 0.64) ($screenH * 0.026) 'CubicInOut'; Add-Key $tyAnim ($dur * 0.80) (-$screenH * 0.022) 'CubicInOut'; Add-Key $tyAnim $dur 0.0 'CubicInOut'
      Add-Key $rotAnim 0 0.0; Add-Key $rotAnim ($dur * 0.25) -1.5 'CubicInOut'; Add-Key $rotAnim ($dur * 0.5) 1.2 'CubicInOut'; Add-Key $rotAnim ($dur * 0.75) -1.0 'CubicInOut'; Add-Key $rotAnim $dur 0.0 'CubicInOut'
    }
  }

  Apply-Anim $scaleTx ([System.Windows.Media.ScaleTransform]::ScaleXProperty) $sxAnim
  Apply-Anim $scaleTx ([System.Windows.Media.ScaleTransform]::ScaleYProperty) $syAnim
  Apply-Anim $transTx ([System.Windows.Media.TranslateTransform]::XProperty) $txAnim
  Apply-Anim $transTx ([System.Windows.Media.TranslateTransform]::YProperty) $tyAnim
  Apply-Anim $rotTx ([System.Windows.Media.RotateTransform]::AngleProperty) $rotAnim

  $win.add_SourceInitialized({
    try {
      $h = (New-Object System.Windows.Interop.WindowInteropHelper($win)).Handle
      [void][DshPetWin32]::MakeClickThrough($h)
    } catch { Write-Log ("SourceInitialized error: " + $_.Exception.Message) }
  })

  $app = New-Object System.Windows.Application
  $app.ShutdownMode = [System.Windows.ShutdownMode]::OnExplicitShutdown

  $timer = New-Object System.Windows.Threading.DispatcherTimer
  $timer.Interval = [TimeSpan]::FromMilliseconds($dur + 250.0)
  $timer.add_Tick({
    try { $timer.Stop(); $win.Close() } catch {}
    try { $app.Shutdown() } catch {}
  })

  $win.add_Loaded({
    try {
      $h = (New-Object System.Windows.Interop.WindowInteropHelper($win)).Handle
      $ex = [DshPetWin32]::MakeClickThrough($h)
      [DshPetWin32]::ShowTopmostNoActivate($h)
      Write-Log ("shown hwnd=0x{0:X} exstyle=0x{1:X} img={2}x{3} base={4},{5}" -f $h.ToInt64(), $ex, [int]$imgW, [int]$imgH, [int]$baseLeft, [int]$baseTop)
    } catch { Write-Log ("Loaded error: " + $_.Exception.Message) }
    $timer.Start()
  })
  $win.add_Closed({
    try { $timer.Stop() } catch {}
    Write-Log "closing"
    try { $app.Shutdown() } catch {}
  })

  $win.Show()
  $app.Run()
  Write-Log "exit0"
  exit 0
}
catch {
  Write-Log ("ERROR: " + $_.Exception.Message + "`n" + $_.ScriptStackTrace)
  exit 1
}