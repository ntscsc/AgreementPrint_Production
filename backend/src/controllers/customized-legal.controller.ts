/**
 * Customized Legal Agreement Controller
 */

import { Request, Response, NextFunction } from 'express';
import { CustomizedLegalService, AgreementWithDetails } from '../services/customized-legal.service';
import { documentService, toPublicDocument } from '../services/document.service';
import { getAuthCustomerId } from '../utils/request-context';
import { successResponse } from '../utils/apiResponse';

/** Safe response shape: storage paths are never exposed. */
const toResponse = (agreement: AgreementWithDetails) => ({
  id: agreement.id,
  referenceNumber: agreement.referenceNumber,
  status: agreement.status,
  isPaid: !!agreement.order?.paidAt && !!agreement.order.payments.length,
  order: agreement.order ? { id: agreement.order.id, status: agreement.order.status } : null,
  displayStatus:
    agreement.order?.paidAt && agreement.order.payments.length
      ? agreement.order.status
      : agreement.order?._count.payments
        ? 'AWAITING_PAYMENT'
        : agreement.customizedDetails?.reviewStatus || agreement.status,
  createdAt: agreement.createdAt,
  updatedAt: agreement.updatedAt,
  submittedAt: agreement.submittedAt,
  customizedDetails: agreement.customizedDetails
    ? {
        id: agreement.customizedDetails.id,
        description: agreement.customizedDetails.description,
        contactMobile: agreement.customizedDetails.contactMobile,
        contactEmail: agreement.customizedDetails.contactEmail,
        reviewStatus: agreement.customizedDetails.reviewStatus,
        quotationAmount: agreement.customizedDetails.quotationAmount,
        quotationVersion: agreement.customizedDetails.quotationVersion,
        quotationNotes: agreement.customizedDetails.quotationNotes,
        quotationPublishedAt: agreement.customizedDetails.quotationPublishedAt,
        sourceDocument: agreement.customizedDetails.sourceDocument
          ? toPublicDocument(agreement.customizedDetails.sourceDocument)
          : null,
      }
    : null,
});

export class CustomizedLegalController {
  private service: CustomizedLegalService;

  constructor(service?: CustomizedLegalService) {
    this.service = service || new CustomizedLegalService();
  }

  createCustomizedLegalAgreement = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const agreement = await this.service.createCustomizedLegalAgreement(
        getAuthCustomerId(req),
        req.file,
        req.body,
      );
      successResponse(
        res,
        'Customized legal agreement created successfully',
        { agreement: toResponse(agreement) },
        201,
      );
    } catch (error) {
      next(error);
    }
  };

  getCustomizedLegalAgreement = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const agreement = await this.service.getCustomizedLegalAgreement(
        req.params.agreementId,
        getAuthCustomerId(req),
      );
      successResponse(res, 'Customized legal agreement retrieved successfully', {
        agreement: toResponse(agreement),
      });
    } catch (error) {
      next(error);
    }
  };

  updateCustomizedLegalAgreement = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const agreement = await this.service.updateCustomizedLegalAgreement(
        req.params.agreementId,
        getAuthCustomerId(req),
        req.file,
        req.body,
      );
      successResponse(res, 'Customized legal agreement updated successfully', {
        agreement: toResponse(agreement),
      });
    } catch (error) {
      next(error);
    }
  };

  completeCustomizedLegalAgreement = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const agreement = await this.service.completeCustomizedLegalAgreement(
        req.params.agreementId,
        getAuthCustomerId(req),
      );
      successResponse(res, 'Customized legal agreement submitted successfully', {
        agreement: toResponse(agreement),
      });
    } catch (error) {
      next(error);
    }
  };

  /** Download (ownership-checked). Kept for backward compatibility; see /documents/:id/download. */
  downloadDocument = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const doc = await documentService.getForCustomer(
        req.params.documentId,
        getAuthCustomerId(req),
      );
      await documentService.send(doc, res);
    } catch (error) {
      next(error);
    }
  };
}

export default new CustomizedLegalController();
