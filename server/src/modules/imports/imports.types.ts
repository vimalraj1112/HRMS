import type { Permission } from '../../config/rbac';
import type { RequestMeta } from '../../services/audit.service';
import type { CellValue } from './sheet';

export type ImportType = 'employees' | 'leave-balances' | 'attendance' | 'salary-structures';

export interface ImportActor {
  id: string;
  email: string;
  role: string;
  employeeId: string | null;
}

export interface ColumnSpec {
  key: string;
  header: string;
  required?: boolean;
  /** Other headings accepted for this column, e.g. "Emp ID" for "Employee code". */
  aliases?: string[];
  format: string;
  example: string;
  choices?: string[];
}

export interface ImportOption {
  key: 'createAccounts' | 'overwrite';
  label: string;
  description: string;
  default: boolean;
}

export type ImportOptions = Partial<Record<ImportOption['key'], boolean>>;

/** One spreadsheet row with its cells keyed by column `key`. */
export interface InputRow {
  row: number;
  cells: Record<string, CellValue>;
}

export type RowAction = 'create' | 'update' | 'skip';

export interface RowResult<T> {
  row: number;
  /** What the person typed, for showing back in the preview. */
  values: Record<string, string>;
  data?: T;
  action: RowAction;
  errors: string[];
  warnings: string[];
}

export interface CommitOutcome {
  row: number;
  status: 'created' | 'updated' | 'skipped' | 'failed';
  message?: string;
}

export interface ImportDefinition<T> {
  type: ImportType;
  title: string;
  description: string;
  permission: Permission;
  columns: ColumnSpec[];
  options: ImportOption[];
  notes: string[];
  /** Check every row and resolve references (employee codes, departments…). */
  prepare(rows: InputRow[], options: ImportOptions, actor: ImportActor): Promise<RowResult<T>[]>;
  /** Write the rows that passed `prepare`. One failing row never stops the others. */
  commit(rows: RowResult<T>[], options: ImportOptions, actor: ImportActor, meta: RequestMeta): Promise<CommitOutcome[]>;
}
