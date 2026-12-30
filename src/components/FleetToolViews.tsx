import React, { useState } from 'react';
import {
  Check,
  Globe,
  Lock,
  LockOpen,
  Play,
  SlidersHorizontal,
  Smartphone,
  Square,
  Wifi,
} from 'lucide-react';
import { DEVICE_CATALOG, SITE_ORDER, TASK_SITES } from '../../shared/platforms.ts';
import type { AutomationMode, BrowserSlotFull, TaskSite } from '../../shared/types.ts';

/* =========================================================================
 * 1. AUTOMATION FLEET MATRIX VIEW (Sidebar -> Automation)
 * ========================================================================= */
interface AutomationFleetViewProps {
  slots: BrowserSlotFull[];
  onOpenHub: (browserId: string) => void;
  onUpdateConfig: (
    browserId: string,
    patch: {
      site?: TaskSite;
      mode?: AutomationMode;
      automationLocked?: boolean;
    }
  ) => Promise<void>;
  onStartBrowser: (browserId: string) => Promise<void>;
  onStopBrowser: (browserId: string) => Promise<void>;
}

export const AutomationFleetView: React.FC<AutomationFleetViewProps> = ({
  slots,
  onOpenHub,
  onUpdateConfig,
  onStartBrowser,
  onStopBrowser,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#F8FAFC]">
            Multi-Platform Automation &amp; Safety Lock Matrix
          </h2>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Configure each isolated profile&apos;s site, Single/Multi mode, and Red/Green Master
            Lock independently.
          </p>
        </div>
        <div className="text-xs font-mono text-[#94A3B8] tabular-nums">
          <span className="text-[#00F5B8] font-bold">
            {slots.filter((s) => s.runtime.running).length} running
          </span>{' '}
          ·{' '}
          <span className="text-[#FF3B5C] font-bold">
            {slots.filter((s) => s.config.automationLocked).length} locked
          </span>
        </div>
      </div>

      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] overflow-hidden">
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#131B2B] z-10 border-b border-[#283754]">
              <tr className="text-[11px] font-mono text-[#94A3B8]">
                <th className="py-3 px-4 font-semibold">Profile</th>
                <th className="py-3 px-4 font-semibold">Assigned Platform</th>
                <th className="py-3 px-4 font-semibold">Mode</th>
                <th className="py-3 px-4 font-semibold">Enabled / Locked Tasks</th>
                <th className="py-3 px-4 font-semibold">Master Lock</th>
                <th className="py-3 px-4 font-semibold text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2940] text-xs">
              {slots.map(({ config, runtime }) => {
                const isBusy = busyId === config.browserId;
                return (
                  <tr key={config.browserId} className="hover:bg-[#131B2B]/60">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#F8FAFC]">
                        P{config.slotNumber} · {config.name}
                      </div>
                      <div className="text-[11px] font-mono text-[#64748B]">{config.partition}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={config.site}
                        disabled={isBusy}
                        onChange={async (e) => {
                          setBusyId(config.browserId);
                          try {
                            await onUpdateConfig(config.browserId, {
                              site: e.target.value as TaskSite,
                            });
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-xs text-[#F8FAFC] cursor-pointer"
                      >
                        {SITE_ORDER.map((s) => (
                          <option key={s} value={s}>
                            {TASK_SITES[s].name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(config.browserId);
                          try {
                            await onUpdateConfig(config.browserId, {
                              mode: config.mode === 'SINGLE' ? 'MULTI' : 'SINGLE',
                            });
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#131B2B] border border-[#283754] text-xs font-semibold text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer"
                      >
                        {config.mode === 'SINGLE' ? 'Single Mode' : 'Multi Mode'}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 tabular-nums font-mono">
                      <span className="text-[#10D97B] font-bold">
                        {config.enabledTaskKeys.length} ON
                      </span>
                      <span className="text-[#283754] mx-1.5">·</span>
                      <span className="text-[#FF3B5C] font-bold">
                        {config.lockedTaskKeys.length} LOCKED
                      </span>
                    </td>
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(config.browserId);
                          try {
                            await onUpdateConfig(config.browserId, {
                              automationLocked: !config.automationLocked,
                            });
                          } finally {
                            setBusyId(null);
                          }
                        }}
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
                            UNLOCKED
                          </>
                        )}
                      </button>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenHub(config.browserId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#131B2B] hover:bg-[#1A253A] border border-[#283754] text-[#38BDF8] text-xs font-bold cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          Hub
                        </button>
                        {!runtime.running ? (
                          <button
                            type="button"
                            disabled={isBusy || config.automationLocked}
                            onClick={() => onStartBrowser(config.browserId)}
                            className="p-1.5 rounded-lg bg-[#00F5B8] hover:bg-[#10D97B] text-[#070A11] disabled:bg-[#131B2B] disabled:text-[#64748B] cursor-pointer"
                            title="Start slot"
                          >
                            <Play className="w-3 h-3 fill-current" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onStopBrowser(config.browserId)}
                            className="p-1.5 rounded-lg bg-[#FF3B5C] hover:bg-[#FB7185] text-white cursor-pointer"
                            title="Stop slot"
                          >
                            <Square className="w-3 h-3 fill-current" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
 * 2. PROXY MANAGER VIEW (Sidebar -> Proxy)
 * ========================================================================= */
interface ProxyManagerViewProps {
  slots: BrowserSlotFull[];
  onSaveProxy: (browserId: string, proxyUrl: string) => Promise<void>;
  onOpenProxyModal: (browserId: string) => void;
}

export const ProxyManagerView: React.FC<ProxyManagerViewProps> = ({
  slots,
  onSaveProxy,
  onOpenProxyModal,
}) => {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savedId, setSavedId] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#F8FAFC] flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#38BDF8]" />
            Per-Partition Isolated Proxy Manager
          </h2>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Connect dedicated HTTP, HTTPS, or SOCKS5 proxies per profile with live IP/country
            verification.
          </p>
        </div>
        <span className="text-xs font-mono text-[#00F5B8] tabular-nums">
          {slots.filter((s) => s.config.proxyConfig?.connected).length} / {slots.length} connected
        </span>
      </div>

      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] overflow-hidden">
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#131B2B] z-10 border-b border-[#283754]">
              <tr className="text-[11px] font-mono text-[#94A3B8]">
                <th className="py-3 px-4 font-semibold w-[170px]">Profile</th>
                <th className="py-3 px-4 font-semibold w-[160px]">Verified Status</th>
                <th className="py-3 px-4 font-semibold">Quick Endpoint</th>
                <th className="py-3 px-4 font-semibold text-right w-[180px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2940] text-xs">
              {slots.map(({ config }) => {
                const value = drafts[config.browserId] ?? config.proxyUrl;
                const isDirty = value !== config.proxyUrl;
                const connected = Boolean(
                  config.proxyConfig?.enabled &&
                    config.proxyConfig?.connected &&
                    config.proxyConfig?.host?.trim() &&
                    config.proxyConfig?.exitIp?.trim()
                );
                return (
                  <tr key={config.browserId} className="hover:bg-[#131B2B]/50">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#F8FAFC]">
                        P{config.slotNumber} · {config.name}
                      </div>
                      <div className="text-[10.5px] font-mono text-[#64748B]">
                        {config.partition}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px]">
                      {connected ? (
                        <span className="inline-flex items-center gap-1.5 text-[#5CF2A8]">
                          <Wifi className="w-3.5 h-3.5 text-[#10D97B]" />
                          {config.proxyConfig.countryFlag} {config.proxyConfig.exitIp}
                        </span>
                      ) : (
                        <span className="text-[#64748B]">Direct IP</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="text"
                        value={value}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [config.browserId]: e.target.value }))
                        }
                        placeholder="socks5://user:pass@host:1080"
                        className="w-full px-3 py-1.5 rounded-lg bg-[#070A11] border border-[#1D2940] text-xs font-mono text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
                      />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenProxyModal(config.browserId)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#131B2B] hover:bg-[#1A253A] border border-[#283754] text-[#38BDF8] cursor-pointer"
                        >
                          Test &amp; Setup
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onSaveProxy(config.browserId, value);
                            setSavedId(config.browserId);
                            setTimeout(
                              () => setSavedId((c) => (c === config.browserId ? null : c)),
                              1800
                            );
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                            savedId === config.browserId
                              ? 'lock-surface-green text-[#5CF2A8]'
                              : isDirty
                                ? 'bg-[#38BDF8] text-[#070A11]'
                                : 'bg-[#131B2B] border border-[#283754] text-[#94A3B8]'
                          }`}
                        >
                          {savedId === config.browserId ? (
                            <>
                              <Check className="w-3 h-3" />
                              Saved
                            </>
                          ) : (
                            'Save'
                          )}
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
    </div>
  );
};

/* =========================================================================
 * 3. USER-AGENT & MOBILE STEALTH VIEW (Sidebar -> User-Agent)
 * ========================================================================= */
interface UserAgentManagerViewProps {
  slots: BrowserSlotFull[];
  onAssignDevicePreset: (browserId: string, deviceIndex: number) => Promise<void>;
}

export const UserAgentManagerView: React.FC<UserAgentManagerViewProps> = ({
  slots,
  onAssignDevicePreset,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] p-4 flex items-center justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-[#F8FAFC] flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#38BDF8]" />
            Android Mobile Stealth &amp; User-Agent Matrix
          </h2>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Matching User-Agent, Sec-CH-UA client hints, viewport DPR, muted autoplay, and{' '}
            <span className="font-mono text-[#00F5B8]">navigator.webdriver = false</span>.
          </p>
        </div>
      </div>

      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] overflow-hidden">
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#131B2B] z-10 border-b border-[#283754]">
              <tr className="text-[11px] font-mono text-[#94A3B8]">
                <th className="py-3 px-4 font-semibold w-[160px]">Profile</th>
                <th className="py-3 px-4 font-semibold w-[235px]">Android Device Preset</th>
                <th className="py-3 px-4 font-semibold w-[145px]">Specs · DPR</th>
                <th className="py-3 px-4 font-semibold">User-Agent String</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2940] text-xs">
              {slots.map(({ config }) => {
                const matchedIdx = DEVICE_CATALOG.findIndex(
                  (d) => d.model === config.stealth.deviceModel
                );
                return (
                  <tr key={config.browserId} className="hover:bg-[#131B2B]/50">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#F8FAFC]">
                        P{config.slotNumber} · {config.name}
                      </div>
                      <div className="text-[10.5px] font-mono text-[#64748B]">
                        {config.partition}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={matchedIdx >= 0 ? matchedIdx : 0}
                        disabled={busyId === config.browserId}
                        onChange={async (e) => {
                          setBusyId(config.browserId);
                          try {
                            await onAssignDevicePreset(config.browserId, Number(e.target.value));
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-xs text-[#F8FAFC] cursor-pointer"
                      >
                        {DEVICE_CATALOG.map((d, idx) => (
                          <option key={d.code} value={idx}>
                            {d.model} ({d.w}×{d.h})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#38BDF8] tabular-nums whitespace-nowrap">
                      {config.stealth.ramGb}GB · {config.stealth.viewportWidth}×
                      {config.stealth.viewportHeight} · {config.stealth.dpr}x
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[10.5px] text-[#94A3B8] break-all">
                      {config.stealth.customUserAgent || config.stealth.userAgent}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
