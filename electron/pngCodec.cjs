/**
 * Pure Node.js Zero-Dependency PNG Decoder & RGBA Ratio Cropper (CommonJS).
 * Uses built-in `node:zlib` to decode 8-bit PNGs (Grayscale, RGB, Indexed PLTE+tRNS,
 * Gray+Alpha, RGBA) into RGBA Uint8ClampedArray for the on-device worker-thread CV solver.
 */
'use strict';

const zlib = require('node:zlib');

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decodes a PNG Buffer or data:image/png;base64,... string into { width, height, data }.
 */
function decodePngToRgba(input) {
  let buf;
  if (Buffer.isBuffer(input)) {
    buf = input;
  } else if (typeof input === 'string') {
    const commaIdx = input.indexOf(',');
    const b64 = commaIdx >= 0 ? input.slice(commaIdx + 1) : input;
    buf = Buffer.from(b64, 'base64');
  } else {
    throw new Error('Unsupported PNG input');
  }

  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('Invalid PNG signature');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let interlace = 0;
  let palette = null;
  let trns = null;
  const idatChunks = [];

  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buf.length) break;

    if (type === 'IHDR') {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
      interlace = buf[dataStart + 12];
    } else if (type === 'PLTE') {
      palette = buf.subarray(dataStart, dataEnd);
    } else if (type === 'tRNS') {
      trns = buf.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4; // skip CRC
  }

  if (!width || !height || idatChunks.length === 0) {
    throw new Error('Incomplete PNG chunks');
  }
  if (interlace !== 0) {
    throw new Error('Interlaced PNG is not supported');
  }
  if (bitDepth !== 8) {
    throw new Error(`Unsupported PNG bitDepth=${bitDepth}`);
  }

  let channels = 4;
  if (colorType === 0) channels = 1;
  else if (colorType === 2) channels = 3;
  else if (colorType === 3) channels = 1;
  else if (colorType === 4) channels = 2;
  else if (colorType === 6) channels = 4;
  else throw new Error(`Unsupported PNG colorType=${colorType}`);

  const compressed = Buffer.concat(idatChunks);
  const raw = zlib.inflateSync(compressed);
  const stride = width * channels;
  const unfiltered = new Uint8Array(height * stride);

  let inPos = 0;
  for (let y = 0; y < height; y++) {
    const filterType = raw[inPos++];
    const rowOut = y * stride;
    const prevOut = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const xByte = raw[inPos++] || 0;
      const a = x >= channels ? unfiltered[rowOut + x - channels] : 0;
      const b = y > 0 ? unfiltered[prevOut + x] : 0;
      const c = y > 0 && x >= channels ? unfiltered[prevOut + x - channels] : 0;

      let val = xByte;
      if (filterType === 1) val = (xByte + a) & 0xff;
      else if (filterType === 2) val = (xByte + b) & 0xff;
      else if (filterType === 3) val = (xByte + ((a + b) >> 1)) & 0xff;
      else if (filterType === 4) val = (xByte + paethPredictor(a, b, c)) & 0xff;

      unfiltered[rowOut + x] = val;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const outIdx = i * 4;
    if (colorType === 6) {
      const inIdx = i * 4;
      rgba[outIdx] = unfiltered[inIdx];
      rgba[outIdx + 1] = unfiltered[inIdx + 1];
      rgba[outIdx + 2] = unfiltered[inIdx + 2];
      rgba[outIdx + 3] = unfiltered[inIdx + 3];
    } else if (colorType === 2) {
      const inIdx = i * 3;
      rgba[outIdx] = unfiltered[inIdx];
      rgba[outIdx + 1] = unfiltered[inIdx + 1];
      rgba[outIdx + 2] = unfiltered[inIdx + 2];
      rgba[outIdx + 3] = 255;
    } else if (colorType === 0) {
      const g = unfiltered[i];
      rgba[outIdx] = g;
      rgba[outIdx + 1] = g;
      rgba[outIdx + 2] = g;
      rgba[outIdx + 3] = 255;
    } else if (colorType === 4) {
      const inIdx = i * 2;
      const g = unfiltered[inIdx];
      rgba[outIdx] = g;
      rgba[outIdx + 1] = g;
      rgba[outIdx + 2] = g;
      rgba[outIdx + 3] = unfiltered[inIdx + 1];
    } else if (colorType === 3 && palette) {
      const idx = unfiltered[i];
      const pIdx = idx * 3;
      rgba[outIdx] = palette[pIdx] ?? 0;
      rgba[outIdx + 1] = palette[pIdx + 1] ?? 0;
      rgba[outIdx + 2] = palette[pIdx + 2] ?? 0;
      rgba[outIdx + 3] = trns && idx < trns.length ? trns[idx] : 255;
    }
  }

  return { width, height, data: rgba };
}

/**
 * Crops an RGBA image buffer using normalized visualViewport ratios { lRatio, tRatio, rRatio, bRatio }.
 */
function cropRgbaByRatio(img, ratios) {
  const { width, height, data } = img;
  const x0 = Math.max(0, Math.min(width - 1, Math.floor((ratios.lRatio || 0) * width)));
  const y0 = Math.max(0, Math.min(height - 1, Math.floor((ratios.tRatio || 0) * height)));
  const x1 = Math.max(x0 + 1, Math.min(width, Math.ceil((ratios.rRatio || 1) * width)));
  const y1 = Math.max(y0 + 1, Math.min(height, Math.ceil((ratios.bRatio || 1) * height)));

  const outW = Math.max(1, x1 - x0);
  const outH = Math.max(1, y1 - y0);
  const outData = new Uint8ClampedArray(outW * outH * 4);

  for (let y = 0; y < outH; y++) {
    const srcStart = ((y0 + y) * width + x0) * 4;
    const dstStart = y * outW * 4;
    outData.set(data.subarray(srcStart, srcStart + outW * 4), dstStart);
  }

  return { width: outW, height: outH, data: outData };
}

module.exports = {
  decodePngToRgba,
  cropRgbaByRatio,
};
