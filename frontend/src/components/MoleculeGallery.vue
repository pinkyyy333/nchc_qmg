<script setup>
import { useMoleculeGallery } from "./MoleculeGallery.js";

const {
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
  statusOptions,
  filteredItems,
  orderedFields,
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
} = useMoleculeGallery();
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

<style scoped src="./MoleculeGallery.css"></style>
