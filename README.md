# Anadolu TMS · Bölge dağılım paneli

İstanbul Anadolu Yakası'ndaki 12 ilçe ve 299 mahalle için kurye bölge planlama paneli. Bölgeler, Sabah/Akşam ekipleri, sürükle bırak taşımacı kartları, mahalle atamaları, harita ve coğrafi listeler.

## Altyapı

| Katman | Teknoloji | Neden |
|---|---|---|
| Arayüz | React 19, TypeScript, Vite | Bileşen tabanlı, hızlı geliştirme, tip güvenliği |
| Stil | Tailwind CSS 4 | HepsiJET renkleri (#ff6000, #562898) tema değişkeni olarak |
| Sunucu durumu | TanStack Query | Önbellek, iyimser güncelleme, otomatik tazeleme |
| Sürükle bırak | dnd-kit | Erişilebilir (klavye desteği), kartlar ve mahalleler için |
| Harita | MapLibre GL | Vektör harita, harici harita servisine ihtiyaç duymaz |
| API | Fastify 5, TypeScript, Zod | Hızlı, şema doğrulamalı REST API |
| Veritabanı | PostgreSQL 16, Drizzle ORM | İlişkisel model, transaction'lı atamalar |
| Canlı güncelleme | Server-Sent Events | Bir dispeçerin yaptığı değişiklik diğer ekranlara anında düşer |
| Dağıtım | Docker Compose (Postgres + API + Nginx) | Tek komutla kurulum |

## Tarayıcıdan kullanma (ücretsiz yayın)

Kurulum gerektirmeden, yalnızca seçtiğiniz kişilerin girebileceği şekilde yayınlamak için: [docs/YAYINLAMA.md](docs/YAYINLAMA.md) (Render + Neon, ücretsiz).

## Giriş ve roller

Tüm sayfalar ve API oturum ister. Roller: **Yönetici** (kullanıcı yönetimi dahil her şey), **Düzenleyici** (panoda değişiklik), **Görüntüleyici** (salt okunur). İlk yönetici `ADMIN_USERNAME` / `ADMIN_PASSWORD` ortam değişkenlerinden, hiç kullanıcı yokken oluşturulur. Şifreler scrypt ile saklanır, oturumlar 30 gün geçerli httpOnly çerezdir. Komut satırından kullanıcı eklemek için: `pnpm --filter @tms/api user:add <kullanici> <sifre> [admin|editor|viewer]`.

## Hızlı başlangıç (Docker)

```bash
docker compose up -d --build
# http://localhost:8080  ·  kullanıcı: admin  ·  şifre: degistir-beni
```

Şifreyi değiştirmek için `ADMIN_PASSWORD=... docker compose up -d` ile başlatın ya da panelden değiştirin.

İlk açılışta veritabanı kurulur ve mevcut pano (13 bölge, 21 sabah + 20 akşam taşımacı) yüklenir.

## Geliştirme

Gerekenler: Node 22, pnpm 10, PostgreSQL 16.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env      # DATABASE_URL'i ayarlayın
pnpm db:seed                                 # tabloları kurar ve veriyi yükler (--reset ile baştan)
pnpm dev                                     # API :3001, arayüz :5173
```

Testler: `pnpm test` (API testleri `TEST_DATABASE_URL` veritabanını sıfırlar). Tip kontrolü: `pnpm typecheck`.

## Klasörler

```
apps/
  api/            Fastify API
    migrations/   SQL şema dosyaları (sırayla uygulanır)
    seed/         Başlangıç verisi: ilçe/mahalle sınırları, yollar, komşuluk, başlangıç panosu
    src/routes/   reference (coğrafya), board (bölge, taşımacı, atama), export (CSV)
    test/         Uçtan uca API testleri
  web/            React arayüzü
    src/pages/    Genel bakış, Pano, Taşımacılar, Harita, İlçeler, Mahalleler, Caddeler, Sokaklar, Komşuluk, Etkinlik
packages/shared/  Ortak tipler ve istek şemaları (API ve arayüz birlikte kullanır)
scripts/          Coğrafi veriyi Overture Maps'ten üreten Python scriptleri
veri/, docs/      CSV çıktılar ve mahalle listeleri
legacy/           İlk tek dosyalık sürüm (arşiv)
```

## Veri modeli

- `districts`, `neighborhoods`, `roads`, `neighborhood_adjacency`, `map_layers`: coğrafi referans verisi
- `regions`: dağıtım bölgeleri (pano sütunları)
- `carriers`: taşımacılar (ad, plaka, telefon, renk)
- `assignments`: taşımacının bir vardiyadaki bölgesi ve sırası. Bir taşımacı her vardiyada en fazla bir bölgede olur.
- `assignment_neighborhoods`: mahalle sahipliği. Bir mahalle her vardiyada en fazla bir taşımacıya aittir (veritabanı kısıtı).
- `activity_log`: yapılan her değişikliğin kaydı

## API özeti

| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/api/board` | Bölgeler, taşımacılar, görevler ve mahalle atamaları |
| POST/PATCH/DELETE | `/api/regions[/:id]` | Bölge ekle, düzenle, sil (dolu bölge silinemez) |
| POST/PATCH/DELETE | `/api/carriers[/:id]` | Taşımacı ekle, düzenle, sil |
| POST | `/api/assignments` | Taşımacıyı bir vardiyada bölgeye ekle |
| PATCH | `/api/assignments/:id` | Kartı başka bölgeye ya da sıraya taşı |
| POST | `/api/neighborhoods/assign` | Mahalleleri bir göreve ata ya da atamayı kaldır |
| GET | `/api/districts`, `/api/neighborhoods[/:id]`, `/api/roads`, `/api/adjacency` | Coğrafi listeler |
| GET | `/api/geo/districts`, `/api/geo/neighborhoods`, `/api/geo/layers/:name` | Harita katmanları (GeoJSON) |
| GET | `/api/export.csv?shift=sabah` | Excel uyumlu atama listesi |
| GET | `/api/events` | Canlı değişiklik akışı (SSE) |

## Veri kaynağı

Overture Maps (release 2026-11-18.0): `divisions/division_area` (mahalle ve ilçe sınırları), `transportation/segment` (yollar), `base/water` (su). Mahalle sayıları İçişleri Bakanlığı envanteri ile doğrulandı: Beykoz 45, Üsküdar 33, Kadıköy 21, Ümraniye 37, Ataşehir 17, Çekmeköy 21, Sancaktepe 19, Sultanbeyli 15, Maltepe 18, Kartal 20, Pendik 36, Tuzla 17.

### Harita zemini

`/harita`, harici servise bağlı olmayan kendi zeminini kullanır: `scripts/build_zemin.py` Overture verisinden tek bir `apps/web/src/data/zemin.pmtiles` dosyası (kara, yeşil alan, su, sokaklar, raylı hatlar, binalar, önemli yerler) ve mahalle başına yer sayılarını (`yer_ozet.json`) üretir. Dosyayı sunan sunucunun HTTP Range isteklerini desteklemesi gerekir. Seçim adreste durur: `/harita?m=<mahalle>` ya da `?d=<ilçe>`. Mor-mavi çizgiler Panoramax'taki açık lisanslı sokak fotoğraflarının geçtiği yollardır; bu katman internetten gelir.

### 3D sanal görünüm ve net sınırlar

`scripts/build_3d.py`, Overture `buildings`, `transportation`, `base` ve `divisions` verisinden mahalle başına bir dosya (`apps/web/src/data/mahalle3d/`) ve ortak kenarları çakışan sınırları (`net_sinirlar.json`) üretir. Bina yerleri gerçektir; kaynakta kat sayısı olmayan binaların yüksekliği çevredeki bilinen binalardan tahmin edilir. Arazi düz kabul edilir.

Gerçek sokak fotoğrafları Mapillary (ücretsiz anahtar) ve Panoramax (anahtarsız) üzerinden, Google Street View ise yalnızca Google'ın gömülü görüntüleyicisiyle açılır. Anahtarlar ekrandan girilir ya da derlemede `VITE_MAPILLARY_TOKEN` ve `VITE_GOOGLE_MAPS_KEY` ile verilir; ikisi de tarayıcıda görünür, alan adıyla kısıtlanmalıdır.

## Sıradaki adımlar

- PostGIS ile sınır komşuluğunun ve mesafelerin veritabanında hesaplanması
- Günlük sipariş/teslimat verisiyle taşımacı yükünün gerçek hacme göre hesaplanması
