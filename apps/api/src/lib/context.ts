import { AsyncLocalStorage } from 'node:async_hooks';
import type { User } from '@tms/shared';

/** İsteği yapan kullanıcıyı (etkinlik kaydı için) istek boyunca taşır. */
export const requestContext = new AsyncLocalStorage<{ user: User | null }>();
export const currentUser = () => requestContext.getStore()?.user ?? null;
