// Arka plandan (background.js) gelen mesajları dinle
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "show_tooltip") {
    //[cite: 3]
    showTranslationTooltip(request.word, request.translation); //[cite: 3]
  }
});

function showTranslationTooltip(word, translation) {
  //[cite: 3]
  // Varsa eski baloncuğu temizle
  const oldTooltip = document.getElementById("my-extension-tooltip"); //[cite: 3]
  if (oldTooltip) oldTooltip.remove(); //[cite: 3]

  // 1. Yeni bir div (baloncuk) oluştur
  const tooltip = document.createElement("div"); //[cite: 3]
  tooltip.id = "my-extension-tooltip"; //[cite: 3]

  // Gelen çeviriyi tooltip içeriğine yerleştiriyoruz
  tooltip.innerHTML = `
    <div class="tooltip-header">🔍 Translator Stats</div>
    <div class="tooltip-body">
      <div><strong>${word}</strong></div>
      <div style="margin-top: 4px; color: #fa0404; font-weight: bold;">${translation}</div>
    </div>
    <button class="tooltip-close-btn">Close</button>
  `; //[cite: 3]

  // 2. Baloncuğu kullanıcının fareyi bıraktığı (veya metni seçtiği) yere konumlandır
  const selection = window.getSelection(); //[cite: 3]
  if (selection.rangeCount > 0) {
    //[cite: 3]
    const range = selection.getRangeAt(0); //[cite: 3]
    const rect = range.getBoundingClientRect(); //[cite: 3]

    // Sayfa kaydırma (scroll) miktarlarını hesaba katarak mutlak konum hesaplama
    tooltip.style.top = `${rect.bottom + window.scrollY + 10}px`; //[cite: 3]
    tooltip.style.left = `${rect.left + window.scrollX}px`; //[cite: 3]
  }

  // 3. Sayfaya enjekte et
  document.body.appendChild(tooltip); //[cite: 3]

  // Kapatma butonuna basınca silinsin
  tooltip.querySelector(".tooltip-close-btn").addEventListener("click", () => {
    tooltip.remove(); //[cite: 3]
  });
}
