import { AuditAction } from '@prisma/client';
import { hasPermission } from '../../config/rbac';
import { recordAudit, type RequestMeta } from '../../services/audit.service';
import { ApiError } from '../../utils/ApiError';
import { attendanceImport } from './attendance.import';
import { employeesImport } from './employees.import';
import type { ImportActor, ImportDefinition, ImportOptions, ImportType, InputRow, RowResult } from './imports.types';
import { leaveBalancesImport } from './leave-balances.import';
import { salaryImport } from './salary.import';
import { buildTemplate, normaliseHeader, readSheet } from './sheet';

const DEFINITIONS: Record<ImportType, ImportDefinition<unknown>> = {
  employees: employeesImport,
  'leave-balances': leaveBalancesImport,
  attendance: attendanceImport,
  'salary-structures': salaryImport,
};

function definitionFor(type: string, actor: ImportActor): ImportDefinition<unknown> {
  const definition = DEFINITIONS[type as ImportType];
  if (!definition) throw ApiError.notFound('Unknown import type');
  if (!hasPermission(actor.role, definition.permission)) throw ApiError.forbidden('You are not allowed to run this import');
  return definition;
}

/** The imports this person may run, with their columns, for the import page. */
export function listImports(actor: ImportActor) {
  return Object.values(DEFINITIONS)
    .filter((definition) => hasPermission(actor.role, definition.permission))
    .map(({ type, title, description, columns, options, notes }) => ({ type, title, description, columns, options, notes }));
}

export async function template(type: string, actor: ImportActor) {
  const definition = definitionFor(type, actor);
  const buffer = await buildTemplate(
    `${definition.title} import`,
    definition.columns.map((column) => ({
      header: column.header,
      required: Boolean(column.required),
      format: column.format,
      example: column.example,
      choices: column.choices,
    })),
    definition.notes,
  );
  return { buffer, filename: `${definition.type}-import-template.xlsx` };
}

/** Matches the file's headings to the definition's columns (case, spaces and aliases ignored). */
async function readRows(definition: ImportDefinition<unknown>, file: Express.Multer.File) {
  const sheet = await readSheet(file.buffer, file.originalname);
  const lookup = new Map<string, string>();
  for (const column of definition.columns) {
    for (const name of [column.header, column.key, ...(column.aliases ?? [])]) lookup.set(normaliseHeader(name), column.key);
  }

  const mapping = new Map<string, string>();
  const unknown: string[] = [];
  for (const header of sheet.headers) {
    if (!header) continue;
    const key = lookup.get(normaliseHeader(header));
    if (key && ![...mapping.values()].includes(key)) mapping.set(header, key);
    else if (!key) unknown.push(header);
  }

  const mapped = new Set(mapping.values());
  const missing = definition.columns.filter((column) => column.required && !mapped.has(column.key)).map((column) => column.header);
  if (missing.length > 0) {
    throw ApiError.unprocessable(`The file is missing required column${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}. Download the template to see the expected headings.`);
  }

  const rows: InputRow[] = sheet.rows.map((row) => {
    const cells: InputRow['cells'] = {};
    for (const [header, key] of mapping) cells[key] = row.cells[header] ?? null;
    return { row: row.row, cells };
  });
  return { rows, unknown };
}

function summarise(results: RowResult<unknown>[]) {
  return {
    total: results.length,
    create: results.filter((row) => row.action === 'create').length,
    update: results.filter((row) => row.action === 'update').length,
    skip: results.filter((row) => row.action === 'skip' && row.errors.length === 0).length,
    invalid: results.filter((row) => row.errors.length > 0).length,
  };
}

/** Checks the file without writing anything. */
export async function preview(type: string, file: Express.Multer.File | undefined, options: ImportOptions, actor: ImportActor) {
  if (!file) throw ApiError.badRequest('Attach a .xlsx or .csv file');
  const definition = definitionFor(type, actor);
  const { rows, unknown } = await readRows(definition, file);
  const results = await definition.prepare(rows, options, actor);
  return {
    type: definition.type,
    summary: summarise(results),
    ignoredColumns: unknown,
    rows: results.map(({ row, values, action, errors, warnings }) => ({ row, values, action, errors, warnings })),
  };
}

/** Re-checks the file and writes every valid row. Rows with errors are left out. */
export async function commit(type: string, file: Express.Multer.File | undefined, options: ImportOptions, actor: ImportActor, meta: RequestMeta) {
  if (!file) throw ApiError.badRequest('Attach a .xlsx or .csv file');
  const definition = definitionFor(type, actor);
  const { rows } = await readRows(definition, file);
  const results = await definition.prepare(rows, options, actor);
  const ready = results.filter((row) => row.data && row.errors.length === 0 && row.action !== 'skip');
  if (ready.length === 0) throw ApiError.unprocessable('No rows are ready to import. Fix the errors shown in the preview and try again.');

  const outcomes = await definition.commit(ready, options, actor, meta);
  const count = (status: string) => outcomes.filter((outcome) => outcome.status === status).length;
  const result = {
    type: definition.type,
    created: count('created'),
    updated: count('updated'),
    failed: count('failed'),
    skipped: results.length - ready.length,
    outcomes: outcomes.sort((a, b) => a.row - b.row),
  };

  await recordAudit({
    userId: actor.id,
    userEmail: actor.email,
    action: AuditAction.DATA_IMPORT,
    entity: 'Import',
    entityId: null,
    meta,
    newValue: { type: definition.type, file: file.originalname, rows: results.length, created: result.created, updated: result.updated, failed: result.failed, skipped: result.skipped, options },
  });

  return result;
}
