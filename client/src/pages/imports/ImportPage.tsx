import { useMutation, useQuery } from '@tanstack/react-query';
import {
  CalendarCheck,
  CircleAlert,
  CircleCheck,
  Download,
  FileSpreadsheet,
  Plane,
  RotateCcw,
  TriangleAlert,
  Upload,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useRef, useState, type DragEvent } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { commitImport, downloadTemplate, listImports, previewImport } from '@/services/imports.service';
import type { ImportDefinition, ImportOptions, ImportPreview, ImportResult, ImportType, PreviewRow } from '@/types/imports';

const ICONS: Record<ImportType, LucideIcon> = {
  employees: Users,
  'leave-balances': Plane,
  attendance: CalendarCheck,
  'salary-structures': Wallet,
};

type Filter = 'all' | 'issues' | 'ready';

export function ImportPage() {
  const imports = useQuery({ queryKey: ['imports'], queryFn: listImports });
  const [selected, setSelected] = useState<ImportType | null>(null);

  const definitions = imports.data ?? [];
  const active = definitions.find((definition) => definition.type === selected) ?? definitions[0];

  return (
    <>
      <PageHeader
        title="Import data"
        description="Bring in employees, leave balances, attendance or salaries from a spreadsheet. Every row is checked before anything is saved."
      />

      {imports.isPending ? (
        <CardSkeleton className="min-h-72" />
      ) : imports.error ? (
        <Card>
          <ErrorState message={toMessage(imports.error)} onRetry={() => void imports.refetch()} />
        </Card>
      ) : definitions.length === 0 || !active ? (
        <Card className="p-8 text-center text-sm text-slate-500">Your role does not have any imports available.</Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          <nav aria-label="What to import" className="space-y-2">
            {definitions.map((definition) => {
              const Icon = ICONS[definition.type];
              const isActive = definition.type === active.type;
              return (
                <button
                  key={definition.type}
                  type="button"
                  onClick={() => setSelected(definition.type)}
                  aria-current={isActive ? 'true' : undefined}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors',
                    isActive ? 'border-brand-500 bg-brand-50/60 ring-1 ring-brand-500' : 'border-slate-200 bg-white hover:border-slate-300',
                  )}
                >
                  <span className={cn('mt-0.5 rounded-lg p-1.5', isActive ? 'bg-white text-brand-600' : 'bg-slate-50 text-slate-500')}>
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <span>
                    <span className={cn('block text-sm font-medium', isActive ? 'text-brand-800' : 'text-slate-800')}>{definition.title}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{definition.description}</span>
                  </span>
                </button>
              );
            })}
          </nav>

          <ImportWizard key={active.type} definition={active} />
        </div>
      )}
    </>
  );
}

function Step({ number, title, children, done }: { number: number; title: string; children: React.ReactNode; done?: boolean }) {
  return (
    <section className="relative pl-10">
      <span
        className={cn(
          'absolute left-0 top-0 flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold',
          done ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600',
        )}
      >
        {done ? <CircleCheck className="h-4 w-4" aria-hidden /> : number}
      </span>
      <h2 className="mb-3 pt-1 text-sm font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function ImportWizard({ definition }: { definition: ImportDefinition }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [options, setOptions] = useState<ImportOptions>(() =>
    Object.fromEntries(definition.options.map((option) => [option.key, option.default])),
  );
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [showColumns, setShowColumns] = useState(false);

  const template = useMutation({
    mutationFn: () => downloadTemplate(definition.type),
    onError: (error) => toast.error(toMessage(error)),
  });

  const check = useMutation({
    mutationFn: (input: { file: File; options: ImportOptions }) => previewImport(definition.type, input.file, input.options),
    onSuccess: (data) => {
      setPreview(data);
      setResult(null);
    },
    onError: (error) => {
      setPreview(null);
      toast.error(toMessage(error));
    },
  });

  const run = useMutation({
    mutationFn: () => {
      if (!file) throw new Error('Choose a file first');
      return commitImport(definition.type, file, options);
    },
    onSuccess: (data) => {
      setResult(data);
      const done = data.created + data.updated;
      if (data.failed > 0) toast.warning(`${done} rows imported, ${data.failed} failed`);
      else toast.success(`${done} ${done === 1 ? 'row' : 'rows'} imported`);
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const choose = (next: File | undefined) => {
    if (!next) return;
    if (!/\.(xlsx|csv)$/i.test(next.name)) {
      toast.error('Choose a .xlsx or .csv file');
      return;
    }
    setFile(next);
    setResult(null);
    check.mutate({ file: next, options });
  };

  const changeOption = (key: keyof ImportOptions, value: boolean) => {
    const next = { ...options, [key]: value };
    setOptions(next);
    // Options can change what each row would do (for example, overwriting), so check again.
    if (file) check.mutate({ file, options: next });
  };

  const reset = () => {
    setFile(null);
    setPreview(null);
    setResult(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    choose(event.dataTransfer.files[0]);
  };

  const ready = preview ? preview.summary.create + preview.summary.update : 0;

  return (
    <Card>
      <CardHeader title={`Import ${definition.title.toLowerCase()}`} description={definition.description} />
      <div className="space-y-8 p-5 sm:p-6">
        <Step number={1} title="Get the template">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" leftIcon={<Download className="h-4 w-4" />} isLoading={template.isPending} onClick={() => template.mutate()}>
              Download Excel template
            </Button>
            <button type="button" className="text-sm font-medium text-brand-700 hover:text-brand-800" onClick={() => setShowColumns((value) => !value)}>
              {showColumns ? 'Hide columns' : `View the ${definition.columns.length} columns`}
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Already have a sheet? Use it as it is: headings are matched by name, extra columns are ignored, and dates like 01-12-2026 or times like 9:30 AM are understood.
          </p>
          {showColumns ? (
            <div className="mt-3 overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Column</th>
                    <th className="px-3 py-2 font-medium">What to enter</th>
                    <th className="px-3 py-2 font-medium">Example</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {definition.columns.map((column) => (
                    <tr key={column.key}>
                      <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-800">
                        {column.header}
                        {column.required ? <Badge tone="info" className="ml-2">Required</Badge> : null}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{column.format}</td>
                      <td className="px-3 py-2 tabular-nums text-slate-500">{column.example || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {definition.notes.length > 0 ? (
                <ul className="list-disc space-y-1 border-t border-slate-100 bg-slate-50/60 py-2.5 pl-7 pr-3 text-xs text-slate-600">
                  {definition.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </Step>

        <Step number={2} title="Upload your file" done={Boolean(preview)}>
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              'flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors',
              dragging ? 'border-brand-500 bg-brand-50/50' : 'border-slate-200 bg-slate-50/50',
            )}
          >
            <FileSpreadsheet className="h-8 w-8 text-slate-400" aria-hidden />
            {file ? (
              <p className="text-sm text-slate-700">
                <span className="font-medium">{file.name}</span> · {(file.size / 1024).toFixed(0)} KB
              </p>
            ) : (
              <p className="text-sm text-slate-600">Drag a .xlsx or .csv file here, or</p>
            )}
            <div className="flex gap-2">
              <Button size="sm" variant={file ? 'secondary' : 'primary'} leftIcon={<Upload className="h-4 w-4" />} isLoading={check.isPending} onClick={() => inputRef.current?.click()}>
                {file ? 'Choose another file' : 'Choose file'}
              </Button>
              {file ? (
                <Button size="sm" variant="ghost" leftIcon={<RotateCcw className="h-4 w-4" />} onClick={reset}>
                  Start over
                </Button>
              ) : null}
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.csv"
              className="sr-only"
              aria-label="Spreadsheet to import"
              onChange={(event) => choose(event.target.files?.[0])}
            />
            <p className="text-xs text-slate-400">Up to 2,000 rows and 5 MB. Nothing is saved until you confirm.</p>
          </div>

          {definition.options.length > 0 ? (
            <div className="mt-4 space-y-2">
              {definition.options.map((option) => (
                <label key={option.key} className="flex items-start gap-3 rounded-lg bg-slate-50 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={Boolean(options[option.key])}
                    onChange={(event) => changeOption(option.key, event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-100"
                  />
                  <span>
                    <span className="block text-sm font-medium text-slate-800">{option.label}</span>
                    <span className="block text-xs text-slate-500">{option.description}</span>
                  </span>
                </label>
              ))}
            </div>
          ) : null}
        </Step>

        {preview && !result ? (
          <Step number={3} title="Check the rows">
            <PreviewTable definition={definition} preview={preview} />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-sm text-slate-600">
                {ready > 0 ? (
                  <>
                    <span className="font-semibold text-slate-900">{ready}</span> {ready === 1 ? 'row is' : 'rows are'} ready.
                    {preview.summary.invalid > 0 ? ` ${preview.summary.invalid} with errors will be left out.` : ''}
                  </>
                ) : (
                  'No rows are ready yet. Fix the errors in your file and upload it again.'
                )}
              </p>
              <Button leftIcon={<Upload className="h-4 w-4" />} disabled={ready === 0} isLoading={run.isPending} onClick={() => run.mutate()}>
                Import {ready} {ready === 1 ? 'row' : 'rows'}
              </Button>
            </div>
          </Step>
        ) : null}

        {result ? (
          <Step number={3} title="Import finished" done>
            <ResultSummary result={result} />
            <Button className="mt-4" variant="secondary" leftIcon={<RotateCcw className="h-4 w-4" />} onClick={reset}>
              Import another file
            </Button>
          </Step>
        ) : null}
      </div>
    </Card>
  );
}

function SummaryChip({ tone, label, value }: { tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral'; label: string; value: number }) {
  return (
    <Badge tone={tone} className="px-2.5 py-1 text-xs">
      <span className="font-semibold tabular-nums">{value}</span> {label}
    </Badge>
  );
}

function PreviewTable({ definition, preview }: { definition: ImportDefinition; preview: ImportPreview }) {
  const [filter, setFilter] = useState<Filter>(preview.summary.invalid > 0 ? 'issues' : 'all');
  // Show the first few filled-in columns so each row is recognisable.
  const shown = useMemo(
    () => definition.columns.filter((column) => preview.rows.some((row) => row.values[column.key])).slice(0, 4),
    [definition.columns, preview.rows],
  );
  const rows = preview.rows.filter((row) =>
    filter === 'issues' ? row.errors.length > 0 || row.warnings.length > 0 : filter === 'ready' ? row.action !== 'skip' : true,
  );

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SummaryChip tone="success" label="to add" value={preview.summary.create} />
        {preview.summary.update > 0 ? <SummaryChip tone="info" label="to update" value={preview.summary.update} /> : null}
        {preview.summary.skip > 0 ? <SummaryChip tone="neutral" label="skipped" value={preview.summary.skip} /> : null}
        {preview.summary.invalid > 0 ? <SummaryChip tone="danger" label="with errors" value={preview.summary.invalid} /> : null}
        <span className="ml-auto inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
          {(['all', 'issues', 'ready'] as Filter[]).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={filter === option}
              onClick={() => setFilter(option)}
              className={cn('rounded-md px-2.5 py-1 font-medium capitalize', filter === option ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500')}
            >
              {option === 'issues' ? 'Needs attention' : option}
            </button>
          ))}
        </span>
      </div>
      {preview.ignoredColumns.length > 0 ? (
        <p className="mb-3 text-xs text-slate-500">Ignored columns: {preview.ignoredColumns.join(', ')}</p>
      ) : null}

      <div className="scrollbar-thin max-h-[420px] overflow-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">Row</th>
              <th className="px-3 py-2 font-medium">Result</th>
              {shown.map((column) => (
                <th key={column.key} className="px-3 py-2 font-medium">
                  {column.header}
                </th>
              ))}
              <th className="px-3 py-2 font-medium">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={shown.length + 3} className="px-3 py-8 text-center text-sm text-slate-500">
                  Nothing to show for this filter.
                </td>
              </tr>
            ) : (
              rows.map((row) => <PreviewLine key={row.row} row={row} columns={shown.map((column) => column.key)} />)
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PreviewLine({ row, columns }: { row: PreviewRow; columns: string[] }) {
  const hasErrors = row.errors.length > 0;
  return (
    <tr className={hasErrors ? 'bg-rose-50/40' : undefined}>
      <td className="px-3 py-2 align-top tabular-nums text-slate-500">{row.row}</td>
      <td className="px-3 py-2 align-top">
        {hasErrors ? (
          <Badge tone="danger" dot>
            Error
          </Badge>
        ) : row.action === 'create' ? (
          <Badge tone="success" dot>
            Add
          </Badge>
        ) : row.action === 'update' ? (
          <Badge tone="info" dot>
            Update
          </Badge>
        ) : (
          <Badge dot>Skip</Badge>
        )}
      </td>
      {columns.map((key) => (
        <td key={key} className="max-w-[180px] truncate px-3 py-2 align-top text-slate-700" title={row.values[key]}>
          {row.values[key] || <span className="text-slate-300">—</span>}
        </td>
      ))}
      <td className="px-3 py-2 align-top text-xs">
        {row.errors.map((message) => (
          <p key={message} className="flex gap-1.5 text-rose-700">
            <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            {message}
          </p>
        ))}
        {row.warnings.map((message) => (
          <p key={message} className="flex gap-1.5 text-amber-800">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            {message}
          </p>
        ))}
      </td>
    </tr>
  );
}

function ResultSummary({ result }: { result: ImportResult }) {
  const notable = result.outcomes.filter((outcome) => outcome.status === 'failed' || outcome.message);
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <SummaryChip tone="success" label="added" value={result.created} />
        {result.updated > 0 ? <SummaryChip tone="info" label="updated" value={result.updated} /> : null}
        {result.skipped > 0 ? <SummaryChip tone="neutral" label="left out" value={result.skipped} /> : null}
        {result.failed > 0 ? <SummaryChip tone="danger" label="failed" value={result.failed} /> : null}
      </div>
      {notable.length > 0 ? (
        <ul className="scrollbar-thin mt-3 max-h-72 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200 text-sm">
          {notable.map((outcome) => (
            <li key={outcome.row} className="flex gap-3 px-3 py-2">
              <span className="w-14 shrink-0 tabular-nums text-slate-500">Row {outcome.row}</span>
              <span className={outcome.status === 'failed' ? 'text-rose-700' : 'text-slate-700'}>{outcome.message ?? outcome.status}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
