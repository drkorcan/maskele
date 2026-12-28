(function () {
  'use strict';

  // PDF.js worker yerel dosyadan yüklenir (sıfır CDN)
  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
  }

  // ---- Durum (State) ----
  const state = {
    fileType: null, // 'image' | 'pdf'
    fileName: 'belge',
    pdfDoc: null,
    pages: [], // [{ index, canvas, viewport, masks: [], selected: true, scanned: false, thumbCanvas }]
    currentPageIndex: 0,
    selectedMaskId: null,
    mode: 'draw', // 'draw' | 'pan'
    zoom: 1,
    fitZoom: 1,
    color: '#ffffff',
    label: '',
    quality: 0.86,
    history: [], // Undo stack: [{ pageIndex, masksSnapshot }]
    future: [],  // Redo stack
    dragStart: null,
    dragCurrent: null,
    nextMaskId: 1,
    nextGroupId: 1,
    pinch: null,
    editDrag: null
  };

  const activePointers = new Map();

  // ---- DOM ----
  const el = {
    imageInput: document.getElementById('imageInput'),
    pdfInput: document.getElementById('pdfInput'),
    dropzoneScreen: document.getElementById('dropzoneScreen'),
    dropzoneCard: document.getElementById('dropzoneCard'),
    btnPickImage: document.getElementById('btnPickImage'),
    btnPickPdf: document.getElementById('btnPickPdf'),
    editorScreen: document.getElementById('editorScreen'),
    toolbarActions: document.getElementById('toolbarActions'),
    exportBar: document.getElementById('exportBar'),
    btnOpenMenu: document.getElementById('btnOpenMenu'),
    openMenu: document.getElementById('openMenu'),
    btnMenuImage: document.getElementById('btnMenuImage'),
    btnMenuPdf: document.getElementById('btnMenuPdf'),
    btnUndo: document.getElementById('btnUndo'),
    btnRedo: document.getElementById('btnRedo'),
    btnScanPii: document.getElementById('btnScanPii'),
    btnModeDraw: document.getElementById('btnModeDraw'),
    btnModeEdit: document.getElementById('btnModeEdit'),
    btnZoomOut: document.getElementById('btnZoomOut'),
    btnZoomFit: document.getElementById('btnZoomFit'),
    btnZoomIn: document.getElementById('btnZoomIn'),
    btnTheme: document.getElementById('btnTheme'),
    btnTogglePanel: document.getElementById('btnTogglePanel'),
    btnClosePanel: document.getElementById('btnClosePanel'),
    sidePanel: document.getElementById('sidePanel'),
    canvasViewport: document.getElementById('canvasViewport'),
    canvasStage: document.getElementById('canvasStage'),
    mainCanvas: document.getElementById('mainCanvas'),
    overlayCanvas: document.getElementById('overlayCanvas'),
    pageStrip: document.getElementById('pageStrip'),
    pageInfoText: document.getElementById('pageInfoText'),
    thumbList: document.getElementById('thumbList'),
    btnSelectAllPages: document.getElementById('btnSelectAllPages'),
    btnSelectNoPages: document.getElementById('btnSelectNoPages'),
    colorOptions: document.getElementById('colorOptions'),
    labelChips: document.getElementById('labelChips'),
    customLabelInput: document.getElementById('customLabelInput'),
    selectedMaskSection: document.getElementById('selectedMaskSection'),
    btnApplyToAllPages: document.getElementById('btnApplyToAllPages'),
    btnDeleteSelected: document.getElementById('btnDeleteSelected'),
    btnDeleteFromAllPages: document.getElementById('btnDeleteFromAllPages'),
    selectionQuickBar: document.getElementById('selectionQuickBar'),
    quickLabelBar: document.getElementById('quickLabelBar'),
    quickLabelChips: document.getElementById('quickLabelChips'),
    quickLabelInput: document.getElementById('quickLabelInput'),
    quickPagesBar: document.getElementById('quickPagesBar'),
    quickPagesInput: document.getElementById('quickPagesInput'),
    btnQuickApplyAllConfirm: document.getElementById('btnQuickApplyAllConfirm'),
    btnQuickApplyRange: document.getElementById('btnQuickApplyRange'),
    quickColors: document.getElementById('quickColors'),
    btnQuickApplyAll: document.getElementById('btnQuickApplyAll'),
    btnQuickDeleteAll: document.getElementById('btnQuickDeleteAll'),
    btnQuickDelete: document.getElementById('btnQuickDelete'),
    btnQuickMore: document.getElementById('btnQuickMore'),
    btnQuickClose: document.getElementById('btnQuickClose'),
    maskCountBadge: document.getElementById('maskCountBadge'),
    maskList: document.getElementById('maskList'),
    btnClearPageMasks: document.getElementById('btnClearPageMasks'),
    btnQualityStd: document.getElementById('btnQualityStd'),
    btnQualityHigh: document.getElementById('btnQualityHigh'),
    exportStatus: document.getElementById('exportStatus'),
    btnExportPdf: document.getElementById('btnExportPdf'),
    btnExportPng: document.getElementById('btnExportPng'),
    btnExportJpg: document.getElementById('btnExportJpg'),
    btnCopyClipboard: document.getElementById('btnCopyClipboard'),
    btnShare: document.getElementById('btnShare'),
    loadingOverlay: document.getElementById('loadingOverlay'),
    loadingText: document.getElementById('loadingText'),
    toastContainer: document.getElementById('toastContainer')
  };

  // ---- Yardımcılar ----
  function currentPage() {
    return state.pages[state.currentPageIndex] || null;
  }

  function cloneMasks(masks) {
    return masks.map((m) => ({ ...m }));
  }

  function pushHistory(pageIndex) {
    const page = state.pages[pageIndex];
    if (!page) return;
    state.history.push([{ pageIndex, masks: cloneMasks(page.masks) }]);
    if (state.history.length > 60) state.history.shift();
    state.future = [];
    updateUndoRedoButtons();
  }

  function pushHistoryBatch(pageIndices) {
    const entries = pageIndices
      .map((idx) => (state.pages[idx] ? { pageIndex: idx, masks: cloneMasks(state.pages[idx].masks) } : null))
      .filter(Boolean);
    if (!entries.length) return;
    state.history.push(entries);
    if (state.history.length > 60) state.history.shift();
    state.future = [];
    updateUndoRedoButtons();
  }

  function updateUndoRedoButtons() {
    el.btnUndo.disabled = state.history.length === 0;
    el.btnRedo.disabled = state.future.length === 0;
  }

  function showLoading(text) {
    el.loadingText.textContent = text || 'İşleniyor...';
    el.loadingOverlay.hidden = false;
  }

  function hideLoading() {
    el.loadingOverlay.hidden = true;
  }

  function toast(message, type = 'info') {
    const div = document.createElement('div');
    div.className = `toast ${type}`;
    div.textContent = message;
    el.toastContainer.appendChild(div);
    setTimeout(() => div.remove(), 3200);
  }

  function maskPreviewValue(val) {
    if (!val) return '';
    const s = String(val);
    if (s.length <= 4) return '••••';
    return s.slice(0, 2) + '••••' + s.slice(-2);
  }

  // ---- Tema ----
  function initTheme() {
    const saved = localStorage.getItem('maskele-theme');
    if (saved === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    }
  }

  el.btnTheme.addEventListener('click', () => {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    if (isLight) {
      document.documentElement.removeAttribute('data-theme');
      localStorage.setItem('maskele-theme', 'dark');
    } else {
      document.documentElement.setAttribute('data-theme', 'light');
      localStorage.setItem('maskele-theme', 'light');
    }
  });

  // ---- Dosya Yükleme ----
  async function handleFile(file) {
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isImg = file.type.startsWith('image/');

    if (!isPdf && !isImg) {
      toast('Lütfen bir görsel (PNG, JPG, WebP) veya PDF dosyası seçin.', 'error');
      return;
    }

    showLoading(isPdf ? 'PDF yükleniyor...' : 'Görsel yükleniyor...');
    try {
      state.fileName = file.name || (isPdf ? 'belge.pdf' : 'ekran-goruntusu.png');
      state.pages = [];
      state.history = [];
      state.future = [];
      state.selectedMaskId = null;
      state.currentPageIndex = 0;

      if (isPdf) {
        await loadPdf(file);
      } else {
        await loadImage(file);
      }

      enterEditor();
      computeFitZoom();
      renderCurrentPage();
      renderThumbnails();
      updateStatus();
      updateUndoRedoButtons();
      toast(isPdf ? `PDF yüklendi (${state.pages.length} sayfa).` : 'Görsel yüklendi. Maskelemek için sürükleyin.', 'success');
    } catch (err) {
      console.error(err);
      toast('Dosya açılamadı: ' + (err.message || err), 'error');
    } finally {
      hideLoading();
    }
  }

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);

        state.fileType = 'image';
        state.pdfDoc = null;
        state.pages = [{
          index: 0,
          canvas,
          viewport: null,
          masks: [],
          selected: true,
          scanned: false
        }];
        resolve();
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Görsel okunamadı.'));
      };
      img.src = url;
    });
  }

  async function loadPdf(file) {
    if (!window.pdfjsLib) {
      throw new Error('PDF kütüphanesi yüklenemedi.');
    }
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    state.fileType = 'pdf';
    state.pdfDoc = pdf;

    const total = pdf.numPages;
    // Büyük dosyalarda belleği korumak için uygun ölçek
    const scale = total > 15 ? 1.5 : 2.0;

    for (let i = 1; i <= total; i++) {
      showLoading(`PDF hazırlanıyor (${i}/${total})...`);
      const pdfPage = await pdf.getPage(i);
      const viewport = pdfPage.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvasContext: ctx, viewport }).promise;

      state.pages.push({
        index: i - 1,
        pageNumber: i,
        canvas,
        viewport,
        masks: [],
        selected: true,
        scanned: false
      });
    }
  }

  function enterEditor() {
    document.body.classList.add('editing');
    el.dropzoneScreen.hidden = true;
    el.editorScreen.hidden = false;
    el.toolbarActions.hidden = false;
    el.exportBar.hidden = false;
    el.btnTogglePanel.hidden = false;
    el.btnScanPii.hidden = state.fileType !== 'pdf';
    el.pageStrip.hidden = !(state.fileType === 'pdf' && state.pages.length > 1);
  }

  // ---- Render ve Zoom ----
  function computeFitZoom() {
    const page = currentPage();
    if (!page) return;
    const vw = Math.max(200, el.canvasViewport.clientWidth - 32);
    const vh = Math.max(200, el.canvasViewport.clientHeight - 32);
    const zx = vw / page.canvas.width;
    const zy = vh / page.canvas.height;
    state.fitZoom = Math.min(zx, zy, 1);
    state.zoom = state.fitZoom;
  }

  function applyZoomDisplay() {
    const page = currentPage();
    if (!page) return;
    const w = Math.max(1, Math.round(page.canvas.width * state.zoom));
    const h = Math.max(1, Math.round(page.canvas.height * state.zoom));
    el.canvasStage.style.width = w + 'px';
    el.canvasStage.style.height = h + 'px';
    el.mainCanvas.style.width = w + 'px';
    el.mainCanvas.style.height = h + 'px';
    el.overlayCanvas.style.width = w + 'px';
    el.overlayCanvas.style.height = h + 'px';
    el.btnZoomFit.textContent = Math.round((state.zoom / Math.max(0.01, state.fitZoom)) * 100) + '%';
  }

  function renderCurrentPage() {
    const page = currentPage();
    if (!page) return;

    el.mainCanvas.width = page.canvas.width;
    el.mainCanvas.height = page.canvas.height;
    el.overlayCanvas.width = page.canvas.width;
    el.overlayCanvas.height = page.canvas.height;

    const mainCtx = el.mainCanvas.getContext('2d');
    mainCtx.clearRect(0, 0, el.mainCanvas.width, el.mainCanvas.height);
    mainCtx.drawImage(page.canvas, 0, 0);

    applyZoomDisplay();
    renderOverlay();
    renderMaskList();
    updatePageInfo();
  }

  function renderOverlay() {
    const page = currentPage();
    if (!page) return;
    const ctx = el.overlayCanvas.getContext('2d');
    ctx.clearRect(0, 0, el.overlayCanvas.width, el.overlayCanvas.height);

    for (const m of page.masks) {
      ctx.fillStyle = m.color || '#000000';
      ctx.fillRect(m.x, m.y, m.w, m.h);

      if (m.label && m.label.trim()) {
        const text = m.label.trim();
        ctx.save();
        ctx.beginPath();
        ctx.rect(m.x + 2, m.y + 1, Math.max(0, m.w - 4), Math.max(0, m.h - 2));
        ctx.clip();

        let fontSize = Math.max(10, Math.min(m.h * 0.62, 48));
        ctx.font = `700 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
        const measured = ctx.measureText(text).width;
        const maxWidth = Math.max(10, m.w - 8);
        if (measured > maxWidth) {
          fontSize = Math.max(8, Math.floor((fontSize * maxWidth) / measured));
          ctx.font = `700 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
        }

        ctx.fillStyle = window.MaskExporter.getContrastTextColor(m.color || '#000000');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, m.x + m.w / 2, m.y + m.h / 2 + 0.5);
        ctx.restore();
      }

      if (m.id === state.selectedMaskId) {
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = Math.max(2, 2.5 / state.zoom);
        ctx.setLineDash([8 / state.zoom, 4 / state.zoom]);
        ctx.strokeRect(m.x - 1, m.y - 1, m.w + 2, m.h + 2);
        ctx.setLineDash([]);

        if (state.mode === 'edit') {
          const r = Math.max(5, 7 / state.zoom);
          const handles = getHandlePoints(m);
          ctx.fillStyle = '#38bdf8';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1.5, 2 / state.zoom);
          for (const h of handles) {
            ctx.beginPath();
            ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }

    // Çizim önizlemesi
    if (state.dragStart && state.dragCurrent) {
      const r = rectFromPoints(state.dragStart, state.dragCurrent);
      ctx.save();
      ctx.fillStyle = state.color === '#ffffff' ? 'rgba(255,255,255,0.85)' :
        state.color === '#94a3b8' ? 'rgba(148,163,184,0.85)' : 'rgba(0,0,0,0.85)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(2, 2.5 / state.zoom);
      ctx.setLineDash([6 / state.zoom, 4 / state.zoom]);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.restore();
    }
  }

  function rectFromPoints(a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return { x, y, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
  }

  function getCanvasCoords(evt) {
    const rect = el.overlayCanvas.getBoundingClientRect();
    const scaleX = el.overlayCanvas.width / rect.width;
    const scaleY = el.overlayCanvas.height / rect.height;
    return {
      x: Math.max(0, Math.min(el.overlayCanvas.width, (evt.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(el.overlayCanvas.height, (evt.clientY - rect.top) * scaleY))
    };
  }

  function getHandlePoints(m) {
    const mx = m.x + m.w / 2;
    const my = m.y + m.h / 2;
    return [
      { id: 'nw', x: m.x, y: m.y },
      { id: 'n',  x: mx, y: m.y },
      { id: 'ne', x: m.x + m.w, y: m.y },
      { id: 'e',  x: m.x + m.w, y: my },
      { id: 'se', x: m.x + m.w, y: m.y + m.h },
      { id: 's',  x: mx, y: m.y + m.h },
      { id: 'sw', x: m.x, y: m.y + m.h },
      { id: 'w',  x: m.x, y: my }
    ];
  }

  function findHandleAt(m, pt) {
    const hitRadius = Math.max(14, 18 / state.zoom);
    for (const h of getHandlePoints(m)) {
      if (Math.hypot(pt.x - h.x, pt.y - h.y) <= hitRadius) return h.id;
    }
    return null;
  }

  function findMaskAt(pt) {
    const page = currentPage();
    if (!page) return null;
    for (let i = page.masks.length - 1; i >= 0; i--) {
      const m = page.masks[i];
      if (pt.x >= m.x && pt.x <= m.x + m.w && pt.y >= m.y && pt.y <= m.y + m.h) {
        return m;
      }
    }
    return null;
  }

  // ---- Çizim / Seçim / Pinch-Zoom Olayları ----
  function getPinchMetrics() {
    const pts = Array.from(activePointers.values());
    const dx = pts[1].clientX - pts[0].clientX;
    const dy = pts[1].clientY - pts[0].clientY;
    return {
      dist: Math.hypot(dx, dy) || 1,
      midX: (pts[0].clientX + pts[1].clientX) / 2,
      midY: (pts[0].clientY + pts[1].clientY) / 2
    };
  }

  function startPinchIfReady() {
    if (activePointers.size === 2) {
      // Çizim varsa iptal et ki zoom yaparken yanlışlıkla kutu oluşmasın
      state.dragStart = null;
      state.dragCurrent = null;
      renderOverlay();
      const m = getPinchMetrics();
      const vpRect = el.canvasViewport.getBoundingClientRect();
      state.pinch = {
        startDist: m.dist,
        startZoom: state.zoom,
        lastMidX: m.midX,
        lastMidY: m.midY,
        anchorX: (m.midX - vpRect.left + el.canvasViewport.scrollLeft) / state.zoom,
        anchorY: (m.midY - vpRect.top + el.canvasViewport.scrollTop) / state.zoom
      };
      return true;
    }
    return false;
  }

  el.overlayCanvas.addEventListener('pointerdown', (e) => {
    if (!currentPage()) return;
    activePointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    if (activePointers.size === 2) {
      e.preventDefault();
      startPinchIfReady();
      return;
    }

    if (state.mode === 'edit') {
      e.preventDefault();
      try { el.overlayCanvas.setPointerCapture(e.pointerId); } catch (_) {}
      const pt = getCanvasCoords(e);
      const page = currentPage();
      const sel = page.masks.find((m) => m.id === state.selectedMaskId);

      // Önce seçili maskenin boyutlandırma tutamaçlarını kontrol et
      if (sel) {
        const handle = findHandleAt(sel, pt);
        if (handle) {
          pushHistory(state.currentPageIndex);
          state.editDrag = {
            pointerId: e.pointerId,
            action: 'resize',
            handle,
            maskId: sel.id,
            startPt: pt,
            orig: { x: sel.x, y: sel.y, w: sel.w, h: sel.h }
          };
          return;
        }
      }

      const hit = findMaskAt(pt);
      if (hit) {
        state.selectedMaskId = hit.id;
        syncControlsToSelection();
        pushHistory(state.currentPageIndex);
        state.editDrag = {
          pointerId: e.pointerId,
          action: 'move',
          maskId: hit.id,
          startPt: pt,
          orig: { x: hit.x, y: hit.y, w: hit.w, h: hit.h }
        };
        renderOverlay();
        renderMaskList();
      } else {
        state.selectedMaskId = null;
        syncControlsToSelection();
        renderOverlay();
        renderMaskList();
      }
      return;
    }
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    try { el.overlayCanvas.setPointerCapture(e.pointerId); } catch (_) {}
    const pt = getCanvasCoords(e);
    state.dragStart = pt;
    state.dragCurrent = pt;
  });

  el.overlayCanvas.addEventListener('pointermove', (e) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    }

    if (state.pinch && activePointers.size >= 2) {
      e.preventDefault();
      const m = getPinchMetrics();
      const factor = m.dist / state.pinch.startDist;
      const newZoom = Math.max(state.fitZoom * 0.4, Math.min(state.fitZoom * 5.0, state.pinch.startZoom * factor));
      state.zoom = newZoom;
      applyZoomDisplay();

      const vpRect = el.canvasViewport.getBoundingClientRect();
      const targetScrollLeft = state.pinch.anchorX * newZoom - (m.midX - vpRect.left);
      const targetScrollTop = state.pinch.anchorY * newZoom - (m.midY - vpRect.top);
      el.canvasViewport.scrollLeft = targetScrollLeft;
      el.canvasViewport.scrollTop = targetScrollTop;
      state.pinch.lastMidX = m.midX;
      state.pinch.lastMidY = m.midY;
      return;
    }

    if (state.editDrag && e.pointerId === state.editDrag.pointerId) {
      e.preventDefault();
      const page = currentPage();
      const m = page && page.masks.find((x) => x.id === state.editDrag.maskId);
      if (!m) return;
      const pt = getCanvasCoords(e);
      const dx = pt.x - state.editDrag.startPt.x;
      const dy = pt.y - state.editDrag.startPt.y;
      const o = state.editDrag.orig;
      const cw = el.overlayCanvas.width;
      const ch = el.overlayCanvas.height;
      const minSize = 10;

      if (state.editDrag.action === 'move') {
        m.x = Math.max(0, Math.min(cw - o.w, o.x + dx));
        m.y = Math.max(0, Math.min(ch - o.h, o.y + dy));
      } else {
        const h = state.editDrag.handle;
        let x1 = o.x;
        let y1 = o.y;
        let x2 = o.x + o.w;
        let y2 = o.y + o.h;
        if (h.includes('w')) x1 = Math.max(0, Math.min(x2 - minSize, o.x + dx));
        if (h.includes('e')) x2 = Math.min(cw, Math.max(x1 + minSize, o.x + o.w + dx));
        if (h.includes('n')) y1 = Math.max(0, Math.min(y2 - minSize, o.y + dy));
        if (h.includes('s')) y2 = Math.min(ch, Math.max(y1 + minSize, o.y + o.h + dy));
        m.x = x1;
        m.y = y1;
        m.w = x2 - x1;
        m.h = y2 - y1;
      }
      renderOverlay();
      return;
    }

    if (!state.dragStart) return;
    e.preventDefault();
    state.dragCurrent = getCanvasCoords(e);
    renderOverlay();
  });

  function finishDrag(e) {
    activePointers.delete(e.pointerId);
    if (state.editDrag && e.pointerId === state.editDrag.pointerId) {
      state.editDrag = null;
      renderThumbnails();
      return;
    }
    if (state.pinch) {
      if (activePointers.size < 2) state.pinch = null;
      return;
    }

    if (!state.dragStart || !state.dragCurrent) return;
    const page = currentPage();
    const r = rectFromPoints(state.dragStart, state.dragCurrent);
    const startPt = state.dragStart;
    state.dragStart = null;
    state.dragCurrent = null;

    if (r.w < 6 && r.h < 6) {
      // Tıklama -> mevcut maskeyi seç veya seçimi temizle
      const hit = findMaskAt(startPt);
      state.selectedMaskId = hit ? hit.id : null;
      syncControlsToSelection();
      renderOverlay();
      renderMaskList();
      return;
    }

    if (page && r.w >= 6 && r.h >= 6) {
      pushHistory(state.currentPageIndex);
      const mask = {
        id: state.nextMaskId++,
        x: r.x,
        y: r.y,
        w: r.w,
        h: r.h,
        color: state.color,
        label: state.label,
        source: 'manual'
      };
      page.masks.push(mask);
      state.selectedMaskId = mask.id;
      syncControlsToSelection();
      renderOverlay();
      renderMaskList();
      renderThumbnails();
      updateStatus();
    }
  }

  el.overlayCanvas.addEventListener('pointerup', finishDrag);
  el.overlayCanvas.addEventListener('pointercancel', finishDrag);

  function countGroupPages(groupId) {
    if (groupId == null) return 0;
    return state.pages.filter((p) => p.masks.some((m) => m.groupId === groupId)).length;
  }

  function syncControlsToSelection() {
    const page = currentPage();
    const mask = page ? page.masks.find((m) => m.id === state.selectedMaskId) : null;
    const hasMultiPages = state.pages.length > 1;
    const groupCount = mask ? countGroupPages(mask.groupId) : 0;

    el.selectedMaskSection.hidden = !mask;
    el.btnApplyToAllPages.hidden = !(mask && hasMultiPages);
    el.btnDeleteFromAllPages.hidden = !(mask && groupCount > 1);
    if (groupCount > 1) {
      el.btnDeleteFromAllPages.textContent = `Tüm Sayfalardan Sil (${groupCount})`;
    }

    // Alt hızlı çubuk (hem mobil hem web'de maskeye tıklayınca yukarı açılır)
    el.selectionQuickBar.hidden = !mask;
    if (!mask) {
      el.quickLabelBar.hidden = true;
      el.quickPagesBar.hidden = true;
      el.btnQuickMore.textContent = 'Etiket ▴';
      el.btnQuickApplyAll.textContent = 'Sayfalar ▴';
    }
    el.btnQuickApplyAll.hidden = !(mask && hasMultiPages);
    el.btnQuickDeleteAll.hidden = !(mask && groupCount > 1);
    if (groupCount > 1) {
      el.btnQuickDeleteAll.textContent = `Tümünden Sil (${groupCount})`;
    }

    if (mask) {
      updateColorButtons(mask.color);
      updateLabelUI(mask.label || '');
    }
  }

  // ---- Maske Listesi & Ayarlar ----
  function renderMaskList() {
    const page = currentPage();
    const masks = page ? page.masks : [];
    el.maskCountBadge.textContent = String(masks.length);
    el.btnClearPageMasks.hidden = masks.length === 0;
    el.maskList.innerHTML = '';

    if (!masks.length) {
      const p = document.createElement('p');
      p.className = 'empty-hint';
      p.textContent = 'Kutu çizmek için görsel üzerinde sürükleyin.';
      el.maskList.appendChild(p);
      return;
    }

    masks.forEach((m, idx) => {
      const row = document.createElement('div');
      row.className = 'mask-item' + (m.id === state.selectedMaskId ? ' selected' : '');

      const info = document.createElement('div');
      info.className = 'mask-item-info';

      const dot = document.createElement('span');
      dot.className = 'mask-dot';
      dot.style.background = m.color || '#000000';

      const text = document.createElement('span');
      text.className = 'mask-item-text';
      const title = m.label ? m.label : `Maske #${idx + 1}`;
      text.textContent = m.source === 'auto' && m.preview
        ? `${title} (${m.preview})`
        : title;

      info.appendChild(dot);
      info.appendChild(text);

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'mask-del-btn';
      del.title = 'Sil';
      del.textContent = '✕';
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        deleteMask(m.id);
      });

      row.addEventListener('click', () => {
        state.selectedMaskId = m.id;
        syncControlsToSelection();
        renderOverlay();
        renderMaskList();
      });

      row.appendChild(info);
      row.appendChild(del);
      el.maskList.appendChild(row);
    });
  }

  function deleteMask(id) {
    const page = currentPage();
    if (!page) return;
    pushHistory(state.currentPageIndex);
    page.masks = page.masks.filter((m) => m.id !== id);
    if (state.selectedMaskId === id) {
      state.selectedMaskId = null;
      syncControlsToSelection();
    }
    renderOverlay();
    renderMaskList();
    renderThumbnails();
    updateStatus();
  }

  function updateColorButtons(color) {
    el.colorOptions.querySelectorAll('.color-swatch').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.color === color);
    });
    el.quickColors.querySelectorAll('.quick-dot').forEach((dot) => {
      dot.classList.toggle('active', dot.dataset.color === color);
    });
  }

  function updateLabelUI(label) {
    let matchedChip = false;
    el.labelChips.querySelectorAll('.chip').forEach((chip) => {
      const isMatch = chip.dataset.label === label;
      chip.classList.toggle('active', isMatch);
      if (isMatch) matchedChip = true;
    });
    el.quickLabelChips.querySelectorAll('.chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.label === label);
    });
    el.customLabelInput.value = matchedChip ? '' : label;
    el.quickLabelInput.value = matchedChip ? '' : label;
  }

  el.colorOptions.addEventListener('click', (e) => {
    const btn = e.target.closest('.color-swatch');
    if (!btn) return;
    state.color = btn.dataset.color;
    updateColorButtons(state.color);

    const page = currentPage();
    const sel = page && page.masks.find((m) => m.id === state.selectedMaskId);
    if (sel) {
      pushHistory(state.currentPageIndex);
      sel.color = state.color;
      renderOverlay();
      renderMaskList();
    }
  });

  el.labelChips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.label = chip.dataset.label;
    updateLabelUI(state.label);

    const page = currentPage();
    const sel = page && page.masks.find((m) => m.id === state.selectedMaskId);
    if (sel) {
      pushHistory(state.currentPageIndex);
      sel.label = state.label;
      renderOverlay();
      renderMaskList();
    }
  });

  el.customLabelInput.addEventListener('input', () => {
    const val = el.customLabelInput.value.trim();
    state.label = val;
    el.labelChips.querySelectorAll('.chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.label === val);
    });

    const page = currentPage();
    const sel = page && page.masks.find((m) => m.id === state.selectedMaskId);
    if (sel) {
      sel.label = val;
      renderOverlay();
      renderMaskList();
    }
  });

  function parsePageRange(text, maxPage) {
    const cleaned = String(text || '').trim();
    if (!cleaned) return [];
    const set = new Set();
    const parts = cleaned.split(/[,;\s]+/);
    for (const part of parts) {
      if (!part) continue;
      const rangeMatch = part.match(/^(\d+)-(\d+)$/);
      if (rangeMatch) {
        let a = parseInt(rangeMatch[1], 10);
        let b = parseInt(rangeMatch[2], 10);
        if (a > b) [a, b] = [b, a];
        for (let p = Math.max(1, a); p <= Math.min(maxPage, b); p++) {
          set.add(p - 1);
        }
      } else if (/^\d+$/.test(part)) {
        const p = parseInt(part, 10);
        if (p >= 1 && p <= maxPage) set.add(p - 1);
      } else {
        return null; // Geçersiz format
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }

  function applySelectedMaskToPages(pageIndices) {
    const srcPage = currentPage();
    if (!srcPage || state.selectedMaskId == null) return;
    const mask = srcPage.masks.find((m) => m.id === state.selectedMaskId);
    if (!mask) return;

    const rx = mask.x / srcPage.canvas.width;
    const ry = mask.y / srcPage.canvas.height;
    const rw = mask.w / srcPage.canvas.width;
    const rh = mask.h / srcPage.canvas.height;

    const targetIndices = [];
    for (const i of pageIndices) {
      if (i === state.currentPageIndex || !state.pages[i]) continue;
      const p = state.pages[i];
      const nx = rx * p.canvas.width;
      const ny = ry * p.canvas.height;
      const nw = rw * p.canvas.width;
      const nh = rh * p.canvas.height;
      const dup = p.masks.some(
        (ex) => Math.abs(ex.x - nx) < 4 && Math.abs(ex.y - ny) < 4 &&
          Math.abs(ex.w - nw) < 4 && Math.abs(ex.h - nh) < 4
      );
      if (!dup) targetIndices.push(i);
    }

    if (!targetIndices.length) {
      toast('Bu konum zaten seçilen sayfalarda maskelenmiş.', 'info');
      return;
    }

    if (mask.groupId == null) {
      mask.groupId = state.nextGroupId++;
    }
    const groupId = mask.groupId;

    pushHistoryBatch(targetIndices);
    for (const i of targetIndices) {
      const p = state.pages[i];
      p.masks.push({
        id: state.nextMaskId++,
        groupId,
        x: rx * p.canvas.width,
        y: ry * p.canvas.height,
        w: rw * p.canvas.width,
        h: rh * p.canvas.height,
        color: mask.color,
        label: mask.label,
        source: 'manual'
      });
    }

    syncControlsToSelection();
    renderThumbnails();
    updateStatus();
    toast(`Maske ${targetIndices.length} diğer sayfaya uygulandı.`, 'success');
  }

  el.btnApplyToAllPages.addEventListener('click', () => {
    if (state.pages.length <= 1) return;
    applySelectedMaskToPages(state.pages.map((_, idx) => idx));
  });

  el.btnDeleteFromAllPages.addEventListener('click', () => {
    const srcPage = currentPage();
    if (!srcPage || state.selectedMaskId == null) return;
    const mask = srcPage.masks.find((m) => m.id === state.selectedMaskId);
    if (!mask || mask.groupId == null) return;

    const groupId = mask.groupId;
    const affectedIndices = [];
    for (let i = 0; i < state.pages.length; i++) {
      if (state.pages[i].masks.some((m) => m.groupId === groupId)) {
        affectedIndices.push(i);
      }
    }
    if (!affectedIndices.length) return;

    pushHistoryBatch(affectedIndices);
    for (const i of affectedIndices) {
      state.pages[i].masks = state.pages[i].masks.filter((m) => m.groupId !== groupId);
    }

    state.selectedMaskId = null;
    syncControlsToSelection();
    renderOverlay();
    renderMaskList();
    renderThumbnails();
    updateStatus();
    toast(`Maske ${affectedIndices.length} sayfadan silindi.`, 'success');
  });

  el.btnQuickApplyAll.addEventListener('click', () => {
    const opening = el.quickPagesBar.hidden;
    el.quickPagesBar.hidden = !opening;
    el.btnQuickApplyAll.textContent = opening ? 'Sayfalar ▾' : 'Sayfalar ▴';
    if (opening) {
      el.quickLabelBar.hidden = true;
      el.btnQuickMore.textContent = 'Etiket ▴';
    }
  });

  el.btnQuickApplyAllConfirm.addEventListener('click', () => {
    applySelectedMaskToPages(state.pages.map((_, idx) => idx));
    el.quickPagesBar.hidden = true;
    el.btnQuickApplyAll.textContent = 'Sayfalar ▴';
  });

  el.btnQuickApplyRange.addEventListener('click', () => {
    const indices = parsePageRange(el.quickPagesInput.value, state.pages.length);
    if (indices === null || !indices.length) {
      toast(`Geçerli bir sayfa aralığı girin (1–${state.pages.length}, örn: 1-3, 5).`, 'error');
      return;
    }
    applySelectedMaskToPages(indices);
    el.quickPagesBar.hidden = true;
    el.btnQuickApplyAll.textContent = 'Sayfalar ▴';
  });
  el.btnQuickDeleteAll.addEventListener('click', () => el.btnDeleteFromAllPages.click());
  el.btnQuickDelete.addEventListener('click', () => el.btnDeleteSelected.click());
  el.btnQuickMore.addEventListener('click', () => {
    const opening = el.quickLabelBar.hidden;
    el.quickLabelBar.hidden = !opening;
    el.btnQuickMore.textContent = opening ? 'Etiket ▾' : 'Etiket ▴';
    if (opening) {
      el.quickPagesBar.hidden = true;
      el.btnQuickApplyAll.textContent = 'Sayfalar ▴';
    }
  });

  el.quickLabelChips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.label = chip.dataset.label;
    updateLabelUI(state.label);
    const page = currentPage();
    const sel = page && page.masks.find((m) => m.id === state.selectedMaskId);
    if (sel) {
      pushHistory(state.currentPageIndex);
      sel.label = state.label;
      renderOverlay();
      renderMaskList();
    }
    el.quickLabelBar.hidden = true;
    el.btnQuickMore.textContent = 'Etiket ▴';
  });

  el.quickLabelInput.addEventListener('input', () => {
    const val = el.quickLabelInput.value.trim();
    state.label = val;
    el.labelChips.querySelectorAll('.chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.label === val);
    });
    el.quickLabelChips.querySelectorAll('.chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.label === val);
    });
    el.customLabelInput.value = val;
    const page = currentPage();
    const sel = page && page.masks.find((m) => m.id === state.selectedMaskId);
    if (sel) {
      sel.label = val;
      renderOverlay();
      renderMaskList();
    }
  });
  el.btnQuickClose.addEventListener('click', () => {
    state.selectedMaskId = null;
    syncControlsToSelection();
    renderOverlay();
    renderMaskList();
  });

  el.quickColors.addEventListener('click', (e) => {
    const dot = e.target.closest('.quick-dot');
    if (!dot) return;
    state.color = dot.dataset.color;
    updateColorButtons(state.color);
    const page = currentPage();
    const sel = page && page.masks.find((m) => m.id === state.selectedMaskId);
    if (sel) {
      pushHistory(state.currentPageIndex);
      sel.color = state.color;
      renderOverlay();
      renderMaskList();
      renderThumbnails();
    }
  });

  el.btnDeleteSelected.addEventListener('click', () => {
    if (state.selectedMaskId != null) deleteMask(state.selectedMaskId);
  });

  el.btnClearPageMasks.addEventListener('click', () => {
    const page = currentPage();
    if (!page || !page.masks.length) return;
    pushHistory(state.currentPageIndex);
    page.masks = [];
    state.selectedMaskId = null;
    syncControlsToSelection();
    renderOverlay();
    renderMaskList();
    renderThumbnails();
    updateStatus();
  });

  // ---- Sayfa Küçük Önizlemeleri (PDF) ----
  function renderThumbnails() {
    if (state.fileType !== 'pdf' || state.pages.length <= 1) return;
    el.thumbList.innerHTML = '';

    state.pages.forEach((p, idx) => {
      const card = document.createElement('div');
      card.className = 'thumb-item' + (idx === state.currentPageIndex ? ' active' : '');

      const tCanvas = document.createElement('canvas');
      const ratio = p.canvas.height / p.canvas.width;
      tCanvas.width = 96;
      tCanvas.height = Math.round(96 * ratio);
      const tCtx = tCanvas.getContext('2d');
      tCtx.drawImage(p.canvas, 0, 0, tCanvas.width, tCanvas.height);

      if (p.masks.length) {
        const sx = tCanvas.width / p.canvas.width;
        const sy = tCanvas.height / p.canvas.height;
        p.masks.forEach((m) => {
          tCtx.fillStyle = m.color || '#000';
          tCtx.fillRect(m.x * sx, m.y * sy, Math.max(2, m.w * sx), Math.max(2, m.h * sy));
        });
      }

      const meta = document.createElement('div');
      meta.className = 'thumb-meta';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.className = 'thumb-check';
      check.checked = p.selected;
      check.title = 'Dışa aktarmaya dahil et';
      check.addEventListener('click', (ev) => {
        ev.stopPropagation();
        p.selected = check.checked;
        updateStatus();
      });

      const num = document.createElement('span');
      num.textContent = String(idx + 1);
      meta.appendChild(check);
      meta.appendChild(num);

      card.appendChild(tCanvas);
      card.appendChild(meta);

      if (p.masks.length > 0) {
        const badge = document.createElement('span');
        badge.className = 'thumb-badge';
        badge.textContent = String(p.masks.length);
        card.appendChild(badge);
      }

      card.addEventListener('click', () => {
        state.currentPageIndex = idx;
        state.selectedMaskId = null;
        syncControlsToSelection();
        renderCurrentPage();
        renderThumbnails();
      });

      el.thumbList.appendChild(card);
    });
  }

  function updatePageInfo() {
    el.pageInfoText.textContent = `Sayfa ${state.currentPageIndex + 1} / ${state.pages.length}`;
  }

  function updateStatus() {
    const totalMasks = state.pages.reduce((acc, p) => acc + p.masks.length, 0);
    const selPages = state.pages.filter((p) => p.selected).length;
    if (state.fileType === 'pdf' && state.pages.length > 1) {
      el.exportStatus.textContent = `${selPages}/${state.pages.length} sayfa seçili • Toplam ${totalMasks} maske`;
    } else {
      el.exportStatus.textContent = `${totalMasks} maske uygulandı`;
    }
  }

  el.btnSelectAllPages.addEventListener('click', () => {
    state.pages.forEach((p) => (p.selected = true));
    renderThumbnails();
    updateStatus();
  });

  el.btnSelectNoPages.addEventListener('click', () => {
    state.pages.forEach((p) => (p.selected = false));
    renderThumbnails();
    updateStatus();
  });

  // ---- Otomatik PII Tarama (PDF) ----
  el.btnScanPii.addEventListener('click', async () => {
    if (state.fileType !== 'pdf' || !state.pdfDoc) return;
    showLoading('Kişisel veriler taranıyor...');
    let totalFound = 0;

    try {
      for (let i = 0; i < state.pages.length; i++) {
        const page = state.pages[i];
        const pdfPage = await state.pdfDoc.getPage(page.pageNumber);
        const matches = await window.PIIDetector.detectInPdfPage(
          pdfPage,
          page.viewport,
          window.pdfjsLib
        );

        if (matches.length) {
          pushHistory(i);
          for (const m of matches) {
            // Aynı yerde zaten maske varsa tekrar ekleme
            const dup = page.masks.some(
              (ex) => Math.abs(ex.x - m.x) < 6 && Math.abs(ex.y - m.y) < 6
            );
            if (dup) continue;
            page.masks.push({
              id: state.nextMaskId++,
              x: m.x,
              y: m.y,
              w: m.w,
              h: m.h,
              color: state.color,
              label: m.label,
              source: 'auto',
              preview: maskPreviewValue(m.value)
            });
            totalFound++;
          }
        }
      }

      renderOverlay();
      renderMaskList();
      renderThumbnails();
      updateStatus();
      if (totalFound > 0) {
        toast(`${totalFound} kişisel veri bulundu ve maskelendi.`, 'success');
      } else {
        toast('Otomatik taranabilir kişisel veri bulunamadı. (Taranmış/görsel PDF ise manuel çizebilirsiniz.)', 'info');
      }
    } catch (err) {
      console.error(err);
      toast('Tarama sırasında hata: ' + (err.message || err), 'error');
    } finally {
      hideLoading();
    }
  });

  // ---- Geri Al / Yinele ----
  function undo() {
    const entries = state.history.pop();
    if (!entries || !entries.length) return;
    const redoEntries = [];
    for (const entry of entries) {
      const page = state.pages[entry.pageIndex];
      if (!page) continue;
      redoEntries.push({ pageIndex: entry.pageIndex, masks: cloneMasks(page.masks) });
      page.masks = entry.masks;
    }
    state.future.push(redoEntries);
    state.currentPageIndex = entries[0].pageIndex;
    state.selectedMaskId = null;
    el.selectedMaskSection.hidden = true;
    renderCurrentPage();
    renderThumbnails();
    updateStatus();
    updateUndoRedoButtons();
  }

  function redo() {
    const entries = state.future.pop();
    if (!entries || !entries.length) return;
    const undoEntries = [];
    for (const entry of entries) {
      const page = state.pages[entry.pageIndex];
      if (!page) continue;
      undoEntries.push({ pageIndex: entry.pageIndex, masks: cloneMasks(page.masks) });
      page.masks = entry.masks;
    }
    state.history.push(undoEntries);
    state.currentPageIndex = entries[0].pageIndex;
    state.selectedMaskId = null;
    el.selectedMaskSection.hidden = true;
    renderCurrentPage();
    renderThumbnails();
    updateStatus();
    updateUndoRedoButtons();
  }

  el.btnUndo.addEventListener('click', undo);
  el.btnRedo.addEventListener('click', redo);

  // ---- Mod & Zoom ----
  function setMode(mode) {
    state.mode = mode;
    el.btnModeDraw.classList.toggle('active', mode === 'draw');
    el.btnModeEdit.classList.toggle('active', mode === 'edit');
    el.overlayCanvas.classList.toggle('edit-mode', mode === 'edit');
    renderOverlay();
  }

  el.btnModeDraw.addEventListener('click', () => setMode('draw'));
  el.btnModeEdit.addEventListener('click', () => setMode('edit'));

  // ---- Zoom & Kaydırma Butonları ----
  el.btnZoomIn.addEventListener('click', () => {
    const vp = el.canvasViewport;
    const oldZoom = state.zoom;
    const newZoom = Math.min(state.fitZoom * 5.0, oldZoom * 1.3);
    const cx = (vp.scrollLeft + vp.clientWidth / 2) / oldZoom;
    const cy = (vp.scrollTop + vp.clientHeight / 2) / oldZoom;
    state.zoom = newZoom;
    applyZoomDisplay();
    vp.scrollLeft = Math.max(0, cx * newZoom - vp.clientWidth / 2);
    vp.scrollTop = Math.max(0, cy * newZoom - vp.clientHeight / 2);
  });

  el.btnZoomOut.addEventListener('click', () => {
    const vp = el.canvasViewport;
    const oldZoom = state.zoom;
    const newZoom = Math.max(state.fitZoom * 0.4, oldZoom / 1.3);
    const cx = (vp.scrollLeft + vp.clientWidth / 2) / oldZoom;
    const cy = (vp.scrollTop + vp.clientHeight / 2) / oldZoom;
    state.zoom = newZoom;
    applyZoomDisplay();
    vp.scrollLeft = Math.max(0, cx * newZoom - vp.clientWidth / 2);
    vp.scrollTop = Math.max(0, cy * newZoom - vp.clientHeight / 2);
  });

  el.btnZoomFit.addEventListener('click', () => {
    computeFitZoom();
    applyZoomDisplay();
    el.canvasViewport.scrollLeft = 0;
    el.canvasViewport.scrollTop = 0;
  });

  // Touchpad pinch-zoom ve Ctrl + Fare tekerleği (imleç odaklı)
  el.canvasViewport.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey) || !currentPage()) return;
    e.preventDefault();
    const vp = el.canvasViewport;
    const vpRect = vp.getBoundingClientRect();
    const oldZoom = state.zoom;
    const factor = Math.exp(-e.deltaY * 0.008);
    const newZoom = Math.max(state.fitZoom * 0.4, Math.min(state.fitZoom * 5.0, oldZoom * factor));
    const anchorX = (e.clientX - vpRect.left + vp.scrollLeft) / oldZoom;
    const anchorY = (e.clientY - vpRect.top + vp.scrollTop) / oldZoom;
    state.zoom = newZoom;
    applyZoomDisplay();
    vp.scrollLeft = Math.max(0, anchorX * newZoom - (e.clientX - vpRect.left));
    vp.scrollTop = Math.max(0, anchorY * newZoom - (e.clientY - vpRect.top));
  }, { passive: false });

  window.addEventListener('resize', () => {
    if (currentPage()) {
      computeFitZoom();
      applyZoomDisplay();
    }
  });

  // ---- Kalite ----
  [el.btnQualityStd, el.btnQualityHigh].forEach((btn) => {
    btn.addEventListener('click', () => {
      state.quality = parseFloat(btn.dataset.quality);
      el.btnQualityStd.classList.toggle('active', btn === el.btnQualityStd);
      el.btnQualityHigh.classList.toggle('active', btn === el.btnQualityHigh);
    });
  });

  // ---- Mobil Panel ----
  el.btnTogglePanel.addEventListener('click', () => el.sidePanel.classList.toggle('open'));
  el.btnClosePanel.addEventListener('click', () => el.sidePanel.classList.remove('open'));
  el.exportStatus.addEventListener('click', () => {
    if (window.innerWidth <= 820) el.sidePanel.classList.toggle('open');
  });

  // ---- Dışa Aktarma & Paylaşım ----
  el.btnExportPdf.addEventListener('click', async () => {
    const selected = state.pages.filter((p) => p.selected);
    if (!selected.length) {
      toast('Dışa aktarmak için en az bir sayfa seçin.', 'error');
      return;
    }
    showLoading('Güvenli PDF oluşturuluyor...');
    try {
      const blob = await window.MaskExporter.exportSafePdfBlob(
        selected,
        state.quality,
        (cur, tot) => showLoading(`Güvenli PDF oluşturuluyor (${cur}/${tot})...`)
      );
      const name = window.MaskExporter.buildOutputName(state.fileName, 'pdf');
      window.MaskExporter.downloadBlob(blob, name);
      toast('Metinsiz güvenli PDF indirildi.', 'success');
    } catch (err) {
      console.error(err);
      toast(err.message || 'PDF oluşturulamadı.', 'error');
    } finally {
      hideLoading();
    }
  });

  el.btnExportPng.addEventListener('click', async () => {
    const page = currentPage();
    if (!page) return;
    showLoading('PNG hazırlanıyor...');
    try {
      const blob = await window.MaskExporter.exportImageBlob(page.canvas, page.masks, 'png');
      const name = window.MaskExporter.buildOutputName(state.fileName, 'png');
      window.MaskExporter.downloadBlob(blob, name);
      toast('PNG indirildi (EXIF temizlendi).', 'success');
    } catch (err) {
      toast(err.message || 'PNG oluşturulamadı.', 'error');
    } finally {
      hideLoading();
    }
  });

  el.btnExportJpg.addEventListener('click', async () => {
    const page = currentPage();
    if (!page) return;
    showLoading('JPG hazırlanıyor...');
    try {
      const blob = await window.MaskExporter.exportImageBlob(page.canvas, page.masks, 'jpg', state.quality);
      const name = window.MaskExporter.buildOutputName(state.fileName, 'jpg');
      window.MaskExporter.downloadBlob(blob, name);
      toast('JPG indirildi (EXIF temizlendi).', 'success');
    } catch (err) {
      toast(err.message || 'JPG oluşturulamadı.', 'error');
    } finally {
      hideLoading();
    }
  });

  el.btnCopyClipboard.addEventListener('click', async () => {
    const page = currentPage();
    if (!page) return;
    showLoading('Panoya kopyalanıyor...');
    try {
      const blob = await window.MaskExporter.exportImageBlob(page.canvas, page.masks, 'png');
      await window.MaskExporter.copyImageToClipboard(blob);
      toast('Maskeli görsel panoya kopyalandı! Ctrl+V ile yapıştırabilirsiniz.', 'success');
    } catch (err) {
      toast(err.message || 'Panoya kopyalanamadı.', 'error');
    } finally {
      hideLoading();
    }
  });

  el.btnShare.addEventListener('click', async () => {
    const page = currentPage();
    if (!page) return;
    try {
      let fileToShare;
      if (state.fileType === 'pdf' && state.pages.filter((p) => p.selected).length > 1) {
        showLoading('Güvenli PDF paylaşım için hazırlanıyor...');
        const blob = await window.MaskExporter.exportSafePdfBlob(
          state.pages.filter((p) => p.selected),
          state.quality
        );
        const name = window.MaskExporter.buildOutputName(state.fileName, 'pdf');
        fileToShare = new File([blob], name, { type: 'application/pdf' });
      } else {
        showLoading('Görsel paylaşım için hazırlanıyor...');
        const blob = await window.MaskExporter.exportImageBlob(page.canvas, page.masks, 'png');
        const name = window.MaskExporter.buildOutputName(state.fileName, 'png');
        fileToShare = new File([blob], name, { type: 'image/png' });
      }
      hideLoading();
      await window.MaskExporter.shareFiles([fileToShare], 'Maskeli Belge');
    } catch (err) {
      hideLoading();
      if (err && err.name === 'AbortError') return;
      toast(err.message || 'Paylaşım desteklenmiyor; İndir butonunu kullanın.', 'error');
    }
  });

  // ---- Dosya Açma, Sürükle-Bırak ve Ctrl+V ----
  function closeOpenMenu() {
    el.openMenu.hidden = true;
    el.btnOpenMenu.setAttribute('aria-expanded', 'false');
  }

  el.btnPickImage.addEventListener('click', () => el.imageInput.click());
  el.btnPickPdf.addEventListener('click', () => el.pdfInput.click());

  el.btnOpenMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = el.openMenu.hidden;
    if (opening) {
      const rect = el.btnOpenMenu.getBoundingClientRect();
      el.openMenu.style.top = (rect.bottom + 6) + 'px';
      el.openMenu.style.left = Math.max(8, rect.left) + 'px';
      el.openMenu.hidden = false;
      el.btnOpenMenu.setAttribute('aria-expanded', 'true');
    } else {
      closeOpenMenu();
    }
  });

  el.btnMenuImage.addEventListener('click', () => {
    closeOpenMenu();
    el.imageInput.click();
  });

  el.btnMenuPdf.addEventListener('click', () => {
    closeOpenMenu();
    el.pdfInput.click();
  });

  document.addEventListener('click', (e) => {
    if (!el.openMenu.hidden && !el.openMenu.contains(e.target) && e.target !== el.btnOpenMenu) {
      closeOpenMenu();
    }
  });

  [el.imageInput, el.pdfInput].forEach((input) => {
    input.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) handleFile(file);
    });
  });

  ['dragenter', 'dragover'].forEach((evtName) => {
    window.addEventListener(evtName, (e) => {
      e.preventDefault();
      el.dropzoneCard.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evtName) => {
    window.addEventListener(evtName, (e) => {
      e.preventDefault();
      el.dropzoneCard.classList.remove('drag-over');
    });
  });

  window.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  window.addEventListener('paste', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const items = (e.clipboardData && e.clipboardData.items) || [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          handleFile(new File([blob], 'ekran-goruntusu.png', { type: blob.type }));
          return;
        }
      }
    }
  });

  // ---- Klavye Kısayolları ----
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedMaskId != null) {
      e.preventDefault();
      deleteMask(state.selectedMaskId);
    }
  });

  // ---- Service Worker Kaydı (Çevrimdışı PWA) ----
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service Worker kaydı başarısız:', err);
      });
    });
  }

  initTheme();
})();
