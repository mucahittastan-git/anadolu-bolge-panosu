import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { useLogin } from '../api/auth';
import { Wordmark } from '../components/Tambur';

export function LoginPage() {
  const login = useLogin();
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  return (
    <div className="grid min-h-full content-center justify-items-center gap-6 bg-brand p-4">
      <div className="w-full max-w-sm text-white">
        <Wordmark className="text-5xl" />
        <h1 className="mt-5 text-3xl font-semibold">Yönetim paneli</h1>
        <p className="mt-1 text-white/85">Bölgeler, ekipler ve kilometreler tek yerde.</p>
      </div>
      <form className="w-full max-w-sm rounded-2xl bg-white p-6" onSubmit={(e) => { e.preventDefault(); login.mutate({ username, password }); }}>
        <div className="grid gap-3.5">
          <label className="grid gap-1.5 text-sm"><span className="font-medium">Kullanıcı adı</span>
            <input className="input" autoComplete="username" autoFocus value={username} onChange={(e) => setU(e.target.value)} /></label>
          <label className="grid gap-1.5 text-sm"><span className="font-medium">Şifre</span>
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setP(e.target.value)} /></label>
          {login.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{login.error.message}</p>}
          <button className="btn-primary h-11 text-base justify-center" disabled={!username || !password || login.isPending}><LogIn size={16} />Giriş yap</button>
        </div>
        <p className="mt-5 text-center text-xs text-mute">Hesabınız yoksa yöneticinizden isteyin.</p>
      </form>
    </div>
  );
}
