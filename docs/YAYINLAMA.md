# Kontak'ı ücretsiz yayınlama (Render + Neon)

Sonuç: `https://kontak-panel.onrender.com` gibi bir adres. Pano yönetici hesabıyla, taşımacı ekranı (`/kurye`) kişiye özel bağlantıyla açılır; telefondan girilen KM, fotoğrafı ve konumuyla KM takibi sayfasına düşer.

Maliyet: 0 TL. Hesap açarken kredi kartı istenirse eklemeyin; kart eklenmezse ücret çıkmaz, sınır aşılırsa servis ay sonuna kadar durur.

## 1. Veritabanı: Neon (5 dakika)

1. https://neon.com adresine gidin, **Sign up** ile GitHub hesabınızla üye olun.
2. **Create project** deyin. Ad: `kontak`, bölge: **AWS Europe Central 1 (Frankfurt)**.
3. Proje açılınca **Connect** düğmesine basın ve bağlantı adresini kopyalayın. Şuna benzer:
   `postgresql://kullanici:sifre@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`
4. Bu adres veritabanının anahtarıdır. Sohbete, WhatsApp'a ya da GitHub'a yazmayın; yalnızca bir sonraki adımda Render'a yapıştırın.

## 2. Uygulama: Render (5 dakika)

1. https://render.com adresine gidin, GitHub hesabınızla üye olun.
2. Sağ üstten **New → Blueprint** seçin.
3. GitHub erişimi isterse `anadolu-bolge-panosu` reposuna izin verin ve repoyu seçin. **Branch** alanında `v2-react` dalını seçin.
4. Render, repodaki `render.yaml` dosyasını okuyup `kontak-panel` adlı ücretsiz servisi gösterir. Sizden üç değer ister:
   - `DATABASE_URL`: Neon'dan kopyaladığınız adres
   - `ADMIN_USERNAME`: kendi kullanıcı adınız (örn. `muco`)
   - `ADMIN_PASSWORD`: güçlü bir şifre (en az 8 karakter)
5. **Apply** deyin. İlk kurulum birkaç dakika sürer; tablolar ve mevcut pano otomatik yüklenir.
6. Bitince servis sayfasındaki `https://....onrender.com` adresini açın ve kendi kullanıcı adınızla girin.

## 3. Sunucuyu iş saatlerinde uyanık tutma (3 dakika)

Ücretsiz sunucu 15 dakika kullanılmazsa uyur, yeniden açılması bir dakika kadar sürer ve **uyurken hatırlatma göndermez**.

1. https://cron-job.org adresinde ücretsiz hesap açın.
2. **Create cronjob** deyin. URL: `https://SERVIS-ADRESINIZ/api/health`
3. Saat dilimini **Europe/Istanbul** yapın. Her 10 dakikada bir, 06:00 ile 02:00 arasında çalışsın.

Gece kapalı kalması bilinçlidir: Render ücretsiz planda ayda 750 saat verir, bu ayarla yaklaşık 620 saat kullanılır. Aynı Render hesabında ikinci bir ücretsiz servis açmayın; saatler ortaktır.

## 4. Taşımacılara giriş verme

1. **KM takibi → Taşımacı girişleri** penceresini açın.
2. Her kişinin yanındaki **WhatsApp** düğmesine dokunun; kişiye özel bağlantı hazır mesajla açılır. Bağlantı 7 gün içinde açılmalıdır.
3. Taşımacı bağlantıya bir kez dokunur, telefonu onu hatırlar. Sonra **Ana ekrana ekle** der. iPhone'da hatırlatma yalnızca ana ekrana eklenmiş uygulamada çalışır.
4. Aynı pencerenin altından hatırlatma saatlerini kendi vardiyalarınıza göre ayarlayın.

Telefonu kaybolan, ayrılan ya da bağlantısı başkasına giden taşımacıda **Girişi kapat** deyin; bütün oturumları ve bağlantıları hemen geçersiz olur. Yeniden girmesi için yeni bağlantı gönderin.

## 5. Panoya kişi ekleme

**Kullanıcılar → Kullanıcı ekle**. Her kişiye bir rol verin:

- **Yönetici**: her şeyi yapar, kullanıcı ekler, taşımacılara giriş bağlantısı gönderir
- **Düzenleyici**: panoda değişiklik yapar, KM kayıtlarını onaylar
- **Görüntüleyici**: yalnızca görüntüler

Birini çıkarmak için **Aktif** kutusunu kaldırmanız yeterli; açık oturumu hemen kapanır.

## Neler saklanır

- Gösterge fotoğrafı 30 gün, konum 90 gün, KM kaydı 10 yıl sonra sunucudan silinir. Süreler `packages/shared/src/km.ts` içindeki `SAKLAMA` değerlerinden gelir; aydınlatma metni de aynı sayıları yazar.
- Taşımacının aydınlatmayı okuduğu ve konum rızasını verdiği ya da geri aldığı anlar `carrier_consents` tablosunda durur.

## KVKK

1. **KM takibi → Taşımacı girişleri** penceresinde firma unvanını ve başvuru iletişimini girin. Girilene kadar uygulama konum istemez.
2. Sunucu ve veritabanı Almanya'dadır, yani kişisel veri yurt dışına aktarılır. Sürekli aktarım açık rızayla yapılamaz: Render ve Neon ile Kurumun standart sözleşmesi gerekir ve imzadan sonra 5 iş günü içinde Kuruma bildirilir. Bu adım yazılımla çözülmez.
3. Metni bir hukukçu görmedi. Dağıtmadan önce gösterin.

- Ücretsiz planda yedek sınırlıdır; ay sonunda KM listesini **Excel'e aktar** ile indirip saklayın.

## Güncellemeler

`render.yaml` içindeki dala (`branch`) gelen her değişiklik Render'da otomatik yayınlanır.

## Sorun çıkarsa

- Render servis sayfasında **Logs** sekmesine bakın.
- `ADMIN_PASSWORD` yalnızca ilk kurulumda, hiç kullanıcı yokken kullanılır. Sonradan şifre değiştirmek için panelde **Kullanıcılar → Şifre**.
