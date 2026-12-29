import Tesseract from 'tesseract.js';

export interface OcrResult {
  text: string;
  confidence: number | null;
}

export async function extractLocalText(
  file: File,
  onProgress?: (pct: number) => void
): Promise<OcrResult> {
  if (
    file.type.startsWith('text/') ||
    file.name.toLowerCase().endsWith('.txt') ||
    file.name.toLowerCase().endsWith('.csv')
  ) {
    const raw = await file.text();
    onProgress?.(100);
    return { text: raw.slice(0, 15000), confidence: 100 };
  }

  if (file.type.startsWith('image/')) {
    const result = await Tesseract.recognize(file, 'ara+eng', {
      logger: (m) => {
        if (m.status === 'recognizing text' && typeof m.progress === 'number') {
          onProgress?.(Math.round(m.progress * 100));
        }
      },
    });
    return {
      text: result.data.text.trim(),
      confidence:
        typeof result.data.confidence === 'number'
          ? Number(result.data.confidence.toFixed(2))
          : null,
    };
  }

  onProgress?.(100);
  return { text: '', confidence: null };
}
