import { useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import type { PageId } from '../types';

interface TopBarProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  unreadAlertsCount: number;
}

const NAV_ITEMS: { id: PageId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'analyze', label: 'Analyze' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'learn', label: 'Learn' },
  { id: 'about', label: 'About' },
];

const LOGO_URL = '/assets/aistudio/file_000000003fcc82118750e4c07e7edeca_74343f52.png';

export function TopBar({ activePage, onNavigate, unreadAlertsCount }: TopBarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (page: PageId) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#1E293B]/90 bg-[#080D16]/80 backdrop-blur-xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#22C55E]/30 to-transparent"
      />

      <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-8 px-6 py-3">
        <button
          type="button"
          onClick={() => handleSelect('home')}
          className="group flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4ADE80]"
        >
          <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border border-[#38BDF8]/40 bg-[#070D19] shadow-sm transition-transform duration-200 group-hover:scale-105">
            <img
              src={LOGO_URL}
              alt="Candle Coach logo"
              className="h-full w-full scale-[1.28] object-cover"
            />
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-[#F8FAFC] transition-colors duration-150 group-hover:text-[#4ADE80]">
            Candle <span className="text-[#4ADE80]">Coach</span>
          </span>
        </button>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activePage === item.id;
            const showCount = item.id === 'alerts' && unreadAlertsCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`relative py-2 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4ADE80] ${
                  isActive
                    ? 'text-[#F8FAFC] font-semibold'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                <span>
                  {item.label}
                  {showCount ? (
                    <span className="ml-1.5 font-mono text-xs font-semibold text-[#FBBF24] tabular-nums">
                      ({unreadAlertsCount})
                    </span>
                  ) : null}
                </span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="cc-underline-in absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-[#22C55E] to-[#38BDF8]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleSelect('analyze')}
            className="cc-btn-primary hidden md:inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
          >
            <span>Upload Chart</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="cc-pressable inline-flex md:hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#1E293B] bg-[#101827] text-[#E2E8F0] hover:border-[#334155] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="cc-dropdown-in border-t border-[#1E293B] bg-[#080D16]/95 px-6 py-4 backdrop-blur-xl md:hidden">
          <nav aria-label="Mobile" className="flex flex-col gap-1.5">
            {NAV_ITEMS.map((item) => {
              const isActive = activePage === item.id;
              const showCount = item.id === 'alerts' && unreadAlertsCount > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`cc-pressable flex min-h-[44px] items-center justify-between rounded-lg px-3.5 text-left text-sm font-medium ${
                    isActive
                      ? 'bg-[#101827] text-[#4ADE80] border border-[#1E293B]'
                      : 'text-[#CBD5E1] hover:bg-[#101827] hover:text-[#F8FAFC]'
                  }`}
                >
                  <span>{item.label}</span>
                  {showCount ? (
                    <span className="font-mono text-xs font-semibold text-[#FBBF24] tabular-nums">
                      {unreadAlertsCount} new
                    </span>
                  ) : null}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleSelect('analyze')}
              className="cc-btn-primary mt-2 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-semibold cursor-pointer"
            >
              <span>Upload Chart</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
