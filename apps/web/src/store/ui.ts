import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Shift } from '@tms/shared';

interface UiState {
  shift: Shift;
  districtFilter: number | null;
  showEmptyRegions: boolean;
  onlyFilteredRegions: boolean;
  setShift: (s: Shift) => void;
  setDistrictFilter: (d: number | null) => void;
  toggleEmpty: () => void;
  toggleOnlyFiltered: () => void;
}

export const useUi = create<UiState>()(persist((set) => ({
  shift: 'sabah',
  districtFilter: null,
  showEmptyRegions: false,
  onlyFilteredRegions: true,
  setShift: (shift) => set({ shift }),
  setDistrictFilter: (districtFilter) => set({ districtFilter }),
  toggleEmpty: () => set((s) => ({ showEmptyRegions: !s.showEmptyRegions })),
  toggleOnlyFiltered: () => set((s) => ({ onlyFilteredRegions: !s.onlyFilteredRegions })),
}), { name: 'tms-ui' }));
