import { useMemo, useState, type CSSProperties } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { GLOSSARY_ENTRIES } from '../data/glossary';
import type { GlossaryCategory, PageId } from '../types';
import { GlossaryCandleIllustration } from './CandleDiagram';

interface LearnViewProps {
  onNavigate: (page: PageId) => void;
}

type FilterValue = 'All' | GlossaryCategory;

const FILTERS: { value: FilterValue; label: string }[] = [
  { value: 'All', label: 'All (10)' },
  { value: 'Basics', label: 'Basics' },
  { value: 'Bullish', label: 'Bullish' },
  { value: 'Bearish', label: 'Bearish' },
  { value: 'Neutral', label: 'Neutral' },
];

export function LearnView({ onNavigate }: LearnViewProps) {
  const [filter, setFilter] = useState<FilterValue>('All');
  const [query, setQuery] = useState('');

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GLOSSARY_ENTRIES.filter((entry) => {
      const matchesFilter = filter === 'All' || entry.category === filter;
      const matchesQuery =
        !q ||
        entry.title.toLowerCase().includes(q) ||
        entry.meaning.toLowerCase().includes(q) ||
        entry.clue.toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });
  }, [filter, query]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E293B] pb-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
            Candlestick basics
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#94A3B8]">
            A beginner glossary of the 10 core shapes and patterns Candle Coach looks for when reading a chart.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('analyze')}
          className="cc-pressable group inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#22C55E] px-4 py-2 text-sm font-semibold text-[#052E16] hover:bg-[#4ADE80] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4ADE80]"
        >
          <span>Try Analyzing a Chart</span>
          <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Filter candlestick concepts"
          className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#1E293B] bg-[#111927] p-1"
        >
          {FILTERS.map((f) => {
            const active = filter === f.value;
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => setFilter(f.value)}
                className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#4ADE80] ${
                  active
                    ? 'bg-[#22C55E] text-[#052E16] font-semibold'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search patterns..."
            aria-label="Search candlestick patterns"
            className="min-h-[40px] w-full rounded-lg border border-[#1E293B] bg-[#111927] pl-9 pr-3 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#4ADE80] focus:outline-none"
          />
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-[#1E293B] bg-[#111927] p-8 text-center">
          <p className="text-sm font-medium text-[#F8FAFC]">
            No candlestick terms matched &ldquo;{query}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('All');
              setQuery('');
            }}
            className="mt-4 inline-flex min-h-[40px] items-center rounded-lg border border-[#334155] bg-[#0B111B] px-4 py-2 text-xs font-medium text-[#E2E8F0] hover:border-[#4ADE80] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {filteredEntries.map((entry, idx) => (
            <article
              key={`${filter}-${entry.id}`}
              style={{ '--cc-delay': `${Math.min(idx, 10) * 35}ms` } as CSSProperties}
              className="group cc-card-enter cc-surface-hover flex flex-col justify-between gap-4 rounded-xl border border-[#1E293B] bg-[#111927] p-6"
            >
              <div className="space-y-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
                    {entry.title}
                  </h2>
                  <p className="text-xs text-[#94A3B8] whitespace-nowrap shrink-0">
                    {entry.category} · {entry.signal}
                  </p>
                </div>

                <div className="overflow-hidden rounded-lg">
                  <div className="transition-transform duration-200 group-hover:scale-[1.015]">
                    <GlossaryCandleIllustration id={entry.id} />
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-[#E2E8F0]">
                  {entry.meaning}
                </p>
              </div>

              <div className="border-t border-[#1E293B] pt-3">
                <p className="text-xs leading-relaxed text-[#94A3B8]">
                  <span className="font-semibold text-[#CBD5E1]">What to look for: </span>
                  {entry.clue}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
