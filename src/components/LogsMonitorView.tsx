import React, { useMemo, useState } from 'react';
import { Pause, Play, Search, Trash2 } from 'lucide-react';
import { TASK_SITES } from '../../shared/platforms.ts';
import type { AutomationLogEntry, BrowserSlotFull, LogCategory } from '../../shared/types.ts';

interface LogsMonitorViewProps {
  logs: AutomationLogEntry[];
  slots: BrowserSlotFull[];
  streamPaused: boolean;
  onTogglePause: () => void;
  onClearLogs: () => Promise<void>;
  onOpenFullView: (browserId: string) => void;
}

const CATEGORIES: Array<'ALL' | LogCategory> = [
  'ALL',
  'COMPLETION',
  'CAPTCHA',
  'SKIP',
  'SAFETY_LOCK',
  'COOLDOWN',
  'WATCHDOG',
  'LOGIN_WALL',
  'WORKER_TAB',
  'VISUAL_FALLBACK',
  'PROXY',
  'ENGINE',
  'ERROR',
];

const CATEGORY_TONES: Record<LogCategory, string> = {
  COMPLETION: 'text-[#00F5B8]',
  CAPTCHA: 'text-[#00E5FF]',
  SKIP: 'text-[#F59E0B]',
  SAFETY_LOCK: 'text-[#FF3B5C]',
  COOLDOWN: 'text-[#F59E0B]',
  WATCHDOG: 'text-[#A78BFA]',
  LOGIN_WALL: 'text-[#FB7185]',
  WORKER_TAB: 'text-[#38BDF8]',
  VISUAL_FALLBACK: 'text-[#FB7185]',
  PROXY: 'text-[#10D97B]',
  ENGINE: 'text-[#94A3B8]',
  ERROR: 'text-[#FF3B5C]',
};

export const LogsMonitorView: React.FC<LogsMonitorViewProps> = ({
  logs,
  slots,
  streamPaused,
  onTogglePause,
  onClearLogs,
  onOpenFullView,
}) => {
  const [browserFilter, setBrowserFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | LogCategory>('ALL');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (browserFilter !== 'ALL' && entry.browserId !== browserFilter) return false;
      if (categoryFilter !== 'ALL' && entry.category !== categoryFilter) return false;
      if (q) {
        const hay = `${entry.browserName} ${entry.browserId} ${entry.message} ${entry.details ?? ''} ${entry.taskKey ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, browserFilter, categoryFilter, search]);

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0C111C] border border-[#283754] rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter logs by message, captcha, task…"
              className="w-full pl-9 pr-3 py-2 bg-[#070A11] border border-[#1D2940] rounded-xl text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          <select
            value={browserFilter}
            onChange={(e) => setBrowserFilter(e.target.value)}
            aria-label="Filter logs by browser slot"
            className="px-3 py-2 bg-[#070A11] border border-[#1D2940] rounded-xl text-xs text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8] cursor-pointer"
          >
            <option value="ALL">All {slots.length} Profiles</option>
            {slots.map((s) => (
              <option key={s.config.browserId} value={s.config.browserId}>
                P{s.config.slotNumber} · {s.config.name}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | LogCategory)}
            aria-label="Filter logs by event category"
            className="px-3 py-2 bg-[#070A11] border border-[#1D2940] rounded-xl text-xs text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8] cursor-pointer"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'ALL' ? 'All Event Types' : cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-[#94A3B8] tabular-nums mr-1">
            {filtered.length} events
          </span>
          <button
            type="button"
            onClick={onTogglePause}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
              streamPaused
                ? 'bg-[#F59E0B]/20 border-[#F59E0B]/60 text-[#F59E0B]'
                : 'bg-[#131B2B] border-[#283754] text-[#F8FAFC] hover:bg-[#1A253A]'
            }`}
          >
            {streamPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {streamPaused ? 'Resume Stream' : 'Pause Stream'}
          </button>
          <button
            type="button"
            onClick={onClearLogs}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#131B2B] border border-[#283754] text-[#94A3B8] hover:text-[#FF7A90] hover:border-[#FF3B5C]/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Structured Event Table */}
      <div className="rounded-2xl bg-[#0C111C] border border-[#283754] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#64748B]">
            No automation events recorded for the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#131B2B] z-10 border-b border-[#283754]">
                <tr className="text-[11px] font-mono text-[#94A3B8]">
                  <th className="py-3 px-4 font-semibold w-[92px]">Time</th>
                  <th className="py-3 px-4 font-semibold w-[145px]">Profile</th>
                  <th className="py-3 px-4 font-semibold w-[110px]">Platform</th>
                  <th className="py-3 px-4 font-semibold w-[135px]">Category</th>
                  <th className="py-3 px-4 font-semibold">Event Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D2940] text-xs">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#131B2B]/60 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#64748B] tabular-nums whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenFullView(entry.browserId)}
                        className="font-semibold text-[#F8FAFC] hover:text-[#38BDF8] transition-colors cursor-pointer"
                      >
                        {entry.browserName}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-[#94A3B8] whitespace-nowrap">
                      {TASK_SITES[entry.site]?.shortName ?? entry.site}
                    </td>
                    <td
                      className={`py-2.5 px-4 font-mono text-[11px] font-bold whitespace-nowrap ${
                        CATEGORY_TONES[entry.category] ?? 'text-[#94A3B8]'
                      }`}
                    >
                      {entry.category}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-[#F8FAFC]">{entry.message}</div>
                      {entry.details && (
                        <div className="text-[11px] font-mono text-[#94A3B8] mt-0.5">
                          {entry.details}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
