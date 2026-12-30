/**
 * On-Device Background Worker Thread: PrSocialSurfQuizSolver (5-Tech Zero-Guess Engine v2)
 *
 * Fast (<60ms) & High-Accuracy On-Device CV Verification Pipelines:
 *  1. Integral-Image Local-Contrast Hysteresis + White-Sticker-Halo Ring Validation
 *     (cleanly separates vivid/dark stickers from bright pastel scenes, squiggly ghost lines,
 *      and translucent circles; also strips dark rounded corners on white Target cards)
 *  2. Rotation-Invariant Centroid + Isotropic RMS-Radius Normalization (48x48, 2x2 subpixel)
 *  3. Coarse-to-Fine 2-Stage Alignment (36 coarse @ 10deg + fine +-5/+-2.5deg with 9 micro-shifts)
 *     coupling Soft IoU/Dice + Tight Bidirectional Chamfer Distance Transform
 *  4. Zero-Mean Pearson Polar Contour Correlation (48 rays) + Log Hu Moments
 *  5. Interior Cutout/Hole Euler Topology + Strict Multi-Tech Zero-Guess Consensus Gate
 */
'use strict';

const { parentPort } = require('node:worker_threads');

const GRID = 48;
const GRID_N = GRID * GRID;
const NUM_RAYS = 48;

function isWhiteHaloPixel(r, g, b, a) {
  if (a < 150) return false;
  const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
  const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
  const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma >= 224 && sat <= 0.24;
}

/**
 * Normalizes a local binary foreground mask using strictly rotation-invariant
 * centroid (cx, cy) and isotropic RMS radius (plus max radius guard) onto a 48x48 binary grid.
 * Uses 2x2 subpixel supersampling so 1-2px thin stems are preserved cleanly.
 */
function normalizeMaskToGrid(mask, width, height, minX, minY, maxX, maxY) {
  let count = 0;
  let sumX = 0;
  let sumY = 0;
  for (let y = minY; y <= maxY; y++) {
    const row = y * width;
    for (let x = minX; x <= maxX; x++) {
      if (mask[row + x]) {
        count++;
        sumX += x + 0.5;
        sumY += y + 0.5;
      }
    }
  }
  if (count < 12) return null;

  const cx = sumX / count;
  const cy = sumY / count;

  let sumR2 = 0;
  let maxR = 1;
  for (let y = minY; y <= maxY; y++) {
    const row = y * width;
    const dy = y + 0.5 - cy;
    for (let x = minX; x <= maxX; x++) {
      if (!mask[row + x]) continue;
      const dx = x + 0.5 - cx;
      const r2 = dx * dx + dy * dy;
      sumR2 += r2;
      const r = Math.sqrt(r2);
      if (r > maxR) maxR = r;
    }
  }

  const rmsR = Math.max(1, Math.sqrt(sumR2 / count));
  const scale = Math.min(10.2 / rmsR, (GRID * 0.44) / maxR);
  const half = (GRID - 1) / 2;

  const out = new Uint8Array(GRID_N);
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      let hits = 0;
      for (const oy of [-0.25, 0.25]) {
        const sy = Math.floor(cy + (gy + oy - half) / scale);
        if (sy < minY || sy > maxY || sy < 0 || sy >= height) continue;
        const row = sy * width;
        for (const ox of [-0.25, 0.25]) {
          const sx = Math.floor(cx + (gx + ox - half) / scale);
          if (sx < minX || sx > maxX || sx < 0 || sx >= width) continue;
          if (mask[row + sx]) hits++;
        }
      }
      if (hits >= 1) {
        out[gy * GRID + gx] = 1;
      }
    }
  }
  return out;
}

/**
 * Extracts foreground silhouette mask for the small Target shape card.
 * Handles:
 *  - Rounded white target cards on dark/colored modals (flood-strips outer corner pixels!)
 *  - Colored or dark shapes on transparent PNG backgrounds
 *  - White-halo stickers on transparent/colored cards
 */
function extractTargetGrid(img) {
  const { width, height, data } = img;
  const total = width * height;
  if (total === 0) return null;

  const borderTotal = 2 * width + 2 * Math.max(0, height - 2);
  let borderTrans = 0;
  for (let x = 0; x < width; x++) {
    for (const y of [0, height - 1]) {
      if (data[(y * width + x) * 4 + 3] < 128) borderTrans++;
    }
  }
  for (let y = 1; y < height - 1; y++) {
    for (const x of [0, width - 1]) {
      if (data[(y * width + x) * 4 + 3] < 128) borderTrans++;
    }
  }
  const hasTransparentBg = borderTrans > borderTotal * 0.35;

  let whiteCount = 0;
  let whiteR = 0;
  let whiteG = 0;
  let whiteB = 0;
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (data[p + 3] < 120) continue;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (luma >= 220 && maxC - minC <= 30) {
      whiteCount++;
      whiteR += r;
      whiteG += g;
      whiteB += b;
    }
  }

  let rawMask = new Uint8Array(total);
  let fgCount = 0;

  if (!hasTransparentBg && whiteCount >= total * 0.26) {
    // White rounded-square target card mode: strip dark/modal outer corner pixels connected to perimeter
    const bgR = whiteR / whiteCount;
    const bgG = whiteG / whiteCount;
    const bgB = whiteB / whiteCount;
    const isWhite = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
      const p = i * 4;
      if (data[p + 3] < 120) continue;
      if (Math.hypot(data[p] - bgR, data[p + 1] - bgG, data[p + 2] - bgB) <= 44) {
        isWhite[i] = 1;
      }
    }

    const outside = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;
    const seedOut = (x, y) => {
      const idx = y * width + x;
      if (!outside[idx] && !isWhite[idx]) {
        outside[idx] = 1;
        queue[tail++] = idx;
      }
    };
    for (let x = 0; x < width; x++) {
      seedOut(x, 0);
      seedOut(x, height - 1);
    }
    for (let y = 1; y < height - 1; y++) {
      seedOut(0, y);
      seedOut(width - 1, y);
    }
    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % width;
      const cy = (cur - cx) / width;
      if (cx > 0 && !outside[cur - 1] && !isWhite[cur - 1]) {
        outside[cur - 1] = 1;
        queue[tail++] = cur - 1;
      }
      if (cx + 1 < width && !outside[cur + 1] && !isWhite[cur + 1]) {
        outside[cur + 1] = 1;
        queue[tail++] = cur + 1;
      }
      if (cy > 0 && !outside[cur - width] && !isWhite[cur - width]) {
        outside[cur - width] = 1;
        queue[tail++] = cur - width;
      }
      if (cy + 1 < height && !outside[cur + width] && !isWhite[cur + width]) {
        outside[cur + width] = 1;
        queue[tail++] = cur + width;
      }
    }

    for (let i = 0; i < total; i++) {
      if (!isWhite[i] && !outside[i]) {
        rawMask[i] = 1;
        fgCount++;
      }
    }
  } else {
    // Transparent PNG or uniform colored target card
    let bgR = 255;
    let bgG = 255;
    let bgB = 255;
    let bgN = 0;
    for (let x = 0; x < width; x++) {
      for (const y of [0, height - 1]) {
        const p = (y * width + x) * 4;
        if (data[p + 3] >= 128) {
          bgR += data[p];
          bgG += data[p + 1];
          bgB += data[p + 2];
          bgN++;
        }
      }
    }
    if (bgN > 0) {
      bgR /= bgN;
      bgG /= bgN;
      bgB /= bgN;
    } else {
      bgR = 255;
      bgG = 255;
      bgB = 255;
    }

    const nonWhiteFg = new Uint8Array(total);
    let nwCount = 0;
    for (let i = 0; i < total; i++) {
      const p = i * 4;
      const a = data[p + 3];
      if (a < 110) continue;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      if (hasTransparentBg || Math.hypot(r - bgR, g - bgG, b - bgB) > 32) {
        rawMask[i] = 1;
        fgCount++;
        if (!isWhiteHaloPixel(r, g, b, a)) {
          nonWhiteFg[i] = 1;
          nwCount++;
        }
      }
    }
    if (nwCount >= 20 && nwCount >= fgCount * 0.22) {
      rawMask = nonWhiteFg;
      fgCount = nwCount;
    }
  }

  if (fgCount < 16) return null;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rawMask[y * width + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return null;
  return normalizeMaskToGrid(rawMask, width, height, minX, minY, maxX, maxY);
}

/**
 * Primary Segmentation: O(W*H) Integral-Image Local-Contrast Hysteresis + White-Halo-Ring Validation.
 * Works cleanly on bright pastel gradients, translucent circles, and ghost squiggly lines:
 *  - Ghost lines & translucent background circles have NO white sticker halo border -> rejected 100%.
 *  - Real stickers (Anchor, Key, Star, Bolt, Moon, Leaf, Note, House, etc.) have strong local
 *    contrast/chroma ink surrounded by bright white border pixels -> extracted cleanly.
 */
function extractLocalContrastHaloCandidates(img) {
  const { width, height, data } = img;
  const n = width * height;
  if (width < 40 || height < 40) return [];

  const stride = width + 1;
  const satR = new Int32Array(stride * (height + 1));
  const satG = new Int32Array(stride * (height + 1));
  const satB = new Int32Array(stride * (height + 1));

  for (let y = 0; y < height; y++) {
    let rowR = 0;
    let rowG = 0;
    let rowB = 0;
    const yOut = (y + 1) * stride;
    const yPrev = y * stride;
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      rowR += data[p];
      rowG += data[p + 1];
      rowB += data[p + 2];
      satR[yOut + x + 1] = satR[yPrev + x + 1] + rowR;
      satG[yOut + x + 1] = satG[yPrev + x + 1] + rowG;
      satB[yOut + x + 1] = satB[yPrev + x + 1] + rowB;
    }
  }

  const rad = Math.max(12, Math.min(34, Math.round(Math.min(width, height) * 0.08)));
  const bgR = new Float32Array(n);
  const bgG = new Float32Array(n);
  const bgB = new Float32Array(n);
  const bgLuma = new Float32Array(n);

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - rad);
    const y1 = Math.min(height - 1, y + rad);
    const r0 = y0 * stride;
    const r1 = (y1 + 1) * stride;
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(width - 1, x + rad);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const idx = y * width + x;
      const rr = (satR[r1 + x1 + 1] - satR[r1 + x0] - satR[r0 + x1 + 1] + satR[r0 + x0]) / area;
      const gg = (satG[r1 + x1 + 1] - satG[r1 + x0] - satG[r0 + x1 + 1] + satG[r0 + x0]) / area;
      const bb = (satB[r1 + x1 + 1] - satB[r1 + x0] - satB[r0 + x1 + 1] + satB[r0 + x0]) / area;
      bgR[idx] = rr;
      bgG[idx] = gg;
      bgB[idx] = bb;
      bgLuma[idx] = 0.299 * rr + 0.587 * gg + 0.114 * bb;
    }
  }

  const seedMask = new Uint8Array(n);
  const weakMask = new Uint8Array(n);
  const haloMask = new Uint8Array(n);
  const marginCorner = Math.max(10, Math.round(Math.min(width, height) * 0.04));

  for (let y = 3; y < height - 3; y++) {
    for (let x = 3; x < width - 3; x++) {
      if (
        (x < marginCorner || x >= width - marginCorner) &&
        (y < marginCorner || y >= height - marginCorner)
      ) {
        continue;
      }
      const i = y * width + x;
      const p = i * 4;
      if (data[p + 3] < 120) continue;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
      const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
      const chroma = maxC - minC;
      const sat = maxC === 0 ? 0 : chroma / maxC;
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const mLuma = bgLuma[i];
      const dr = r - bgR[i];
      const dg = g - bgG[i];
      const db = b - bgB[i];
      const dist2 = dr * dr + dg * dg + db * db;

      if ((luma >= Math.max(222, mLuma + 10) && sat <= 0.25) || (luma >= 236 && sat <= 0.28)) {
        haloMask[i] = 1;
      } else if (dist2 >= 5625 && (chroma >= 55 || luma < mLuma - 45)) {
        seedMask[i] = 1;
        weakMask[i] = 1;
      } else if (dist2 >= 1936 && (chroma >= 45 || luma < mLuma - 28)) {
        weakMask[i] = 1;
      }
    }
  }

  // O(W*H) separable SAT dilation of haloMask for instant halo-ring proximity lookup
  const bridge = Math.max(1, Math.round(Math.min(width, height) / 180));
  const haloPad = bridge + 2;
  const haloNear = new Uint8Array(n);
  const satH = new Int32Array(stride * (height + 1));

  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const yOut = (y + 1) * stride;
    const yPrev = y * stride;
    for (let x = 0; x < width; x++) {
      rowSum += haloMask[y * width + x];
      satH[yOut + x + 1] = satH[yPrev + x + 1] + rowSum;
    }
  }
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - haloPad);
    const y1 = Math.min(height - 1, y + haloPad);
    const r0 = y0 * stride;
    const r1 = (y1 + 1) * stride;
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - haloPad);
      const x1 = Math.min(width - 1, x + haloPad);
      if (satH[r1 + x1 + 1] - satH[r1 + x0] - satH[r0 + x1 + 1] + satH[r0 + x0] > 0) {
        haloNear[y * width + x] = 1;
      }
    }
  }

  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  const candidates = [];

  for (let y = 3; y < height - 3; y++) {
    for (let x = 3; x < width - 3; x++) {
      const start = y * width + x;
      if (!seedMask[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      const pts = [];
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let seedCount = 0;
      let seedR = 0;
      let seedG = 0;
      let seedB = 0;

      while (head < tail) {
        const cur = queue[head++];
        pts.push(cur);
        const cx = cur % width;
        const cy = (cur - cx) / width;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        if (seedMask[cur]) {
          seedCount++;
          const p = cur * 4;
          seedR += data[p];
          seedG += data[p + 1];
          seedB += data[p + 2];
        }

        for (let dy = -bridge; dy <= bridge; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -bridge; dx <= bridge; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= width) continue;
            const ni = ny * width + nx;
            if (!visited[ni] && weakMask[ni]) {
              if ((Math.abs(dx) <= 1 && Math.abs(dy) <= 1) || seedMask[ni]) {
                visited[ni] = 1;
                queue[tail++] = ni;
              }
            }
          }
        }
      }

      const w = maxX - minX + 1;
      const h = maxY - minY + 1;
      if (
        seedCount < 16 ||
        pts.length < 22 ||
        w < 10 ||
        h < 10 ||
        w > width * 0.42 ||
        h > height * 0.42
      ) {
        continue;
      }

      let boundaryCount = 0;
      let haloHit = 0;
      for (let k = 0; k < pts.length; k++) {
        const cur = pts[k];
        const isEdge =
          !weakMask[cur - 1] ||
          !weakMask[cur + 1] ||
          !weakMask[cur - width] ||
          !weakMask[cur + width];
        if (!isEdge) continue;
        boundaryCount++;
        if (haloNear[cur]) haloHit++;
      }

      const haloRatio = boundaryCount > 0 ? haloHit / boundaryCount : 0;
      if (haloRatio < 0.22) continue;

      // Filter stray weakly-connected ghost-line fringes using core ink color coherence
      const domR = seedR / seedCount;
      const domG = seedG / seedCount;
      const domB = seedB / seedCount;
      const localFg = new Uint8Array(n);
      let fgN = 0;
      let fMinX = width;
      let fMinY = height;
      let fMaxX = -1;
      let fMaxY = -1;
      let fSumX = 0;
      let fSumY = 0;

      for (let k = 0; k < pts.length; k++) {
        const cur = pts[k];
        const p = cur * 4;
        const dr = data[p] - domR;
        const dg = data[p + 1] - domG;
        const db = data[p + 2] - domB;
        if (seedMask[cur] || dr * dr + dg * dg + db * db <= 5184) {
          localFg[cur] = 1;
          const cx = cur % width;
          const cy = (cur - cx) / width;
          fgN++;
          fSumX += cx;
          fSumY += cy;
          if (cx < fMinX) fMinX = cx;
          if (cx > fMaxX) fMaxX = cx;
          if (cy < fMinY) fMinY = cy;
          if (cy > fMaxY) fMaxY = cy;
        }
      }

      if (fgN < 16 || fMaxX <= fMinX || fMaxY <= fMinY) continue;
      const grid = normalizeMaskToGrid(localFg, width, height, fMinX, fMinY, fMaxX, fMaxY);
      if (!grid) continue;

      const cx = fSumX / fgN;
      const cy = fSumY / fgN;
      candidates.push({
        cx,
        cy,
        normX: cx / width,
        normY: cy / height,
        grid,
      });
    }
  }

  return candidates;
}

/**
 * Fallback segmentation for non-halo flat/uniform-background shape puzzles.
 */
function extractFlatBackgroundCandidates(img) {
  const { width, height, data } = img;
  const total = width * height;
  if (width < 40 || height < 40) return [];

  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgN = 0;
  for (let x = 0; x < width; x++) {
    for (const y of [1, height - 2]) {
      const idx = (y * width + x) * 4;
      if (data[idx + 3] >= 128) {
        bgR += data[idx];
        bgG += data[idx + 1];
        bgB += data[idx + 2];
        bgN++;
      }
    }
  }
  if (bgN === 0) return [];
  bgR /= bgN;
  bgG /= bgN;
  bgB /= bgN;

  const fgMask = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (data[p + 3] < 120) continue;
    if (Math.hypot(data[p] - bgR, data[p + 1] - bgG, data[p + 2] - bgB) > 38) {
      fgMask[i] = 1;
    }
  }

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const candidates = [];

  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const start = y * width + x;
      if (!fgMask[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      const pts = [];
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let sumX = 0;
      let sumY = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % width;
        const cy = (cur - cx) / width;
        pts.push(cur);
        sumX += cx;
        sumY += cy;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= width) continue;
            const nIdx = ny * width + nx;
            if (!visited[nIdx] && fgMask[nIdx]) {
              visited[nIdx] = 1;
              queue[tail++] = nIdx;
            }
          }
        }
      }

      const w = maxX - minX + 1;
      const h = maxY - minY + 1;
      if (pts.length < 36 || w < 14 || h < 14 || w > width * 0.48 || h > height * 0.48) {
        continue;
      }

      const localFg = new Uint8Array(total);
      for (const idx of pts) localFg[idx] = 1;
      const grid = normalizeMaskToGrid(localFg, width, height, minX, minY, maxX, maxY);
      if (!grid) continue;

      const cx = sumX / pts.length;
      const cy = sumY / pts.length;
      candidates.push({
        cx,
        cy,
        normX: cx / width,
        normY: cy / height,
        grid,
      });
    }
  }

  return candidates;
}

function extractPuzzleStickerCandidates(img) {
  const haloCands = extractLocalContrastHaloCandidates(img);
  if (haloCands.length >= 2) {
    return haloCands;
  }
  const flatCands = extractFlatBackgroundCandidates(img);
  return flatCands.length >= haloCands.length ? flatCands : haloCands;
}

function rotateAndMirrorGrid(src, angleRad, mirror) {
  const out = new Float32Array(GRID_N);
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const half = (GRID - 1) / 2;

  for (let y = 0; y < GRID; y++) {
    const dy = y - half;
    for (let x = 0; x < GRID; x++) {
      const dx = x - half;
      const rx = dx * cosA + dy * sinA + half;
      const ry = -dx * sinA + dy * cosA + half;
      const sxRaw = mirror ? GRID - 1 - rx : rx;
      if (sxRaw < 0 || sxRaw >= GRID - 1 || ry < 0 || ry >= GRID - 1) continue;

      const x0 = sxRaw | 0;
      const y0 = ry | 0;
      const fx = sxRaw - x0;
      const fy = ry - y0;
      const idx = y0 * GRID + x0;

      out[y * GRID + x] =
        src[idx] * (1 - fx) * (1 - fy) +
        src[idx + 1] * fx * (1 - fy) +
        src[idx + GRID] * (1 - fx) * fy +
        src[idx + GRID + 1] * fx * fy;
    }
  }
  return out;
}

function extractContours(bin) {
  const pts = [];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const idx = y * GRID + x;
      if (!bin[idx]) continue;
      if (
        x === 0 ||
        y === 0 ||
        x === GRID - 1 ||
        y === GRID - 1 ||
        !bin[idx - 1] ||
        !bin[idx + 1] ||
        !bin[idx - GRID] ||
        !bin[idx + GRID]
      ) {
        pts.push(idx);
      }
    }
  }
  return new Int32Array(pts);
}

function computeChamferDT(contourIndices) {
  const dt = new Float32Array(GRID_N);
  dt.fill(999);
  for (let i = 0; i < contourIndices.length; i++) {
    dt[contourIndices[i]] = 0;
  }

  const DIAG = 1.4142;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const idx = y * GRID + x;
      let v = dt[idx];
      if (x > 0) v = Math.min(v, dt[idx - 1] + 1);
      if (y > 0) v = Math.min(v, dt[idx - GRID] + 1);
      if (x > 0 && y > 0) v = Math.min(v, dt[idx - GRID - 1] + DIAG);
      if (x + 1 < GRID && y > 0) v = Math.min(v, dt[idx - GRID + 1] + DIAG);
      dt[idx] = v;
    }
  }
  for (let y = GRID - 1; y >= 0; y--) {
    for (let x = GRID - 1; x >= 0; x--) {
      const idx = y * GRID + x;
      let v = dt[idx];
      if (x + 1 < GRID) v = Math.min(v, dt[idx + 1] + 1);
      if (y + 1 < GRID) v = Math.min(v, dt[idx + GRID] + 1);
      if (x + 1 < GRID && y + 1 < GRID) v = Math.min(v, dt[idx + GRID + 1] + DIAG);
      if (x > 0 && y + 1 < GRID) v = Math.min(v, dt[idx + GRID - 1] + DIAG);
      dt[idx] = v;
    }
  }
  return dt;
}

function trimmedMeanChamfer(dt, queryIndices) {
  if (queryIndices.length === 0) return 20;
  const dists = new Float32Array(queryIndices.length);
  for (let i = 0; i < queryIndices.length; i++) {
    dists[i] = dt[queryIndices[i]];
  }
  dists.sort();
  const keep = Math.max(1, Math.floor(dists.length * 0.88));
  let sum = 0;
  for (let i = 0; i < keep; i++) sum += dists[i];
  return sum / keep;
}

function computeHuMoments(mask) {
  let m00 = 0;
  let m10 = 0;
  let m01 = 0;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (mask[y * GRID + x]) {
        m00++;
        m10 += x;
        m01 += y;
      }
    }
  }
  if (m00 < 1) return new Float64Array(4);
  const cx = m10 / m00;
  const cy = m01 / m00;

  let mu20 = 0, mu02 = 0, mu11 = 0;
  let mu30 = 0, mu03 = 0, mu21 = 0, mu12 = 0;

  for (let y = 0; y < GRID; y++) {
    const dy = y - cy;
    for (let x = 0; x < GRID; x++) {
      if (!mask[y * GRID + x]) continue;
      const dx = x - cx;
      const dx2 = dx * dx;
      const dy2 = dy * dy;
      mu20 += dx2;
      mu02 += dy2;
      mu11 += dx * dy;
      mu30 += dx2 * dx;
      mu03 += dy2 * dy;
      mu21 += dx2 * dy;
      mu12 += dx * dy2;
    }
  }

  const n20 = mu20 / (m00 * m00);
  const n02 = mu02 / (m00 * m00);
  const n11 = mu11 / (m00 * m00);
  const n25 = Math.pow(m00, 2.5);
  const n30 = mu30 / n25;
  const n03 = mu03 / n25;
  const n21 = mu21 / n25;
  const n12 = mu12 / n25;

  const t1 = n30 + n12;
  const t2 = n21 + n03;
  const t3 = n30 - 3 * n12;
  const t4 = 3 * n21 - n03;

  const raw = [
    n20 + n02,
    (n20 - n02) * (n20 - n02) + 4 * n11 * n11,
    t3 * t3 + t4 * t4,
    t1 * t1 + t2 * t2,
  ];

  const out = new Float64Array(4);
  for (let i = 0; i < 4; i++) {
    const val = raw[i];
    out[i] = val === 0 ? 0 : -Math.sign(val) * Math.log10(Math.abs(val) + 1e-12);
  }
  return out;
}

function compareHuMoments(a, b) {
  let diff = 0;
  for (let i = 0; i < 4; i++) {
    diff += Math.abs(a[i] - b[i]) / (Math.abs(a[i]) + Math.abs(b[i]) + 1);
  }
  return Math.max(0, Math.min(1, 1 - (diff / 4) * 2.1));
}

/**
 * Zero-Mean Normalized Polar Radial Contour Signature (48 rays).
 */
function computePolarSignature(mask) {
  let m00 = 0;
  let mx = 0;
  let my = 0;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (mask[y * GRID + x]) {
        m00++;
        mx += x;
        my += y;
      }
    }
  }
  const sig = new Float32Array(NUM_RAYS);
  if (m00 === 0) return sig;
  const cx = mx / m00;
  const cy = my / m00;

  let sum = 0;
  for (let k = 0; k < NUM_RAYS; k++) {
    const ang = (k * 2 * Math.PI) / NUM_RAYS;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    let maxR = 0;
    for (let step = 1; step <= GRID; step += 0.5) {
      const px = Math.round(cx + cosA * step);
      const py = Math.round(cy + sinA * step);
      if (px < 0 || py < 0 || px >= GRID || py >= GRID) break;
      if (mask[py * GRID + px]) maxR = step;
    }
    sig[k] = maxR;
    sum += maxR;
  }

  const mean = sum / NUM_RAYS;
  let varSum = 0;
  for (let k = 0; k < NUM_RAYS; k++) {
    const d = sig[k] - mean;
    sig[k] = d;
    varSum += d * d;
  }
  const norm = Math.sqrt(varSum) || 1;
  for (let k = 0; k < NUM_RAYS; k++) sig[k] /= norm;
  return sig;
}

function comparePolarSignatures(a, b) {
  let best = 0;
  for (const rev of [false, true]) {
    const penalty = rev ? 0.94 : 1.0;
    for (let shift = 0; shift < NUM_RAYS; shift++) {
      let dot = 0;
      for (let i = 0; i < NUM_RAYS; i++) {
        const j = rev ? NUM_RAYS - 1 - ((i + shift) % NUM_RAYS) : (i + shift) % NUM_RAYS;
        dot += a[i] * b[j];
      }
      const score = dot * penalty;
      if (score > best) best = score;
    }
  }
  return Math.max(0, Math.min(1, best));
}

function computeEulerHoles(mask) {
  const visited = new Uint8Array(GRID_N);
  const queue = new Int32Array(GRID_N);
  let holes = 0;

  for (let y = 1; y < GRID - 1; y++) {
    for (let x = 1; x < GRID - 1; x++) {
      const start = y * GRID + x;
      if (mask[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      let touchesBorder = false;
      let area = 0;
      queue[tail++] = start;
      visited[start] = 1;

      while (head < tail) {
        const cur = queue[head++];
        area++;
        const cx = cur % GRID;
        const cy = (cur - cx) / GRID;
        if (cx === 0 || cy === 0 || cx === GRID - 1 || cy === GRID - 1) {
          touchesBorder = true;
        }
        if (cx > 0 && !visited[cur - 1] && !mask[cur - 1]) {
          visited[cur - 1] = 1;
          queue[tail++] = cur - 1;
        }
        if (cx + 1 < GRID && !visited[cur + 1] && !mask[cur + 1]) {
          visited[cur + 1] = 1;
          queue[tail++] = cur + 1;
        }
        if (cy > 0 && !visited[cur - GRID] && !mask[cur - GRID]) {
          visited[cur - GRID] = 1;
          queue[tail++] = cur - GRID;
        }
        if (cy + 1 < GRID && !visited[cur + GRID] && !mask[cur + GRID]) {
          visited[cur + GRID] = 1;
          queue[tail++] = cur + GRID;
        }
      }
      if (!touchesBorder && area >= 10) holes++;
    }
  }
  return holes;
}

function computeTopologySignature(mask, contourLen) {
  let area = 0;
  let mx = 0;
  let my = 0;
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (mask[y * GRID + x]) {
        area++;
        mx += x;
        my += y;
      }
    }
  }
  if (area < 5) {
    return { holes: 0, circularity: 0, fillRatio: 0, aspectRatio: 1 };
  }
  const cx = mx / area;
  const cy = my / area;
  let mu20 = 0, mu02 = 0, mu11 = 0, maxR2 = 1;
  for (let y = 0; y < GRID; y++) {
    const dy = y - cy;
    for (let x = 0; x < GRID; x++) {
      if (!mask[y * GRID + x]) continue;
      const dx = x - cx;
      const r2 = dx * dx + dy * dy;
      if (r2 > maxR2) maxR2 = r2;
      mu20 += dx * dx;
      mu02 += dy * dy;
      mu11 += dx * dy;
    }
  }
  const holes = computeEulerHoles(mask);
  const perim = Math.max(1, contourLen);
  const circularity = Math.min(1, (4 * Math.PI * area) / (perim * perim));
  const fillRatio = Math.min(1, area / (Math.PI * maxR2));
  const tr = mu20 + mu02;
  const disc = Math.sqrt(Math.max(0, (mu20 - mu02) * (mu20 - mu02) + 4 * mu11 * mu11));
  const l1 = Math.max(1e-6, (tr + disc) / 2);
  const l2 = Math.max(1e-6, (tr - disc) / 2);
  const aspectRatio = Math.min(1, Math.sqrt(l2 / l1));
  return { holes, circularity, fillRatio, aspectRatio };
}

function compareTopologySignatures(a, b) {
  const holeExact = a.holes === b.holes;
  const holeScore = holeExact
    ? 1.0
    : a.holes > 0 && b.holes > 0 && Math.abs(a.holes - b.holes) === 1
      ? 0.35
      : 0.0;
  const circScore = Math.max(0, 1 - Math.abs(a.circularity - b.circularity) / 0.35);
  const fillScore = Math.max(0, 1 - Math.abs(a.fillRatio - b.fillRatio) / 0.35);
  const aspectScore = Math.max(0, 1 - Math.abs(a.aspectRatio - b.aspectRatio) / 0.35);
  const score = 0.42 * holeScore + 0.22 * circScore + 0.18 * fillScore + 0.18 * aspectScore;
  return { score, holeExact };
}

function computeZeroShiftIoUDice(tplSoft, tplArea, candGrid, candArea) {
  let inter = 0;
  let union = 0;
  for (let i = 0; i < GRID_N; i++) {
    const tv = tplSoft[i];
    const cv = candGrid[i];
    inter += tv < cv ? tv : cv;
    union += tv > cv ? tv : cv;
  }
  const iou = union === 0 ? 0 : inter / union;
  const dice = (2 * inter) / (tplArea + candArea);
  return 0.5 * iou + 0.5 * dice;
}

function computeShiftTolerantIoUDice(tplSoft, tplArea, candGrid, candArea) {
  let bestScore = 0;
  for (const dy of [-1, 0, 1]) {
    for (const dx of [-1, 0, 1]) {
      let inter = 0;
      let union = 0;
      for (let y = 0; y < GRID; y++) {
        const cy = y + dy;
        for (let x = 0; x < GRID; x++) {
          const cx = x + dx;
          const tv = tplSoft[y * GRID + x];
          const cv = cx >= 0 && cy >= 0 && cx < GRID && cy < GRID ? candGrid[cy * GRID + cx] : 0;
          inter += tv < cv ? tv : cv;
          union += tv > cv ? tv : cv;
        }
      }
      const iou = union === 0 ? 0 : inter / union;
      const dice = (2 * inter) / (tplArea + candArea);
      const combo = 0.5 * iou + 0.5 * dice;
      if (combo > bestScore) bestScore = combo;
    }
  }
  return bestScore;
}

function makeTemplate(targetGrid, deg, mirror) {
  const soft = rotateAndMirrorGrid(targetGrid, (deg * Math.PI) / 180, mirror);
  let tplArea = 0;
  const bin = new Uint8Array(GRID_N);
  for (let i = 0; i < GRID_N; i++) {
    tplArea += soft[i];
    bin[i] = soft[i] >= 0.45 ? 1 : 0;
  }
  const contour = extractContours(bin);
  const dt = computeChamferDT(contour);
  return { deg, mirror, soft, tplArea, contour, dt };
}

function solveShapePuzzle(targetImg, puzzleImg) {
  const targetGrid = extractTargetGrid(targetImg);
  if (!targetGrid) {
    return {
      passed: false,
      candidateCount: 0,
      reason: 'Target shape silhouette could not be segmented',
    };
  }

  const candidates = extractPuzzleStickerCandidates(puzzleImg);
  if (candidates.length < 2) {
    return {
      passed: false,
      candidateCount: candidates.length,
      reason: `Insufficient sticker candidates (${candidates.length} < 2)`,
    };
  }

  const targetHu = computeHuMoments(targetGrid);
  const targetPolar = computePolarSignature(targetGrid);
  const targetContour = extractContours(targetGrid);
  const targetTopo = computeTopologySignature(targetGrid, targetContour.length);

  // Coarse templates: 36 rotations (every 10°) + 12 mirror angles (every 30°)
  const coarseTemplates = [];
  const templateCache = new Map();
  const getTemplate = (deg, mirror) => {
    const normDeg = ((deg % 360) + 360) % 360;
    const key = (mirror ? 'M' : 'N') + normDeg.toFixed(1);
    let tpl = templateCache.get(key);
    if (!tpl) {
      tpl = makeTemplate(targetGrid, normDeg, mirror);
      templateCache.set(key, tpl);
    }
    return tpl;
  };

  for (let deg = 0; deg < 360; deg += 10) coarseTemplates.push(getTemplate(deg, false));
  for (let deg = 0; deg < 360; deg += 30) coarseTemplates.push(getTemplate(deg, true));

  const scored = candidates.map((cand) => {
    let candArea = 0;
    for (let i = 0; i < GRID_N; i++) candArea += cand.grid[i];

    const candContour = extractContours(cand.grid);
    const candDt = computeChamferDT(candContour);
    const candHu = computeHuMoments(cand.grid);
    const candPolar = computePolarSignature(cand.grid);
    const candTopo = computeTopologySignature(cand.grid, candContour.length);

    const huScore = compareHuMoments(targetHu, candHu);
    const polarScore = comparePolarSignatures(targetPolar, candPolar);
    const huPolarScore = 0.35 * huScore + 0.65 * polarScore;
    const { score: topologyScore, holeExact } = compareTopologySignatures(targetTopo, candTopo);
    const eulerMatch = holeExact && topologyScore >= 0.55;

    // Stage 1: Coarse fast scan over 48 coarse poses at (0,0) center shift
    const coarseScores = [];
    for (let tIdx = 0; tIdx < coarseTemplates.length; tIdx++) {
      const tpl = coarseTemplates[tIdx];
      const quickIou = computeZeroShiftIoUDice(tpl.soft, tpl.tplArea, cand.grid, candArea);
      const dFwd = trimmedMeanChamfer(candDt, tpl.contour);
      const dBwd = trimmedMeanChamfer(tpl.dt, candContour);
      const chamfer = Math.exp(-((dFwd + dBwd) * 0.5) / 2.4);
      const s = 0.52 * quickIou + 0.48 * chamfer - (tpl.mirror ? 0.025 : 0);
      coarseScores.push({ tpl, s });
    }
    coarseScores.sort((a, b) => b.s - a.s);

    // Stage 2: Fine +-5 deg & +-2.5 deg + 9-shift refinement on top 4 coarse poses
    const fineSet = new Map();
    for (let k = 0; k < Math.min(4, coarseScores.length); k++) {
      const base = coarseScores[k].tpl;
      for (const off of [-5, -2.5, 0, 2.5, 5]) {
        const tpl = getTemplate(base.deg + off, base.mirror);
        fineSet.set((tpl.mirror ? 'M' : 'N') + tpl.deg.toFixed(1), tpl);
      }
    }

    let bestIouDice = 0;
    let bestChamfer = 0;
    let bestAngleCombined = 0;
    let bestIsMirrored = false;

    for (const tpl of fineSet.values()) {
      const iouDice = computeShiftTolerantIoUDice(tpl.soft, tpl.tplArea, cand.grid, candArea);
      const dFwd = trimmedMeanChamfer(candDt, tpl.contour);
      const dBwd = trimmedMeanChamfer(tpl.dt, candContour);
      const chamfer = Math.exp(-((dFwd + dBwd) * 0.5) / 2.4);
      const pairScore = 0.52 * iouDice + 0.48 * chamfer - (tpl.mirror ? 0.025 : 0);

      if (pairScore > bestAngleCombined) {
        bestAngleCombined = pairScore;
        bestIouDice = iouDice;
        bestChamfer = chamfer;
        bestIsMirrored = tpl.mirror;
      }
    }

    const techAgreement =
      (bestIouDice >= 0.48 ? 1 : 0) +
      (bestChamfer >= 0.46 ? 1 : 0) +
      (huPolarScore >= 0.45 ? 1 : 0) +
      (eulerMatch ? 1 : 0);

    const confidence =
      0.38 * bestIouDice +
      0.32 * bestChamfer +
      0.18 * huPolarScore +
      0.12 * topologyScore -
      (bestIsMirrored ? 0.02 : 0);

    return {
      cx: cand.cx,
      cy: cand.cy,
      normX: cand.normX,
      normY: cand.normY,
      bestIouDice: Number(bestIouDice.toFixed(4)),
      bestChamfer: Number(bestChamfer.toFixed(4)),
      huPolarScore: Number(huPolarScore.toFixed(4)),
      topologyScore: Number(topologyScore.toFixed(4)),
      eulerMatch,
      techAgreement,
      confidence: Number(Math.max(0, confidence).toFixed(4)),
      pairScore: bestAngleCombined,
    };
  });

  scored.sort((a, b) => b.confidence - a.confidence);
  const best = scored[0];
  const second = scored[1];
  const margin = second ? Number((best.confidence - second.confidence).toFixed(4)) : 0;

  const passed =
    candidates.length >= 2 &&
    best.bestIouDice >= 0.54 &&
    best.bestChamfer >= 0.55 &&
    best.huPolarScore >= 0.55 &&
    best.confidence >= 0.66 &&
    best.techAgreement >= 3 &&
    margin >= 0.065;

  return {
    passed,
    candidateCount: candidates.length,
    best,
    secondConfidence: second ? second.confidence : 0,
    margin,
    reason: passed
      ? `Consensus ${best.techAgreement}/4 · conf=${best.confidence} · IoU=${best.bestIouDice} · Chamfer=${best.bestChamfer} · margin=${margin}`
      : `Strict gate rejected (cands=${candidates.length}, votes=${best.techAgreement}/4, IoU=${best.bestIouDice}, Chamfer=${best.bestChamfer}, huPol=${best.huPolarScore}, conf=${best.confidence}, margin=${margin})`,
  };
}

if (parentPort) {
  parentPort.on('message', (msg) => {
    try {
      const result = solveShapePuzzle(msg.targetImg, msg.puzzleImg);
      parentPort.postMessage({ id: msg.id, ok: true, result });
    } catch (err) {
      parentPort.postMessage({
        id: msg.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
}

module.exports = {
  solveShapePuzzle,
};
