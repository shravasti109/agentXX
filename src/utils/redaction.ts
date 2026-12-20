import type { RedactionBox } from '../types.ts';

/**
 * Loads an image URL/dataUrl into an HTMLImageElement.
 */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for privacy redaction.'));
    img.src = src;
  });
}

/**
 * Converts a local URL (e.g. /src/assets/images/...) or file into a JPEG data URL
 * so it can be sent cleanly to the server-side Gemini Vision pipeline.
 */
export async function imageUrlToDataUrl(url: string, maxDim = 1024): Promise<string> {
  const img = await loadImage(url);
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/**
 * Applies real blur redaction over detected faces and vehicle license plates.
 */
export async function applyPrivacyRedaction(
  imageDataUrl: string,
  boxes: RedactionBox[]
): Promise<{ redactedDataUrl: string; facesBlurred: number; platesBlurred: number }> {
  const img = await loadImage(imageDataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.drawImage(img, 0, 0);

  let facesBlurred = 0;
  let platesBlurred = 0;

  for (const box of boxes) {
    const x = Math.max(0, Math.floor((box.xmin / 1000) * img.width));
    const y = Math.max(0, Math.floor((box.ymin / 1000) * img.height));
    const w = Math.max(12, Math.floor(((box.xmax - box.xmin) / 1000) * img.width));
    const h = Math.max(12, Math.floor(((box.ymax - box.ymin) / 1000) * img.height));

    // Apply strong clipped Gaussian blur + soft tint for clear visual verification
    ctx.save();
    ctx.beginPath();
    if (box.type === 'face') {
      ctx.ellipse(x + w / 2, y + h / 2, w / 2 + 4, h / 2 + 4, 0, 0, Math.PI * 2);
      facesBlurred += 1;
    } else {
      ctx.rect(x - 3, y - 3, w + 6, h + 6);
      platesBlurred += 1;
    }
    ctx.clip();
    ctx.filter = 'blur(18px)';
    ctx.drawImage(img, 0, 0);
    ctx.filter = 'none';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
    ctx.restore();

    // Subtle crisp border indicating privacy redaction applied
    ctx.save();
    ctx.strokeStyle = box.type === 'face' ? 'rgba(255,255,255,0.8)' : 'rgba(250,204,21,0.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  return {
    redactedDataUrl: canvas.toDataURL('image/jpeg', 0.88),
    facesBlurred,
    platesBlurred,
  };
}
