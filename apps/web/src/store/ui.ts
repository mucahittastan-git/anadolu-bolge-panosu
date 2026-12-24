import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Shift } from '@tms/shared';

interface UiState {
  shift: Shift;
  districtFilter: number | null;
  showEmptyRegions: boolean;
  onlyFilteredRegions: boolean;
  /** Dağıtım panosunun görünümü */
  boardView: 'harita' | 'kartlar';
  setShift: (s: Shift) => void;
  setDistrictFilter: (d: number | null) => void;
  setBoardView: (v: 'harita' | 'kartlar') => void;
  toggleEmpty: () => void;
  toggleOnlyFiltered: () => void;
}

export const useUi = create<UiState>()(persist((set) => ({
  shift: 'sabah',
  districtFilter: null,
  showEmptyRegions: false,
  onlyFilteredRegions: true,
  boardView: 'harita',
  setShift: (shift) => set({ shift }),
  setDistrictFilter: (districtFilter) => set({ districtFilter }),
  setBoardView: (boardView) => set({ boardView }),
  toggleEmpty: () => set((s) => ({ showEmptyRegions: !s.showEmptyRegions })),
  toggleOnlyFiltered: () => set((s) => ({ onlyFilteredRegions: !s.onlyFilteredRegions })),
}), { name: 'tms-ui' }));
