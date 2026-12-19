const $ = id => document.getElementById(id);
const marketLabels = {
  "binary-options": "BINARIAS",
  "turbo-options": "TURBO",
  "blitz-options": "BLITZ"
};
let allAssets = [];

function setStatus(message) {
  const status = $("status");
  if (status) status.textContent = message;
}

function isOtc(asset) {
  return /(?:\\bOTC\\b|\\(OTC\\)|-OTC)$/i.test(String(asset?.name || ""));
}

function renderAssetOptions() {
  const select = $("asset");
  if (!select) return;
  const query = ($("asset-search")?.value || "").trim().toLocaleLowerCase("es");
  const session = $("asset-session")?.value || "all";
  const current = select.value;
  const matches = allAssets
    .filter(asset => {
      const otc = isOtc(asset);
      const sessionMatch = session === "all" || (session === "otc" && otc) || (session === "normal" && !otc);
      return sessionMatch && String(asset.name).toLocaleLowerCase("es").includes(query);
    })
    .sort((a, b) => Number(b.is_open !== false) - Number(a.is_open !== false) || String(a.name).localeCompare(String(b.name)));

  select.innerHTML = "";
  if (!matches.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = query ? "No hay coincidencias" : "No hay activos para este filtro";
    select.append(option);
    return;
  }

  for (const asset of matches) {
    const option = document.createElement("option");
    option.value = asset.name;
    option.textContent = String(asset.name) + (asset.is_open === false ? " · CERRADO" : " · ABIERTO");
    option.disabled = asset.is_open === false;
    select.append(option);
  }

  const preferred = matches.find(asset => asset.name === current && asset.is_open !== false)
    || matches.find(asset => asset.is_open !== false);
  if (preferred) select.value = preferred.name;
  else select.selectedIndex = 0;
}

async function loadAssets() {
  const market = $("market")?.value;
  const select = $("asset");
  if (!market || !select) return;
  select.innerHTML = '<option value="">Consultando IQ Option…</option>';
  setStatus("Consultando los activos de " + marketLabels[market] + "…");

  try {
    const response = await fetch("/api/assets?market=" + encodeURIComponent(market), { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "No se pudieron consultar los mercados.");
    allAssets = (payload.assets || []).filter(asset => asset && typeof asset.name === "string");
    renderAssetOptions();

    const open = allAssets.filter(asset => asset.is_open !== false).length;
    const otc = allAssets.filter(isOtc).length;
    setStatus(allAssets.length + " activos informados por IQ Option · " + open + " abiertos · " + otc + " OTC · " + marketLabels[market] + ".");
    if (!allAssets.length) setStatus("IQ Option no informó activos disponibles para " + marketLabels[market] + ".");
  } catch (error) {
    allAssets = [];
    select.innerHTML = '<option value="">Mercado no disponible</option>';
    setStatus(error.message || "No se pudieron cargar los activos.");
  }
}

$("market")?.addEventListener("change", () => {
  $("asset-search").value = "";
  $("trend-value").textContent = "—";
  $("trend-tag").textContent = "CARGANDO ACTIVOS";
  $("trend-detail").textContent = "Esperando los activos del mercado seleccionado.";
  loadAssets();
});
$("asset-search")?.addEventListener("input", renderAssetOptions);
$("asset-session")?.addEventListener("change", renderAssetOptions);

loadAssets();
