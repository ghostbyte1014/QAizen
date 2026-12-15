/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { encryptPDF } from '@pdfsmaller/pdf-encrypt-lite';

export interface PdfDeliveryRequest {
  pdfBuffer: Buffer;
  destPath: string;
  password?: string;
}

export interface PdfDeliveryResult {
  savedPath: string;
  fileName: string;
  passwordProtected: boolean;
}

/**
 * Dynamic report delivery seam:
 * - Today: LocalPdfDeliveryAdapter saves standard or password-protected PDFs locally.
 * - Future: Cloud/Supabase share delivery adapters can implement the same interface
 *   without modifying report generation or preview logic.
 */
export interface ReportDeliveryAdapter {
  readonly kind: 'local_file' | 'cloud_share';
  deliverPdf(request: PdfDeliveryRequest): Promise<PdfDeliveryResult>;
}

/**
 * Applies standard offline PDF open-password protection (RC4-128, compatible with Edge, Chrome,
 * Adobe Acrobat, Preview, and standard PDF viewers) using a per-export Share Password.
 */
export async function protectPdfBufferWithPassword(
  pdfBuffer: Buffer,
  sharePassword: string,
): Promise<Buffer> {
  const cleanPassword = sharePassword.trim();
  if (!cleanPassword) {
    throw new Error('Share password cannot be empty when PDF password protection is enabled.');
  }
  if (cleanPassword.length < 4) {
    throw new Error('Share password must be at least 4 characters long.');
  }

  // Generate a distinct random owner password so document permissions stay intact
  const ownerPassword = crypto.randomBytes(18).toString('base64url');
  const encryptedBytes = await encryptPDF(new Uint8Array(pdfBuffer), cleanPassword, {
    ownerPassword,
    allowPrinting: true,
    allowHighQualityPrint: true,
    allowCopying: true,
    allowExtraction: true,
    allowAnnotating: false,
    allowModifying: false,
    allowAssembly: false,
    allowFillingForms: true,
  });
  return Buffer.from(encryptedBytes);
}

export class LocalPdfDeliveryAdapter implements ReportDeliveryAdapter {
  readonly kind = 'local_file' as const;

  async deliverPdf(request: PdfDeliveryRequest): Promise<PdfDeliveryResult> {
    const trimmedPassword = (request.password ?? '').trim();
    const outBuffer = trimmedPassword
      ? await protectPdfBufferWithPassword(request.pdfBuffer, trimmedPassword)
      : request.pdfBuffer;

    fs.mkdirSync(path.dirname(request.destPath), { recursive: true });
    fs.writeFileSync(request.destPath, outBuffer);

    return {
      savedPath: request.destPath,
      fileName: path.basename(request.destPath),
      passwordProtected: Boolean(trimmedPassword),
    };
  }
}
