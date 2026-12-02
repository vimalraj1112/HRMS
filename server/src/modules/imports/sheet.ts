import ExcelJS from 'exceljs';
import { ApiError } from '../../utils/ApiError';

/**
 * Reading uploaded spreadsheets (CSV or Excel) into plain rows, plus the
 * forgiving value parsers every import shares. People export from Excel,
 * Google Sheets and biometric software, so dates and times arrive in many
 * shapes; these accept the common ones and reject anything ambiguous.
 */

export type CellValue = string | number | boolean | Date | null;

export interface ParsedSheet {
  headers: string[];
  rows: Array<{ row: number; cells: Record<string, CellValue> }>;
}

export const MAX_IMPORT_ROWS = 2000;

/* ───────────────────────────── Reading files ───────────────────────────── */

function cellToValue(value: ExcelJS.CellValue): CellValue {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'object') {
    if ('richText' in value) return value.richText.map((part) => part.text).join('');
    if ('result' in value) return cellToValue((value as ExcelJS.CellFormulaValue).result);
    if ('text' in value) return String((value).text);
    if ('error' in value) return null;
  }
  return null;
}

/** RFC 4180 CSV with quoted fields; also accepts semicolon-separated files. */
function parseCsv(text: string): string[][] {
  const content = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const firstLine = content.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    if (quoted) {
      if (char === '"') {
        if (content[index + 1] === '"') {
          field += '"';
          index += 1;
        } else quoted = false;
      } else field += char;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && content[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function buildSheet(table: CellValue[][]): ParsedSheet {
  const [headerRow, ...body] = table;
  const headers = (headerRow ?? []).map((cell) => String(cell ?? '').trim());
  if (headers.filter(Boolean).length === 0) throw ApiError.unprocessable('The first row must contain the column headings');

  const rows: ParsedSheet['rows'] = [];
  body.forEach((cells, index) => {
    const isEmpty = cells.every((cell) => cell === null || String(cell).trim() === '');
    if (isEmpty) return;
    const record: Record<string, CellValue> = {};
    headers.forEach((header, column) => {
      if (header) record[header] = cells[column] ?? null;
    });
    rows.push({ row: index + 2, cells: record });
  });

  if (rows.length === 0) throw ApiError.unprocessable('The file has headings but no data rows');
  if (rows.length > MAX_IMPORT_ROWS) {
    throw ApiError.unprocessable(`A file can have at most ${MAX_IMPORT_ROWS} rows. Split it into smaller files.`);
  }
  return { headers, rows };
}

export async function readSheet(buffer: Buffer, filename: string): Promise<ParsedSheet> {
  const lower = filename.toLowerCase();

  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    return buildSheet(parseCsv(buffer.toString('utf8')));
  }

  if (lower.endsWith('.xlsx')) {
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    } catch {
      throw ApiError.unprocessable('This Excel file could not be read. Save it again as .xlsx or export it as CSV.');
    }
    const sheet = workbook.worksheets.find((entry) => entry.state === 'visible' && entry.name !== 'Instructions') ?? workbook.worksheets[0];
    if (!sheet) throw ApiError.unprocessable('The Excel file has no worksheets');
    const table: CellValue[][] = [];
    sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      const values = row.values as ExcelJS.CellValue[];
      table[rowNumber - 1] = values.slice(1).map(cellToValue);
    });
    for (let index = 0; index < table.length; index += 1) table[index] ??= [];
    return buildSheet(table);
  }

  if (lower.endsWith('.xls')) {
    throw ApiError.unprocessable('Old .xls files are not supported. Save the file as .xlsx or CSV.');
  }
  throw ApiError.unprocessable('Upload a .xlsx or .csv file');
}

/* ───────────────────────────── Value parsers ───────────────────────────── */

export const normaliseHeader = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]/g, '');

export function text(value: CellValue | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (value instanceof Date) return toIsoDate(value);
  const result = String(value).trim();
  return result === '' ? undefined : result;
}

const pad = (value: number): string => String(value).padStart(2, '0');
const toIsoDate = (date: Date): string => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

function validDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  if (year < 1900 || year > 2200) return null;
  return toIsoDate(date);
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/**
 * YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY, 5-Dec-2026, or a real Excel
 * date. Day-first, as used in India; returns null when it cannot be read.
 */
export function date(value: CellValue | undefined): string | null | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : toIsoDate(value);
  if (typeof value === 'number') {
    // Excel serial date (days since 1899-12-30).
    return value > 1 && value < 100_000 ? toIsoDate(new Date(Math.round((value - 25569) * 86_400_000))) : null;
  }
  const raw = String(value).trim();
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(raw);
  if (match) return validDate(Number(match[1]), Number(match[2]), Number(match[3]));
  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(raw);
  if (match) return validDate(Number(match[3]), Number(match[2]), Number(match[1]));
  match = /^(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s,]+(\d{4})$/.exec(raw);
  if (match) {
    const month = MONTHS[(match[2] ?? '').toLowerCase()];
    return month ? validDate(Number(match[3]), month, Number(match[1])) : null;
  }
  return null;
}

/** HH:MM, H:MM, HH:MM:SS, 9:30 AM, or an Excel time. Returns "HH:MM" (24 hour). */
export function time(value: CellValue | undefined): string | null | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (value instanceof Date) return `${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}`;
  if (typeof value === 'number') {
    if (value < 0 || value >= 1) return null;
    const minutes = Math.round(value * 1440) % 1440;
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  }
  const match = /^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([AaPp][Mm])?$/.exec(String(value).trim());
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toLowerCase();
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'pm' && hours !== 12) hours += 12;
    if (meridiem === 'am' && hours === 12) hours = 0;
  }
  if (hours > 23 || minutes > 59) return null;
  return `${pad(hours)}:${pad(minutes)}`;
}

export function number(value: CellValue | undefined): number | null | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const cleaned = String(value).replace(/[,₹\s]/g, '');
  if (cleaned === '') return undefined;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function bool(value: CellValue | undefined): boolean | null | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  const raw = String(value).trim().toLowerCase();
  if (['yes', 'y', 'true', '1'].includes(raw)) return true;
  if (['no', 'n', 'false', '0'].includes(raw)) return false;
  return null;
}

/** Matches "Full time", "full-time", "FULL_TIME" and listed aliases to an enum value. */
export function choice<T extends string>(value: CellValue | undefined, options: Record<T, readonly string[]>): T | null | undefined {
  const raw = text(value);
  if (raw === undefined) return undefined;
  const key = normaliseHeader(raw);
  for (const [option, aliases] of Object.entries(options) as Array<[T, readonly string[]]>) {
    if (normaliseHeader(option) === key || aliases.some((alias) => normaliseHeader(alias) === key)) return option;
  }
  return null;
}

/* ───────────────────────────── Templates ───────────────────────────── */

export interface TemplateColumn {
  header: string;
  required: boolean;
  format: string;
  example: string;
  choices?: string[];
}

/** A two-sheet workbook: an empty "Data" sheet with headings, and "Instructions". */
export async function buildTemplate(title: string, columns: TemplateColumn[], notes: string[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HRMS';

  const data = workbook.addWorksheet('Data', { views: [{ state: 'frozen', ySplit: 1 }] });
  data.columns = columns.map((column) => ({ header: column.header, key: column.header, width: Math.max(14, column.header.length + 4) }));
  const header = data.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E7D57' } };
  columns.forEach((column, index) => {
    if (column.required) header.getCell(index + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0C4432' } };
    if (column.choices?.length) {
      const letter = data.getColumn(index + 1).letter;
      // Drop-downs for the first 500 rows keep the template small; longer files still import.
      for (let row = 2; row <= 501; row += 1) {
        data.getCell(`${letter}${row}`).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [`"${column.choices.join(',')}"`],
          showErrorMessage: false,
        };
      }
    }
  });

  const help = workbook.addWorksheet('Instructions');
  help.columns = [
    { header: 'Column', key: 'header', width: 26 },
    { header: 'Required', key: 'required', width: 10 },
    { header: 'Format', key: 'format', width: 60 },
    { header: 'Example', key: 'example', width: 26 },
  ];
  help.getRow(1).font = { bold: true };
  for (const column of columns) {
    help.addRow({ header: column.header, required: column.required ? 'Yes' : '', format: column.format, example: column.example });
  }
  help.addRow({});
  help.addRow({ header: title }).font = { bold: true };
  for (const note of notes) help.addRow({ header: note });
  help.addRow({ header: 'Fill in the Data sheet (keep the headings in row 1), save, and upload it. CSV files with the same headings work too.' });

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
