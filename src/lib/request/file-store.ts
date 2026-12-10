/**
 * In-memory store for files selected in multipart form fields.
 * File contents are never persisted to IndexedDB or exported.
 */
const files = new Map<string, File>();

export const fileStore = {
  get(fieldId: string): File | null {
    return files.get(fieldId) ?? null;
  },
  set(fieldId: string, file: File): void {
    files.set(fieldId, file);
  },
  delete(fieldId: string): void {
    files.delete(fieldId);
  },
};
