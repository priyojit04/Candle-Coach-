import type { CSSProperties } from 'react';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import type { PageId } from '../types';

interface AboutViewProps {
  onNavigate: (page: PageId) => void;
}

const LOGO_URL = '/assets/aistudio/file_000000003fcc82118750e4c07e7edeca_74343f52.png';

export function AboutView({ onNavigate }: AboutViewProps) {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="cc-card-enter flex flex-col items-start gap-5 border-b border-[#1E293B] pb-6 sm:flex-row sm:items-center">
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border border-[#38BDF8]/40 bg-[#070D19] shadow-lg shadow-[#0284C7]/15 sm:h-24 sm:w-24">
          <img
            src={LOGO_URL}
            alt="Candle Coach official logo"
            className="h-full w-full scale-[1.28] object-cover"
          />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
            About Candle Coach
          </h1>
          <p className="mt-2 text-base leading-relaxed text-[#94A3B8]">
            Candle Coach is a learning tool for beginners. It uses vision AI to read the candles in a chart screenshot you upload and explain them in plain, everyday English.
          </p>
        </div>
      </div>

      <section className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div
          style={{ '--cc-delay': '45ms' } as CSSProperties}
          className="cc-card-enter cc-surface-hover rounded-xl border border-[#1E293B] bg-[#111927] p-6"
        >
          <h2 className="font-display text-base font-semibold text-[#F8FAFC]">
            What Candle Coach does
          </h2>
          <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#CBD5E1]">
            <li>Reads visible green and red candles from your chart screenshot.</li>
            <li>Names common patterns like hammers, dojis, engulfing bars, and stars.</li>
            <li>Summarizes the recent direction and rough support or resistance areas.</li>
            <li>Explains every pattern in simple sentences without trading jargon.</li>
          </ul>
        </div>

        <div
          style={{ '--cc-delay': '95ms' } as CSSProperties}
          className="cc-card-enter cc-surface-hover rounded-xl border border-[#1E293B] bg-[#111927] p-6"
        >
          <h2 className="font-display text-base font-semibold text-[#F8FAFC]">
            What it does not do
          </h2>
          <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#CBD5E1]">
            <li>Does not fetch live stock or crypto prices.</li>
            <li>Does not predict or guarantee where any market will move next.</li>
            <li>Does not invent price levels that are missing from your screenshot.</li>
            <li>Does not replace independent research or licensed financial advice.</li>
          </ul>
        </div>
      </section>

      <section
        aria-labelledby="disclaimer-heading"
        style={{ '--cc-delay': '140ms' } as CSSProperties}
        className="cc-card-enter cc-surface-hover rounded-xl border border-[#1E293B] bg-[#111927] p-6"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
          <div>
            <h2 id="disclaimer-heading" className="font-display text-base font-semibold text-[#F8FAFC]">
              Educational disclaimer
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
              Important: this is not financial advice. No tool can guarantee where a market will go. Candlestick patterns only describe what buyers and sellers have already done in the visible chart. Trading carries risk, so never invest money you cannot afford to lose.
            </p>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-4 pt-2">
        <button
          type="button"
          onClick={() => onNavigate('analyze')}
          className="cc-pressable group inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#22C55E] px-5 py-2.5 text-sm font-semibold text-[#052E16] hover:bg-[#4ADE80] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
        >
          <span>Analyze a Chart</span>
          <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('learn')}
          className="cc-pressable inline-flex min-h-[44px] items-center rounded-lg border border-[#1E293B] bg-[#111927] px-5 py-2.5 text-sm font-medium text-[#E2E8F0] hover:border-[#334155] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
        >
          Read Candlestick Basics
        </button>
      </div>
    </div>
  );
}
