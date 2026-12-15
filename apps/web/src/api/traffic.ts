import { useQuery } from '@tanstack/react-query';
import type { FeatureCollection, Geometry } from 'geojson';
import { useGeo } from './hooks';
import { fetchCameras, fetchDistrictTraffic, fetchIndex, segmentDistricts } from '../lib/traffic';

type DistrictFC = FeatureCollection<Geometry, { id: number }>;
const REFRESH = 60_000;

/** İBB resmî indeksi: İstanbul / Anadolu / Avrupa */
export const useTrafficIndex = () => useQuery({
  queryKey: ['trafik', 'indeks'], queryFn: fetchIndex, refetchInterval: REFRESH, staleTime: 30_000, retry: 1,
});

/** İlçe bazlı anlık yoğunluk (yol parçası hızlarından) */
export function useDistrictTraffic() {
  const geo = useGeo<DistrictFC>('districts');
  const segs = useQuery({
    queryKey: ['trafik', 'segmentIlce'], queryFn: () => segmentDistricts(geo.data!), enabled: !!geo.data,
    staleTime: Infinity, gcTime: Infinity, retry: 1,
  });
  const data = useQuery({
    queryKey: ['trafik', 'ilce'], queryFn: () => fetchDistrictTraffic(segs.data!), enabled: !!segs.data,
    refetchInterval: REFRESH, staleTime: 30_000, retry: 1,
  });
  return { ...data, isLoading: geo.isLoading || segs.isLoading || data.isLoading, error: segs.error ?? data.error };
}

export function useCameras() {
  const geo = useGeo<DistrictFC>('districts');
  return useQuery({
    queryKey: ['trafik', 'kameralar'], queryFn: () => fetchCameras(geo.data!), enabled: !!geo.data,
    staleTime: 30 * 60_000, retry: 1,
  });
}
