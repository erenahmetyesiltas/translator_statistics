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

function displayView(viewType) {
  const container = document.getElementById("recent-words");
  const titleEl = document.getElementById("section-title");

  if (viewType === "recent") {
    titleEl.textContent = "The Last 5 Translated Words";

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

  titleEl.textContent = `The Top 5 Most Translated Words (${periodNames[viewType]})`;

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

// Sag ustteki durum lambasi: sync acikken yesil, kapaliyken kirmizi yanar
async function updateSyncLed() {
  const led = document.getElementById("sync-led");
  if (!led) return;

  let isOn = false;
  try {
    const settings = await chrome.storage.local.get("syncEnabled");
    // Ayar hic yazilmadiysa senkronizasyon varsayilan olarak aciktir
    const enabled = settings.syncEnabled !== false;

    if (enabled) {
      // chrome.storage.sync gercekten erisilebilir mi diye dogrula
      await chrome.storage.sync.get(null);
      isOn = true;
    }
  } catch (error) {
    console.error("Sync durumu okunamadi:", error);
    isOn = false;
  }

  const wrapper = document.getElementById("sync-status");
  const label = document.getElementById("sync-label");

  led.classList.toggle("on", isOn);
  led.classList.toggle("off", !isOn);

  if (wrapper) {
    wrapper.classList.toggle("on", isOn);
    wrapper.classList.toggle("off", !isOn);
    wrapper.title = isOn ? "Synchronization: ON" : "Synchronization: OFF";
  }

  if (label) {
    label.textContent = isOn ? "Sync On" : "Sync Off";
  }
}

// Etikete tiklaninca Chrome'un senkronizasyon ayarlari sayfasini ac.
// chrome:// adresleri normal link ile acilamaz, chrome.tabs.create gerekir.
function bindSyncLabel() {
  const label = document.getElementById("sync-label");
  if (!label) return;

  label.addEventListener("click", () => {
    chrome.tabs.create({ url: "chrome://settings/syncSetup" }, () => {
      window.close();
    });
  });
}

async function initPopup() {
  bindButtons(); // Butonları her ihtimale karşı baştan dinlemeye al
  bindSyncLabel();
  updateSyncLed();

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

// Ayar baska bir yerden degistirilirse lamba aninda guncellensin
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.syncEnabled) {
    updateSyncLed();
  }
});
