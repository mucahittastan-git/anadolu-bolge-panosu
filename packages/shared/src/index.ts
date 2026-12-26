import { z } from 'zod';

export const SHIFTS = ['sabah', 'aksam'] as const;
export type Shift = (typeof SHIFTS)[number];
export const SHIFT_LABEL: Record<Shift, string> = { sabah: 'Sabah', aksam: 'Akşam' };

export const ROAD_TYPES = ['bulvar', 'cadde', 'sokak', 'yol'] as const;
export type RoadType = (typeof ROAD_TYPES)[number];
export const ROAD_TYPE_LABEL: Record<RoadType, string> = { bulvar: 'Bulvar', cadde: 'Cadde', sokak: 'Sokak', yol: 'Yol' };


/* ---------- Varlıklar ---------- */
export interface District {
  id: number;
  name: string;
  color: string;
  labelLat: number;
  labelLon: number;
  neighborhoodCount: number;
  streetCount: number;
  avenueCount: number;
  roadKm: number;
  areaKm2: number;
}

export interface Neighborhood {
  id: number;
  districtId: number;
  districtName: string;
  name: string;
  streetCount: number;
  avenueCount: number;
  roadKm: number;
  areaKm2: number;
  lat: number;
  lon: number;
}

export interface Road {
  id: number;
  districtId: number;
  districtName: string;
  name: string;
  type: RoadType;
  lengthM: number;
  neighborhoods: { id: number; name: string }[];
}

export interface Adjacency {
  a: { id: number; name: string; districtName: string };
  b: { id: number; name: string; districtName: string };
  sharedM: number;
}

export interface Carrier {
  id: number;
  fullName: string;
  plate: string | null;
  phone: string | null;
  color: string;
  active: boolean;
}

/** Bir taşımacının belirli bir vardiyada belirli bir bölgedeki görevi */
export interface Assignment {
  id: number;
  carrierId: number;
  regionId: number;
  shift: Shift;
  position: number;
  neighborhoodIds: number[];
}

export interface Region {
  id: number;
  name: string;
  color: string;
  position: number;
}

/** Panonun tek seferde okunan hali */
export interface Board {
  regions: Region[];
  carriers: Carrier[];
  assignments: Assignment[];
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/* ---------- İstek şemaları ---------- */
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Renk #rrggbb biçiminde olmalı');

export const regionInput = z.object({
  name: z.string().trim().min(1).max(80),
  color: hex,
});
export type RegionInput = z.infer<typeof regionInput>;

export const carrierInput = z.object({
  fullName: z.string().trim().min(2).max(80),
  plate: z.string().trim().max(16).nullable().optional(),
  phone: z.string().trim().max(24).nullable().optional(),
  color: hex,
  active: z.boolean().optional(),
});
export type CarrierInput = z.infer<typeof carrierInput>;

export const assignmentCreate = z.object({
  carrierId: z.number().int().positive(),
  regionId: z.number().int().positive(),
  shift: z.enum(SHIFTS),
});
export type AssignmentCreate = z.infer<typeof assignmentCreate>;

/** Kartı başka bölgeye ya da sıraya taşı */
export const assignmentMove = z.object({
  regionId: z.number().int().positive(),
  position: z.number().int().min(0),
});
export type AssignmentMove = z.infer<typeof assignmentMove>;

/** Mahalleyi bir göreve ata (aynı vardiyada başka görevden alınır). assignmentId null ise atama kaldırılır. */
export const neighborhoodAssign = z.object({
  shift: z.enum(SHIFTS),
  neighborhoodIds: z.array(z.number().int().positive()).min(1).max(400),
  assignmentId: z.number().int().positive().nullable(),
});
export type NeighborhoodAssign = z.infer<typeof neighborhoodAssign>;

export const listQuery = z.object({
  q: z.string().optional(),
  districtId: z.coerce.number().int().optional(),
  neighborhoodId: z.coerce.number().int().optional(),
  type: z.enum(ROAD_TYPES).optional(),
  kind: z.enum(['cadde', 'sokak']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(10).max(500).default(100),
  sort: z.string().optional(),
});
export type ListQuery = z.infer<typeof listQuery>;

/* ---------- Yardımcılar ---------- */
const TR = new Intl.Collator('tr', { sensitivity: 'base', numeric: true });
export const trCompare = (a: string, b: string) => TR.compare(a, b);
export const trLower = (s: string) => s.toLocaleLowerCase('tr');
export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toLocaleUpperCase('tr')).join('');

/* ---------- Kullanıcılar ---------- */
export const ROLES = ['admin', 'editor', 'viewer'] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = { admin: 'Yönetici', editor: 'Düzenleyici', viewer: 'Görüntüleyici' };

export interface User {
  id: number;
  username: string;
  displayName: string;
  role: Role;
  active: boolean;
  lastLoginAt: string | null;
}

export const loginInput = z.object({ username: z.string().trim().min(1).max(60), password: z.string().min(1).max(200) });

export const userCreate = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/, 'Kullanıcı adında yalnızca harf, rakam, nokta, tire'),
  displayName: z.string().trim().min(2).max(80),
  password: z.string().min(8, 'Şifre en az 8 karakter olmalı').max(200),
  role: z.enum(ROLES),
});
export const userUpdate = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  password: z.string().min(8, 'Şifre en az 8 karakter olmalı').max(200).optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
});

/* ---------- Mükerrer kayıt denetimi ---------- */
export * from './duplicates';

/* ---------- KM takibi ---------- */
export * from './km';
export * from './izin';
