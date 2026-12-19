/**
 * Document storage & download management.
 *
 * One abstraction for all agreement documents: customer-uploaded customized agreements,
 * generated agreement PDFs and other supporting documents. Every retrieval is authorised
 * (customer ownership or admin), storage keys are server-generated, and storage paths are
 * never exposed to clients.
 */

import { Response } from 'express';
import { Document, DocumentType, Prisma } from '@prisma/client';
import prisma from '../config/database';
import { getStorage } from '../storage';
import { AppError, ForbiddenError, NotFoundError } from '../utils/AppError';
import { contentDisposition, generateStorageKey } from '../utils/file-upload.util';
import logger from '../utils/logger';
import { paidOrderWhere } from './paid-order';

export interface PublicDocument {
  id: string;
  documentType: DocumentType;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  status: string;
  agreementId: string | null;
  orderId: string | null;
  createdAt: Date;
}

export const toPublicDocument = (doc: Document): PublicDocument => ({
  id: doc.id,
  documentType: doc.documentType,
  originalFilename: doc.originalFilename,
  mimeType: doc.mimeType,
  fileSize: doc.fileSize,
  status: doc.status,
  agreementId: doc.agreementId,
  orderId: doc.orderId,
  createdAt: doc.createdAt,
});

export interface StoredFileInput {
  buffer: Buffer;
  extension: string;
}

export class DocumentService {
  /**
   * Write a file to storage and run `persist` (DB writes) with its storage key.
   * If the DB work fails, the stored file is removed so no orphan files remain.
   */
  async storeThenPersist<T>(
    file: StoredFileInput,
    persist: (storageKey: string) => Promise<T>,
  ): Promise<T> {
    const storageKey = generateStorageKey(file.extension);
    const storage = getStorage();
    await storage.save(storageKey, file.buffer);
    try {
      return await persist(storageKey);
    } catch (error) {
      await storage.delete(storageKey).catch((cleanupError) => {
        logger.error('Failed to clean up stored file after DB failure', cleanupError);
      });
      throw error;
    }
  }

  /** Remove files of documents that were superseded/deleted (after DB commit). */
  async removeStoredFile(storageKey: string): Promise<void> {
    try {
      await getStorage().delete(storageKey);
    } catch (error) {
      logger.error('Failed to delete stored file', error);
    }
  }

  private async findWithOwnership(documentId: string) {
    return prisma.document.findUnique({
      where: { id: documentId },
      include: {
        agreement: { select: { customerId: true } },
        order: { select: { customerId: true } },
      },
    });
  }

  /** Customer access: only ACTIVE documents of the customer's own agreements/orders. */
  async getForCustomer(documentId: string, customerId: string): Promise<Document> {
    const doc = await this.findWithOwnership(documentId);
    if (!doc || doc.status !== 'ACTIVE') {
      throw new NotFoundError('Document not found');
    }
    const ownerId = doc.agreement?.customerId ?? doc.order?.customerId;
    if (!ownerId || ownerId !== customerId) {
      throw new ForbiddenError('You do not have permission to access this document');
    }
    if (doc.documentType === 'GENERATED_AGREEMENT' || doc.documentType === 'GENERATED_AGREEMENT_WORD' || doc.documentType === 'CUSTOMIZED_SOURCE') {
      throw new ForbiddenError('Agreement documents are available through the view-only preview.');
    }
    return doc;
  }

  /** Admin access: any non-deleted document. */
  async getForAdmin(documentId: string): Promise<Document> {
    const doc = await prisma.document.findUnique({ where: { id: documentId } });
    if (!doc || doc.status === 'DELETED') {
      throw new NotFoundError('Document not found');
    }
    if (doc.documentType === 'GENERATED_AGREEMENT_WORD' && (!doc.orderId || !(await prisma.order.count({
      where: { id: doc.orderId, agreementId: doc.agreementId ?? undefined, ...paidOrderWhere, status: { not: 'CANCELLED' } },
    })))) throw new NotFoundError('Paid agreement document not found');
    return doc;
  }

  async listForAgreement(agreementId: string, includeArchived = false): Promise<PublicDocument[]> {
    const where: Prisma.DocumentWhereInput = {
      agreementId,
      documentType: { not: 'GENERATED_AGREEMENT_WORD' },
      status: includeArchived ? { in: ['ACTIVE', 'ARCHIVED'] } : 'ACTIVE',
    };
    const docs = await prisma.document.findMany({ where, orderBy: { createdAt: 'desc' } });
    return docs.map(toPublicDocument);
  }

  /** Read a source only after its agreement has passed the owning-customer/admin gate. */
  async readPreviewSource(doc: Document): Promise<Buffer> {
    if (doc.fileSize > 5 * 1024 * 1024)
      throw new AppError('Source document is too large to preview', 413, 'PREVIEW_TOO_LARGE');
    const chunks: Buffer[] = [];
    const stream = await getStorage().read(doc.storagePath);
    let total = 0;
    for await (const chunk of stream) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += bytes.length;
      if (total > 5 * 1024 * 1024) {
        stream.destroy();
        throw new AppError('Source document is too large to preview', 413, 'PREVIEW_TOO_LARGE');
      }
      chunks.push(bytes);
    }
    return Buffer.concat(chunks);
  }

  /** Stream a document to the client with safe headers. */
  async send(doc: Document, res: Response, inline = false): Promise<void> {
    const storage = getStorage();
    if (!(await storage.exists(doc.storagePath))) {
      throw new AppError('Document file not found', 404, 'FILE_NOT_FOUND');
    }
    const stream = await storage.read(doc.storagePath);
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', contentDisposition(doc.originalFilename, inline));
    res.setHeader('Content-Length', String(doc.fileSize));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    await new Promise<void>((resolve, reject) => {
      stream.on('error', reject);
      res.on('finish', () => resolve());
      res.on('close', () => resolve());
      stream.pipe(res);
    });
  }
}

export const documentService = new DocumentService();
