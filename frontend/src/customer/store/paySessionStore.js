import { create } from 'zustand';

export const usePaySessionStore = create((set) => ({
  loanNumber: null,
  setLoanNumber: (loanNumber) => set({ loanNumber }),
  clearLoanNumber: () => set({ loanNumber: null })
}));
