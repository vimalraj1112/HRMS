import multer from 'multer';
import { ApiError } from '../../utils/ApiError';

/** Spreadsheets are judged by extension: browsers report CSV under several MIME types. */
const ALLOWED_EXTENSIONS = /\.(xlsx|csv|txt)$/i;

export const uploadSpreadsheet = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_EXTENSIONS.test(file.originalname)) {
      callback(ApiError.badRequest('Upload a .xlsx or .csv file'));
      return;
    }
    callback(null, true);
  },
}).single('file');
