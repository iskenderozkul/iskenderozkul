# AGENTS.md — `g:\githubreadme` Çalışma Klasörü Rehberi

> Bu dosya, bu klasöre gelen bir sonraki yapay zeka modelinin veya geliştiricinin projenin amacını, dosya yapısını, otomasyon akışını ve kritik kurallarını saniyeler içinde anlayabilmesi için hazırlanmıştır.

---

## 1. Bu Çalışma Klasörü Ne İşe Yarar?

Bu klasör, **`github.com/iskenderozkul` profil giriş sayfasını** (`iskenderozkul/iskenderozkul` özel profil reposu) yönetir.

GitHub profil ana sayfası varsayılan olarak yalnızca **6 sabitlenmiş (pinned) repoyu** gösterir. Bu proje:
- `iskenderozkul` hesabındaki **tüm mevcut ve gelecekte açılacak public repoları** otomatik olarak çeker,
- Her repo için 16:9 tanıtım görseli (`assets/previews/<repo>.png` veya `.svg`) üretir/saklar,
- Her kartın altında doğrudan **canlı demo / 3B simülasyon / APK indirme** ve **repo** butonları bulunan `README.md` sayfasını oluşturur,
- GitHub Actions ile yeni açılan repoları günlük olarak otomatik tespit edip profil sayfasına ekler.

---

## 2. Klasör ve Dosya Yapısı

| Yol | Açıklama |
| :--- | :--- |
| `README.md` | **Otomatik üretilir.** `github.com/iskenderozkul` ana sayfasında görünen vitrin dosyası. **Elle düzenlemeyin.** |
| `AGENTS.md` | Bu rehber dosyası (yapay zeka modelleri ve geliştiriciler için proje bağlamı). |
| `config/projects.json` | Kürasyon yapılandırması: kullanıcı adı, hariç tutulan repolar (`iskenderozkul`), kart sırası (`order`), Türkçe başlıklar/özetler, özel demo/APK linkleri ve kart temaları. |
| `scripts/generate-readme.mjs` | GitHub API'den tüm repoları çeker, yeni repoların demo/Pages/APK linklerini otomatik algılar, eksik önizleme görsellerini üretir ve `README.md` dosyasını baştan yazar. |
| `scripts/capture-previews.mjs` | Headless Chromium/Edge (`msedge.exe` / `google-chrome`) kullanarak canlı web demolarının 1200×675 PNG ekran görüntüsünü alır veya web arayüzü olmayan (örn. Android APK) projeler için koyu temalı özel PNG/SVG kartlar üretir. |
| `assets/previews/` | Her repo için 16:9 boyutunda (1200×675) önizleme görselleri. |
| `.github/workflows/update-readme.yml` | Her gün UTC 04:00'te ve manuel tetiklemede (`workflow_dispatch`) `node scripts/generate-readme.mjs --capture` çalıştırıp değişiklik varsa otomatik commit & push yapan GitHub Actions iş akışı. |

---

## 3. Sık Kullanılan Komutlar

Projede sıfır harici `npm` bağımlılığı vardır (sadece **Node.js 22+** ve varsa Edge/Chrome kullanır).

```powershell
# Sadece README.md'yi mevcut görselleri koruyarak yeniden üret (yeni repo varsa otomatik ekler):
node scripts/generate-readme.mjs

# Eksik önizleme görsellerini (yeni repolar için) yakala ve README.md'yi güncelle:
node scripts/generate-readme.mjs --capture

# Tüm önizleme görsellerini baştan yeniden yakala/üret ve README.md'yi güncelle:
node scripts/generate-readme.mjs --capture-all
```

---

## 4. Yeni Bir Repo Eklendiğinde Ne Olur?

1. **Tam Otomatik Akış:** `iskenderozkul` hesabına yeni bir public repo eklendiğinde, `.github/workflows/update-readme.yml` günlük cron çalışmasında (veya GitHub Actions'tan "Run workflow" ile manuel tetiklendiğinde) repoyu otomatik algılar.
2. **Akıllı Link Algılama (`detectDemoInfo`):**
   - Repo `homepage` alanı doluysa orayı demo/simülasyon linki yapar.
   - `has_pages: true` ise `https://iskenderozkul.github.io/<repo>/` adresini kontrol eder; gerçek bir web uygulaması/simülasyon ise canlı demo olarak bağlar ve ekran görüntüsünü alır. Eğer Jekyll README sayfası ise `dist/*.apk` veya GitHub Release varlığını kontrol eder.
   - Hiçbiri yoksa doğrudan repo sayfasına yönlendirir.
3. **Kürasyon İsterseniz:** Yeni repoya özel Türkçe başlık, kısa özet, sıralama veya özel kart teması vermek için `config/projects.json` dosyasına ekleme yapıp `node scripts/generate-readme.mjs --capture` çalıştırın.

---

## 5. Kritik Kurallar ve Bilinen Tuzaklar

1. **`README.md` Elle Düzenlenmemeli:** Değişiklikler her zaman `config/projects.json` veya `scripts/generate-readme.mjs` üzerinde yapılmalı, ardından script çalıştırılarak `README.md` üretilmelidir.
2. **Özel Profil Reposu Şartı:** `README.md`'nin `github.com/iskenderozkul` profil sayfasında görünmesi için GitHub'da **`iskenderozkul/iskenderozkul`** adında ve **Public** görünürlükte bir repo bulunmalıdır.
3. **Git Kimlik Ayarı (Yerel vs Global):** Bu bilgisayardaki global git config farklı bir GitHub hesabına ayarlı olabilir. Bu klasör içindeki yerel git kimliği (`git config user.name` / `user.email`) `iskenderozkul` için yapılandırılmıştır; **global git config'e dokunmayın.**
4. **`neurovision` Tuzağı:** `neurovision` reposunun GitHub Pages adresi (`https://iskenderozkul.github.io/neurovision/`) canlı bir simülasyon değil, Jekyll ile oluşturulmuş dokümantasyon sayfasıdır. Ana aksiyonu APK indirme linkidir (`dist/NeuroVision-latest.apk`); dokümantasyon ikincil buton olarak tutulur.
5. **3B / WebGL Ekran Görüntüsü Kontrolü:** `--capture` veya `--capture-all` çalıştırdıktan sonra `assets/previews/*.png` dosyalarını mutlaka görsel olarak inceleyin. Headless tarayıcıda WebGL sahnesi boş çıkarsa `config/projects.json` içinde `"useFallbackImage": true` ve `"fallbackImageUrl"` kullanılabilir.
6. **Python Yok / Node.js Kullan:** Bu ortamda `python` komutu kurulu olmayan PyManager stub'ına düşebilir; tüm otomasyon scriptleri saf Node.js ESM (`.mjs`) olarak yazılmıştır.
