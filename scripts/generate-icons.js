import fs from 'fs';
import path from 'path';

// Generate a valid minimal RGBA PNG file
function createSolidColorPng(width, height, r, g, b, a = 255) {
  // We can write a clean SVG and use a simple script or create a solid PNG using zlib
  import('zlib').then(zlib => {
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

    function createChunk(type, data) {
      const length = Buffer.alloc(4);
      length.writeUInt32BE(data.length, 0);
      const chunkType = Buffer.from(type, 'ascii');
      const crcBuffer = Buffer.concat([chunkType, data]);
      
      // CRC32 calculation
      let crc = 0xFFFFFFFF;
      for (let i = 0; i < crcBuffer.length; i++) {
        crc ^= crcBuffer[i];
        for (let j = 0; j < 8; j++) {
          crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
        }
      }
      crc = (crc ^ 0xFFFFFFFF) >>> 0;
      const crcBytes = Buffer.alloc(4);
      crcBytes.writeUInt32BE(crc, 0);
      return Buffer.concat([length, chunkType, data, crcBytes]);
    }

    // IHDR
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // color type RGBA
    ihdr[10] = 0; // compression
    ihdr[11] = 0; // filter
    ihdr[12] = 0; // interlace

    // Raw image data with filter byte 0 at start of each line
    const rowSize = 1 + width * 4;
    const rawData = Buffer.alloc(rowSize * height);
    for (let y = 0; y < height; y++) {
      const offset = y * rowSize;
      rawData[offset] = 0; // filter None
      for (let x = 0; x < width; x++) {
        const px = offset + 1 + x * 4;
        rawData[px] = r;
        rawData[px + 1] = g;
        rawData[px + 2] = b;
        rawData[px + 3] = a;
      }
    }

    const compressed = zlib.deflateSync(rawData);
    const idatChunk = createChunk('IDAT', compressed);
    const ihdrChunk = createChunk('IHDR', ihdr);
    const iendChunk = createChunk('IEND', Buffer.alloc(0));

    const png = Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
    
    fs.mkdirSync('./public', { recursive: true });
    fs.writeFileSync('./public/pwa-192x192.png', png);
    fs.writeFileSync('./public/pwa-512x512.png', png);
    fs.writeFileSync('./public/pwa-maskable-512x512.png', png);
    fs.writeFileSync('./public/apple-touch-icon.png', png);
    fs.writeFileSync('./public/favicon.ico', png);
    console.log('Icons generated successfully');
  });
}

createSolidColorPng(192, 192, 2, 132, 199, 255);
