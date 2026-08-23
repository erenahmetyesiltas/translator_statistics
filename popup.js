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

// Sag ustteki "Sync Settings" baglantisi.
// Etiket ve aciklama, Chrome'un arayuz diline gore _locales altindan gelir.
function bindSyncSettings() {
  const wrapper = document.getElementById("sync-status");
  const label = document.getElementById("sync-label");
  if (!wrapper || !label) return;

  // getMessage cevirisi bulamazsa bos string doner; o zaman HTML'deki
  // varsayilan Ingilizce metinler oldugu gibi kalir.
  const labelText = chrome.i18n.getMessage("syncSettingsLabel");
  const tooltipText = chrome.i18n.getMessage("syncSettingsTooltip");

  if (labelText) label.textContent = labelText;
  wrapper.title =
    tooltipText ||
    "Please, synchronize your account for extension to obtain pure statistics.";
  wrapper.setAttribute("aria-label", wrapper.title);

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

async function initPopup() {
  bindButtons(); // Butonları her ihtimale karşı baştan dinlemeye al
  bindSyncSettings();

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
