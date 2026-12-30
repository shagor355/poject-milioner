import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Clock,
  Cpu,
  Dices,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  HardDrive,
  History,
  Info,
  KeyRound,
  Layers,
  LogOut,
  MessageCircle,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
  X,
  Youtube,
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

function computeFingerprintTag(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `FP-${(h >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

/* ============================================================================
 * 1. CREATE / EDIT PROFILE MODAL (24 Phone Picker + Isolated Anti-Detect Card)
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
    startImmediately?: boolean;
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
  const [showAllPhones, setShowAllPhones] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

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

  const usedModels = useMemo(
    () =>
      new Set(
        existingSlots
          .filter((s) => !slot || s.config.browserId !== slot.config.browserId)
          .map((s) => s.config.stealth.deviceModel)
      ),
    [existingSlots, slot]
  );

  const visiblePhones = useMemo(() => {
    if (showAllPhones) return DEVICE_CATALOG.map((d, i) => ({ d, i }));
    const base = DEVICE_CATALOG.slice(0, 8).map((d, i) => ({ d, i }));
    if (deviceIndex >= 8) {
      base[7] = { d: DEVICE_CATALOG[deviceIndex], i: deviceIndex };
    }
    return base;
  }, [showAllPhones, deviceIndex]);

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

  const handleRandomizeIdentity = () => {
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

  const submitWithStartFlag = async (startImmediately: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const majorChrome = chromeVersion.split('.')[0] || '131';
      const isIos = brand.toLowerCase() === 'apple' || androidVersion.includes('.');
      const generatedUa = isIos
        ? `Mozilla/5.0 (iPhone; CPU iPhone OS ${androidVersion.replace('.', '_')} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/${chromeVersion} Mobile/15E148 Safari/604.1`
        : `Mozilla/5.0 (Linux; Android ${androidVersion}; ${buildCode}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Mobile Safari/537.36`;

      const customStealth: Partial<DeviceStealthProfile> = {
        brand,
        deviceModel,
        buildCode,
        androidVersion,
        chromeVersion,
        viewportWidth: Number(viewportWidth) || 360,
        viewportHeight: Number(viewportHeight) || 800,
        dpr: Number(dpr) || 2,
        ramGb: Number(ramGb) || 8,
        cpuCores: Number(cpuCores) || 8,
        userAgent: generatedUa,
        customUserAgent: customUserAgent.trim() || undefined,
        secChUa: `"Chromium";v="${majorChrome}", "Google Chrome";v="${majorChrome}", "Not?A_Brand";v="99"`,
        secChUaPlatform: isIos ? '"iOS"' : '"Android"',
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
          startImmediately,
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitWithStartFlag(true);
  };

  const partitionLabel = slot
    ? slot.config.partition
    : `persist:browser-${String(existingSlots.length + 1).padStart(2, '0')}`;
  const fpTag = computeFingerprintTag(`${partitionLabel}:${deviceModel}:${buildCode}:${viewportWidth}x${viewportHeight}`);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 backdrop-blur-sm p-3 sm:p-4">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'create' ? 'Create New Mobile Profile' : 'Edit Mobile Profile'}
        className="w-full max-w-2xl max-h-[92vh] overflow-hidden rounded-2xl bg-[#0B101C] border border-[#222D45] shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="profile-header-neon px-5 py-4 border-b border-[#222D45] flex items-center justify-between gap-3">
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
                  ? `Dedicated SQLite partition · ${existingSlots.length} existing`
                  : slot?.config.partition}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRandomizeIdentity}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 border border-[#F59E0B]/60 text-[#F59E0B] transition-colors cursor-pointer"
              title="Randomly pick an unused phone fingerprint"
            >
              <Dices className="w-3.5 h-3.5" />
              New Identity
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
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

          {/* Isolated Anti-Detect Identity Card */}
          <div className="rounded-xl bg-[#091124] border border-[#00E5FF]/35 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#F8FAFC] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#00F5B8]" />
                <span>Isolated Anti-Detect Identity</span>
              </div>
              <span className="px-2 py-0.5 rounded bg-[#111828] border border-[#222D45] font-mono text-[10px] font-bold text-[#00E5FF]">
                {fpTag}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10.5px] font-mono">
              <div className="rounded-lg bg-[#060911] border border-[#192236] p-2">
                <div className="text-[#64748B]">Cookies &amp; Storage</div>
                <div className="text-[#10D97B] font-bold truncate">Isolated Partition</div>
              </div>
              <div className="rounded-lg bg-[#060911] border border-[#192236] p-2">
                <div className="text-[#64748B]">GPU Renderer</div>
                <div className="text-[#F8FAFC] font-bold truncate">
                  Chrome {chromeVersion.split('.')[0]}
                </div>
              </div>
              <div className="rounded-lg bg-[#060911] border border-[#192236] p-2">
                <div className="text-[#64748B]">Device</div>
                <div className="text-[#38BDF8] font-bold truncate">{deviceModel}</div>
              </div>
              <div className="rounded-lg bg-[#060911] border border-[#192236] p-2">
                <div className="text-[#64748B]">Viewport</div>
                <div className="text-[#F59E0B] font-bold">
                  {viewportWidth}×{viewportHeight} · {ramGb}GB
                </div>
              </div>
            </div>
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
                className="w-full px-3 py-2 rounded-xl bg-[#060911] border border-[#222D45] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8]"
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
                          ? 'bg-[#38BDF8] border-[#38BDF8] text-[#060911]'
                          : 'bg-[#111828] border-[#222D45] text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      +{n}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 1-Tap 24 Phone Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                1-Tap Real Device Picker ({DEVICE_CATALOG.length} Models)
              </label>
              <button
                type="button"
                onClick={() => setShowAllPhones((v) => !v)}
                className="text-[11px] font-mono font-bold text-[#38BDF8] hover:text-[#00E5FF] cursor-pointer"
              >
                {showAllPhones ? 'Show Less' : `All ${DEVICE_CATALOG.length} Phones`}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {visiblePhones.map(({ d, i }) => {
                const selected = deviceIndex === i && deviceModel === d.model;
                const inUse = usedModels.has(d.model);
                return (
                  <button
                    key={d.code}
                    type="button"
                    onClick={() => applyDevicePreset(i)}
                    className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#091124] border-[#00E5FF] text-[#F8FAFC] shadow-[0_0_12px_rgba(0,229,255,0.18)]'
                        : 'bg-[#111828] border-[#192236] text-[#94A3B8] hover:border-[#222D45]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-[#F8FAFC] truncate">
                        {d.model.replace(/^(Samsung|Google|OnePlus|Apple|Motorola)\s+/i, '')}
                      </span>
                      {inUse && (
                        <span className="px-1 rounded bg-[#1A2338] text-[8.5px] font-mono text-[#F59E0B] shrink-0">
                          In use
                        </span>
                      )}
                    </div>
                    <div className="text-[9.5px] font-mono text-[#64748B] mt-0.5 truncate">
                      {d.osLabel || `And ${d.android}`} · {d.w}×{d.h}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Target Earning Site */}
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
                        ? 'bg-[#091124] border-[#38BDF8] text-[#F8FAFC]'
                        : 'bg-[#111828] border-[#192236] text-[#94A3B8] hover:border-[#222D45]'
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
                      ? 'bg-[#091124] border-[#00F5B8] text-[#F8FAFC]'
                      : 'bg-[#111828] border-[#192236] text-[#94A3B8] hover:border-[#222D45]'
                  }`}
                >
                  <div className="text-xs font-bold">Auto Mix (All 6)</div>
                  <div className="text-[10px] font-mono text-[#64748B] mt-0.5">Round-robin</div>
                </button>
              )}
            </div>
          </div>

          {mode === 'create' && systemStats && (
            <div className="rounded-xl bg-[#060911] border border-[#192236] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#94A3B8]">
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

          {/* Collapsible Custom Mobile Details */}
          <div className="rounded-xl border border-[#222D45] bg-[#111828] overflow-hidden">
            <button
              type="button"
              onClick={() => setAdvancedOpen((o) => !o)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-[#F8FAFC] hover:bg-[#1A2338] cursor-pointer"
            >
              <span>Custom Mobile Details (OS, Viewport, RAM, Accent, UA)</span>
              {advancedOpen ? (
                <ChevronUp className="w-4 h-4 text-[#94A3B8]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#94A3B8]" />
              )}
            </button>

            {advancedOpen && (
              <div className="p-3.5 border-t border-[#222D45] space-y-3 bg-[#0B101C]">
                {/* Quick OS Chips */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono uppercase text-[#64748B]">
                    OS Version Preset
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'Android 15', ver: '15', isIos: false },
                      { label: 'Android 14', ver: '14', isIos: false },
                      { label: 'Android 13', ver: '13', isIos: false },
                      { label: 'iOS 17.6', ver: '17.6', isIos: true },
                    ].map((os) => (
                      <button
                        key={os.label}
                        type="button"
                        onClick={() => {
                          setAndroidVersion(os.ver);
                          if (os.isIos) setBrand('Apple');
                          else if (brand === 'Apple') setBrand('Samsung');
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${
                          androidVersion === os.ver
                            ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#38BDF8] font-bold'
                            : 'bg-[#111828] border-[#222D45] text-[#94A3B8]'
                        }`}
                      >
                        {os.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Viewport Chips */}
                <div className="space-y-1">
                  <label className="text-[10px] font-mono uppercase text-[#64748B]">
                    Viewport Resolution Preset
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { w: 360, h: 800 },
                      { w: 390, h: 844 },
                      { w: 393, h: 852 },
                      { w: 411, h: 914 },
                      { w: 412, h: 915 },
                    ].map((vp) => (
                      <button
                        key={`${vp.w}x${vp.h}`}
                        type="button"
                        onClick={() => {
                          setViewportWidth(vp.w);
                          setViewportHeight(vp.h);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${
                          viewportWidth === vp.w && viewportHeight === vp.h
                            ? 'bg-[#00F5B8]/15 border-[#00F5B8] text-[#00F5B8] font-bold'
                            : 'bg-[#111828] border-[#222D45] text-[#94A3B8]'
                        }`}
                      >
                        {vp.w}×{vp.h}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick RAM Chips + Swatches */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono uppercase text-[#64748B]">
                      RAM Memory Preset
                    </label>
                    <div className="flex gap-1.5">
                      {[6, 8, 12, 16].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRamGb(r)}
                          className={`flex-1 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${
                            ramGb === r
                              ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#38BDF8] font-bold'
                              : 'bg-[#111828] border-[#222D45] text-[#94A3B8]'
                          }`}
                        >
                          {r}GB
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-mono uppercase text-[#64748B]">
                      Accent Swatches
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ACCENT_PALETTE.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setAccentColor(hex)}
                          aria-label={`Select accent color ${hex}`}
                          className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center cursor-pointer ${
                            accentColor === hex ? 'border-white scale-110' : 'border-transparent opacity-80'
                          }`}
                          style={{ backgroundColor: hex }}
                        >
                          {accentColor === hex && <Check className="w-3 h-3 text-[#060911]" />}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">Brand</label>
                    <input
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#060911] border border-[#222D45] text-[#F8FAFC]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">Model</label>
                    <input
                      value={deviceModel}
                      onChange={(e) => setDeviceModel(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#060911] border border-[#222D45] text-[#F8FAFC]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-[#64748B]">Build Code</label>
                    <input
                      value={buildCode}
                      onChange={(e) => setBuildCode(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#060911] border border-[#222D45] text-[#F8FAFC] font-mono"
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
                    placeholder="Leave blank to use authentic mobile Chrome UA"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#060911] border border-[#222D45] text-[11px] font-mono text-[#F8FAFC]"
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
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#060911] border border-[#222D45] text-[11px] font-mono text-[#F8FAFC]"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#091124] border-t border-[#222D45] flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-[#94A3B8] hover:text-white bg-[#111828] border border-[#222D45] cursor-pointer"
          >
            Cancel
          </button>

          {mode === 'create' ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void submitWithStartFlag(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#F8FAFC] bg-[#111828] hover:bg-[#1A2338] border border-[#222D45] disabled:opacity-50 cursor-pointer"
              >
                Save Only
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-extrabold text-[#060911] bg-gradient-to-r from-[#38BDF8] to-[#00F5B8] hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {batchCount > 1 ? `Create ${batchCount} & Start` : 'Create & Start'}
              </button>
            </>
          ) : (
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-extrabold text-[#060911] bg-gradient-to-r from-[#38BDF8] to-[#00F5B8] hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Save
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

/* ============================================================================
 * 2. PER-PROFILE PROXY MANAGER MODAL (Quick Paste + Password Eye + Test & Connect)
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
  const [protocolUi, setProtocolUi] = useState<'http' | 'https' | 'socks4' | 'socks5'>(
    config.proxyConfig?.protocol || 'socks5'
  );
  const [host, setHost] = useState(config.proxyConfig?.host || '');
  const [port, setPort] = useState(config.proxyConfig?.port || '1080');
  const [username, setUsername] = useState(config.proxyConfig?.username || '');
  const [password, setPassword] = useState(config.proxyConfig?.password || '');
  const [quickPaste, setQuickPaste] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parseQuickString = (rawInput: string) => {
    const raw = rawInput.trim();
    if (!raw) return;
    setQuickPaste(raw);
    try {
      if (/^[a-z0-9]+:\/\//i.test(raw)) {
        const u = new URL(raw);
        const proto = u.protocol.replace(':', '').toLowerCase();
        if (proto === 'http' || proto === 'https' || proto === 'socks4' || proto === 'socks5') {
          setProtocolUi(proto);
        }
        setHost(u.hostname);
        if (u.port) setPort(u.port);
        if (u.username) setUsername(decodeURIComponent(u.username));
        if (u.password) setPassword(decodeURIComponent(u.password));
        return;
      }
      const parts = raw.split(':');
      if (parts.length >= 2) {
        setHost(parts[0].trim());
        setPort(parts[1].trim());
        if (parts[2] !== undefined) setUsername(parts[2].trim());
        if (parts[3] !== undefined) setPassword(parts.slice(3).join(':').trim());
      }
    } catch {
      setError('Could not parse proxy format. Use host:port or protocol://user:pass@host:port');
    }
  };

  const handleClipboardPaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) parseQuickString(text);
    } catch {
      setError('Paste manually into the Quick Paste box.');
    }
  };

  const handleTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!host.trim() || !port.trim()) {
      setError('Enter both proxy host and port.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const mappedProto: 'http' | 'https' | 'socks5' =
        protocolUi === 'socks4' ? 'socks5' : protocolUi;
      await onTestAndConnect(config.browserId, {
        protocol: mappedProto,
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

  const handleClear = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDisconnect(config.browserId);
      setHost('');
      setPort('1080');
      setUsername('');
      setPassword('');
      setQuickPaste('');
    } finally {
      setBusy(false);
    }
  };

  const connected = Boolean(
    config.proxyConfig?.enabled &&
      config.proxyConfig?.connected &&
      config.proxyConfig?.host?.trim() &&
      config.proxyConfig?.exitIp?.trim()
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Proxy Manager for P${config.slotNumber}`}
        className="w-full max-w-md rounded-2xl bg-[#0B101C] border border-[#222D45] shadow-2xl overflow-hidden"
      >
        <div className="profile-header-neon px-5 py-4 border-b border-[#222D45] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-[#38BDF8]" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
                  Proxy · P{config.slotNumber}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                    connected
                      ? 'bg-[#0A2E20] border border-[#10D97B]/60 text-[#5CF2A8]'
                      : 'bg-[#111828] border border-[#222D45] text-[#94A3B8]'
                  }`}
                >
                  {connected ? 'Connected' : 'Direct'}
                </span>
              </div>
              <p className="text-[11px] font-mono text-[#94A3B8]">
                Dedicated IP routing for P{config.slotNumber} only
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

        <form onSubmit={handleTest} className="p-5 space-y-3.5">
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
                onClick={() => void handleClear()}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#340E1A] border border-[#FF3B5C]/70 text-[#FF7A90] hover:bg-[#FF3B5C] hover:text-white cursor-pointer"
              >
                Off
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-[#111828] border border-[#192236] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#94A3B8]">
              <WifiOff className="w-4 h-4 text-[#64748B]" />
              <span>Direct IP (No isolated proxy connected on this partition)</span>
            </div>
          )}

          {error && (
            <div className="lock-surface-red rounded-xl px-3.5 py-2 text-xs text-[#FF7A90]">
              {error}
            </div>
          )}

          {/* Quick Paste Parser */}
          <div className="space-y-1">
            <label className="text-[10px] font-mono uppercase text-[#64748B]">
              Quick Paste (host:port:user:pass or socks5://...)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={quickPaste}
                onChange={(e) => parseQuickString(e.target.value)}
                placeholder="socks5://user:pass@host:1080"
                className="flex-1 px-3 py-1.5 rounded-xl bg-[#060911] border border-[#222D45] text-[11px] font-mono text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8]"
              />
              <button
                type="button"
                onClick={() => void handleClipboardPaste()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#111828] border border-[#222D45] text-[11px] font-bold text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer shrink-0"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Paste
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {(['http', 'https', 'socks4', 'socks5'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setProtocolUi(p)}
                className={`py-2 rounded-xl text-xs font-mono font-bold uppercase border cursor-pointer ${
                  protocolUi === p
                    ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#38BDF8]'
                    : 'bg-[#111828] border-[#222D45] text-[#94A3B8]'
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
                placeholder="host or IP"
                className="w-full px-3 py-2 rounded-xl bg-[#060911] border border-[#222D45] text-xs font-mono text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-mono uppercase text-[#64748B]">Port</label>
              <input
                type="text"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                placeholder="1080"
                className="w-full px-3 py-2 rounded-xl bg-[#060911] border border-[#222D45] text-xs font-mono text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8]"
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
                className="w-full px-3 py-2 rounded-xl bg-[#060911] border border-[#222D45] text-xs font-mono text-[#F8FAFC]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-mono uppercase text-[#64748B]">
                Password (opt)
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-3 pr-8 py-2 rounded-xl bg-[#060911] border border-[#222D45] text-xs font-mono text-[#F8FAFC]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleClear()}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[#FF7A90] bg-[#340E1A]/60 border border-[#FF3B5C]/40 cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[#94A3B8] bg-[#111828] border border-[#222D45] cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold text-[#060911] bg-gradient-to-r from-[#00F5B8] to-[#38BDF8] hover:brightness-110 disabled:opacity-50 cursor-pointer"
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
 * 3. SOCIAL LOGINS QUICK HUB MODAL (All 11 Networks + Clear P1 Logins Only)
 * ============================================================================ */
interface SocialLoginsModalProps {
  slot: BrowserSlotFull;
  onClose: () => void;
  onUpdateProfile: (browserId: string, patch: Record<string, unknown>) => Promise<void>;
  onClearProfileSession?: (browserId: string) => Promise<void>;
  onFlashNotice: (msg: string) => void;
}

export const SocialLoginsModal: React.FC<SocialLoginsModalProps> = ({
  slot,
  onClose,
  onUpdateProfile,
  onClearProfileSession,
  onFlashNotice,
}) => {
  const { config } = slot;
  const [clearing, setClearing] = useState(false);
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

  const handleSignOutAll = async () => {
    setClearing(true);
    try {
      const clearedMap: Record<string, boolean> = {};
      for (const n of SOCIAL_LOGINS_CATALOG) clearedMap[n.key] = false;
      await onUpdateProfile(config.browserId, { socialLogins: clearedMap });
      if (onClearProfileSession) {
        await onClearProfileSession(config.browserId);
      }
      onFlashNotice(`Signed out & cleared P${config.slotNumber} logins only.`);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Social Logins for P${config.slotNumber}`}
        className="w-full max-w-xl max-h-[88vh] rounded-2xl bg-[#0B101C] border border-[#222D45] shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="profile-header-neon px-5 py-4 border-b border-[#222D45] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-5 h-5 text-[#38BDF8] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-bold text-[#F8FAFC] truncate">
                  P{config.slotNumber} · Social Logins
                </h2>
                <span className="px-2 py-0.5 rounded bg-[#111828] border border-[#00E5FF]/40 font-mono text-[10px] text-[#00E5FF] shrink-0">
                  Isolated Session
                </span>
              </div>
              <p className="text-[11px] font-mono text-[#94A3B8]">
                {config.partition} · {connectedCount}/{SOCIAL_LOGINS_CATALOG.length} active
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2.5 bg-[#091124] border-b border-[#192236] flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#94A3B8]">
            Each profile keeps its own cookies &amp; sessions safely separated.
          </span>
          <button
            type="button"
            disabled={clearing}
            onClick={() => void handleSignOutAll()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#340E1A] border border-[#FF3B5C]/70 text-[11px] font-bold text-[#FF7A90] hover:bg-[#FF3B5C] hover:text-white cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out &amp; Clear P{config.slotNumber} Logins Only
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {SOCIAL_LOGINS_CATALOG.map((net) => {
            const signedIn = Boolean(config.socialLogins[net.key]);
            const shortDomain = net.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
            return (
              <div
                key={net.key}
                className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                  signedIn
                    ? 'lock-surface-green'
                    : 'bg-[#111828] border-[#192236] hover:border-[#222D45]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-extrabold text-white shrink-0"
                    style={{ backgroundColor: net.color }}
                  >
                    {net.name[0]}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#F8FAFC] truncate">{net.name}</div>
                    <div className="text-[10px] font-mono text-[#94A3B8] truncate">
                      {shortDomain}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void openLoginPage(net.url, net.name)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#060911] border border-[#222D45] text-[10px] font-bold text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Open Tab
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleLogin(net.key, net.name)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                      signedIn
                        ? 'bg-[#10D97B]/20 border-[#10D97B]/50 text-[#5CF2A8]'
                        : 'bg-[#1A2338] border-[#222D45] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {signedIn ? 'ON' : 'Mark'}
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
  const [findStats, setFindStats] = useState<{ active: number; total: number } | null>(null);

  const runLiveFind = async (query: string, forward = true, findNext = false) => {
    const trimmed = query.trim();
    if (!trimmed) {
      setFindStats(null);
      await window.desktopBridge?.stopFindInPage?.(config.browserId);
      return;
    }
    if (window.desktopBridge?.findInPage) {
      const res = await window.desktopBridge.findInPage({
        browserId: config.browserId,
        query: trimmed,
        forward,
        findNext,
      });
      setFindStats({ active: res.activeMatchOrdinal, total: res.matches });
    }
  };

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

  const handleCloseExtraTabs = async () => {
    if (config.tabs.length <= 1) return;
    const primary = { ...config.tabs[0], active: true };
    await onUpdateProfile(config.browserId, { tabs: [primary] });
    onFlashNotice(`Closed extra tabs on P${config.slotNumber} (kept Tab 1 TASK)`);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Browser Sheet for P${config.slotNumber}`}
        className="w-full max-w-lg max-h-[85vh] rounded-2xl bg-[#0B101C] border border-[#222D45] shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="profile-header-neon px-5 py-3.5 border-b border-[#222D45] flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
              P{config.slotNumber} · Tabs, Bookmarks &amp; History
            </h2>
            <p className="text-[11px] font-mono text-[#94A3B8]">{config.partition}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void window.desktopBridge?.stopFindInPage?.(config.browserId);
              onClose();
            }}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-3 flex items-center gap-1 border-b border-[#192236]">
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
              <div className="flex items-center justify-end gap-2">
                {config.tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void handleCloseExtraTabs()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#340E1A] border border-[#FF3B5C]/60 text-[#FF7A90] hover:bg-[#FF3B5C] hover:text-white cursor-pointer"
                  >
                    Close Extra
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleNewTab()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#38BDF8] text-[#060911] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Tab
                </button>
              </div>
              {config.tabs.map((t, idx) => (
                <div
                  key={t.id}
                  className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                    t.active ? 'bg-[#091124] border-[#38BDF8]' : 'bg-[#111828] border-[#192236]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleActivateTab(t.id, t.url)}
                    className="min-w-0 text-left flex-1 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      {idx === 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-[#0A2E20] border border-[#10D97B]/60 text-[9px] font-mono font-bold text-[#5CF2A8] shrink-0">
                          TASK
                        </span>
                      )}
                      <span className="text-xs font-bold text-[#F8FAFC] truncate">{t.title}</span>
                    </div>
                    <div className="text-[10px] font-mono text-[#94A3B8] truncate mt-0.5">
                      {t.url}
                    </div>
                  </button>
                  {config.tabs.length > 1 && idx > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleCloseTab(t.id)}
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
                  className="rounded-xl p-3 bg-[#111828] border border-[#192236] flex items-center justify-between gap-2"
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
                      void onUpdateProfile(config.browserId, {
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
                  className="w-full rounded-xl p-3 bg-[#111828] border border-[#192236] hover:border-[#38BDF8] flex items-center justify-between gap-2 text-left cursor-pointer"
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
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={findQuery}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setFindQuery(nextVal);
                    void runLiveFind(nextVal, true, false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void runLiveFind(findQuery, !e.shiftKey, true);
                    }
                  }}
                  autoFocus
                  placeholder="Find text inside live webpage or tasks…"
                  className="flex-1 px-3 py-2 rounded-xl bg-[#060911] border border-[#222D45] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8]"
                />
                {window.desktopBridge?.findInPage && (
                  <>
                    <button
                      type="button"
                      disabled={!findQuery.trim()}
                      onClick={() => void runLiveFind(findQuery, false, true)}
                      title="Previous match"
                      className="p-2 rounded-xl bg-[#111828] border border-[#222D45] text-[#94A3B8] hover:text-white disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!findQuery.trim()}
                      onClick={() => void runLiveFind(findQuery, true, true)}
                      title="Next match"
                      className="p-2 rounded-xl bg-[#111828] border border-[#222D45] text-[#94A3B8] hover:text-white disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    {findQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setFindQuery('');
                          setFindStats(null);
                          void window.desktopBridge?.stopFindInPage?.(config.browserId);
                        }}
                        title="Clear highlight"
                        className="p-2 rounded-xl bg-[#111828] border border-[#222D45] text-[#94A3B8] hover:text-[#FF7A90] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>

              {findQuery.trim() && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#94A3B8]">
                    <span>
                      {findStats
                        ? `Webpage: ${findStats.active}/${findStats.total} match${findStats.total === 1 ? '' : 'es'}`
                        : `${findMatches.length} task match${findMatches.length === 1 ? '' : 'es'} on ${TASK_SITES[config.site].name}`}
                    </span>
                    {findStats && (
                      <span className="text-[#00E5FF]">Tasks: {findMatches.length}</span>
                    )}
                  </div>
                  {findMatches.map((m) => (
                    <div
                      key={m.key}
                      className="rounded-lg p-2.5 bg-[#111828] border border-[#38BDF8]/40 text-xs"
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
 * 5. ABOUT DEVELOPER MODAL (v4.0 + Verified Badge + 3 Community Link Cards)
 * ============================================================================ */
export const AboutDeveloperModal: React.FC<{
  onClose: () => void;
  onOpenInBrowser?: (url: string, label: string) => void;
}> = ({ onClose, onOpenInBrowser }) => {
  const communityLinks = [
    {
      label: 'Telegram Support',
      sub: '@moneybd24_support · 24/7 Helpdesk',
      url: 'https://t.me/moneybd24_support',
      icon: MessageCircle,
      color: '#38BDF8',
    },
    {
      label: 'Telegram Channel',
      sub: 't.me/moneybd24_channel · Updates & Releases',
      url: 'https://t.me/moneybd24_channel',
      icon: Send,
      color: '#00F5B8',
    },
    {
      label: 'YouTube Channel',
      sub: 'Tutorials & Setup Guides',
      url: 'https://www.youtube.com/@24moneybd',
      icon: Youtube,
      color: '#FB7185',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="About Developer"
        className="w-full max-w-md rounded-2xl bg-[#0B101C] border border-[#222D45] shadow-2xl overflow-hidden"
      >
        <div className="profile-header-neon px-5 py-4 border-b border-[#222D45] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#00E5FF] via-[#38BDF8] to-[#10B981] flex items-center justify-center font-display font-extrabold text-[#060911]">
              24
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-bold text-[#F8FAFC]">
                  24moneybd Browser Pro
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-[#091124] border border-[#00E5FF]/50 font-mono text-[10px] font-bold text-[#00E5FF]">
                  v4.0
                </span>
              </div>
              <p className="text-[11px] font-mono text-[#10D97B] flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                Verified Windows 11 Edition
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

        <div className="p-5 space-y-3.5 text-xs text-[#94A3B8]">
          <p className="text-[#F8FAFC] leading-relaxed">
            Multi-profile mobile anti-detect browser &amp; automation engine with strict per-profile
            partition isolation, Red/Green safety locks, 5-Tech Zero-Guess Shape Solver, and 24/7
            background keep-alive.
          </p>

          <div className="space-y-2">
            {communityLinks.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(item.url).catch(() => {});
                    onOpenInBrowser?.(item.url, item.label);
                  }}
                  className="w-full rounded-xl p-3 bg-[#111828] hover:bg-[#1A2338] border border-[#222D45] flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: `${item.color}1F`,
                        color: item.color,
                      }}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#F8FAFC]">{item.label}</div>
                      <div className="text-[10.5px] font-mono text-[#94A3B8] truncate">
                        {item.sub}
                      </div>
                    </div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                </button>
              );
            })}
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#38BDF8] text-[#060911] cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" />
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
