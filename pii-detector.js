(function (global) {
  'use strict';

  function isValidTCKN(raw) {
    const digits = String(raw).replace(/\D/g, '');
    if (!/^[1-9]\d{10}$/.test(digits)) return false;
    const d = digits.split('').map(Number);
    const oddSum = d[0] + d[2] + d[4] + d[6] + d[8];
    const evenSum = d[1] + d[3] + d[5] + d[7];
    const d10 = ((oddSum * 7 - evenSum) % 10 + 10) % 10;
    if (d[9] !== d10) return false;
    const sum10 = d.slice(0, 10).reduce((a, b) => a + b, 0);
    return d[10] === sum10 % 10;
  }

  function isValidLuhn(raw) {
    const digits = String(raw).replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) return false;
    let sum = 0;
    let alt = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let n = parseInt(digits[i], 10);
      if (alt) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  }

  function isValidTurkishIBAN(raw) {
    const cleaned = String(raw).replace(/\s+/g, '').toUpperCase();
    if (!/^TR\d{24}$/.test(cleaned)) return false;
    const rearranged = cleaned.slice(4) + cleaned.slice(0, 4);
    let remainder = 0;
    for (let i = 0; i < rearranged.length; i++) {
      const ch = rearranged.charCodeAt(i);
      const val = ch >= 65 && ch <= 90 ? String(ch - 55) : rearranged[i];
      for (let j = 0; j < val.length; j++) {
        remainder = (remainder * 10 + parseInt(val[j], 10)) % 97;
      }
    }
    return remainder === 1;
  }

  const PATTERNS = [
    {
      type: 'iban',
      label: '[IBAN]',
      regex: /\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b|\bTR\d{24}\b/gi,
      validate: (m) => isValidTurkishIBAN(m)
    },
    {
      type: 'email',
      label: '[E-POSTA]',
      regex: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
      validate: () => true
    },
    {
      type: 'card',
      label: '[KART]',
      regex: /\b(?:\d[ -]*?){16}\b/g,
      validate: (m) => {
        const d = m.replace(/\D/g, '');
        return d.length === 16 && isValidLuhn(d);
      }
    },
    {
      type: 'tckn',
      label: '[TC]',
      regex: /(?<!\d)[1-9]\d{10}(?!\d)/g,
      validate: (m) => isValidTCKN(m)
    },
    {
      type: 'phone',
      label: '[TELEFON]',
      regex: /(?:\+90[\s-]?)?0?5\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/g,
      validate: (m) => {
        const d = m.replace(/\D/g, '');
        return d.length === 10 || d.length === 11 || d.length === 12;
      }
    }
  ];

  function detectInText(text) {
    if (!text) return [];
    const candidates = [];

    for (const pat of PATTERNS) {
      pat.regex.lastIndex = 0;
      let match;
      while ((match = pat.regex.exec(text)) !== null) {
        const value = match[0];
        if (!pat.validate(value)) continue;
        candidates.push({
          type: pat.type,
          label: pat.label,
          value: value.trim(),
          start: match.index,
          end: match.index + value.length
        });
      }
    }

    // Çakışmaları temizle: uzun ve yüksek öncelikli eşleşmeleri koru
    candidates.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
    const results = [];
    for (const c of candidates) {
      const overlaps = results.some((r) => !(c.end <= r.start || c.start >= r.end));
      if (!overlaps) results.push(c);
    }
    return results;
  }

  /**
   * pdf.js sayfa metin katmanından kişisel verileri ve piksel/viewport koordinatlarını bulur.
   */
  async function detectInPdfPage(pdfPage, viewport, pdfjsLib) {
    const textContent = await pdfPage.getTextContent();
    const items = textContent.items || [];
    if (!items.length) return [];

    // Satır bazlı gruplama (aynı y ekseninde yakın metin öğelerini birleştir)
    const positioned = [];
    for (const item of items) {
      if (!item.str || !item.str.trim()) continue;
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(item.height * viewport.scale) || 12;
      const x = tx[4];
      const baselineY = tx[5];
      const width = item.width * viewport.scale;
      const y = baselineY - fontHeight * 0.88;
      const height = fontHeight * 1.15;
      positioned.push({
        str: item.str,
        x,
        y,
        width: Math.max(width, 4),
        height: Math.max(height, 8),
        baselineY
      });
    }

    // Satırlara ayır
    positioned.sort((a, b) => a.baselineY - b.baselineY || a.x - b.x);
    const lines = [];
    for (const p of positioned) {
      const lastLine = lines[lines.length - 1];
      if (lastLine && Math.abs(lastLine.baselineY - p.baselineY) <= Math.max(6, p.height * 0.5)) {
        lastLine.items.push(p);
      } else {
        lines.push({ baselineY: p.baselineY, items: [p] });
      }
    }

    const found = [];
    const padX = 3;
    const padY = 2;

    for (const line of lines) {
      line.items.sort((a, b) => a.x - b.x);
      let lineText = '';
      const segments = [];

      for (let i = 0; i < line.items.length; i++) {
        const it = line.items[i];
        if (i > 0) {
          const prev = line.items[i - 1];
          const gap = it.x - (prev.x + prev.width);
          if (gap > 1.5 && !lineText.endsWith(' ') && !it.str.startsWith(' ')) {
            lineText += ' ';
          }
        }
        const start = lineText.length;
        lineText += it.str;
        const end = lineText.length;
        segments.push({ start, end, item: it });
      }

      const matches = detectInText(lineText);
      for (const m of matches) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;

        for (const seg of segments) {
          if (seg.end <= m.start || seg.start >= m.end) continue;
          const it = seg.item;
          const len = Math.max(1, seg.end - seg.start);
          const localStart = Math.max(0, m.start - seg.start) / len;
          const localEnd = Math.min(len, m.end - seg.start) / len;
          const sx = it.x + it.width * localStart;
          const ex = it.x + it.width * localEnd;
          minX = Math.min(minX, sx);
          maxX = Math.max(maxX, ex);
          minY = Math.min(minY, it.y);
          maxY = Math.max(maxY, it.y + it.height);
        }

        if (minX < maxX && minY < maxY) {
          found.push({
            type: m.type,
            label: m.label,
            value: m.value,
            x: Math.max(0, minX - padX),
            y: Math.max(0, minY - padY),
            w: (maxX - minX) + padX * 2,
            h: (maxY - minY) + padY * 2
          });
        }
      }
    }

    return found;
  }

  const api = {
    isValidTCKN,
    isValidLuhn,
    isValidTurkishIBAN,
    detectInText,
    detectInPdfPage
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.PIIDetector = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
