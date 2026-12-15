# Anadolu Yakası Bölge Dağılım Panosu

12 Anadolu Yakası ilçesi (Beykoz, Üsküdar, Kadıköy, Ümraniye, Ataşehir, Çekmeköy, Sancaktepe, Sultanbeyli, Maltepe, Kartal, Pendik, Tuzla) için kurye bölge planlama paneli. Toplam 299 mahalle.

## Özellikler
- **Genel bakış**: ilçe kapsama ve taşımacı yük göstergeleri, uyarılar
- **Dağıtım panosu**: bölge sütunları, Sabah/Akşam vardiyası, sürükle bırak taşımacı kartları, ilçe filtresi
- **Taşımacılar**: ad, plaka, telefon, renk, bölge düzenleme
- **Harita**: ilçe ve mahalle sınırları, ana yollar, su; ilçeye tıklayınca Sabah/Akşam ekibi
- **İlçeler, Mahalleler, Caddeler, Sokaklar**: aranabilir ve filtrelenebilir listeler
- **Komşu mahalleler**: ilçeler arası ortak sınırı olan 161 mahalle çifti
- CSV dışa aktarma, geri al

## Çalıştırma
Sayfa `data/` klasöründen `fetch` ile veri okuduğu için bir yerel sunucu gerekir:

```bash
python3 -m http.server 8000
# http://localhost:8000
```

GitHub Pages ile de yayınlanabilir (Settings > Pages > main branch).

Pano durumu tarayıcının localStorage'ında saklanır. İlk açılışta `data/pano_durumu.json` (mevcut bölge ve ekip dağılımı) yüklenir.

## Klasörler
- `index.html` — tek sayfalık uygulama (Leaflet, SortableJS)
- `data/` — uygulamanın kullandığı veri (mahalleler, sınırlar, yollar, komşuluk, pano durumu)
- `veri/` — CSV çıktılar (mahalleler, sokaklar, komşu mahalleler)
- `scripts/` — veriyi Overture Maps'ten üreten Python scriptleri
- `docs/` — mahalle listesi ve komşu mahalle özetleri

## Veri kaynağı
Overture Maps (release 2026-11-18.0): `divisions/division_area` (mahalle/ilçe), `transportation/segment` (yollar), `base/water` (su). Mahalle sayıları İçişleri Bakanlığı envanteri ile doğrulandı.
