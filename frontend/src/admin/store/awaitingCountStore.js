import { create } from 'zustand';
import * as emiService from '../services/emiService.js';

export const useAwaitingCountStore = create((set) => ({
  count: 0,

  async refreshCount() {
    try {
      const data = await emiService.listAwaitingUpdate({ limit: 1 });
      set({ count: Number(data?.total || 0) });
    } catch {
      // ignore background count errors
    }
  },

  resetCount() {
    set({ count: 0 });
  }
}));
