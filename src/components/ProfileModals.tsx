import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Dices,
  ExternalLink,
  Globe,
  HardDrive,
  History,
  Info,
  KeyRound,
  Layers,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ACCENT_PALETTE,
  DEVICE_CATALOG,
  SITE_ORDER,
  SOCIAL_LOGINS_CATALOG,
  TASK_SITES,
  buildStealthForDeviceIndex,
} from '../../shared/platforms.ts';
import type {
  BrowserSlotFull,
  DeviceStealthProfile,
  SystemStats,
  TaskSite,
} from '../../shared/types.ts';

/* ============================================================================
 * 1. CREATE / EDIT PROFILE MODAL (with 1-Tap Amber Dice "New Identity" Randomizer)
 * ============================================================================ */
interface ProfileEditorModalProps {
  mode: 'create' | 'edit';
  slot?: BrowserSlotFull | null;
  existingSlots: BrowserSlotFull[];
  systemStats: SystemStats | null;
  onClose: () => void;
  onCreate?: (payload: {
    count: number;
    site: TaskSite | 'MIXED';
    deviceIndex?: number;
    customStealth?: Partial<DeviceStealthProfile>;
    accentColor?: string;
    proxyUrl?: string;
    namePrefix?: string;
  }) => Promise<void>;
  onSaveEdit?: (
    browserId: string,
    patch: {
      name?: string;
      site?: TaskSite;
      accentColor?: string;
      stealth?: Partial<DeviceStealthProfile>;
    }
  ) => Promise<void>;
}

export const ProfileEditorModal: React.FC<ProfileEditorModalProps> = ({
  mode,
  slot,
  existingSlots,
  systemStats,
  onClose,
  onCreate,
  onSaveEdit,
}) => {
  const initialSite: TaskSite = slot ? slot.config.site : 'PR_SOCIAL';
  const initialDeviceIndex = useMemo(() => {
    if (slot) {
      const idx = DEVICE_CATALOG.findIndex((d) => d.model === slot.config.stealth.deviceModel);
      return idx >= 0 ? idx : 0;
    }
    return existingSlots.length % DEVICE_CATALOG.length;
  }, [slot, existingSlots.length]);

  const initialStealth = slot
    ? slot.config.stealth
    : buildStealthForDeviceIndex(initialDeviceIndex).stealth;

  const [site, setSite] = useState<TaskSite | 'MIXED'>(initialSite);
  const [name, setName] = useState(
    slot ? slot.config.name : `${TASK_SITES[initialSite].shortName} #${existingSlots.length + 1}`
  );
  const [accentColor, setAccentColor] = useState(
    slot ? slot.config.accentColor : TASK_SITES.PR_SOCIAL.accentColor
  );
  const [batchCount, setBatchCount] = useState(1);
  const [deviceIndex, setDeviceIndex] = useState(initialDeviceIndex);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Device stealth fields
  const [brand, setBrand] = useState(initialStealth.brand);
  const [deviceModel, setDeviceModel] = useState(initialStealth.deviceModel);
  const [buildCode, setBuildCode] = useState(initialStealth.buildCode);
  const [androidVersion, setAndroidVersion] = useState(initialStealth.androidVersion);
  const [chromeVersion, setChromeVersion] = useState(initialStealth.chromeVersion);
  const [viewportWidth, setViewportWidth] = useState(initialStealth.viewportWidth);
  const [viewportHeight, setViewportHeight] = useState(initialStealth.viewportHeight);
  const [dpr, setDpr] = useState(initialStealth.dpr);
  const [ramGb, setRamGb] = useState(initialStealth.ramGb);
  const [cpuCores, setCpuCores] = useState(initialStealth.cpuCores);
  const [customUserAgent, setCustomUserAgent] = useState(initialStealth.customUserAgent ?? '');
  const [proxyUrl, setProxyUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyDevicePreset = (idx: number) => {
    const { stealth } = buildStealthForDeviceIndex(idx);
    setDeviceIndex(idx);
    setBrand(stealth.brand);
    setDeviceModel(stealth.deviceModel);
    setBuildCode(stealth.buildCode);
    setAndroidVersion(stealth.androidVersion);
    setChromeVersion(stealth.chromeVersion);
    setViewportWidth(stealth.viewportWidth);
    setViewportHeight(stealth.viewportHeight);
    setDpr(stealth.dpr);
    setRamGb(stealth.ramGb);
    setCpuCores(stealth.cpuCores);
    setCustomUserAgent('');
  };

  // 1-Tap Amber Dice "New Identity" Randomizer (prefers unused real Android device)
  const handleRandomizeIdentity = () => {
    const usedModels = new Set(existingSlots.map((s) => s.config.stealth.deviceModel));
    const unusedIndices = DEVICE_CATALOG.map((d, i) => ({ d, i }))
      .filter(({ d }) => !usedModels.has(d.model) && d.model !== deviceModel)
      .map(({ i }) => i);

    const pool =
      unusedIndices.length > 0
        ? unusedIndices
        : DEVICE_CATALOG.map((_, i) => i).filter((i) => i !== deviceIndex);
    const picked = pool[Math.floor(Math.random() * pool.length)] ?? 0;
    applyDevicePreset(picked);
  };

  const handleSitePick = (nextSite: TaskSite | 'MIXED') => {
    setSite(nextSite);
    if (nextSite !== 'MIXED') {
      setAccentColor(TASK_SITES[nextSite].accentColor);
      if (mode === 'create') {
        setName(`${TASK_SITES[nextSite].shortName} #${existingSlots.length + 1}`);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const majorChrome = chromeVersion.split('.')[0] || '131';
      const generatedUa = `Mozilla/5.0 (Linux; Android ${androidVersion}; ${buildCode}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Mobile Safari/537.36`;
      const customStealth: Partial<DeviceStealthProfile> = {
        brand,
        deviceModel,
        buildCode,
        androidVersion,
        chromeVersion,
        viewportWidth: Number(viewportWidth) || 360,
        viewportHeight: Number(viewportHeight) || 800,
        dpr: Number(dpr) || 3,
        ramGb: Number(ramGb) || 8,
        cpuCores: Number(cpuCores) || 8,
        userAgent: generatedUa,
        customUserAgent: customUserAgent.trim() || undefined,
        secChUa: `"Chromium";v="${majorChrome}", "Google Chrome";v="${majorChrome}", "Not?A_Brand";v="99"`,
      };

      if (mode === 'create' && onCreate) {
        await onCreate({
          count: Math.max(1, Math.min(50, batchCount)),
          site,
          deviceIndex,
          customStealth,
          accentColor,
          proxyUrl: proxyUrl.trim() || undefined,
          namePrefix: name.trim() || undefined,
        });
      } else if (mode === 'edit' && slot && onSaveEdit) {
        await onSaveEdit(slot.config.browserId, {
          name: name.trim() || slot.config.name,
          site: site === 'MIXED' ? slot.config.site : site,
          accentColor,
          stealth: customStealth,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070A11]/80 backdrop-blur-sm p-3 sm:p-4">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'create' ? 'Create New Mobile Profile' : 'Edit Mobile Profile'}
        className="w-full max-w-xl max-h-[92vh] overflow-hidden rounded-2xl bg-[#0C111C] border border-[#283754] shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="profile-header-neon px-5 py-4 border-b border-[#283754] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#38BDF8] flex items-center justify-center">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
                {mode === 'create'
                  ? 'Create Isolated Mobile Profile'
                  : `Edit Mobile Details · P${slot?.config.slotNumber}`}
              </h2>
              <p className="text-[11px] font-mono text-[#94A3B8]">
                {mode === 'create'
                  ? `Dedicated SQLite partition · ${existingSlots.length} active slots`
                  : slot?.config.partition}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* 1-Tap Amber Dice "New Identity" Randomizer */}
            <button
              type="button"
              onClick={handleRandomizeIdentity}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 border border-[#F59E0B]/60 text-[#F59E0B] transition-colors cursor-pointer"
              title="Randomly pick an unused real Android device fingerprint"
            >
              <Dices className="w-3.5 h-3.5" />
              New Identity
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="lock-surface-red rounded-xl px-3.5 py-2.5 text-xs text-[#FF7A90]">
              {error}
            </div>
          )}

          {/* Active Identity Preview Pill */}
          <div className="rounded-xl bg-[#131B2B] border border-[#283754] p-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#F8FAFC] truncate">
                {deviceModel} <span className="font-mono text-[#38BDF8]">({buildCode})</span>
              </div>
              <div className="text-[11px] font-mono text-[#94A3B8]">
                Android {androidVersion} · {ramGb}GB RAM · {cpuCores}c · {viewportWidth}×
                {viewportHeight} ({dpr}x) · Chrome {chromeVersion}
              </div>
            </div>
            <span
              className="w-4 h-4 rounded-full shrink-0 border border-white/25"
              style={{ backgroundColor: accentColor }}
            />
          </div>

          {/* Profile Name + Optional Batch Count */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className={mode === 'create' ? 'sm:col-span-2 space-y-1' : 'sm:col-span-3 space-y-1'}>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Profile Name {mode === 'create' && batchCount > 1 ? '(Prefix)' : ''}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl bg-[#070A11] border border-[#283754] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            {mode === 'create' && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Batch Count
                </label>
                <div className="flex items-center gap-1">
                  {[1, 5, 10, 20].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setBatchCount(n)}
                      className={`flex-1 py-2 rounded-lg text-xs font-mono font-bold border cursor-pointer ${
                        batchCount === n
                          ? 'bg-[#38BDF8] border-[#38BDF8] text-[#070A11]'
                          : 'bg-[#131B2B] border-[#283754] text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      +{n}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 2-Column Platform Selector */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Target Earning Site
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {SITE_ORDER.map((s) => {
                const def = TASK_SITES[s];
                const selected = site === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => handleSitePick(s)}
                    className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#0C223B] border-[#38BDF8] text-[#F8FAFC]'
                        : 'bg-[#131B2B] border-[#1D2940] text-[#94A3B8] hover:border-[#283754]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: def.accentColor }}
                      />
                      <span className="text-xs font-bold truncate">{def.name}</span>
                    </div>
                    <div className="text-[10px] font-mono text-[#64748B] mt-0.5">
                      {def.tasks.length} tasks
                    </div>
                  </button>
                );
              })}
              {mode === 'create' && batchCount > 1 && (
                <button
                  type="button"
                  onClick={() => handleSitePick('MIXED')}
                  className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                    site === 'MIXED'
                      ? 'bg-[#0C223B] border-[#00F5B8] text-[#F8FAFC]'
                      : 'bg-[#131B2B] border-[#1D2940] text-[#94A3B8] hover:border-[#283754]'
                  }`}
                >
                  <div className="text-xs font-bold">Auto Mix (All 6)</div>
                  <div className="text-[10px] font-mono text-[#64748B] mt-0.5">Round-robin</div>
                </button>
              )}
            </div>
          </div>

          {/* Accent Color Swatch Picker */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Profile Accent Color
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENT_PALETTE.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setAccentColor(hex)}
                  aria-label={`Select accent color ${hex}`}
                  className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center cursor-pointer transition-transform ${
                    accentColor === hex ? 'border-white scale-110' : 'border-transparent opacity-80'
                  }`}
                  style={{ backgroundColor: hex }}
                >
                  {accentColor === hex && <Check className="w-3.5 h-3.5 text-[#070A11]" />}
                </button>
              ))}
            </div>
          </div>

          {/* PC Capacity Readout on Create */}
          {mode === 'create' && systemStats && (
            <div className="rounded-xl bg-[#070A11] border border-[#1D2940] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#94A3B8]">
              <span className="flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#38BDF8]" />
                CPU {systemStats.cpuPercent}% ({systemStats.cpuCores}c)
              </span>
              <span className="flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-[#00F5B8]" />
                RAM {systemStats.ramUsedGb}/{systemStats.ramTotalGb}GB
              </span>
              <span className="text-[#00E5FF]">
                Rec. active: ~{systemStats.recommendedMaxActive}
              </span>
            </div>
          )}

          {/* Expandable Advanced Device Settings */}
          <div className="rounded-xl border border-[#283754] bg-[#131B2B] overflow-hidden">
            <button
              type="button"
              onClick={() => setAdvancedOpen((o) => !o)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-[#F8FAFC] hover:bg-[#1A253A] cursor-pointer"
            >
              <span>Advanced Device &amp; Fingerprint Settings</span>
              {advancedOpen ? (
                <ChevronUp className="w-4 h-4 text-[#94A3B8]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#94A3B8]" />
              )}
            </button>

            {advancedOpen && (
              <div className="p-3.5 border-t border-[#283754] space-y-3 bg-[#0C111C]">
                <div className="space-y-1">
                  <label className="text-[10px] font-mono uppercase text-[#64748B]">
                    Android Device Preset
                  </label>
                  <select
                    value={deviceIndex}
                    onChange={(e) => applyDevicePreset(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-xs text-[#F8FAFC]"
                  >
                    {DEVICE_CATALOG.map((d, i) => (
                      <option key={d.code} value={i}>
                        {d.model} ({d.code}) · Android {d.android} · {d.ramGb}GB · {d.w}×{d.h}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">Brand</label>
                    <input
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[#F8FAFC]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">Model</label>
                    <input
                      value={deviceModel}
                      onChange={(e) => setDeviceModel(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[#F8FAFC]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">Build Code</label>
                    <input
                      value={buildCode}
                      onChange={(e) => setBuildCode(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[#F8FAFC] font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">Android OS</label>
                    <input
                      value={androidVersion}
                      onChange={(e) => setAndroidVersion(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[#F8FAFC] font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">Chrome Version</label>
                    <input
                      value={chromeVersion}
                      onChange={(e) => setChromeVersion(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[#F8FAFC] font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">RAM (GB) / Cores</label>
                    <div className="grid grid-cols-2 gap-1">
                      <input
                        type="number"
                        min={4}
                        max={24}
                        value={ramGb}
                        onChange={(e) => setRamGb(Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[#F8FAFC] font-mono"
                      />
                      <input
                        type="number"
                        min={4}
                        max={16}
                        value={cpuCores}
                        onChange={(e) => setCpuCores(Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[#F8FAFC] font-mono"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">Width (px)</label>
                    <input
                      type="number"
                      value={viewportWidth}
                      onChange={(e) => setViewportWidth(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[#F8FAFC] font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">Height (px)</label>
                    <input
                      type="number"
                      value={viewportHeight}
                      onChange={(e) => setViewportHeight(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[#F8FAFC] font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">DPR</label>
                    <input
                      type="number"
                      step="0.25"
                      value={dpr}
                      onChange={(e) => setDpr(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[#F8FAFC] font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-mono text-[#64748B]">
                    Custom User-Agent Override (optional)
                  </label>
                  <input
                    type="text"
                    value={customUserAgent}
                    onChange={(e) => setCustomUserAgent(e.target.value)}
                    placeholder="Leave blank to use authentic Android Chrome Mobile UA"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[11px] font-mono text-[#F8FAFC]"
                  />
                </div>

                {mode === 'create' && (
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">
                      Initial Proxy URL (optional)
                    </label>
                    <input
                      type="text"
                      value={proxyUrl}
                      onChange={(e) => setProxyUrl(e.target.value)}
                      placeholder="socks5://user:pass@host:port"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-[11px] font-mono text-[#F8FAFC]"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#081324] border-t border-[#283754] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-[#94A3B8] hover:text-white bg-[#131B2B] border border-[#283754] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-extrabold text-[#070A11] bg-gradient-to-r from-[#38BDF8] to-[#00F5B8] hover:brightness-110 disabled:opacity-50 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            {mode === 'create'
              ? `Create ${batchCount} Profile${batchCount === 1 ? '' : 's'}`
              : 'Save Mobile Details'}
          </button>
        </div>
      </form>
    </div>
  );
};

/* ============================================================================
 * 2. PER-PROFILE PROXY MANAGER MODAL (Test & Connect + Disconnect)
 * ============================================================================ */
interface ProxyManagerModalProps {
  slot: BrowserSlotFull;
  onClose: () => void;
  onTestAndConnect: (
    browserId: string,
    payload: {
      protocol: 'http' | 'https' | 'socks5';
      host: string;
      port: string;
      username?: string;
      password?: string;
    }
  ) => Promise<void>;
  onDisconnect: (browserId: string) => Promise<void>;
}

export const ProxyManagerModal: React.FC<ProxyManagerModalProps> = ({
  slot,
  onClose,
  onTestAndConnect,
  onDisconnect,
}) => {
  const { config } = slot;
  const [protocol, setProtocol] = useState<'http' | 'https' | 'socks5'>(
    config.proxyConfig?.protocol || 'socks5'
  );
  const [host, setHost] = useState(config.proxyConfig?.host || '');
  const [port, setPort] = useState(config.proxyConfig?.port || '1080');
  const [username, setUsername] = useState(config.proxyConfig?.username || '');
  const [password, setPassword] = useState(config.proxyConfig?.password || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!host.trim() || !port.trim()) {
      setError('Enter both proxy host and port.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onTestAndConnect(config.browserId, {
        protocol,
        host: host.trim(),
        port: port.trim(),
        username: username.trim() || undefined,
        password: password.trim() || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Proxy connection test failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDisconnect(config.browserId);
      setHost('');
      setUsername('');
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  const connected = config.proxyConfig?.connected && config.proxyConfig?.exitIp;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070A11]/80 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Proxy Manager for P${config.slotNumber}`}
        className="w-full max-w-md rounded-2xl bg-[#0C111C] border border-[#283754] shadow-2xl overflow-hidden"
      >
        <div className="profile-header-neon px-5 py-4 border-b border-[#283754] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-[#38BDF8]" />
            <div>
              <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
                Proxy Manager · P{config.slotNumber}
              </h2>
              <p className="text-[11px] font-mono text-[#94A3B8]">{config.partition}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleTest} className="p-5 space-y-4">
          {connected ? (
            <div className="lock-surface-green rounded-xl p-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Wifi className="w-4 h-4 text-[#10D97B]" />
                <div>
                  <div className="text-xs font-bold text-[#5CF2A8] font-mono">
                    {config.proxyConfig.countryFlag} {config.proxyConfig.exitIp} (
                    {config.proxyConfig.countryCode})
                  </div>
                  <div className="text-[10px] font-mono text-[#94A3B8]">
                    {config.proxyConfig.protocol.toUpperCase()} · {config.proxyConfig.latencyMs}ms
                    verified
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleDisconnect}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#FF3B5C]/25 border border-[#FF3B5C]/60 text-[#FF7A90] hover:bg-[#FF3B5C]/35 cursor-pointer"
              >
                Disconnect
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-[#131B2B] border border-[#1D2940] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#94A3B8]">
              <WifiOff className="w-4 h-4 text-[#64748B]" />
              <span>Direct IP (No isolated proxy connected on this partition)</span>
            </div>
          )}

          {error && (
            <div className="lock-surface-red rounded-xl px-3.5 py-2 text-xs text-[#FF7A90]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5">
            {(['socks5', 'http', 'https'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setProtocol(p)}
                className={`py-2 rounded-xl text-xs font-mono font-bold uppercase border cursor-pointer ${
                  protocol === p
                    ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#38BDF8]'
                    : 'bg-[#131B2B] border-[#283754] text-[#94A3B8]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2 space-y-1">
              <label className="text-[10px] font-mono uppercase text-[#64748B]">Host / IP</label>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="45.142.212.61"
                className="w-full px-3 py-2 rounded-xl bg-[#070A11] border border-[#283754] text-xs font-mono text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-mono uppercase text-[#64748B]">Port</label>
              <input
                type="text"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                placeholder="1080"
                className="w-full px-3 py-2 rounded-xl bg-[#070A11] border border-[#283754] text-xs font-mono text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[10px] font-mono uppercase text-[#64748B]">
                Username (opt)
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#070A11] border border-[#283754] text-xs font-mono text-[#F8FAFC]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-mono uppercase text-[#64748B]">
                Password (opt)
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#070A11] border border-[#283754] text-xs font-mono text-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-[#94A3B8] bg-[#131B2B] border border-[#283754] cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold text-[#070A11] bg-gradient-to-r from-[#00F5B8] to-[#38BDF8] hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              {busy ? 'Testing…' : 'Test & Connect'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. SOCIAL LOGINS QUICK HUB MODAL (All 11 Networks)
 * ============================================================================ */
interface SocialLoginsModalProps {
  slot: BrowserSlotFull;
  onClose: () => void;
  onUpdateProfile: (browserId: string, patch: Record<string, unknown>) => Promise<void>;
  onFlashNotice: (msg: string) => void;
}

export const SocialLoginsModal: React.FC<SocialLoginsModalProps> = ({
  slot,
  onClose,
  onUpdateProfile,
  onFlashNotice,
}) => {
  const { config } = slot;
  const connectedCount = SOCIAL_LOGINS_CATALOG.filter((n) => config.socialLogins[n.key]).length;

  const toggleLogin = async (networkKey: string, networkName: string) => {
    const nextVal = !config.socialLogins[networkKey];
    await onUpdateProfile(config.browserId, {
      socialLogins: { ...config.socialLogins, [networkKey]: nextVal },
    });
    onFlashNotice(
      `P${config.slotNumber} · ${networkName} marked ${nextVal ? 'Signed In' : 'Signed Out'}`
    );
  };

  const openLoginPage = async (url: string, networkName: string) => {
    await onUpdateProfile(config.browserId, { navigateUrl: url });
    onFlashNotice(`Opened ${networkName} login inside P${config.slotNumber} (${config.partition})`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070A11]/80 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Social Logins for P${config.slotNumber}`}
        className="w-full max-w-xl max-h-[88vh] rounded-2xl bg-[#0C111C] border border-[#283754] shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="profile-header-neon px-5 py-4 border-b border-[#283754] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-[#38BDF8]" />
            <div>
              <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
                Social Logins Hub · P{config.slotNumber} ({config.name})
              </h2>
              <p className="text-[11px] font-mono text-[#94A3B8]">
                {config.partition} · {connectedCount}/{SOCIAL_LOGINS_CATALOG.length} networks signed
                in
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {SOCIAL_LOGINS_CATALOG.map((net) => {
            const signedIn = Boolean(config.socialLogins[net.key]);
            return (
              <div
                key={net.key}
                className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                  signedIn
                    ? 'lock-surface-green'
                    : 'bg-[#131B2B] border-[#1D2940] hover:border-[#283754]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: net.color }}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#F8FAFC] truncate">{net.name}</div>
                    <div className="text-[10px] font-mono text-[#94A3B8]">
                      {signedIn ? 'Session Active' : 'Not Signed In'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openLoginPage(net.url, net.name)}
                    title={`Open ${net.name} login in P${config.slotNumber}`}
                    className="p-1.5 rounded-lg bg-[#0C111C] border border-[#283754] text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleLogin(net.key, net.name)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                      signedIn
                        ? 'bg-[#10D97B]/20 border-[#10D97B]/50 text-[#5CF2A8]'
                        : 'bg-[#1A253A] border-[#283754] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {signedIn ? 'Active' : 'Sign In'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. TABS, BOOKMARKS, HISTORY & FIND-IN-PAGE SHEET
 * ============================================================================ */
interface TabsBookmarksModalProps {
  slot: BrowserSlotFull;
  onClose: () => void;
  onUpdateProfile: (browserId: string, patch: Record<string, unknown>) => Promise<void>;
  onFlashNotice: (msg: string) => void;
}

export const TabsBookmarksModal: React.FC<TabsBookmarksModalProps> = ({
  slot,
  onClose,
  onUpdateProfile,
  onFlashNotice,
}) => {
  const { config, runtime } = slot;
  const [tab, setTab] = useState<'TABS' | 'BOOKMARKS' | 'HISTORY' | 'FIND'>('TABS');
  const [findQuery, setFindQuery] = useState('');

  const handleNewTab = async () => {
    const nextTabs = [
      ...config.tabs.map((t) => ({ ...t, active: false })),
      {
        id: `tab-${Date.now()}`,
        url: TASK_SITES[config.site].entryUrl,
        title: `${TASK_SITES[config.site].shortName} Tab`,
        active: true,
      },
    ];
    await onUpdateProfile(config.browserId, { tabs: nextTabs });
  };

  const handleCloseTab = async (tabId: string) => {
    if (config.tabs.length <= 1) return;
    const remaining = config.tabs.filter((t) => t.id !== tabId);
    if (!remaining.some((t) => t.active)) remaining[0].active = true;
    await onUpdateProfile(config.browserId, { tabs: remaining });
  };

  const handleActivateTab = async (tabId: string, url: string) => {
    const nextTabs = config.tabs.map((t) => ({ ...t, active: t.id === tabId }));
    await onUpdateProfile(config.browserId, { tabs: nextTabs, navigateUrl: url });
    onClose();
  };

  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return [];
    return TASK_SITES[config.site].tasks.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.network.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
    );
  }, [findQuery, config.site]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070A11]/80 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Browser Sheet for P${config.slotNumber}`}
        className="w-full max-w-lg max-h-[85vh] rounded-2xl bg-[#0C111C] border border-[#283754] shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="profile-header-neon px-5 py-3.5 border-b border-[#283754] flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
              P{config.slotNumber} · Tabs, Bookmarks &amp; History
            </h2>
            <p className="text-[11px] font-mono text-[#94A3B8]">{config.partition}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-4 pt-3 flex items-center gap-1 border-b border-[#1D2940]">
          {[
            { id: 'TABS' as const, label: `Tabs (${config.tabs.length})`, icon: Layers },
            { id: 'BOOKMARKS' as const, label: `Bookmarks (${config.bookmarks.length})`, icon: Bookmark },
            { id: 'HISTORY' as const, label: `History (${config.history.length})`, icon: History },
            { id: 'FIND' as const, label: 'Find', icon: Search },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  tab === item.id
                    ? 'border-[#38BDF8] text-[#38BDF8]'
                    : 'border-transparent text-[#94A3B8] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {tab === 'TABS' && (
            <>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleNewTab}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#38BDF8] text-[#070A11] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Tab
                </button>
              </div>
              {config.tabs.map((t) => (
                <div
                  key={t.id}
                  className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                    t.active ? 'bg-[#0C223B] border-[#38BDF8]' : 'bg-[#131B2B] border-[#1D2940]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleActivateTab(t.id, t.url)}
                    className="min-w-0 text-left flex-1 cursor-pointer"
                  >
                    <div className="text-xs font-bold text-[#F8FAFC] truncate">{t.title}</div>
                    <div className="text-[10px] font-mono text-[#94A3B8] truncate">{t.url}</div>
                  </button>
                  {config.tabs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleCloseTab(t.id)}
                      className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#FF3B5C] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {runtime.workerTab.isOpen && (
                <div className="rounded-xl p-3 border border-[#00F5B8]/50 bg-[#0A2E20]/50">
                  <div className="text-xs font-bold text-[#00F5B8]">
                    Tab 2 Worker · {runtime.workerTab.title}
                  </div>
                  <div className="text-[10px] font-mono text-[#94A3B8] truncate">
                    {runtime.workerTab.url}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'BOOKMARKS' &&
            (config.bookmarks.length === 0 ? (
              <p className="text-xs text-[#64748B] text-center py-8">
                No bookmarks yet. Tap the Star icon in the 3-dot menu to bookmark pages.
              </p>
            ) : (
              config.bookmarks.map((b) => (
                <div
                  key={b.url}
                  className="rounded-xl p-3 bg-[#131B2B] border border-[#1D2940] flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={async () => {
                      await onUpdateProfile(config.browserId, { navigateUrl: b.url });
                      onClose();
                    }}
                    className="min-w-0 text-left flex-1 cursor-pointer"
                  >
                    <div className="text-xs font-bold text-[#F8FAFC] truncate">{b.title}</div>
                    <div className="text-[10px] font-mono text-[#38BDF8] truncate">{b.url}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProfile(config.browserId, {
                        bookmarks: config.bookmarks.filter((x) => x.url !== b.url),
                      })
                    }
                    className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#FF3B5C] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            ))}

          {tab === 'HISTORY' &&
            (config.history.length === 0 ? (
              <p className="text-xs text-[#64748B] text-center py-8">No browsing history yet.</p>
            ) : (
              config.history.map((h, idx) => (
                <button
                  key={`${h.url}-${idx}`}
                  type="button"
                  onClick={async () => {
                    await onUpdateProfile(config.browserId, { navigateUrl: h.url });
                    onFlashNotice(`Opened ${h.url} in P${config.slotNumber}`);
                    onClose();
                  }}
                  className="w-full rounded-xl p-3 bg-[#131B2B] border border-[#1D2940] hover:border-[#38BDF8] flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#F8FAFC] truncate">{h.title}</div>
                    <div className="text-[10px] font-mono text-[#94A3B8] truncate">{h.url}</div>
                  </div>
                  <span className="text-[10px] font-mono text-[#64748B] shrink-0 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {new Date(h.visitedAt).toLocaleTimeString()}
                  </span>
                </button>
              ))
            ))}

          {tab === 'FIND' && (
            <div className="space-y-3">
              <input
                type="text"
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                autoFocus
                placeholder="Find text or task inside current page…"
                className="w-full px-3 py-2 rounded-xl bg-[#070A11] border border-[#283754] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8]"
              />
              {findQuery.trim() && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono text-[#94A3B8]">
                    {findMatches.length} match{findMatches.length === 1 ? '' : 'es'} on{' '}
                    {TASK_SITES[config.site].name}
                  </div>
                  {findMatches.map((m) => (
                    <div
                      key={m.key}
                      className="rounded-lg p-2.5 bg-[#131B2B] border border-[#38BDF8]/40 text-xs"
                    >
                      <div className="font-bold text-[#00E5FF]">{m.label}</div>
                      <div className="text-[11px] text-[#94A3B8]">{m.description}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. ABOUT DEVELOPER MODAL
 * ============================================================================ */
export const AboutDeveloperModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070A11]/80 backdrop-blur-sm p-4">
    <div
      role="dialog"
      aria-modal="true"
      aria-label="About Developer"
      className="w-full max-w-md rounded-2xl bg-[#0C111C] border border-[#283754] shadow-2xl overflow-hidden"
    >
      <div className="profile-header-neon px-5 py-4 border-b border-[#283754] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#38BDF8] via-[#6366F1] to-[#A78BFA] flex items-center justify-center font-display font-extrabold text-white">
            24
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
              24moneybd - Multi Mobile Browser Pro
            </h2>
            <p className="text-[11px] font-mono text-[#00E5FF]">Windows 11 Desktop Edition v2.4</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 space-y-3 text-xs text-[#94A3B8]">
        <p className="text-[#F8FAFC] leading-relaxed">
          Multi-profile mobile browser &amp; automation suite featuring strict per-profile
          isolation, dual-layer Red/Green safety locks, PR Social Surfing with On-Device 5-Tech
          Zero-Guess Shape Captcha Solver, per-profile proxy routing, and 24/7 watchdogs.
        </p>
        <div className="rounded-xl bg-[#131B2B] border border-[#1D2940] p-3 font-mono text-[11px] space-y-1">
          <div className="flex justify-between">
            <span className="text-[#64748B]">Developer</span>
            <span className="text-[#00F5B8] font-bold">24moneybd Team</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#64748B]">Platforms</span>
            <span className="text-[#F8FAFC]">6 Sites · 22 Tasks</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#64748B]">Storage Engine</span>
            <span className="text-[#38BDF8]">SQLite WAL Isolated</span>
          </div>
        </div>
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#38BDF8] text-[#070A11] cursor-pointer"
          >
            <Info className="w-3.5 h-3.5" />
            Done
          </button>
        </div>
      </div>
    </div>
  </div>
);
