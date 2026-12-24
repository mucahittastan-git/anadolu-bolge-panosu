/** Gösterge fotoğrafından KM okuma. İş ayrı bir çalışanda yapılır; ekran donmaz. */
import detUrl from '../data/ocr/det.onnx?url';
import recUrl from '../data/ocr/rec.onnx?url';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import OdoWorker from './odo.worker?worker&inline';
import type { OdoFiles } from './odo.worker';
import { pickKm, type OcrToken, type OdoPick } from './odoPick';

let worker: Promise<Worker> | null = null;
let seq = 0;
const waiting = new Map<number, { ok: (t: OcrToken[]) => void; fail: (e: Error) => void }>();

function drop(msg: string) {
  void worker?.then((w) => w.terminate()).catch(() => {});
  worker = null;
  waiting.forEach((w) => w.fail(new Error(msg)));
  waiting.clear();
}

const bytes = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Dosya indirilemedi (${r.status})`);
  return r.arrayBuffer();
};

function post(w: Worker, msg: { img?: ImageData; files?: OdoFiles }, transfer: Transferable[] = []): Promise<OcrToken[]> {
  const id = ++seq;
  return new Promise((ok, fail) => { waiting.set(id, { ok, fail }); w.postMessage({ id, ...msg }, transfer); });
}

/**
 * Dosyaları sayfa indirir, çalışana verir: çalışanın kendi istekleri /kurye kapsamındaki servis çalışanından geçmez,
 * çevrimdışı saklanmazdı. Aynı nedenle çalışanın kodu da bu dosyanın içindedir (inline).
 */
async function start(): Promise<Worker> {
  const [wasm, det, rec] = await Promise.all([bytes(wasmUrl), bytes(detUrl), bytes(recUrl)]);
  const w = new OdoWorker();
  w.onmessage = (e: MessageEvent<{ id: number; tokens?: OcrToken[]; error?: string }>) => {
    const x = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    if (e.data.tokens) x?.ok(e.data.tokens); else x?.fail(new Error(e.data.error));
  };
  w.onerror = () => drop('OCR başlatılamadı');
  await post(w, { files: { wasm, det, rec } }, [wasm, det, rec]);
  return w;
}
const engine = () => (worker ??= start().catch((e) => { worker = null; throw e; }));

/** Modelleri önceden indirir; kurye fotoğrafı çekene kadar hazır olsun */
export const warmUpOdo = () => { engine().catch(() => { /* fotoğraf çekilince yeniden denenir */ }); };

async function toImageData(src: string, max = 2560): Promise<ImageData> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height);
}

const readTokens = async (src: string) => { const img = await toImageData(src); return post(await engine(), { img }); };

/** Fotoğraftaki KM; sayaç bulunamazsa null. 45 saniyede bitmezse hata verir, kurye elle yazar. */
export async function readOdometer(src: string, prev: number | null, maxGap?: number): Promise<OdoPick | null> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, no) => { t = setTimeout(() => { drop('Zaman aşımı'); no(new Error('Zaman aşımı')); }, 45_000); });
  try { return pickKm(await Promise.race([readTokens(src), timeout]), prev, maxGap); } finally { clearTimeout(t); }
}
