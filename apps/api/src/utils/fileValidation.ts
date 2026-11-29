export type NormalizedAllowedMimeType = 'application/pdf' | 'image/jpeg' | 'image/png';

export class UnsupportedFileError extends Error {
  constructor(message = 'Please upload a PDF, JPG or PNG file.') {
    super(message);
    this.name = 'UnsupportedFileError';
  }
}

export function normalizeMimeType(mimeType: string): NormalizedAllowedMimeType | null {
  const lower = mimeType.toLowerCase().trim();
  if (lower === 'application/pdf') return 'application/pdf';
  if (lower === 'image/jpeg' || lower === 'image/jpg') return 'image/jpeg';
  if (lower === 'image/png') return 'image/png';
  return null;
}

/**
 * Verifies file magic bytes match the declared PDF, JPEG, or PNG MIME type.
 */
export function matchesFileSignature(
  buffer: Buffer,
  mimeType: NormalizedAllowedMimeType
): boolean {
  if (!buffer || buffer.length < 4) return false;

  if (mimeType === 'application/pdf') {
    // Allow optional leading whitespace/BOM before %PDF-
    const header = buffer.subarray(0, 64).toString('latin1');
    return header.includes('%PDF-');
  }

  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  return false;
}
