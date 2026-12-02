import { ArrowRight, CircleHelp, CornerDownLeft, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { navLeaves } from '@/config/navigation';
import { HELP_FAQS, isForRole } from '@/config/help-content';
import { cn } from '@/lib/utils';
import type { Role } from '@/types/api';

interface PaletteEntry {
  id: string;
  kind: 'page' | 'help';
  label: string;
  hint: string;
  to: string;
  icon: typeof CircleHelp;
}

const MAX_HELP_RESULTS = 5;

function score(text: string, query: string): number {
  const haystack = text.toLowerCase();
  if (haystack.startsWith(query)) return 3;
  if (haystack.split(/\s+/).some((word) => word.startsWith(query))) return 2;
  return haystack.includes(query) ? 1 : 0;
}

/** Mounted only while open, so every opening starts with a fresh query. */
export function CommandPalette({ onClose, role }: { onClose: () => void; role: Role | undefined }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const pages = useMemo<PaletteEntry[]>(
    () =>
      navLeaves(role).map((leaf) => ({
        id: `page:${leaf.to}`,
        kind: 'page' as const,
        label: leaf.label,
        hint: leaf.group && leaf.group !== leaf.label ? `${leaf.section} · ${leaf.group}` : leaf.section,
        to: leaf.to,
        icon: leaf.icon,
      })),
    [role],
  );

  const results = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pages;

    const matchedPages = pages
      .map((entry) => ({ entry, rank: Math.max(score(entry.label, q), score(entry.hint, q) > 0 ? 0.5 : 0) }))
      .filter((match) => match.rank > 0)
      .sort((a, b) => b.rank - a.rank)
      .map((match) => match.entry);

    const matchedHelp = HELP_FAQS.filter((faq) => isForRole(faq.roles, role))
      .map((faq) => ({
        faq,
        rank: score(faq.question, q) * 2 + (faq.answer.some((paragraph) => paragraph.toLowerCase().includes(q)) ? 1 : 0),
      }))
      .filter((match) => match.rank > 0)
      .sort((a, b) => b.rank - a.rank)
      .slice(0, MAX_HELP_RESULTS)
      .map<PaletteEntry>(({ faq }) => ({
        id: `help:${faq.id}`,
        kind: 'help',
        label: faq.question,
        hint: 'Help Center',
        to: `/help?q=${encodeURIComponent(query.trim())}#${faq.id}`,
        icon: CircleHelp,
      }));

    return [...matchedPages, ...matchedHelp];
  }, [pages, query, role]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    document.body.style.overflow = 'hidden';
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = '';
    };
  }, []);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    onClose();
    void navigate(entry.to);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(results[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  const firstHelpIndex = results.findIndex((entry) => entry.kind === 'help');

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-900/40 p-4 pt-[12vh] backdrop-blur-[2px] animate-fade-in">
      <button type="button" className="absolute inset-0 cursor-default" aria-label="Close search" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search pages and help"
        onKeyDown={onKeyDown}
        className="relative w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-pop ring-1 ring-slate-900/5 animate-pop-in"
      >
        <div className="flex items-center gap-3 border-b border-slate-100 px-4">
          <Search className="h-4.5 w-4.5 shrink-0 text-slate-400" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            placeholder="Jump to a page or search help…"
            className="h-13 w-full bg-transparent text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-results"
            aria-activedescendant={results[active] ? `palette-${active}` : undefined}
          />
          <kbd className="hidden rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 sm:block">
            Esc
          </kbd>
        </div>

        <ul ref={listRef} id="command-palette-results" role="listbox" className="scrollbar-thin max-h-[52vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <li className="px-3 py-10 text-center text-sm text-slate-500">
              No pages or help articles match “{query}”.
            </li>
          ) : (
            results.map((entry, index) => (
              <li key={entry.id} role="presentation">
                {index === 0 && entry.kind === 'page' ? <GroupLabel>Pages</GroupLabel> : null}
                {index === firstHelpIndex ? <GroupLabel>Help articles</GroupLabel> : null}
                <button
                  type="button"
                  id={`palette-${index}`}
                  role="option"
                  aria-selected={index === active}
                  data-index={index}
                  onMouseMove={() => setActive(index)}
                  onClick={() => choose(entry)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors',
                    index === active ? 'bg-brand-50 text-brand-800' : 'text-slate-700',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1',
                      index === active ? 'bg-white text-brand-600 ring-brand-200' : 'bg-slate-50 text-slate-500 ring-slate-200',
                    )}
                  >
                    <entry.icon className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{entry.label}</span>
                    <span className="block truncate text-xs text-slate-500">{entry.hint}</span>
                  </span>
                  {index === active ? <ArrowRight className="h-4 w-4 shrink-0 text-brand-500" aria-hidden /> : null}
                </button>
              </li>
            ))
          )}
        </ul>

        <div className="flex items-center gap-4 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> to move
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>
              <CornerDownLeft className="h-3 w-3" aria-hidden />
            </Kbd>
            to open
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function GroupLabel({ children }: { children: string }) {
  return <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{children}</p>;
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-slate-200 bg-white px-1 font-sans text-[11px] text-slate-600">
      {children}
    </kbd>
  );
}
