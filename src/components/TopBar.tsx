import { Crosshair } from 'lucide-react';
import type { SidebarTab } from '../types';

interface TopBarProps {
  activeTab: SidebarTab;
  savedCount: number;
  onSelectTab: (tab: SidebarTab) => void;
  onLocateUser: () => void;
  isLocatingUser: boolean;
}

export function TopBar({
  activeTab,
  savedCount,
  onSelectTab,
  onLocateUser,
  isLocatingUser,
}: TopBarProps) {
  return (
    <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-4 md:px-6 flex items-center justify-between gap-8 z-30">
      {/* Zone 1: Single text element wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('locator')}
        className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 rounded"
      >
        netallocation.com
      </button>

      {/* Zone 2: Clean single-line text navigation links */}
      <nav
        aria-label="Primary navigation"
        className="hidden sm:flex items-center gap-6 text-sm font-medium"
      >
        <button
          type="button"
          onClick={() => onSelectTab('locator')}
          className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
            activeTab === 'locator'
              ? 'text-slate-900'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          Locator
          {activeTab === 'locator' && (
            <span className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-blue-700" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('directory')}
          className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
            activeTab === 'directory'
              ? 'text-slate-900'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          Directory
          {activeTab === 'directory' && (
            <span className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-blue-700" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('saved')}
          className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
            activeTab === 'saved'
              ? 'text-slate-900'
              : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          {savedCount > 0 ? `Saved (${savedCount})` : 'Saved'}
          {activeTab === 'saved' && (
            <span className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-blue-700" />
          )}
        </button>
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onLocateUser}
          disabled={isLocatingUser}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 active:bg-slate-950 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
        >
          <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
          {isLocatingUser ? 'Locating…' : 'My Location'}
        </button>
      </div>
    </header>
  );
}
