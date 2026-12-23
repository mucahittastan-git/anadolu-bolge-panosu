import { useState } from 'react';
import { KeyRound, Trash2, UserPlus } from 'lucide-react';
import { ROLES, ROLE_LABEL, type Role, type User } from '@tms/shared';
import { useCan, useUserActions, useUsers } from '../api/auth';
import { relTime } from '../lib/format';
import { Avatar, Field, Loading, Modal } from '../components/ui';
import { PALETTE } from '../lib/format';

const ROLE_HELP: Record<Role, string> = {
  admin: 'Her şeyi yapar, kullanıcı ekler ve siler',
  editor: 'Panoda değişiklik yapar',
  viewer: 'Yalnızca görüntüler',
};

export function UsersPage() {
  const users = useUsers();
  const { user: me } = useCan();
  const { update, remove } = useUserActions();
  const [add, setAdd] = useState(false);
  const [pw, setPw] = useState<User | null>(null);
  if (!users.data) return <Loading />;
  return (
    <div className="mx-auto max-w-[1600px] p-5">
      <div className="mb-3 flex items-center gap-2">
        <p className="mr-auto text-sm text-mute">Panele yalnızca burada eklediğiniz kişiler girebilir.</p>
        <button className="btn-primary" onClick={() => setAdd(true)}><UserPlus size={16} />Kullanıcı ekle</button>
      </div>
      <ul className="card divide-y divide-line">
        {users.data.map((u, i) => (
          <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Avatar name={u.displayName} color={PALETTE[i % PALETTE.length]!} size={34} />
            <div className="mr-auto min-w-40">
              <div className="font-medium">{u.displayName} {u.id === me?.id && <span className="text-xs text-mute">(siz)</span>}</div>
              <div className="text-xs text-mute">@{u.username} · {u.lastLoginAt ? `son giriş ${relTime(u.lastLoginAt)}` : 'hiç giriş yapmadı'}</div>
            </div>
            <select className="input h-8" value={u.role} disabled={u.id === me?.id} aria-label="Rol"
              onChange={(e) => update.mutate({ id: u.id, role: e.target.value as Role })}>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" className="accent-brand" checked={u.active} disabled={u.id === me?.id}
              onChange={(e) => update.mutate({ id: u.id, active: e.target.checked })} />Aktif</label>
            <button className="btn-ghost h-8" onClick={() => setPw(u)}><KeyRound size={15} />Şifre</button>
            {u.id !== me?.id && <button className="btn-ghost h-8 text-red-600" aria-label={`${u.displayName} sil`}
              onClick={() => confirm(`${u.displayName} silinsin mi?`) && remove.mutate(u.id)}><Trash2 size={15} /></button>}
          </li>
        ))}
      </ul>
      <div className="mt-4 grid gap-1 text-xs text-mute">{ROLES.map((r) => <div key={r}><b className="font-medium text-ink">{ROLE_LABEL[r]}:</b> {ROLE_HELP[r]}</div>)}</div>
      <AddUser open={add} onClose={() => setAdd(false)} />
      <PasswordDialog user={pw} onClose={() => setPw(null)} />
    </div>
  );
}

function AddUser({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { create } = useUserActions();
  const [f, setF] = useState({ displayName: '', username: '', password: '', role: 'editor' as Role });
  const submit = async () => { await create.mutateAsync(f); setF({ displayName: '', username: '', password: '', role: 'editor' }); onClose(); };
  return (
    <Modal open={open} onClose={onClose} title="Kullanıcı ekle" footer={<>
      <span className="flex-1" /><button className="btn-outline" onClick={onClose}>Vazgeç</button>
      <button className="btn-primary" disabled={create.isPending || f.password.length < 8 || f.username.length < 3 || f.displayName.length < 2} onClick={submit}>Ekle</button>
    </>}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Ad soyad"><input className="input" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} autoFocus /></Field>
        <Field label="Kullanıcı adı" hint="Harf, rakam, nokta ya da tire. Örn. ahmet.yilmaz"><input className="input" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.trim() })} autoComplete="off" /></Field>
        <Field label="Şifre" hint="En az 8 karakter. Kişiye siz iletin."><input className="input" type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" /></Field>
        <Field label="Rol">
          <select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]} · {ROLE_HELP[r]}</option>)}
          </select>
        </Field>
      </form>
    </Modal>
  );
}

function PasswordDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const { update } = useUserActions();
  const [p, setP] = useState('');
  const submit = async () => { if (!user) return; await update.mutateAsync({ id: user.id, password: p }); setP(''); onClose(); };
  return (
    <Modal open={!!user} onClose={onClose} title={`Şifre değiştir · ${user?.displayName ?? ''}`} footer={<>
      <span className="flex-1" /><button className="btn-outline" onClick={onClose}>Vazgeç</button>
      <button className="btn-primary" disabled={p.length < 8 || update.isPending} onClick={submit}>Kaydet</button>
    </>}>
      <Field label="Yeni şifre" hint="En az 8 karakter. Kişinin açık oturumları kapanır."><input className="input" type="text" value={p} onChange={(e) => setP(e.target.value)} autoFocus autoComplete="new-password" /></Field>
    </Modal>
  );
}
