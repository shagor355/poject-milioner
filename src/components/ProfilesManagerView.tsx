import React, { useState } from 'react';
import {
  Activity,
  Copy,
  Cpu,
  Edit3,
  Globe,
  HardDrive,
  Lock,
  LockOpen,
  Maximize2,
  Play,
  Plus,
  Power,
  RefreshCw,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { TASK_SITES } from '../../shared/platforms.ts';
import type { BrowserSlotFull, GlobalSettings, SystemStats } from '../../shared/types.ts';

interface ProfilesManagerViewProps {
  slots: BrowserSlotFull[];
  settings: GlobalSettings;
  systemStats: SystemStats | null;
  onOpenCreateModal: () => void;
  onQuickBatchCreate: (count: number) => Promise<void>;
  onEditProfile: (browserId: string) => void;
  onOpenProxyModal: (browserId: string) => void;
  onCloneProfile: (browserId: string) => Promise<void>;
  onDeleteProfile: (browserId: string) => Promise<void>;
  onOpenHub: (browserId: string) => void;
  onOpenFullView: (browserId: string) => void;
  onToggleMasterLock: (browserId: string, nextLocked: boolean) => Promise<void>;
  onStartBrowser: (browserId: string) => Promise<void>;
  onStopBrowser: (browserId: string) => Promise<void>;
  onUpdateProfile: (browserId: string, patch: Record<string, unknown>) => Promise<void>;
  onUpdateSettings: (patch: Partial<GlobalSettings>) => Promise<void>;
  onStartAllWindows: () => Promise<void>;
  onStartAllAutomation: () => Promise<void>;
  onStopAllAutomation: () => Promise<void>;
}

export const ProfilesManagerView: React.FC<ProfilesManagerViewProps> = ({
  slots,
  settings,
  systemStats,
  onOpenCreateModal,
  onQuickBatchCreate,
  onEditProfile,
  onOpenProxyModal,
  onCloneProfile,
  onDeleteProfile,
  onOpenHub,
  onOpenFullView,
  onToggleMasterLock,
  onStartBrowser,
  onStopBrowser,
  onUpdateProfile,
  onUpdateSettings,
  onStartAllWindows,
  onStartAllAutomation,
  onStopAllAutomation,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [confirmDeleteSlot, setConfirmDeleteSlot] = useState<BrowserSlotFull | null>(null);

  const activeWindowsCount = slots.filter((s) => s.config.windowActive).length;
  const runningAutoCount = slots.filter((s) => s.runtime.running).length;

  const runBatch = async (fn: () => Promise<void>) => {
    setBatchBusy(true);
    try {
      await fn();
    } finally {
      setBatchBusy(false);
    }
  };

  const runSlot = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* MULTI-PROFILE HUB & LAUNCHPAD HEADER */}
      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] overflow-hidden">
        <div className="profile-header-neon px-5 py-4 border-b border-[#1D2940] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-display text-base font-bold text-[#F8FAFC]">
                Multi-Profile Hub &amp; Launchpad
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-[#081324] border border-[#283754] font-mono text-[11px] text-[#00E5FF] tabular-nums">
                {activeWindowsCount}/{slots.length} active · {runningAutoCount} auto on
              </span>
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Create unlimited isolated mobile browser partitions scaled to your PC&apos;s RAM &amp;
              CPU.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={batchBusy}
              onClick={onOpenCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold text-[#070A11] bg-gradient-to-r from-[#38BDF8] to-[#00F5B8] hover:brightness-110 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Profile
            </button>
            {[5, 10].map((n) => (
              <button
                key={n}
                type="button"
                disabled={batchBusy}
                onClick={() => runBatch(() => onQuickBatchCreate(n))}
                className="px-2.5 py-2 rounded-xl text-xs font-mono font-bold bg-[#131B2B] hover:bg-[#1A253A] text-[#38BDF8] border border-[#283754] cursor-pointer"
              >
                +{n} Slots
              </button>
            ))}
          </div>
        </div>

        {/* LIVE HARDWARE CAPACITY + HUD & KEEP-ALIVE SWITCHES + LAUNCHPAD ACTIONS */}
        <div className="p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-[#38BDF8]">
              <HardDrive className="w-3.5 h-3.5" />
              RAM {systemStats?.ramPercent ?? 0}% ({systemStats?.ramUsedGb ?? 0}/
              {systemStats?.ramTotalGb ?? 0}GB)
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#00F5B8]">
              <Cpu className="w-3.5 h-3.5" />
              CPU {systemStats?.cpuPercent ?? 0}% ({systemStats?.cpuCores ?? 0}c)
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#F59E0B]">
              <Activity className="w-3.5 h-3.5" />
              NET {systemStats?.netKbps ?? 0} KB/s · {systemStats?.netSessionMb ?? 0}MB
            </span>
            {systemStats && (
              <span className="text-[#94A3B8]">
                Rec. active:{' '}
                <strong className="text-[#00E5FF]">~{systemStats.recommendedMaxActive}</strong>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* RAM · CPU · Net HUD Switch */}
            <button
              type="button"
              onClick={() => onUpdateSettings({ showSystemHud: !settings.showSystemHud })}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                settings.showSystemHud
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8]/60 text-[#38BDF8]'
                  : 'bg-[#131B2B] border-[#283754] text-[#94A3B8]'
              }`}
            >
              RAM·CPU·Net HUD: {settings.showSystemHud ? 'ON' : 'OFF'}
            </button>

            {/* Background Keep-Alive Switch */}
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ backgroundKeepAlive: !settings.backgroundKeepAlive })
              }
              className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                settings.backgroundKeepAlive
                  ? 'bg-[#00F5B8]/15 border-[#00F5B8]/60 text-[#00F5B8]'
                  : 'bg-[#131B2B] border-[#283754] text-[#94A3B8]'
              }`}
            >
              Background Keep-Alive: {settings.backgroundKeepAlive ? 'ON' : 'OFF'}
            </button>

            <span className="h-5 w-px bg-[#283754] hidden sm:inline-block" />

            {/* Launchpad Fleet Buttons */}
            <button
              type="button"
              disabled={batchBusy}
              onClick={() => runBatch(onStartAllWindows)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#131B2B] hover:bg-[#1A253A] text-[#38BDF8] border border-[#38BDF8]/40 cursor-pointer"
            >
              <Power className="w-3.5 h-3.5" />
              Start All Windows
            </button>
            <button
              type="button"
              disabled={batchBusy}
              onClick={() => runBatch(onStartAllAutomation)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#10D97B] hover:bg-[#5CF2A8] text-[#070A11] cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              Start All Auto
            </button>
            <button
              type="button"
              disabled={batchBusy}
              onClick={() => runBatch(onStopAllAutomation)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#FF3B5C] hover:bg-[#FB7185] text-white cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop All Auto
            </button>
          </div>
        </div>
      </div>

      {/* FULL ISOLATED PROFILES LIST */}
      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] overflow-hidden">
        <div className="overflow-x-auto max-h-[65vh] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#131B2B] z-10 border-b border-[#283754]">
              <tr className="text-[11px] font-mono text-[#94A3B8]">
                <th className="py-3 px-4 font-semibold">Profile &amp; Device Specs</th>
                <th className="py-3 px-3 font-semibold">Site &amp; Status</th>
                <th className="py-3 px-3 font-semibold">Proxy</th>
                <th className="py-3 px-3 font-semibold">Safety Lock</th>
                <th className="py-3 px-4 font-semibold text-right">Quick Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2940] text-xs">
              {slots.map((slot) => {
                const { config, runtime } = slot;
                const siteDef = TASK_SITES[config.site];
                const isBusy = busyId === config.browserId;
                const proxyOn = config.proxyConfig?.connected && config.proxyConfig?.exitIp;

                return (
                  <tr
                    key={config.browserId}
                    className="hover:bg-[#131B2B]/65 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: config.automationLocked
                              ? '#FF3B5C'
                              : runtime.running
                                ? '#00F5B8'
                                : config.accentColor,
                          }}
                        />
                        <span className="font-mono font-bold text-[#F8FAFC]">
                          P{config.slotNumber} · {config.name}
                        </span>
                        <span className="text-[10px] font-mono text-[#64748B]">
                          ({config.partition})
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[#94A3B8] mt-0.5 pl-4">
                        {config.stealth.deviceModel} · Android {config.stealth.androidVersion} ·{' '}
                        {config.stealth.ramGb}GB · {config.stealth.viewportWidth}×
                        {config.stealth.viewportHeight}
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: siteDef.accentColor }}
                        />
                        <span className="font-semibold text-[#F8FAFC]">{siteDef.name}</span>
                        <span className="text-[10px] font-mono text-[#00E5FF]">
                          ✓{config.sessionCompleted}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#94A3B8] truncate max-w-[210px] mt-0.5">
                        {!config.windowActive
                          ? 'Window Stopped'
                          : runtime.running
                            ? runtime.currentStep
                            : 'Ready'}
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => onOpenProxyModal(config.browserId)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${
                          proxyOn
                            ? 'lock-surface-green text-[#5CF2A8]'
                            : 'bg-[#131B2B] border-[#283754] text-[#94A3B8] hover:border-[#38BDF8]'
                        }`}
                      >
                        <Globe className="w-3 h-3" />
                        {proxyOn
                          ? `${config.proxyConfig.countryFlag} ${config.proxyConfig.countryCode}`
                          : 'Direct'}
                      </button>
                    </td>

                    <td className="py-3 px-3">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          runSlot(config.browserId, () =>
                            onToggleMasterLock(config.browserId, !config.automationLocked)
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border cursor-pointer ${
                          config.automationLocked
                            ? 'lock-surface-red text-[#FF7A90]'
                            : 'lock-surface-green text-[#5CF2A8]'
                        }`}
                      >
                        {config.automationLocked ? (
                          <>
                            <Lock className="w-3 h-3" />
                            LOCKED
                          </>
                        ) : (
                          <>
                            <LockOpen className="w-3 h-3" />
                            OPEN
                          </>
                        )}
                      </button>
                    </td>

                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        {/* Window Start/Stop */}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            runSlot(config.browserId, () =>
                              onUpdateProfile(config.browserId, {
                                windowActive: !config.windowActive,
                              })
                            )
                          }
                          title={config.windowActive ? 'Stop Window' : 'Start Window'}
                          className={`p-1.5 rounded-lg border cursor-pointer ${
                            config.windowActive
                              ? 'bg-[#0A2E20] border-[#10D97B]/50 text-[#10D97B]'
                              : 'bg-[#131B2B] border-[#283754] text-[#64748B]'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>

                        {/* Play / Stop Automation */}
                        {!runtime.running ? (
                          <button
                            type="button"
                            disabled={isBusy || config.automationLocked || !config.windowActive}
                            onClick={() =>
                              runSlot(config.browserId, () => onStartBrowser(config.browserId))
                            }
                            title="Start Automation"
                            className="p-1.5 rounded-lg bg-[#00F5B8]/15 border border-[#00F5B8]/50 text-[#00F5B8] disabled:opacity-35 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              runSlot(config.browserId, () => onStopBrowser(config.browserId))
                            }
                            title="Stop Automation"
                            className="p-1.5 rounded-lg bg-[#FF3B5C]/20 border border-[#FF3B5C]/60 text-[#FF3B5C] cursor-pointer"
                          >
                            <Square className="w-3.5 h-3.5 fill-current" />
                          </button>
                        )}

                        {/* Automation Hub */}
                        <button
                          type="button"
                          onClick={() => onOpenHub(config.browserId)}
                          title="Automation Controls Hub"
                          className="p-1.5 rounded-lg bg-[#131B2B] border border-[#283754] text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                        </button>

                        {/* Zoom Fullscreen */}
                        <button
                          type="button"
                          onClick={() => onOpenFullView(config.browserId)}
                          title="Zoom Fullscreen"
                          className="p-1.5 rounded-lg bg-[#131B2B] border border-[#283754] text-[#F8FAFC] hover:border-[#38BDF8] cursor-pointer"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>

                        {/* Edit Mobile Details */}
                        <button
                          type="button"
                          onClick={() => onEditProfile(config.browserId)}
                          title="Edit Mobile Details"
                          className="p-1.5 rounded-lg bg-[#131B2B] border border-[#283754] text-[#F59E0B] hover:border-[#F59E0B] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        {/* Mute / Unmute */}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProfile(config.browserId, { muted: !config.muted })
                          }
                          title={config.muted ? 'Unmute Audio' : 'Mute Audio'}
                          className={`p-1.5 rounded-lg bg-[#131B2B] border border-[#283754] cursor-pointer ${
                            config.muted ? 'text-[#F59E0B]' : 'text-[#94A3B8] hover:text-white'
                          }`}
                        >
                          {config.muted ? (
                            <VolumeX className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {/* Refresh */}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProfile(config.browserId, {
                              navigateUrl: runtime.primaryTabUrl,
                            })
                          }
                          title="Refresh Tab"
                          className="p-1.5 rounded-lg bg-[#131B2B] border border-[#283754] text-[#94A3B8] hover:text-white cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>

                        {/* Clone */}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            runSlot(config.browserId, () => onCloneProfile(config.browserId))
                          }
                          title="Clone Profile"
                          className="p-1.5 rounded-lg bg-[#131B2B] border border-[#283754] text-[#94A3B8] hover:text-[#38BDF8] cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        {/* Delete (opens confirmation dialog) */}
                        <button
                          type="button"
                          disabled={isBusy || slots.length <= 1}
                          onClick={() => setConfirmDeleteSlot(slot)}
                          title="Delete Profile"
                          className="p-1.5 rounded-lg bg-[#131B2B] border border-[#283754] text-[#94A3B8] hover:text-[#FF3B5C] hover:border-[#FF3B5C]/60 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* DELETE CONFIRMATION DIALOG */}
      {confirmDeleteSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070A11]/80 backdrop-blur-sm p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Delete Profile"
            className="w-full max-w-sm rounded-2xl bg-[#0C111C] border border-[#FF3B5C]/60 p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <h3 className="font-display text-sm font-bold text-[#F8FAFC]">
                Delete P{confirmDeleteSlot.config.slotNumber} · {confirmDeleteSlot.config.name}?
              </h3>
              <p className="text-xs text-[#94A3B8]">
                This stops any active automation on{' '}
                <span className="font-mono text-[#FF7A90]">
                  {confirmDeleteSlot.config.partition}
                </span>{' '}
                and permanently removes its saved configuration from SQLite WAL.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteSlot(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[#94A3B8] bg-[#131B2B] border border-[#283754] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteSlot.config.browserId;
                  setConfirmDeleteSlot(null);
                  await runSlot(id, () => onDeleteProfile(id));
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#FF3B5C] hover:bg-[#FB7185] text-white cursor-pointer"
              >
                Delete Profile
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
