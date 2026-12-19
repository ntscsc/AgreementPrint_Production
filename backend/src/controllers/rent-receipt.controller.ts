import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { rasterizePdf } from '../../renderer/render-docx.cjs';
import { successResponse } from '../utils/apiResponse';
import { receiptSchema } from '../services/rent-receipt.domain';
import {
  createReceiptBatch,
  eligibleAgreements,
  ownedBatch,
  receiptHistory,
  snapshotOf,
} from '../services/rent-receipt.service';
import { monthLabel, rentReceiptPdf } from '../services/rent-receipt-pdf.service';

type Action = (req: Request, res: Response) => Promise<unknown>;
const action = (fn: Action) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};
export const listReceiptAgreements = action(async (req, res) =>
  successResponse(res, 'Eligible rental agreements', {
    agreements: await eligibleAgreements(req.customer!.id),
  }),
);
export const listReceipts = action(async (req, res) => {
  const page = z.coerce.number().int().min(1).max(100000).default(1).parse(req.query.page);
  return successResponse(res, 'Rent receipt history', await receiptHistory(req.customer!.id, page));
});
export const generateReceipts = action(async (req, res) => {
  const batch = await createReceiptBatch(req.customer!.id, receiptSchema.parse(req.body));
  return successResponse(res, 'Rent receipts generated', { batch }, 201);
});
export const previewReceipts = action(async (req, res) => {
  const batch = await ownedBatch(req.customer!.id, z.string().uuid().parse(req.params.id));
  const pdf = await rentReceiptPdf(snapshotOf(batch));
  return successResponse(res, 'Receipt preview', { batch, pages: await rasterizePdf(pdf) });
});
export const downloadReceipts = action(async (req, res) => {
  const batch = await ownedBatch(req.customer!.id, z.string().uuid().parse(req.params.id));
  const month = z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional()
    .parse(req.query.month);
  const snapshot = snapshotOf(batch),
    receipt = snapshot.receipts.find((r) => r.month === month);
  const pdf = await rentReceiptPdf(snapshot, month);
  const label = (m: string) => monthLabel(m).replace(/ /g, '_');
  const filename = receipt
    ? `Rent_Receipt_${label(receipt.month)}_${receipt.reference}.pdf`
    : `Rent_Receipts_${label(batch.startDate.slice(0, 7))}_to_${label(batch.endDate.slice(0, 7))}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(pdf);
});
