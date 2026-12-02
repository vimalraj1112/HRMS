import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { listEmployees } from '@/services/employee.service';
import type { EmployeeSummary } from '@/types/hr';

interface Node {
  employee: EmployeeSummary;
  reports: Node[];
}

/** Builds the reporting tree; anyone whose manager is not in the list becomes a top-level node. */
function buildTree(employees: EmployeeSummary[]): Node[] {
  const nodes = new Map(employees.map((employee) => [employee.id, { employee, reports: [] as Node[] }]));
  const roots: Node[] = [];
  for (const node of nodes.values()) {
    const parent = node.employee.managerId ? nodes.get(node.employee.managerId) : undefined;
    if (parent && parent !== node) parent.reports.push(node);
    else roots.push(node);
  }
  const sort = (list: Node[]) => {
    list.sort((a, b) => b.reports.length - a.reports.length || a.employee.firstName.localeCompare(b.employee.firstName));
    list.forEach((node) => sort(node.reports));
  };
  sort(roots);
  return roots;
}

const matches = (node: Node, query: string): boolean =>
  `${node.employee.firstName} ${node.employee.lastName} ${node.employee.employeeCode}`.toLowerCase().includes(query) ||
  node.reports.some((child) => matches(child, query));

function Branch({ node, query, depth }: { node: Node; query: string; depth: number }) {
  const [open, setOpen] = useState(depth < 2);
  if (query && !matches(node, query)) return null;
  const { employee } = node;
  const expanded = open || Boolean(query);
  const name = `${employee.firstName} ${employee.lastName}`;

  return (
    <li>
      <div className="flex items-center gap-2 py-1.5">
        {node.reports.length > 0 ? (
          <button type="button" onClick={() => setOpen((value) => !value)} aria-label={expanded ? `Collapse ${name}` : `Expand ${name}`} className="text-slate-400 hover:text-slate-700">
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        ) : (
          <span className="w-4" />
        )}
        <Link to={`/employees/${employee.id}`} className="flex min-w-0 items-center gap-3 rounded-lg px-2 py-1 hover:bg-slate-50">
          <Avatar fallback={`${employee.firstName.charAt(0)}${employee.lastName.charAt(0)}`.toUpperCase()} size="sm" />
          <span className="min-w-0">
            <span className={cn('block truncate text-sm font-medium', query && name.toLowerCase().includes(query) ? 'text-brand-700' : 'text-slate-900')}>{name}</span>
            <span className="block truncate text-xs text-slate-500">
              {employee.designation?.name ?? 'No designation'}
              {employee.department ? ` · ${employee.department.name}` : ''}
            </span>
          </span>
        </Link>
        {node.reports.length > 0 ? <span className="text-xs text-slate-400">{node.reports.length} direct</span> : null}
      </div>
      {expanded && node.reports.length > 0 ? (
        <ul className="ml-[7px] border-l border-slate-200 pl-5">
          {node.reports.map((child) => (
            <Branch key={child.employee.id} node={child} query={query} depth={depth + 1} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function OrgChartPage() {
  const [search, setSearch] = useState('');
  const employees = useQuery({ queryKey: ['employees', 'org-chart'], queryFn: () => listEmployees({ limit: 100, sortBy: 'employeeCode', sortOrder: 'asc' }) });
  const tree = useMemo(
    () => buildTree((employees.data?.items ?? []).filter((employee) => employee.status !== 'TERMINATED' && employee.status !== 'RESIGNED')),
    [employees.data],
  );

  return (
    <>
      <PageHeader title="Org chart" description="Who reports to whom, from each employee's reporting manager." />
      <Card className="p-5">
        <div className="mb-4 max-w-sm">
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a person" leftSlot={<Search className="h-4 w-4" aria-hidden />} />
        </div>
        {employees.isPending ? (
          <CardSkeleton className="h-64" />
        ) : employees.error ? (
          <ErrorState message={toMessage(employees.error)} onRetry={() => void employees.refetch()} />
        ) : (
          <ul>
            {tree.map((node) => (
              <Branch key={node.employee.id} node={node} query={search.trim().toLowerCase()} depth={0} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
