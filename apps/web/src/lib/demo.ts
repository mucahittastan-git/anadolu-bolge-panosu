/**
 * Gösterim (demo) modu: sunucu yokken API'yi tarayıcıda taklit eder.
 * Referans veri statik JSON dosyalarından gelir; pano ve etkinlik localStorage'da tutulur.
 */
import type { Adjacency, Assignment, Board, District, Neighborhood, Road, RoadType, Shift, User } from '@tms/shared';
import { findCarrierConflicts, findMoveConflict, findRegionConflict, findShiftConflict, formatPlate, SHIFT_LABEL } from '@tms/shared';
import { ApiError } from './api';

export const DEMO = import.meta.env.VITE_DEMO === '1';
const ROOT = `${import.meta.env.BASE_URL}demo/`;
const BOARD_KEY = 'tms-demo-board';
const LOG_KEY = 'tms-demo-activity';
const DEMO_USER: User = { id: 1, username: 'demo', displayName: 'Gösterim', role: 'admin', active: true, lastLoginAt: null };

const cache = new Map<string, Promise<unknown>>();
const load = <T>(name: string) => {
  if (!cache.has(name)) cache.set(name, fetch(ROOT + name + '.json').then((r) => { if (!r.ok) throw new ApiError(r.status, 'Veri yüklenemedi'); return r.json(); }));
  return cache.get(name) as Promise<T>;
};

type RoadRow = [number, number, string, RoadType, number, number[]];
type AdjRow = [number, number, number];

/** Başlangıç panosunun parmak izi: yayındaki veri değişince eski yerel kayıt atılır */
const seedKey = (b: Board) => String(JSON.stringify(b).split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 0));
async function board(): Promise<Board> {
  const seed = await load<Board>('board');
  const saved = localStorage.getItem(BOARD_KEY);
  if (saved) {
    const x = JSON.parse(saved) as { seed?: string; board?: Board };
    if (x.seed === seedKey(seed) && x.board) return x.board;
    localStorage.removeItem(LOG_KEY);
  }
  return structuredClone(seed);
}
const save = async (b: Board) => localStorage.setItem(BOARD_KEY, JSON.stringify({ seed: seedKey(await load<Board>('board')), board: b }));
function log(summary: string) {
  const list = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]') as { id: number; at: string; action: string; summary: string; userName: string }[];
  list.unshift({ id: Date.now(), at: new Date().toISOString(), action: 'demo', summary, userName: 'Gösterim' });
  localStorage.setItem(LOG_KEY, JSON.stringify(list.slice(0, 40)));
}
export function resetDemo() { localStorage.removeItem(BOARD_KEY); localStorage.removeItem(LOG_KEY); }

const renumber = (b: Board, regionId: number, shift: Shift, order?: number[]) => {
  const ids = order ?? b.assignments.filter((a) => a.regionId === regionId && a.shift === shift).sort((x, y) => x.position - y.position).map((a) => a.id);
  ids.forEach((id, i) => { b.assignments.find((a) => a.id === id)!.position = i; });
};
const nextId = (xs: { id: number }[]) => Math.max(0, ...xs.map((x) => x.id)) + 1;
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };

export async function demoApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const url = new URL(path, 'http://x');
  const p = url.pathname;
  const q = url.searchParams;
  const b = body as Record<string, unknown> | undefined;
  const r = (x: unknown) => x as T;

  if (method === 'GET') {
    if (p === '/auth/me') return r(DEMO_USER);
    if (p === '/districts') return r(await load<District[]>('districts'));
    if (p === '/neighborhoods') return r(await load<Neighborhood[]>('neighborhoods'));
    if (p === '/adjacency') return r(await load<Adjacency[]>('adjacency'));
    if (p === '/board') return r(await board());
    if (p === '/activity') return r(JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]'));
    if (p === '/users') return r([DEMO_USER]);
    if (p === '/geo/districts') return r(await load('geo-districts'));
    if (p === '/geo/neighborhoods') return r(await load('geo-neighborhoods'));
    if (p.startsWith('/geo/layers/')) return r(await load('layer-' + p.slice(12)));
    if (p.startsWith('/neighborhoods/')) {
      const id = Number(p.split('/')[2]);
      const [nbs, roads, adj] = await Promise.all([load<Neighborhood[]>('neighborhoods'), load<RoadRow[]>('roads'), load<AdjRow[]>('adjacency-all')]);
      const nb = nbs.find((n) => n.id === id) ?? fail(404, 'Mahalle bulunamadı');
      const order = (t: string) => (t === 'bulvar' ? 0 : t === 'cadde' ? 1 : 2);
      return r({
        ...nb,
        roads: roads.filter((x) => x[5].includes(id)).map((x) => ({ id: x[0], name: x[2], type: x[3], lengthM: x[4] }))
          .sort((a, c) => order(a.type) - order(c.type) || a.name.localeCompare(c.name, 'tr')),
        neighbors: adj.filter((a) => a[0] === id || a[1] === id).sort((a, c) => c[2] - a[2]).map((a) => {
          const o = nbs.find((n) => n.id === (a[0] === id ? a[1] : a[0]))!;
          return { id: o.id, name: o.name, districtName: o.districtName, sharedM: a[2] };
        }),
      });
    }
    if (p === '/roads') {
      const [rows, nbs] = await Promise.all([load<RoadRow[]>('roads'), load<Neighborhood[]>('neighborhoods')]);
      const kind = q.get('kind'), qq = q.get('q')?.toLocaleLowerCase('tr'), d = Number(q.get('districtId') || 0), n = Number(q.get('neighborhoodId') || 0);
      const types = kind === 'cadde' ? ['bulvar', 'cadde'] : kind === 'sokak' ? ['sokak', 'yol'] : ['bulvar', 'cadde', 'sokak', 'yol'];
      let list = rows.filter((x) => types.includes(x[3]) && (!qq || x[2].toLocaleLowerCase('tr').includes(qq)) && (!d || x[1] === d) && (!n || x[5].includes(n)));
      const sort = q.get('sort');
      list = [...list].sort(sort === 'length' ? (a, c) => c[4] - a[4] : sort === 'district' ? (a, c) => a[1] - c[1] || a[2].localeCompare(c[2], 'tr') : (a, c) => a[2].localeCompare(c[2], 'tr'));
      const page = Number(q.get('page') || 1), size = Number(q.get('pageSize') || 100);
      const nbById = new Map(nbs.map((x) => [x.id, x]));
      const items: Road[] = list.slice((page - 1) * size, page * size).map((x) => ({
        id: x[0], districtId: x[1], districtName: nbById.get(x[5][0] ?? -1)?.districtName ?? '', name: x[2], type: x[3], lengthM: x[4],
        neighborhoods: x[5].map((i) => ({ id: i, name: nbById.get(i)?.name ?? '' })),
      }));
      const ds = await load<District[]>('districts');
      for (const it of items) it.districtName = ds.find((z) => z.id === it.districtId)?.name ?? it.districtName;
      return r({ items, total: list.length, page, pageSize: size });
    }
    fail(404, 'Bulunamadı');
  }

  /* ---------- Yazma işlemleri ---------- */
  const bd = await board();
  const carrierName = (id: number) => bd.carriers.find((c) => c.id === id)?.fullName ?? '';
  const done = async (summary: string, result: unknown = { ok: true }) => { await save(bd); log(summary); return r(result); };
  const seg = p.split('/');
  const checkCarrier = (selfId?: number) => {
    const dup = findCarrierConflicts(bd, b as Partial<Board['carriers'][number]>, selfId);
    if (dup.length) fail(409, dup.map((d) => d.message).join('. '));
  };
  const checkRegion = (selfId?: number) => {
    const dup = findRegionConflict(bd, b!.name as string | undefined, selfId);
    if (dup) fail(409, dup);
  };

  if (p === '/auth/logout') return r({ ok: true });
  if (p === '/regions' && method === 'POST') {
    checkRegion();
    const reg = { id: nextId(bd.regions), name: String(b!.name), color: String(b!.color), position: bd.regions.length };
    bd.regions.push(reg);
    return done(`"${reg.name}" bölgesi eklendi`, reg);
  }
  if (seg[1] === 'regions' && seg[2]) {
    const id = Number(seg[2]);
    const reg = bd.regions.find((x) => x.id === id) ?? fail(404, 'Bölge bulunamadı');
    if (method === 'PATCH') { checkRegion(id); Object.assign(reg, b); return done(`"${reg.name}" bölgesi güncellendi`, reg); }
    if (method === 'DELETE') {
      if (bd.assignments.some((a) => a.regionId === id)) fail(409, 'Bölgede taşımacı var. Önce taşımacıları başka bölgeye taşıyın.');
      bd.regions = bd.regions.filter((x) => x.id !== id);
      return done(`"${reg.name}" bölgesi silindi`);
    }
  }
  if (p === '/carriers' && method === 'POST') {
    checkCarrier();
    const c = { id: nextId(bd.carriers), fullName: String(b!.fullName), plate: formatPlate(b!.plate as string | null), phone: (b!.phone as string) || null, color: String(b!.color), active: true };
    bd.carriers.push(c);
    if (b!.regionId && b!.shift) bd.assignments.push({ id: nextId(bd.assignments), carrierId: c.id, regionId: Number(b!.regionId), shift: b!.shift as Shift, position: 999, neighborhoodIds: [] });
    if (b!.regionId && b!.shift) renumber(bd, Number(b!.regionId), b!.shift as Shift);
    return done(`${c.fullName} eklendi`, c);
  }
  if (seg[1] === 'carriers' && seg[2]) {
    const id = Number(seg[2]);
    const c = bd.carriers.find((x) => x.id === id) ?? fail(404, 'Taşımacı bulunamadı');
    if (method === 'PATCH') {
      checkCarrier(id);
      Object.assign(c, b, 'plate' in b! ? { plate: formatPlate(b.plate as string | null) } : {});
      return done(`${c.fullName} güncellendi`, c);
    }
    if (method === 'DELETE') { bd.carriers = bd.carriers.filter((x) => x.id !== id); bd.assignments = bd.assignments.filter((a) => a.carrierId !== id); return done(`${c.fullName} silindi`); }
  }
  if (p === '/assignments' && method === 'POST') {
    const shift = b!.shift as Shift, carrierId = Number(b!.carrierId), regionId = Number(b!.regionId);
    const dup = findShiftConflict(bd, carrierId, shift);
    if (dup) fail(409, dup);
    const a: Assignment = { id: nextId(bd.assignments), carrierId, regionId, shift, position: 999, neighborhoodIds: [] };
    bd.assignments.push(a); renumber(bd, regionId, shift);
    return done(`${carrierName(carrierId)} ${SHIFT_LABEL[shift]} vardiyasına eklendi`, a);
  }
  if (seg[1] === 'assignments' && seg[2]) {
    const id = Number(seg[2]);
    const a = bd.assignments.find((x) => x.id === id) ?? fail(404, 'Görev bulunamadı');
    if (method === 'PATCH') {
      const regionId = Number(b!.regionId), position = Number(b!.position);
      const from = a.regionId;
      const dup = findMoveConflict(bd, id, regionId);
      if (dup) fail(409, dup);
      const others = bd.assignments.filter((x) => x.regionId === regionId && x.shift === a.shift && x.id !== id).sort((x, y) => x.position - y.position).map((x) => x.id);
      others.splice(Math.min(position, others.length), 0, id);
      a.regionId = regionId; renumber(bd, regionId, a.shift, others);
      if (from !== regionId) renumber(bd, from, a.shift);
      return done(`${carrierName(a.carrierId)} → ${bd.regions.find((x) => x.id === regionId)?.name}`, a);
    }
    if (method === 'DELETE') { bd.assignments = bd.assignments.filter((x) => x.id !== id); renumber(bd, a.regionId, a.shift); return done('Taşımacı vardiyadan çıkarıldı'); }
  }
  if (p === '/neighborhoods/assign') {
    const shift = b!.shift as Shift, ids = b!.neighborhoodIds as number[], target = b!.assignmentId as number | null;
    for (const a of bd.assignments) if (a.shift === shift) a.neighborhoodIds = a.neighborhoodIds.filter((n) => !ids.includes(n));
    const t = target ? bd.assignments.find((a) => a.id === target) : undefined;
    if (target && (!t || t.shift !== shift)) fail(400, 'Görev bu vardiyaya ait değil');
    t?.neighborhoodIds.push(...ids);
    return done(`${ids.length} mahalle (${SHIFT_LABEL[shift]}): ${t ? carrierName(t.carrierId) : 'atama kaldırıldı'}`);
  }
  if (p.startsWith('/users')) fail(403, 'Gösterim sürümünde kullanıcı yönetimi yok');
  return fail(404, 'Bulunamadı');
}

/** CSV'yi tarayıcıda üretip indirir */
export async function demoExportCsv(shift: Shift) {
  const [bd, nbs] = await Promise.all([board(), load<Neighborhood[]>('neighborhoods')]);
  const cell = (v: unknown) => { const t = v == null ? '' : String(v); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const owner = new Map<number, Assignment>();
  for (const a of bd.assignments) if (a.shift === shift) for (const n of a.neighborhoodIds) owner.set(n, a);
  const rows = nbs.map((n) => {
    const a = owner.get(n.id), c = a && bd.carriers.find((x) => x.id === a.carrierId), reg = a && bd.regions.find((x) => x.id === a.regionId);
    return [n.districtName, n.name, n.streetCount, n.avenueCount, reg?.name, c?.fullName, c?.plate, SHIFT_LABEL[shift]].map(cell).join(';');
  });
  const blob = new Blob(['﻿' + ['İlçe;Mahalle;Sokak;Cadde;Bölge;Taşımacı;Plaka;Vardiya', ...rows].join('\r\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `bolge_dagilim_${shift}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
