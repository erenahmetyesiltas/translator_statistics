chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "show_tooltip") {
    showTranslationTooltip(request.word, request.translation);
  }
});

function showTranslationTooltip(word, translation) {
  const oldTooltip = document.getElementById("my-extension-tooltip");
  if (oldTooltip) oldTooltip.remove();

  const tooltip = document.createElement("div");
  tooltip.id = "my-extension-tooltip";

  tooltip.innerHTML = `
    <div class="tooltip-header">🔍 Translator Statistics</div>
    <div class="tooltip-body">
      <div><strong>${word}</strong></div>
      <div style="margin-top: 4px; color: #800000; font-weight: bold;">${translation}</div>
    </div>
    <button class="tooltip-close-btn">Close</button>
  `;

  const selection = window.getSelection();
  if (selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    tooltip.style.top = `${rect.bottom + window.scrollY + 10}px`;
    tooltip.style.left = `${rect.left + window.scrollX}px`;
  }

  document.body.appendChild(tooltip);

  tooltip.querySelector(".tooltip-close-btn").addEventListener("click", () => {
    tooltip.remove();
  });
}
