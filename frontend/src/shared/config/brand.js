export const shortName = 'World Micro Finance';
export const legalName = 'World Micro Finance Private Limited';
export const customerPageTitle = 'Pay overdue EMI | World Micro Finance';
export const adminPageTitle = 'Admin | World Micro Finance';

export const supportPhone = (import.meta.env.VITE_SUPPORT_PHONE || '').trim();
export const supportEmail = (import.meta.env.VITE_SUPPORT_EMAIL || '').trim();
export const companyGstin = (import.meta.env.VITE_COMPANY_GSTIN || '19AAECW3350J1Z3').trim();

export function supportLine() {
  const parts = [];
  if (supportPhone) {
    parts.push(supportPhone);
  }
  if (supportEmail) {
    parts.push(supportEmail);
  }
  return parts.join(' · ');
}
