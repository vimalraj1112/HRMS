import { ArrowRight, ChevronDown, LifeBuoy, Link2, Search, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/States';
import {
  HELP_CATEGORIES,
  HELP_FAQS,
  HELP_WORKFLOWS,
  isForRole,
  type HelpCategoryId,
  type HelpFaq,
} from '@/config/help-content';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';

const ACTOR_TONE: Record<string, string> = {
  Employee: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  Manager: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  HR: 'bg-brand-50 text-brand-700 ring-brand-600/20',
  Finance: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  Recruiter: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  System: 'bg-slate-100 text-slate-600 ring-slate-500/20',
};

function prettyRole(role: string | undefined): string {
  return (role ?? '')
    .split('_')
    .map((word) => (word === 'HR' ? word : word.charAt(0) + word.slice(1).toLowerCase()))
    .join(' ');
}

function matches(faq: HelpFaq, query: string): boolean {
  if (!query) return true;
  const text = `${faq.question} ${faq.answer.join(' ')}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => text.includes(term));
}

/** Wraps search terms in <mark> so readers can see why an answer matched. */
function Highlight({ text, query }: { text: string; query: string }) {
  const terms = query.trim().split(/\s+/).filter((term) => term.length > 1);
  if (terms.length === 0) return <>{text}</>;
  const pattern = new RegExp(`(${terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return (
    <>
      {text.split(pattern).map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} className="rounded bg-amber-100 px-0.5 text-inherit">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

function Answer({ faq, query }: { faq: HelpFaq; query: string }) {
  const blocks: ReactNode[] = [];
  let steps: string[] = [];
  const flush = () => {
    if (steps.length === 0) return;
    blocks.push(
      <ol key={`steps-${blocks.length}`} className="space-y-2">
        {steps.map((step, index) => (
          <li key={step} className="flex gap-3">
            <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-semibold text-brand-700 ring-1 ring-inset ring-brand-200">
              {index + 1}
            </span>
            <span>
              <Highlight text={step} query={query} />
            </span>
          </li>
        ))}
      </ol>,
    );
    steps = [];
  };

  faq.answer.forEach((paragraph) => {
    const step = /^\d+\.\s+(.*)$/.exec(paragraph);
    if (step) {
      steps.push(step[1] ?? paragraph);
      return;
    }
    flush();
    blocks.push(
      <p key={`p-${blocks.length}`}>
        <Highlight text={paragraph} query={query} />
      </p>,
    );
  });
  flush();

  return <div className="space-y-3 text-sm leading-relaxed text-slate-600">{blocks}</div>;
}

export function HelpCenterPage() {
  const role = useAuthStore((state) => state.user?.role);
  const [searchParams, setSearchParams] = useSearchParams();
  const { hash } = useLocation();
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [category, setCategory] = useState<HelpCategoryId | 'all'>('all');
  const [allRoles, setAllRoles] = useState(false);
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set(hash ? [hash.slice(1)] : []));

  // Keep the query in the URL so a search can be shared or bookmarked.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      if ((searchParams.get('q') ?? '') === query.trim()) return;
      setSearchParams(
        (params) => {
          if (query.trim()) params.set('q', query.trim());
          else params.delete('q');
          return params;
        },
        { replace: true, preventScrollReset: true },
      );
    }, 250);
    return () => window.clearTimeout(handle);
  }, [query, searchParams, setSearchParams]);

  // Deep link: /help#faq-id opens that answer (state adjusted during render) and scrolls to it.
  const [lastHash, setLastHash] = useState(hash);
  if (hash !== lastHash) {
    setLastHash(hash);
    if (hash) setOpenIds((previous) => new Set(previous).add(hash.slice(1)));
  }

  useEffect(() => {
    if (!hash) return;
    const id = hash.slice(1);
    const frame = window.requestAnimationFrame(() =>
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [hash]);

  const roleFaqs = useMemo(() => HELP_FAQS.filter((faq) => allRoles || isForRole(faq.roles, role)), [allRoles, role]);

  const visible = useMemo(
    () => roleFaqs.filter((faq) => (category === 'all' || faq.category === category) && matches(faq, query.trim())),
    [roleFaqs, category, query],
  );

  const countByCategory = useMemo(() => {
    const counts = new Map<HelpCategoryId, number>();
    roleFaqs.filter((faq) => matches(faq, query.trim())).forEach((faq) => counts.set(faq.category, (counts.get(faq.category) ?? 0) + 1));
    return counts;
  }, [roleFaqs, query]);

  const workflows = HELP_WORKFLOWS.filter((workflow) => allRoles || isForRole(workflow.roles, role));
  const searching = query.trim().length > 0;

  const toggle = (id: string) =>
    setOpenIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const copyLink = (id: string) => {
    const url = `${window.location.origin}/help#${id}`;
    void navigator.clipboard
      .writeText(url)
      .then(() => toast.success('Link copied'))
      .catch(() => toast.error('Could not copy the link'));
  };

  const grouped = HELP_CATEGORIES.map((item) => ({
    ...item,
    faqs: visible.filter((faq) => faq.category === item.id),
  })).filter((group) => group.faqs.length > 0);

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl bg-brand-950 px-6 py-10 text-white sm:px-10 sm:py-12">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(520px circle at 10% 0%, rgb(19 151 106 / 0.4), transparent 60%), radial-gradient(420px circle at 95% 110%, rgb(55 174 128 / 0.22), transparent 60%)',
          }}
          aria-hidden
        />
        <div className="relative max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-brand-100 ring-1 ring-white/15">
            <LifeBuoy className="h-3.5 w-3.5" aria-hidden />
            Help Center
          </span>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">How can we help?</h1>
          <p className="mt-2 text-slate-300">
            Answers and step-by-step guides for using SuperLink HRMS. Showing what matters to{' '}
            <span className="font-medium text-white">{allRoles ? 'every role' : prettyRole(role) || 'you'}</span>.
          </p>

          <div className="relative mt-6">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search for leave, payslip, password, attendance…"
              aria-label="Search help articles"
              className="h-12 w-full rounded-xl border-0 bg-white pl-12 pr-11 text-[15px] text-slate-900 shadow-lg shadow-black/20 placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-brand-400/40"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-300">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={allRoles}
                onChange={(event) => setAllRoles(event.target.checked)}
                className="h-4 w-4 rounded border-white/30"
              />
              Include answers for other roles
            </label>
            <span className="hidden items-center gap-1.5 sm:inline-flex">
              <Sparkles className="h-3.5 w-3.5 text-brand-300" aria-hidden />
              Tip: press{' '}
              <kbd className="rounded border border-white/20 bg-white/10 px-1.5 text-[11px] font-medium text-white">Ctrl K</kbd>{' '}
              anywhere to search
            </span>
          </div>
        </div>
      </section>

      {/* Categories */}
      <section aria-labelledby="help-topics">
        <div className="mb-3 flex items-end justify-between gap-4">
          <h2 id="help-topics" className="text-base font-semibold text-slate-900">
            Browse by topic
          </h2>
          {category !== 'all' ? (
            <button type="button" onClick={() => setCategory('all')} className="text-[13px] font-medium text-brand-600 hover:text-brand-700">
              Show all topics
            </button>
          ) : null}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {HELP_CATEGORIES.map((item) => {
            const count = countByCategory.get(item.id) ?? 0;
            if (count === 0 && !searching && !allRoles) return null;
            const selected = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCategory(selected ? 'all' : item.id)}
                disabled={count === 0}
                aria-pressed={selected}
                className={cn(
                  'group flex items-start gap-3 rounded-xl border bg-white p-4 text-left shadow-card transition-all disabled:cursor-not-allowed disabled:opacity-45',
                  selected
                    ? 'border-brand-300 ring-4 ring-brand-500/10'
                    : 'border-slate-200/80 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md',
                )}
              >
                <span
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset transition-colors',
                    selected ? 'bg-brand-600 text-white ring-brand-600' : 'bg-brand-50 text-brand-600 ring-brand-100',
                  )}
                >
                  <item.icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">{item.title}</span>
                    <span className="text-xs tabular-nums text-slate-400">{count}</span>
                  </span>
                  <span className="mt-0.5 block text-[13px] text-slate-500">{item.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Workflows */}
      {!searching && category === 'all' && workflows.length > 0 ? (
        <section aria-labelledby="help-workflows">
          <h2 id="help-workflows" className="text-base font-semibold text-slate-900">
            Workflow guides
          </h2>
          <p className="mb-3 mt-0.5 text-sm text-slate-500">Who does what, in order. Click a step to open that page.</p>
          <div className="grid gap-4 lg:grid-cols-2">
            {workflows.map((workflow) => (
              <Card key={workflow.id} className="p-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
                    <workflow.icon className="h-5 w-5" aria-hidden />
                  </span>
                  <div>
                    <h3 className="font-semibold text-slate-900">{workflow.title}</h3>
                    <p className="text-[13px] text-slate-500">{workflow.summary}</p>
                  </div>
                </div>
                <ol className="relative mt-5 space-y-1">
                  {workflow.steps.map((step, index) => {
                    const isLast = index === workflow.steps.length - 1;
                    const content = (
                      <>
                        <span className="relative flex flex-col items-center">
                          <span className="z-10 flex h-6 w-6 items-center justify-center rounded-full bg-white text-[11px] font-semibold text-slate-700 ring-1 ring-slate-300">
                            {index + 1}
                          </span>
                          {!isLast ? <span className="absolute top-6 h-[calc(100%+0.25rem)] w-px bg-slate-200" aria-hidden /> : null}
                        </span>
                        <span className="min-w-0 flex-1 pb-2">
                          <span
                            className={cn(
                              'mr-2 inline-flex rounded-md px-1.5 py-px text-[11px] font-medium ring-1 ring-inset',
                              ACTOR_TONE[step.actor] ?? 'bg-slate-100 text-slate-600 ring-slate-500/20',
                            )}
                          >
                            {step.actor}
                          </span>
                          <span className="text-sm text-slate-700">{step.action}</span>
                        </span>
                        {step.to ? (
                          <ArrowRight
                            className="mt-1 h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-500"
                            aria-hidden
                          />
                        ) : null}
                      </>
                    );
                    return (
                      <li key={`${workflow.id}-${index}`}>
                        {step.to ? (
                          <Link to={step.to} className="group -mx-2 flex items-start gap-3 rounded-lg px-2 pt-1.5 transition-colors hover:bg-slate-50">
                            {content}
                          </Link>
                        ) : (
                          <div className="-mx-2 flex items-start gap-3 px-2 pt-1.5">{content}</div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      {/* FAQ */}
      <section aria-labelledby="help-faq">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="help-faq" className="text-base font-semibold text-slate-900">
              {searching ? `Results for “${query.trim()}”` : 'Frequently asked questions'}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {visible.length} {visible.length === 1 ? 'answer' : 'answers'}
              {category !== 'all' ? ` in ${HELP_CATEGORIES.find((item) => item.id === category)?.title ?? ''}` : ''}
            </p>
          </div>
          {visible.length > 0 ? (
            <div className="flex gap-3 text-[13px] font-medium">
              <button type="button" className="text-brand-600 hover:text-brand-700" onClick={() => setOpenIds(new Set(visible.map((faq) => faq.id)))}>
                Expand all
              </button>
              <button type="button" className="text-slate-500 hover:text-slate-700" onClick={() => setOpenIds(new Set())}>
                Collapse all
              </button>
            </div>
          ) : null}
        </div>

        {grouped.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Search className="h-6 w-6" aria-hidden />}
              title="No answers found"
              description={
                allRoles
                  ? 'Try different words, or clear the search to browse every topic.'
                  : 'Try different words, or include answers for other roles.'
              }
            />
          </Card>
        ) : (
          <div className="space-y-6">
            {grouped.map((group) => (
              <div key={group.id}>
                <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wider text-slate-400">
                  <group.icon className="h-4 w-4" aria-hidden />
                  {group.title}
                </h3>
                <Card className="divide-y divide-slate-100 overflow-hidden">
                  {group.faqs.map((faq) => {
                    const isOpen = openIds.has(faq.id) || (searching && visible.length <= 3);
                    return (
                      <div key={faq.id} id={faq.id} className={cn('scroll-mt-24 transition-colors', isOpen && 'bg-slate-50/50')}>
                        <button
                          type="button"
                          onClick={() => toggle(faq.id)}
                          aria-expanded={isOpen}
                          aria-controls={`${faq.id}-answer`}
                          className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
                        >
                          <span className="flex-1 text-[15px] font-medium text-slate-900">
                            <Highlight text={faq.question} query={query} />
                          </span>
                          {faq.roles && faq.roles.length < 7 ? (
                            <Badge tone="neutral" className="hidden sm:inline-flex">
                              {faq.roles.length <= 2 ? faq.roles.map(prettyRole).join(', ') : 'Role-specific'}
                            </Badge>
                          ) : null}
                          <ChevronDown
                            className={cn('h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200', isOpen && 'rotate-180 text-brand-500')}
                            aria-hidden
                          />
                        </button>
                        {isOpen ? (
                          <div id={`${faq.id}-answer`} className="px-5 pb-5 animate-fade-in">
                            <Answer faq={faq} query={query} />
                            <div className="mt-4 flex flex-wrap items-center gap-2">
                              {faq.links?.map((link) => (
                                <Link
                                  key={link.to}
                                  to={link.to}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[13px] font-medium text-brand-700 shadow-xs ring-1 ring-slate-200 transition-colors hover:bg-brand-50 hover:ring-brand-200"
                                >
                                  {link.label}
                                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                                </Link>
                              ))}
                              <button
                                type="button"
                                onClick={() => copyLink(faq.id)}
                                className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                              >
                                <Link2 className="h-3.5 w-3.5" aria-hidden />
                                Copy link
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </Card>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Contact */}
      <Card className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
          <LifeBuoy className="h-5 w-5" aria-hidden />
        </span>
        <div className="flex-1">
          <p className="font-semibold text-slate-900">Still need help?</p>
          <p className="text-sm text-slate-500">
            Contact your HR team for account, leave or payroll questions. For a sign-in problem, an HR Admin can reset your
            password from Users &amp; Roles.
          </p>
        </div>
        <Link
          to="/announcements"
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-3.5 text-sm font-medium text-slate-700 shadow-xs ring-1 ring-slate-200 transition-colors hover:bg-slate-50"
        >
          Company announcements
        </Link>
      </Card>
    </div>
  );
}
