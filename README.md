# Translator Statistics

İngilizce bir makale, metin okurken aynı bilmediğim kelimeleri sürekli unutup çevirmekten sıkılınca bu eklentiyi yazdım. Sayfada bir kelimeyi seçip sağ tıklıyorsun, "çevir ve kaydet" diyorsun, çeviri hemen kelimenin altında küçük bir kutuda çıkıyor. Arka planda da her çeviri kaydediliyor, böylece zamanla en çok hangi kelimelere takıldığını görebiliyorsun ve o kelimeleri tekrar çevirmeye bir yerden sonra gerek kalmayabiliyor.

## Sağladığı Fonksiyonlar

- Seçili kelimeyi ya da cümleyi Google Translate üzerinden çevirip sayfanın içinde gösteriyor.
- Her çeviriyi tarihiyle birlikte tarayıcıda saklıyor.
- Eklenti simgesine tıklayınca açılan pencerede:
  - son çevrilen 5 kelime,
  - bugün, bu hafta, bu ay ve bu yıl en çok çevrilen 5 kelime

  listeleniyor. Aynı kelimeyi kaç kere çevirdiğin de yanında yazıyor.

- Hedef dil pencereden değiştirilebiliyor (varsayılan Türkçe). Değiştirince eski kayıtlar olduğu gibi kalıyor, sadece yeni çeviriler etkileniyor.
- Chrome senkronizasyonu açıksa çeviriler aynı hesaptaki diğer bilgisayarlara da aktarılıyor, istatistikler her yerde aynı görünüyor.
- Arayüz 18 dilde var, Chrome hangi dildeyse o açılıyor.

## Kurulum

Henüz Chrome Web Store'da değil, elle yüklemek gerekiyor:

1. Repoyu indir ya da klonla.
2. Chrome'da `chrome://extensions` adresine git.
3. Sağ üstten "Geliştirici modu"nu aç.
4. "Paketlenmemiş öğe yükle" deyip bu klasörü seç.

Eklentiyi yüklemeden önce açık olan sekmelerde çeviri kutusu çıkmazsa sayfayı bir kere yenilemen yeterli.

## Veriler nerede tutuluyor

Herhangi bir sunucu yok. Kayıtlar tarayıcının kendi veritabanında (IndexedDB) duruyor. Senkronizasyon için Chrome'un kendi `storage.sync` alanı kullanılıyor, yani veriler sadece senin Google hesabın üzerinden diğer cihazlarına gidiyor. Çeviri için seçtiğin metin Google Translate'e gönderiliyor, onun dışında bir yere bir şey gitmiyor.

## Dosyalar

- `background.js`: sağ tık menüsü, çeviri isteği, kayıt ve senkronizasyon
- `content.js`, `tooltip.css`: sayfada çıkan çeviri kutusu
- `popup.html`, `popup.js`: istatistik penceresi ve ayarlar
- `_locales/`: arayüz çevirileri

## İletişim

Öneri ya da hata bildirimi için: eayesiltasdev@gmail.com
