import React, { useState } from 'react';
import {
  Bookmark,
  Clock,
  Globe,
  Layers,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { BookmarkItem, BrowserTabItem, HistoryItem, SearchEngine } from '../../shared/types.ts';
import { resolveUrlOrSearch } from './IsolatedBrowserFrame.tsx';

const DEFAULT_SPEED_DIALS: Array<{
  label: string;
  url: string;
  badge: string;
  color: string;
}> = [
  { label: 'Google', url: 'https://www.google.com/', badge: 'G', color: '#38BDF8' },
  { label: 'Gmail', url: 'https://mail.google.com/', badge: 'GM', color: '#EA4335' },
  { label: 'YouTube', url: 'https://m.youtube.com/', badge: 'YT', color: '#EF4444' },
  { label: 'Instagram', url: 'https://www.instagram.com/', badge: 'IG', color: '#EC4899' },
  { label: 'VK', url: 'https://m.vk.com/', badge: 'VK', color: '#2787F5' },
  { label: 'Facebook', url: 'https://m.facebook.com/', badge: 'FB', color: '#3B82F6' },
  { label: 'PR Social', url: 'https://pr.social/tasks', badge: 'PR', color: '#8B5CF6' },
  { label: 'Aviso', url: 'https://aviso.bz/tasks-surf', badge: 'AV', color: '#FB7185' },
  { label: 'SEO-Fast', url: 'https://seo-fast.top/work_serf', badge: 'SF', color: '#06B6D4' },
  { label: 'VKTarget', url: 'https://vktarget.ru/list/', badge: 'VKT', color: '#60A5FA' },
];

interface MobileNewTabPageProps {
  profileLabel: string;
  partition: string;
  searchEngine: SearchEngine;
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
  compact?: boolean;
  onNavigateUrl: (url: string) => void;
  onAddBookmark: (url: string, title: string) => void;
}

/**
 * Authentic Android Chrome-style New Tab Speed Dial page inside any profile tab (`about:newtab`).
 * Lets the user enter ANY custom URL or search keyword, tap shortcuts, or pin custom sites.
 */
export const MobileNewTabPage: React.FC<MobileNewTabPageProps> = ({
  profileLabel,
  partition,
  searchEngine,
  bookmarks,
  history,
  compact = false,
  onNavigateUrl,
  onAddBookmark,
}) => {
  const [query, setQuery] = useState('');
  const [addingShortcut, setAddingShortcut] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customUrl, setCustomUrl] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    onNavigateUrl(resolveUrlOrSearch(query.trim(), searchEngine));
  };

  const handleSaveShortcut = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    const resolved = resolveUrlOrSearch(customUrl.trim(), searchEngine);
    const label = customTitle.trim() || resolved.replace(/^https?:\/\/(www\.)?/, '').slice(0, 16);
    onAddBookmark(resolved, label);
    setCustomTitle('');
    setCustomUrl('');
    setAddingShortcut(false);
  };

  const shortcuts = compact ? DEFAULT_SPEED_DIALS.slice(0, 9) : DEFAULT_SPEED_DIALS;

  return (
    <div
      className={`flex-1 h-full overflow-y-auto bg-gradient-to-b from-[#081324] via-[#0B1220] to-[#070A11] text-[#F8FAFC] flex flex-col ${
        compact ? 'p-2.5 gap-2.5' : 'p-4 gap-4'
      }`}
    >
      {/* Brand + Partition Pill */}
      <div className="flex flex-col items-center text-center pt-1">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#131B2B] border border-[#283754] text-[10px] font-mono text-[#38BDF8]">
          <Globe className="w-3 h-3 text-[#00F5B8]" />
          <span>{profileLabel}</span>
          {!compact && <span className="text-[#64748B]">· {partition}</span>}
        </div>
        {!compact && (
          <div className="mt-2 text-base font-bold tracking-tight text-[#F8FAFC]">
            Mobile Browser <span className="text-[#38BDF8]">New Tab</span>
          </div>
        )}
      </div>

      {/* Custom URL / Search Omnibox */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-1.5 rounded-full bg-[#131B2B] border border-[#283754] focus-within:border-[#38BDF8] px-3 py-1.5 shadow-inner"
      >
        <Search className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type any URL (e.g. youtube.com) or search…"
          className="flex-1 min-w-0 bg-transparent text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none"
        />
        <button
          type="submit"
          className="px-2.5 py-0.5 rounded-full bg-[#38BDF8] hover:bg-[#00E5FF] text-[#070A11] text-[10px] font-bold cursor-pointer shrink-0"
        >
          Go
        </button>
      </form>

      {/* Speed Dial Shortcuts Grid */}
      <div className={`grid ${compact ? 'grid-cols-3 gap-1.5' : 'grid-cols-3 gap-2.5'}`}>
        {shortcuts.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onNavigateUrl(item.url)}
            className="group flex flex-col items-center gap-1.5 p-2 rounded-xl bg-[#131B2B]/85 hover:bg-[#1A253A] border border-[#1D2940] hover:border-[#38BDF8]/60 transition cursor-pointer"
          >
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs text-white shadow-sm"
              style={{ backgroundColor: item.color }}
            >
              {item.badge}
            </span>
            <span className="text-[10px] font-medium text-[#CBD5E1] group-hover:text-white truncate max-w-full">
              {item.label}
            </span>
          </button>
        ))}

        {/* User Custom Bookmarks */}
        {bookmarks.slice(0, compact ? 2 : 5).map((bm) => (
          <button
            key={bm.url}
            type="button"
            onClick={() => onNavigateUrl(bm.url)}
            className="group flex flex-col items-center gap-1.5 p-2 rounded-xl bg-[#131B2B]/85 hover:bg-[#1A253A] border border-[#1D2940] hover:border-[#10D97B]/60 transition cursor-pointer"
          >
            <span className="w-8 h-8 rounded-xl bg-[#0A2E20] border border-[#10D97B]/50 flex items-center justify-center text-[#5CF2A8]">
              <Bookmark className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-medium text-[#CBD5E1] group-hover:text-white truncate max-w-full">
              {bm.title}
            </span>
          </button>
        ))}

        {/* + Add Custom URL Shortcut */}
        {!compact && (
          <button
            type="button"
            onClick={() => setAddingShortcut((v) => !v)}
            className="flex flex-col items-center justify-center gap-1.5 p-2 rounded-xl bg-[#0C111C] hover:bg-[#1A253A] border border-dashed border-[#283754] hover:border-[#38BDF8] transition cursor-pointer"
          >
            <span className="w-8 h-8 rounded-xl bg-[#1A253A] flex items-center justify-center text-[#38BDF8]">
              <Plus className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-medium text-[#94A3B8]">Add Site</span>
          </button>
        )}
      </div>

      {/* Inline Custom Shortcut Creator */}
      {addingShortcut && !compact && (
        <form
          onSubmit={handleSaveShortcut}
          className="rounded-xl bg-[#131B2B] border border-[#38BDF8]/50 p-2.5 space-y-2"
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#38BDF8]">
            <span>Pin Custom Website</span>
            <button
              type="button"
              onClick={() => setAddingShortcut(false)}
              className="text-[#94A3B8] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="Name (e.g. Facebook, TikTok)"
            className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-xs text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8]"
          />
          <input
            type="text"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            placeholder="URL (e.g. https://m.facebook.com)"
            required
            className="w-full px-2.5 py-1.5 rounded-lg bg-[#070A11] border border-[#283754] text-xs font-mono text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8]"
          />
          <button
            type="submit"
            className="w-full py-1.5 rounded-lg bg-[#10D97B] hover:bg-[#00F5B8] text-[#070A11] text-xs font-bold cursor-pointer"
          >
            Save Shortcut
          </button>
        </form>
      )}

      {/* Recent History Quick Links */}
      {!compact && history.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#64748B]">
            <Clock className="w-3 h-3" />
            <span>Recent in {profileLabel}</span>
          </div>
          <div className="space-y-1">
            {history.slice(0, 4).map((h, i) => (
              <button
                key={`${h.url}-${i}`}
                type="button"
                onClick={() => onNavigateUrl(h.url)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#131B2B]/60 hover:bg-[#1A253A] border border-[#1D2940] text-left cursor-pointer"
              >
                <span className="text-[11px] text-[#CBD5E1] truncate">{h.title || h.url}</span>
                <span className="text-[9.5px] font-mono text-[#64748B] truncate max-w-[110px]">
                  {h.url.replace(/^https?:\/\/(www\.)?/, '')}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface MobileTabSwitcherOverlayProps {
  tabs: BrowserTabItem[];
  workerTabOpen: boolean;
  workerTabUrl: string;
  workerTabTitle: string;
  compact?: boolean;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: () => void;
  onSelectWorkerTab?: () => void;
  onCloseWorkerTab?: () => void;
  onCloseOverlay: () => void;
}

/**
 * Android Chrome-style Tab Grid Switcher overlay right inside the mobile browser frame.
 * Triggered by tapping the square `[1]` / `[2]` tab counter button.
 */
export const MobileTabSwitcherOverlay: React.FC<MobileTabSwitcherOverlayProps> = ({
  tabs,
  workerTabOpen,
  workerTabUrl,
  workerTabTitle,
  compact = false,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onSelectWorkerTab,
  onCloseWorkerTab,
  onCloseOverlay,
}) => {
  const totalCount = tabs.length + (workerTabOpen ? 1 : 0);

  return (
    <div className="absolute inset-0 z-30 bg-[#070A11]/98 backdrop-blur-sm flex flex-col">
      {/* Top Switcher Bar */}
      <div className="px-3 py-2 bg-[#0C182C] border-b border-[#283754] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            onNewTab();
            onCloseOverlay();
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#38BDF8] hover:bg-[#00E5FF] text-[#070A11] text-[11px] font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Tab
        </button>
        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#94A3B8]">
          <Layers className="w-3 h-3 text-[#38BDF8]" />
          {totalCount} Tab{totalCount === 1 ? '' : 's'}
        </span>
        <button
          type="button"
          onClick={onCloseOverlay}
          className="p-1 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
          title="Close Tab Switcher"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tab Cards Grid */}
      <div
        className={`flex-1 overflow-y-auto p-2.5 grid content-start gap-2 ${
          compact ? 'grid-cols-1' : 'grid-cols-2'
        }`}
      >
        {tabs.map((tab, idx) => {
          const isNewTab = tab.url === 'about:newtab';
          return (
            <div
              key={tab.id}
              className={`rounded-xl overflow-hidden border transition flex flex-col ${
                tab.active
                  ? 'bg-[#131B2B] border-[#00E5FF] shadow-[0_0_12px_rgba(0,229,255,0.2)]'
                  : 'bg-[#0C111C] border-[#283754] hover:border-[#38BDF8]/60'
              }`}
            >
              <div className="px-2 py-1.5 bg-[#081324] border-b border-[#1D2940] flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onSelectTab(tab.id);
                    onCloseOverlay();
                  }}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <Globe
                    className={`w-3 h-3 shrink-0 ${
                      tab.active ? 'text-[#00F5B8]' : 'text-[#64748B]'
                    }`}
                  />
                  <span className="text-[10.5px] font-semibold text-[#F8FAFC] truncate">
                    {isNewTab ? 'New Tab' : tab.title || `Tab ${idx + 1}`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onCloseTab(tab.id)}
                  title="Close Tab"
                  className="p-0.5 rounded text-[#94A3B8] hover:text-[#FF3B5C] hover:bg-[#340E1A] cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectTab(tab.id);
                  onCloseOverlay();
                }}
                className="p-2.5 text-left flex-1 flex flex-col justify-between gap-2 min-h-[68px] cursor-pointer"
              >
                <div className="text-[10px] font-mono text-[#38BDF8] break-all line-clamp-2">
                  {isNewTab ? 'Speed Dial · Type any URL' : tab.url.replace(/^https?:\/\//, '')}
                </div>
                <div className="flex items-center justify-between text-[9px] font-mono text-[#64748B]">
                  <span>Tab #{idx + 1}</span>
                  {tab.active && <span className="text-[#00F5B8] font-bold">ACTIVE</span>}
                </div>
              </button>
            </div>
          );
        })}

        {/* Ephemeral Worker / Popup Tab (Tab 2) if open */}
        {workerTabOpen && (
          <div className="rounded-xl overflow-hidden border border-[#F59E0B]/70 bg-[#131B2B] flex flex-col">
            <div className="px-2 py-1.5 bg-[#1F1507] border-b border-[#F59E0B]/30 flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => {
                  onSelectWorkerTab?.();
                  onCloseOverlay();
                }}
                className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
              >
                <Sparkles className="w-3 h-3 text-[#F59E0B] shrink-0" />
                <span className="text-[10.5px] font-semibold text-[#F59E0B] truncate">
                  {workerTabTitle || 'Worker Popup Tab'}
                </span>
              </button>
              {onCloseWorkerTab && (
                <button
                  type="button"
                  onClick={onCloseWorkerTab}
                  title="Close Worker Tab"
                  className="p-0.5 rounded text-[#94A3B8] hover:text-[#FF3B5C] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                onSelectWorkerTab?.();
                onCloseOverlay();
              }}
              className="p-2.5 text-left flex-1 flex flex-col justify-between gap-2 min-h-[68px] cursor-pointer"
            >
              <div className="text-[10px] font-mono text-[#FBBF24] break-all line-clamp-2">
                {workerTabUrl.replace(/^https?:\/\//, '')}
              </div>
              <span className="text-[9px] font-mono text-[#F59E0B]">POPUP / WORKER TAB</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
