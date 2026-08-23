const general_id = "translatorStats";
const SYNC_KEY = "sync_delta_queue";
const MAX_QUEUE_LIMIT = 60; // 100 KB kota sınırını aşmamak için tampon boyutu
const TARGET_LANG_KEY = "targetLang";
const DEFAULT_TARGET_LANG = "tr";

// Popup'taki dil seçeneklerinden kaydedilen hedef dil.
// Değiştirildiğinde sadece bundan sonraki çeviriler etkilenir.
async function getTargetLanguage() {
  try {
    const data = await chrome.storage.local.get(TARGET_LANG_KEY);
    return data[TARGET_LANG_KEY] || DEFAULT_TARGET_LANG;
  } catch (error) {
    console.error("Hedef dil okunamadı:", error);
    return DEFAULT_TARGET_LANG;
  }
}

// Senkronizasyon aç/kapa bayrağı. Popup'taki durum lambası da bu değeri okur.
async function isSyncEnabled() {
  try {
    const settings = await chrome.storage.local.get("syncEnabled");
    // Ayar hiç yazılmadıysa senkronizasyon varsayılan olarak açıktır
    return settings.syncEnabled !== false;
  } catch (error) {
    console.error("Sync ayarı okunamadı:", error);
    return false;
  }
}

// 1. IndexedDB Başlatma (UUID keyPath destekli)
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("TranslatorStatsDB", 2);

    request.onerror = (event) => {
      console.error("Veritabanı açılırken hata oluştu:", event.target.error);
      reject(event.target.error);
    };

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (db.objectStoreNames.contains("translations")) {
        db.deleteObjectStore("translations");
      }
      const store = db.createObjectStore("translations", { keyPath: "id" });
      store.createIndex("timestamp", "timestamp", { unique: false });
      store.createIndex("fullDate", "fullDate", { unique: false });
    };

    request.onsuccess = (event) => {
      resolve(event.target.result);
    };
  });
}

// 2. IndexedDB Kayıt / Güncelleme (Upsert)
async function upsertRecordToDB(record) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(["translations"], "readwrite");
    const store = transaction.objectStore("translations");

    const getReq = store.get(record.id);
    getReq.onsuccess = () => {
      const existing = getReq.result;
      if (!existing || existing.timestamp <= record.timestamp) {
        store.put(record);
      }
    };

    transaction.oncomplete = () => resolve(true);
    transaction.onerror = (event) => reject(event.target.error);
  });
}

// 3. sync Kuyruğuna Küçük Delta Paketi Atma
async function pushToSyncQueue(deltaItem) {
  if (!(await isSyncEnabled())) return;

  try {
    const data = await chrome.storage.sync.get(SYNC_KEY);
    let queue = data[SYNC_KEY] || [];

    const index = queue.findIndex((item) => item.i === deltaItem.i);
    if (index !== -1) {
      queue[index] = deltaItem;
    } else {
      queue.push(deltaItem);
    }

    if (queue.length > MAX_QUEUE_LIMIT) {
      queue = queue.slice(-MAX_QUEUE_LIMIT);
    }

    await chrome.storage.sync.set({ [SYNC_KEY]: queue });
  } catch (error) {
    console.error("Sync kuyruğuna yazma hatası:", error);
  }
}

// 4. Uzak Cihazdan Gelen Kuyruğu Yerel IndexedDB'ye Aktarma
async function processIncomingSync(queue) {
  if (!Array.isArray(queue) || queue.length === 0) return;
  if (!(await isSyncEnabled())) return;

  for (const item of queue) {
    const recordDate = new Date(item.ts);
    const record = {
      id: item.i,
      originalWord: item.w,
      translatedWord: item.t,
      day: recordDate.getDate(),
      month: recordDate.getMonth() + 1,
      year: recordDate.getFullYear(),
      fullDate: recordDate.toISOString().split("T")[0],
      timestamp: item.ts,
    };
    await upsertRecordToDB(record);
  }
}

// 5. Yeni Çeviriyi Yerelde Oluşturup Senkronizasyonu Başlatma
async function saveTranslationWithSync(word, translation) {
  const now = new Date();
  const recordId = crypto.randomUUID();

  const record = {
    id: recordId,
    originalWord: word,
    translatedWord: translation,
    day: now.getDate(),
    month: now.getMonth() + 1,
    year: now.getFullYear(),
    fullDate: now.toISOString().split("T")[0],
    timestamp: now.getTime(),
  };

  // A. Önce bu bilgisayarın IndexedDB'sine kaydet
  await upsertRecordToDB(record);

  // B. Diğer bilgisayarlar için delta paketini kuyruğa at
  await pushToSyncQueue({
    i: record.id,
    w: record.originalWord,
    t: record.translatedWord,
    ts: record.timestamp,
  });
}

// Context Menu Oluşturma
chrome.runtime.onInstalled.addListener(async () => {
  // Once temizle: aksi halde reload sonrasi "duplicate id" hatasi olusabilir
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: general_id,
    // Baslik tarayici diline gore _locales altindan gelir; %s secili metindir
    title:
      chrome.i18n.getMessage("contextMenuTitle") || "translate '%s' and save",
    contexts: ["selection"],
  });

  // Bayrağı ilk kurulumda açık olarak yaz ki durum lambası net bir değer okusun
  const settings = await chrome.storage.local.get([
    "syncEnabled",
    TARGET_LANG_KEY,
  ]);
  if (typeof settings.syncEnabled !== "boolean") {
    await chrome.storage.local.set({ syncEnabled: true });
  }
  if (!settings[TARGET_LANG_KEY]) {
    await chrome.storage.local.set({ [TARGET_LANG_KEY]: DEFAULT_TARGET_LANG });
  }
});

// Sağ Tık Çeviri Akışı
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === general_id && info.selectionText) {
    const selectedWord = info.selectionText.trim();

    try {
      const targetLang = await getTargetLanguage();
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(selectedWord)}`;
      const response = await fetch(url);
      const data = await response.json();
      const translatedText = data[0].map((item) => item[0]).join("");

      await saveTranslationWithSync(selectedWord, translatedText);

      if (tab?.id) {
        chrome.tabs
          .sendMessage(tab.id, {
            action: "show_tooltip",
            word: selectedWord,
            translation: translatedText,
          })
          .catch((err) => {
            console.warn("Tooltip dinleyicisi bulunamadı:", err.message);
          });
      }
    } catch (error) {
      console.error("Çeviri veya senkronizasyon hatası:", error);
    }
  }
});

// 6. Diğer Bilgisayardan Veri Geldiğinde Tetiklenen Listener
chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName === "sync" && changes[SYNC_KEY]) {
    const newQueue = changes[SYNC_KEY].newValue;
    await processIncomingSync(newQueue);
  }
});
