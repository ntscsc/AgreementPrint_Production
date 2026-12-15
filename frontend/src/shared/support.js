import { business } from "../legal/business.js";
export const CUSTOMER_SUPPORT_EMAIL = business.supportEmail;
export const CUSTOMER_SUPPORT_HREF = `mailto:${CUSTOMER_SUPPORT_EMAIL}?subject=${encodeURIComponent("Agreement Print - Customer Support")}`;
