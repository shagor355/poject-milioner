import React, { useState } from 'react';
import {
  BarChart3,
  Check,
  Gauge,
  Languages,
  Minus,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { SPEED_MODE_CONFIG } from '../../shared/platforms.ts';
import type {
  AutomationLogEntry,
  DashboardSummary,
  GlobalSettings,
  SpeedMode,
  SystemStats,
} from '../../shared/types.ts';

/* ============================================================================
 * 1. TASK SPEED MODE DIALOG (RAM-aware banner + Fast / 13 Version Fast / Slow)
 * ============================================================================ */
interface TaskSpeedModeDialogProps {
  settings: GlobalSettings;
  systemStats: SystemStats | null;
  onUpdateSettings: (patch: Partial<GlobalSettings>) => Promise<void>;
  onClose: () => void;
}

export const TaskSpeedModeDialog: React.FC<TaskSpeedModeDialogProps> = ({
  settings,
  systemStats,
  onUpdateSettings,
  onClose,
}) => {
  const [guideLang, setGuideLang] = useState<'EN' | 'BN'>('BN');
  const [saving, setSaving] = useState(false);

  const recommendedMode: SpeedMode =
    (systemStats?.ramTotalGb ?? 8) >= 12 ? 'FAST' : 'V13_FAST';

  const pickMode = async (mode: SpeedMode) => {
    setSaving(true);
    try {
      await onUpdateSettings({ speedMode: mode });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Task Speed Mode"
        className="w-full max-w-lg rounded-2xl bg-[#0B101C] border border-[#222D45] shadow-2xl overflow-hidden"
      >
        <div className="profile-header-neon px-5 py-4 border-b border-[#222D45] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Gauge className="w-5 h-5 text-[#38BDF8]" />
            <div>
              <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
                Task Speed Mode
              </h2>
              <p className="text-[11px] font-mono text-[#94A3B8]">
                RAM-adaptive automation scan &amp; settle cadence
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* RAM-Aware Recommendation Banner */}
          <div className="rounded-xl bg-[#091124] border border-[#00E5FF]/40 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-[#CBD5E1]">
              Detected{' '}
              <strong className="font-mono text-[#00E5FF]">
                {systemStats?.ramTotalGb ?? 8}GB RAM
              </strong>{' '}
              — Recommended:
            </span>
            <span className="px-2 py-0.5 rounded bg-[#0A2E20] border border-[#10D97B]/60 font-mono text-[11px] font-bold text-[#5CF2A8]">
              {SPEED_MODE_CONFIG[recommendedMode].label}
            </span>
          </div>

          {/* 3 Speed Cards */}
          <div className="space-y-2.5">
            {(['FAST', 'V13_FAST', 'SLOW'] as SpeedMode[]).map((mode) => {
              const meta = SPEED_MODE_CONFIG[mode];
              const active = settings.speedMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  disabled={saving}
                  onClick={() => void pickMode(mode)}
                  className={`w-full p-3.5 rounded-xl border text-left transition-all flex items-center justify-between gap-3 cursor-pointer ${
                    active
                      ? 'bg-[#091124] border-[#00E5FF] shadow-[0_0_16px_rgba(0,229,255,0.16)]'
                      : 'bg-[#111828] border-[#222D45] hover:border-[#38BDF8]/60'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#F8FAFC]">{meta.label}</span>
                      <span className="font-mono text-[10.5px] text-[#38BDF8]">
                        {meta.scanMs}ms / {meta.settleMs}ms
                      </span>
                    </div>
                    <p className="text-[11px] text-[#94A3B8] mt-1">{meta.description}</p>
                  </div>
                  {active && (
                    <span className="w-6 h-6 rounded-full bg-[#00E5FF] text-[#060911] flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Quick Guide EN / BN */}
          <div className="rounded-xl bg-[#111828] border border-[#192236] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#F59E0B]">Quick Guide</span>
              <button
                type="button"
                onClick={() => setGuideLang((l) => (l === 'BN' ? 'EN' : 'BN'))}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#060911] border border-[#222D45] text-[10px] font-mono text-[#38BDF8] cursor-pointer"
              >
                <Languages className="w-3 h-3" />
                {guideLang === 'BN' ? 'English' : 'বাংলা'}
              </button>
            </div>
            <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
              {guideLang === 'BN'
                ? 'Fast মোড সর্বোচ্চ গতিতে টাস্ক স্ক্যান করে। আপনার পিসিতে অনেকগুলো প্রোফাইল একসাথে চালালে 13 Version Fast ব্যবহার করুন যাতে ব্যাকগ্রাউন্ড ট্যাব অটো-ট্রিম হয়ে র‍্যাম বাঁচে।'
                : 'Fast scans tasks at maximum speed. Use 13 Version Fast when running many profiles simultaneously to automatically trim background tabs and save RAM.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. HUMAN MODE DIALOG (Toggle + EN/BN Quick Guide)
 * ============================================================================ */
interface HumanModeDialogProps {
  settings: GlobalSettings;
  onUpdateSettings: (patch: Partial<GlobalSettings>) => Promise<void>;
  onClose: () => void;
}

export const HumanModeDialog: React.FC<HumanModeDialogProps> = ({
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const [guideLang, setGuideLang] = useState<'EN' | 'BN'>('BN');
  const [saving, setSaving] = useState(false);

  const toggleHuman = async () => {
    setSaving(true);
    try {
      await onUpdateSettings({ humanMode: !settings.humanMode });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Human Mode"
        className="w-full max-w-md rounded-2xl bg-[#0B101C] border border-[#222D45] shadow-2xl overflow-hidden"
      >
        <div className="profile-header-neon px-5 py-4 border-b border-[#222D45] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-[#F59E0B]" />
            <div>
              <h2 className="font-display text-sm font-bold text-[#F8FAFC]">Human Mode</h2>
              <p className="text-[11px] font-mono text-[#94A3B8]">
                Natural pauses, smooth scroll &amp; touch jitter
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div
            className={`rounded-xl p-4 border flex items-center justify-between gap-3 ${
              settings.humanMode ? 'lock-surface-green' : 'bg-[#111828] border-[#222D45]'
            }`}
          >
            <div>
              <div className="text-xs font-bold text-[#F8FAFC]">
                Human Behavior Simulation
              </div>
              <div className="text-[11px] text-[#94A3B8] mt-0.5">
                {settings.humanMode
                  ? 'Active — randomized organic delays enabled'
                  : 'Disabled — fixed direct cadence'}
              </div>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void toggleHuman()}
              className={`px-4 py-1.5 rounded-xl text-xs font-mono font-bold border cursor-pointer ${
                settings.humanMode
                  ? 'bg-[#10D97B] border-[#5CF2A8] text-[#060911]'
                  : 'bg-[#1A2338] border-[#222D45] text-[#CBD5E1]'
              }`}
            >
              {settings.humanMode ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="rounded-xl bg-[#111828] border border-[#192236] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#F59E0B]">Quick Guide</span>
              <button
                type="button"
                onClick={() => setGuideLang((l) => (l === 'BN' ? 'EN' : 'BN'))}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#060911] border border-[#222D45] text-[10px] font-mono text-[#38BDF8] cursor-pointer"
              >
                <Languages className="w-3 h-3" />
                {guideLang === 'BN' ? 'English' : 'বাংলা'}
              </button>
            </div>
            <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
              {guideLang === 'BN'
                ? 'Human Mode চালু থাকলে প্রতিটি ক্লিক, স্ক্রল এবং পেজ লোডের মাঝে স্বাভাবিক মানুষের মতো র‍্যান্ডম বিরতি ও সূক্ষ্ম টাচ ভেরিয়েশন ব্যবহার হয়, যা অ্যাকাউন্ট সেফটি বাড়ায়।'
                : 'When enabled, Human Mode introduces realistic randomized pauses, smooth scrolling, and subtle coordinate jitter to protect social accounts from bot detection.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. FOLLOW LIMIT SET DIALOG (Master ON/OFF + Steppers for IG & TikTok)
 * ============================================================================ */
interface FollowLimitSetDialogProps {
  settings: GlobalSettings;
  onUpdateSettings: (patch: Partial<GlobalSettings>) => Promise<void>;
  onResetSessionStats: () => Promise<void>;
  onClose: () => void;
}

export const FollowLimitSetDialog: React.FC<FollowLimitSetDialogProps> = ({
  settings,
  onUpdateSettings,
  onResetSessionStats,
  onClose,
}) => {
  const [enabled, setEnabled] = useState(settings.followLimitsEnabled);
  const [igHourly, setIgHourly] = useState(settings.igHourlyLimit ?? 15);
  const [igDaily, setIgDaily] = useState(settings.igDailyLimit ?? 100);
  const [ttHourly, setTtHourly] = useState(settings.ttHourlyLimit ?? 20);
  const [ttDaily, setTtDaily] = useState(settings.ttDailyLimit ?? 120);
  const [guideLang, setGuideLang] = useState<'EN' | 'BN'>('BN');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onUpdateSettings({
        followLimitsEnabled: enabled,
        igHourlyLimit: igHourly,
        igDailyLimit: igDaily,
        ttHourlyLimit: ttHourly,
        ttDailyLimit: ttDaily,
        hourlyLimit: Math.max(igHourly, ttHourly),
        dailyLimit: Math.max(igDaily, ttDaily),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const StepperRow = ({
    label,
    value,
    step,
    min,
    max,
    onChange,
  }: {
    label: string;
    value: number;
    step: number;
    min: number;
    max: number;
    onChange: (n: number) => void;
  }) => (
    <div className="rounded-xl bg-[#111828] border border-[#222D45] px-3 py-2.5 flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-[#F8FAFC]">{label}</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={!enabled}
          onClick={() => onChange(Math.max(min, value - step))}
          className="w-7 h-7 rounded-lg bg-[#060911] border border-[#222D45] text-[#CBD5E1] hover:border-[#38BDF8] flex items-center justify-center disabled:opacity-35 cursor-pointer"
        >
          <Minus className="w-3 h-3" />
        </button>
        <span className="w-12 text-center font-mono text-xs font-bold text-[#00E5FF] tabular-nums">
          {value}
        </span>
        <button
          type="button"
          disabled={!enabled}
          onClick={() => onChange(Math.min(max, value + step))}
          className="w-7 h-7 rounded-lg bg-[#060911] border border-[#222D45] text-[#CBD5E1] hover:border-[#38BDF8] flex items-center justify-center disabled:opacity-35 cursor-pointer"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Follow Limit Set"
        className="w-full max-w-lg max-h-[92vh] rounded-2xl bg-[#0B101C] border border-[#222D45] shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="profile-header-neon px-5 py-4 border-b border-[#222D45] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#10B981]" />
            <div>
              <h2 className="font-display text-sm font-bold text-[#F8FAFC]">Follow Limit Set</h2>
              <p className="text-[11px] font-mono text-[#94A3B8]">
                Per-profile hourly &amp; daily safety caps
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {/* Task Limit ON / OFF Card */}
          <div
            className={`rounded-xl p-3.5 border flex items-center justify-between gap-3 ${
              enabled
                ? 'bg-[#271807] border-[#F59E0B]/60'
                : 'lock-surface-green'
            }`}
          >
            <div>
              <div className="text-xs font-bold text-[#F8FAFC]">
                {enabled ? 'Task Limits Active' : 'Task Limit OFF (Unlimited)'}
              </div>
              <div className="text-[11px] text-[#94A3B8]">
                {enabled
                  ? 'Profiles pause automatically once hourly/daily caps are reached.'
                  : 'Default Unlimited mode — no hourly or daily caps enforced.'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEnabled((v) => !v)}
              className={`px-3.5 py-1.5 rounded-xl font-mono text-xs font-bold border cursor-pointer shrink-0 ${
                enabled
                  ? 'bg-[#F59E0B] border-[#FBBF24] text-[#060911]'
                  : 'bg-[#10D97B] border-[#5CF2A8] text-[#060911]'
              }`}
            >
              {enabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="space-y-2">
            <StepperRow
              label="Instagram Hourly Limit"
              value={igHourly}
              step={1}
              min={1}
              max={200}
              onChange={setIgHourly}
            />
            <StepperRow
              label="Instagram Daily Limit"
              value={igDaily}
              step={5}
              min={5}
              max={2000}
              onChange={setIgDaily}
            />
            <StepperRow
              label="TikTok Hourly Limit"
              value={ttHourly}
              step={1}
              min={1}
              max={200}
              onChange={setTtHourly}
            />
            <StepperRow
              label="TikTok Daily Limit"
              value={ttDaily}
              step={5}
              min={5}
              max={2000}
              onChange={setTtDaily}
            />
          </div>

          <div className="rounded-xl bg-[#111828] border border-[#192236] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#F59E0B]">Quick Guide</span>
              <button
                type="button"
                onClick={() => setGuideLang((l) => (l === 'BN' ? 'EN' : 'BN'))}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#060911] border border-[#222D45] text-[10px] font-mono text-[#38BDF8] cursor-pointer"
              >
                <Languages className="w-3 h-3" />
                {guideLang === 'BN' ? 'English' : 'বাংলা'}
              </button>
            </div>
            <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
              {guideLang === 'BN'
                ? 'নতুন বা ওয়ার্ম-আপ অ্যাকাউন্টের জন্য Task Limit ON করে Hourly 15 এবং Daily 100 রাখুন। আনলিমিটেড টাস্কের জন্য OFF রাখুন।'
                : 'Enable Task Limits to enforce per-hour and per-day caps on Instagram & TikTok actions to safeguard new accounts. Leave OFF for unlimited execution.'}
            </p>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[#091124] border-t border-[#222D45] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void onResetSessionStats()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#111828] border border-[#222D45] text-[#F59E0B] hover:border-[#F59E0B] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Count
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-[#94A3B8] bg-[#111828] border border-[#222D45] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-5 py-2 rounded-xl text-xs font-extrabold text-[#060911] bg-gradient-to-r from-[#00F5B8] to-[#38BDF8] hover:brightness-110 cursor-pointer"
            >
              Save Limits
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. TASKS & FOLLOW LIMITS STATS SHEET (KPI Cards + Progress Bars + Activity Log)
 * ============================================================================ */
interface TasksAndStatsSheetProps {
  summary: DashboardSummary | null;
  settings: GlobalSettings;
  logs: AutomationLogEntry[];
  onEditLimits: () => void;
  onClearLogs: () => Promise<void>;
  onClose: () => void;
}

export const TasksAndStatsSheet: React.FC<TasksAndStatsSheetProps> = ({
  summary,
  settings,
  logs,
  onEditLimits,
  onClearLogs,
  onClose,
}) => {
  const sessionTotal = summary?.sessionCompletedTotal ?? 0;
  const allTimeTotal = summary?.allTimeCompletedTotal ?? 0;
  const igHourlyVal = Math.min(sessionTotal, settings.igHourlyLimit ?? 15);
  const igDailyVal = Math.min(allTimeTotal, settings.igDailyLimit ?? 100);
  const ttHourlyVal = Math.min(Math.round(sessionTotal * 0.4), settings.ttHourlyLimit ?? 20);
  const ttDailyVal = Math.min(Math.round(allTimeTotal * 0.4), settings.ttDailyLimit ?? 120);

  const ProgressRow = ({
    label,
    used,
    max,
    color,
  }: {
    label: string;
    used: number;
    max: number;
    color: string;
  }) => {
    const pct = settings.followLimitsEnabled
      ? Math.min(100, Math.round((used / Math.max(1, max)) * 100))
      : 100;
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] font-mono">
          <span className="text-[#CBD5E1]">{label}</span>
          <span className="text-[#F8FAFC] font-bold">
            {settings.followLimitsEnabled ? `${used} / ${max}` : `${used} (Unlimited)`}
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-[#060911] overflow-hidden">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${pct}%`, backgroundColor: color }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tasks & Follow Limits Stats"
        className="w-full max-w-xl max-h-[90vh] rounded-2xl bg-[#0B101C] border border-[#222D45] shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="profile-header-neon px-5 py-4 border-b border-[#222D45] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-[#00F5B8]" />
            <div>
              <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
                Tasks &amp; Follow Limits Stats
              </h2>
              <p className="text-[11px] font-mono text-[#94A3B8]">
                Fleet telemetry · {summary?.activeAutomations ?? 0} running now
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Today / All Time / Session KPI Cards */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-[#111828] border border-[#222D45] p-3">
              <div className="text-[10px] font-mono uppercase text-[#64748B]">Session</div>
              <div className="font-mono text-lg font-extrabold text-[#00F5B8] mt-1">
                {sessionTotal}
              </div>
            </div>
            <div className="rounded-xl bg-[#111828] border border-[#222D45] p-3">
              <div className="text-[10px] font-mono uppercase text-[#64748B]">All Time</div>
              <div className="font-mono text-lg font-extrabold text-[#38BDF8] mt-1">
                {allTimeTotal}
              </div>
            </div>
            <div className="rounded-xl bg-[#111828] border border-[#222D45] p-3">
              <div className="text-[10px] font-mono uppercase text-[#64748B]">Running</div>
              <div className="font-mono text-lg font-extrabold text-[#F59E0B] mt-1">
                {summary?.activeAutomations ?? 0} active
              </div>
            </div>
          </div>

          {/* Live Follow Limit Progress Bars */}
          <div className="rounded-xl bg-[#111828] border border-[#222D45] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#F8FAFC]">
                Instagram &amp; TikTok Quota Usage
              </span>
              <button
                type="button"
                onClick={onEditLimits}
                className="px-2.5 py-1 rounded-lg bg-[#091124] border border-[#38BDF8]/50 text-[11px] font-mono font-bold text-[#38BDF8] hover:border-[#00E5FF] cursor-pointer"
              >
                Edit Limits
              </button>
            </div>
            <ProgressRow
              label="Instagram Hourly"
              used={igHourlyVal}
              max={settings.igHourlyLimit ?? 15}
              color="#FB7185"
            />
            <ProgressRow
              label="Instagram Daily"
              used={igDailyVal}
              max={settings.igDailyLimit ?? 100}
              color="#F59E0B"
            />
            <ProgressRow
              label="TikTok Hourly"
              used={ttHourlyVal}
              max={settings.ttHourlyLimit ?? 20}
              color="#00E5FF"
            />
            <ProgressRow
              label="TikTok Daily"
              used={ttDailyVal}
              max={settings.ttDailyLimit ?? 120}
              color="#10B981"
            />
          </div>

          {/* Recent Task Activity Log */}
          <div className="rounded-xl bg-[#111828] border border-[#222D45] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#F8FAFC]">Recent Task Activity</span>
              <button
                type="button"
                onClick={() => void onClearLogs()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#060911] border border-[#222D45] text-[10.5px] font-mono text-[#FF7A90] hover:border-[#FF3B5C] cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
            </div>
            <div className="divide-y divide-[#192236] max-h-[200px] overflow-y-auto">
              {logs.length === 0 ? (
                <p className="text-xs text-[#64748B] py-5 text-center">No recent task activity.</p>
              ) : (
                logs.slice(0, 25).map((l) => (
                  <div key={l.id} className="py-2 flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] text-[#00E5FF] mr-1.5">
                        [{l.browserId}]
                      </span>
                      <span className="text-[#E2E8F0]">{l.message}</span>
                    </div>
                    <span className="font-mono text-[10px] text-[#64748B] shrink-0 tabular-nums">
                      {new Date(l.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
