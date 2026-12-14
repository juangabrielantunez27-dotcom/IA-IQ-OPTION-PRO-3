const APP_URL = "https://ia-iq-option-pro-3.vercel.app/";
const statusEl = document.getElementById("status");
async function sendToActiveTab(type) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https:\/\/(?:[^/]+\.)?iqoption\.com\//i.test(tab.url || "")) {
    statusEl.textContent = "No encuentro una pestaña de IQ Option. Abrí IQ Option y volvé a intentarlo.";
    return;
  }
  try {
    await chrome.tabs.sendMessage(tab.id, { type });
    statusEl.textContent = type === "IA_PANEL_SHOW" ? "Panel abierto en IQ Option." : "Panel ocultado.";
  } catch {
    statusEl.textContent = "Actualizá la pestaña de IQ Option y probá de nuevo.";
  }
}
document.getElementById("show").addEventListener("click", () => sendToActiveTab("IA_PANEL_SHOW"));
document.getElementById("hide").addEventListener("click", () => sendToActiveTab("IA_PANEL_HIDE"));\ndocument.getElementById("scanner").addEventListener("click", () => sendToActiveTab("IA_SCANNER_START"));
document.getElementById("open").addEventListener("click", () => chrome.tabs.create({ url: APP_URL }));