import { useActivity } from '../api/hooks';
import { relTime } from '../lib/format';
import { Empty, Loading } from '../components/ui';

export function ActivityPage() {
  const a = useActivity();
  if (!a.data) return <Loading />;
  return (
    <div className="mx-auto max-w-[1600px] p-5">
      <p className="mb-3 text-sm text-mute">Panoda yapılan son 40 değişiklik. Başka bir ekranda yapılan değişiklikler de buraya ve panoya anında düşer.</p>
      {a.data.length === 0 ? <Empty title="Henüz hareket yok" /> : (
        <ol className="card divide-y divide-line">
          {a.data.map((x) => (
            <li key={x.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="size-2 rounded-full bg-brand" />
              <span className="mr-auto">{x.summary}{x.userName && <span className="ml-2 text-xs text-mute">· {x.userName}</span>}</span>
              <time className="text-xs text-mute" dateTime={x.at} title={new Date(x.at).toLocaleString('tr-TR')}>{relTime(x.at)}</time>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
