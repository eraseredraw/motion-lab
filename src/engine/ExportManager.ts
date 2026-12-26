import type { ExportOptions } from '../core/types';
import { buildFilename } from './RecordingManager';

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: ExportOptions['format'] = 'png',
  quality = 0.94,
): Promise<Blob> {
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas snapshot failed'));
    }, mime, quality);
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function exportSnapshot(
  canvas: HTMLCanvasElement,
  options: ExportOptions,
): Promise<{ filename: string; blob: Blob }> {
  const blob = await canvasToBlob(canvas, options.format, options.quality);
  const filename = options.filename ?? buildFilename(options.format, 'motionlab-frame');
  downloadBlob(blob, filename);
  return { filename, blob };
}

export async function exportRecording(blob: Blob, mimeType: string): Promise<string> {
  const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
  const filename = buildFilename(ext, 'motionlab-video');
  downloadBlob(blob, filename);
  return filename;
}
