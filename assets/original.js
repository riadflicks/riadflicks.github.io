// Keeps your file exactly as exported (no recompression) but removes hidden details
// such as GPS location and camera serial numbers. Colour profile and rotation are kept.
const text = (b, at, n) => String.fromCharCode(...b.subarray(at, at + n));

function orientationOf(seg) { // seg is a whole EXIF APP1 segment
  const v = new DataView(seg.buffer, seg.byteOffset + 10, seg.length - 10), le = v.getUint16(0) === 0x4949;
  const ifd = v.getUint32(4, le);
  for (let i = 0; i < v.getUint16(ifd, le); i++) {
    const at = ifd + 2 + i * 12;
    if (v.getUint16(at, le) === 0x0112) return v.getUint16(at + 8, le);
  }
  return 1;
}

// A tiny EXIF block holding only the rotation
const rotationOnly = o => new Uint8Array([0xFF, 0xE1, 0, 34, 69, 120, 105, 102, 0, 0, 77, 77, 0, 42, 0, 0, 0, 8, 0, 1, 1, 18, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);

function cleanJpeg(b) {
  const keep = [b.subarray(0, 2)];
  let i = 2, turn = 1;
  while (i + 1 < b.length) {
    if (b[i] !== 0xFF) throw new Error('damaged file');
    const marker = b[i + 1];
    if (marker === 0xFF) { i++; continue; }
    if (marker === 0xD9) { keep.push(b.subarray(i, i + 2)); break; } // anything after the end is dropped
    const end = i + 2 + (b[i + 2] << 8 | b[i + 3]);
    const seg = b.subarray(i, end);
    if (marker === 0xE1 && text(b, i + 4, 4) === 'Exif') { try { turn = orientationOf(seg); } catch {} }
    const hidden = marker === 0xE1 || marker === 0xED || marker === 0xFE || (marker === 0xE2 && text(b, i + 4, 3) === 'MPF');
    if (!hidden) keep.push(seg);
    i = end;
    if (marker === 0xDA) { // picture data runs until the next real marker
      let j = i;
      while (j + 1 < b.length && !(b[j] === 0xFF && b[j + 1] !== 0 && b[j + 1] !== 0xFF && (b[j + 1] < 0xD0 || b[j + 1] > 0xD7))) j++;
      keep.push(b.subarray(i, j)); i = j;
    }
  }
  if (turn > 1 && turn < 9) keep.splice(1, 0, rotationOnly(turn));
  return new Blob(keep, { type: 'image/jpeg' });
}

function cleanPng(b) {
  const keep = [b.subarray(0, 8)], v = new DataView(b.buffer, b.byteOffset);
  for (let i = 8; i + 12 <= b.length;) {
    const end = i + 12 + v.getUint32(i);
    if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(text(b, i + 4, 4))) keep.push(b.subarray(i, end));
    i = end;
  }
  return new Blob(keep, { type: 'image/png' });
}

// Returns null for other formats, which are then saved as a top-quality JPEG
async function originalFile(file) {
  const b = new Uint8Array(await file.arrayBuffer());
  if (b[0] === 0xFF && b[1] === 0xD8) return { blob: cleanJpeg(b), ext: 'jpg' };
  if (b[0] === 0x89 && text(b, 1, 3) === 'PNG') return { blob: cleanPng(b), ext: 'png' };
  return null;
}

// The day the camera took the picture, as "2026-10-16" (read before the details are removed)
async function shotDate(file) {
  try {
    const b = new Uint8Array(await file.slice(0, 262144).arrayBuffer());
    for (let i = 2; b[0] === 0xFF && b[1] === 0xD8 && i + 10 < b.length && b[i] === 0xFF && b[i + 1] !== 0xDA; i += 2 + (b[i + 2] << 8 | b[i + 3])) {
      if (b[i + 1] !== 0xE1 || text(b, i + 4, 4) !== 'Exif') continue;
      const t = i + 10, v = new DataView(b.buffer, t), le = v.getUint16(0) === 0x4949;
      const find = (ifd, want) => {
        for (let n = 0; n < v.getUint16(ifd, le); n++) if (v.getUint16(ifd + 2 + n * 12, le) === want) return v.getUint32(ifd + 10 + n * 12, le);
      };
      const sub = find(v.getUint32(4, le), 0x8769), at = sub && find(sub, 0x9003); // when the shutter fired
      const m = at && text(b, t + at, 10).match(/^(\d{4}):(\d\d):(\d\d)$/);
      return m ? m.slice(1).join('-') : '';
    }
  } catch {}
  return '';
}
