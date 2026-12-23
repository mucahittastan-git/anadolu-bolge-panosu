import type { Neighborhood } from '@tms/shared';

/** Dağıtım yapılmayan uzak mahalleler: ilçe adı → haritadaki mahalle adları */
export const UZAK_BOLGELER: Record<string, readonly string[]> = {
  Beykoz: [
    'Acarlar', 'Akbaba', 'Anadolu Kavağı', 'Anadolufeneri', 'Baklacı', 'Bozhane', 'Cumhuriyetköy', 'Çamlıbahçe', 'Çavuşbaşı Çiftlik', 'Çengeldere',
    'Dereseki', 'Elmalı', 'Fatih', 'Göllü', 'Görele', 'Gümüşsuyu', 'İshaklı', 'Kaynarca', 'Kılıçlı', 'Mahmutşevketpaşa', 'Merkez', 'Ortaçeşme',
    'Öğümce', 'Örnekköy', 'Paşamandıra', 'Polonezköy', 'Riva', 'Tokatköy', 'Yalıköy', 'Yavuz Selim', 'Zerzavatçı',
  ],
};

export const isUzak = (n: Pick<Neighborhood, 'districtName' | 'name'>) => UZAK_BOLGELER[n.districtName]?.includes(n.name) ?? false;
