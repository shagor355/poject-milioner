import React, { useState } from 'react';
import {
  Activity,
  Clock,
  Cpu,
  Database,
  Gauge,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { SPEED_MODE_CONFIG } from '../../shared/platforms.ts';
import type { GlobalSettings, SearchEngine, SpeedMode } from '../../shared/types.ts';

interface SettingsViewProps {
  settings: GlobalSettings;
  sqliteJournalMode: string;
  onUpdateSettings: (patch: Partial<GlobalSettings>) => Promise<void>;
  onResetSessionStats: () => Promise<void>;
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
  onUpdateSettings,
  onResetSessionStats,
}) => {
  const [hourlyInput, setHourlyInput] = useState(String(settings.hourlyLimit));
  const [dailyInput, setDailyInput] = useState(String(settings.dailyLimit));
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
    patchSetting({ hourlyLimit: hourly, dailyLimit: daily }, 'Custom hourly/daily caps');
  };

  return (
    <div className="max-w-5xl space-y-5">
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

      {/* 1. Task Speed Mode (Fast / 13 Version Fast / Slow) */}
      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-5 space-y-4">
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
                onClick={() => patchSetting({ speedMode: mode }, `Speed mode (${meta.label})`)}
                className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-[#0C223B] border-[#38BDF8] text-[#F8FAFC]'
                    : 'bg-[#131B2B] border-[#1D2940] text-[#94A3B8] hover:border-[#283754]'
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

      {/* 2. Behavioral, Stealth, HUD & Background Switches */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Human Mode */}
        <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-5 flex items-start justify-between gap-4">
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
            onClick={() => patchSetting({ humanMode: !settings.humanMode }, 'Human Mode')}
            aria-pressed={settings.humanMode}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
              settings.humanMode
                ? 'lock-surface-green text-[#5CF2A8]'
                : 'bg-[#131B2B] border-[#283754] text-[#94A3B8]'
            }`}
          >
            {settings.humanMode ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* No-Task Wait */}
        <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#F59E0B]" />
              Per-Profile No-Task Wait
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Pauses a slot for 2 minutes after 3 consecutive empty rounds; when OFF, continuously
              re-checks.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              patchSetting({ noTaskWaitEnabled: !settings.noTaskWaitEnabled }, 'No-Task Wait')
            }
            aria-pressed={settings.noTaskWaitEnabled}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
              settings.noTaskWaitEnabled
                ? 'lock-surface-green text-[#5CF2A8]'
                : 'bg-[#131B2B] border-[#283754] text-[#94A3B8]'
            }`}
          >
            {settings.noTaskWaitEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Ad & Tracker Blocker */}
        <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-5 flex items-start justify-between gap-4">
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
              patchSetting({ adBlockerEnabled: !settings.adBlockerEnabled }, 'Ad & Tracker Blocker')
            }
            aria-pressed={settings.adBlockerEnabled}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
              settings.adBlockerEnabled
                ? 'lock-surface-green text-[#5CF2A8]'
                : 'bg-[#131B2B] border-[#283754] text-[#94A3B8]'
            }`}
          >
            {settings.adBlockerEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Lite / Data Saver Mode */}
        <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Wifi className="w-4 h-4 text-[#38BDF8]" />
              Lite / Data Saver Mode
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Suppresses heavy fonts and background media prefetching to lower RAM and bandwidth on
              24/7 runs.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              patchSetting({ liteModeEnabled: !settings.liteModeEnabled }, 'Lite Mode')
            }
            aria-pressed={settings.liteModeEnabled}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
              settings.liteModeEnabled
                ? 'lock-surface-green text-[#5CF2A8]'
                : 'bg-[#131B2B] border-[#283754] text-[#94A3B8]'
            }`}
          >
            {settings.liteModeEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* System HUD Toggle (RAM · CPU · Net) */}
        <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#00E5FF]" />
              System HUD (RAM · CPU · Net)
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Displays the live hardware telemetry strip inside Fullscreen Zoomed View and Hub bar.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              patchSetting({ showSystemHud: !settings.showSystemHud }, 'System HUD')
            }
            aria-pressed={settings.showSystemHud}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
              settings.showSystemHud
                ? 'lock-surface-green text-[#5CF2A8]'
                : 'bg-[#131B2B] border-[#283754] text-[#94A3B8]'
            }`}
          >
            {settings.showSystemHud ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Background Keep-Alive Toggle */}
        <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#A78BFA]" />
              Background Keep-Alive
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Prevents Windows power throttling so active profile watchdogs and timers continue 24/7
              uninterrupted.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              patchSetting(
                { backgroundKeepAlive: !settings.backgroundKeepAlive },
                'Background Keep-Alive'
              )
            }
            aria-pressed={settings.backgroundKeepAlive}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer shrink-0 ${
              settings.backgroundKeepAlive
                ? 'lock-surface-green text-[#5CF2A8]'
                : 'bg-[#131B2B] border-[#283754] text-[#94A3B8]'
            }`}
          >
            {settings.backgroundKeepAlive ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* 3. Default Search Engine */}
      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-5 space-y-3">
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
                  patchSetting(
                    { defaultSearchEngine: engine.id },
                    `Default search (${engine.label})`
                  )
                }
                className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0C223B] border-[#38BDF8] text-[#00E5FF]'
                    : 'bg-[#131B2B] border-[#1D2940] text-[#94A3B8] hover:border-[#283754]'
                }`}
              >
                {engine.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Task Limits (OFF by default = Unlimited) */}
      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-5 space-y-4">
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
              patchSetting(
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
              className="w-full px-3 py-2 rounded-xl bg-[#070A11] border border-[#283754] text-xs font-mono text-[#F8FAFC] disabled:opacity-45 focus:outline-none focus:border-[#38BDF8]"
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
              className="w-full px-3 py-2 rounded-xl bg-[#070A11] border border-[#283754] text-xs font-mono text-[#F8FAFC] disabled:opacity-45 focus:outline-none focus:border-[#38BDF8]"
            />
          </div>
          <button
            type="button"
            disabled={saving || !settings.followLimitsEnabled}
            onClick={handleSaveLimits}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#38BDF8] hover:bg-[#00E5FF] text-[#070A11] disabled:bg-[#131B2B] disabled:text-[#64748B] disabled:cursor-not-allowed cursor-pointer"
          >
            Save Caps
          </button>
        </div>
      </div>

      {/* 5. 24/7 Watchdog & SQLite WAL Maintenance */}
      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-5 flex flex-wrap items-center justify-between gap-4">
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
          onClick={onResetSessionStats}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#131B2B] hover:bg-[#1A253A] text-[#F8FAFC] border border-[#283754] cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
          Reset Session Counters
        </button>
      </div>
    </div>
  );
};
