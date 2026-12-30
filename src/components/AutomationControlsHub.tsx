import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Compass,
  ExternalLink,
  Heart,
  Lock,
  LockOpen,
  MessageSquare,
  Play,
  RotateCw,
  ShieldAlert,
  Square,
  ThumbsUp,
  UserPlus,
  Video,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import { SITE_ORDER, TASK_SITES, getValidTaskKeysForSite } from '../../shared/platforms.ts';
import type { AutomationMode, BrowserSlotFull, TaskSite } from '../../shared/types.ts';

interface AutomationControlsHubProps {
  slot: BrowserSlotFull;
  onClose: () => void;
  onUpdateConfig: (
    browserId: string,
    patch: {
      site?: TaskSite;
      mode?: AutomationMode;
      singleTaskKey?: string | null;
      enabledTaskKeys?: string[];
      lockedTaskKeys?: string[];
      automationLocked?: boolean;
    }
  ) => Promise<void>;
  onStart: (browserId: string) => Promise<void>;
  onStop: (browserId: string) => Promise<void>;
  onRestart: (browserId: string) => Promise<void>;
  onOpenFullView: (browserId: string) => void;
}

function getTaskIcon(taskKey: string) {
  if (taskKey.includes('follow')) return UserPlus;
  if (taskKey.includes('like')) return Heart;
  if (taskKey.includes('subscribe')) return Youtube;
  if (taskKey.includes('comment')) return MessageSquare;
  if (taskKey.includes('surfing')) return Compass;
  if (taskKey.includes('video')) return Video;
  return ThumbsUp;
}

export const AutomationControlsHub: React.FC<AutomationControlsHubProps> = ({
  slot,
  onClose,
  onUpdateConfig,
  onStart,
  onStop,
  onRestart,
  onOpenFullView,
}) => {
  const { config, runtime } = slot;
  const siteDef = TASK_SITES[config.site];
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'error' | 'info' | 'soon'; text: string } | null>(
    null
  );

  const unlockedTasks = siteDef.tasks.filter((t) => !config.lockedTaskKeys.includes(t.key));
  const enabledUnlockedCount = config.enabledTaskKeys.filter(
    (k) => !config.lockedTaskKeys.includes(k)
  ).length;
  const lockedCount = config.lockedTaskKeys.filter((k) =>
    siteDef.tasks.some((t) => t.key === k)
  ).length;
  const openCount = siteDef.tasks.length - lockedCount;

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Action failed',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSiteChange = (nextSite: TaskSite) => {
    if (nextSite === config.site) return;
    setNotice(null);
    const validKeys = getValidTaskKeysForSite(nextSite);
    void runAction(() =>
      onUpdateConfig(config.browserId, {
        site: nextSite,
        mode: 'MULTI',
        singleTaskKey: validKeys[0] ?? null,
        enabledTaskKeys: validKeys.slice(0, 2),
        lockedTaskKeys: [],
      })
    );
  };

  const handleToggleMasterLock = () => {
    const nextLocked = !config.automationLocked;
    setNotice(
      nextLocked
        ? {
            tone: 'error',
            text: `Profile Master Lock enabled for P${config.slotNumber}. All automation stopped immediately.`,
          }
        : {
            tone: 'info',
            text: `Profile Master Lock OPEN for P${config.slotNumber}. Unlocked tasks can run.`,
          }
    );
    void runAction(() =>
      onUpdateConfig(config.browserId, {
        automationLocked: nextLocked,
      })
    );
  };

  const handleToggleTaskLock = (taskKey: string, taskLabel: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const isLocked = config.lockedTaskKeys.includes(taskKey);
    const nextLockedKeys = isLocked
      ? config.lockedTaskKeys.filter((k) => k !== taskKey)
      : [...config.lockedTaskKeys, taskKey];
    const nextEnabledKeys = isLocked
      ? config.enabledTaskKeys
      : config.enabledTaskKeys.filter((k) => k !== taskKey);

    setNotice({
      tone: isLocked ? 'info' : 'error',
      text: isLocked
        ? `Unlocked "${taskLabel}" on P${config.slotNumber}.`
        : `Locked "${taskLabel}" on P${config.slotNumber} — disabled and skipped automatically.`,
    });

    void runAction(() =>
      onUpdateConfig(config.browserId, {
        lockedTaskKeys: nextLockedKeys,
        enabledTaskKeys: nextEnabledKeys,
        singleTaskKey: !isLocked && config.singleTaskKey === taskKey ? null : config.singleTaskKey,
      })
    );
  };

  const handleCardClick = (taskKey: string, taskLabel: string) => {
    const isTaskLocked = config.lockedTaskKeys.includes(taskKey);
    if (isTaskLocked) {
      setNotice({
        tone: 'error',
        text: `Unlock this task first — "${taskLabel}" is locked on P${config.slotNumber}.`,
      });
      return;
    }

    if (config.mode === 'SINGLE') {
      if (config.automationLocked) {
        setNotice({
          tone: 'error',
          text: `Profile Master Lock is ON. Unlock P${config.slotNumber} first before starting "${taskLabel}".`,
        });
        return;
      }
      setNotice({
        tone: 'info',
        text: `Launching Single Run: "${taskLabel}" on P${config.slotNumber}…`,
      });
      void runAction(async () => {
        await onUpdateConfig(config.browserId, {
          mode: 'SINGLE',
          singleTaskKey: taskKey,
          enabledTaskKeys: [taskKey],
        });
        await onStart(config.browserId);
      });
      return;
    }

    setNotice(null);
    const isEnabled = config.enabledTaskKeys.includes(taskKey);
    const nextEnabled = isEnabled
      ? config.enabledTaskKeys.filter((k) => k !== taskKey)
      : [...config.enabledTaskKeys, taskKey];

    void runAction(() =>
      onUpdateConfig(config.browserId, {
        enabledTaskKeys: nextEnabled,
      })
    );
  };

  const handleModeSwitch = (mode: AutomationMode) => {
    if (mode === config.mode) return;
    setNotice(null);
    const firstUnlocked = unlockedTasks[0]?.key ?? null;
    void runAction(() =>
      onUpdateConfig(config.browserId, {
        mode,
        singleTaskKey:
          mode === 'SINGLE'
            ? config.singleTaskKey && !config.lockedTaskKeys.includes(config.singleTaskKey)
              ? config.singleTaskKey
              : firstUnlocked
            : config.singleTaskKey,
      })
    );
  };

  const canStartMulti = !config.automationLocked && enabledUnlockedCount > 0;
  const canStartSingle =
    !config.automationLocked &&
    Boolean(config.singleTaskKey && !config.lockedTaskKeys.includes(config.singleTaskKey));
  const canStart = config.mode === 'SINGLE' ? canStartSingle : canStartMulti;
  const startLabelCount = config.mode === 'SINGLE' ? (canStartSingle ? 1 : 0) : enabledUnlockedCount;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Automation Hub for P${config.slotNumber}`}
        className="w-full max-w-2xl max-h-[92vh] overflow-hidden rounded-2xl bg-[#0B101C] border border-[#222D45] shadow-2xl flex flex-col"
      >
        {/* TOP EXECUTIVE HEADER */}
        <div className="profile-header-neon px-5 py-4 border-b border-[#222D45] space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-[#111828] border border-[#38BDF8]/50 font-mono text-xs font-extrabold text-[#38BDF8]">
                  P{config.slotNumber}
                </span>
                <h2 className="font-display text-base font-bold text-[#F8FAFC] truncate">
                  Automation Hub
                </h2>
                <span className="text-xs text-[#94A3B8] truncate">({config.name})</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#94A3B8]">
                <span>{config.partition}</span>
                <span>·</span>
                <span className="text-[#00E5FF]">✓{config.sessionCompleted} done</span>
              </div>
            </div>

            {/* Top-Right Profile Master Lock Pill + Fullscreen + Close */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleMasterLock}
                title={
                  config.automationLocked
                    ? 'Profile Master Lock: LOCKED (Click to open)'
                    : 'Profile Master Lock: OPEN (Click to lock)'
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all cursor-pointer ${
                  config.automationLocked
                    ? 'lock-surface-red text-[#FF7A90]'
                    : 'lock-surface-green text-[#5CF2A8]'
                }`}
              >
                {config.automationLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5 text-[#FF3B5C]" />
                    <span>LOCKED</span>
                  </>
                ) : (
                  <>
                    <LockOpen className="w-3.5 h-3.5 text-[#10D97B]" />
                    <span>OPEN</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFullView(config.browserId);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-[#111828] hover:bg-[#1A2338] text-[#38BDF8] border border-[#222D45] cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Fullscreen
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Automation Hub"
                className="p-1.5 rounded-xl text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* LIVE 6-SITE SELECTOR PILLS */}
          <div className="flex flex-wrap items-center gap-1.5">
            {SITE_ORDER.map((s) => {
              const def = TASK_SITES[s];
              const active = config.site === s;
              return (
                <button
                  key={s}
                  type="button"
                  disabled={busy}
                  onClick={() => handleSiteChange(s)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#111828] text-[#F8FAFC] shadow-sm'
                      : 'bg-[#060911]/80 border-[#192236] text-[#94A3B8] hover:text-white'
                  }`}
                  style={
                    active
                      ? {
                          borderColor: def.accentColor,
                          boxShadow: `0 0 12px ${def.accentColor}26`,
                        }
                      : undefined
                  }
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: def.accentColor }}
                  />
                  <span>{def.shortName}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* PROMINENT RED LOCK NOTICE BANNER WHEN PROFILE IS LOCKED */}
          {config.automationLocked && (
            <div className="lock-surface-red rounded-xl px-3.5 py-2.5 border flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Lock className="w-4 h-4 text-[#FF3B5C] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#FF7A90]">
                    Profile P{config.slotNumber} Master Lock is RED (LOCKED)
                  </div>
                  <div className="text-[11px] text-[#FDA4AF] truncate">
                    Automation is blocked and skipped even during Start All until unlocked.
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleMasterLock}
                className="px-3 py-1 rounded-lg bg-[#FF3B5C] hover:bg-[#FB7185] text-white text-[11px] font-bold shrink-0 cursor-pointer"
              >
                Unlock Now
              </button>
            </div>
          )}

          {notice && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border flex items-center justify-between gap-2 ${
                notice.tone === 'error'
                  ? 'lock-surface-red text-[#FF7A90]'
                  : notice.tone === 'soon'
                    ? 'bg-[#271807] border-[#F59E0B]/50 text-[#FBBF24]'
                    : 'bg-[#091124] border-[#38BDF8]/50 text-[#38BDF8]'
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                {notice.tone === 'error' ? (
                  <ShieldAlert className="w-4 h-4 shrink-0 text-[#FF3B5C]" />
                ) : notice.tone === 'soon' ? (
                  <Clock className="w-4 h-4 shrink-0 text-[#F59E0B]" />
                ) : (
                  <Zap className="w-4 h-4 shrink-0 text-[#00E5FF]" />
                )}
                {notice.text}
              </span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* SINGLE RUN | MULTI SELECT PILL SWITCHER + OPEN / LOCK LEGEND */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#060911] border border-[#222D45] w-full sm:w-auto sm:min-w-[260px]">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleModeSwitch('SINGLE')}
                className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  config.mode === 'SINGLE'
                    ? 'bg-gradient-to-r from-[#38BDF8] to-[#00E5FF] text-[#060911]'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                Single Run
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleModeSwitch('MULTI')}
                className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  config.mode === 'MULTI'
                    ? 'bg-gradient-to-r from-[#00F5B8] to-[#10D97B] text-[#060911]'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                Multi Select
              </button>
            </div>

            {/* Open / Lock Legend + Counts */}
            <div className="flex items-center gap-3 text-[11px] font-mono">
              <span className="inline-flex items-center gap-1.5 text-[#5CF2A8]">
                <span className="w-2 h-2 rounded-full bg-[#10D97B]" />
                Open: {openCount}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#FF7A90]">
                <span className="w-2 h-2 rounded-full bg-[#FF3B5C]" />
                Lock: {lockedCount}
              </span>
            </div>
          </div>

          <div className="text-[11px] text-[#94A3B8] bg-[#111828] border border-[#192236] rounded-xl px-3.5 py-2">
            {config.mode === 'SINGLE'
              ? 'Single Run: Tap any open task card below to immediately start ONLY that task.'
              : 'Multi Select: Select multiple open tasks (red-locked tasks stay protected), then click Start.'}
          </div>

          {/* 2-COLUMN EXECUTIVE TASK CARD GRID */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {siteDef.tasks.map((task) => {
              const isTaskLocked = config.lockedTaskKeys.includes(task.key);
              const isSelected =
                !isTaskLocked &&
                (config.mode === 'SINGLE'
                  ? config.singleTaskKey === task.key
                  : config.enabledTaskKeys.includes(task.key));
              const isCurrentlyRunning = runtime.running && runtime.activeTaskKey === task.key;
              const TaskIcon = getTaskIcon(task.key);

              const barColor = isTaskLocked
                ? '#FF3B5C'
                : isCurrentlyRunning
                  ? '#00F5B8'
                  : isSelected
                    ? '#10D97B'
                    : siteDef.accentColor;

              const statusTag = isTaskLocked
                ? 'LOCKED'
                : isCurrentlyRunning
                  ? 'ACTIVE'
                  : isSelected
                    ? 'ACTIVE'
                    : 'READY';

              return (
                <div
                  key={task.key}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleCardClick(task.key, task.label)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleCardClick(task.key, task.label);
                    }
                  }}
                  className={`rounded-xl p-3 border transition-all flex items-center justify-between gap-2.5 cursor-pointer select-none ${
                    isTaskLocked
                      ? 'lock-surface-red'
                      : isSelected
                        ? 'lock-surface-green ring-1 ring-[#10D97B]/45'
                        : 'bg-[#111828] border-[#222D45] hover:border-[#38BDF8]/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {/* 3px × 26px left color bar */}
                    <span
                      className="w-[3px] h-[26px] rounded-full shrink-0"
                      style={{ backgroundColor: barColor }}
                    />

                    {/* 22px status icon badge */}
                    <div
                      className={`w-[22px] h-[22px] rounded-md flex items-center justify-center shrink-0 border ${
                        isTaskLocked
                          ? 'bg-[#FF3B5C]/20 border-[#FF3B5C]/60 text-[#FF3B5C]'
                          : isSelected
                            ? 'bg-[#10D97B]/20 border-[#10D97B]/60 text-[#5CF2A8]'
                            : 'bg-[#0B101C] border-[#222D45] text-[#38BDF8]'
                      }`}
                    >
                      {isSelected && !isTaskLocked ? (
                        <Check className="w-3 h-3 stroke-[3]" />
                      ) : (
                        <TaskIcon className="w-3 h-3" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-[#F8FAFC] truncate">
                          {task.label}
                        </span>
                        {isCurrentlyRunning && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#00F5B8] animate-pulse shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`font-mono text-[9.5px] font-bold ${
                            isTaskLocked
                              ? 'text-[#FF7A90]'
                              : isSelected
                                ? 'text-[#5CF2A8]'
                                : 'text-[#94A3B8]'
                          }`}
                        >
                          {statusTag}
                        </span>
                        <span className="text-[9.5px] font-mono text-[#64748B] truncate">
                          · {task.network}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right 28px Red/Green Lock Square */}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(e) => handleToggleTaskLock(task.key, task.label, e)}
                    title={
                      isTaskLocked
                        ? `Locked (Red) — click to unlock ${task.label}`
                        : `Unlocked (Green) — click to lock ${task.label}`
                    }
                    className={`w-[28px] h-[28px] rounded-lg border shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
                      isTaskLocked
                        ? 'bg-[#FF3B5C]/25 border-[#FF3B5C]/80 text-[#FF3B5C] hover:bg-[#FF3B5C]/35'
                        : 'bg-[#10D97B]/15 border-[#10D97B]/60 text-[#10D97B] hover:bg-[#10D97B]/25'
                    }`}
                  >
                    {isTaskLocked ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <LockOpen className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              );
            })}

            {/* Dimmed UpcomingTaskCard items (e.g. VBoost YT View, OK Like, IG View) */}
            {siteDef.upcomingTasks?.map((up) => (
              <button
                key={up.key}
                type="button"
                onClick={() =>
                  setNotice({
                    tone: 'soon',
                    text: `${siteDef.name} "${up.label}" (${up.network}) is coming soon in an upcoming update.`,
                  })
                }
                className="rounded-xl p-3 border border-[#192236] bg-[#0B101C]/70 opacity-60 hover:opacity-85 flex items-center justify-between gap-2.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-[3px] h-[26px] rounded-full bg-[#334155] shrink-0" />
                  <div className="w-[22px] h-[22px] rounded-md bg-[#111828] border border-[#222D45] text-[#64748B] flex items-center justify-center shrink-0">
                    <Clock className="w-3 h-3" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#94A3B8] truncate">{up.label}</div>
                    <div className="font-mono text-[9.5px] text-[#64748B] truncate">
                      {up.network} · Coming Soon
                    </div>
                  </div>
                </div>
                <span className="px-1.5 py-0.5 rounded bg-[#111828] border border-[#222D45] font-mono text-[9px] text-[#94A3B8] shrink-0">
                  {up.etaLabel}
                </span>
              </button>
            ))}
          </div>

          {!canStart && !runtime.running && !config.automationLocked && (
            <div className="flex items-center gap-2 text-[11px] text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/35 rounded-lg px-3 py-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Select at least one open task above to start automation.</span>
            </div>
          )}
        </div>

        {/* BOTTOM FOOTER: ACTIVE / LOCKED SUMMARY + GRADIENT ACTION BUTTON */}
        <div className="px-5 py-3.5 bg-[#091124] border-t border-[#222D45] flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] font-mono text-[#94A3B8] flex items-center gap-2">
            <span className="text-[#00F5B8] font-bold">{enabledUnlockedCount} selected</span>
            <span>·</span>
            <span className="text-[#5CF2A8]">{openCount} open</span>
            <span>·</span>
            <span className={lockedCount > 0 ? 'text-[#FF7A90]' : 'text-[#64748B]'}>
              {lockedCount} locked
            </span>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial sm:min-w-[240px]">
            {!runtime.running ? (
              <button
                type="button"
                disabled={busy || !canStart}
                onClick={() => void runAction(() => onStart(config.browserId))}
                className={`flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  config.automationLocked
                    ? 'lock-surface-red text-[#FF7A90] opacity-80 cursor-not-allowed'
                    : 'text-[#060911] bg-gradient-to-r from-[#00F5B8] via-[#10D97B] to-[#38BDF8] hover:brightness-110 disabled:opacity-35 disabled:cursor-not-allowed shadow-lg shadow-[#00F5B8]/15'
                }`}
              >
                {config.automationLocked ? (
                  <>
                    <Lock className="w-4 h-4 text-[#FF3B5C]" />
                    <span>Locked</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>Start ({startLabelCount})</span>
                  </>
                )}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction(() => onStop(config.browserId))}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold text-white bg-gradient-to-r from-[#FF3B5C] to-[#FB7185] hover:brightness-110 transition-all cursor-pointer shadow-lg shadow-[#FF3B5C]/20"
                >
                  <Square className="w-4 h-4 fill-current" />
                  <span>Stop</span>
                </button>
                <button
                  type="button"
                  disabled={busy || config.automationLocked}
                  onClick={() => void runAction(() => onRestart(config.browserId))}
                  title="Restart Profile Automation"
                  className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-[#111828] hover:bg-[#1A2338] text-[#F8FAFC] border border-[#222D45] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>Restart</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
