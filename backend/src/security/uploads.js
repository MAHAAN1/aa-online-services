import { scanDocument } from "./scan.js";
import multer from "multer";
import path from "node:path";

export const MAX_FILES = 20,
  MAX_FILE_BYTES = 10 * 1024 * 1024,
  MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const registry = {
  "application/pdf": { ext: [".pdf"], prefix: Buffer.from("%PDF-") },
  "image/jpeg": {
    ext: [".jpg", ".jpeg"],
    prefix: Buffer.from([255, 216, 255]),
  },
  "image/png": {
    ext: [".png"],
    prefix: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  },
};
const uploadError = (text, status = 400) =>
  Object.assign(new Error(text), { publicMessage: text, status });
const counted = Symbol("uploadBytes");
const storage = {
  _handleFile(req, file, done) {
    const chunks = [];
    let length = 0,
      stopped = false;
    const finish = (error, result) => {
      if (!stopped) {
        stopped = true;
        done(error, result);
      }
    };
    file.stream.on("data", (chunk) => {
      if (stopped) return;
      req[counted] = (req[counted] ?? 0) + chunk.length;
      if (req[counted] > MAX_TOTAL_BYTES) {
        chunks.length = 0;
        return finish(
          uploadError("Keep all documents together under 20 MB.", 413),
        );
      }
      chunks.push(chunk);
      length += chunk.length;
    });
    file.stream.once("error", (e) => finish(e));
    file.stream.once("end", () => {
      if (stopped) return;
      const buffer = Buffer.concat(chunks, length),
        expected = registry[file.mimetype]?.prefix;
      if (
        !expected ||
        buffer.length <= expected.length ||
        !buffer.subarray(0, expected.length).equals(expected)
      )
        return finish(
          uploadError("The document content does not match its file type."),
        );
      scanDocument(buffer)
        .then(() => finish(null, { buffer, size: length }))
        .catch((error) => finish(error));
    });
  },
  _removeFile(_req, file, done) {
    delete file.buffer;
    done(null);
  },
};
const parse = multer({
  storage,
  limits: {
    files: MAX_FILES,
    fileSize: MAX_FILE_BYTES,
    parts: MAX_FILES + 32,
    fields: 32,
    fieldSize: 32 * 1024,
    fieldNameSize: 64,
    headerPairs: 100,
  },
  fileFilter(_req, file, done) {
    const type = registry[file.mimetype];
    if (
      !type ||
      !type.ext.includes(path.extname(file.originalname).toLowerCase()) ||
      file.originalname.length > 160 ||
      /[\x00-\x1f\x7f]/.test(file.originalname)
    )
      return done(uploadError("Choose a PDF, JPG or PNG document."));
    return done(null, true);
  },
}).array("documents", MAX_FILES);
let active = 0;
export function uploads(req, res, next) {
  if (!req.is("multipart/form-data"))
    return res
      .status(415)
      .json({ status: "error", message: "Use a multipart document upload." });
  if (active >= 3)
    return res.status(503).set("Retry-After", "10").json({
      status: "error",
      message: "The upload desk is busy. Try again shortly.",
    });
  active++;
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      active--;
    }
  };
  res.once("finish", release);
  res.once("close", release);
  parse(req, res, (error) => {
    if (!error) return next();
    const sizes =
      error.code === "LIMIT_FILE_SIZE" || error.code === "LIMIT_FILE_COUNT";
    return res.status(error.status ?? (sizes ? 413 : 400)).json({
      status: "error",
      message:
        error.publicMessage ||
        (sizes
          ? "Use up to 20 documents, no more than 10 MB each and 20 MB in total."
          : "Invalid upload form."),
    });
  });
}

const retentionMs = 24 * 60 * 60 * 1000;
export const retentionDeadline = (now = Date.now()) =>
  new Date(now + retentionMs).toISOString();
export function signedLifetime(row, now = Date.now()) {
  // Legacy rows with a null delete_at are limited by their creation time.
  const end =
    row.delete_at != null
      ? Date.parse(row.delete_at)
      : Date.parse(row.created_at) + retentionMs;
  if (!Number.isFinite(end)) return 0;
  return Math.max(0, Math.min(600, Math.floor((end - now) / 1000)));
}
export const trackArgs = (ref, phone) =>
  typeof ref === "string" &&
  ref.length <= 96 &&
  /^[A-Z0-9-]+$/i.test(ref.trim()) &&
  typeof phone === "string" &&
  /^\d{10}$/.test(phone.trim());
export const shortText = (value, max = 120) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;
