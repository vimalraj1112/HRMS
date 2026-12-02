import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { bool, buildTemplate, choice, date, number, readSheet, time } from '../../src/modules/imports/sheet';

describe('spreadsheet value parsers', () => {
  it('reads dates in the common day-first formats', () => {
    expect(date('2026-12-01')).toBe('2026-12-01');
    expect(date('01-12-2026')).toBe('2026-12-01');
    expect(date('1/12/2026')).toBe('2026-12-01');
    expect(date('01.12.2026')).toBe('2026-12-01');
    expect(date('5-Dec-2026')).toBe('2026-12-05');
    expect(date(new Date(Date.UTC(2026, 11, 1)))).toBe('2026-12-01');
    expect(date(46357)).toBe('2026-12-01'); // Excel serial
    expect(date('31-02-2026')).toBeNull();
    expect(date('tomorrow')).toBeNull();
    expect(date('')).toBeUndefined();
  });

  it('reads times in 24 hour, 12 hour and Excel forms', () => {
    expect(time('9:05')).toBe('09:05');
    expect(time('18:30:59')).toBe('18:30');
    expect(time('9:30 PM')).toBe('21:30');
    expect(time('12:15 am')).toBe('00:15');
    expect(time(0.5)).toBe('12:00');
    expect(time(new Date(Date.UTC(1899, 11, 30, 9, 45)))).toBe('09:45');
    expect(time('25:00')).toBeNull();
    expect(time(undefined)).toBeUndefined();
  });

  it('reads numbers, yes/no and enum choices', () => {
    expect(number('₹ 30,000')).toBe(30000);
    expect(number('abc')).toBeNull();
    expect(bool('Yes')).toBe(true);
    expect(bool('n')).toBe(false);
    expect(bool('maybe')).toBeNull();
    const types = { FULL_TIME: ['permanent'], PART_TIME: [] } as const;
    expect(choice('Full time', types)).toBe('FULL_TIME');
    expect(choice('full-time', types)).toBe('FULL_TIME');
    expect(choice('Permanent', types)).toBe('FULL_TIME');
    expect(choice('freelance', types)).toBeNull();
  });
});

describe('readSheet', () => {
  it('parses CSV with quotes, a BOM and blank lines', async () => {
    const csv = '﻿Name,Note\r\n"Kumar, Ravi","said ""hi"""\r\n\r\nMeena,\r\n';
    const sheet = await readSheet(Buffer.from(csv), 'people.csv');
    expect(sheet.headers).toEqual(['Name', 'Note']);
    expect(sheet.rows).toEqual([
      { row: 2, cells: { Name: 'Kumar, Ravi', Note: 'said "hi"' } },
      { row: 4, cells: { Name: 'Meena', Note: '' } },
    ]);
  });

  it('reads the first visible worksheet of an Excel file', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Data');
    sheet.addRow(['Code', 'Date']);
    sheet.addRow(['SL1', new Date(Date.UTC(2026, 11, 1))]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const parsed = await readSheet(buffer, 'upload.xlsx');
    expect(parsed.rows[0]?.cells.Code).toBe('SL1');
    expect(date(parsed.rows[0]?.cells.Date)).toBe('2026-12-01');
  });

  it('rejects unsupported and empty files', async () => {
    await expect(readSheet(Buffer.from('x'), 'old.xls')).rejects.toThrow(/xlsx/);
    await expect(readSheet(Buffer.from('a,b\r\n'), 'empty.csv')).rejects.toThrow(/no data rows/);
  });

  it('builds a template that reads back with the same headings', async () => {
    const buffer = await buildTemplate('Test', [{ header: 'Employee code', required: true, format: 'Text', example: 'SL1' }], []);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(workbook.getWorksheet('Data')?.getRow(1).getCell(1).value).toBe('Employee code');
    expect(workbook.getWorksheet('Instructions')).toBeDefined();
  });
});
