let allRecords = [];

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("TranslatorStatsDB", 2);

    // Veritabanı veya tablo henüz yoksa oluşturulmasını garanti et
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains("translations")) {
        const store = db.createObjectStore("translations", { keyPath: "id" });
        store.createIndex("timestamp", "timestamp", { unique: false });
        store.createIndex("fullDate", "fullDate", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getPeriodStartTime(period) {
  const now = new Date();
  if (period === "daily") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  } else if (period === "weekly") {
    const dayOfWeek = now.getDay() === 0 ? 6 : now.getDay() - 1;
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - dayOfWeek,
    ).getTime();
  } else if (period === "monthly") {
    return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  } else if (period === "yearly") {
    return new Date(now.getFullYear(), 0, 1).getTime();
  }
  return 0;
}

// Sayfanin dilini arayuz diline esitle. text-transform: uppercase kurali
// dile duyarlidir: lang="tr" olmadan "Cevrilen" -> "CEVRILEN" olur, dogrusu
// "CEVRILEN" yerine Turkce'ye ozgu noktali I ile yazilmasidir.
function applyUiLanguage() {
  const uiLang = chrome.i18n.getUILanguage();
  if (uiLang) document.documentElement.lang = uiLang;
}

// Tarayici diline gore metin; ceviri yoksa Ingilizce varsayilan kullanilir.
function getText(key, fallback) {
  return (key && chrome.i18n.getMessage(key)) || fallback;
}

// Kart altindaki bolum basliklarinin i18n anahtarlari
const HEADER_KEYS = {
  daily: "headerDaily",
  weekly: "headerWeekly",
  monthly: "headerMonthly",
  yearly: "headerYearly",
};

function displayView(viewType) {
  const container = document.getElementById("recent-words");
  const titleEl = document.getElementById("section-title");

  if (viewType === "recent") {
    titleEl.textContent = getText(
      "headerRecent",
      "The Last 5 Translated Words",
    );

    if (allRecords.length === 0) {
      container.innerHTML = `<div class="empty-msg">No translation records found yet.</div>`;
      return;
    }

    const sortedByTime = [...allRecords].sort(
      (a, b) => b.timestamp - a.timestamp,
    );
    const last5 = sortedByTime.slice(0, 5);

    container.innerHTML = last5
      .map(
        (item) => `
        <div class="word-item">
          <div class="word-info">
            <span class="orig">${escapeHtml(item.originalWord)}</span>
            <span class="arrow">➔</span>
            <span class="trans">${escapeHtml(item.translatedWord)}</span>
          </div>
          <span class="badge-date">${item.fullDate || ""}</span>
        </div>
      `,
      )
      .join("");
    return;
  }

  const startTime = getPeriodStartTime(viewType);
  const periodNames = {
    daily: "Daily",
    weekly: "Weekly",
    monthly: "Monthly",
    yearly: "Yearly",
  };

  titleEl.textContent = getText(
    HEADER_KEYS[viewType],
    `The Top 5 Most Translated Words (${periodNames[viewType]})`,
  );

  const filtered = allRecords.filter((rec) => rec.timestamp >= startTime);

  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-msg">No translation records found for this period.</div>`;
    return;
  }

  const frequencyMap = {};

  filtered.forEach((rec) => {
    const wordKey = (rec.originalWord || "").trim().toLowerCase();
    if (!wordKey) return;

    if (!frequencyMap[wordKey]) {
      frequencyMap[wordKey] = {
        originalWord: rec.originalWord,
        translatedWord: rec.translatedWord,
        count: 0,
        lastTimestamp: rec.timestamp,
      };
    }
    frequencyMap[wordKey].count += 1;
    if (rec.timestamp > frequencyMap[wordKey].lastTimestamp) {
      frequencyMap[wordKey].translatedWord = rec.translatedWord;
      frequencyMap[wordKey].lastTimestamp = rec.timestamp;
    }
  });

  const top5 = Object.values(frequencyMap)
    .sort((a, b) => b.count - a.count || b.lastTimestamp - a.lastTimestamp)
    .slice(0, 5);

  container.innerHTML = top5
    .map(
      (item) => `
      <div class="word-item">
        <div class="word-info">
          <span class="orig">${escapeHtml(item.originalWord)}</span>
          <span class="arrow">➔</span>
          <span class="trans">${escapeHtml(item.translatedWord)}</span>
        </div>
        <span class="badge-count">${item.count}x</span>
      </div>
    `,
    )
    .join("");
}

function bindButtons() {
  document.querySelectorAll(".stat-card").forEach((card) => {
    card.addEventListener("click", () => {
      document
        .querySelectorAll(".stat-card")
        .forEach((c) => c.classList.remove("active"));
      card.classList.add("active");

      const viewType = card.getAttribute("data-type");
      displayView(viewType);
    });
  });
}

// Ceviri bulunamazsa HTML'deki varsayilan Ingilizce metin oldugu gibi kalir.
function applyMessage(element, key) {
  if (!element) return;
  const text = getText(key, "");
  if (text) element.textContent = text;
}

// Istatistik kartlarinin etiketleri (data-type -> i18n anahtari)
const STAT_LABEL_KEYS = {
  recent: "statRecent",
  daily: "statDaily",
  weekly: "statWeekly",
  monthly: "statMonthly",
  yearly: "statYearly",
};

function localizeStatCards() {
  document.querySelectorAll(".stat-card").forEach((card) => {
    const key = STAT_LABEL_KEYS[card.getAttribute("data-type")];
    if (key) applyMessage(card.querySelector(".stat-title"), key);
  });
}

// Hedef dil ayari. background.js ceviri isteginde ayni anahtari okur.
const TARGET_LANG_KEY = "targetLang";
const DEFAULT_TARGET_LANG = "tr";

// Dil secenekleri paneli: secim aninda kaydedilir ve bundan sonraki
// cevirilerde kullanilir; gecmis kayitlar oldugu gibi kalir.
function bindLanguageSettings() {
  const button = document.getElementById("lang-btn");
  const panel = document.getElementById("lang-panel");
  const select = document.getElementById("lang-select");
  const hint = document.getElementById("lang-hint");
  const label = document.getElementById("lang-label");
  const title = document.getElementById("lang-panel-title");
  if (!button || !panel || !select) return;

  applyMessage(label, "languageSettingsLabel");
  applyMessage(title, "languagePanelTitle");
  applyMessage(hint, "languageHint");

  // Butonun uzerine gelince cikan aciklama
  button.title = getText(
    "languageTooltip",
    "Choose a language which you prefer translated words to it.",
  );
  button.setAttribute("aria-label", button.title);
  const savedText =
    chrome.i18n.getMessage("languageSaved") ||
    "Saved. New translations will use this language.";
  const hintText = hint ? hint.textContent : "";

  chrome.storage.local.get(TARGET_LANG_KEY, (data) => {
    select.value = data[TARGET_LANG_KEY] || DEFAULT_TARGET_LANG;
  });

  const setOpen = (open) => {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) select.focus();
  };

  button.addEventListener("click", (event) => {
    event.stopPropagation();
    setOpen(panel.hidden);
  });

  button.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setOpen(panel.hidden);
    }
  });

  select.addEventListener("change", () => {
    chrome.storage.local.set({ [TARGET_LANG_KEY]: select.value }, () => {
      if (!hint) return;
      hint.textContent = savedText;
      hint.classList.add("saved");
      setTimeout(() => {
        hint.textContent = hintText;
        hint.classList.remove("saved");
      }, 1800);
    });
  });

  // Panel disina tiklayinca veya Esc ile kapansin
  panel.addEventListener("click", (event) => event.stopPropagation());
  document.addEventListener("click", () => {
    if (!panel.hidden) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) setOpen(false);
  });
}

// Sag ustteki "Sync Settings" baglantisi.
// Etiket ve aciklama, Chrome'un arayuz diline gore _locales altindan gelir.
function bindSyncSettings() {
  const wrapper = document.getElementById("sync-status");
  const label = document.getElementById("sync-label");
  if (!wrapper || !label) return;

  applyMessage(label, "syncSettingsLabel");
  const tooltipText = chrome.i18n.getMessage("syncSettingsTooltip");

  wrapper.title =
    tooltipText ||
    "Please, synchronize your account for extension to obtain pure statistics.";
  wrapper.setAttribute("aria-label", wrapper.title);

  label.title =
    tooltipText || "Choose a language which you prefer translated words to it.";
  wrapper.setAttribute("aria-label", label.title);

  const openSyncSettings = () => {
    // chrome:// adresleri normal link ile acilamaz, chrome.tabs.create gerekir
    chrome.tabs.create({ url: "chrome://settings/syncSetup/advanced" }, () => {
      window.close();
    });
  };

  wrapper.addEventListener("click", openSyncSettings);
  wrapper.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openSyncSettings();
    }
  });
}

// Alt bilgideki geri bildirim satiri: Gmail'de yeni ileti penceresi acar.
const FEEDBACK_EMAIL = "eayesiltasdev@gmail.com";

function bindFeedback() {
  const box = document.getElementById("feedback");
  const text = document.getElementById("feedback-text");
  if (!box) return;

  applyMessage(text, "feedbackText");

  const openMail = () => {
    // Konu onden doldurulunca Gmail imleci dogrudan mesaj govdesine koyar;
    // aksi halde imlec To alaninda kalir ve orada Enter satir atlatmaz.
    const subject = getText(
      "feedbackSubject",
      "Translator Statistics - Feedback",
    );
    chrome.tabs.create({
      url:
        "https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=" +
        encodeURIComponent(FEEDBACK_EMAIL) +
        "&su=" +
        encodeURIComponent(subject),
    });
  };

  box.addEventListener("click", openMail);
  box.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openMail();
    }
  });
}

async function initPopup() {
  bindButtons(); // Butonları her ihtimale karşı baştan dinlemeye al
  applyUiLanguage();
  localizeStatCards();
  bindSyncSettings();
  bindLanguageSettings();
  bindFeedback();

  try {
    const db = await openDatabase();
    if (!db.objectStoreNames.contains("translations")) {
      displayView("recent");
      return;
    }

    const tx = db.transaction("translations", "readonly");
    const store = tx.objectStore("translations");
    const request = store.getAll();

    request.onsuccess = () => {
      allRecords = request.result || [];
      displayView("recent");
    };

    request.onerror = (err) => {
      console.error("Veri okuma hatası:", err);
      displayView("recent");
    };
  } catch (error) {
    console.error("Popup DB başlatma hatası:", error);
    const container = document.getElementById("recent-words");
    container.innerHTML = `<div class="empty-msg">Failed to load statistics.</div>`;
  }
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text || "";
  return div.innerHTML;
}

document.addEventListener("DOMContentLoaded", initPopup);
