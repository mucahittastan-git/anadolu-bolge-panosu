import { EventEmitter } from 'node:events';

/** Pano değişikliklerini açık tarayıcılara (SSE) duyurur. */
export class Bus extends EventEmitter {
  emitChange(kind: string, summary: string) {
    this.emit('change', { kind, summary, at: new Date().toISOString() });
  }
}
