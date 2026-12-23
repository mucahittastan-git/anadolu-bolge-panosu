/// <reference lib="webworker" />
/** Gösterge fotoğrafındaki yazıları telefonda okur: PP-OCRv6 modelleri (PaddleOCR, Apache-2.0; scripts/build_ocr_modeli.py), onnxruntime-web (MIT). Fotoğraf dışarı gönderilmez. */
import * as ort from 'onnxruntime-web/wasm';
import { init, setOCREnv } from 'esearch-ocr';
import dic from '../data/ocr/dic.txt?raw';
import type { OcrToken } from './odoPick';

ort.env.wasm.numThreads = 1;   // çok çekirdek için gereken başlıkları GitHub Pages vermiyor
setOCREnv({ canvas: (w: number, h: number) => new OffscreenCanvas(w, h) });

export interface OdoFiles { wasm: ArrayBuffer; det: ArrayBuffer; rec: ArrayBuffer }
function load({ wasm, det, rec }: OdoFiles) {
  ort.env.wasm.wasmBinary = wasm;
  return init({ ort, det: { input: det }, rec: { input: rec, decodeDic: dic } });
}
let engine: ReturnType<typeof load> | undefined;

/** Yazı arama 1280 px'te yapılır; bulunan yazılar asıl çözünürlükten kesilir ki uzaktan çekilen gösterge de okunsun */
const DET_SIZE = 1280;
function resize(img: ImageData) {
  const k = Math.max(img.width, img.height) / DET_SIZE;
  const src = new OffscreenCanvas(img.width, img.height);
  src.getContext('2d')!.putImageData(img, 0, 0);
  const c = new OffscreenCanvas(Math.round(img.width / k), Math.round(img.height / k));
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return { small: g.getImageData(0, 0, c.width, c.height), k };
}

type Boxes = Awaited<ReturnType<Awaited<ReturnType<typeof load>>['det']>>;
/** Bulunan yazıyı kenarlarından biraz pay bırakarak yeniden keser; dar kesimde baştaki "1" ya da son hane kayboluyordu */
function recrop(img: ImageData, k: number, boxes: Boxes, padX: number, padY: number): Boxes {
  const src = new OffscreenCanvas(img.width, img.height);
  src.getContext('2d')!.putImageData(img, 0, 0);
  return boxes.map((b) => {
    const [a, c, , d] = b.box.map(([x, y]) => [x * k, y * k]) as Boxes[0]['box'];
    const w = Math.hypot(c[0] - a[0], c[1] - a[1]), h = Math.hypot(d[0] - a[0], d[1] - a[1]);
    if (w < h || h < 4) return b;   // dikey ya da çok küçük yazı
    const px = h * padX, py = h * padY;
    const cv = new OffscreenCanvas(Math.round(w + 2 * px), Math.round(h + 2 * py));
    const g = cv.getContext('2d')!;
    g.translate(px, py);
    g.rotate(-Math.atan2(c[1] - a[1], c[0] - a[0]));
    g.drawImage(src, -a[0], -a[1]);
    return { ...b, img: g.getImageData(0, 0, cv.width, cv.height) };
  });
}

self.onmessage = async (e: MessageEvent<{ id: number; img?: ImageData; files?: OdoFiles }>) => {
  const { id, img, files } = e.data;
  try {
    if (files) engine = load(files);
    const ocr = await engine!;
    let tokens: OcrToken[] = [];
    if (img) {
      const { small, k } = resize(img);
      const boxes = await ocr.det(small);
      const read = async (bs: Boxes, px: number, py: number) => (bs.length ? ocr.rec(recrop(img, k, bs, px, py)) : []);
      tokens = (await read(boxes, 0.35, 0.2)).map((t) => ({ text: t.text, mean: t.mean, box: t.box, again: [] }));
      // KM olabilecek yazılar iki farklı kesimle yeniden okunur; okumalar tutmazsa sonuç "emin değil" sayılır
      const numeric = tokens.filter((t) => (t.text.match(/\d/g) ?? []).length >= 3);
      const again = boxes.filter((b) => numeric.some((t) => t.box === b.box));
      for (const [px, py] of [[0.7, 0.08], [0.35, 0.08]] as const) {
        for (const t of await read(again, px, py)) tokens.find((x) => x.box === t.box)?.again.push({ text: t.text, mean: t.mean });
      }
    }
    self.postMessage({ id, tokens });
  } catch (err) {
    self.postMessage({ id, error: String((err as Error)?.message ?? err) });
  }
};
