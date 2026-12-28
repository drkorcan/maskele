(function (global) {
  'use strict';

  function getContrastTextColor(bgColor) {
    if (bgColor === '#ffffff' || bgColor === 'white') return '#111827';
    if (bgColor === '#94a3b8') return '#0f172a';
    return '#f8fafc';
  }

  /**
   * Kaynak canvas'ı kopyalar, maskeleri kalıcı olarak piksellere işler.
   * Tüm gizli metin ve EXIF/metadata verileri bu adımda tamamen yok edilir.
   */
  function renderMaskedCanvas(sourceCanvas, masks) {
    const out = document.createElement('canvas');
    out.width = sourceCanvas.width;
    out.height = sourceCanvas.height;
    const ctx = out.getContext('2d');
    ctx.drawImage(sourceCanvas, 0, 0);

    for (const m of masks) {
      const x = Math.round(m.x);
      const y = Math.round(m.y);
      const w = Math.round(m.w);
      const h = Math.round(m.h);
      if (w <= 0 || h <= 0) continue;

      ctx.fillStyle = m.color || '#000000';
      ctx.fillRect(x, y, w, h);

      if (m.label && m.label.trim()) {
        const text = m.label.trim();
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 2, y + 1, Math.max(0, w - 4), Math.max(0, h - 2));
        ctx.clip();

        let fontSize = Math.max(10, Math.min(h * 0.62, 48));
        ctx.font = `700 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
        const measured = ctx.measureText(text).width;
        const maxWidth = Math.max(10, w - 8);
        if (measured > maxWidth) {
          fontSize = Math.max(8, Math.floor((fontSize * maxWidth) / measured));
          ctx.font = `700 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
        }

        ctx.fillStyle = getContrastTextColor(m.color || '#000000');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
        ctx.restore();
      }
    }

    return out;
  }

  function canvasToBlob(canvas, mimeType, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Görsel oluşturulamadı.'));
        },
        mimeType,
        quality
      );
    });
  }

  async function exportImageBlob(sourceCanvas, masks, format = 'png', quality = 0.92) {
    const masked = renderMaskedCanvas(sourceCanvas, masks);
    const mime = format === 'jpg' || format === 'jpeg' ? 'image/jpeg' : 'image/png';
    return canvasToBlob(masked, mime, quality);
  }

  /**
   * Yalnızca düzleştirilmiş görsellerden oluşan, sıfır metin katmanlı güvenli PDF üretir.
   */
  async function exportSafePdfBlob(pages, jpegQuality = 0.88, onProgress) {
    if (!global.jspdf || !global.jspdf.jsPDF) {
      throw new Error('PDF kütüphanesi (jsPDF) yüklenemedi.');
    }
    const { jsPDF } = global.jspdf;
    if (!pages.length) {
      throw new Error('Dışa aktarılacak en az bir sayfa seçin.');
    }

    let doc = null;
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      if (onProgress) onProgress(i + 1, pages.length);

      const masked = renderMaskedCanvas(p.canvas, p.masks);
      const imgData = masked.toDataURL('image/jpeg', jpegQuality);

      const w = p.canvas.width;
      const h = p.canvas.height;
      const orientation = w >= h ? 'landscape' : 'portrait';

      if (!doc) {
        doc = new jsPDF({
          orientation,
          unit: 'px',
          format: [w, h],
          compress: true,
          hotfixes: ['px_scaling']
        });
      } else {
        doc.addPage([w, h], orientation);
      }

      doc.addImage(imgData, 'JPEG', 0, 0, w, h, undefined, 'FAST');
    }

    // Metadata temizle
    doc.setProperties({
      title: 'Maskeli Belge',
      subject: '',
      author: '',
      keywords: '',
      creator: 'Maskele PWA'
    });

    return doc.output('blob');
  }

  function buildOutputName(originalName, ext) {
    const base = (originalName || 'belge')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'belge';
    return `${base}-maskeli.${ext}`;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function copyImageToClipboard(blob) {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
      throw new Error('Bu tarayıcı panoya görsel kopyalamayı desteklemiyor.');
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  }

  function canShareFiles(files) {
    return (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files })
    );
  }

  async function shareFiles(files, title = 'Maskeli Belge') {
    if (!canShareFiles(files)) {
      throw new Error('Bu cihaz doğrudan dosya paylaşımını desteklemiyor. İndir butonunu kullanabilirsiniz.');
    }
    await navigator.share({ title, files });
  }

  global.MaskExporter = {
    getContrastTextColor,
    renderMaskedCanvas,
    exportImageBlob,
    exportSafePdfBlob,
    buildOutputName,
    downloadBlob,
    copyImageToClipboard,
    canShareFiles,
    shareFiles
  };
})(window);
