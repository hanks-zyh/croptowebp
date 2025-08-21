import { useState, useCallback } from 'react';

export const useImageProcessing = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadImage = (sourceUrl: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'Anonymous';
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = sourceUrl;
    });
  };

  const autoCrop = useCallback(async (sourceUrl: string): Promise<string> => {
    setIsLoading(true);
    setError(null);
    try {
      const img = await loadImage(sourceUrl);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not get canvas context');

      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;
      
      let minX = canvas.width, minY = canvas.height, maxX = -1, maxY = -1;

      // Find non-transparent pixels bounds
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const alpha = data[(y * canvas.width + x) * 4 + 3];
          // Consider pixels with an alpha value > 12 (~5% opacity) as content.
          if (alpha > 100) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      
      if (maxX === -1) return sourceUrl; // No content found, return original

      // Crop exactly to the content without padding.
      const width = maxX - minX + 1;
      const height = maxY - minY + 1;
      
      if (width <= 0 || height <= 0) return sourceUrl;

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = width;
      cropCanvas.height = height;
      const cropCtx = cropCanvas.getContext('2d');
      if (!cropCtx) throw new Error('Could not get crop canvas context');
      
      cropCtx.drawImage(canvas, minX, minY, width, height, 0, 0, width, height);

      return cropCanvas.toDataURL('image/png');
    } catch (e) {
      setError('Failed to crop image.');
      console.error(e);
      return '';
    } finally {
      setIsLoading(false);
    }
  }, []);

  const compressToWebP = useCallback(async (sourceUrl: string): Promise<string> => {
    setIsLoading(true);
    setError(null);
    try {
        const img = await loadImage(sourceUrl);
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Could not get canvas context');

        ctx.drawImage(img, 0, 0);
        return canvas.toDataURL('image/webp', 0.8); // 0.8 quality
    } catch(e) {
        setError('Failed to compress image to WebP.');
        console.error(e);
        return '';
    } finally {
        setIsLoading(false);
    }
  }, []);

  return { isLoading, error, autoCrop, compressToWebP };
};
