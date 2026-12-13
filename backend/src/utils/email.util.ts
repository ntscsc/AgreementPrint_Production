/**
 * Email Utility
 * Email normalization and validation
 */

/**
 * Normalize email address
 * - Trims whitespace
 * - Converts to lowercase
 * @param email - Email address to normalize
 * @returns Normalized email address
 */
export const normalizeEmail = (email: string): string => {
  return email.trim().toLowerCase();
};

/**
 * Validate email format
 * Basic email validation
 * @param email - Email address to validate
 * @returns True if email format is valid
 */
export const isValidEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};
