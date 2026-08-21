const general_id = "translatorStats";

// 1. Veritabanını Açma veya Oluşturma Fonksiyonu
function openDatabase() {
  return new Promise((resolve, reject) => {
    // "TranslatorStatsDB" adında bir veritabanı oluşturuyoruz (Versiyon: 1)
    const request = indexedDB.open("TranslatorStatsDB", 1);

    request.onerror = (event) => {
      console.error("Veritabanı açılırken hata oluştu:", event.target.error);
      reject(event.target.error);
    };

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      // Eğer 'translations' adında bir tablo (object store) yoksa oluşturuyoruz
      // id alanını otomatik artan (autoIncrement) yapıyoruz
      if (!db.objectStoreNames.contains("translations")) {
        const store = db.createObjectStore("translations", {
          keyPath: "id",
          autoIncrement: true,
        });
        // İleride tarihlere göre hızlı arama yapabilmek için indeks ekleyebiliriz
        store.createIndex("date", "translationDate", { unique: false });
      }
    };

    request.onsuccess = (event) => {
      resolve(event.target.result);
    };
  });
}

// 2. Çeviri Verisini Veritabanına Kaydetme Fonksiyonu
async function saveTranslationToDB(word, translation) {
  const db = await openDatabase();

  const now = new Date();
  const day = now.getDate();
  const month = now.getMonth() + 1; // Ocak 0'dan başlar, o yüzden +1
  const year = now.getFullYear();

  const record = {
    originalWord: word,
    translatedWord: translation,
    day: day,
    month: month,
    year: year,
    fullDate: now.toISOString().split("T")[0], // YYYY-MM-DD formatı (isteğe bağlı kolaylık)
    timestamp: now.getTime(),
  };

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(["translations"], "readwrite");
    const store = transaction.objectStore("translations");
    const request = store.add(record);

    request.onsuccess = () => {
      console.log(
        "Kelime başarıyla IndexedDB'ye kaydedildi:",
        record.originalWord,
      );
      resolve(true);
    };

    request.onerror = (event) => {
      console.error("Kayıt sırasında hata:", event.target.error);
      reject(event.target.error);
    };
  });
}

// Sağ tık menüsü oluşturma
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: general_id,
    title: "translate '%s' and save",
    contexts: ["selection"],
  });
});

// 3. Kullanıcı menüye tıkladığında çalışacak olay
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === general_id && info.selectionText) {
    const selectedWord = info.selectionText.trim();

    try {
      // Google Çeviri'nin ücretsiz endpoints üzerinden isteği atıyoruz (sl: auto, tl: tr)
      //// bu API'yi değiştirebiliriz.
      // Alternatif Ücretsiz API'ler: İleride Google istek sınırına takılma ihtimaline karşı MyMemory Translation API ([https://api.mymemory.translated.net/get?q=word&langpair=en](https://api.mymemory.translated.net/get?q=word&langpair=en)|tr) veya kendi sunucunuza kurabileceğiniz açık kaynaklı LibreTranslate gibi alternatifleri de tamamen ücretsiz olarak tercih edebilirsiniz.
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=tr&dt=t&q=${encodeURIComponent(selectedWord)}`;
      const response = await fetch(url);
      const data = await response.json();
      const translatedText = data[0].map((item) => item[0]).join("");

      // İstek başarılı olunca veriyi yerel veritabanına kaydediyoruz
      await saveTranslationToDB(selectedWord, translatedText);

      // Çeviri sonucunu content.js'e güvenli şekilde gönder
      if (tab?.id) {
        chrome.tabs
          .sendMessage(tab.id, {
            action: "show_tooltip",
            word: selectedWord,
            translation: translatedText,
          })
          .catch((err) => {
            // İlgili sekmede content.js aktif değilse veya dinleyici yoksa hatayı sessizce yakala
            console.warn(
              "Content script dinleyicisi bulunamadı (Sayfayı yenilemeniz gerekebilir):",
              err.message,
            );
          });
      }
    } catch (error) {
      console.error("Çeviri veya veritabanı kayıt hatası:", error);
    }
  }
});
