/**
 * Mobile number utility functions
 * Handles Indian mobile number normalization and validation
 */

/**
 * Normalize Indian mobile number to E.164 format (+91XXXXXXXXXX)
 */
export const normalizeMobileNumber = (mobile: string): string => {
  // Remove all non-digit characters
  let cleaned = mobile.replace(/\D/g, '');

  // Remove leading country code if present
  if (cleaned.startsWith('91') && cleaned.length === 12) {
    cleaned = cleaned.substring(2);
  }

  // Validate 10-digit Indian mobile
  if (cleaned.length !== 10 || !cleaned.match(/^[6-9]\d{9}$/)) {
    throw new Error('Invalid Indian mobile number format');
  }

  // Return E.164 format
  return `+91${cleaned}`;
};

/**
 * Validate Indian mobile number format
 */
export const isValidMobileNumber = (mobile: string): boolean => {
  try {
    normalizeMobileNumber(mobile);
    return true;
  } catch {
    return false;
  }
};

/**
 * Format mobile number for display (masks middle digits)
 */
export const maskMobileNumber = (mobile: string): string => {
  try {
    const normalized = normalizeMobileNumber(mobile);
    const digits = normalized.replace('+91', '');
    return `+91${digits.substring(0, 2)}****${digits.substring(8)}`;
  } catch {
    return mobile;
  }
};
