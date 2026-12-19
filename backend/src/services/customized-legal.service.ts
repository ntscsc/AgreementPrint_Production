/**
 * Customized Legal Agreement Service
 * The customer's uploaded document is the authoritative agreement content: it is stored
 * and validated as a file, never interpreted, rewritten or translated.
 */

import prisma from '../config/database';
import { AppError, NotFoundError } from '../utils/AppError';
import { validateUploadedFile } from '../utils/file-upload.util';
import { agreementLifecycle, AgreementFull } from './agreement-lifecycle.service';
import { generateReferenceNumber, getActiveAgreementTypeId } from './structured-agreement.helper';
import { documentService } from './document.service';
import { activityLog } from './activity-log.service';
import { getMalwareScanner } from './providers/malware-scanner';

export interface CustomizedLegalInput {
  description?: string;
  contactMobile?: string;
  contactEmail?: string;
}

export type AgreementWithDetails = AgreementFull;

export class CustomizedLegalService {
  private async validateAndScan(file: Express.Multer.File | undefined) {
    const upload = validateUploadedFile(file);
    const scan = await getMalwareScanner().scan(upload.buffer, upload.originalFilename);
    if (scan.scanned && !scan.clean) {
      throw new AppError('File failed security scanning', 400, 'FILE_REJECTED');
    }
    return upload;
  }

  async createCustomizedLegalAgreement(
    customerId: string,
    file: Express.Multer.File | undefined,
    data?: CustomizedLegalInput,
  ): Promise<AgreementWithDetails> {
    const upload = await this.validateAndScan(file);
    const agreementTypeId = await getActiveAgreementTypeId('CUSTOMIZED_LEGAL');

    const agreementId = await documentService.storeThenPersist(upload, (storageKey) =>
      prisma.$transaction(async (tx) => {
        const agreement = await tx.agreement.create({
          data: {
            referenceNumber: generateReferenceNumber('CL'),
            customerId,
            agreementTypeId,
            status: 'DRAFT',
          },
        });
        const document = await tx.document.create({
          data: {
            documentType: 'CUSTOMIZED_SOURCE',
            originalFilename: upload.originalFilename,
            storagePath: storageKey,
            mimeType: upload.mimeType,
            fileSize: upload.size,
            status: 'ACTIVE',
            agreementId: agreement.id,
          },
        });
        await tx.customizedAgreementDetails.create({
          data: {
            agreementId: agreement.id,
            description: data?.description,
            contactMobile: data?.contactMobile,
            contactEmail: data?.contactEmail || null,
            sourceDocumentId: document.id,
          },
        });
        await activityLog.record(
          {
            actorType: 'CUSTOMER',
            actorId: customerId,
            action: 'AGREEMENT_CREATED',
            entityType: 'AGREEMENT',
            entityId: agreement.id,
            metadata: { type: 'CUSTOMIZED_LEGAL', documentId: document.id },
          },
          tx,
        );
        return agreement.id;
      }),
    );

    return agreementLifecycle.loadOwned(agreementId, customerId);
  }

  async getCustomizedLegalAgreement(
    agreementId: string,
    customerId: string,
  ): Promise<AgreementWithDetails> {
    return agreementLifecycle.loadOwned(agreementId, customerId, 'CUSTOMIZED_LEGAL');
  }

  /**
   * Replace the source document and/or update the description (DRAFT only).
   * The new file is stored before the DB switch-over; the superseded document is marked
   * DELETED in the same transaction and its file removed only after commit.
   */
  async updateCustomizedLegalAgreement(
    agreementId: string,
    customerId: string,
    file?: Express.Multer.File,
    data?: CustomizedLegalInput,
  ): Promise<AgreementWithDetails> {
    const agreement = await agreementLifecycle.loadOwned(
      agreementId,
      customerId,
      'CUSTOMIZED_LEGAL',
    );
    agreementLifecycle.assertEditable(agreement);
    const details = agreement.customizedDetails;
    if (!details) {
      throw new NotFoundError('Customized legal agreement details not found');
    }
    if (
      !file &&
      data?.description === undefined &&
      data?.contactMobile === undefined &&
      data?.contactEmail === undefined
    ) {
      throw new AppError(
        'Provide a document and/or a description to update',
        400,
        'NOTHING_TO_UPDATE',
      );
    }

    const ensureDraft = async (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => {
      const still = await tx.agreement.updateMany({
        where: { id: agreementId, status: 'DRAFT' },
        data: { updatedAt: new Date() },
      });
      if (still.count !== 1) agreementLifecycle.assertEditable({ status: 'SUBMITTED' });
    };

    if (file) {
      const upload = await this.validateAndScan(file);

      const previousStorageKey = await documentService.storeThenPersist(upload, (storageKey) =>
        prisma.$transaction(async (tx) => {
          await ensureDraft(tx);
          // Re-read after acquiring the agreement row lock. A concurrent replacement
          // may have superseded the document loaded before this transaction began.
          const current = await tx.customizedAgreementDetails.findUniqueOrThrow({
            where: { agreementId },
            include: { sourceDocument: true },
          });
          const oldDocument = current.sourceDocument;
          const doc = await tx.document.create({
            data: {
              documentType: 'CUSTOMIZED_SOURCE',
              originalFilename: upload.originalFilename,
              storagePath: storageKey,
              mimeType: upload.mimeType,
              fileSize: upload.size,
              status: 'ACTIVE',
              agreementId,
            },
          });
          await tx.customizedAgreementDetails.update({
            where: { id: details.id },
            data: {
              sourceDocumentId: doc.id,
              ...(data?.contactMobile !== undefined ? { contactMobile: data.contactMobile } : {}),
              ...(data?.contactEmail !== undefined
                ? { contactEmail: data.contactEmail || null }
                : {}),
              ...(data?.description !== undefined ? { description: data.description } : {}),
            },
          });
          if (oldDocument) {
            await tx.document.update({
              where: { id: oldDocument.id },
              data: { status: 'DELETED' },
            });
          }
          await activityLog.record(
            {
              actorType: 'CUSTOMER',
              actorId: customerId,
              action: 'AGREEMENT_DOCUMENT_REPLACED',
              entityType: 'AGREEMENT',
              entityId: agreementId,
              metadata: { newDocumentId: doc.id, replacedDocumentId: oldDocument?.id ?? null },
            },
            tx,
          );
          return oldDocument?.storagePath;
        }),
      );

      if (previousStorageKey) {
        await documentService.removeStoredFile(previousStorageKey);
      }
    } else {
      await prisma.$transaction(async (tx) => {
        await ensureDraft(tx);
        await tx.customizedAgreementDetails.update({
          where: { id: details.id },
          data: {
            description: data?.description,
            contactMobile: data?.contactMobile,
            ...(data?.contactEmail !== undefined
              ? { contactEmail: data.contactEmail || null }
              : {}),
          },
        });
      });
    }

    return agreementLifecycle.loadOwned(agreementId, customerId);
  }

  async completeCustomizedLegalAgreement(
    agreementId: string,
    customerId: string,
  ): Promise<AgreementWithDetails> {
    return agreementLifecycle.submit(agreementId, customerId, 'CUSTOMIZED_LEGAL');
  }
}

export default new CustomizedLegalService();
