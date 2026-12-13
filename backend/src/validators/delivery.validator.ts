import { z } from 'zod';
import { isValidMobileNumber, normalizeMobileNumber } from '../utils/mobile.util';

const name = z.string().trim().min(2).max(200);
const address = z.string().trim().min(5).max(500);
const city = z.string().trim().min(2).max(100);
const pincode = z
  .string()
  .trim()
  .transform((value) => value.normalize('NFKC').replace(/\s/g, ''))
  .pipe(z.string().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian PIN code'));
const mobile = z
  .string()
  .trim()
  .max(20)
  .regex(/^\+?[0-9][0-9 ()-]*$/, 'Enter a valid Indian mobile number')
  .refine(isValidMobileNumber, 'Enter a valid Indian mobile number')
  .transform(normalizeMobileNumber);

// Delivery remains independent of the customer contact address.
export const checkoutDeliverySchema = z.object({
  recipientName: name,
  recipientMobile: mobile,
  deliveryAddress: address,
  deliveryCity: city,
  deliveryState: city,
  deliveryPincode: pincode,
  deliveryRegion: z.enum(['CHENNAI', 'OTHER_DISTRICT'], {
    errorMap: () => ({ message: 'Select Chennai or Other District for the delivery address' }),
  }),
});
export const senderDetailsSchema = z.object({
  senderName: name,
  senderMobile: mobile,
  senderAddress: address,
  senderCity: city,
  senderState: city,
  senderPincode: pincode,
});
export const deliveryDetailsSchema = checkoutDeliverySchema.extend({
  senderName: name.optional(),
  senderMobile: mobile.optional(),
  senderAddress: address.optional(),
  senderCity: city.optional(),
  senderState: city.optional(),
  senderPincode: pincode.optional(),
  deliveryAddressSource: z.enum(['OWNER', 'TENANT', 'PROPERTY', 'OTHER']).optional(),
  deliveryConfirmed: z
    .literal(true, {
      errorMap: () => ({ message: 'Review and confirm the delivery details' }),
    })
    .optional(),
});
export type DeliveryInput = z.infer<typeof deliveryDetailsSchema>;
