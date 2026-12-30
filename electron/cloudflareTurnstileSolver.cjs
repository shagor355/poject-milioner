/**
 * Multi-Technology In-Tab Cloudflare Turnstile Solver (4 Free Local Technologies, Zero CDP, Zero Popups).
 *
 * Technologies:
 *   1. In-Tab Auto-Fit + Stealth Alignment (unclips & aligns Turnstile cleanly without CSS transform or CDP).
 *   2. Live Bitmap Pixel Scanner (`capturePage()` BGRA scan) to locate exact `[ ]` square bounds (Light + Dark UI).
 *   3. Calibrated `<webview>` Direct Guest Pointer Curve + Native Keyboard `Space` Activation.
 *   4. Persistent Resident Windows OS Win32 `SendInput` Hardware Mouse Worker (instant ~150ms clicks, zero cold compile).
 */
'use strict';

const { spawn } = require('node:child_process');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Technology 1b: Passively detect presence of `challenges.cloudflare.com` child frame
 * WITHOUT injecting or executing JavaScript inside Cloudflare's cross-origin frame.
 */
async function inspectTurnstileChildFrame(wc) {
  try {
    const frames = wc?.mainFrame?.framesInSubtree;
    if (!Array.isArray(frames)) return null;
    const cfFrame = frames.find((f) => {
      const u = String(f.url || '').toLowerCase();
      return u.includes('challenges.cloudflare.com') || u.includes('turnstile');
    });
    if (!cfFrame) return null;
    return { present: true, verifying: false, success: false, failed: false, hasCheckbox: false };
  } catch {
    return null;
  }
}

/**
 * Technology 2: Analyze raw BGRA pixels from `wc.capturePage()` inside the Turnstile modal/card
 * to locate the exact `[ ]` square center across Light & Dark themes (`scaleX/scaleY` DPI-aware),
 * even behind closed Shadow DOM or wide/centered wrappers, and detect green-checkmark clearance.
 */
async function locateCheckboxViaBitmap(wc, widget) {
  if (!wc || wc.isDestroyed() || !widget || !widget.vw || !widget.vh) {
    return null;
  }
  const hasTightCard =
    Boolean(widget.foundWidget) &&
    Boolean(widget.rect) &&
    widget.rect.width >= 180 &&
    widget.rect.width <= 335 &&
    widget.rect.height >= 40 &&
    widget.rect.height <= 98;
  const scanRect = hasTightCard ? widget.rect : (widget.modalRect || widget.rect);
  if (!scanRect || scanRect.width < 40 || scanRect.height < 30) {
    return null;
  }

  try {
    const img = await wc.capturePage();
    if (!img || img.isEmpty()) return null;
    const size = img.getSize();
    const buf = img.toBitmap(); // BGRA
    if (!size.width || !size.height || !buf || buf.length < size.width * size.height * 4) {
      return null;
    }

    const scaleX = size.width / widget.vw;
    const scaleY = size.height / widget.vh;

    const scanX0 = clamp(Math.floor(scanRect.left * scaleX), 0, size.width - 12);
    const scanX1 = clamp(Math.ceil((scanRect.left + scanRect.width) * scaleX), scanX0 + 12, size.width);
    const scanY0 = clamp(Math.floor(scanRect.top * scaleY), 0, size.height - 12);
    const scanY1 = clamp(Math.ceil((scanRect.top + scanRect.height) * scaleY), scanY0 + 12, size.height);

    const lumAt = (x, y) => {
      const idx = (y * size.width + x) * 4;
      return 0.299 * buf[idx + 2] + 0.587 * buf[idx + 1] + 0.114 * buf[idx];
    };

    const medianLumIn = (x0, y0, x1, y1, step = 4) => {
      const samples = [];
      for (let y = y0; y < y1; y += step) {
        const rowOff = y * size.width * 4;
        for (let x = x0; x < x1; x += step) {
          const idx = rowOff + x * 4;
          samples.push(0.299 * buf[idx + 2] + 0.587 * buf[idx + 1] + 0.114 * buf[idx]);
        }
      }
      if (samples.length === 0) return 248;
      samples.sort((a, b) => a - b);
      return samples[Math.floor(samples.length / 2)];
    };

    // Step 1: If scanning full modal / wide container, narrow onto Turnstile's 1px horizontal card border band
    let cardBand = null;
    if (!hasTightCard) {
      const modalBgLum = medianLumIn(scanX0, scanY0, scanX1, scanY1, 6);
      const minBorderLenPx = Math.max(80, Math.round(180 * scaleX));
      const horizontalEdges = [];

      for (let y = scanY0 + 2; y < scanY1 - 2; y++) {
        let runStart = -1;
        let bestRunStart = -1;
        let bestRunLen = 0;
        let gap = 0;

        for (let x = scanX0; x < scanX1; x++) {
          const lum = lumAt(x, y);
          const diff = Math.abs(lum - modalBgLum);
          if (diff >= 10) {
            if (runStart < 0) runStart = x;
            gap = 0;
          } else if (runStart >= 0) {
            gap += 1;
            if (gap > 2) {
              const len = x - gap - runStart;
              if (len > bestRunLen) {
                bestRunLen = len;
                bestRunStart = runStart;
              }
              runStart = -1;
              gap = 0;
            }
          }
        }
        if (runStart >= 0) {
          const len = scanX1 - gap - runStart;
          if (len > bestRunLen) {
            bestRunLen = len;
            bestRunStart = runStart;
          }
        }

        if (bestRunLen >= minBorderLenPx && bestRunLen <= Math.round(350 * scaleX)) {
          horizontalEdges.push({ y, left: bestRunStart, right: bestRunStart + bestRunLen, len: bestRunLen });
        }
      }

      for (let i = 0; i < horizontalEdges.length; i++) {
        const topE = horizontalEdges[i];
        for (let j = i + 1; j < horizontalEdges.length; j++) {
          const botE = horizontalEdges[j];
          const dyCss = (botE.y - topE.y) / scaleY;
          if (dyCss < 46) continue;
          if (dyCss > 92) break;
          if (
            Math.abs(topE.left - botE.left) <= Math.round(16 * scaleX) &&
            Math.abs(topE.right - botE.right) <= Math.round(16 * scaleX)
          ) {
            cardBand = {
              left: Math.round((topE.left + botE.left) / 2),
              right: Math.round((topE.right + botE.right) / 2),
              top: topE.y,
              bottom: botE.y,
            };
            break;
          }
        }
        if (cardBand) break;
      }
    }

    let cbX0;
    let cbX1;
    let cbY0;
    let cbY1;

    if (hasTightCard) {
      cbX0 = clamp(Math.floor((scanRect.left + 4) * scaleX), 0, size.width - 8);
      cbX1 = clamp(Math.ceil((scanRect.left + Math.min(64, scanRect.width * 0.36)) * scaleX), cbX0 + 8, size.width);
      cbY0 = clamp(Math.floor((scanRect.top + 4) * scaleY), 0, size.height - 8);
      cbY1 = clamp(Math.ceil((scanRect.top + scanRect.height - 4) * scaleY), cbY0 + 8, size.height);
    } else if (cardBand) {
      cbX0 = clamp(Math.floor(cardBand.left + 4 * scaleX), 0, size.width - 8);
      cbX1 = clamp(Math.ceil(cardBand.left + 62 * scaleX), cbX0 + 8, size.width);
      cbY0 = clamp(Math.floor(cardBand.top + 4 * scaleY), 0, size.height - 8);
      cbY1 = clamp(Math.ceil(cardBand.bottom - 4 * scaleY), cbY0 + 8, size.height);
    } else {
      const scanW = scanX1 - scanX0;
      const scanH = scanY1 - scanY0;
      cbX0 = clamp(Math.floor(scanX0 + 6 * scaleX), 0, size.width - 8);
      cbX1 = clamp(Math.ceil(scanX0 + Math.min(scanW * 0.48, 175 * scaleX)), cbX0 + 8, size.width);
      cbY0 = clamp(Math.floor(scanY0 + Math.round(scanH * 0.34)), 0, size.height - 8);
      cbY1 = clamp(Math.ceil(scanY1 - 4 * scaleY), cbY0 + 8, size.height);
    }

    const bgLum = medianLumIn(cbX0, cbY0, cbX1, cbY1, 3);
    const roiW = cbX1 - cbX0;
    const roiH = cbY1 - cbY0;
    const mask = new Uint8Array(roiW * roiH);
    let greenCount = 0;
    let minGreenX = Infinity;
    let maxGreenX = -Infinity;
    let minGreenY = Infinity;
    let maxGreenY = -Infinity;

    for (let y = cbY0; y < cbY1; y++) {
      const rowOff = y * size.width * 4;
      const localY = y - cbY0;
      for (let x = cbX0; x < cbX1; x++) {
        const idx = rowOff + x * 4;
        const b = buf[idx];
        const g = buf[idx + 1];
        const r = buf[idx + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

        if (g > r + 24 && g > b + 16 && g > 95) {
          greenCount++;
          if (x < minGreenX) minGreenX = x;
          if (x > maxGreenX) maxGreenX = x;
          if (y < minGreenY) minGreenY = y;
          if (y > maxGreenY) maxGreenY = y;
        }

        const lumDiff = Math.abs(lum - bgLum);
        const neutralGray = Math.abs(r - b) <= 34 && Math.abs(r - g) <= 28;
        if (lumDiff >= 44 && neutralGray) {
          mask[localY * roiW + (x - cbX0)] = 1;
        }
      }
    }

    if (greenCount >= Math.max(8, Math.round(16 * scaleX * scaleY))) {
      const gcx = Number.isFinite(minGreenX) ? (minGreenX + maxGreenX) / 2 : (cbX0 + cbX1) / 2;
      const gcy = Number.isFinite(minGreenY) ? (minGreenY + maxGreenY) / 2 : (cbY0 + cbY1) / 2;
      return {
        found: true,
        pixelSuccess: true,
        cx: Math.round(gcx / scaleX),
        cy: Math.round(gcy / scaleY),
      };
    }

    // Step 2: 8-connected component BFS (with <=1px gap bridging) to isolate the hollow `[ ]` square
    const visited = new Uint8Array(roiW * roiH);
    const minPixNeeded = Math.max(10, Math.round(18 * scaleX * scaleY));
    let bestCandidate = null;
    let bestScore = -Infinity;

    for (let sy = 0; sy < roiH; sy++) {
      for (let sx = 0; sx < roiW; sx++) {
        const startPos = sy * roiW + sx;
        if (!mask[startPos] || visited[startPos]) continue;

        const queue = [sx, sy];
        visited[startPos] = 1;
        let qHead = 0;
        let count = 0;
        let minX = sx;
        let maxX = sx;
        let minY = sy;
        let maxY = sy;

        while (qHead < queue.length) {
          const cx = queue[qHead++];
          const cy = queue[qHead++];
          count += 1;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          const xLo = Math.max(0, cx - 2);
          const xHi = Math.min(roiW - 1, cx + 2);
          const yLo = Math.max(0, cy - 2);
          const yHi = Math.min(roiH - 1, cy + 2);
          for (let ny = yLo; ny <= yHi; ny++) {
            const nRow = ny * roiW;
            for (let nx = xLo; nx <= xHi; nx++) {
              const nPos = nRow + nx;
              if (mask[nPos] && !visited[nPos]) {
                visited[nPos] = 1;
                queue.push(nx, ny);
              }
            }
          }
        }

        const boxW = (maxX - minX + 1) / scaleX;
        const boxH = (maxY - minY + 1) / scaleY;
        if (
          count < minPixNeeded ||
          boxW < 14 ||
          boxW > 42 ||
          boxH < 14 ||
          boxH > 42 ||
          Math.abs(boxW - boxH) > 10
        ) {
          continue;
        }

        // Verify `[ ]` checkbox has a hollow background core (>= 45% non-border pixels in middle 50%)
        const coreX0 = Math.floor(minX + (maxX - minX + 1) * 0.25);
        const coreX1 = Math.ceil(maxX - (maxX - minX + 1) * 0.25);
        const coreY0 = Math.floor(minY + (maxY - minY + 1) * 0.25);
        const coreY1 = Math.ceil(maxY - (maxY - minY + 1) * 0.25);
        let coreTotal = 0;
        let coreBg = 0;
        for (let py = coreY0; py <= coreY1; py++) {
          for (let px = coreX0; px <= coreX1; px++) {
            coreTotal++;
            if (!mask[py * roiW + px]) coreBg++;
          }
        }
        const hollowRatio = coreTotal > 0 ? coreBg / coreTotal : 0;
        if (hollowRatio < 0.45) continue;

        const squareness = 1 - Math.abs(boxW - boxH) / Math.max(boxW, boxH);
        const sizeFit = 1 - Math.min(1, Math.abs(26 - (boxW + boxH) / 2) / 18);
        const score = squareness * 2 + sizeFit * 2 + hollowRatio;
        if (score > bestScore) {
          bestScore = score;
          bestCandidate = {
            cx: Math.round((cbX0 + (minX + maxX) / 2) / scaleX),
            cy: Math.round((cbY0 + (minY + maxY) / 2) / scaleY),
            boxW: Math.round(boxW),
            boxH: Math.round(boxH),
          };
        }
      }
    }

    if (bestCandidate) {
      return {
        found: true,
        pixelSuccess: false,
        ...bestCandidate,
      };
    }

    // Fallback when Card Band border clearly localized `[cardLeft..cardRight, top..bottom]` even without hollow square
    if (cardBand) {
      return {
        found: true,
        pixelSuccess: false,
        cx: Math.round(cardBand.left / scaleX + 27),
        cy: Math.round(((cardBand.top + cardBand.bottom) / 2) / scaleY),
        fromCardBand: true,
      };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Resolve `<webview>` client coordinates inside `mainWindow` so Win32 OS `SendInput` lands on `[ ]`.
 * Iterates ALL matching `<webview>` nodes (handling both BrowserGridView and active FullBrowserView)
 * and picks the visible, unoccluded instance whose target point passes `document.elementFromPoint`.
 */
async function resolveHostWindowPoint(mainWindow, browserId, wc, widget, cssX, cssY) {
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.webContents || mainWindow.webContents.isDestroyed()) {
    return null;
  }
  try {
    const wcId = typeof wc?.id === 'number' ? wc.id : -1;
    const zoom = typeof wc?.getZoomFactor === 'function' ? wc.getZoomFactor() || 1 : 1;
    const vw = Number(widget?.vw || 0);
    const vh = Number(widget?.vh || 0);

    const resolved = await mainWindow.webContents
      .executeJavaScript(
        `(() => {
          const bid = ${JSON.stringify(String(browserId || ''))};
          const tid = ${JSON.stringify(Number(wcId))};
          const cssX = ${JSON.stringify(Number(cssX))};
          const cssY = ${JSON.stringify(Number(cssY))};
          const vw = ${JSON.stringify(vw)};
          const vh = ${JSON.stringify(vh)};
          const zoom = ${JSON.stringify(Number(zoom))};

          const seen = new Set();
          const candidates = [];
          const pushCandidate = (el) => {
            if (!el || seen.has(el)) return;
            seen.add(el);
            candidates.push(el);
          };

          const allWebviews = Array.from(document.querySelectorAll('webview'));
          // 1. Exact webContentsId match first (handles FullBrowserView vs BrowserGridView cleanly)
          for (const w of allWebviews) {
            try {
              if (tid > 0 && typeof w.getWebContentsId === 'function' && w.getWebContentsId() === tid) {
                pushCandidate(w);
              }
            } catch {}
          }
          // 2. Fallback to data-browser-id + tab-1 / partition matches (reverse order prefers top overlays)
          const byAttr = Array.from(
            document.querySelectorAll('webview[data-browser-id="' + bid + '"][data-tab-key="tab-1"]')
          );
          for (let i = byAttr.length - 1; i >= 0; i--) pushCandidate(byAttr[i]);
          for (let i = allWebviews.length - 1; i >= 0; i--) {
            if (allWebviews[i].getAttribute('partition') === 'persist:' + bid) {
              pushCandidate(allWebviews[i]);
            }
          }

          for (const el of candidates) {
            try {
              const st = window.getComputedStyle(el);
              if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') <= 0.05) {
                continue;
              }
            } catch {}
            if (el.closest('[aria-hidden="true"]')) continue;

            let r = el.getBoundingClientRect();
            if (r.width < 20 || r.height < 20) continue;

            if (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) {
              try { el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); } catch {}
              r = el.getBoundingClientRect();
            }
            if (r.width < 20 || r.height < 20) continue;

            const scaleX = vw > 0 ? r.width / vw : zoom;
            const scaleY = vh > 0 ? r.height / vh : zoom;
            const rawHostX = Math.round(r.left + cssX * scaleX);
            const rawHostY = Math.round(r.top + cssY * scaleY);

            if (
              rawHostX < Math.max(2, Math.floor(r.left)) ||
              rawHostX > Math.min(window.innerWidth - 2, Math.ceil(r.right)) ||
              rawHostY < Math.max(2, Math.floor(r.top)) ||
              rawHostY > Math.min(window.innerHeight - 2, Math.ceil(r.bottom))
            ) {
              continue;
            }

            const hit = document.elementFromPoint(rawHostX, rawHostY);
            if (hit && (hit === el || el.contains(hit))) {
              return {
                hostX: rawHostX,
                hostY: rawHostY,
                wvRect: {
                  left: r.left,
                  top: r.top,
                  right: r.right,
                  bottom: r.bottom,
                  width: r.width,
                  height: r.height,
                  winW: window.innerWidth,
                  winH: window.innerHeight,
                },
              };
            }
          }
          return null;
        })();`,
        true
      )
      .catch(() => null);

    return resolved || null;
  } catch {
    return null;
  }
}

/**
 * Technology 3a: Direct Calibrated `<webview>` Guest Pointer Curve Click.
 * Targets `wc.sendInputEvent` directly (unlike embedder `mainWindow.webContents.sendInputEvent`,
 * which does NOT enter Chromium GuestView `<webview>`), mapping CSS coords cleanly via `getZoomFactor()`.
 */
async function webviewNativeClick(wc, targetX, targetY) {
  if (!wc || wc.isDestroyed()) return false;
  const zoom = typeof wc.getZoomFactor === 'function' ? wc.getZoomFactor() || 1 : 1;
  const x = Math.max(6, Math.round(targetX * zoom));
  const y = Math.max(6, Math.round(targetY * zoom));
  try {
    wc.setBackgroundThrottling(false);
    wc.focus();
  } catch {}

  const startX = Math.max(10, x + randomInt(38, 82));
  const startY = Math.max(10, y + randomInt(-34, 34));
  try {
    const steps = 9;
    for (let i = 1; i <= steps; i++) {
      if (wc.isDestroyed()) return false;
      const t = i / steps;
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const curX = Math.round(startX + (x - startX) * ease + (i < steps ? randomInt(-2, 2) : 0));
      const curY = Math.round(startY + (y - startY) * ease + (i < steps ? randomInt(-2, 2) : 0));
      wc.sendInputEvent({ type: 'mouseMove', x: curX, y: curY });
      await sleep(randomInt(18, 28));
    }
    await sleep(randomInt(115, 175));
    wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
    await sleep(randomInt(70, 105));
    wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Technology 3b: Focus Turnstile OOPIF inside `<webview>` via direct guest click + native `Space` activation.
 */
async function webviewKeyboardSpaceActivate(wc, cssX, cssY) {
  const clicked = await webviewNativeClick(wc, cssX, cssY);
  if (!clicked || !wc || wc.isDestroyed()) return false;
  await sleep(170);
  try {
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Space' });
    await sleep(80);
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Space' });
    return true;
  } catch {
    return false;
  }
}

const WIN32_WORKER_BOOT_SCRIPT = `
$code = @"
using System;
using System.Runtime.InteropServices;
using System.Threading;
public class NativeInput {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT {
    public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
  }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT {
    public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
  }
  [StructLayout(LayoutKind.Sequential)] public struct HARDWAREINPUT {
    public uint uMsg; public ushort wParamL; public ushort wParamH;
  }
  [StructLayout(LayoutKind.Explicit)] public struct INPUTUNION {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
    [FieldOffset(0)] public HARDWAREINPUT hi;
  }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT {
    public uint type;
    public INPUTUNION u;
  }
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
  [DllImport("user32.dll")] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  static int NormX(int x, int vx, int vw) {
    return (int)Math.Round(((double)(x - vx) * 65535.0) / Math.Max(1, vw - 1));
  }
  static int NormY(int y, int vy, int vh) {
    return (int)Math.Round(((double)(y - vy) * 65535.0) / Math.Max(1, vh - 1));
  }
  static bool SendMove(int nx, int ny) {
    INPUT[] arr = new INPUT[1];
    arr[0].type = 0;
    arr[0].u.mi.dx = nx;
    arr[0].u.mi.dy = ny;
    arr[0].u.mi.dwFlags = 0x8000 | 0x4000 | 0x0001;
    arr[0].u.mi.dwExtraInfo = IntPtr.Zero;
    return SendInput(1, arr, Marshal.SizeOf(typeof(INPUT))) > 0;
  }
  public static string ClickAt(long hwndVal, int tx, int ty) {
    if (hwndVal != 0) {
      IntPtr h = new IntPtr(hwndVal);
      SetForegroundWindow(h);
      BringWindowToTop(h);
      Thread.Sleep(30);
    }
    int vx = GetSystemMetrics(76);
    int vy = GetSystemMetrics(77);
    int vw = GetSystemMetrics(78);
    int vh = GetSystemMetrics(79);
    if (vw <= 0) vw = GetSystemMetrics(0);
    if (vh <= 0) vh = GetSystemMetrics(1);
    POINT p; GetCursorPos(out p);
    int sx = p.X; int sy = p.Y;
    double dist = Math.Sqrt((double)(tx - sx) * (tx - sx) + (double)(ty - sy) * (ty - sy));
    double arcScale = Math.Min(36.0, Math.Max(6.0, dist * 0.08));
    double ctrlX = (sx + tx) / 2.0 + ((tx >= sx) ? -arcScale * 0.45 : arcScale * 0.45);
    double ctrlY = (sy + ty) / 2.0 - arcScale;
    int steps = 14;
    for (int i = 1; i <= steps; i++) {
      double t = (double)i / (double)steps;
      double ease = t < 0.5 ? 2.0 * t * t : 1.0 - Math.Pow(-2.0 * t + 2.0, 2.0) / 2.0;
      double omt = 1.0 - ease;
      int cx = (int)Math.Round(omt * omt * sx + 2.0 * omt * ease * ctrlX + ease * ease * tx);
      int cy = (int)Math.Round(omt * omt * sy + 2.0 * omt * ease * ctrlY + ease * ease * ty);
      SendMove(NormX(cx, vx, vw), NormY(cy, vy, vh));
      Thread.Sleep(15 + (i % 3) * 2);
    }
    if (!SendMove(NormX(tx, vx, vw), NormY(ty, vy, vh))) return "ERR_MOVE";
    Thread.Sleep(165);
    INPUT[] click = new INPUT[1];
    click[0].type = 0;
    click[0].u.mi.dwFlags = 0x0002;
    click[0].u.mi.dwExtraInfo = IntPtr.Zero;
    uint dRes = SendInput(1, click, Marshal.SizeOf(typeof(INPUT)));
    Thread.Sleep(85);
    click[0].u.mi.dwFlags = 0x0004;
    uint uRes = SendInput(1, click, Marshal.SizeOf(typeof(INPUT)));
    Thread.Sleep(45);
    SendMove(NormX(tx + 2, vx, vw), NormY(ty + 1, vy, vh));
    return (dRes > 0 && uRes > 0) ? "OK" : "ERR_SEND";
  }
}
"@
Add-Type -TypeDefinition $code
[Console]::Out.WriteLine("READY")
[Console]::Out.Flush()
while (($line = [Console]::In.ReadLine()) -ne $null) {
  $parts = $line.Trim().Split(' ')
  if ($parts.Length -eq 4 -and $parts[0] -eq 'CLICK') {
    try {
      $r = [NativeInput]::ClickAt([long]$parts[1], [int]$parts[2], [int]$parts[3])
      [Console]::Out.WriteLine($r)
    } catch {
      [Console]::Out.WriteLine("ERR")
    }
    [Console]::Out.Flush()
  }
}
`;

let psWorkerState = null;
let psCommandQueue = Promise.resolve();

function resetWin32Worker() {
  if (psWorkerState && psWorkerState.proc) {
    try {
      psWorkerState.proc.kill();
    } catch {}
  }
  psWorkerState = null;
}

function getHwndNumber(mainWindow) {
  try {
    const buf = typeof mainWindow?.getNativeWindowHandle === 'function' ? mainWindow.getNativeWindowHandle() : null;
    if (!buf || buf.length === 0) return '0';
    if (buf.length >= 8 && typeof buf.readBigInt64LE === 'function') {
      return buf.readBigInt64LE(0).toString();
    }
    if (buf.length >= 4 && typeof buf.readInt32LE === 'function') {
      return buf.readInt32LE(0).toString();
    }
  } catch {}
  return '0';
}

function ensureWin32Worker(customSpawn = spawn) {
  if (psWorkerState && psWorkerState.proc && !psWorkerState.proc.killed) {
    return psWorkerState.readyPromise;
  }
  resetWin32Worker();

  const proc = customSpawn(
    'powershell.exe',
    ['-NoLogo', '-NoExit', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', '-'],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
  );

  let stdoutBuf = '';
  let waiter = null;

  const state = {
    proc,
    ready: false,
    readyPromise: null,
    sendCommand: (cmdLine, timeoutMs = 4000) => {
      const next = psCommandQueue.then(
        () =>
          new Promise((resolve) => {
            if (!state.ready || proc.killed || !proc.stdin?.writable) {
              resolve(false);
              return;
            }
            const timer = setTimeout(() => {
              if (waiter === finish) waiter = null;
              resetWin32Worker();
              resolve(false);
            }, timeoutMs);
            const finish = (line) => {
              clearTimeout(timer);
              resolve(String(line || '').trim() === 'OK');
            };
            waiter = finish;
            try {
              proc.stdin.write(`${cmdLine}\n`);
            } catch {
              clearTimeout(timer);
              waiter = null;
              resetWin32Worker();
              resolve(false);
            }
          })
      );
      psCommandQueue = next.catch(() => false);
      return next;
    },
  };

  state.readyPromise = new Promise((resolveReady) => {
    let settled = false;
    const bootTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resetWin32Worker();
        resolveReady(null);
      }
    }, 9500);

    proc.stdout?.on('data', (chunk) => {
      stdoutBuf += String(chunk || '');
      let idx = stdoutBuf.indexOf('\n');
      while (idx !== -1) {
        const line = stdoutBuf.slice(0, idx).trim();
        stdoutBuf = stdoutBuf.slice(idx + 1);
        idx = stdoutBuf.indexOf('\n');
        if (!line) continue;
        if (line === 'READY' && !settled) {
          settled = true;
          clearTimeout(bootTimer);
          state.ready = true;
          resolveReady(state);
        } else if (waiter) {
          const cb = waiter;
          waiter = null;
          cb(line);
        }
      }
    });

    const failBoot = () => {
      clearTimeout(bootTimer);
      if (waiter) {
        const cb = waiter;
        waiter = null;
        cb('ERR');
      }
      if (!settled) {
        settled = true;
        resolveReady(null);
      }
      if (psWorkerState === state) psWorkerState = null;
    };

    proc.on('error', failBoot);
    proc.on('exit', failBoot);

    try {
      proc.stdin?.write(`${WIN32_WORKER_BOOT_SCRIPT}\n`);
    } catch {
      failBoot();
    }
  });

  psWorkerState = state;
  return state.readyPromise;
}

function warmUpWin32Worker(customSpawn = spawn) {
  if (process.platform !== 'win32' && customSpawn === spawn) return Promise.resolve(null);
  return ensureWin32Worker(customSpawn).catch(() => null);
}

let win32LastClickAt = 0;
let win32CursorQueue = Promise.resolve();

/**
 * Technology 4: Real Windows OS Win32 `SendInput` Hardware Mouse Click via resident PowerShell worker.
 * Compiles C# P/Invoke ONCE (~1.2s), then executes smooth Bezier clicks sequentially via an async queue
 * so concurrent profiles NEVER drop/skip OS mouse clicks!
 */
async function win32HardwareClick(mainWindow, browserId, wc, widget, cssX, cssY, customSpawn = spawn, screenOverride = null) {
  if (process.platform !== 'win32' && customSpawn === spawn) return false;
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() || mainWindow.isMinimized()) {
    return false;
  }

  let screenApi = screenOverride;
  if (!screenApi) {
    try {
      screenApi = require('electron').screen;
    } catch {}
  }
  if (!screenApi || typeof mainWindow.getContentBounds !== 'function') return false;

  const task = win32CursorQueue.then(async () => {
    try {
      if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() || mainWindow.isMinimized()) {
        return false;
      }

      const gapWait = 250 - (Date.now() - win32LastClickAt);
      if (gapWait > 0) {
        await sleep(gapWait);
      }

      if (typeof mainWindow.isFocused === 'function' && !mainWindow.isFocused()) {
        try {
          mainWindow.focus();
        } catch {}
        await sleep(45);
      }

      const hostPt = await resolveHostWindowPoint(mainWindow, browserId, wc, widget, cssX, cssY);
      if (!hostPt) return false;

      const bounds = mainWindow.getContentBounds();
      const dipPoint = { x: Math.round(bounds.x + hostPt.hostX), y: Math.round(bounds.y + hostPt.hostY) };
      const phys = typeof screenApi.dipToScreenPoint === 'function' ? screenApi.dipToScreenPoint(dipPoint) : dipPoint;

      const targetScreenX = Math.round(phys.x);
      const targetScreenY = Math.round(phys.y);
      const hwndStr = getHwndNumber(mainWindow);

      const worker = await ensureWin32Worker(customSpawn);
      if (!worker) return false;
      const ok = await worker.sendCommand(`CLICK ${hwndStr} ${targetScreenX} ${targetScreenY}`);
      win32LastClickAt = Date.now();
      return Boolean(ok);
    } catch {
      return false;
    }
  });

  win32CursorQueue = task.catch(() => false);
  return task;
}

/**
 * Reset Turnstile widget or reload Surf URL when a challenge freezes / expires.
 */
async function resetOrReloadTurnstile(wc, fallbackUrl) {
  if (!wc || wc.isDestroyed()) return;
  try {
    const resetWorked = await wc
      .executeJavaScript(
        `(() => {
          try {
            if (window.turnstile && typeof window.turnstile.reset === 'function') {
              window.turnstile.reset();
              return true;
            }
          } catch {}
          return false;
        })();`,
        true
      )
      .catch(() => false);
    if (resetWorked) {
      await sleep(1600);
      return;
    }
  } catch {}
  try {
    const target = wc.getURL() || fallbackUrl;
    await wc.loadURL(target).catch(() => {});
    await sleep(1800);
  } catch {}
}

/**
 * Fuse DOM Auto-Fit + Bitmap Pixel Scanner + Child Frame into exact `[ ]` coordinates.
 */
async function resolveCheckboxCoordinates(wc, inspectScript, offsetIdx) {
  const widget = await wc.executeJavaScript(inspectScript, true).catch(() => null);
  if (!widget || !widget.open || widget.hasResponseToken) {
    return { cleared: true, widget };
  }

  const frameInfo = await inspectTurnstileChildFrame(wc);
  if (frameInfo?.success) {
    return { cleared: true, widget, frameInfo };
  }

  const bmp = await locateCheckboxViaBitmap(wc, widget);
  if (bmp?.pixelSuccess) {
    return { cleared: true, widget, frameInfo, bmp };
  }

  let baseX = widget.cx || 34;
  let baseY = widget.cy || 690;
  let source = 'dom';

  if (bmp?.found) {
    baseX = bmp.cx;
    baseY = bmp.cy;
    source = 'bitmap';
  } else if (
    frameInfo?.hasCheckbox &&
    widget.rect &&
    typeof frameInfo.relCx === 'number' &&
    typeof frameInfo.relCy === 'number'
  ) {
    baseX = Math.max(12, Math.round(widget.rect.left + frameInfo.relCx));
    baseY = Math.max(16, Math.round(widget.rect.top + frameInfo.relCy));
    source = 'frame';
  } else if (widget.rect && widget.rect.width >= 200) {
    baseX = Math.max(14, Math.round(widget.rect.left + Math.min(30, Math.max(24, Math.round(widget.rect.width * 0.095)))));
    baseY = Math.round(widget.rect.top + widget.rect.height / 2);
    source = 'rect28';
  }

  const jitter = [
    [0, 0],
    [-3, 0],
    [3, 0],
    [0, -2],
    [0, 2],
  ][offsetIdx % 5];

  return {
    cleared: false,
    widget,
    frameInfo,
    bmp,
    source,
    tapX: Math.max(12, baseX + jitter[0]),
    tapY: Math.max(16, baseY + jitter[1]),
  };
}

/**
 * Persistent Multi-Technology In-Tab Turnstile Loop (Strictly 60s max, Zero CDP, Zero Auto-Popups).
 * Prioritizes queued Win32 OS Human SendInput mouse clicks whenever visible, with calibrated
 * guest curve and native `Space` activation as fallbacks when hidden/minimized/occluded.
 */
async function solveInTabCloudflarePersistently(opts) {
  const wc = opts?.wc;
  const mainWindow = typeof opts?.getMainWindow === 'function' ? opts.getMainWindow() : opts?.mainWindow || null;
  const browserId = opts?.browserId || '';
  const inspectScript = opts?.inspectScript;
  const restoreScript = opts?.restoreScript || null;
  const targetUrl = opts?.targetUrl || 'https://pr.social/surf/view?z=360';
  const isActive = typeof opts?.isActive === 'function' ? opts.isActive : () => true;
  const touch = typeof opts?.touch === 'function' ? opts.touch : () => {};
  const postEvent = typeof opts?.postEvent === 'function' ? opts.postEvent : async () => {};

  if (!wc || wc.isDestroyed() || !inspectScript) {
    return { ok: false, solved: false };
  }

  if (process.platform === 'win32') {
    void warmUpWin32Worker();
  }

  const maxDurationMs = Math.max(5_000, Number(opts?.maxDurationMs || 60_000));
  const startTime = Date.now();
  const solveDeadline = startTime + maxDurationMs;

  // Wait up to ~3.1s for Turnstile iframe to finish mounting, then settle ~1.0s so checkbox is interactive
  let rendered = false;
  for (let w = 0; w < 9 && Date.now() < solveDeadline; w++) {
    if (!isActive() || wc.isDestroyed()) return { ok: false, solved: false };
    touch();
    const wState = await wc.executeJavaScript(inspectScript, true).catch(() => null);
    if (wState && (!wState.open || wState.hasResponseToken)) {
      if (restoreScript) await wc.executeJavaScript(restoreScript, true).catch(() => {});
      return { ok: true, solved: true };
    }
    if (wState?.foundWidget) {
      rendered = true;
      break;
    }
    await sleep(350);
  }

  if (rendered && Date.now() < solveDeadline - 1500) {
    await sleep(randomInt(850, 1200));
  }

  let cycle = 0;
  const strategies = [
    {
      name: 'Win32 OS Human Click',
      run: async (resolved) => {
        const ok = await win32HardwareClick(mainWindow, browserId, wc, resolved.widget, resolved.tapX, resolved.tapY);
        if (!ok) return webviewNativeClick(wc, resolved.tapX, resolved.tapY);
        return true;
      },
    },
    {
      name: 'Win32 OS Re-Hover Click',
      run: async (resolved) => {
        const rx = Math.max(12, resolved.tapX + 3);
        const ry = Math.max(16, resolved.tapY - 1);
        const ok = await win32HardwareClick(mainWindow, browserId, wc, resolved.widget, rx, ry);
        if (!ok) return webviewKeyboardSpaceActivate(wc, resolved.tapX, resolved.tapY);
        return true;
      },
    },
    {
      name: 'WebView Native Curve',
      run: async (resolved) => webviewNativeClick(wc, resolved.tapX, resolved.tapY),
    },
    {
      name: 'WebView Focus + Space',
      run: async (resolved) => webviewKeyboardSpaceActivate(wc, resolved.tapX, resolved.tapY),
    },
  ];

  // Wait calmly after each click (~9.5s) at 1100ms intervals so Turnstile Verifying spinner can complete
  while (isActive() && !wc.isDestroyed() && Date.now() < solveDeadline) {
    cycle += 1;
    for (let sIdx = 0; sIdx < strategies.length && Date.now() < solveDeadline; sIdx++) {
      if (!isActive() || wc.isDestroyed()) return { ok: false, solved: false };
      touch();

      const resolved = await resolveCheckboxCoordinates(wc, inspectScript, cycle + sIdx - 1);
      if (resolved.cleared) {
        if (restoreScript) await wc.executeJavaScript(restoreScript, true).catch(() => {});
        await sleep(600);
        return { ok: true, solved: true };
      }

      const elapsedSec = Math.min(Math.round(maxDurationMs / 1000), Math.round((Date.now() - startTime) / 1000));
      const strat = strategies[sIdx];
      await postEvent({
        action: 'status',
        state: 'VERIFYING',
        currentStep: `CF ${elapsedSec}s/60s · ${strat.name} (${resolved.source})…`,
      });

      await sleep(randomInt(300, 520));
      if (!isActive() || wc.isDestroyed() || Date.now() >= solveDeadline) break;
      const dispatched = await strat.run(resolved);
      if (!dispatched) continue;

      // Give Turnstile up to ~9.5s to verify cleanly at calm ~1100ms intervals (never interrupts verifying)
      const deadline = Math.min(solveDeadline, Date.now() + 9500);
      let checkStep = 0;
      while (Date.now() < deadline && Date.now() < solveDeadline) {
        if (!isActive() || wc.isDestroyed()) return { ok: false, solved: false };
        touch();
        await sleep(1100);
        checkStep += 1;

        const nextW = await wc.executeJavaScript(inspectScript, true).catch(() => null);
        if (!nextW || !nextW.open || nextW.hasResponseToken) {
          if (restoreScript) await wc.executeJavaScript(restoreScript, true).catch(() => {});
          await sleep(600);
          return { ok: true, solved: true };
        }
        if (checkStep % 2 === 0) {
          const bmpState = await locateCheckboxViaBitmap(wc, nextW);
          if (bmpState?.pixelSuccess) {
            if (restoreScript) await wc.executeJavaScript(restoreScript, true).catch(() => {});
            await sleep(700);
            return { ok: true, solved: true };
          }
        }
      }
    }

    if (Date.now() >= solveDeadline) break;

    if (!isActive() || wc.isDestroyed()) return { ok: false, solved: false };
    touch();
    await postEvent({
      action: 'status',
      state: 'VERIFYING',
      currentStep: `CF Cycle ${cycle}: Refreshing fresh check…`,
    });
    await resetOrReloadTurnstile(wc, targetUrl);
  }

  if (restoreScript) await wc.executeJavaScript(restoreScript, true).catch(() => {});
  const timedOut = Date.now() >= solveDeadline;
  return { ok: timedOut, solved: false, timedOut };
}

module.exports = {
  inspectTurnstileChildFrame,
  locateCheckboxViaBitmap,
  resolveHostWindowPoint,
  webviewNativeClick,
  webviewKeyboardSpaceActivate,
  win32HardwareClick,
  warmUpWin32Worker,
  resetWin32Worker,
  resetOrReloadTurnstile,
  resolveCheckboxCoordinates,
  solveInTabCloudflarePersistently,
};
