import multer from "multer";

export const MAX_FILE_SIZE = 10 * 1024 * 1024;

// Held in memory so content can be verified before anything is persisted.
export const uploadFiles = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 10 },
}).array("files", 10);
