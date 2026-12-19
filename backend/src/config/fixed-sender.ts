export const FIXED_SENDER = {
  senderName: 'SAI RAM',
  senderAddress: 'NET TIME SYSTEMS\n32/13 FIRST MAIN ROAD\nOPP TO V.V. MART, NEXT TO Apollo Medicals\nNANGANALLUR\nCHENNAI.',
  senderMobile: null,
  senderCity: null,
  senderState: null,
  senderPincode: null,
} as const;

export const hasFixedSender = (order: { senderName: string | null; senderAddress: string | null }) =>
  order.senderName === FIXED_SENDER.senderName && order.senderAddress === FIXED_SENDER.senderAddress;
