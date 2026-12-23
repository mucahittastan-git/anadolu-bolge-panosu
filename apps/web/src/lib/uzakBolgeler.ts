import type { Neighborhood } from '@tms/shared';

/** Yalnızca belirli mahallelerine dağıtım yapılan ilçeler. Listede olmayan her mahalle uzak bölge sayılır; burada yer almayan ilçelerin tamamına gidilir. */
export const GIDILEN_MAHALLELER: Record<string, readonly string[]> = {
  Beykoz: ['Anadolu Hisarı', 'Çiğdem', 'Çubuklu', 'Göksu', 'Göztepe', 'İncirköy', 'Kanlıca', 'Kavacık', 'Paşabahçe', 'Rüzgarlıbahçe', 'Soğuksu'],
};

export const isUzak = (n: Pick<Neighborhood, 'districtName' | 'name'>) => {
  const gidilen = GIDILEN_MAHALLELER[n.districtName];
  return !!gidilen && !gidilen.includes(n.name);
};
