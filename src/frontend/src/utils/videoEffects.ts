export type EffectType =
  | "none"
  | "grayscale"
  | "posterize"
  | "cartoon"
  | "edge"
  | "halftone";

export interface FineTuneParams {
  brightness: number;
  contrast: number;
  saturation: number;
  opacity: number;
}

function clamp(v: number, min = 0, max = 255): number {
  return Math.max(min, Math.min(max, v));
}

function applyBrightnessContrast(
  r: number,
  g: number,
  b: number,
  brightness: number,
  contrast: number,
): [number, number, number] {
  const bFactor = brightness / 100;
  const cFactor = (contrast + 100) / 100;

  let nr = r / 255;
  let ng = g / 255;
  let nb = b / 255;

  nr += bFactor;
  ng += bFactor;
  nb += bFactor;

  nr = (nr - 0.5) * cFactor + 0.5;
  ng = (ng - 0.5) * cFactor + 0.5;
  nb = (nb - 0.5) * cFactor + 0.5;

  return [clamp(nr * 255), clamp(ng * 255), clamp(nb * 255)];
}

function applySaturation(
  r: number,
  g: number,
  b: number,
  saturation: number,
): [number, number, number] {
  const gray = 0.299 * r + 0.587 * g + 0.114 * b;
  const factor = saturation / 100;
  return [
    clamp(gray + factor * (r - gray)),
    clamp(gray + factor * (g - gray)),
    clamp(gray + factor * (b - gray)),
  ];
}

function applyGrayscale(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const avg = (data[i] + data[i + 1] + data[i + 2]) / 3;
    data[i] = avg;
    data[i + 1] = avg;
    data[i + 2] = avg;
  }
}

function applyPosterize(data: Uint8ClampedArray, levels = 4): void {
  const step = 255 / (levels - 1);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.round(Math.round(data[i] / step) * step);
    data[i + 1] = Math.round(Math.round(data[i + 1] / step) * step);
    data[i + 2] = Math.round(Math.round(data[i + 2] / step) * step);
  }
}

function gaussianBlur(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray {
  const kernel = [1, 2, 1, 2, 4, 2, 1, 2, 1];
  const kernelSum = 16;
  const result = new Uint8ClampedArray(data.length);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let k = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const px = clamp(x + kx, 0, width - 1);
          const py = clamp(y + ky, 0, height - 1);
          const idx = (py * width + px) * 4;
          r += data[idx] * kernel[k];
          g += data[idx + 1] * kernel[k];
          b += data[idx + 2] * kernel[k];
          k++;
        }
      }
      const i = (y * width + x) * 4;
      result[i] = r / kernelSum;
      result[i + 1] = g / kernelSum;
      result[i + 2] = b / kernelSum;
      result[i + 3] = data[i + 3];
    }
  }
  return result;
}

function sobelEdge(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray {
  const result = new Uint8ClampedArray(data.length);
  const kx = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
  const ky = [-1, -2, -1, 0, 0, 0, 1, 2, 1];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let gx = 0;
      let gy = 0;
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const px = clamp(x + dx, 0, width - 1);
          const py = clamp(y + dy, 0, height - 1);
          const idx = (py * width + px) * 4;
          const gray = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
          gx += gray * kx[k];
          gy += gray * ky[k];
          k++;
        }
      }
      const mag = clamp(Math.sqrt(gx * gx + gy * gy));
      const i = (y * width + x) * 4;
      result[i] = mag;
      result[i + 1] = mag;
      result[i + 2] = mag;
      result[i + 3] = 255;
    }
  }
  return result;
}

function applyCartoon(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): void {
  const posterized = new Uint8ClampedArray(data);
  applyPosterize(posterized, 5);
  const blurred = gaussianBlur(data, width, height);
  const edges = sobelEdge(blurred, width, height);
  for (let i = 0; i < data.length; i += 4) {
    const edge = edges[i] / 255;
    data[i] = posterized[i] * (1 - edge * 0.8);
    data[i + 1] = posterized[i + 1] * (1 - edge * 0.8);
    data[i + 2] = posterized[i + 2] * (1 - edge * 0.8);
  }
}

function applyEdgeDetection(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): void {
  const blurred = gaussianBlur(data, width, height);
  const edges = sobelEdge(blurred, width, height);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = edges[i];
    data[i + 1] = edges[i + 1];
    data[i + 2] = edges[i + 2];
  }
}

function applyHalftone(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): void {
  const cellSize = 8;
  const result = new Uint8ClampedArray(data.length);

  for (let i = 0; i < result.length; i += 4) {
    result[i] = 255;
    result[i + 1] = 255;
    result[i + 2] = 255;
    result[i + 3] = 255;
  }

  for (let cy = 0; cy < height; cy += cellSize) {
    for (let cx = 0; cx < width; cx += cellSize) {
      let brightness = 0;
      let count = 0;
      for (let dy = 0; dy < cellSize && cy + dy < height; dy++) {
        for (let dx = 0; dx < cellSize && cx + dx < width; dx++) {
          const idx = ((cy + dy) * width + (cx + dx)) * 4;
          brightness += (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
          count++;
        }
      }
      brightness /= count;

      const radius = ((255 - brightness) / 255) * (cellSize / 2);
      const centerX = cx + cellSize / 2;
      const centerY = cy + cellSize / 2;

      for (let dy = 0; dy < cellSize && cy + dy < height; dy++) {
        for (let dx = 0; dx < cellSize && cx + dx < width; dx++) {
          const dist = Math.sqrt(
            (cx + dx - centerX) ** 2 + (cy + dy - centerY) ** 2,
          );
          if (dist <= radius) {
            const idx = ((cy + dy) * width + (cx + dx)) * 4;
            result[idx] = 0;
            result[idx + 1] = 0;
            result[idx + 2] = 0;
            result[idx + 3] = 255;
          }
        }
      }
    }
  }

  for (let i = 0; i < data.length; i++) {
    data[i] = result[i];
  }
}

export function applyEffect(
  imageData: ImageData,
  effect: EffectType,
  fineTune: FineTuneParams,
): ImageData {
  const { data, width, height } = imageData;
  const processed = new Uint8ClampedArray(data);

  switch (effect) {
    case "grayscale":
      applyGrayscale(processed);
      break;
    case "posterize":
      applyPosterize(processed);
      break;
    case "cartoon":
      applyCartoon(processed, width, height);
      break;
    case "edge":
      applyEdgeDetection(processed, width, height);
      break;
    case "halftone":
      applyHalftone(processed, width, height);
      break;
    default:
      break;
  }

  for (let i = 0; i < processed.length; i += 4) {
    let r = processed[i];
    let g = processed[i + 1];
    let b = processed[i + 2];

    [r, g, b] = applySaturation(r, g, b, fineTune.saturation);
    [r, g, b] = applyBrightnessContrast(
      r,
      g,
      b,
      fineTune.brightness,
      fineTune.contrast,
    );

    processed[i] = r;
    processed[i + 1] = g;
    processed[i + 2] = b;
    processed[i + 3] = Math.round((fineTune.opacity / 100) * 255);
  }

  return new ImageData(processed, width, height);
}
