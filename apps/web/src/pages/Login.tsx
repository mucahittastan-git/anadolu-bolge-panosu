import { useState } from 'react';
import { LogIn, Truck } from 'lucide-react';
import { useLogin } from '../api/auth';

export function LoginPage() {
  const login = useLogin();
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  return (
    <div className="grid min-h-full place-items-center bg-plum p-4">
      <form className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-2xl" onSubmit={(e) => { e.preventDefault(); login.mutate({ username, password }); }}>
        <div className="mb-6 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-brand"><Truck size={22} className="text-white" /></span>
          <div><h1 className="text-xl font-semibold">Anadolu TMS</h1><p className="text-sm text-mute">Bölge dağılım paneli</p></div>
        </div>
        <div className="grid gap-3.5">
          <label className="grid gap-1.5 text-sm"><span className="font-medium">Kullanıcı adı</span>
            <input className="input" autoComplete="username" autoFocus value={username} onChange={(e) => setU(e.target.value)} /></label>
          <label className="grid gap-1.5 text-sm"><span className="font-medium">Şifre</span>
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setP(e.target.value)} /></label>
          {login.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{login.error.message}</p>}
          <button className="btn-primary h-10 justify-center" disabled={!username || !password || login.isPending}><LogIn size={16} />Giriş yap</button>
        </div>
        <p className="mt-5 text-center text-xs text-mute">Hesabınız yoksa yöneticinizden isteyin.</p>
      </form>
    </div>
  );
}
