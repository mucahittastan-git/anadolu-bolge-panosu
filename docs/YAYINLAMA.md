# Paneli ücretsiz yayınlama (Render + Neon)

Sonuç: `https://anadolu-tms.onrender.com` gibi bir adres. Yalnızca sizin eklediğiniz kullanıcılar giriş yapabilir.
Maliyet: 0 TL. Ücretsiz Render servisi 15 dakika kullanılmayınca uyur; sonraki ilk açılış yaklaşık 1 dakika sürer.

## 1. Veritabanı: Neon (5 dakika)

1. https://neon.com adresine gidin, **Sign up** ile GitHub hesabınızla üye olun.
2. **Create project** deyin. Ad: `anadolu-tms`, bölge: **AWS Europe Central 1 (Frankfurt)**.
3. Proje açılınca **Connect** düğmesine basın ve bağlantı adresini kopyalayın. Şuna benzer:
   `postgresql://kullanici:sifre@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`
4. Bu adresi kimseyle paylaşmayın; bir sonraki adımda Render'a yapıştıracaksınız.

## 2. Uygulama: Render (5 dakika)

1. https://render.com adresine gidin, GitHub hesabınızla üye olun.
2. Sağ üstten **New → Blueprint** seçin.
3. GitHub erişimi isterse `anadolu-bolge-panosu` reposuna izin verin ve repoyu seçin. **Branch** alanında `v2-react` dalını seçin.
4. Render, repodaki `render.yaml` dosyasını okuyup `anadolu-tms` adlı ücretsiz servisi gösterir. Sizden üç değer ister:
   - `DATABASE_URL`: Neon'dan kopyaladığınız adres
   - `ADMIN_USERNAME`: kendi kullanıcı adınız (örn. `muco`)
   - `ADMIN_PASSWORD`: güçlü bir şifre (en az 8 karakter)
5. **Apply** deyin. İlk kurulum 3–5 dakika sürer; veritabanı tabloları ve mevcut pano otomatik yüklenir.
6. Bitince servis sayfasındaki `https://....onrender.com` adresini açın ve kendi kullanıcı adınızla girin.

## 3. Kişi ekleme

Panelde sol menüden **Kullanıcılar → Kullanıcı ekle**. Her kişiye bir rol verin:

- **Yönetici**: her şeyi yapar, kullanıcı ekler ve siler
- **Düzenleyici**: panoda değişiklik yapar
- **Görüntüleyici**: yalnızca görüntüler

Kullanıcı adı ve şifreyi kişiye siz iletin. Birini çıkarmak için **Aktif** kutusunu kaldırmanız yeterli; açık oturumu hemen kapanır.

## Güncellemeler

`render.yaml` içindeki dala (`branch`) gelen her değişiklik Render'da otomatik yayınlanır.

## Sorun çıkarsa

- Render servis sayfasında **Logs** sekmesine bakın.
- `ADMIN_PASSWORD` yalnızca ilk kurulumda, hiç kullanıcı yokken kullanılır. Sonradan şifre değiştirmek için panelde **Kullanıcılar → Şifre**.
