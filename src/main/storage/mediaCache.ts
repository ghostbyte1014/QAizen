/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import fs from 'node:fs';
import type { MediaPreviewVariant } from '@shared/types';
import type { DataVault } from '../security/dataVault';

const MAX_CACHE_ENTRIES = 80;
const MAX_READ_BYTES = 25 * 1024 * 1024;
export const MAX_STORED_IMAGE_DIM = 1920;
const COMPRESS_SIZE_THRESHOLD_BYTES = 450 * 1024;
const STORED_JPEG_QUALITY = 84;

// Bounded LRU cache keyed by `${absPath}|${mtimeMs}|${variant}`
const dataUrlCache = new Map<string, string>();

export type ElectronNativeImageModule = {
  createFromBuffer: (buf: Buffer) => {
    isEmpty: () => boolean;
    getSize: () => { width: number; height: number };
    resize: (opts: { width?: number; height?: number; quality?: 'good' | 'better' | 'best' }) => {
      toJPEG: (quality: number) => Buffer;
      toPNG: () => Buffer;
    };
    toJPEG: (quality: number) => Buffer;
  };
};

let cachedNativeImage: ElectronNativeImageModule | null | undefined;

function getNativeImage(): ElectronNativeImageModule | null {
  if (cachedNativeImage !== undefined) return cachedNativeImage;
  try {
    // Only available inside Electron main process; falls back cleanly in Node/Vitest
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electronMod = require('electron') as { nativeImage?: ElectronNativeImageModule };
    cachedNativeImage = electronMod?.nativeImage ?? null;
  } catch {
    cachedNativeImage = null;
  }
  return cachedNativeImage;
}

function setCached(key: string, value: string): void {
  if (dataUrlCache.has(key)) {
    dataUrlCache.delete(key);
  }
  dataUrlCache.set(key, value);
  while (dataUrlCache.size > MAX_CACHE_ENTRIES) {
    const oldest = dataUrlCache.keys().next().value;
    if (oldest !== undefined) {
      dataUrlCache.delete(oldest);
    } else {
      break;
    }
  }
}

export function clearMediaCache(): void {
  dataUrlCache.clear();
}

export function invalidateMediaPath(absPath: string): void {
  const prefix = `${absPath}|`;
  for (const key of Array.from(dataUrlCache.keys())) {
    if (key.startsWith(prefix)) {
      dataUrlCache.delete(key);
    }
  }
}

export interface OptimizedImageResult {
  buffer: Buffer;
  mimeType: string;
  extensionOverride: string | null;
  wasReduced: boolean;
}

/**
 * Automatically downscales high-resolution raster images (width or height > 1920px)
 * and compresses large screenshots/photos (> 450 KB) on attachment using Electron's
 * nativeImage so stored files, backups, encryption, and PDF exports stay fast and compact.
 * Animated GIFs, SVGs, and non-image files are preserved untouched.
 */
export function optimizeAttachedImage(
  rawBytes: Buffer,
  mimeType: string,
  nativeImageOverride?: ElectronNativeImageModule | null,
): OptimizedImageResult {
  const passthrough: OptimizedImageResult = {
    buffer: rawBytes,
    mimeType,
    extensionOverride: null,
    wasReduced: false,
  };

  if (!mimeType.startsWith('image/')) return passthrough;
  if (mimeType === 'image/gif' || mimeType === 'image/svg+xml') return passthrough;

  const nativeImage =
    nativeImageOverride !== undefined ? nativeImageOverride : getNativeImage();
  if (!nativeImage) return passthrough;

  try {
    const img = nativeImage.createFromBuffer(rawBytes);
    if (img.isEmpty()) return passthrough;

    const { width, height } = img.getSize();
    const exceedsDimensions = width > MAX_STORED_IMAGE_DIM || height > MAX_STORED_IMAGE_DIM;
    const exceedsSize = rawBytes.length > COMPRESS_SIZE_THRESHOLD_BYTES;

    if (!exceedsDimensions && !exceedsSize) {
      return passthrough;
    }

    if (exceedsDimensions) {
      const resizeOpts =
        width >= height
          ? { width: MAX_STORED_IMAGE_DIM, quality: 'better' as const }
          : { height: MAX_STORED_IMAGE_DIM, quality: 'better' as const };
      const resized = img.resize(resizeOpts);
      const jpegBuf = resized.toJPEG(STORED_JPEG_QUALITY);
      if (jpegBuf.length > 0) {
        return {
          buffer: jpegBuf,
          mimeType: 'image/jpeg',
          extensionOverride: '.jpg',
          wasReduced: true,
        };
      }
      return passthrough;
    }

    // Dimensions are within 1920px, but file is large (> 450 KB): compress to JPEG if smaller
    const jpegBuf = img.toJPEG(STORED_JPEG_QUALITY);
    if (jpegBuf.length > 0 && jpegBuf.length < rawBytes.length * 0.9) {
      return {
        buffer: jpegBuf,
        mimeType: 'image/jpeg',
        extensionOverride: '.jpg',
        wasReduced: true,
      };
    }

    return passthrough;
  } catch {
    return passthrough;
  }
}

/**
 * Reads an image (transparently decrypting via DataVault if encrypted at rest), optionally
 * downscales via Electron nativeImage for crisp fast thumbnails / PDFs, and caches in a bounded LRU.
 */
export function loadCachedImageDataUrl(
  absPath: string,
  mimeType: string,
  variant: MediaPreviewVariant = 'thumb',
  vault?: DataVault,
): string | null {
  if (!mimeType.startsWith('image/')) return null;
  if (!fs.existsSync(absPath)) return null;

  let stat: fs.Stats;
  try {
    stat = fs.statSync(absPath);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.size > MAX_READ_BYTES) return null;

  const cacheKey = `${absPath}|${stat.mtimeMs}|${variant}`;
  const hit = dataUrlCache.get(cacheKey);
  if (hit) {
    // Refresh LRU order
    dataUrlCache.delete(cacheKey);
    dataUrlCache.set(cacheKey, hit);
    return hit;
  }

  let plainBuf: Buffer;
  try {
    plainBuf = vault ? vault.readFileDecrypted(absPath) : fs.readFileSync(absPath);
  } catch {
    return null;
  }

  // SVG or GIF images don't need raster downscaling
  const isRaster = mimeType !== 'image/svg+xml' && mimeType !== 'image/gif';
  const nativeImage = isRaster ? getNativeImage() : null;

  let outMime = mimeType;
  let outBuf = plainBuf;

  if (nativeImage) {
    try {
      const img = nativeImage.createFromBuffer(plainBuf);
      if (!img.isEmpty()) {
        const { width, height } = img.getSize();
        const maxDim = variant === 'thumb' ? 560 : variant === 'large' ? 1100 : MAX_STORED_IMAGE_DIM;
        const quality = variant === 'thumb' ? 82 : variant === 'large' ? 86 : 90;

        if (width > maxDim || height > maxDim) {
          const resized = img.resize(
            width >= height
              ? { width: maxDim, quality: 'better' }
              : { height: maxDim, quality: 'better' },
          );
          outBuf = resized.toJPEG(quality);
          outMime = 'image/jpeg';
        } else if (variant === 'thumb' && plainBuf.length > 160 * 1024 && mimeType !== 'image/jpeg') {
          outBuf = img.toJPEG(84);
          outMime = 'image/jpeg';
        }
      }
    } catch {
      // Fall back to original decrypted buffer cleanly
    }
  }

  const dataUrl = `data:${outMime};base64,${outBuf.toString('base64')}`;
  setCached(cacheKey, dataUrl);
  return dataUrl;
}
