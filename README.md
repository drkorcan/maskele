# Maskele — Güvenli Ekran Görüntüsü & PDF Maskeleme (PWA)

Yapay zeka araçlarıyla ekran görüntüsü veya PDF paylaşmadan önce kişisel verileri **hiçbir sunucuya göndermeden**, hem bilgisayarda (Windows/macOS/Linux) hem Android telefonda **%100 çevrimdışı** ve kalıcı olarak maskelemeyi sağlayan kurulumsuz web uygulaması (PWA).

**Canlı Uygulama (HTTPS + Çevrimdışı PWA):** https://drkorcan.github.io/maskele/

---

## 🔒 Güvenlik Garantisi

- **Dosyalarınız cihazdan çıkmaz:** Seçtiğiniz veya yapıştırdığınız PDF/görseller hiçbir sunucuya yüklenmez (`POST`/`PUT` yok). Tüm işlem tarayıcının belleğinde (RAM) yapılır ve sekme kapatıldığında silinir.
- **Sıfır dış bağlantı (No CDN):** `pdf.js`, `pdf.worker.js` ve `jsPDF` kütüphaneleri yerel `vendor/` klasöründedir. `Content-Security-Policy` (`connect-src 'self'`) harici ağ isteklerini engeller.
- **Kalıcı PDF maskeleme:** PDF çıktısı oluşturulurken sayfalar görsele dönüştürülür (rasterize edilir), maskeler piksellere basılır ve **alttaki metin katmanı tamamen yok edilir**.
- **EXIF/metadata temizliği:** Görseller canvas üzerinden yeniden kodlandığı için konum, cihaz ve tarih bilgileri otomatik silinir.
- **Kendi gözünüzle doğrulayın:** Tarayıcıda `F12` → **Network** sekmesini açıp bir belge maskelediğinizde dışarıya hiçbir dosya gitmediğini görebilirsiniz. Ekstra hassas belgeler için uygulamayı **Uçak Modu'nda** (internet kapalıyken) kullanabilirsiniz.

---

## ✨ Özellikler

- **Manuel maskeleme:** Varsayılan **beyaz** (siyah / beyaz / gri seçilebilir) opak kutu çizimi + isteğe bağlı etiket (`[GİZLİ]`, `[TC]`, `[TELEFON]`, `[E-POSTA]`, `[IBAN]`, `[KART]`, `[İSİM]` veya özel metin).
- **Hızlı maske düzenleme çubuğu:** Ekrandaki herhangi bir maskeye dokunduğunuzda/tıkladığınızda alt çubuğun üstünde açılır; tek dokunuşla **renk değiştirme**, küçük **Etiket ▴** seçici, **Sayfalar ▴** (tümü veya `1-3, 5` aralığı), **Tümünden Sil** ve **Sil**.
- **`Düzenle` modu:** Seçili maskenin etrafında çıkan **8 boyutlandırma tutamacı** (köşeler + kenarlar) ile en/boy ayarlama ve sürükleyerek taşıma.
- **Otomatik kişisel veri tarama (dijital PDF'ler):**
  - `TC Kimlik No` (`[TC]`, 10. ve 11. hane doğrulamalı)
  - `TR IBAN` (`[IBAN]`, MOD-97 doğrulamalı)
  - `Kredi / Banka Kartı` (`[KART]`, Luhn doğrulamalı)
  - `TR Cep Telefonu` (`[TELEFON]`)
  - `E-posta` (`[E-POSTA]`)
- **Çoklu sayfa PDF yönetimi:**
  - Küçük sayfa önizlemeleri ve hangi sayfaların dışa aktarılacağını seçme.
  - **Tüm Sayfalara / Aralığa Uygula:** Seçili maskeyi diğer tüm sayfalarda veya belirli sayfa aralığında (`1-3, 5`) aynı oransal konuma kopyalama.
  - **Tüm Sayfalardan Sil:** Gruplanmış maskeyi bütün sayfalardan tek tıkla kaldırma.
  - **Geri Al / Yinele:** `Ctrl+Z` / `Ctrl+Y` (toplu uygulamalar, silmeler ve taşımalar tek adımda geri alınır).
- **Hem masaüstü hem mobil uyumlu:**
  - Tek satır kompakt üst araç çubuğu ve **`Aç ▾`** açılır menüsü (`Fotoğraf / Galeri` & `PDF Seç`).
  - Laptopta `Ctrl+V` ile ekran görüntüsü yapıştırma, sürükle-bırak ve **touchpad pinch-zoom / `Ctrl` + tekerlek**.
  - Mobilde **iki parmakla pinch-zoom & kaydırma** (`Maskele` ve `Düzenle` modlarında).
  - Karanlık / aydınlık tema desteği ve `network-first` Service Worker.
- **Esnek dışa aktarma:**
  - **Güvenli PDF** (metin katmansız raster PDF)
  - **PNG / JPG** (EXIF temizlenmiş)
  - **Kopyala** (Panoya görsel kopyalama — HTTPS veya `localhost` gerekir)
  - **Paylaş** (Android Web Share API — doğrudan Gemini/ChatGPT/WhatsApp'a gönderim, HTTPS gerekir)

---

## 📁 Proje Yapısı

```text
maskeleme/
├── index.html          # Arayüz ve sıkı CSP kuralları
├── styles.css          # Karanlık/aydınlık tema ve mobil/masaüstü yerleşim
├── app.js              # Canvas motoru, pinch-zoom, çoklu sayfa ve undo/redo
├── pii-detector.js     # Çevrimdışı PDF regex + checksum tarayıcısı
├── exporter.js         # Güvenli PDF, PNG/JPG, pano ve Web Share dışa aktarıcı
├── manifest.json       # PWA uygulama bilgileri
├── sw.js               # Çevrimdışı Service Worker önbellekleme
├── icons/              # PWA ikonları (SVG + 192/512 PNG)
└── vendor/             # Yerel kütüphaneler (pdf.min.js, pdf.worker.min.js, jspdf.umd.min.js)
```

---

## 🚀 Kurulum Seçenekleri

### 1. GitHub Pages (Önerilen — Kurulumsuz & HTTPS Hazır)
Uygulama doğrudan https://drkorcan.github.io/maskele/ adresinde yayındadır. Kendi kopyanızı yayınlamak isterseniz:
1. Depoyu fork edin veya kendi GitHub deponuza gönderin (`main` dalı).
2. **Settings → Pages → Build and deployment** altında **Source: `Deploy from a branch`**, **Branch: `main` / `/ (root)`** seçip kaydedin.
3. Hiçbir derleme (build) adımı yoktur; HTTPS, **Paylaş**, **Kopyala** ve **çevrimdışı PWA kurulumu** otomatik çalışır.

---

### 2. Hızlı Yerel Kullanım (Laptop)
Klasör içinde yerel bir HTTP sunucusu başlatın:

```powershell
python -m http.server 8080
```

Tarayıcıda `http://localhost:8080` adresini açın.

---

## 📱 Android'de Kullanım ve Çevrimdışı Kurulum

1. Uygulamanın **HTTPS** adresini Android Chrome'da açın.
2. Sağ üstteki **⋮ → Ana ekrana ekle** seçeneğine dokunun.
3. İlk açılışta tüm yerel dosyalar cihazınıza önbelleklenir; sonrasında **sunucu kapalıyken veya uçak modundayken bile** uygulama gibi açılır.

---

## 🧭 Kısayollar ve İpuçları

| Platform | İşlem | Nasıl yapılır? |
|---|---|---|
| **Laptop** | Ekran görüntüsü yapıştır | `Ctrl + V` |
| **Laptop** | Zoom | Touchpad pinch-zoom, `Ctrl` + fare tekerleği veya `− / % / +` |
| **Laptop** | Geri al / Yinele | `Ctrl + Z` / `Ctrl + Y` |
| **Laptop** | Seçili maskeyi sil | `Delete` veya `Backspace` |
| **Mobil** | Maske çiz | **Maskele** modunda tek parmakla sürükle |
| **Mobil** | Taşı / en-boy ayarla | **Düzenle** modunda tutamaçlardan veya içinden sürükle |
| **Mobil** | Zoom & kaydır | İki parmakla pinch-zoom (her modda) veya **`− / % / +`** |
| **PDF** | Tekrarlayan veri kapat | Maskeyi seç → **Sayfalar ▴** → **Tüm Sayfalara** veya `1-3, 5` |
| **PDF** | Tekrarlayan maskeyi sil | Gruptaki maskeyi seç → **Tümünden Sil** |

> **Önemli hatırlatma:** Otomatik tarama yalnızca dijital PDF'lerdeki **TC, IBAN, kart no, cep telefonu ve e-posta** verilerini yakalar. Ekran görüntülerindeki ve taranmış PDF'lerdeki verilerle **isim-soyisim, adres, plaka, sabit telefon** gibi bilgileri mutlaka gözle kontrol edip elle kapatın.

---

## 🔄 Güncelleme

Kodda değişiklik yaptıktan sonra `sw.js` dosyasındaki `CACHE_NAME` sürümünü artırın (ör. `maskele-pwa-v13` → `maskele-pwa-v14`) ve değişiklikleri GitHub'daki `main` dalına gönderin. Service Worker `network-first` çalıştığı için çevrimiçi kullanımda yeni sürüm otomatik alınır.
