import { onMounted, ref, computed, onBeforeUnmount } from "vue";
import { fetchMolecules, fetchMoleculeUpdates } from "../api.js";

/**
 * Composable extracted from MoleculeGallery.vue <script setup>.
 * Call this INSIDE <script setup> (or setup()) so lifecycle hooks work.
 */
export function useMoleculeGallery() {
  const items = ref([]);
  const loading = ref(false);
  const error = ref("");

  // Filters / controls
  const searchQuery = ref("");
  const status = ref("");
  const limit = ref(50);

  const autoRefresh = ref(true);
  const refreshMs = ref(3000); // 固定預設 3000ms（UI 可調）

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
      // status 也傳給後端，但我們仍前端 filter（保留 search 的效果）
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

  return {
    // state
    items,
    loading,
    error,
    searchQuery,
    status,
    limit,
    autoRefresh,
    refreshMs,
    selected,
    copiedSmiles,

    // computed
    statusOptions,
    filteredItems,
    maxId,
    orderedFields,

    // methods
    getStatusColor,
    absoluteGifUrl,
    loadFull,
    startAuto,
    stopAuto,
    openModal,
    closeModal,
    selectedIndex,
    goPrev,
    goNext,
    copySmiles,
    downloadGif,
  };
}
