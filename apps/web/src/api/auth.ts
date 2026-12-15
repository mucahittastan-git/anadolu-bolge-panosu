import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Role, User } from '@tms/shared';
import { api, ApiError } from '../lib/api';

export const useMe = () => useQuery({
  queryKey: ['me'],
  queryFn: () => api<User>('/auth/me').catch((e) => { if (e instanceof ApiError && e.status === 401) return null; throw e; }),
  staleTime: Infinity,
});

/** Giriş yapan kişinin yetkileri */
export function useCan() {
  const me = useMe().data;
  return { user: me ?? null, edit: me?.role === 'admin' || me?.role === 'editor', admin: me?.role === 'admin' };
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { username: string; password: string }) => api<User>('/auth/login', { method: 'POST', json: v }),
    onSuccess: (u) => { qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' }); qc.setQueryData(['me'], u); },
  });
}

export function useLogout() {
  return async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); window.location.assign('/'); };
}

export const useUsers = () => useQuery({ queryKey: ['users'], queryFn: () => api<User[]>('/users') });

export function useUserActions() {
  const qc = useQueryClient();
  const done = (msg: string) => () => { toast.success(msg); void qc.invalidateQueries({ queryKey: ['users'] }); };
  const onError = (e: Error) => toast.error(e.message);
  return {
    create: useMutation({ mutationFn: (v: { username: string; displayName: string; password: string; role: Role }) => api<User>('/users', { method: 'POST', json: v }), onSuccess: done('Kullanıcı eklendi'), onError }),
    update: useMutation({ mutationFn: ({ id, ...v }: { id: number; displayName?: string; password?: string; role?: Role; active?: boolean }) => api<User>(`/users/${id}`, { method: 'PATCH', json: v }), onSuccess: done('Kullanıcı güncellendi'), onError }),
    remove: useMutation({ mutationFn: (id: number) => api(`/users/${id}`, { method: 'DELETE' }), onSuccess: done('Kullanıcı silindi'), onError }),
  };
}
