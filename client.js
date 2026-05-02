/**
 * RigCom v8.0 — client.js
 * Frontend WebSocket controller · Button handlers · Real-time UI updates
 * φ = 1.6180339887498948482
 */

// ═══════════════════════════════════════════════════════════════
// WEBSOCKET CONNECTION
// ═══════════════════════════════════════════════════════════════

let ws = null;
let wsConnected = false;
let pendingRequests = {};
let requestIdCounter = 1;

function initWebSocket() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = window.location.host;
  const wsUrl = `${protocol}//${host}`;

  try {
    ws = new WebSocket(wsUrl);
    
    ws.onopen = () => {
      console.log("[WS] Conectado al servidor");
      wsConnected = true;
      updatePillStatus("CONNECTED");
      showToast("✓ Conexión establecida", "ok");
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleServerMessage(data);
      } catch (e) {
        console.error("[WS] Error al parsear JSON:", e, event.data);
      }
    };

    ws.onerror = (error) => {
      console.error("[WS] Error:", error);
      wsConnected = false;
      updatePillStatus("ERROR");
      showToast("✗ Error de conexión", "err");
    };

    ws.onclose = () => {
      console.log("[WS] Desconectado");
      wsConnected = false;
      updatePillStatus("DISCONNECTED");
      // Reintentar conexión cada 3 segundos
      setTimeout(initWebSocket, 3000);
    };
  } catch (e) {
    console.error("[WS] No se pudo inicializar WebSocket:", e);
    setTimeout(initWebSocket, 3000);
  }
}

function updatePillStatus(status) {
  const pill = document.getElementById("pill");
  const pillTxt = document.getElementById("pill-txt");
  
  pill.classList.remove("live");
  
  if (status === "CONNECTED") {
    pill.classList.add("live");
    pillTxt.textContent = "VIVO";
  } else if (status === "ERROR") {
    pillTxt.textContent = "ERROR";
  } else {
    pillTxt.textContent = "···";
  }
}

function sendMessage(data) {
  if (!wsConnected || !ws) {
    showToast("✗ No conectado al servidor", "err");
    return null;
  }
  
  const requestId = requestIdCounter++;
  data.id = requestId;
  
  try {
    ws.send(JSON.stringify(data));
    return requestId;
  } catch (e) {
    console.error("[WS] Error al enviar:", e);
    showToast("✗ Error al enviar comando", "err");
    return null;
  }
}

function handleServerMessage(data) {
  const { ev, id, error, version, phi, schumann } = data;

  // Si es respuesta a un request, notificar al callback
  if (id && pendingRequests[id]) {
    const callback = pendingRequests[id];
    delete pendingRequests[id];
    callback(data);
  }

  // Eventos generales del servidor
  switch (ev) {
    case "ready":
      console.log(`[SERVER] Ready - v${version} | φ=${phi} | Schumann=${schumann}Hz`);
      updateServerInfo(version, phi, schumann);
      break;

    case "build_start":
      onBuildStart();
      break;

    case "build_phase":
      onBuildPhase(data.phase, data.file, data.current, data.total);
      break;

    case "build_done":
      onBuildDone(data.success, data.errors, data.warnings, data.time_ms);
      break;

    case "log_line":
      appendLog(data.text, data.kind);
      break;

    case "error":
      appendLog(`[ERROR] ${data.message}`, "err");
      showToast(`✗ ${data.message}`, "err");
      break;

    case "toml_loaded":
      onTomlLoaded(data.content);
      break;

    case "toml_saved":
      showToast("✓ Configuración guardada", "ok");
      break;

    case "symbols_ready":
      onSymbolsReady(data.symbols);
      break;

    case "status":
      onStatusUpdate(data);
      break;

    default:
      console.log("[SERVER] Evento desconocido:", data);
  }
}

// ═══════════════════════════════════════════════════════════════
// BUTTON HANDLERS
// ═══════════════════════════════════════════════════════════════

function runBuild() {
  if (!wsConnected) {
    showToast("✗ No conectado", "err");
    return;
  }
  
  const fab = document.getElementById("fab");
  fab.classList.add("building");
  fab.disabled = true;
  
  sendMessage({ cmd: "build" });
}

function saveToml() {
  const editor = document.getElementById("toml-editor");
  const content = editor.value;

  if (!content.trim()) {
    showToast("✗ El archivo TOML está vacío", "err");
    return;
  }

  sendMessage({
    cmd: "save_toml",
    content: content
  });
}

function reloadToml() {
  sendMessage({ cmd: "load_toml" });
}

function reqStatus() {
  sendMessage({ cmd: "status" });
}

function stopServer() {
  if (confirm("¿Detener el servidor?")) {
    sendMessage({ cmd: "stop_server" });
    setTimeout(() => location.reload(), 1000);
  }
}

function runCheck() {
  sendMessage({ cmd: "check" });
}

function clearLog() {
  const logbox = document.getElementById("logbox");
  logbox.innerHTML = '<div class="empty"><div class="erune">φ</div><p class="emsg">Log borrado</p></div>';
}

function runBench() {
  sendMessage({ cmd: "bench" });
}

function runRun() {
  sendMessage({ cmd: "run" });
}

function runBootstrap() {
  sendMessage({ cmd: "bootstrap" });
}

function saveCode() {
  const editor = document.getElementById("code-editor");
  const filepath = document.getElementById("ced-filepath").textContent;
  
  sendMessage({
    cmd: "save_code",
    filepath: filepath,
    content: editor.value
  });
}

function saveCodeOnly() {
  saveCode();
}

function loadFile() {
  document.getElementById("local-file-input").click();
}

function newTab() {
  const fname = prompt("Nombre del archivo:", "nuevo.c");
  if (!fname) return;
  
  // Crear pestaña nueva (a nivel local, luego sincronizar)
  const tabBar = document.getElementById("file-tab-bar");
  const newTab = document.createElement("div");
  newTab.className = "file-tab active";
  newTab.setAttribute("data-file", fname);
  newTab.innerHTML = `
    <span class="tab-dot"></span>
    <span>${fname}</span>
    <span class="tab-close" onclick="closeTab(event,this)">×</span>
  `;
  tabBar.appendChild(newTab);
  
  showToast(`✓ Pestaña "${fname}" creada`, "ok");
}

function loadLocalFile(input) {
  if (!input.files || !input.files[0]) return;
  
  const file = input.files[0];
  const reader = new FileReader();
  
  reader.onload = (e) => {
    const content = e.target.result;
    const editor = document.getElementById("code-editor");
    editor.value = content;
    showToast(`✓ ${file.name} cargado`, "ok");
  };
  
  reader.readAsText(file);
}

function buildApk() {
  sendMessage({ cmd: "build_apk" });
}

function unpackApk() {
  const file = prompt("Ruta del APK:", "app.apk");
  if (file) {
    sendMessage({ cmd: "unpack_apk", path: file });
  }
}

function forgeKeystore() {
  const alias = document.getElementById("ks-alias").value;
  const org = document.getElementById("ks-org").value;
  const country = document.getElementById("ks-country").value;
  const pass = document.getElementById("ks-pass").value;
  const out = document.getElementById("ks-out").value;

  if (!alias || !pass) {
    showToast("✗ Completa alias y contraseña", "err");
    return;
  }

  sendMessage({
    cmd: "forge_keystore",
    alias, org, country, pass, out
  });
}

function rigpackInstall() {
  const input = document.getElementById("rigpack-input");
  const pkg = input.value.trim();
  
  if (!pkg) {
    showToast("✗ Especifica un paquete", "err");
    return;
  }

  sendMessage({ cmd: "rigpack_install", package: pkg });
}

function rigpackList() {
  sendMessage({ cmd: "rigpack_list" });
}

function oracleScan() {
  const file = document.getElementById("oracle-file-input").value;
  
  sendMessage({ cmd: "oracle_scan", file: file });
}

// ═══════════════════════════════════════════════════════════════
// UI UPDATE CALLBACKS
// ═══════════════════════════════════════════════════════════════

function onBuildStart() {
  clearLog();
  const fab = document.getElementById("fab");
  fab.classList.add("building");
  fab.disabled = true;
  
  const pgfill = document.getElementById("pgfill");
  pgfill.classList.add("pulse");
}

function onBuildPhase(phase, file, current, total) {
  const phaseChips = {
    "preprocess": "ph-preprocess",
    "lex": "ph-lex",
    "parse": "ph-parse",
    "typecheck": "ph-typecheck",
    "ir": "ph-ir",
    "backend": "ph-backend"
  };

  if (phaseChips[phase]) {
    const chip = document.getElementById(phaseChips[phase]);
    chip.classList.add("active");
  }

  const pipefile = document.getElementById("pipe-file");
  if (pipefile) pipefile.textContent = file || "—";

  appendLog(`[${phase.toUpperCase()}] ${current}/${total}`, "lc");
}

function onBuildDone(success, errors, warnings, time_ms) {
  const fab = document.getElementById("fab");
  fab.classList.remove("building");
  fab.disabled = false;

  const pgfill = document.getElementById("pgfill");
  pgfill.classList.remove("pulse");
  pgfill.style.width = success ? "100%" : "0%";

  const result = success ? "✓ OK" : "✗ FAIL";
  const mvt = document.getElementById("mv-t");
  if (mvt) mvt.textContent = `${(time_ms / 1000).toFixed(2)}s`;

  const mve = document.getElementById("mv-e");
  if (mve) mve.classList.add(success ? "g" : "e");
  if (mve) mve.textContent = errors;

  if (success) {
    showToast("✓ Build exitoso", "ok");
    appendLog(`\n=== BUILD OK === (${time_ms}ms)`, "lok");
  } else {
    showToast(`✗ ${errors} errores`, "err");
    appendLog(`\n=== BUILD FAILED === (${errors} errores)`, "ler");
  }
}

function appendLog(text, kind = "ld") {
  const logbox = document.getElementById("logbox");
  
  // Si está vacío, limpiar el placeholder
  if (logbox.querySelector(".empty")) {
    logbox.innerHTML = "";
  }

  const line = document.createElement("div");
  line.className = `lt ${kind}`;
  line.textContent = text;
  logbox.appendChild(line);

  // Auto-scroll hacia abajo
  logbox.scrollTop = logbox.scrollHeight;
}

function onTomlLoaded(content) {
  const editor = document.getElementById("toml-editor");
  editor.value = content;
  updateTomlStatus("ok", "Configuración cargada");
}

function updateTomlStatus(status, text) {
  const statusEl = document.getElementById("toml-status");
  statusEl.className = `toml-status ${status}`;
  
  const icon = status === "ok" ? "✓" : status === "err" ? "✗" : "◈";
  statusEl.innerHTML = `<span>${icon}</span><span id="toml-status-txt">${text}</span>`;
}

function onSymbolsReady(symbols) {
  const list = document.getElementById("symlist");
  if (!symbols || symbols.length === 0) {
    list.innerHTML = '<div class="empty"><div class="erune">∑</div><p class="emsg">Sin símbolos</p></div>';
    return;
  }

  list.innerHTML = "";
  symbols.forEach(sym => {
    const item = document.createElement("div");
    item.className = "symitem";
    item.innerHTML = `
      <div class="skind ${sym.kind}">${sym.kind.toUpperCase()}</div>
      <div class="sname">${sym.name}</div>
      <div class="stype">${sym.type || "—"}</div>
      <div class="sfile">${sym.file}</div>
    `;
    list.appendChild(item);
  });
}

function onStatusUpdate(data) {
  const mvs = document.getElementById("mv-s");
  if (mvs) mvs.textContent = data.cores || "—";
  
  const mvu = document.getElementById("mv-u");
  if (mvu) mvu.textContent = data.files || "—";

  appendLog(`[STATUS] ${JSON.stringify(data)}`, "li");
}

function updateServerInfo(version, phi, schumann) {
  document.getElementById("backend-lbl").textContent = "LLVM";
  // Actualizar otros campos si es necesario
}

// ═══════════════════════════════════════════════════════════════
// TOAST NOTIFICATIONS
// ═══════════════════════════════════════════════════════════════

function showToast(message, type = "info") {
  const toasts = document.getElementById("toasts");
  const toast = document.createElement("div");
  toast.className = `toast to${type === "ok" ? "k" : type === "err" ? "r" : ""}`;
  
  const icon = type === "ok" ? "✓" : type === "err" ? "✗" : "◈";
  toast.innerHTML = `
    <span class="tico">${icon}</span>
    <span>${message}</span>
  `;
  
  toasts.appendChild(toast);
  
  setTimeout(() => {
    toast.style.animation = "tslide 0.3s ease reverse";
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// ═══════════════════════════════════════════════════════════════
// INITIALIZATION
// ═══════════════════════════════════════════════════════════════

document.addEventListener("DOMContentLoaded", () => {
  initWebSocket();
  
  // Actualizar reloj
  setInterval(() => {
    const now = new Date();
    const clk = document.getElementById("clk");
    clk.textContent = now.toLocaleTimeString("es-CO", { hour12: false });
  }, 1000);
});

// ═══════════════════════════════════════════════════════════════
// EDITOR HELPERS
// ═══════════════════════════════════════════════════════════════

function switchTab(tabEl) {
  document.querySelectorAll(".file-tab").forEach(t => t.classList.remove("active"));
  tabEl.classList.add("active");
  
  const filepath = tabEl.getAttribute("data-file");
  document.getElementById("ced-filepath").textContent = filepath;
  
  sendMessage({ cmd: "load_file", filepath: filepath });
}

function closeTab(event, closeEl) {
  event.stopPropagation();
  closeEl.parentElement.remove();
}

function toggleGhost() {
  const ghost = document.getElementById("ghost-panel");
  ghost.classList.toggle("open");
}

function closeGhost() {
  document.getElementById("ghost-panel").classList.remove("open");
}

function onEditorInput() {
  const dirty = document.getElementById("ced-dirty");
  dirty.style.display = "block";
}

function onEditorKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key === "s") {
    event.preventDefault();
    saveCode();
  }
}

function syncScroll() {
  const editor = document.getElementById("code-editor");
  const highlight = document.getElementById("editor-highlight");
  highlight.scrollTop = editor.scrollTop;
  highlight.scrollLeft = editor.scrollLeft;
}

function updateCursor() {
  const editor = document.getElementById("code-editor");
  const lines = editor.value.substring(0, editor.selectionStart).split("\n");
  const line = lines.length;
  const col = lines[lines.length - 1].length + 1;
  
  document.getElementById("ced-cursor").textContent = `Ln ${line}, Col ${col}`;
  document.getElementById("ced-lines").textContent = `${editor.value.split("\n").length} líneas`;
}

// APK Explorer
function apxToggle() {
  const body = document.getElementById("apx-body");
  body.classList.toggle("open");
}

function apxRefresh() {
  sendMessage({ cmd: "apx_list" });
}

function apxSave() {
  showToast("✓ APK guardado", "ok");
}

function apxRepack() {
  if (confirm("¿Reempaquetar APK?")) {
    sendMessage({ cmd: "apx_repack" });
  }
}
