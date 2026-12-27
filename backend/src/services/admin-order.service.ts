import { paidOrderWhere } from './paid-order';
/**
 * Admin order management & agreement preview (Objective 22).
 */

import { OrderStatus, Prisma } from '@prisma/client';
import { hasFixedSender } from '../config/fixed-sender';
import prisma from '../config/database';
import { NotFoundError } from '../utils/AppError';
import { previewDocx, rasterizePdf } from '../../renderer/render-docx.cjs';
import { agreementLifecycle } from './agreement-lifecycle.service';
import { agreementDocumentService } from './agreement-document.service';
import { documentService, toPublicDocument } from './document.service';
import { publicPaymentSelect } from './payment.service';
import { COMMISSION_STATUS_LABELS } from './commission.service';
import { adminCustomerSelect } from './admin-customer.service';

export interface AdminOrderFilter {
  status?: OrderStatus;
  search?: string;
  brokerId?: string;
  customerId?: string;
  from?: Date;
  to?: Date;
  skip: number;
  take: number;
}

export class AdminOrderService {
  async list(filter: AdminOrderFilter) {
    const where: Prisma.OrderWhereInput = {
      ...paidOrderWhere,
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.brokerId ? { brokerId: filter.brokerId } : {}),
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.from || filter.to ? { createdAt: { gte: filter.from, lte: filter.to } } : {}),
      ...(filter.search
        ? {
            OR: [
              { orderNumber: { contains: filter.search, mode: 'insensitive' } },
              { referralCode: { contains: filter.search, mode: 'insensitive' } },
              { agreement: { referenceNumber: { contains: filter.search, mode: 'insensitive' } } },
              { agreement: { agreementType: { name: { contains: filter.search, mode: 'insensitive' } } } },
              { customer: { fullName: { contains: filter.search, mode: 'insensitive' } } },
              { customer: { mobile: { contains: filter.search } } },
              { customer: { email: { contains: filter.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: filter.skip,
        take: filter.take,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          totalAmount: true,
          currency: true,
          referralCode: true,
          createdAt: true,
          paidAt: true,
          customer: { select: { id: true, fullName: true, mobile: true } },
          agreement: {
            select: {
              id: true,
              referenceNumber: true,
              agreementType: { select: { code: true, name: true } },
            },
          },
          broker: { select: { id: true, name: true, agentCode: true } },
        },
      }),
      prisma.order.count({ where }),
    ]);
    return { items, total };
  }

  async get(orderId: string) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        customer: { select: adminCustomerSelect },
        agreement: {
          select: {
            id: true,
            referenceNumber: true,
            status: true,
            submittedAt: true,
            customizedDetails: {
              select: {
                description: true,
                contactMobile: true,
                contactEmail: true,
                quotationAmount: true,
                quotationNotes: true,
                quotationVersion: true,
              },
            },
            agreementType: { select: { code: true, name: true } },
          },
        },
        broker: { select: { id: true, name: true, agentCode: true, mobile: true, isActive: true } },
        payments: { select: publicPaymentSelect, orderBy: { createdAt: 'desc' } },
        commission: true,
        statusHistory: {
          orderBy: { createdAt: 'asc' },
          include: { admin: { select: { id: true, fullName: true, email: true } } },
        },
      },
    });
    if (!order) throw new NotFoundError('Order not found');
    const documents = await prisma.document.findMany({
      where: {
        OR: [{ orderId }, { agreementId: order.agreementId }],
        status: { in: ['ACTIVE', 'ARCHIVED'] },
      },
      orderBy: { createdAt: 'desc' },
    });
    const { agreementWordPlan, ...publicOrder } = order;
    return {
      ...publicOrder,
      hasFixedSender: hasFixedSender(order),
      agreementWordEligible: !!agreementWordPlan && !!order.paidAt && order.status !== 'CANCELLED' &&
        order.payments.some((payment) => payment.status === 'COMPLETED'),
      commission: order.commission
        ? { ...order.commission, statusLabel: COMMISSION_STATUS_LABELS[order.commission.status] }
        : null,
      documents: documents.map(toPublicDocument),
    };
  }

  private async agreementForOrder(orderId: string) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { agreementId: true },
    });
    if (!order) throw new NotFoundError('Order not found');
    return agreementLifecycle.loadAny(order.agreementId);
  }

  async agreementPreview(orderId: string) {
    const order = await this.get(orderId);
    const word = order.documents.find((doc) =>
      doc.documentType === 'GENERATED_AGREEMENT_WORD' && doc.orderId === orderId && doc.status === 'ACTIVE',
    );
    const pdf = order.documents.find((doc) =>
      doc.documentType === 'GENERATED_AGREEMENT' && doc.status === 'ACTIVE',
    );
    const source = word && order.agreementWordEligible ? word : pdf;
    if (source) {
      const document = await documentService.getForAdmin(source.id);
      const bytes = await documentService.readPreviewSource(document);
      return {
        mode: 'CLIENT_TEMPLATE' as const,
        pages: source === word ? await previewDocx(bytes) : await rasterizePdf(bytes),
      };
    }
    if (order.agreementWordEligible) return { mode: 'WORD_PENDING' as const };
    return agreementDocumentService.preview(await this.agreementForOrder(orderId));
  }

  async agreementPdf(orderId: string, adminId: string) {
    return agreementDocumentService.generatePdf(await this.agreementForOrder(orderId), {
      type: 'ADMIN',
      id: adminId,
    });
  }
}

export const adminOrderService = new AdminOrderService();
