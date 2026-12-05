import sharp from 'sharp';

const MAX_INPUT_PIXELS = 40_000_000;
const MAX_REMOTE_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
const REMOTE_FETCH_TIMEOUT_MS = 10_000;

const ALLOWED_IMAGE_HOSTS = new Set([
  'lh3.googleusercontent.com',
  'drive.google.com',
  'drive.usercontent.google.com',
]);

const ALLOWED_SHARP_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'heif', 'avif']);

export function isTrustedImageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/api/') && !trimmed.startsWith('//')) return true;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' && ALLOWED_IMAGE_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Validates actual image bytes with Sharp, enforces a pixel limit to prevent
 * decompression bombs, auto-orients, and re-encodes to strip EXIF/GPS metadata.
 */
export async function sanitizeUploadedImage(input: Buffer): Promise<{
  buffer: Buffer;
  mimeType: string;
  extension: string;
}> {
  const instance = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS });
  const metadata = await instance.metadata();
  if (!metadata.format || !ALLOWED_SHARP_FORMATS.has(metadata.format)) {
    throw new Error('Uploaded file is not a valid supported image.');
  }

  // Re-encode to strip EXIF/GPS metadata and guarantee valid image bytes.
  if (metadata.format === 'png') {
    const buffer = await instance.rotate().png({ compressionLevel: 8 }).toBuffer();
    return { buffer, mimeType: 'image/png', extension: 'png' };
  }
  if (metadata.format === 'webp') {
    const buffer = await instance.rotate().webp({ quality: 85 }).toBuffer();
    return { buffer, mimeType: 'image/webp', extension: 'webp' };
  }
  const buffer = await instance.rotate().jpeg({ quality: 88, progressive: true }).toBuffer();
  return { buffer, mimeType: 'image/jpeg', extension: 'jpg' };
}

/**
 * Standard configuration for server-side blurring of found item images:
 * - `.rotate()`: Automatically orient image using EXIF orientation metadata.
 * - `.resize(800, 800)`: Standardizes the coordinate space so blur radius
 *   provides identical, predictable detail destruction regardless of camera resolution,
 *   while reducing file size and network latency.
 * - `.blur(28)`: Strong Gaussian blur (sigma 28) destroying high-frequency features
 *   (student ID text, card numbers, phone lockscreens, scratches, stickers, serials).
 * - `.jpeg({ quality: 80, progressive: true })`: Strips all EXIF metadata (GPS/timestamps)
 *   and outputs an optimized standard JPEG.
 */
export async function generateBlurredImage(input: Buffer): Promise<Buffer> {
  return sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize(800, 800, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .blur(28)
    .jpeg({ quality: 80, progressive: true })
    .toBuffer();
}

/**
 * Fetches an image buffer from a trusted remote HTTPS URL (Google Drive CDN)
 * with timeout, redirect validation, and a strict byte limit.
 */
export async function fetchRemoteImageBuffer(url: string): Promise<Buffer> {
  if (!url.startsWith('https://') || !isTrustedImageUrl(url)) {
    throw new Error('Untrusted remote image URL.');
  }

  let currentUrl = url;
  let response: Response | null = null;
  for (let redirects = 0; redirects < 3; redirects += 1) {
    response = await fetch(currentUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(REMOTE_FETCH_TIMEOUT_MS),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('Redirect response missing Location header.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      if (!nextUrl.startsWith('https://') || !isTrustedImageUrl(nextUrl)) {
        throw new Error('Redirect target is not a trusted image URL.');
      }
      currentUrl = nextUrl;
      continue;
    }
    break;
  }

  if (!response || !response.ok) {
    throw new Error(
      `Failed to fetch image from URL: ${response?.status ?? 'no-response'} ${response?.statusText ?? ''}`,
    );
  }

  const contentLength = Number(response.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_REMOTE_IMAGE_BYTES) {
    throw new Error('Remote image exceeds maximum allowed size.');
  }

  const reader = response.body?.getReader();
  if (!reader) {
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_REMOTE_IMAGE_BYTES) {
      throw new Error('Remote image exceeds maximum allowed size.');
    }
    return Buffer.from(arrayBuffer);
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_REMOTE_IMAGE_BYTES) {
      await reader.cancel();
      throw new Error('Remote image exceeds maximum allowed size.');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, totalBytes);
}
