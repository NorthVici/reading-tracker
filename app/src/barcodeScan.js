// Reading a book's ISBN barcode with the phone camera.
//
// The old scanner used @zxing/browser's decodeFromVideoDevice with its defaults:
// iPhones then give a 640x480 stream, too coarse for a book barcode at a distance
// the lens can focus at, any unexpected decode error silently ended the scan loop,
// and every barcode format was tried. This keeps zxing's decoder but runs our own
// loop: a sharper stream, only book barcode formats, a frame sized to the video
// each time (iOS can swap width/height after starting), the middle band of the
// frame (where the guide box is) tried at full resolution, errors never end it.
// It uses the phone's own BarcodeDetector where there is one (Android Chrome).
// `decodeBarcodePhoto` reads a still photo instead — iPhones take stills at full
// resolution with proper autofocus, so it works when the live view won't.
import { BrowserCodeReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType, MultiFormatReader } from '@zxing/library';

const FORMATS = [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E];

function makeReader() {
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const reader = new MultiFormatReader();
  reader.setHints(hints);
  return reader;
}

// Decode one canvas; null when nothing is found (or anything else goes wrong).
function decodeCanvas(reader, canvas) {
  try {
    return reader.decodeWithState(BrowserCodeReader.createBinaryBitmapFromCanvas(canvas)).getText();
  } catch {
    return null;
  } finally {
    reader.reset();
  }
}

// Draw (part of) a source onto a canvas no wider than maxW and decode it.
// `band` is the share of the height to keep, centred (1 = the whole picture).
function decodeRegion(reader, source, sw, sh, { band = 1, maxW = 1280, rotate = false } = {}) {
  const cropH = Math.round(sh * band);
  const sy = Math.round((sh - cropH) / 2);
  const scale = Math.min(1, maxW / sw);
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(cropH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = rotate ? h : w;
  canvas.height = rotate ? w : h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (rotate) {
    ctx.translate(h, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(source, 0, sy, sw, cropH, 0, 0, w, h);
  return decodeCanvas(reader, canvas);
}

async function nativeDetector() {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
  try {
    const supported = await window.BarcodeDetector.getSupportedFormats();
    const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e'].filter((f) => supported.includes(f));
    return formats.length ? new window.BarcodeDetector({ formats }) : null;
  } catch {
    return null;
  }
}

// Starts the camera in `video` and calls onResult(text) once with the first
// barcode read. Returns { stop }. Throws (rejects) if the camera can't be opened.
export async function startBarcodeScan(video, onResult) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
  });
  let stopped = false;
  let timer = null;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };

  // Ask for continuous autofocus where the camera allows it (ignored elsewhere).
  const [track] = stream.getVideoTracks();
  try {
    const caps = track.getCapabilities?.();
    if (caps?.focusMode?.includes('continuous')) {
      await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
    }
  } catch {
    /* not supported */
  }

  video.setAttribute('playsinline', 'true');
  video.setAttribute('muted', 'true');
  video.muted = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch (err) {
    stop();
    throw err;
  }

  const reader = makeReader();
  const detector = await nativeDetector();
  let attempt = 0;

  const tick = async () => {
    if (stopped) return;
    const w = video.videoWidth;
    const h = video.videoHeight;
    let text = null;
    if (w && h) {
      attempt += 1;
      if (detector) {
        try {
          const codes = await detector.detect(video);
          text = codes[0]?.rawValue || null;
        } catch {
          /* fall through to zxing */
        }
      }
      // Mostly the middle band at full width (where the guide box is); every
      // third try the whole picture, in case the barcode is held off-centre.
      if (!text) {
        text = attempt % 3 === 0
          ? decodeRegion(reader, video, w, h, { band: 1, maxW: 1280 })
          : decodeRegion(reader, video, w, h, { band: 0.4, maxW: 1600 });
      }
    }
    if (stopped) return;
    if (text) {
      stop();
      onResult(text);
      return;
    }
    timer = setTimeout(tick, 120);
  };
  tick();
  return { stop };
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That photo couldn't be opened."));
    };
    img.src = url;
  });
}

// Reads a barcode from a photo file; null if none could be found.
export async function decodeBarcodePhoto(file) {
  const { img, url } = await loadImage(file);
  try {
    const reader = makeReader();
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    // Several sizes (a barcode filling the photo decodes best small, a distant
    // one best large), the middle band, and turned 90° for a barcode photographed
    // sideways.
    const tries = [
      { band: 1, maxW: 1200 },
      { band: 1, maxW: 2000 },
      { band: 0.5, maxW: 2400 },
      { band: 1, maxW: 800 },
      { band: 1, maxW: 1400, rotate: true },
      { band: 1, maxW: 2400, rotate: true },
    ];
    const detector = await nativeDetector();
    if (detector) {
      try {
        const codes = await detector.detect(img);
        if (codes[0]?.rawValue) return codes[0].rawValue;
      } catch {
        /* use zxing */
      }
    }
    for (const t of tries) {
      const text = decodeRegion(reader, img, w, h, t);
      if (text) return text;
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
