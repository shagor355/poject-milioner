import React from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  Lock,
  LockOpen,
  Shield,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import { SPEED_MODE_CONFIG, TASK_SITES } from '../../shared/platforms.ts';
import type {
  AutomationLogEntry,
  BrowserSlotFull,
  DashboardSummary,
  GlobalSettings,
} from '../../shared/types.ts';

interface DashboardViewProps {
  summary: DashboardSummary;
  slots: BrowserSlotFull[];
  logs: AutomationLogEntry[];
  settings: GlobalSettings;
  onOpenFullView: (browserId: string) => void;
  onOpenHub: (browserId: string) => void;
  onGoToGrid: () => void;
  onGoToLogs: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  summary,
  slots,
  logs,
  settings,
  onOpenFullView,
  onOpenHub,
  onGoToGrid,
  onGoToLogs,
}) => {
  const recentCompletions = logs
    .filter((l) => l.category === 'COMPLETION' || l.category === 'CAPTCHA')
    .slice(0, 8);
  const activeSlots = slots.filter((s) => s.runtime.running);

  return (
    <div className="space-y-5">
      {/* Executive 5-Card KPI Row (Total Completed, Today, Running, Skipped/Cancelled, Safety Locks) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-4">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Total Completed</span>
            <CheckCircle2 className="w-4 h-4 text-[#00E5FF]" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-[#F8FAFC] tabular-nums">
            {summary.allTimeCompletedTotal}
          </div>
          <div className="mt-1 text-[11px] text-[#64748B]">All-time verified across 6 sites</div>
        </div>

        <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-4">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Today / Session</span>
            <CheckCircle2 className="w-4 h-4 text-[#00F5B8]" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-[#00F5B8] tabular-nums">
            {summary.sessionCompletedTotal}
          </div>
          <div className="mt-1 text-[11px] text-[#64748B]">Current active session count</div>
        </div>

        <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-4">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Running Profiles</span>
            <Activity className="w-4 h-4 text-[#38BDF8]" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-2xl font-bold text-[#F8FAFC]">{summary.activeAutomations}</span>
            <span className="text-xs text-[#64748B]">
              / {summary.activeWindows} win · {summary.totalBrowsers} total
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#64748B]">Isolated mobile partitions</div>
        </div>

        <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-4">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Skipped / Cancelled</span>
            <SkipForward className="w-4 h-4 text-[#F59E0B]" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono text-[#F59E0B] tabular-nums">
            {summary.skippedTotal}
          </div>
          <div className="mt-1 text-[11px] text-[#64748B]">
            Auto-skipped paused/zero-guess tasks
          </div>
        </div>

        <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-4">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Safety Locks</span>
            <Shield className="w-4 h-4 text-[#FF3B5C]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2.5 font-mono tabular-nums">
            <span className="text-xl font-bold text-[#FF3B5C] flex items-center gap-1">
              <Lock className="w-3.5 h-3.5" />
              {summary.lockedBrowsers}
            </span>
            <span className="text-[#283754]">/</span>
            <span className="text-xl font-bold text-[#10D97B] flex items-center gap-1">
              <LockOpen className="w-3.5 h-3.5" />
              {summary.unlockedBrowsers}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#64748B] tabular-nums">
            {summary.totalLockedTasks} locked tasks · {summary.watchdogRecoveriesTotal} recoveries
          </div>
        </div>
      </div>

      {/* Platform Breakdown Table + Live Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 rounded-2xl bg-[#0C111C] border border-[#283754] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#1D2940] flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
                Multi-Platform Fleet Breakdown
              </h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                All 6 earning sites including PR Social Surfing + 5-Tech Zero-Guess Shape Captcha
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToGrid}
              className="text-xs font-semibold text-[#38BDF8] hover:text-[#00E5FF] cursor-pointer whitespace-nowrap"
            >
              Open Grid
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1D2940] text-[11px] font-mono text-[#64748B]">
                  <th className="py-3 px-5 font-semibold">Platform</th>
                  <th className="py-3 px-4 font-semibold text-right">Slots</th>
                  <th className="py-3 px-4 font-semibold text-right">Running</th>
                  <th className="py-3 px-4 font-semibold text-right">Today</th>
                  <th className="py-3 px-5 font-semibold text-right">All-Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D2940] text-xs">
                {summary.platformBreakdown.map((row) => {
                  const def = TASK_SITES[row.site];
                  return (
                    <tr key={row.site} className="hover:bg-[#131B2B]/60 transition-colors">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: def.accentColor }}
                          />
                          <span className="font-semibold text-[#F8FAFC]">{row.name}</span>
                        </div>
                        <div className="text-[10.5px] text-[#64748B] font-mono pl-4">
                          {def.entryUrl.replace('https://', '')}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#94A3B8]">
                        {row.assignedBrowsers}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#00F5B8] font-bold">
                        {row.activeBrowsers}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#00E5FF] font-bold">
                        {row.sessionCompleted}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-[#94A3B8]">
                        {row.totalCompleted}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Recent Completions & Captcha Solves + Engine Profile */}
        <div className="xl:col-span-5 space-y-5">
          <div className="rounded-2xl bg-[#0C111C] border border-[#283754] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#1D2940] flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
                Recent Completions &amp; Captcha Solves
              </h2>
              <button
                type="button"
                onClick={onGoToLogs}
                className="text-xs font-semibold text-[#38BDF8] hover:text-[#00E5FF] cursor-pointer whitespace-nowrap"
              >
                Live Logs
              </button>
            </div>
            {recentCompletions.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#64748B]">
                No tasks verified yet. Click Start All or launch an unlocked profile to begin.
              </div>
            ) : (
              <div className="divide-y divide-[#1D2940]">
                {recentCompletions.map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-[#131B2B]/50"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#F8FAFC] truncate">{item.message}</div>
                      <div className="text-[11px] font-mono text-[#94A3B8]">
                        {item.browserName} · {TASK_SITES[item.site].shortName}
                      </div>
                    </div>
                    <span className="font-mono text-[10.5px] text-[#64748B] tabular-nums shrink-0">
                      {new Date(item.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
                <Database className="w-4 h-4 text-[#A78BFA]" />
                Engine Profile (SQLite {summary.sqliteJournalMode})
              </h3>
              <span className="text-[11px] font-mono text-[#00F5B8]">
                {summary.blockedRequestsTotal} ads blocked
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-[#131B2B] border border-[#1D2940]">
                <span className="text-[#64748B] block">Speed Mode</span>
                <span className="font-mono font-bold text-[#38BDF8] mt-0.5 block">
                  {SPEED_MODE_CONFIG[settings.speedMode]?.label ?? settings.speedMode}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#131B2B] border border-[#1D2940]">
                <span className="text-[#64748B] block">Human Mode</span>
                <span className="font-mono font-bold text-[#F8FAFC] mt-0.5 block">
                  {settings.humanMode ? 'Enabled' : 'Disabled'}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#131B2B] border border-[#1D2940]">
                <span className="text-[#64748B] block">Task Limits</span>
                <span className="font-mono font-bold text-[#00F5B8] mt-0.5 block">
                  {settings.followLimitsEnabled
                    ? `${settings.hourlyLimit}/hr · ${settings.dailyLimit}/day`
                    : 'Unlimited (OFF)'}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#131B2B] border border-[#1D2940]">
                <span className="text-[#64748B] block">Background Keep-Alive</span>
                <span className="font-mono font-bold text-[#F8FAFC] mt-0.5 block">
                  {settings.backgroundKeepAlive ? 'Active 24/7' : 'Off'}
                </span>
              </div>
            </div>

            {activeSlots.length > 0 && (
              <div className="pt-2 border-t border-[#1D2940] space-y-2">
                <div className="text-[11px] font-mono text-[#94A3B8]">Quick-open running slot</div>
                <div className="flex flex-wrap gap-1.5">
                  {activeSlots.slice(0, 8).map((s) => (
                    <div
                      key={s.config.browserId}
                      className="inline-flex items-center rounded-lg border border-[#283754] bg-[#131B2B] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenFullView(s.config.browserId)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-[#F8FAFC] hover:bg-[#1A253A] cursor-pointer"
                      >
                        P{s.config.slotNumber} · {s.config.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenHub(s.config.browserId)}
                        title="Open Automation Hub"
                        className="px-1.5 py-1 text-[#38BDF8] hover:bg-[#1A253A] border-l border-[#283754] cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
