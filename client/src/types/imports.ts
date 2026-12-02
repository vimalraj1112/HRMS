export type ImportType = 'employees' | 'leave-balances' | 'attendance' | 'salary-structures';

export interface ImportColumn {
  key: string;
  header: string;
  required?: boolean;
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

export interface ImportDefinition {
  type: ImportType;
  title: string;
  description: string;
  columns: ImportColumn[];
  options: ImportOption[];
  notes: string[];
}

export type RowAction = 'create' | 'update' | 'skip';

export interface PreviewRow {
  row: number;
  values: Record<string, string>;
  action: RowAction;
  errors: string[];
  warnings: string[];
}

export interface ImportPreview {
  type: ImportType;
  summary: { total: number; create: number; update: number; skip: number; invalid: number };
  ignoredColumns: string[];
  rows: PreviewRow[];
}

export interface ImportResult {
  type: ImportType;
  created: number;
  updated: number;
  failed: number;
  skipped: number;
  outcomes: Array<{ row: number; status: 'created' | 'updated' | 'skipped' | 'failed'; message?: string }>;
}

export type ImportOptions = Partial<Record<ImportOption['key'], boolean>>;
