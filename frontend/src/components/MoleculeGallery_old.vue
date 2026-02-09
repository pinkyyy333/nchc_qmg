<script setup>
import { onMounted, ref, computed, onBeforeUnmount } from "vue";
import { fetchMolecules, fetchMoleculeUpdates } from "../api.js";

const items = ref([]);
const loading = ref(false);
const error = ref("");

// Filters / controls
const searchQuery = ref("");
const status = ref("");
const limit = ref(50);

const autoRefresh = ref(true);
const refreshMs = ref(3000); // ✅ 固定 3000ms

let timer = null;

// Modal
const selected = ref(null);
const copiedSmiles = ref(false);

// status options from current items
const statusOptions = computed(() => {
  const s = new Set(items.value.map((x) => x.status).filter(Boolean));
  return ["", ...Array.from(s)];
});

// frontend filtering (search + status)
const filteredItems = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return items.value.filter((item) => {
    const matchStatus = !status.value || item.status === status.value;
    const matchSearch =
      !q ||
      (item.smile && item.smile.toLowerCase().includes(q)) ||
      String(item.id).includes(q);
    return matchStatus && matchSearch;
  });
});

const maxId = computed(() => {
  if (items.value.length === 0) return 0;
  return Math.max(...items.value.map((x) => Number(x.id) || 0));
});

function getStatusColor(s) {
  const colors = {
    completed: "#10b981",
    pending: "#f59e0b",
    failed: "#ef4444",
    processing: "#3b82f6",
    ok: "#10b981",
  };
  return colors[String(s || "").toLowerCase()] || "#94a3b8";
}

function absoluteGifUrl(gifPath) {
  if (!gifPath) return "";
  if (/^https?:\/\//i.test(gifPath)) return gifPath;
  return new URL(gifPath, window.location.origin).toString();
}

async function loadFull() {
  loading.value = true;
  error.value = "";
  try {
    // status 這裡也傳給後端，但我們仍前端 filter（保留 search 的效果）
    items.value = await fetchMolecules({ limit: limit.value, status: status.value });
  } catch (e) {
    error.value = e?.message || String(e);
  } finally {
    loading.value = false;
  }
}

function markNew(rows) {
  rows.forEach((r) => (r.__isNew = true));
  setTimeout(() => rows.forEach((r) => (r.__isNew = false)), 2200);
}

async function pollUpdates() {
  try {
    const newRows = await fetchMoleculeUpdates({ after_id: maxId.value, limit: 50 });
    if (!newRows || newRows.length === 0) return;

    // backend returns ASC (old -> new). We want newest first in UI.
    const desc = [...newRows].sort((a, b) => b.id - a.id);
    markNew(desc);

    // de-dup
    const existing = new Set(items.value.map((x) => x.id));
    const merged = desc.filter((x) => !existing.has(x.id)).concat(items.value);

    // cap list to avoid infinite growth in memory
    items.value = merged.slice(0, 300);
  } catch (e) {
    // 不要一直把 error banner 撐爆，這裡先 console warn
    console.warn("pollUpdates failed:", e);
  }
}

function startAuto() {
  stopAuto();
  timer = setInterval(pollUpdates, refreshMs.value);
}

function stopAuto() {
  if (timer) clearInterval(timer);
  timer = null;
}

// Modal
function openModal(m) {
  selected.value = m;
  copiedSmiles.value = false;
  document.body.style.overflow = "hidden";
}
function closeModal() {
  selected.value = null;
  document.body.style.overflow = "";
}
function selectedIndex() {
  if (!selected.value) return -1;
  return filteredItems.value.findIndex((x) => x.id === selected.value.id);
}
function goPrev() {
  const i = selectedIndex();
  if (i <= 0) return;
  selected.value = filteredItems.value[i - 1];
  copiedSmiles.value = false;
}
function goNext() {
  const i = selectedIndex();
  if (i < 0 || i >= filteredItems.value.length - 1) return;
  selected.value = filteredItems.value[i + 1];
  copiedSmiles.value = false;
}

async function copyText(text) {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      return true;
    } finally {
      document.body.removeChild(ta);
    }
  }
}

async function copySmiles() {
  if (await copyText(selected.value?.smile)) {
    copiedSmiles.value = true;
    setTimeout(() => (copiedSmiles.value = false), 1500);
  }
}

function downloadGif() {
  const url = absoluteGifUrl(selected.value?.gif_path);
  if (!url) return;
  const a = document.createElement("a");
  a.href = url;
  a.download = `molecule_${selected.value.id}.gif`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function onKeydown(e) {
  if (!selected.value) return;
  if (e.key === "Escape") closeModal();
  if (e.key === "ArrowLeft") {
    e.preventDefault();
    goPrev();
  }
  if (e.key === "ArrowRight") {
    e.preventDefault();
    goNext();
  }
}

onMounted(async () => {
  await loadFull();
  if (autoRefresh.value) startAuto();
  window.addEventListener("keydown", onKeydown, { passive: false });
});

onBeforeUnmount(() => {
  stopAuto();
  window.removeEventListener("keydown", onKeydown);
  document.body.style.overflow = "";
});

const orderedFields = computed(() => {
  if (!selected.value) return [];
  const preferred = ["id", "status", "smile", "gif_path"];
  const rest = Object.keys(selected.value)
    .filter((k) => !preferred.includes(k))
    .sort();
  return [...preferred.filter((k) => k in selected.value), ...rest];
});
</script>

<template>
  <div class="app-container">
    <header class="glass-header">
      <div class="brand">
        <div class="logo-icon">⚛</div>
        <div>
          <h1>Molecular DB Explorer</h1>
          <p>Live-ish feed from SQLite (poll every 3000ms)</p>
        </div>
      </div>

      <div class="toolbar">
        <div class="search-box">
          <input v-model="searchQuery" type="text" placeholder="Search SMILES or ID..." />
        </div>

        <div class="filter-group">
          <select v-model="status" @change="loadFull">
            <option value="">All Status</option>
            <option v-for="opt in statusOptions" :key="opt" :value="opt">{{ opt }}</option>
          </select>

          <input
            type="number"
            v-model.number="limit"
            title="Limit"
            class="limit-input"
            min="1"
            max="200"
            @change="loadFull"
          />

          <label class="toggle">
            <input
              type="checkbox"
              v-model="autoRefresh"
              @change="autoRefresh ? startAuto() : stopAuto()"
            />
            <span>Auto</span>
          </label>

          <div class="interval">
            <span class="interval-label">Interval</span>
            <input
              class="interval-input"
              type="number"
              min="500"
              max="60000"
              step="500"
              v-model.number="refreshMs"
              @change="autoRefresh ? startAuto() : null"
              title="Polling interval (ms)"
            />
            <span class="interval-suffix">ms</span>
          </div>


          <button @click="loadFull" :disabled="loading" class="btn-refresh">
            {{ loading ? "..." : "Refresh" }}
          </button>
        </div>
      </div>
    </header>

    <main class="content">
      <div v-if="error" class="error-banner">⚠️ Error: {{ error }}</div>

      <div v-if="loading && items.length === 0" class="loading-state">
        <p>Fetching Molecules...</p>
      </div>

      <!-- Equal-size grid -->
      <div class="molecule-grid">
        <article
          v-for="m in filteredItems"
          :key="m.id"
          class="mol-card"
          :class="{ isNew: m.__isNew }"
          @click="openModal(m)"
        >
          <div class="mol-viz">
            <img :src="m.gif_path" :alt="m.smile" loading="lazy" />
            <div class="mol-overlay">
              <span>View</span>
            </div>
            <div v-if="m.__isNew" class="newTag">NEW</div>
          </div>

          <div class="mol-info">
            <div class="mol-header">
              <span class="mol-id">#{{ m.id }}</span>
              <div class="statusWrap">
                <span class="status-text">{{ m.status || "unknown" }}</span>
                <span class="status-dot" :style="{ backgroundColor: getStatusColor(m.status) }"></span>
              </div>
            </div>
            <code class="mol-smile">{{ m.smile }}</code>
          </div>
        </article>
      </div>

      <div v-if="filteredItems.length === 0 && !loading" class="empty-state">
        No molecules match your criteria.
      </div>
    </main>

    <!-- Modal -->
    <Transition name="fade">
      <div v-if="selected" class="modal-backdrop" @click.self="closeModal">
        <div class="modal-content">
          <div class="modal-nav left" @click="goPrev" :class="{ disabled: selectedIndex() === 0 }">‹</div>
          <div
            class="modal-nav right"
            @click="goNext"
            :class="{ disabled: selectedIndex() === filteredItems.length - 1 }"
          >
            ›
          </div>

          <button class="btn-close" @click="closeModal">✕</button>

          <div class="modal-layout">
            <div class="preview-pane">
              <div class="preview-bg">
                <img :src="selected.gif_path" :alt="selected.smile" />
              </div>
              <div class="preview-actions">
                <button @click="copySmiles" class="btn-tool">
                  {{ copiedSmiles ? "✅ Copied" : "📋 Copy SMILES" }}
                </button>
                <button @click="downloadGif" class="btn-tool">💾 Download GIF</button>
                <a class="btn-tool link-btn" :href="absoluteGifUrl(selected.gif_path)" target="_blank" rel="noreferrer">
                  🔗 Open GIF
                </a>
              </div>
            </div>

            <div class="data-pane">
              <h2 class="section-title">Molecular Properties</h2>
              <div class="data-table">
                <div v-for="key in orderedFields" :key="key" class="data-row">
                  <span class="data-key">{{ key }}</span>
                  <span class="data-val" :class="{ code: key === 'smile' || key === 'gif_path' }">
                    {{ selected[key] }}
                  </span>
                </div>
              </div>

              <div class="modal-footer-hint">
                Keys: <span class="key-label">←</span> <span class="key-label">→</span> navigate,
                <span class="key-label">ESC</span> close
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.app-container {
  --bg-color: #0f172a;
  --accent-color: #38bdf8;
  --text-primary: #f8fafc;
  --text-secondary: #94a3b8;
  --border-color: rgba(255, 255, 255, 0.14);

  min-height: 100vh;
  background-color: var(--bg-color);
  color: var(--text-primary);
  font-family: Inter, system-ui, sans-serif;
  padding: 2rem;
}

/* Header */
.glass-header {
  position: sticky;
  top: 0;
  z-index: 100;
  background: rgba(15, 23, 42, 0.8);
  backdrop-filter: blur(12px);
  border: 1px solid var(--border-color);
  padding: 1.1rem 1.2rem;
  border-radius: 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 2rem;
}

.brand { display: flex; gap: 1rem; align-items: center; }
.logo-icon { font-size: 1.9rem; color: var(--accent-color); }
.brand h1 { margin: 0; font-size: 1.35rem; font-weight: 800; letter-spacing: -0.4px; }
.brand p { margin: 0; font-size: 0.85rem; color: var(--text-secondary); }

.toolbar { display: flex; gap: 1rem; align-items: center; }
.search-box input {
  width: 260px;
  padding: 0.65rem 0.95rem;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
}
.search-box input::placeholder { color: rgba(248, 250, 252, 0.55); }

.filter-group { display: flex; gap: 0.6rem; align-items: center; }
.filter-group select, .limit-input {
  padding: 0.55rem 0.8rem;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
}
.filter-group select option { background: #0b1220; color: #f8fafc; }
.search-box input:focus,
.filter-group select:focus,
.limit-input:focus {
  outline: none;
  border-color: rgba(56, 189, 248, 0.75);
  box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.18);
}

.toggle {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  padding: 0.45rem 0.7rem;
  border-radius: 12px;
  border: 1px solid var(--border-color);
  background: rgba(255,255,255,0.05);
  color: var(--text-primary);
  font-size: 0.9rem;
}
.toggle input { accent-color: var(--accent-color); }

.btn-refresh {
  background: var(--accent-color);
  color: #0f172a;
  border: none;
  padding: 0.55rem 1.1rem;
  border-radius: 12px;
  font-weight: 800;
  cursor: pointer;
}
.btn-refresh:disabled { opacity: 0.7; cursor: not-allowed; }

.error-banner {
  margin-bottom: 1rem;
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.35);
  padding: 0.9rem 1rem;
  border-radius: 14px;
}
.loading-state { display: grid; place-items: center; padding: 2rem; color: var(--text-secondary); }
.empty-state { margin-top: 1rem; color: var(--text-secondary); }

/* Equal-size grid */
.molecule-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 1.25rem;
}

/* Cards */
.mol-card {
  background: linear-gradient(180deg, rgba(30,41,59,0.95), rgba(15,23,42,0.75));
  border-radius: 18px;
  border: 1px solid rgba(255,255,255,0.14);
  overflow: hidden;
  cursor: pointer;
  transition: transform 0.22s ease, box-shadow 0.22s ease, border-color 0.22s ease;
  box-shadow: 0 10px 25px rgba(0,0,0,0.25);
}
.mol-card:hover {
  transform: translateY(-4px);
  border-color: rgba(56, 189, 248, 0.7);
  box-shadow: 0 18px 45px rgba(0,0,0,0.45);
}

.mol-card.isNew {
  border-color: rgba(56,189,248,0.95);
  box-shadow: 0 0 0 3px rgba(56,189,248,0.18), 0 18px 45px rgba(0,0,0,0.45);
  animation: pop 280ms ease-out;
}
@keyframes pop {
  from { transform: translateY(0) scale(0.98); opacity: 0.85; }
  to   { transform: translateY(0) scale(1); opacity: 1; }
}

.mol-viz {
  height: 210px;
  position: relative;
  background: radial-gradient(circle, #1e293b 0%, #0b1220 100%);
  display: grid;
  place-items: center;
  padding: 1rem;
}
.mol-viz img {
  max-width: 100%;
  max-height: 100%;
  filter: drop-shadow(0 0 10px rgba(56, 189, 248, 0.18));
}

.mol-overlay {
  position: absolute; inset: 0;
  background: rgba(56, 189, 248, 0.10);
  display: grid; place-items: center;
  opacity: 0;
  transition: opacity 0.25s;
  font-weight: 800;
}
.mol-card:hover .mol-overlay { opacity: 1; }

.newTag {
  position: absolute;
  top: 10px;
  right: 10px;
  background: rgba(56,189,248,0.95);
  color: #0b1220;
  font-weight: 900;
  font-size: 0.75rem;
  padding: 4px 8px;
  border-radius: 999px;
  box-shadow: 0 10px 25px rgba(0,0,0,0.35);
}

.mol-info { padding: 0.95rem 1rem 1.05rem; }
.mol-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.55rem;
}
.mol-id { color: var(--text-secondary); font-size: 0.85rem; font-family: ui-monospace, monospace; }

.statusWrap { display: inline-flex; gap: 8px; align-items: center; }
.status-text { color: rgba(248,250,252,0.75); font-size: 0.8rem; text-transform: lowercase; }
.status-dot {
  width: 9px; height: 9px;
  border-radius: 50%;
  box-shadow: 0 0 10px rgba(0,0,0,0.35);
}

.mol-smile {
  display: block;
  font-size: 0.82rem;
  color: rgba(248, 250, 252, 0.78);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: ui-monospace, monospace;
}

/* Modal */
.modal-backdrop {
  position: fixed; inset: 0;
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(8px);
  z-index: 1000;
  display: flex; align-items: center; justify-content: center;
}
.modal-content {
  background: #1e293b;
  width: min(1100px, 95vw);
  max-height: 85vh;
  border-radius: 24px;
  position: relative;
  border: 1px solid rgba(255, 255, 255, 0.1);
  overflow: hidden;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
}
.modal-layout { display: grid; grid-template-columns: 1fr 1fr; height: 100%; }
@media (max-width: 860px) { .modal-layout { grid-template-columns: 1fr; } }

.preview-pane {
  background: #0f172a;
  padding: 2rem;
  display: flex; flex-direction: column; align-items: center; gap: 1.2rem;
  border-right: 1px solid var(--border-color);
}
.preview-bg {
  flex: 1;
  width: 100%;
  display: grid; place-items: center;
  background: radial-gradient(circle, #1e293b 0%, #020617 100%);
  border-radius: 16px;
  padding: 2rem;
}
.preview-bg img { max-width: 100%; max-height: 420px; filter: drop-shadow(0 0 20px rgba(56, 189, 248, 0.28)); }

.preview-actions { display: flex; gap: 0.8rem; flex-wrap: wrap; justify-content: center; }
.btn-tool {
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid var(--border-color);
  color: white;
  padding: 0.75rem 1.1rem;
  border-radius: 12px;
  cursor: pointer;
  transition: 0.2s;
  text-decoration: none;
}
.btn-tool:hover { background: rgba(255, 255, 255, 0.12); }
.link-btn { display: inline-flex; align-items: center; gap: 6px; }

.data-pane { padding: 2.3rem; overflow-y: auto; }
.section-title { font-size: 1.25rem; margin-bottom: 1.5rem; color: var(--accent-color); }

.data-table { display: flex; flex-direction: column; gap: 1rem; }
.data-row {
  display: flex; flex-direction: column; gap: 0.25rem;
  padding-bottom: 0.75rem; border-bottom: 1px solid rgba(255, 255, 255, 0.05);
}
.data-key { font-size: 0.75rem; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 1px; }
.data-val { font-size: 1rem; color: #e2e8f0; }
.data-val.code { font-family: ui-monospace, monospace; word-break: break-all; font-size: 0.9rem; color: var(--accent-color); }

.modal-footer-hint { margin-top: 1.4rem; color: var(--text-secondary); }
.key-label {
  display: inline-block;
  padding: 2px 7px;
  border: 1px solid rgba(255,255,255,0.12);
  border-bottom-width: 2px;
  border-radius: 8px;
  background: rgba(255,255,255,0.06);
  font-family: ui-monospace, monospace;
  font-size: 0.85rem;
}

/* nav / close */
.modal-nav {
  position: absolute; top: 50%; transform: translateY(-50%);
  width: 50px; height: 50px;
  background: rgba(255, 255, 255, 0.06);
  display: flex; align-items: center; justify-content: center;
  font-size: 2rem; border-radius: 50%;
  cursor: pointer; color: white;
  transition: 0.2s; z-index: 10;
}
.modal-nav:hover { background: var(--accent-color); color: #0f172a; }
.modal-nav.left { left: 20px; }
.modal-nav.right { right: 20px; }
.modal-nav.disabled { opacity: 0.18; cursor: not-allowed; pointer-events: none; }

.btn-close {
  position: absolute; top: 18px; right: 18px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.12);
  color: white;
  padding: 8px 10px;
  border-radius: 12px;
  cursor: pointer;
  z-index: 10;
}

/* Transition */
.fade-enter-active, .fade-leave-active { transition: opacity 0.25s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

.interval {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0.45rem 0.7rem;
  border-radius: 12px;
  border: 1px solid var(--border-color);
  background: rgba(255,255,255,0.05);
}

.interval-label, .interval-suffix {
  color: rgba(248,250,252,0.75);
  font-size: 0.85rem;
}

.interval-input {
  width: 92px;
  padding: 0.45rem 0.6rem;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
}
.interval-input:focus {
  outline: none;
  border-color: rgba(56, 189, 248, 0.75);
  box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.18);
}

</style>
