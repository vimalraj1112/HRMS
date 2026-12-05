import type { Request, Response } from 'express';
import { prisma } from '../../config/prisma';
import { storage } from '../../services/storage.service';
import { ApiError } from '../../utils/ApiError';

const MIME_BY_EXTENSION: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function streamLogo(key: string, res: Response): Promise<void> {
  const store = storage();
  if (!(await store.exists(key))) throw ApiError.notFound('Company logo not found');

  const extension = key.slice(key.lastIndexOf('.')).toLowerCase();
  const [stream, size] = await Promise.all([store.readStream(key), store.size(key)]);

  res.setHeader('Content-Type', MIME_BY_EXTENSION[extension] ?? 'application/octet-stream');
  res.setHeader('Content-Length', String(size));
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  stream.pipe(res);
}

/**
 * Streams one company's logo. Public because <img> tags cannot send a bearer
 * token; a logo is not confidential and the URL needs the company's random id.
 * Only active companies' logos are served.
 */
export async function getCompanyLogoController(req: Request, res: Response): Promise<void> {
  const companyId = String(req.params.companyId ?? '');
  if (!UUID.test(companyId)) throw ApiError.notFound('Company logo not found');

  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { logoKey: true, status: true } });
  if (!company?.logoKey || company.status !== 'ACTIVE') throw ApiError.notFound('Company logo not found');

  await streamLogo(company.logoKey, res);
}
