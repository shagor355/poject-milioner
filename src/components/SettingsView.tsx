import React, { useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Clock,
  Cpu,
  Crown,
  Database,
  Eraser,
  Gauge,
  History,
  Lock,
  Monitor,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wifi,
} from 'lucide-react';
import { SPEED_MODE_CONFIG } from '../../shared/platforms.ts';
import type { GlobalSettings, SearchEngine, SpeedMode } from '../../shared/types.ts';

interface SettingsViewProps {
  settings: GlobalSettings;
  sqliteJournalMode: string;
  activeProfilesCount?: number;
  desktopSiteAllActive?: boolean;
  onUpdateSettings: (patch: Partial<GlobalSettings>) => Promise<void>;
  onResetSessionStats: () => Promise<void>;
  onOpenSpeedMode?: () => void;
  onOpenHumanMode?: () => void;
  onOpenFollowLimit?: () => void;
  onOpenFirstHub?: () => void;
  onToggleDesktopAll?: () => Promise<void>;
  onClearAllData?: (kind: 'CACHE' | 'HISTORY' | 'COOKIES') => Promise<void>;
}

const SPEED_MODES: SpeedMode[] = ['FAST', 'V13_FAST', 'SLOW'];
const SEARCH_ENGINES: Array<{ id: SearchEngine; label: string }> = [
  { id: 'google', label: 'Google' },
  { id: 'duckduckgo', label: 'DuckDuckGo' },
  { id: 'bing', label: 'Bing' },
  { id: 'brave', label: 'Brave' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  sqliteJournalMode,
  activeProfilesCount = 0,
  desktopSiteAllActive = false,
  onUpdateSettings,
  onResetSessionStats,
  onOpenSpeedMode,
  onOpenHumanMode,
  onOpenFollowLimit,
  onOpenFirstHub,
  onToggleDesktopAll,
  onClearAllData,
}) => {
  const [hourlyInput, setHourlyInput] = useState(String(settings.hourlyLimit));
  const [dailyInput, setDailyInput] = useState(String(settings.dailyLimit));
  const [noTaskSecInput, setNoTaskSecInput] = useState(String(settings.noTaskWaitSeconds ?? 120));
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const patchSetting = async (patch: Partial<GlobalSettings>, label: string) => {
    setSaving(true);
    setSavedNotice(null);
    try {
      await onUpdateSettings(patch);
      setSavedNotice(`${label} saved to SQLite WAL.`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLimits = () => {
    const hourly = Math.max(1, Number(hourlyInput) || settings.hourlyLimit);
    const daily = Math.max(1, Number(dailyInput) || settings.dailyLimit);
    void patchSetting({ hourlyLimit: hourly, dailyLimit: daily }, 'Custom hourly/daily caps');
  };

  return (
    <div className="max-w-5xl space-y-5 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#F8FAFC]">
            Global Automation Engine Settings
          </h2>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Persisted immediately to SQLite ({sqliteJournalMode} mode). Applies live across every
            isolated mobile browser partition.
          </p>
        </div>
        {savedNotice && (
          <span className="text-xs font-mono font-semibold text-[#00F5B8]">{savedNotice}</span>
        )}
      </div>

      {/* 0. Membership / Plan Active Status Card */}
      <div className="rounded-2xl bg-gradient-to-r from-[#091124] via-[#0B101C] to-[#0A2E20]/50 border border-[#00E5FF]/40 p-5 flex flex-wrap items-center justify-between gap-4 shadow-lg">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#00E5FF]/15 border border-[#00E5FF]/50 flex items-center justify-center text-[#00E5FF]">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm font-extrabold text-[#F8FAFC]">
                24moneybd Pro · Unlimited Isolated Partitions
              </h3>
              <span className="px-2 py-0.5 rounded bg-[#0A2E20] border border-[#10D97B]/60 font-mono text-[10px] font-bold text-[#5CF2A8]">
                PLAN ACTIVE
              </span>
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5 font-mono">
              {activeProfilesCount} active profiles · Full 6-site automation + 5-Tech Zero-Guess Shape Captcha Solver
            </p>
          </div>
        </div>
        <span className="px-3 py-1.5 rounded-xl bg-[#111828] border border-[#222D45] font-mono text-xs text-[#00E5FF]">
          v4.0 Desktop Pro
        </span>
      </div>

      {/* 0.5 Quick Automation Profiles Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => onOpenSpeedMode?.()}
          className="rounded-xl bg-[#0B101C] hover:bg-[#111828] border border-[#222D45] hover:border-[#38BDF8] p-3.5 text-left transition-all cursor-pointer"
        >
          <Gauge className="w-4 h-4 text-[#38BDF8] mb-2" />
          <div className="text-xs font-bold text-[#F8FAFC]">Speed Mode</div>
          <div className="text-[11px] font-mono text-[#00E5FF] mt-0.5">
            {SPEED_MODE_CONFIG[settings.speedMode].label}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenHumanMode?.()}
          className="rounded-xl bg-[#0B101C] hover:bg-[#111828] border border-[#222D45] hover:border-[#F59E0B] p-3.5 text-left transition-all cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-[#F59E0B] mb-2" />
          <div className="text-xs font-bold text-[#F8FAFC]">Human Mode</div>
          <div className="text-[11px] font-mono text-[#5CF2A8] mt-0.5">
            {settings.humanMode ? 'Active (ON)' : 'Disabled (OFF)'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenFollowLimit?.()}
          className="rounded-xl bg-[#0B101C] hover:bg-[#111828] border border-[#222D45] hover:border-[#10B981] p-3.5 text-left transition-all cursor-pointer"
        >
          <Shield className="w-4 h-4 text-[#10B981] mb-2" />
          <div className="text-xs font-bold text-[#F8FAFC]">Follow Limit Set</div>
          <div className="text-[11px] font-mono text-[#94A3B8] mt-0.5">
            {settings.followLimitsEnabled
              ? `IG ${settings.igHourlyLimit ?? 15}/h · TT ${settings.ttHourlyLimit ?? 20}/h`
              : 'Unlimited (OFF)'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenFirstHub?.()}
          className="rounded-xl bg-[#0B101C] hover:bg-[#111828] border border-[#222D45] hover:border-[#FF3B5C] p-3.5 text-left transition-all cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4 text-[#FF3B5C] mb-2" />
          <div className="text-xs font-bold text-[#F8FAFC]">Task Controls</div>
          <div className="text-[11px] font-mono text-[#94A3B8] mt-0.5">
            Red/Green Lock Hub
          </div>
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={() => void patchSetting({ showSystemHud: !settings.showSystemHud }, 'System HUD')}
          className="rounded-xl bg-[#0B101C] hover:bg-[#111828] border border-[#222D45] hover:border-[#00E5FF] p-3.5 text-left transition-all cursor-pointer"
        >
          <Activity className="w-4 h-4 text-[#00E5FF] mb-2" />
          <div className="text-xs font-bold text-[#F8FAFC]">CPU/RAM HUD</div>
          <div
            className={`text-[11px] font-mono font-bold mt-0.5 ${
              settings.showSystemHud ? 'text-[#5CF2A8]' : 'text-[#64748B]'
            }`}
          >
            {settings.showSystemHud ? 'HUD ON' : 'HUD OFF'}
          </div>
        </button>
      </div>

      {/* 1. Task Speed Mode (Fast / 13 Version Fast / Slow) */}
      <div className="rounded-2xl bg-[#0B101C] border border-[#222D45] p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-[#F8FAFC]">
          <Gauge className="w-4 h-4 text-[#38BDF8]" />
          Task Speed Mode
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {SPEED_MODES.map((mode) => {
            const meta = SPEED_MODE_CONFIG[mode];
            const active = settings.speedMode === mode;
            return (
              <button
                key={mode}
                type="button"
                disabled={saving}
                onClick={() => void patchSetting({ speedMode: mode }, `Speed mode (${meta.label})`)}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-[#091124] border-[#38BDF8] text-[#F8FAFC]'
                    : 'bg-[#111828] border-[#192236] text-[#94A3B8] hover:border-[#222D45]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#F8FAFC]">{meta.label}</span>
                  {active && (
                    <span className="text-[11px] font-mono font-bold text-[#00E5FF]">ACTIVE</span>
                  )}
                </div>
                <div className="mt-2 font-mono text-xs text-[#38BDF8] tabular-nums">
                  {meta.scanMs}ms scan / {meta.settleMs}ms settle
                </div>
                <p className="mt-1.5 text-[11px] text-[#94A3B8] leading-relaxed">
                  {meta.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Speed & Privacy + Nonstop 24/7 Battery Mode */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Highlighted Nonstop Battery / Background Keep-Alive Mode */}
        <div className="rounded-2xl bg-gradient-to-br from-[#0A2E20]/60 via-[#0B101C] to-[#091124] border border-[#10D97B]/50 p-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <BatteryCharging className="w-4 h-4 text-[#10D97B]" />
              Nonstop Battery Mode (24/7 Keep-Alive)
            </div>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">
              Prevents Windows sleep &amp; background timer throttling so PR Surfing and watchdogs run
              nonstop 24/7.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void patchSetting(
                { backgroundKeepAlive: !settings.backgroundKeepAlive },
                'Nonstop Keep-Alive'
              )
            }
            aria-pressed={settings.backgroundKeepAlive}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
              settings.backgroundKeepAlive
                ? 'lock-surface-green text-[#5CF2A8]'
                : 'bg-[#111828] border-[#222D45] text-[#94A3B8]'
            }`}
          >
            {settings.backgroundKeepAlive ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Cool & Battery Saver (liteModeEnabled) */}
        <div className="rounded-2xl bg-[#0B101C] border border-[#222D45] p-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Wifi className="w-4 h-4 text-[#38BDF8]" />
              Cool &amp; Battery Saver (Lite Mode)
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Suppresses heavy fonts and background media prefetching to lower RAM, CPU temp, and
              bandwidth.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void patchSetting(
                { liteModeEnabled: !settings.liteModeEnabled },
                'Cool & Battery Saver'
              )
            }
            aria-pressed={settings.liteModeEnabled}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
              settings.liteModeEnabled
                ? 'lock-surface-green text-[#5CF2A8]'
                : 'bg-[#111828] border-[#222D45] text-[#94A3B8]'
            }`}
          >
            {settings.liteModeEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Ad & Tracker Blocker */}
        <div className="rounded-2xl bg-[#0B101C] border border-[#222D45] p-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#10B981]" />
              Ad &amp; Tracker Blocker
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Blocks heavy ad networks and tracking scripts across every isolated browser partition.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void patchSetting(
                { adBlockerEnabled: !settings.adBlockerEnabled },
                'Ad & Tracker Blocker'
              )
            }
            aria-pressed={settings.adBlockerEnabled}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
              settings.adBlockerEnabled
                ? 'lock-surface-green text-[#5CF2A8]'
                : 'bg-[#111828] border-[#222D45] text-[#94A3B8]'
            }`}
          >
            {settings.adBlockerEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Desktop Site Global Toggle */}
        <div className="rounded-2xl bg-[#0B101C] border border-[#222D45] p-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Monitor className="w-4 h-4 text-[#A78BFA]" />
              Desktop Site Mode (All Profiles)
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Toggle desktop viewport &amp; User-Agent across active profiles (or set per profile in
              ⋮ Menu).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onToggleDesktopAll?.()}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
              desktopSiteAllActive
                ? 'lock-surface-green text-[#5CF2A8]'
                : 'bg-[#111828] border-[#222D45] text-[#94A3B8]'
            }`}
          >
            {desktopSiteAllActive ? 'ON' : 'MOB'}
          </button>
        </div>

        {/* No-Task Countdown (Default OFF + Customizable Time) */}
        <div className="rounded-2xl bg-[#0B101C] border border-[#222D45] p-5 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#F59E0B]" />
                No-Task Countdown
              </div>
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                OFF by default (continuously re-checks without pausing). Turn ON to wait a custom
                duration when no tasks are available.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void patchSetting(
                  { noTaskWaitEnabled: !settings.noTaskWaitEnabled },
                  'No-Task Countdown'
                )
              }
              aria-pressed={settings.noTaskWaitEnabled}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
                settings.noTaskWaitEnabled
                  ? 'lock-surface-green text-[#5CF2A8]'
                  : 'bg-[#111828] border-[#222D45] text-[#94A3B8]'
              }`}
            >
              {settings.noTaskWaitEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="pt-2 border-t border-[#192236] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[15, 30, 60, 120, 300].map((sec) => {
                const active = (settings.noTaskWaitSeconds ?? 120) === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setNoTaskSecInput(String(sec));
                      void patchSetting({ noTaskWaitSeconds: sec }, `No-Task Countdown (${sec}s)`);
                    }}
                    className={`px-2 py-1 rounded text-[11px] font-mono border cursor-pointer ${
                      active
                        ? 'bg-[#F59E0B]/15 border-[#F59E0B]/50 text-[#F59E0B] font-bold'
                        : 'bg-[#111828] border-[#222D45] text-[#94A3B8] hover:text-[#F8FAFC]'
                    }`}
                  >
                    {sec >= 60 ? `${sec / 60}m` : `${sec}s`}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={5}
                max={600}
                value={noTaskSecInput}
                onChange={(e) => setNoTaskSecInput(e.target.value)}
                className="w-16 px-2 py-1 rounded bg-[#111828] border border-[#222D45] text-xs font-mono text-[#F8FAFC] text-right focus:outline-none focus:border-[#38BDF8]"
                aria-label="No-task countdown seconds"
              />
              <span className="text-[11px] font-mono text-[#64748B]">sec</span>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const val = Math.max(
                    5,
                    Math.min(600, Math.round(Number(noTaskSecInput) || 120))
                  );
                  setNoTaskSecInput(String(val));
                  void patchSetting({ noTaskWaitSeconds: val }, `No-Task Countdown (${val}s)`);
                }}
                className="px-2.5 py-1 rounded bg-[#1A2338] hover:bg-[#222D45] border border-[#38BDF8]/40 text-[#38BDF8] text-[11px] font-semibold cursor-pointer"
              >
                Set
              </button>
            </div>
          </div>
        </div>

        {/* Human Mode Toggle Card */}
        <div className="rounded-2xl bg-[#0B101C] border border-[#222D45] p-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#38BDF8]" />
              Human Mode
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Natural randomized pauses, smooth scroll, and subtle coordinate jitter on touch
              dispatch.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void patchSetting({ humanMode: !settings.humanMode }, 'Human Mode')}
            aria-pressed={settings.humanMode}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
              settings.humanMode
                ? 'lock-surface-green text-[#5CF2A8]'
                : 'bg-[#111828] border-[#222D45] text-[#94A3B8]'
            }`}
          >
            {settings.humanMode ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* 3. Default Search Engine */}
      <div className="rounded-2xl bg-[#0B101C] border border-[#222D45] p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#F8FAFC]">
          <Search className="w-4 h-4 text-[#38BDF8]" />
          Default Search Engine
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {SEARCH_ENGINES.map((engine) => {
            const active = settings.defaultSearchEngine === engine.id;
            return (
              <button
                key={engine.id}
                type="button"
                disabled={saving}
                onClick={() =>
                  void patchSetting(
                    { defaultSearchEngine: engine.id },
                    `Default search (${engine.label})`
                  )
                }
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#091124] border-[#38BDF8] text-[#00E5FF]'
                    : 'bg-[#111828] border-[#192236] text-[#94A3B8] hover:border-[#222D45]'
                }`}
              >
                {engine.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Clear Browsing Data (Cache / History / Cookies) */}
      <div className="rounded-2xl bg-[#0B101C] border border-[#222D45] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#F8FAFC]">
            <Eraser className="w-4 h-4 text-[#FF7A90]" />
            Clear Browsing Data (All Partitions)
          </div>
          <span className="text-[11px] font-mono text-[#64748B]">Selective cleanup</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => void onClearAllData?.('CACHE')}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#111828] hover:bg-[#1A2338] border border-[#222D45] text-xs font-bold text-[#38BDF8] cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5" />
            Clear Cache (Keep Logins)
          </button>
          <button
            type="button"
            onClick={() => void onClearAllData?.('HISTORY')}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#111828] hover:bg-[#1A2338] border border-[#222D45] text-xs font-bold text-[#F59E0B] cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            Clear Browsing History
          </button>
          <button
            type="button"
            onClick={() => void onClearAllData?.('COOKIES')}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#340E1A]/60 hover:bg-[#FF3B5C] border border-[#FF3B5C]/60 text-xs font-bold text-[#FF7A90] hover:text-white cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Cookies &amp; Sign Out All
          </button>
        </div>
      </div>

      {/* 5. Task Limits (OFF by default = Unlimited) */}
      <div className="rounded-2xl bg-[#0B101C] border border-[#222D45] p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-sm font-bold text-[#F8FAFC]">
              Task Limits (Unlimited by Default)
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Defaults to OFF so unlocked profiles work unlimited. Toggle ON to enforce per-profile
              hourly/daily caps.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void patchSetting(
                { followLimitsEnabled: !settings.followLimitsEnabled },
                'Task Limits Mode'
              )
            }
            aria-pressed={settings.followLimitsEnabled}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 whitespace-nowrap ${
              settings.followLimitsEnabled
                ? 'bg-[#F59E0B]/20 border-[#F59E0B]/60 text-[#F59E0B]'
                : 'lock-surface-green text-[#5CF2A8]'
            }`}
          >
            {settings.followLimitsEnabled ? 'CAPS ON' : 'OFF (UNLIMITED)'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5" htmlFor="hourly-cap">
              Hourly Cap per Profile
            </label>
            <input
              id="hourly-cap"
              type="number"
              min={1}
              max={5000}
              disabled={!settings.followLimitsEnabled}
              value={hourlyInput}
              onChange={(e) => setHourlyInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#060911] border border-[#222D45] text-xs font-mono text-[#F8FAFC] disabled:opacity-45 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5" htmlFor="daily-cap">
              Daily Cap per Profile
            </label>
            <input
              id="daily-cap"
              type="number"
              min={1}
              max={50000}
              disabled={!settings.followLimitsEnabled}
              value={dailyInput}
              onChange={(e) => setDailyInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#060911] border border-[#222D45] text-xs font-mono text-[#F8FAFC] disabled:opacity-45 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>
          <button
            type="button"
            disabled={saving || !settings.followLimitsEnabled}
            onClick={handleSaveLimits}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#38BDF8] hover:bg-[#00E5FF] text-[#060911] disabled:bg-[#111828] disabled:text-[#64748B] disabled:cursor-not-allowed cursor-pointer"
          >
            Save Caps
          </button>
        </div>
      </div>

      {/* 6. 24/7 Watchdog & SQLite WAL Maintenance */}
      <div className="rounded-2xl bg-[#0B101C] border border-[#222D45] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Database className="w-5 h-5 text-[#A78BFA] shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-bold text-[#F8FAFC]">
              24/7 Watchdog &amp; SQLite WAL Persistence
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              PR Surfing watchdog: <span className="font-mono text-[#00F5B8]">5s check / 30s stall</span>{' '}
              · Standard watchdog:{' '}
              <span className="font-mono text-[#F8FAFC]">
                {settings.watchdogIntervalSec}s / {Math.round(settings.stallThresholdSec / 60)}m
              </span>{' '}
              · Journal: <span className="font-mono text-[#10D97B]">{sqliteJournalMode}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onResetSessionStats()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#111828] hover:bg-[#1A2338] text-[#F8FAFC] border border-[#222D45] cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
          Reset Session Counters
        </button>
      </div>
    </div>
  );
};
