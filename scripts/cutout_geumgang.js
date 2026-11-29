import { Jimp } from 'jimp';

async function cutoutGeumgang() {
  const src = await Jimp.read('d:/Metaverse/public/geumgangjwa/geumgang_front.jpg');
  const w = src.bitmap.width;
  const h = src.bitmap.height;
  console.log(`Source image: ${w}x${h}`);

  // Create mask for rock pixels (non-white background, excluding bottom-left watermark area x < 200, y > h - 60)
  const mask = new Uint8Array(w * h);
  let minX = w, maxX = 0, minY = h, maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Exclude bottom-left AI watermark region
      if (x < 220 && y > h - 60) continue;

      const hex = src.getPixelColor(x, y).toString(16).padStart(8, '0');
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const avg = (r + g + b) / 3;

      // White background is ~250-255; rock is dark grey (~40-150) with gold text
      if (avg < 225) {
        mask[y * w + x] = 255;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  console.log(`Rock bounding box: X [${minX}..${maxX}], Y [${minY}..${maxY}]`);
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;

  const out = new Jimp({ width: cropW, height: cropH, color: 0x00000000 });

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = y * w + x;
      if (mask[idx] > 0) {
        // Smooth edge alpha based on pixel brightness & 3x3 neighborhood
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const ny = y + dy;
            const nx = x + dx;
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              if (mask[ny * w + nx] > 0) sum += 1;
            }
          }
        }

        const hex = src.getPixelColor(x, y).toString(16).padStart(8, '0');
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        const avg = (r + g + b) / 3;

        // Soft anti-aliased edge transition for pixels near the white border (avg 175..225)
        let edgeAlpha = 1.0;
        if (avg > 175) {
          edgeAlpha = Math.max(0, (225 - avg) / 50);
        }
        const neighborAlpha = sum / 9;
        const alpha = Math.min(255, Math.round(Math.min(edgeAlpha, neighborAlpha) * 255));

        if (alpha > 0) {
          const color = (r << 24) | (g << 16) | (b << 8) | alpha;
          out.setPixelColor(color >>> 0, x - minX, y - minY);
        }
      }
    }
  }

  await out.write('d:/Metaverse/public/geumgangjwa/geumgang_cutout.png');
  console.log(`Generated Geumgangjwa cutout: ${cropW}x${cropH} (aspect=${(cropW / cropH).toFixed(3)})`);
}

cutoutGeumgang().catch(console.error);
