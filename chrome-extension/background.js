chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "IA_CAPTURE_VISIBLE_TAB") return;
  const windowId = sender.tab?.windowId;
  if (typeof windowId !== "number") { sendResponse({ok:false,error:"No se encontró la ventana de IQ Option."}); return; }
  chrome.tabs.captureVisibleTab(windowId,{format:"png"}).then(dataUrl=>sendResponse({ok:true,dataUrl})).catch(error=>sendResponse({ok:false,error:error.message||"No se pudo capturar la pestaña."}));
  return true;
});
