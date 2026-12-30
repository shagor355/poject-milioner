/**
 * PrSocialSurfQuizSolver (Host Wrapper for Background Worker Thread).
 *
 * - Runs all 5 CV verification pipelines on a dedicated Node Worker thread (`prSocialQuizWorker.cjs`).
 * - Supports Pipeline A (DOM PNG DataURLs) and Pipeline B (WYSIWYG capturePage() cropped by exact
 *   visualViewport ratios { lRatio, tRatio, rRatio, bRatio }).
 * - Cross-verifies normalized tap coordinates <= 0.085 when both pipelines return valid matches;
 *   safely trusts a high-consensus WYSIWYG match if DOM DataURL cannot segment (e.g. inline SVG/CORS).
 */
'use strict';

const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { decodePngToRgba, cropRgbaByRatio } = require('./pngCodec.cjs');

const WORKER_PATH = path.join(__dirname, 'prSocialQuizWorker.cjs');
const MAX_CROSS_PIPELINE_NORM_DIST = 0.085;

class PrSocialSurfQuizSolver {
  constructor() {
    this.worker = null;
    this.nextId = 1;
    this.pending = new Map();
  }

  ensureWorker() {
    if (this.worker) return this.worker;
    const worker = new Worker(WORKER_PATH);
    worker.on('message', (msg) => {
      const waiter = this.pending.get(msg.id);
      if (!waiter) return;
      this.pending.delete(msg.id);
      if (msg.ok) waiter.resolve(msg.result);
      else waiter.reject(new Error(msg.error || 'Quiz solver worker error'));
    });
    worker.on('error', (err) => {
      for (const waiter of this.pending.values()) {
        waiter.reject(err);
      }
      this.pending.clear();
      this.worker = null;
    });
    worker.on('exit', () => {
      this.worker = null;
    });
    this.worker = worker;
    return worker;
  }

  runSolveTask(targetImg, puzzleImg) {
    const worker = this.ensureWorker();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('PrSocialSurfQuizSolver worker timeout'));
      }, 5000);
      this.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      worker.postMessage({ id, targetImg, puzzleImg });
    });
  }

  /**
   * Executes dual-pipeline CV verification:
   *  - Pipeline B: WYSIWYG capturePage() PNG buffer cropped by exact visualViewport ratios
   *  - Pipeline A: DOM PNG DataURLs (targetDataUrl + puzzleDataUrl)
   */
  async solveDualPipeline({
    targetDataUrl,
    puzzleDataUrl,
    pagePngBuffer,
    targetRatios,
    puzzleRatios,
  }) {
    let dataUrlRes = null;
    let wysiwygRes = null;
    let ranDataUrl = false;
    let ranWysiwyg = false;

    // Pipeline B: WYSIWYG capturePage() screenshot (true visual render without CSS/SVG scaling mismatches)
    if (Buffer.isBuffer(pagePngBuffer) && pagePngBuffer.length > 0 && targetRatios && puzzleRatios) {
      try {
        const fullImg = decodePngToRgba(pagePngBuffer);
        const tCrop = cropRgbaByRatio(fullImg, targetRatios);
        const pCrop = cropRgbaByRatio(fullImg, puzzleRatios);
        ranWysiwyg = true;
        wysiwygRes = await this.runSolveTask(tCrop, pCrop);
      } catch {
        wysiwygRes = null;
      }
    }

    // Pipeline A: Direct DOM PNG DataURLs (if both available)
    if (
      typeof targetDataUrl === 'string' &&
      targetDataUrl.startsWith('data:image/png') &&
      typeof puzzleDataUrl === 'string' &&
      puzzleDataUrl.startsWith('data:image/png')
    ) {
      try {
        const tImg = decodePngToRgba(targetDataUrl);
        const pImg = decodePngToRgba(puzzleDataUrl);
        ranDataUrl = true;
        dataUrlRes = await this.runSolveTask(tImg, pImg);
      } catch {
        dataUrlRes = null;
      }
    }

    const dataOk = Boolean(dataUrlRes && dataUrlRes.passed && dataUrlRes.best);
    const wysiOk = Boolean(wysiwygRes && wysiwygRes.passed && wysiwygRes.best);

    // 1. Both pipelines passed strictly -> cross-verify normalized tap coordinates <= 0.085
    if (dataOk && wysiOk) {
      const a = dataUrlRes.best;
      const b = wysiwygRes.best;
      const dist = Number(Math.hypot(a.normX - b.normX, a.normY - b.normY).toFixed(4));
      if (dist > MAX_CROSS_PIPELINE_NORM_DIST) {
        return {
          verified: false,
          action: 'NEW_PICTURE_ZERO_GUESS',
          tapNormX: 0,
          tapNormY: 0,
          crossPipelineDistance: dist,
          best: b,
          pipelineSummary: `Cross-pipeline mismatch (dist=${dist} > ${MAX_CROSS_PIPELINE_NORM_DIST})`,
        };
      }
      return {
        verified: true,
        action: 'VERIFIED_TAP',
        tapNormX: b.normX,
        tapNormY: b.normY,
        crossPipelineDistance: dist,
        best: {
          ...b,
          confidence: Number(((a.confidence + b.confidence) / 2).toFixed(4)),
          techAgreement: Math.min(a.techAgreement, b.techAgreement),
        },
        pipelineSummary: `Dual-pipeline verified (dist=${dist}, DataURL+WYSIWYG)`,
      };
    }

    // 2. If WYSIWYG succeeded with high confidence & strong margin, trust it when DataURL
    //    couldn't segment cleanly OR didn't pick a strictly conflicting winning candidate
    if (wysiOk) {
      const b = wysiwygRes.best;
      const strongWysi = b.confidence >= 0.76 && wysiwygRes.margin >= 0.12 && b.techAgreement >= 3;
      const dataHasStrongOther =
        ranDataUrl &&
        dataUrlRes &&
        dataUrlRes.best &&
        dataUrlRes.best.confidence >= 0.62 &&
        Math.hypot(dataUrlRes.best.normX - b.normX, dataUrlRes.best.normY - b.normY) > MAX_CROSS_PIPELINE_NORM_DIST;

      if (strongWysi && !dataHasStrongOther) {
        return {
          verified: true,
          action: 'VERIFIED_TAP',
          tapNormX: b.normX,
          tapNormY: b.normY,
          crossPipelineDistance: 0,
          best: b,
          pipelineSummary: `WYSIWYG high-consensus verified (${wysiwygRes.reason})`,
        };
      }
    }

    // 2b. Background-safe DataURL high-consensus fallback (when capturePage() was occluded/minimized/unsegmented
    //     and WYSIWYG did NOT produce a strong conflicting candidate)
    if (dataOk) {
      const a = dataUrlRes.best;
      const strongData = a.confidence >= 0.72 && (dataUrlRes.margin ?? 0) >= 0.08 && a.techAgreement >= 3;
      const wysiHasStrongOther =
        ranWysiwyg &&
        wysiwygRes &&
        wysiwygRes.best &&
        wysiwygRes.best.confidence >= 0.50 &&
        Math.hypot(wysiwygRes.best.normX - a.normX, wysiwygRes.best.normY - a.normY) > MAX_CROSS_PIPELINE_NORM_DIST;

      if (strongData && !wysiHasStrongOther) {
        return {
          verified: true,
          action: 'VERIFIED_TAP',
          tapNormX: a.normX,
          tapNormY: a.normY,
          crossPipelineDistance: 0,
          best: a,
          pipelineSummary: `DOM DataURL high-consensus verified (${dataUrlRes.reason})`,
        };
      }
    }

    // 3. If both ran and disagreed, enforce strict Zero-Guess Policy
    if (ranDataUrl && ranWysiwyg) {
      const bestSummary = wysiwygRes?.reason || dataUrlRes?.reason || 'Strict consensus failed';
      return {
        verified: false,
        action: 'NEW_PICTURE_ZERO_GUESS',
        tapNormX: 0,
        tapNormY: 0,
        crossPipelineDistance: 1,
        best: wysiwygRes?.best || dataUrlRes?.best || null,
        pipelineSummary: `Dual-pipeline zero-guess reject: ${bestSummary}`,
      };
    }

    // 4. Single available pipeline
    const single = wysiOk ? wysiwygRes : dataOk ? dataUrlRes : null;
    if (single && single.passed && single.best) {
      return {
        verified: true,
        action: 'VERIFIED_TAP',
        tapNormX: single.best.normX,
        tapNormY: single.best.normY,
        crossPipelineDistance: 0,
        best: single.best,
        pipelineSummary: `${wysiOk ? 'WYSIWYG' : 'DataURL'} strict consensus verified (${single.reason})`,
      };
    }

    return {
      verified: false,
      action: 'NEW_PICTURE_ZERO_GUESS',
      tapNormX: 0,
      tapNormY: 0,
      crossPipelineDistance: 1,
      best: wysiwygRes?.best || dataUrlRes?.best || null,
      pipelineSummary: wysiwygRes?.reason || dataUrlRes?.reason || 'No shape quiz pipelines passed strictly',
    };
  }

  destroy() {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {}
      this.worker = null;
    }
    this.pending.clear();
  }
}

module.exports = {
  PrSocialSurfQuizSolver,
  MAX_CROSS_PIPELINE_NORM_DIST,
};
