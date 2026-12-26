import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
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
  const [notice, setNotice] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);

  const unlockedTasks = siteDef.tasks.filter((t) => !config.lockedTaskKeys.includes(t.key));
  const enabledUnlockedCount = config.enabledTaskKeys.filter(
    (k) => !config.lockedTaskKeys.includes(k)
  ).length;
  const lockedCount = config.lockedTaskKeys.filter((k) =>
    siteDef.tasks.some((t) => t.key === k)
  ).length;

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
    runAction(() =>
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
            text: `Profile Master Lock enabled for P${config.slotNumber}. Running automation stopped immediately.`,
          }
        : {
            tone: 'info',
            text: `Profile Master Lock unlocked for P${config.slotNumber}. Ready to run unlocked tasks.`,
          }
    );
    runAction(() =>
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

    runAction(() =>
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
      // Single Mode: clicking any unlocked task card IMMEDIATELY starts ONLY that single task
      setNotice({
        tone: 'info',
        text: `Launching Single Mode: "${taskLabel}" on P${config.slotNumber}…`,
      });
      runAction(async () => {
        await onUpdateConfig(config.browserId, {
          mode: 'SINGLE',
          singleTaskKey: taskKey,
          enabledTaskKeys: [taskKey],
        });
        await onStart(config.browserId);
      });
      return;
    }

    // Multi Mode: toggle unlocked task ON/OFF independently
    setNotice(null);
    const isEnabled = config.enabledTaskKeys.includes(taskKey);
    const nextEnabled = isEnabled
      ? config.enabledTaskKeys.filter((k) => k !== taskKey)
      : [...config.enabledTaskKeys, taskKey];

    runAction(() =>
      onUpdateConfig(config.browserId, {
        enabledTaskKeys: nextEnabled,
      })
    );
  };

  const handleModeSwitch = (mode: AutomationMode) => {
    if (mode === config.mode) return;
    setNotice(null);
    const firstUnlocked = unlockedTasks[0]?.key ?? null;
    runAction(() =>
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070A11]/80 backdrop-blur-sm p-3 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Automation Controls Hub for ${config.name}`}
        className="w-full max-w-2xl max-h-[92vh] overflow-hidden rounded-2xl bg-[#0C111C] border border-[#283754] shadow-2xl flex flex-col"
      >
        {/* TOP EXECUTIVE HEADER */}
        <div className="profile-header-neon px-5 py-4 border-b border-[#283754] space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: config.automationLocked
                      ? '#FF3B5C'
                      : runtime.running
                        ? '#00F5B8'
                        : siteDef.accentColor,
                    boxShadow: runtime.running
                      ? '0 0 10px #00F5B8'
                      : config.automationLocked
                        ? '0 0 10px #FF3B5C'
                        : 'none',
                  }}
                />
                <h2 className="font-display text-base font-bold text-[#F8FAFC] truncate">
                  P{config.slotNumber} · {config.name}
                </h2>
                <span
                  className="px-2 py-0.5 rounded-md text-[10px] font-bold border"
                  style={{
                    color: siteDef.accentColor,
                    borderColor: `${siteDef.accentColor}55`,
                    backgroundColor: `${siteDef.accentColor}15`,
                  }}
                >
                  {siteDef.name}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#94A3B8]">
                <span>{config.partition}</span>
                <span>·</span>
                <span className="text-[#00F5B8]">{enabledUnlockedCount} selected</span>
                <span>·</span>
                <span className={lockedCount > 0 ? 'text-[#FF7A90]' : 'text-[#64748B]'}>
                  {lockedCount} locked
                </span>
                <span>·</span>
                <span className="text-[#00E5FF]">✓{config.sessionCompleted} today</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFullView(config.browserId);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#131B2B] hover:bg-[#1A253A] text-[#38BDF8] border border-[#283754] cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Fullscreen
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Automation Controls Hub"
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* PROMINENT RED/GREEN PROFILE MASTER LOCK PILL */}
          <div
            className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-3 transition-all ${
              config.automationLocked ? 'lock-surface-red' : 'lock-surface-green'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  config.automationLocked
                    ? 'bg-[#FF3B5C]/20 text-[#FF3B5C]'
                    : 'bg-[#10D97B]/20 text-[#10D97B]'
                }`}
              >
                {config.automationLocked ? (
                  <Lock className="w-4 h-4" />
                ) : (
                  <LockOpen className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#F8FAFC]">Profile Master Lock</span>
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold tracking-wider ${
                      config.automationLocked
                        ? 'bg-[#FF3B5C] text-white'
                        : 'bg-[#10D97B] text-[#070A11]'
                    }`}
                  >
                    {config.automationLocked ? 'LOCKED' : 'UNLOCKED'}
                  </span>
                </div>
                <p className="text-[11px] text-[#94A3B8] truncate">
                  {config.automationLocked
                    ? 'Automation blocked (skipped even on Start All). Unlock to run.'
                    : 'Profile open — unlocked tasks can run independently or via Start All.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleToggleMasterLock}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                config.automationLocked
                  ? 'bg-[#FF3B5C] hover:bg-[#FB7185] border-[#FF7A90]/60 text-white'
                  : 'bg-[#10D97B] hover:bg-[#5CF2A8] border-[#5CF2A8]/60 text-[#070A11]'
              }`}
            >
              {config.automationLocked ? 'Unlock Profile' : 'Lock Profile'}
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {notice && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border flex items-center justify-between gap-2 ${
                notice.tone === 'error'
                  ? 'lock-surface-red text-[#FF7A90]'
                  : 'bg-[#0C223B] border-[#38BDF8]/50 text-[#38BDF8]'
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                {notice.tone === 'error' ? (
                  <ShieldAlert className="w-4 h-4 shrink-0 text-[#FF3B5C]" />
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

          {/* PLATFORM SELECTOR + SINGLE / MULTI MODE SWITCHER */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Assigned Platform
              </label>
              <select
                value={config.site}
                disabled={busy}
                onChange={(e) => handleSiteChange(e.target.value as TaskSite)}
                aria-label="Assigned earning site"
                className="w-full px-3 py-2 rounded-xl bg-[#131B2B] border border-[#283754] text-xs font-semibold text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8] cursor-pointer"
              >
                {SITE_ORDER.map((site) => (
                  <option key={site} value={site} className="bg-[#0C111C]">
                    {TASK_SITES[site].name} ({TASK_SITES[site].tasks.length} tasks)
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Execution Mode
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070A11] border border-[#283754]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleModeSwitch('SINGLE')}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    config.mode === 'SINGLE'
                      ? 'bg-gradient-to-r from-[#38BDF8] to-[#00E5FF] text-[#070A11]'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  Single Mode
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleModeSwitch('MULTI')}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    config.mode === 'MULTI'
                      ? 'bg-gradient-to-r from-[#00F5B8] to-[#38BDF8] text-[#070A11]'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  Multi Mode
                </button>
              </div>
            </div>
          </div>

          {/* MODE HELPER HINT */}
          <div className="text-[11px] text-[#94A3B8] bg-[#131B2B] border border-[#1D2940] rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>
              {config.mode === 'SINGLE'
                ? 'Single Mode: Click any unlocked task card to immediately launch ONLY that task.'
                : 'Multi Mode: Toggle multiple unlocked tasks ON/OFF below, then press Start Auto.'}
            </span>
            <span className="font-mono text-[10px] text-[#38BDF8] shrink-0">
              {siteDef.tasks.length} tasks
            </span>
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
                  className={`rounded-xl p-3 border transition-all flex items-start justify-between gap-2.5 cursor-pointer select-none ${
                    isTaskLocked
                      ? 'lock-surface-red'
                      : isSelected
                        ? 'lock-surface-green ring-1 ring-[#10D97B]/40'
                        : 'bg-[#131B2B] border-[#283754] hover:border-[#38BDF8]/70'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                        isTaskLocked
                          ? 'bg-[#FF3B5C]/20 border-[#FF3B5C]/50 text-[#FF3B5C]'
                          : isSelected
                            ? 'bg-[#10D97B]/20 border-[#10D97B]/50 text-[#5CF2A8]'
                            : 'bg-[#0C111C] border-[#283754] text-[#38BDF8]'
                      }`}
                    >
                      <TaskIcon className="w-4 h-4" />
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
                      <div className="text-[10px] font-mono text-[#94A3B8] truncate">
                        {task.network} · {task.targetDomain}
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        {isTaskLocked ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FF3B5C]/25 border border-[#FF3B5C]/50 text-[9.5px] font-mono font-bold text-[#FF7A90]">
                            LOCKED
                          </span>
                        ) : isSelected ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#10D97B]/25 border border-[#10D97B]/50 text-[9.5px] font-mono font-bold text-[#5CF2A8]">
                            <Check className="w-2.5 h-2.5" />
                            {config.mode === 'SINGLE' ? 'ACTIVE' : 'ON'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#0C111C] border border-[#283754] text-[9.5px] font-mono text-[#64748B]">
                            OFF
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Dedicated Per-Task Red/Green Lock Button */}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(e) => handleToggleTaskLock(task.key, task.label, e)}
                    title={
                      isTaskLocked
                        ? `Locked (Red) — click to unlock ${task.label}`
                        : `Unlocked (Green) — click to lock ${task.label}`
                    }
                    className={`p-1.5 rounded-lg border shrink-0 transition-colors cursor-pointer ${
                      isTaskLocked
                        ? 'bg-[#FF3B5C]/25 border-[#FF3B5C]/70 text-[#FF3B5C] hover:bg-[#FF3B5C]/35'
                        : 'bg-[#10D97B]/15 border-[#10D97B]/50 text-[#10D97B] hover:bg-[#10D97B]/25'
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
          </div>

          {!canStart && !runtime.running && (
            <div className="flex items-center gap-2 text-[11px] text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/35 rounded-lg px-3 py-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {config.automationLocked
                  ? 'Profile Master Lock is enabled. Unlock this profile above to start automation.'
                  : 'Select at least one unlocked task above to start automation.'}
              </span>
            </div>
          )}
        </div>

        {/* FULL-WIDTH GRADIENT START / STOP ACTION FOOTER */}
        <div className="px-5 py-3.5 bg-[#081324] border-t border-[#283754] flex items-center gap-2.5">
          {!runtime.running ? (
            <button
              type="button"
              disabled={busy || !canStart}
              onClick={() => runAction(() => onStart(config.browserId))}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-extrabold text-[#070A11] bg-gradient-to-r from-[#00F5B8] via-[#10D97B] to-[#38BDF8] hover:brightness-110 disabled:opacity-35 disabled:cursor-not-allowed transition-all cursor-pointer shadow-lg shadow-[#00F5B8]/15"
            >
              <Play className="w-4 h-4 fill-current" />
              Start Auto ({config.mode === 'SINGLE' ? 'Single Task' : `${enabledUnlockedCount} Tasks`})
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => runAction(() => onStop(config.browserId))}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-extrabold text-white bg-gradient-to-r from-[#FF3B5C] to-[#FB7185] hover:brightness-110 transition-all cursor-pointer shadow-lg shadow-[#FF3B5C]/20"
              >
                <Square className="w-4 h-4 fill-current" />
                Stop Auto
              </button>
              <button
                type="button"
                disabled={busy || config.automationLocked}
                onClick={() => runAction(() => onRestart(config.browserId))}
                title="Restart Profile Automation"
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[#131B2B] hover:bg-[#1A253A] text-[#F8FAFC] border border-[#283754] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
                Restart
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
