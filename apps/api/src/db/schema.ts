import { sql } from 'drizzle-orm';
import {
  bigserial, boolean, check, doublePrecision, integer, jsonb, pgTable, primaryKey, real, serial, text, timestamp, unique,
} from 'drizzle-orm/pg-core';

export const districts = pgTable('districts', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  color: text('color').notNull(),
  labelLat: doublePrecision('label_lat').notNull(),
  labelLon: doublePrecision('label_lon').notNull(),
  geom: jsonb('geom').notNull(),
});

export const neighborhoods = pgTable('neighborhoods', {
  id: serial('id').primaryKey(),
  districtId: integer('district_id').notNull().references(() => districts.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  streetCount: integer('street_count').notNull().default(0),
  avenueCount: integer('avenue_count').notNull().default(0),
  roadKm: real('road_km').notNull().default(0),
  areaKm2: real('area_km2').notNull().default(0),
  lat: doublePrecision('lat').notNull(),
  lon: doublePrecision('lon').notNull(),
  geom: jsonb('geom'),
}, (t) => [unique().on(t.districtId, t.name)]);

export const roads = pgTable('roads', {
  id: serial('id').primaryKey(),
  districtId: integer('district_id').notNull().references(() => districts.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: text('type', { enum: ['bulvar', 'cadde', 'sokak', 'yol'] }).notNull(),
  lengthM: integer('length_m').notNull().default(0),
  neighborhoodIds: integer('neighborhood_ids').array().notNull().default(sql`'{}'`),
});

export const adjacency = pgTable('neighborhood_adjacency', {
  aId: integer('a_id').notNull().references(() => neighborhoods.id, { onDelete: 'cascade' }),
  bId: integer('b_id').notNull().references(() => neighborhoods.id, { onDelete: 'cascade' }),
  sharedM: integer('shared_m').notNull(),
}, (t) => [primaryKey({ columns: [t.aId, t.bId] }), check('ab', sql`${t.aId} < ${t.bId}`)]);

export const mapLayers = pgTable('map_layers', {
  name: text('name').primaryKey(),
  geojson: jsonb('geojson').notNull(),
});

export const regions = pgTable('regions', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  color: text('color').notNull(),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const carriers = pgTable('carriers', {
  id: serial('id').primaryKey(),
  fullName: text('full_name').notNull(),
  plate: text('plate'),
  phone: text('phone'),
  color: text('color').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const assignments = pgTable('assignments', {
  id: serial('id').primaryKey(),
  carrierId: integer('carrier_id').notNull().references(() => carriers.id, { onDelete: 'cascade' }),
  regionId: integer('region_id').notNull().references(() => regions.id, { onDelete: 'cascade' }),
  shift: text('shift', { enum: ['sabah', 'aksam'] }).notNull(),
  position: integer('position').notNull().default(0),
}, (t) => [unique().on(t.carrierId, t.shift)]);

export const assignmentNeighborhoods = pgTable('assignment_neighborhoods', {
  assignmentId: integer('assignment_id').notNull().references(() => assignments.id, { onDelete: 'cascade' }),
  neighborhoodId: integer('neighborhood_id').notNull().references(() => neighborhoods.id, { onDelete: 'cascade' }),
  shift: text('shift', { enum: ['sabah', 'aksam'] }).notNull(),
}, (t) => [primaryKey({ columns: [t.neighborhoodId, t.shift] })]);

export const activityLog = pgTable('activity_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  action: text('action').notNull(),
  summary: text('summary').notNull(),
  payload: jsonb('payload'),
  userName: text('user_name'),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['admin', 'editor', 'viewer'] }).notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
});

export const sessions = pgTable('sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
