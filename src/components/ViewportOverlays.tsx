import React from 'react';
import {
  AlertTriangle,
  Clock,
  ExternalLink,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { BrowserRuntimeSnapshot, TaskSite } from '../../shared/types.ts';

/* ============================================================================
 * 1. CIRCULAR COUNTDOWN TIMER RING (38px Split / 48px Fullscreen)
 * ============================================================================ */
interface CircularTimerRingProps {
  remainingSec: number;
  totalSec?: number;
  size?: 38 | 48;
  label?: string | null;
}

export const CircularTimerRing: React.FC<CircularTimerRingProps> = ({
  remainingSec,
  totalSec = 30,
  size = 38,
  label,
}) => {
  if (remainingSec <= 0) return null;
  const maxVal = Math.max(remainingSec, totalSec, 1);
  const progress = Math.max(0, Math.min(1, remainingSec / maxVal));
  const strokeWidth = size === 48 ? 3.5 : 3;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <div
      className="pointer-events-none flex flex-col items-center gap-0.5 select-none"
      title={label ? `${label}: ${remainingSec}s` : `${remainingSec}s remaining`}
    >
      <div
        className="relative rounded-full bg-[#0B101C]/92 border border-[#00F5B8]/40 shadow-[0_0_16px_rgba(0,245,184,0.32)] flex items-center justify-center backdrop-blur-md"
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="rgba(34, 45, 69, 0.85)"
            strokeWidth={strokeWidth}
            fill="none"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#00F5B8"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{
              filter: 'drop-shadow(0 0 4px rgba(0, 245, 184, 0.75))',
              transition: 'stroke-dashoffset 0.35s linear',
            }}
          />
        </svg>
        <span
          className={`absolute font-mono font-extrabold text-[#F8FAFC] tabular-nums ${
            size === 48 ? 'text-[11px]' : 'text-[9.5px]'
          }`}
        >
          {remainingSec}s
        </span>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. IN-VIEWPORT OVERLAYS (Verification Banner, Follow Limit & Cooldown HUDs,
 *    Floating Tab 2 Card Header, Shape Captcha Telemetry Pill)
 * ============================================================================ */
interface ViewportOverlaysProps {
  runtime: BrowserRuntimeSnapshot;
  site: TaskSite;
  showingWorkerTab: boolean;
  fullscreen?: boolean;
  onResumeLogin: () => void;
  onSwitchToTab1?: () => void;
  onSwitchToTab2?: () => void;
  onCloseWorkerTab?: () => void;
}

export const ViewportOverlays: React.FC<ViewportOverlaysProps> = ({
  runtime,
  showingWorkerTab,
  fullscreen = false,
  onResumeLogin,
  onSwitchToTab1,
  onSwitchToTab2,
  onCloseWorkerTab,
}) => {
  const liveCountdownSec =
    runtime.countdownSeconds > 0
      ? runtime.countdownSeconds
      : runtime.workerTab.videoTimerRemainingSec > 0
        ? runtime.workerTab.videoTimerRemainingSec
        : runtime.surfing?.remainingSec || 0;

  const totalTimerSec =
    runtime.workerTab.videoTimerTotalSec > 0
      ? runtime.workerTab.videoTimerTotalSec
      : runtime.surfing?.declaredTaskSec && runtime.surfing.declaredTaskSec > 0
        ? runtime.surfing.declaredTaskSec
        : Math.max(30, liveCountdownSec);

  const isCooldownOrWait =
    runtime.state === 'COOLDOWN' || runtime.state === 'NO_TASK_WAIT';
  const isFollowRecheck = Boolean(
    runtime.countdownReason && /limit|cap|follow/i.test(runtime.countdownReason)
  );

  return (
    <>
      {/* Top-Center Follow Limit Recheck HUD Banner */}
      {isFollowRecheck && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 max-w-[92%] rounded-full bg-[#1A2338]/95 border border-[#F59E0B]/60 px-2.5 py-1 flex items-center gap-1.5 text-[10px] font-mono text-[#F59E0B] shadow-lg backdrop-blur-md">
          <Clock className="w-3 h-3 shrink-0 animate-spin" />
          <span className="truncate">
            Follow Limit Recheck · {runtime.countdownSeconds}s
          </span>
        </div>
      )}

      {/* Top-End Cooldown HUD Badge */}
      {isCooldownOrWait && !isFollowRecheck && (
        <div className="absolute top-2 right-2 z-30 rounded-lg bg-[#111828]/95 border border-[#F59E0B]/60 px-2 py-1 flex items-center gap-1 text-[9.5px] font-mono font-bold text-[#F59E0B] shadow-lg backdrop-blur-md">
          <Clock className="w-3 h-3 shrink-0" />
          <span>
            {runtime.state === 'NO_TASK_WAIT' ? 'NO TASKS' : 'COOLDOWN'}
            {liveCountdownSec > 0 ? ` · ${liveCountdownSec}s` : ''}
          </span>
        </div>
      )}

      {/* Verification Challenge / Login Required Banner */}
      {runtime.state === 'LOGIN_REQUIRED' && !showingWorkerTab && (
        <div className="absolute inset-x-2 top-2 z-30 rounded-xl bg-[#271807]/95 border border-[#F59E0B]/70 px-2.5 py-2 flex items-center justify-between gap-2 text-[10px] font-mono text-[#FBBF24] shadow-xl backdrop-blur-md">
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
            <span className="truncate">
              {runtime.currentStep || 'Verification / Sign-in Required'}
            </span>
          </span>
          <button
            type="button"
            onClick={onResumeLogin}
            className="px-2 py-1 rounded-lg bg-[#10D97B] hover:bg-[#5CF2A8] text-[#060911] font-bold shrink-0 cursor-pointer"
          >
            Resume
          </button>
        </div>
      )}

      {/* Non-English Task Language Warning Banner */}
      {runtime.lastWarning &&
        /english|non-english/i.test(runtime.lastWarning) &&
        runtime.state !== 'LOGIN_REQUIRED' &&
        !runtime.workerTab.isOpen && (
          <div className="absolute inset-x-2 top-2 z-30 rounded-xl bg-[#271807]/95 border border-[#F59E0B]/70 px-2.5 py-1.5 flex items-center gap-1.5 text-[9.5px] font-mono text-[#FBBF24] shadow-lg backdrop-blur-md pointer-events-none">
            <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
            <span className="truncate">{runtime.lastWarning}</span>
          </div>
        )}

      {/* Floating Social WebView Card (overlay_social_webview_card) Bar when Worker Tab is open */}
      {runtime.workerTab.isOpen && (
        <div className="absolute inset-x-2 top-2 z-30 rounded-xl bg-[#0B101C]/94 border border-[#38BDF8]/65 px-2.5 py-1.5 flex items-center justify-between gap-2 shadow-xl backdrop-blur-md">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[#00F5B8] animate-pulse shrink-0" />
            <span className="px-1.5 py-0.5 rounded bg-[#38BDF8]/20 text-[#38BDF8] font-mono text-[9px] font-bold shrink-0">
              TAB 2
            </span>
            <span className="text-[10px] font-semibold text-[#F8FAFC] truncate">
              {runtime.workerTab.title || runtime.workerTab.url}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {showingWorkerTab && onSwitchToTab1 && (
              <button
                type="button"
                onClick={onSwitchToTab1}
                className="px-1.5 py-0.5 rounded bg-[#1A2338] border border-[#222D45] text-[9px] font-mono text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer"
              >
                Tab 1
              </button>
            )}
            {!showingWorkerTab && onSwitchToTab2 && (
              <button
                type="button"
                onClick={onSwitchToTab2}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#38BDF8]/20 border border-[#38BDF8]/50 text-[9px] font-mono text-[#38BDF8] cursor-pointer"
              >
                <ExternalLink className="w-2.5 h-2.5" />
                Open
              </button>
            )}
            {onCloseWorkerTab && (
              <button
                type="button"
                onClick={onCloseWorkerTab}
                title="Close Tab 2 Worker"
                className="px-1.5 py-0.5 rounded bg-[#340E1A] border border-[#FF3B5C]/60 text-[9px] font-mono font-bold text-[#FF7A90] hover:bg-[#FF3B5C] hover:text-white cursor-pointer flex items-center gap-0.5"
              >
                <X className="w-2.5 h-2.5" />
                Close
              </button>
            )}
          </div>
        </div>
      )}

      {/* Circular Countdown Timer Ring anchored right-center edge */}
      {liveCountdownSec > 0 && (
        <div className="absolute right-2 top-1/2 -translate-y-1/2 z-30">
          <CircularTimerRing
            remainingSec={liveCountdownSec}
            totalSec={totalTimerSec}
            size={fullscreen ? 48 : 38}
            label={runtime.countdownReason}
          />
        </div>
      )}

      {/* Live 5-Tech Shape Captcha Pill at bottom */}
      {runtime.captcha?.active && !showingWorkerTab && (
        <div className="absolute inset-x-2 bottom-2 z-30 rounded-xl bg-[#050814]/95 border border-[#00E5FF]/60 px-2.5 py-1.5 text-[10px] font-mono text-[#E2E8F0] shadow-xl backdrop-blur-md pointer-events-none">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[#00E5FF] font-bold">
              <Sparkles className="w-3 h-3" />
              Shape Quiz {runtime.captcha.attempt}/{runtime.captcha.maxAttempts}
            </span>
            <span className="text-[#00F5B8] font-bold">
              {runtime.captcha.consensusVotes}/{runtime.captcha.totalVoters} ·{' '}
              {runtime.captcha.matchPercent}%
            </span>
          </div>
          <div className="text-[9.5px] text-[#94A3B8] truncate mt-0.5">
            {runtime.captcha.decision === 'NEW_PICTURE_ZERO_GUESS'
              ? 'Zero-Guess Gate -> Clicking "New picture"'
              : `Verified Tap (${runtime.captcha.tapX}, ${runtime.captcha.tapY}) · ${runtime.captcha.targetShapeLabel}`}
          </div>
        </div>
      )}
    </>
  );
};

/* ============================================================================
 * 3. INLINE FIND-IN-PAGE STRIP (for Fullscreen Mode)
 * ============================================================================ */
interface FindInPageStripProps {
  query: string;
  stats: { active: number; total: number } | null;
  onChangeQuery: (q: string) => void;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
}

export const FindInPageStrip: React.FC<FindInPageStripProps> = ({
  query,
  stats,
  onChangeQuery,
  onNext,
  onPrev,
  onClose,
}) => (
  <div className="px-3 py-1.5 bg-[#091124] border-b border-[#222D45] flex items-center gap-2 text-xs">
    <Search className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
    <input
      type="text"
      value={query}
      onChange={(e) => onChangeQuery(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (e.shiftKey) onPrev();
          else onNext();
        } else if (e.key === 'Escape') {
          onClose();
        }
      }}
      autoFocus
      placeholder="Find in page…"
      className="flex-1 bg-[#060911] border border-[#222D45] focus:border-[#38BDF8] rounded-lg px-2.5 py-1 text-xs text-[#F8FAFC] focus:outline-none"
    />
    <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums shrink-0 min-w-[36px] text-center">
      {stats ? `${stats.active}/${stats.total}` : query.trim() ? '0/0' : ''}
    </span>
    <button
      type="button"
      onClick={onPrev}
      disabled={!query.trim()}
      title="Previous match"
      className="px-2 py-1 rounded-lg bg-[#111828] border border-[#222D45] text-[#CBD5E1] hover:text-white disabled:opacity-35 cursor-pointer"
    >
      ▲
    </button>
    <button
      type="button"
      onClick={onNext}
      disabled={!query.trim()}
      title="Next match"
      className="px-2 py-1 rounded-lg bg-[#111828] border border-[#222D45] text-[#CBD5E1] hover:text-white disabled:opacity-35 cursor-pointer"
    >
      ▼
    </button>
    <button
      type="button"
      onClick={onClose}
      title="Close Find"
      className="p-1 rounded-lg text-[#94A3B8] hover:text-[#FF3B5C] cursor-pointer"
    >
      <X className="w-4 h-4" />
    </button>
  </div>
);

export { ShieldAlert };
