import { create } from 'zustand';
import * as authService from '../services/authService.js';

export const useAuthStore = create((set, get) => ({
  user: null,
  role: null,
  loading: true,
  initialized: false,
  mustChangePassword: false,

  setSession({ user, mustChangePassword }) {
    set({
      user,
      role: user?.role || null,
      mustChangePassword: Boolean(mustChangePassword),
      loading: false,
      initialized: true
    });
  },

  clearAuth() {
    set({
      user: null,
      role: null,
      mustChangePassword: false,
      loading: false,
      initialized: true
    });
  },

  async fetchMe() {
    if (get().initialized && !get().loading) {
      return;
    }
    set({ loading: true });
    try {
      const data = await authService.getMe();
      set({
        user: data.user,
        role: data.user?.role || null,
        mustChangePassword: Boolean(data.mustChangePassword),
        loading: false,
        initialized: true
      });
    } catch {
      set({
        user: null,
        role: null,
        mustChangePassword: false,
        loading: false,
        initialized: true
      });
    }
  },

  async logout() {
    try {
      await authService.logout();
    } finally {
      get().clearAuth();
    }
  }
}));
