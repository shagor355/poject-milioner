import React, { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bookmark,
  Check,
  CheckSquare,
  Copy,
  Eraser,
  ExternalLink,
  Gauge,
  Globe,
  Home,
  Info,
  KeyRound,
  Layers,
  Lock,
  LockOpen,
  Maximize2,
  Minimize2,
  Monitor,
  Power,
  RefreshCw,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Star,
  TimerOff,
  Volume2,
  VolumeX,
  X,
  Youtube,
} from 'lucide-react';
import type { BrowserSlotFull, GlobalSettings } from '../../shared/types.ts';

interface ProfileOptionsMenuProps {
  slot: BrowserSlotFull;
  isFullscreen: boolean;
  settings?: GlobalSettings;
  onClose: () => void;
  onBack: () => void;
  onForward: () => void;
  onToggleBookmark: () => void;
  onCopyLink: () => void;
  onRefresh: () => void;
  onChangeZoom: (nextZoom: number) => void;
  onOpenUrlBar: () => void;
  onOpenYouTube: () => void;
  onToggleDesktopSite: () => void;
  onToggleCountdownStop: () => void;
  onClearCache: () => void;
  onToggleFullscreen: () => void;
  onToggleMute: () => void;
  onOpenAutomationHub: () => void;
  onToggleMasterLock: () => void;
  onOpenProxy: () => void;
  onEditMobileDetails: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
  onStopProfile: () => void;
  onHome?: () => void;
  onLaunchRealChrome?: () => void;
  isRealChromeRunning?: boolean;
  onFocusRealChrome?: () => void;
  onCloseRealChrome?: () => void;
  onToggleLiveWeb?: () => void;
  isLiveWeb?: boolean;
  onToggleSelect?: () => void;
  isSelected?: boolean;
  onOpenTabsModal?: () => void;
  onOpenLogins?: () => void;
  onOpenFindInPage?: () => void;
  onOpenSpeedMode?: () => void;
  onOpenHumanMode?: () => void;
  onOpenFollowLimit?: () => void;
  onOpenTasksStats?: () => void;
}

export const ProfileOptionsMenu: React.FC<ProfileOptionsMenuProps> = ({
  slot,
  isFullscreen,
  settings,
  onClose,
  onBack,
  onForward,
  onToggleBookmark,
  onCopyLink,
  onRefresh,
  onChangeZoom,
  onOpenUrlBar,
  onOpenYouTube,
  onToggleDesktopSite,
  onToggleCountdownStop,
  onClearCache,
  onToggleFullscreen,
  onToggleMute,
  onOpenAutomationHub,
  onToggleMasterLock,
  onOpenProxy,
  onEditMobileDetails,
  onOpenSettings,
  onOpenAbout,
  onStopProfile,
  onHome,
  onLaunchRealChrome,
  isRealChromeRunning,
  onFocusRealChrome,
  onCloseRealChrome,
  onToggleLiveWeb,
  isLiveWeb,
  onToggleSelect,
  isSelected,
  onOpenTabsModal,
  onOpenLogins,
  onOpenFindInPage,
  onOpenSpeedMode,
  onOpenHumanMode,
  onOpenFollowLimit,
  onOpenTasksStats,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const { config, runtime } = slot;
  const isBookmarked = config.bookmarks.some((b) => b.url === runtime.primaryTabUrl);
  const showCountdownStop = config.site === 'PR_SOCIAL' || config.site === 'TURBO_BONUS';
  const proxyConnected = Boolean(
    config.proxyConfig?.enabled &&
      config.proxyConfig?.connected &&
      config.proxyConfig?.host?.trim() &&
      config.proxyConfig?.exitIp?.trim()
  );

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const MenuRow = ({
    onClick,
    icon: Icon,
    iconClass,
    tileClass,
    label,
    labelClass = 'text-[#E2E8F0]',
    right,
    danger = false,
  }: {
    onClick: () => void;
    icon: React.ComponentType<{ className?: string }>;
    iconClass: string;
    tileClass: string;
    label: string;
    labelClass?: string;
    right?: React.ReactNode;
    danger?: boolean;
  }) => (
    <button
      type="button"
      onClick={onClick}
      className={`w-full px-2.5 py-[5px] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
        danger ? 'hover:bg-[#340E1A]/70' : 'hover:bg-[#1A2338]/90'
      }`}
    >
      <span className="flex items-center gap-2 min-w-0">
        <span
          className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${tileClass}`}
        >
          <Icon className={`w-3 h-3 ${iconClass}`} />
        </span>
        <span className={`text-[11px] font-medium truncate ${labelClass}`}>{label}</span>
      </span>
      {right}
    </button>
  );

  return (
    <div
      ref={menuRef}
      role="menu"
      className="absolute right-1.5 top-8 z-50 w-[228px] rounded-xl bg-[#0B101C]/98 backdrop-blur-xl border border-[#222D45] shadow-[0_14px_38px_rgba(0,0,0,0.88)] overflow-hidden text-[11px] text-[#F8FAFC]"
    >
      {/* Subtle Top Neon Hairline */}
      <div className="h-[1.5px] w-full bg-gradient-to-r from-[#00E5FF]/80 via-[#38BDF8]/60 to-[#10B981]/80" />

      {/* 1. Compact Chrome Icon Action Row */}
      <div
        className={`grid ${isFullscreen && onOpenFindInPage ? 'grid-cols-5' : onHome ? 'grid-cols-6' : 'grid-cols-5'} divide-x divide-[#192236] border-b border-[#192236] bg-[#060911]/90`}
      >
        {isFullscreen && onOpenFindInPage ? (
          <>
            <button
              type="button"
              onClick={() => {
                onForward();
                onClose();
              }}
              title="Forward"
              className="py-1.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleBookmark();
                onClose();
              }}
              title={isBookmarked ? 'Remove Bookmark' : 'Bookmark'}
              className={`py-1.5 flex items-center justify-center hover:bg-[#1A2338] cursor-pointer ${
                isBookmarked ? 'text-[#F59E0B]' : 'text-[#94A3B8] hover:text-[#F59E0B]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-[#F59E0B]' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                onRefresh();
                onClose();
              }}
              title="Refresh"
              className="py-1.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleDesktopSite();
                onClose();
              }}
              title="Desktop Site"
              className={`py-1.5 flex items-center justify-center hover:bg-[#1A2338] cursor-pointer ${
                config.desktopSite ? 'text-[#38BDF8]' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenFindInPage();
                onClose();
              }}
              title="Find in Page"
              className="py-1.5 flex items-center justify-center text-[#94A3B8] hover:text-[#00E5FF] hover:bg-[#1A2338] cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <>
            {onHome && (
              <button
                type="button"
                onClick={() => {
                  onHome();
                  onClose();
                }}
                title="Home / New Tab"
                className="py-1.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onBack();
                onClose();
              }}
              title="Back"
              className="py-1.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onForward();
                onClose();
              }}
              title="Forward"
              className="py-1.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleBookmark();
                onClose();
              }}
              title={isBookmarked ? 'Remove Bookmark' : 'Bookmark Page'}
              className={`py-1.5 flex items-center justify-center hover:bg-[#1A2338] cursor-pointer ${
                isBookmarked ? 'text-[#F59E0B]' : 'text-[#94A3B8] hover:text-[#F59E0B]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-[#F59E0B]' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                onCopyLink();
                onClose();
              }}
              title="Copy Link"
              className="py-1.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onRefresh();
                onClose();
              }}
              title="Refresh"
              className="py-1.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>

      {/* 2. Compact Page Zoom Bar */}
      <div className="px-2.5 py-1.5 border-b border-[#192236] flex items-center justify-between gap-2 bg-[#060911]/50">
        <span className="text-[10.5px] font-medium text-[#94A3B8]">Zoom</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeZoom(Math.max(50, config.pageZoom - 10))}
            className="w-5 h-5 rounded bg-[#111828] border border-[#222D45] text-[#F8FAFC] hover:border-[#38BDF8] font-mono text-[11px] flex items-center justify-center cursor-pointer"
          >
            -
          </button>
          <button
            type="button"
            onClick={() => onChangeZoom(100)}
            title="Reset zoom to 100%"
            className="px-1.5 h-5 rounded bg-[#091124] border border-[#38BDF8]/40 text-[#38BDF8] font-mono text-[10px] font-semibold tabular-nums flex items-center justify-center cursor-pointer"
          >
            {config.pageZoom}%
          </button>
          <button
            type="button"
            onClick={() => onChangeZoom(Math.min(200, config.pageZoom + 10))}
            className="w-5 h-5 rounded bg-[#111828] border border-[#222D45] text-[#F8FAFC] hover:border-[#38BDF8] font-mono text-[11px] flex items-center justify-center cursor-pointer"
          >
            +
          </button>
        </div>
      </div>

      {/* 3. Compact Sleek Option Rows */}
      <div className="max-h-[340px] overflow-y-auto py-1 divide-y divide-[#192236]/40">
        <div className="py-0.5">
          <MenuRow
            onClick={() => {
              onToggleFullscreen();
              onClose();
            }}
            icon={isFullscreen ? Minimize2 : Maximize2}
            iconClass="text-[#00E5FF]"
            tileClass="bg-[#00E5FF]/15"
            label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen View'}
            labelClass="text-[#00E5FF] font-semibold"
          />
          <MenuRow
            onClick={() => {
              onOpenUrlBar();
              onClose();
            }}
            icon={Search}
            iconClass="text-[#38BDF8]"
            tileClass="bg-[#38BDF8]/12"
            label="Open URL / Search"
          />
          {onOpenTabsModal && (
            <MenuRow
              onClick={() => {
                onOpenTabsModal();
                onClose();
              }}
              icon={Bookmark}
              iconClass="text-[#F59E0B]"
              tileClass="bg-[#F59E0B]/12"
              label="Tabs · Bookmarks · History"
            />
          )}
          <MenuRow
            onClick={() => {
              onOpenAutomationHub();
              onClose();
            }}
            icon={SlidersHorizontal}
            iconClass="text-[#00F5B8]"
            tileClass="bg-[#00F5B8]/15"
            label="Automation Hub"
            labelClass="font-semibold text-[#F8FAFC]"
          />
          {onOpenLogins && (
            <MenuRow
              onClick={() => {
                onOpenLogins();
                onClose();
              }}
              icon={KeyRound}
              iconClass="text-[#00E5FF]"
              tileClass="bg-[#00E5FF]/12"
              label="Social Logins (11)"
            />
          )}
          <MenuRow
            onClick={() => {
              onOpenProxy();
              onClose();
            }}
            icon={Globe}
            iconClass={proxyConnected ? 'text-[#10D97B]' : 'text-[#38BDF8]'}
            tileClass={proxyConnected ? 'bg-[#10D97B]/15' : 'bg-[#38BDF8]/12'}
            label={
              proxyConnected
                ? `Proxy · ${config.proxyConfig.countryFlag} ${config.proxyConfig.exitIp}`
                : `Proxy Setup (P${config.slotNumber})`
            }
            labelClass={proxyConnected ? 'text-[#5CF2A8] font-mono text-[10.5px]' : 'text-[#E2E8F0]'}
          />
          {(onLaunchRealChrome || onFocusRealChrome) && (
            <div className="flex items-center">
              <div className="flex-1 min-w-0">
                <MenuRow
                  onClick={() => {
                    if (isRealChromeRunning && onFocusRealChrome) {
                      onFocusRealChrome();
                    } else {
                      onLaunchRealChrome?.();
                    }
                    onClose();
                  }}
                  icon={ExternalLink}
                  iconClass={isRealChromeRunning ? 'text-[#00F5B8]' : 'text-[#00E5FF]'}
                  tileClass={isRealChromeRunning ? 'bg-[#00F5B8]/15' : 'bg-[#00E5FF]/12'}
                  label={isRealChromeRunning ? 'Focus Real Chrome' : 'Open Real Chrome'}
                  labelClass={isRealChromeRunning ? 'text-[#00F5B8] font-semibold' : 'text-[#E2E8F0]'}
                />
              </div>
              {isRealChromeRunning && onCloseRealChrome && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseRealChrome();
                    onClose();
                  }}
                  title="Close Real Chrome"
                  className="px-2 py-1 text-[#94A3B8] hover:text-[#FF3B5C] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="py-0.5">
          {onToggleLiveWeb && (
            <MenuRow
              onClick={() => {
                onToggleLiveWeb();
                onClose();
              }}
              icon={Layers}
              iconClass="text-[#00F5B8]"
              tileClass="bg-[#00F5B8]/12"
              label={isLiveWeb ? 'Engine View' : 'Live Browser'}
            />
          )}
          {onToggleSelect && (
            <MenuRow
              onClick={() => {
                onToggleSelect();
                onClose();
              }}
              icon={isSelected ? CheckSquare : Square}
              iconClass={isSelected ? 'text-[#38BDF8]' : 'text-[#94A3B8]'}
              tileClass={isSelected ? 'bg-[#38BDF8]/15' : 'bg-[#1A2338]'}
              label={isSelected ? 'Deselect Profile' : 'Mark Profile'}
            />
          )}
          <MenuRow
            onClick={() => {
              onOpenYouTube();
              onClose();
            }}
            icon={Youtube}
            iconClass="text-[#FB7185]"
            tileClass="bg-[#FB7185]/15"
            label="Open YouTube"
          />
          <MenuRow
            onClick={() => {
              onToggleDesktopSite();
              onClose();
            }}
            icon={Monitor}
            iconClass="text-[#38BDF8]"
            tileClass={config.desktopSite ? 'bg-[#38BDF8]/20' : 'bg-[#1A2338]'}
            label="Desktop Site"
            labelClass={config.desktopSite ? 'text-[#38BDF8] font-semibold' : 'text-[#E2E8F0]'}
            right={config.desktopSite ? <Check className="w-3 h-3 text-[#38BDF8] shrink-0" /> : null}
          />
          {showCountdownStop && (
            <MenuRow
              onClick={() => {
                onToggleCountdownStop();
                onClose();
              }}
              icon={TimerOff}
              iconClass="text-[#94A3B8]"
              tileClass="bg-[#1A2338]"
              label="Countdown Stop"
              right={
                <span
                  className={`px-1.5 py-[1px] rounded text-[9px] font-mono font-bold border ${
                    config.countdownStop
                      ? 'bg-[#0A2E20] border-[#10D97B]/60 text-[#5CF2A8]'
                      : 'bg-[#060911] border-[#222D45] text-[#64748B]'
                  }`}
                >
                  {config.countdownStop ? 'ON' : 'OFF'}
                </span>
              }
            />
          )}
          <MenuRow
            onClick={() => {
              onToggleMute();
              onClose();
            }}
            icon={config.muted ? Volume2 : VolumeX}
            iconClass={config.muted ? 'text-[#F59E0B]' : 'text-[#94A3B8]'}
            tileClass={config.muted ? 'bg-[#F59E0B]/15' : 'bg-[#1A2338]'}
            label={config.muted ? 'Unmute Audio' : 'Mute Audio'}
          />
          <MenuRow
            onClick={() => {
              onClearCache();
              onClose();
            }}
            icon={Eraser}
            iconClass="text-[#94A3B8]"
            tileClass="bg-[#1A2338]"
            label="Clear Site Cache"
          />
        </div>

        <div className="py-0.5">
          {onOpenSpeedMode && (
            <MenuRow
              onClick={() => {
                onOpenSpeedMode();
                onClose();
              }}
              icon={Gauge}
              iconClass="text-[#38BDF8]"
              tileClass="bg-[#38BDF8]/12"
              label="Speed Mode"
              right={
                settings && (
                  <span className="text-[9.5px] font-mono text-[#00E5FF] shrink-0">
                    {settings.speedMode === 'FAST'
                      ? 'Fast'
                      : settings.speedMode === 'SLOW'
                        ? 'Slow'
                        : 'v13'}
                  </span>
                )
              }
            />
          )}
          {onOpenHumanMode && (
            <MenuRow
              onClick={() => {
                onOpenHumanMode();
                onClose();
              }}
              icon={Sparkles}
              iconClass="text-[#F59E0B]"
              tileClass="bg-[#F59E0B]/12"
              label="Human Mode"
              right={
                settings && (
                  <span
                    className={`px-1.5 py-[1px] rounded text-[9px] font-mono font-bold ${
                      settings.humanMode ? 'bg-[#0A2E20] text-[#5CF2A8]' : 'bg-[#060911] text-[#64748B]'
                    }`}
                  >
                    {settings.humanMode ? 'ON' : 'OFF'}
                  </span>
                )
              }
            />
          )}
          {onOpenFollowLimit && (
            <MenuRow
              onClick={() => {
                onOpenFollowLimit();
                onClose();
              }}
              icon={Shield}
              iconClass="text-[#10B981]"
              tileClass="bg-[#10B981]/12"
              label="Follow Limit"
              right={
                settings && (
                  <span
                    className={`px-1.5 py-[1px] rounded text-[9px] font-mono font-bold ${
                      settings.followLimitsEnabled
                        ? 'bg-[#271807] text-[#F59E0B]'
                        : 'bg-[#0A2E20] text-[#5CF2A8]'
                    }`}
                  >
                    {settings.followLimitsEnabled ? 'ON' : 'OFF'}
                  </span>
                )
              }
            />
          )}
          {onOpenTasksStats && (
            <MenuRow
              onClick={() => {
                onOpenTasksStats();
                onClose();
              }}
              icon={BarChart3}
              iconClass="text-[#00F5B8]"
              tileClass="bg-[#00F5B8]/12"
              label="Tasks & Stats"
            />
          )}
          <MenuRow
            onClick={() => {
              onToggleMasterLock();
              onClose();
            }}
            icon={config.automationLocked ? Lock : LockOpen}
            iconClass={config.automationLocked ? 'text-[#FF3B5C]' : 'text-[#10D97B]'}
            tileClass={config.automationLocked ? 'bg-[#340E1A]' : 'bg-[#0A2E20]'}
            label={config.automationLocked ? `Unlock P${config.slotNumber}` : `Lock P${config.slotNumber}`}
            labelClass={config.automationLocked ? 'text-[#FF7A90] font-semibold' : 'text-[#5CF2A8] font-semibold'}
            right={
              <span
                className={`px-1.5 py-[1px] rounded text-[8.5px] font-mono font-bold border ${
                  config.automationLocked
                    ? 'bg-[#340E1A] border-[#FF3B5C]/70 text-[#FF7A90]'
                    : 'bg-[#0A2E20] border-[#10D97B]/70 text-[#5CF2A8]'
                }`}
              >
                {config.automationLocked ? 'LOCK' : 'OPEN'}
              </span>
            }
          />
          <MenuRow
            onClick={() => {
              onEditMobileDetails();
              onClose();
            }}
            icon={Smartphone}
            iconClass="text-[#A78BFA]"
            tileClass="bg-[#A78BFA]/15"
            label="Edit Mobile Info"
          />
          <MenuRow
            onClick={() => {
              onOpenSettings();
              onClose();
            }}
            icon={Settings}
            iconClass="text-[#94A3B8]"
            tileClass="bg-[#1A2338]"
            label="Settings"
          />
          <MenuRow
            onClick={() => {
              onOpenAbout();
              onClose();
            }}
            icon={Info}
            iconClass="text-[#38BDF8]"
            tileClass="bg-[#38BDF8]/12"
            label="About Developer"
          />
        </div>

        <div className="py-0.5">
          <MenuRow
            onClick={() => {
              onStopProfile();
              onClose();
            }}
            icon={Power}
            iconClass="text-[#FF3B5C]"
            tileClass="bg-[#340E1A]"
            label={config.windowActive ? 'Stop Profile' : 'Start Window'}
            labelClass="text-[#FF7A90] font-semibold"
            danger
          />
        </div>
      </div>
    </div>
  );
};
