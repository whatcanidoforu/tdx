// ============================================================
// get-image-rgb.js — 获取图片的 RGB 像素数组（浏览器环境）
// ------------------------------------------------------------
// 用法（ES Module）：
//
//   <script type="module">
//     import { getImageRGB, getPixel, rgbToHex } from './get-image-rgb.js';
//
//     const { width, height, rgb } = await getImageRGB('./test.png');
//     console.log(width, height, rgb.length);
//     console.log('(0,0) 像素:', rgb[0], rgb[1], rgb[2]);
//   </script>
//
// 支持的图片来源：
//   - URL 字符串（同源，或跨域且服务器返回 Access-Control-Allow-Origin）
//   - File / Blob（如 input[type=file] 选中的文件）
//   - HTMLImageElement / ImageBitmap / HTMLCanvasElement / OffscreenCanvas
// ============================================================

/** 加载图片源为可绘制对象 */
export async function loadImage(source, crossOrigin = 'anonymous') {
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    if (!source.complete) await source.decode();
    return source;
  }
  if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
    return source;
  }
  if (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) {
    return source;
  }
  if (typeof OffscreenCanvas !== 'undefined' && source instanceof OffscreenCanvas) {
    return source;
  }
  if (typeof source === 'string') {
    const img = new Image();
    img.crossOrigin = crossOrigin; // 必须在设置 src 之前
    img.src = source;
    await img.decode();
    return img;
  }
  if (source instanceof Blob) {
    const url = URL.createObjectURL(source);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  throw new TypeError('不支持的图片源类型');
}

/**
 * 获取图片的 RGB 像素数组
 * @param {string|Blob|HTMLImageElement|ImageBitmap|HTMLCanvasElement} source
 * @param {object} [options]
 * @param {number}  [options.width]                输出宽度（默认原图宽）
 * @param {number}  [options.height]               输出高度（默认原图高）
 * @param {'flat'|'rgba'|'2d'|'objects'} [options.format='flat']
 *        - 'flat'    → Uint8Array [r0,g0,b0, r1,g1,b1, ...]（最常用，最省内存）
 *        - 'rgba'    → Uint8Array [r0,g0,b0,a0, r1,g1,b1,a1, ...]
 *        - '2d'      → pixels[y][x] = [r, g, b]
 *        - 'objects' → pixels[] = { x, y, r, g, b }
 * @param {string|null} [options.background=null]  透明像素的填充底色，如 '#fff'
 * @param {boolean} [options.useOffscreen=false]   使用 OffscreenCanvas（适合 Worker）
 * @returns {Promise<{width:number,height:number,rgb?:Uint8Array,rgba?:Uint8Array,pixels?:any[]}>}
 */
export async function getImageRGB(source, options = {}) {
  const {
    width: outW,
    height: outH,
    format = 'flat',
    background = null,
    useOffscreen = false,
  } = options;

  const img = await loadImage(source);
  const srcW = img.naturalWidth ?? img.width;
  const srcH = img.naturalHeight ?? img.height;
  if (!srcW || !srcH) throw new Error('图片尺寸为 0');

  const w = outW ?? srcW;
  const h = outH ?? srcH;

  let canvas, ctx;
  if (useOffscreen && typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(w, h);
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  } else {
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  }

  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.drawImage(img, 0, 0, w, h);

  let data;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch (err) {
    if (err && err.name === 'SecurityError') {
      throw new Error(
        'Canvas 被跨域污染，无法读取像素。请保证图片同源，或服务器返回 ' +
        'Access-Control-Allow-Origin 头并用 crossOrigin="anonymous" 加载。'
      );
    }
    throw err;
  }

  if (typeof img.close === 'function') img.close(); // ImageBitmap 释放

  const pixelCount = w * h;

  if (format === 'rgba') {
    return { width: w, height: h, rgba: new Uint8Array(data) };
  }

  if (format === 'flat') {
    const rgb = new Uint8Array(pixelCount * 3);
    for (let i = 0, j = 0; i < data.length; i += 4) {
      rgb[j++] = data[i];
      rgb[j++] = data[i + 1];
      rgb[j++] = data[i + 2];
    }
    return { width: w, height: h, rgb };
  }

  if (format === '2d') {
    const arr = [];
    for (let y = 0; y < h; y++) {
      const row = [];
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        row.push([data[i], data[i + 1], data[i + 2]]);
      }
      arr.push(row);
    }
    return { width: w, height: h, pixels: arr };
  }

  if (format === 'objects') {
    const arr = new Array(pixelCount);
    let k = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        arr[k++] = { x, y, r: data[i], g: data[i + 1], b: data[i + 2] };
      }
    }
    return { width: w, height: h, pixels: arr };
  }

  throw new Error(`未知 format: ${format}`);
}

// ------------------------------------------------------------
// 辅助函数
// ------------------------------------------------------------

/** 从 flat 数组读取单个像素的 [r, g, b] */
export function getPixel(rgb, width, x, y) {
  const i = (y * width + x) * 3;
  return [rgb[i], rgb[i + 1], rgb[i + 2]];
}

/** rgb -> '#rrggbb' */
export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}

/** flat RGB → 灰度 Uint8Array（每像素 1 字节） */
export function toGrayscale(rgb) {
  const out = new Uint8Array(rgb.length / 3);
  for (let i = 0, j = 0; i < rgb.length; i += 3) {
    out[j++] = Math.round(
      0.299 * rgb[i] + 0.587 * rgb[i + 1] + 0.114 * rgb[i + 2]
    );
  }
  return out;
}

/** flat RGB → ImageData（可用于回绘到 canvas） */
export function rgbToImageData(rgb, width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, j = 0; i < rgb.length; i += 3) {
    data[j++] = rgb[i];
    data[j++] = rgb[i + 1];
    data[j++] = rgb[i + 2];
    data[j++] = 255;
  }
  return new ImageData(data, width, height);
}

// ------------------------------------------------------------
// 可选：自动示例（在页面 URL 加上 ?rgb-demo 触发）
// 用自己的图片：把 getImageRGB(c, ...) 换成 getImageRGB('your.png')
// ------------------------------------------------------------
async function runDemo() {
  // 用 Canvas 生成一张 4x4 渐变测试图（不依赖任何外部资源）
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 4;
  const ctx = c.getContext('2d');
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = `rgb(${x * 85}, ${y * 85}, 128)`;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const { width, height, rgb } = await getImageRGB(c, { format: 'flat' });
  console.log('图片尺寸:', width, 'x', height);
  console.log('RGB 数组长度:', rgb.length);
  console.log('前 9 个值:', Array.from(rgb.slice(0, 9)));
  const [r, g, b] = getPixel(rgb, width, 0, 0);
  console.log('(0,0) 像素:', [r, g, b], '→', rgbToHex(r, g, b));
}

if (
  typeof window !== 'undefined' &&
  typeof location !== 'undefined' &&
  new URLSearchParams(location.search).has('rgb-demo')
) {
  runDemo().catch(console.error);
}






async function getRGBFromURL(url) {
  const img = new Image();
  img.crossOrigin = 'anonymous'; 
  img.src = url;
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('CORS'));
  });

  const w = img.naturalWidth;
  const h = img.naturalHeight;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);

  let data;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch (e) {
    if (e.name === 'SecurityError') {
      throw new Error('CORS');
    }
    throw e;
  }
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < data.length; i += 4) {
    rgb[j++] = data[i];
    rgb[j++] = data[i + 1];
    rgb[j++] = data[i + 2];
  }

  return { width: w, height: h, rgb };
}

getRGBFromURL('https://psstatic.cdn.bcebos.com/basics/aichat/hot_search_x3_1747880381000.png')
  .then(({ width, height, rgb }) => {
    console.log(`尺寸: ${width}x${height}, RGB 长度: ${rgb.length}, rgb: ${rgb}`);
    console.log('第一个像素:', rgb[0], rgb[1], rgb[2]);
  })
  .catch(err => console.error(err.message));