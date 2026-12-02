import { useQuery } from '@tanstack/react-query';
import { CalendarClock, ListChecks } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, CardHeader } from '@/components/ui/Card';
import { cn, formatDate } from '@/lib/utils';
import { TaskTick } from '@/pages/checklists/ChecklistsPage';
import { myChecklistTasks } from '@/services/checklist.service';
import { useAuthStore } from '@/stores/auth.store';

/**
 * Onboarding / exit steps waiting for the signed-in person. Shown only when
 * there are some; a new joiner sees their own steps here (upload documents…).
 */
export function ChecklistTasksCard() {
  const role = useAuthStore((state) => state.user?.role);
  const tasks = useQuery({ queryKey: ['checklists', 'tasks', 'mine'], queryFn: myChecklistTasks, staleTime: 60_000 });
  const items = tasks.data ?? [];
  if (items.length === 0) return null;

  const canOpen = role !== 'EMPLOYEE' && role !== 'RECRUITER';
  const shown = items.slice(0, 5);
  const overdue = items.filter((task) => task.overdue).length;

  return (
    <Card>
      <CardHeader
        title={role === 'EMPLOYEE' ? 'Your onboarding steps' : 'Onboarding & exit steps for you'}
        description={`${items.length} to do${overdue > 0 ? ` · ${overdue} overdue` : ''}`}
        action={
          canOpen ? (
            <Link to="/checklists" className="text-sm font-medium text-brand-700 hover:text-brand-800">
              View all
            </Link>
          ) : (
            <ListChecks className="h-5 w-5 text-brand-600" aria-hidden />
          )
        }
      />
      <ul className="divide-y divide-slate-100">
        {shown.map((task) => (
          <li key={task.id} className="flex items-center gap-3 px-5 py-2.5">
            <TaskTick task={task} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900">{task.title}</p>
              {role === 'EMPLOYEE' ? null : (
                <p className="truncate text-xs text-slate-500">
                  {task.checklist.kind === 'EXIT' ? 'Exit' : 'Onboarding'} · {task.checklist.employee.firstName} {task.checklist.employee.lastName}
                </p>
              )}
            </div>
            {task.dueDate ? (
              <span className={cn('flex shrink-0 items-center gap-1 text-xs', task.overdue ? 'font-medium text-rose-600' : 'text-slate-500')}>
                <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                {formatDate(task.dueDate)}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
