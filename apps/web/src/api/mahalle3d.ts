import { useQuery } from '@tanstack/react-query';
import { loadMahalle3D, loadNetBorders } from '../lib/mahalle3d';

const STATIC = { staleTime: Infinity, retry: 1 } as const;
export const useMahalle3D = (nb: { districtName: string; name: string } | undefined) => useQuery({
  queryKey: ['mahalle3d', nb?.districtName, nb?.name], queryFn: () => loadMahalle3D(nb!.districtName, nb!.name), enabled: !!nb, gcTime: 5 * 60_000, ...STATIC,
});
export const useNetBorders = () => useQuery({ queryKey: ['net-sinirlar'], queryFn: loadNetBorders, gcTime: Infinity, ...STATIC });
