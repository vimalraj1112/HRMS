import { api } from '@/lib/api';
import type { ApiSuccess } from '@/types/api';
import type { ImportDefinition, ImportOptions, ImportPreview, ImportResult, ImportType } from '@/types/imports';

export async function listImports(): Promise<ImportDefinition[]> {
  const response = await api.get<ApiSuccess<ImportDefinition[]>>('/imports');
  return response.data.data;
}

/** Downloads the Excel template through the authenticated API and saves it. */
export async function downloadTemplate(type: ImportType): Promise<void> {
  const response = await api.get<Blob>(`/imports/${type}/template`, { responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${type}-import-template.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The default JSON header would stop the browser adding its multipart boundary. */
const MULTIPART = { headers: { 'Content-Type': undefined } };

function formFor(file: File, options: ImportOptions): FormData {
  const form = new FormData();
  form.append('file', file);
  for (const [key, value] of Object.entries(options)) form.append(key, value ? 'true' : 'false');
  return form;
}

export async function previewImport(type: ImportType, file: File, options: ImportOptions): Promise<ImportPreview> {
  const response = await api.post<ApiSuccess<ImportPreview>>(`/imports/${type}/preview`, formFor(file, options), MULTIPART);
  return response.data.data;
}

export async function commitImport(type: ImportType, file: File, options: ImportOptions): Promise<ImportResult> {
  const response = await api.post<ApiSuccess<ImportResult>>(`/imports/${type}/commit`, formFor(file, options), { ...MULTIPART, timeout: 300_000 });
  return response.data.data;
}
