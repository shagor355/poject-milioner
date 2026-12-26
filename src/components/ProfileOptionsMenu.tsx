import React, { useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckSquare,
  Copy,
  Eraser,
  ExternalLink,
  Globe,
  Home,
  Info,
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
  SlidersHorizontal,
  Smartphone,
  Square,
  Star,
  TimerOff,
  Volume2,
  VolumeX,
  X,
  Youtube,
} from 'lucide-react';
import type { BrowserSlotFull } from '../../shared/types.ts';

interface ProfileOptionsMenuProps {
  slot: BrowserSlotFull;
  isFullscreen: boolean;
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
}

export const ProfileOptionsMenu: React.FC<ProfileOptionsMenuProps> = ({
  slot,
  isFullscreen,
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
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const { config, runtime } = slot;
  const isBookmarked = config.bookmarks.some((b) => b.url === runtime.primaryTabUrl);
  const showCountdownStop = config.site === 'PR_SOCIAL' || config.site === 'TURBO_BONUS';
  const proxyConnected = config.proxyConfig?.connected && config.proxyConfig?.exitIp;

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

  return (
    <div
      ref={menuRef}
      role="menu"
      className="absolute right-1 top-7 z-50 w-[268px] rounded-xl bg-[#1A253A] border border-[#283754] shadow-2xl shadow-black/70 overflow-hidden text-xs text-[#F8FAFC]"
    >
      {/* 1. Top Quick-Action Icon Row */}
      <div
        className={`grid ${onHome ? 'grid-cols-6' : 'grid-cols-5'} border-b border-[#283754] bg-[#131B2B]`}
      >
        {onHome && (
          <button
            type="button"
            onClick={() => {
              onHome();
              onClose();
            }}
            title="Home / New Tab"
            className="py-2.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
          >
            <Home className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onBack();
            onClose();
          }}
          title="Back"
          className="py-2.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            onForward();
            onClose();
          }}
          title="Forward"
          className="py-2.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            onToggleBookmark();
            onClose();
          }}
          title={isBookmarked ? 'Remove Bookmark' : 'Bookmark Page'}
          className={`py-2.5 flex items-center justify-center hover:bg-[#1A253A] cursor-pointer ${
            isBookmarked ? 'text-[#F59E0B]' : 'text-[#94A3B8] hover:text-[#F59E0B]'
          }`}
        >
          <Star className={`w-4 h-4 ${isBookmarked ? 'fill-[#F59E0B]' : ''}`} />
        </button>
        <button
          type="button"
          onClick={() => {
            onCopyLink();
            onClose();
          }}
          title="Copy Link"
          className="py-2.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
        >
          <Copy className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            onRefresh();
            onClose();
          }}
          title="Refresh"
          className="py-2.5 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* 2. Inline Page Zoom Row */}
      <div className="px-3.5 py-2.5 border-b border-[#283754] flex items-center justify-between gap-2">
        <span className="text-[#94A3B8] font-medium">Page Zoom</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeZoom(Math.max(50, config.pageZoom - 10))}
            className="w-7 h-7 rounded-lg bg-[#131B2B] border border-[#283754] text-[#F8FAFC] hover:border-[#38BDF8] font-mono cursor-pointer"
          >
            -
          </button>
          <button
            type="button"
            onClick={() => onChangeZoom(100)}
            title="Reset zoom to 100%"
            className="px-2 h-7 rounded-lg bg-[#0C223B] border border-[#38BDF8]/50 text-[#38BDF8] font-mono text-[11px] font-semibold tabular-nums cursor-pointer"
          >
            {config.pageZoom}%
          </button>
          <button
            type="button"
            onClick={() => onChangeZoom(Math.min(200, config.pageZoom + 10))}
            className="w-7 h-7 rounded-lg bg-[#131B2B] border border-[#283754] text-[#F8FAFC] hover:border-[#38BDF8] font-mono cursor-pointer"
          >
            +
          </button>
        </div>
      </div>

      {/* Scrollable Menu Items 3..16 */}
      <div className="max-h-[400px] overflow-y-auto py-1">
        {/* 3. Open URL / Search */}
        <button
          type="button"
          onClick={() => {
            onOpenUrlBar();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#131B2B] text-left cursor-pointer"
        >
          <Search className="w-4 h-4 text-[#38BDF8] shrink-0" />
          <span>Open URL / Search</span>
        </button>

        {/* 3b. Real Google Chrome (720x1600) */}
        {(onLaunchRealChrome || onFocusRealChrome) && (
          <div className="flex items-center hover:bg-[#131B2B]">
            <button
              type="button"
              onClick={() => {
                if (isRealChromeRunning && onFocusRealChrome) {
                  onFocusRealChrome();
                } else {
                  onLaunchRealChrome?.();
                }
                onClose();
              }}
              className="flex-1 px-3.5 py-2 flex items-center gap-2.5 text-left cursor-pointer"
            >
              <ExternalLink
                className={`w-4 h-4 shrink-0 ${
                  isRealChromeRunning ? 'text-[#00F5B8]' : 'text-[#00E5FF]'
                }`}
              />
              <span className={isRealChromeRunning ? 'text-[#00F5B8] font-medium' : ''}>
                {isRealChromeRunning
                  ? 'Focus Real Chrome (Live)'
                  : 'Open in Real Chrome (720×1600)'}
              </span>
            </button>
            {isRealChromeRunning && onCloseRealChrome && (
              <button
                type="button"
                onClick={() => {
                  onCloseRealChrome();
                  onClose();
                }}
                title="Close Real Chrome window"
                className="px-2.5 py-2 text-[#94A3B8] hover:text-[#FF3B5C] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* 3c. Live Browser / Engine View Toggle */}
        {onToggleLiveWeb && (
          <button
            type="button"
            onClick={() => {
              onToggleLiveWeb();
              onClose();
            }}
            className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-[#131B2B] text-left cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Layers className="w-4 h-4 text-[#00F5B8] shrink-0" />
              <span>{isLiveWeb ? 'Switch to Engine View' : 'Switch to Live Browser'}</span>
            </span>
          </button>
        )}

        {/* 3d. Select Profile for Batch Actions */}
        {onToggleSelect && (
          <button
            type="button"
            onClick={() => {
              onToggleSelect();
              onClose();
            }}
            className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-[#131B2B] text-left cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {isSelected ? (
                <CheckSquare className="w-4 h-4 text-[#38BDF8] shrink-0" />
              ) : (
                <Square className="w-4 h-4 text-[#94A3B8] shrink-0" />
              )}
              <span>{isSelected ? 'Deselect Profile' : 'Select Profile (Batch)'}</span>
            </span>
          </button>
        )}

        {/* 4. Open YouTube */}
        <button
          type="button"
          onClick={() => {
            onOpenYouTube();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#131B2B] text-left cursor-pointer"
        >
          <Youtube className="w-4 h-4 text-[#FB7185] shrink-0" />
          <span>Open YouTube</span>
        </button>

        {/* 5. Desktop Site */}
        <button
          type="button"
          onClick={() => {
            onToggleDesktopSite();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-[#131B2B] text-left cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <Monitor className="w-4 h-4 text-[#38BDF8] shrink-0" />
            <span className={config.desktopSite ? 'text-[#38BDF8] font-medium' : ''}>
              Desktop Site
            </span>
          </span>
          {config.desktopSite && <Check className="w-4 h-4 text-[#38BDF8]" />}
        </button>

        {/* 6. Countdown Stop (PR Social & Turbo Boost) */}
        {showCountdownStop && (
          <button
            type="button"
            onClick={() => {
              onToggleCountdownStop();
              onClose();
            }}
            className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-[#131B2B] text-left cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <TimerOff className="w-4 h-4 text-[#94A3B8] shrink-0" />
              <span>Countdown Stop</span>
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                config.countdownStop
                  ? 'bg-[#10B981]/20 border-[#10B981]/50 text-[#10B981]'
                  : 'bg-[#131B2B] border-[#283754] text-[#64748B]'
              }`}
            >
              {config.countdownStop ? 'ON' : 'OFF'}
            </span>
          </button>
        )}

        {/* 7. Clear Site Cache */}
        <button
          type="button"
          onClick={() => {
            onClearCache();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#131B2B] text-left cursor-pointer"
        >
          <Eraser className="w-4 h-4 text-[#94A3B8] shrink-0" />
          <span>Clear Site Cache</span>
        </button>

        {/* 8. Zoom Fullscreen / Exit Fullscreen */}
        <button
          type="button"
          onClick={() => {
            onToggleFullscreen();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#131B2B] text-left cursor-pointer"
        >
          {isFullscreen ? (
            <Minimize2 className="w-4 h-4 text-[#38BDF8] shrink-0" />
          ) : (
            <Maximize2 className="w-4 h-4 text-[#38BDF8] shrink-0" />
          )}
          <span>{isFullscreen ? 'Exit Fullscreen' : 'Zoom Fullscreen'}</span>
        </button>

        {/* 9. Mute / Unmute Audio */}
        <button
          type="button"
          onClick={() => {
            onToggleMute();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#131B2B] text-left cursor-pointer"
        >
          {config.muted ? (
            <Volume2 className="w-4 h-4 text-[#F59E0B] shrink-0" />
          ) : (
            <VolumeX className="w-4 h-4 text-[#94A3B8] shrink-0" />
          )}
          <span>{config.muted ? 'Unmute Audio' : 'Mute Audio'}</span>
        </button>

        <div className="my-1 border-t border-[#283754]" />

        {/* 10. Automation Options */}
        <button
          type="button"
          onClick={() => {
            onOpenAutomationHub();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#131B2B] text-left cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4 text-[#00F5B8] shrink-0" />
          <span className="font-medium text-[#F8FAFC]">Automation Options</span>
        </button>

        {/* 11. Lock Automation / Unlock Automation */}
        <button
          type="button"
          onClick={() => {
            onToggleMasterLock();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-[#131B2B] text-left cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            {config.automationLocked ? (
              <Lock className="w-4 h-4 text-[#FF3B5C] shrink-0" />
            ) : (
              <LockOpen className="w-4 h-4 text-[#10D97B] shrink-0" />
            )}
            <span className={config.automationLocked ? 'text-[#FF7A90]' : 'text-[#5CF2A8]'}>
              {config.automationLocked ? 'Unlock Automation' : 'Lock Automation'} (P{config.slotNumber})
            </span>
          </span>
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
              config.automationLocked
                ? 'bg-[#340E1A] border-[#FF3B5C]/70 text-[#FF7A90]'
                : 'bg-[#0A2E20] border-[#10D97B]/70 text-[#5CF2A8]'
            }`}
          >
            {config.automationLocked ? 'LOCKED' : 'OPEN'}
          </span>
        </button>

        {/* 12. Proxy */}
        <button
          type="button"
          onClick={() => {
            onOpenProxy();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#131B2B] text-left cursor-pointer"
        >
          <Globe className={`w-4 h-4 shrink-0 ${proxyConnected ? 'text-[#10B981]' : 'text-[#38BDF8]'}`} />
          <span className={`truncate ${proxyConnected ? 'text-[#10B981] font-mono text-[11px]' : ''}`}>
            {proxyConnected
              ? `Proxy · ${config.proxyConfig.countryFlag} ${config.proxyConfig.exitIp}`
              : `Proxy (P${config.slotNumber})`}
          </span>
        </button>

        {/* 13. Edit Mobile Details */}
        <button
          type="button"
          onClick={() => {
            onEditMobileDetails();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#131B2B] text-left cursor-pointer"
        >
          <Smartphone className="w-4 h-4 text-[#A78BFA] shrink-0" />
          <span>Edit Mobile Details</span>
        </button>

        {/* 14. Settings */}
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#131B2B] text-left cursor-pointer"
        >
          <Settings className="w-4 h-4 text-[#94A3B8] shrink-0" />
          <span>Settings</span>
        </button>

        {/* 15. About Developer */}
        <button
          type="button"
          onClick={() => {
            onOpenAbout();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#131B2B] text-left cursor-pointer"
        >
          <Info className="w-4 h-4 text-[#38BDF8] shrink-0" />
          <span>About Developer</span>
        </button>

        <div className="my-1 border-t border-[#283754]" />

        {/* 16. Stop Profile */}
        <button
          type="button"
          onClick={() => {
            onStopProfile();
            onClose();
          }}
          className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#340E1A]/60 text-[#FF7A90] text-left cursor-pointer"
        >
          <Power className="w-4 h-4 text-[#FF3B5C] shrink-0" />
          <span className="font-semibold">
            {config.windowActive ? 'Stop Profile' : 'Start Profile Window'}
          </span>
        </button>
      </div>
    </div>
  );
};
