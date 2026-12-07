import multer from 'multer';
import { ApiError } from '../../utils/ApiError';

/** Logos are small images. SVG is not accepted: it can carry scripts. */
const LOGO_TYPES: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export const uploadLogo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_LOGO_BYTES, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!LOGO_TYPES[file.mimetype.toLowerCase()]) {
      callback(ApiError.badRequest('The logo must be a PNG, JPEG or WebP image'));
      return;
    }
    callback(null, true);
  },
}).single('logo');

/** Checks the file really is the image type it claims (by its first bytes) and returns its extension. */
export function logoExtension(file: Express.Multer.File): string {
  const bytes = file.buffer;
  const isPng = bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp = bytes.length > 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';

  const type = file.mimetype.toLowerCase();
  const matches = (type === 'image/png' && isPng) || (type === 'image/jpeg' && isJpeg) || (type === 'image/webp' && isWebp);
  if (!matches) throw ApiError.badRequest('The logo file is not a valid PNG, JPEG or WebP image');
  return LOGO_TYPES[type] ?? '.png';
}
