import { ExternalLink } from 'lucide-react';
import { googleLink, yandexLink } from '../lib/streetPhotos';

/** Bir noktanın sokak görüntüsünü Google ve Yandex Haritalar'da yeni sekmede açar; anahtar gerekmez */
export function StreetLinks({ lat, lon }: { lat: number; lon: number }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {([['Google Haritalar', googleLink(lat, lon), '#1a73e8'], ['Yandex Haritalar', yandexLink(lat, lon), '#e0301e']] as const).map(([label, href, color]) => (
        <a key={label} href={href} target="_blank" rel="noreferrer" title={`Sokak görüntüsünü ${label}'da yeni sekmede aç`} className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-2 text-[13px] font-semibold hover:bg-canvas" style={{ color }}>
          {label}<ExternalLink size={14} aria-hidden />
        </a>
      ))}
    </div>
  );
}
