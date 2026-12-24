import { useMemo, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { trCompare } from '@tms/shared';
import { fmt } from '../lib/format';

export interface Col<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sort?: (row: T) => string | number;
  align?: 'right';
  className?: string;
}

const cmp = (a: string | number, b: string | number) => (typeof a === 'number' && typeof b === 'number' ? a - b : trCompare(String(a), String(b)));

/** İstemci tarafı sıralama ve sayfalama yapan tablo. */
export function DataTable<T>({ rows, cols, rowKey, onRowClick, pageSize = 100, initialSort, empty = 'Kayıt yok', card }: {
  rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string | number; onRowClick?: (r: T) => void; pageSize?: number;
  initialSort?: { key: string; dir: 1 | -1 }; empty?: string;
  /** Verilirse dar ekranda tablo yerine bu kartlar gösterilir */
  card?: (r: T) => ReactNode;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(1);
  const sorted = useMemo(() => {
    const c = cols.find((x) => x.key === sort?.key);
    if (!c?.sort || !sort) return rows;
    return [...rows].sort((a, b) => cmp(c.sort!(a), c.sort!(b)) * sort.dir);
  }, [rows, cols, sort]);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const p = Math.min(page, pages);
  const view = sorted.slice((p - 1) * pageSize, p * pageSize);
  return (
    <div className="card overflow-hidden">
      {card && (
        <ul className="divide-y divide-line md:hidden">
          {view.map((r) => <li key={rowKey(r)} className="p-3">{card(r)}</li>)}
          {view.length === 0 && <li className="px-3 py-10 text-center text-mute">{empty}</li>}
        </ul>
      )}
      <div className={clsx(card && 'max-md:hidden')}>
      <TableShell cols={cols} sort={sort} onSort={(key) => { setSort((s) => (s?.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 })); setPage(1); }}>
        {view.map((r) => (
          <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={clsx('border-t border-line', onRowClick && 'cursor-pointer hover:bg-brand-50/60')}>
            {cols.map((c) => <td key={c.key} className={clsx('px-3 py-2 align-top', c.align === 'right' && 'text-right tabular-nums', c.className)}>{c.cell(r)}</td>)}
          </tr>
        ))}
        {view.length === 0 && <tr><td colSpan={cols.length} className="px-3 py-10 text-center text-mute">{empty}</td></tr>}
      </TableShell>
      </div>
      <Pager page={p} pages={pages} total={sorted.length} onPage={setPage} />
    </div>
  );
}

export function TableShell<T>({ cols, sort, onSort, children }: { cols: Col<T>[]; sort?: { key: string; dir: 1 | -1 } | null; onSort?: (key: string) => void; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-canvas text-left text-xs text-mute">
          <tr>
            {cols.map((c) => (
              <th key={c.key} className={clsx('whitespace-nowrap px-3 py-2 font-medium', c.align === 'right' && 'text-right')}
                aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                {c.sort && onSort ? (
                  <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => onSort(c.key)}>
                    {c.header}{sort?.key === c.key && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </button>
                ) : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Pager({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (p: number) => void }) {
  return (
    <div className="flex items-center gap-2 border-t border-line px-3 py-2 text-sm text-mute">
      <span className="mr-auto">{fmt(total)} kayıt</span>
      <button className="btn-ghost size-8 justify-center p-0" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Önceki sayfa"><ChevronLeft size={16} /></button>
      <span>{page} / {pages}</span>
      <button className="btn-ghost size-8 justify-center p-0" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Sonraki sayfa"><ChevronRight size={16} /></button>
    </div>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="mb-3 flex flex-wrap items-center gap-2">{children}</div>;
}
