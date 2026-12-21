export const shortName = 'World Micro Finance';
export const legalName = 'World Micro Finance Private Limited';
export const customerPageTitle = 'Pay overdue EMI | World Micro Finance';
export const adminPageTitle = 'Admin | World Micro Finance';

export const supportPhone = (import.meta.env.VITE_SUPPORT_PHONE || '').trim();
export const supportEmail = (import.meta.env.VITE_SUPPORT_EMAIL || '').trim();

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
