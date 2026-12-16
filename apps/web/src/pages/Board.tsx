import { useMemo, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, closestCorners, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Pencil, Plus, Search, UserPlus, X } from 'lucide-react';
import { trCompare, trLower, type Assignment, type Neighborhood, type Region } from '@tms/shared';
import { useBoardActions, useModel, type Model } from '../api/hooks';
import { useCan } from '../api/auth';
import { useUi } from '../store/ui';
import { fmt } from '../lib/format';
import { DistrictPills } from '../components/DistrictPills';
import { Avatar, ClearFilters, Dot, Empty, Loading } from '../components/ui';
import { CarrierDialog, RegionDialog } from '../components/Dialogs';
import { NeighborhoodDrawer } from '../components/NeighborhoodDrawer';

type DragData = { type: 'card'; assignment: Assignment } | { type: 'nb'; ids: number[]; from: number | null };

const collision: CollisionDetection = (args) => {
  const t = (args.active.data.current as DragData | undefined)?.type;
  if (t === 'nb') return pointerWithin(args);
  const within = pointerWithin(args).filter((c) => String(c.id).startsWith('card:') || String(c.id).startsWith('col:'));
  return within.length ? within : closestCorners(args);
};

export function BoardPage() {
  const { shift, districtFilter, setDistrictFilter, showEmptyRegions, toggleEmpty, onlyFilteredRegions, toggleOnlyFiltered } = useUi();
  const model = useModel(shift);
  const { move, assign } = useBoardActions();
  const [drag, setDrag] = useState<DragData | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [drawer, setDrawer] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [regionDlg, setRegionDlg] = useState<{ open: boolean; region?: Region | null }>({ open: false });
  const [carrierDlg, setCarrierDlg] = useState<{ open: boolean; carrierId?: number; regionId?: number }>({ open: false });
  const { edit } = useCan();
  // Fare: 5 px sürükleyince başlar. Dokunmatik: basılı tutunca (250 ms) başlar, böylece parmakla kaydırma sürükleme sanılmaz.
  const mouse = useSensor(MouseSensor, { activationConstraint: { distance: 5 } });
  const touch = useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } });
  const keyboard = useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates });
  const sensors = useSensors(...(edit ? [mouse, touch, keyboard] : []));

  const view = useMemo(() => {
    if (!model) return null;
    const district = model.districts.find((d) => d.id === districtFilter) ?? null;
    const inFilter = (n?: Neighborhood) => !district || n?.districtId === district.id;
    const unassigned = model.neighborhoods
      .filter((n) => !model.owner.has(n.id) && inFilter(n) && (!q || trLower(n.name).includes(trLower(q))))
      .sort((a, b) => a.districtId - b.districtId || trCompare(a.name, b.name));
    const unassignedByDistrict = new Map<number, number>();
    for (const n of model.neighborhoods) if (!model.owner.has(n.id)) unassignedByDistrict.set(n.districtId, (unassignedByDistrict.get(n.districtId) ?? 0) + 1);
    const anyCards = model.columns.some((c) => c.cards.length);
    const columns = model.columns.filter((c) => {
      if (district && onlyFilteredRegions) {
        const relevant = trLower(c.region.name).includes(trLower(district.name))
          || c.cards.some((a) => a.neighborhoodIds.some((id) => model.nbById.get(id)?.districtId === district.id));
        if (!relevant) return false;
      }
      return showEmptyRegions || !anyCards || c.cards.length > 0;
    });
    return { district, unassigned, unassignedByDistrict, columns, hiddenEmpty: model.columns.filter((c) => !c.cards.length).length };
  }, [model, districtFilter, q, onlyFilteredRegions, showEmptyRegions]);

  if (!model || !view) return <Loading />;

  const onDragStart = (e: DragStartEvent) => setDrag(e.active.data.current as DragData);
  const onDragEnd = (e: DragEndEvent) => {
    const data = e.active.data.current as DragData | undefined;
    setDrag(null);
    const over = e.over?.id ? String(e.over.id) : null;
    if (!data || !over) return;
    if (data.type === 'card') {
      const a = data.assignment;
      if (over.startsWith('card:')) {
        const target = model.shiftAssignments.find((x) => x.id === Number(over.slice(5)));
        if (!target || target.id === a.id) return;
        move.mutate({ id: a.id, regionId: target.regionId, position: target.position });
      } else if (over.startsWith('col:')) {
        const regionId = Number(over.slice(4));
        const end = model.shiftAssignments.filter((x) => x.regionId === regionId && x.id !== a.id).length;
        if (regionId !== a.regionId || a.position !== end) move.mutate({ id: a.id, regionId, position: end });
      }
    } else {
      if (over.startsWith('card:')) {
        const target = Number(over.slice(5));
        if (target !== data.from) assign.mutate({ shift, neighborhoodIds: data.ids, assignmentId: target });
      } else if (over === 'backlog' && data.from != null) {
        assign.mutate({ shift, neighborhoodIds: data.ids, assignmentId: null });
      } else return;
      setSelected(new Set());
    }
  };
  const toggleSel = (id: number) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDrag(null)}>
      <div className="flex h-full min-h-0 flex-col max-md:h-auto">
        <div className="space-y-2.5 border-b border-line bg-white px-5 py-3 max-md:px-3">
          <DistrictPills districts={model.districts} value={districtFilter} onChange={setDistrictFilter} counts={view.unassignedByDistrict} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {view.district && (
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={onlyFilteredRegions} onChange={toggleOnlyFiltered} className="accent-plum" />Yalnız {view.district.name} bölgeleri</label>
            )}
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={showEmptyRegions} onChange={toggleEmpty} className="accent-plum" />Boş bölgeleri göster{view.hiddenEmpty > 0 && !showEmptyRegions && <span className="text-mute">({view.hiddenEmpty})</span>}</label>
            <span className="text-xs text-mute max-md:hidden">{edit ? 'İpucu: mahalleyi taşımacı kartına sürükleyin. Çoklu seçim için mahallelere tıklayın.' : 'Görüntüleme modundasınız. Değişiklik yapma yetkiniz yok.'}</span>
            <ClearFilters active={districtFilter != null || !!q || showEmptyRegions || selected.size > 0}
              onClear={() => { setDistrictFilter(null); setQ(''); setSelected(new Set()); if (showEmptyRegions) toggleEmpty(); if (!onlyFilteredRegions) toggleOnlyFiltered(); }} />
            <span className="flex-1" />
            {edit && <button className="btn-outline h-8" onClick={() => setCarrierDlg({ open: true })}><UserPlus size={15} />Taşımacı</button>}
            {edit && <button className="btn-outline h-8" onClick={() => setRegionDlg({ open: true, region: null })}><Plus size={15} />Bölge</button>}
          </div>
        </div>

        <div className="flex min-h-0 flex-1 max-md:flex-none max-md:flex-col">
          <Backlog items={view.unassigned} selected={selected} onToggle={toggleSel} onOpen={setDrawer} q={q} setQ={setQ}
            title={view.district ? `${view.district.name} · atanmamış` : 'Atanmamış mahalleler'} model={model} />
          <div className="flex min-w-0 flex-1 gap-3 overflow-x-auto p-4 max-md:snap-x max-md:snap-mandatory max-md:items-start max-md:px-3 max-md:scroll-px-3">
            {view.columns.length === 0 && <div className="w-full"><Empty title="Bu filtrede bölge yok">“Boş bölgeleri göster” seçeneğini açın ya da yeni bölge ekleyin.</Empty></div>}
            {view.columns.map((c) => (
              <Column key={c.region.id} region={c.region} cards={c.cards} model={model} highlight={view.district?.id ?? null} edit={edit}
                onEdit={() => setRegionDlg({ open: true, region: c.region })}
                onAddCarrier={() => setCarrierDlg({ open: true, regionId: c.region.id })}
                onEditCarrier={(id) => setCarrierDlg({ open: true, carrierId: id })}
                onOpenNb={setDrawer} onUnassign={(id) => assign.mutate({ shift, neighborhoodIds: [id], assignmentId: null })} />
            ))}
          </div>
        </div>
      </div>

      <DragOverlay dropAnimation={null}>
        {drag?.type === 'card' && <CardBody assignment={drag.assignment} model={model} overlay />}
        {drag?.type === 'nb' && (
          <div className="chip bg-plum px-3 py-1.5 text-sm text-white shadow-lg">
            {drag.ids.length > 1 ? `${drag.ids.length} mahalle` : model.nbById.get(drag.ids[0]!)?.name}
          </div>
        )}
      </DragOverlay>

      <NeighborhoodDrawer id={drawer} onClose={() => setDrawer(null)} onSelect={setDrawer} />
      <RegionDialog open={regionDlg.open} region={regionDlg.region} onClose={() => setRegionDlg({ open: false })} />
      <CarrierDialog open={carrierDlg.open} carrier={carrierDlg.carrierId ? model.carrierById.get(carrierDlg.carrierId) : null}
        defaults={{ regionId: carrierDlg.regionId, shift }} onClose={() => setCarrierDlg({ open: false })} />
    </DndContext>
  );
}

function Backlog({ items, selected, onToggle, onOpen, q, setQ, title, model }: {
  items: Neighborhood[]; selected: Set<number>; onToggle: (id: number) => void; onOpen: (id: number) => void;
  q: string; setQ: (s: string) => void; title: string; model: Model;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: 'backlog' });
  return (
    <section ref={setNodeRef} aria-label={title}
      className={clsx('flex w-72 shrink-0 flex-col border-r border-line bg-white transition-colors max-lg:w-60 max-md:max-h-[42vh] max-md:w-full max-md:border-b max-md:border-r-0', isOver && 'bg-brand-50')}>
      <div className="space-y-2 border-b border-line p-3">
        <div className="flex items-baseline gap-2"><h2 className="mr-auto text-[15px] font-semibold">{title}</h2><span className="text-sm text-mute">{items.length}</span></div>
        <div className="relative">
          <Search size={15} className="absolute left-2.5 top-2.5 text-mute" />
          <input className="input w-full pl-8" placeholder="Mahalle ara" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {selected.size > 0 && <div className="text-xs text-plum">{selected.size} mahalle seçili, birini sürükleyin</div>}
      </div>
      <div className="flex-1 space-y-1 overflow-auto overscroll-contain p-2">
        {items.length === 0 && <Empty title="Hepsi atanmış">Bu filtrede atanmamış mahalle kalmadı.</Empty>}
        {items.map((n) => (
          <BacklogItem key={n.id} n={n} selected={selected} onToggle={onToggle} onOpen={onOpen} color={model.districts.find((d) => d.id === n.districtId)?.color ?? '#999'} />
        ))}
      </div>
    </section>
  );
}

function BacklogItem({ n, selected, onToggle, onOpen, color }: { n: Neighborhood; selected: Set<number>; onToggle: (id: number) => void; onOpen: (id: number) => void; color: string }) {
  const ids = selected.has(n.id) ? [...selected] : [n.id];
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: `nb:${n.id}:b`, data: { type: 'nb', ids, from: null } satisfies DragData });
  const sel = selected.has(n.id);
  return (
    <div ref={setNodeRef} {...listeners} {...attributes}
      className={clsx('group flex cursor-grab select-none items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm [-webkit-touch-callout:none] active:cursor-grabbing',
        sel ? 'border-plum bg-plum-50' : 'border-transparent hover:border-line hover:bg-canvas', isDragging && 'opacity-40')}
      onClick={() => onToggle(n.id)}>
      <Dot color={color} className="size-2" />
      <span className="mr-auto truncate">{n.name}</span>
      <span className="text-xs text-mute">{n.streetCount} sk</span>
      <button className="hidden text-xs text-plum underline group-hover:inline max-md:inline" onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onOpen(n.id); }}>detay</button>
    </div>
  );
}

function Column({ region, cards, model, highlight, edit, onEdit, onAddCarrier, onEditCarrier, onOpenNb, onUnassign }: {
  region: Region; cards: Assignment[]; model: Model; highlight: number | null; edit: boolean;
  onEdit: () => void; onAddCarrier: () => void; onEditCarrier: (id: number) => void; onOpenNb: (id: number) => void; onUnassign: (id: number, from: number) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${region.id}` });
  const total = model.load(cards.flatMap((c) => c.neighborhoodIds));
  return (
    <section ref={setNodeRef} aria-label={region.name}
      className={clsx('flex w-[300px] shrink-0 flex-col rounded-2xl border bg-plum-50/60 transition-colors max-md:w-[86vw] max-md:snap-start', isOver ? 'border-brand bg-brand-50' : 'border-line')}>
      <header className="flex items-center gap-2 px-3 pb-2 pt-3">
        <span className="h-5 w-1.5 rounded-full" style={{ background: region.color }} />
        <h2 className="mr-auto truncate text-[15px] font-semibold">{region.name}</h2>
        <span className="chip bg-white text-mute">{cards.length}</span>
        {edit && <button className="btn-ghost size-7 justify-center p-0" onClick={onEdit} aria-label={`${region.name} düzenle`}><Pencil size={14} /></button>}
      </header>
      <div className="px-3 pb-2 text-xs text-mute">{total.neighborhoods} mahalle · {fmt(total.streets)} sokak · {fmt(total.km)} km</div>
      <SortableContext id={`col:${region.id}`} items={cards.map((c) => `card:${c.id}`)} strategy={verticalListSortingStrategy}>
        <div className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2 max-md:overflow-visible">
          {cards.map((a) => <SortableCard key={a.id} assignment={a} model={model} highlight={highlight} onEditCarrier={onEditCarrier} onOpenNb={onOpenNb} onUnassign={onUnassign} />)}
          {cards.length === 0 && <div className="grid flex-1 place-items-center rounded-xl border border-dashed border-line text-xs text-mute">Taşımacı kartını buraya bırakın</div>}
        </div>
      </SortableContext>
      {edit && (
        <button className="m-2 mt-0 flex h-9 items-center justify-center gap-1 rounded-lg text-sm text-mute hover:bg-white hover:text-ink" onClick={onAddCarrier}>
          <Plus size={15} />Taşımacı ekle
        </button>
      )}
    </section>
  );
}

function SortableCard(props: { assignment: Assignment; model: Model; highlight: number | null; onEditCarrier: (id: number) => void; onOpenNb: (id: number) => void; onUnassign: (id: number, from: number) => void }) {
  const { assignment } = props;
  const s = useSortable({ id: `card:${assignment.id}`, data: { type: 'card', assignment } satisfies DragData });
  const nbOver = s.isOver && (s.active?.data.current as DragData | undefined)?.type === 'nb';
  return (
    <div ref={s.setNodeRef} style={{ transform: CSS.Translate.toString(s.transform), transition: s.transition }}
      className={clsx(s.isDragging && 'opacity-30')}>
      <CardBody {...props} handle={<button {...s.listeners} {...s.attributes} className="cursor-grab touch-none text-mute hover:text-ink active:cursor-grabbing" aria-label="Kartı taşı"><GripVertical size={16} /></button>}
        dropTarget={nbOver} />
    </div>
  );
}

function CardBody({ assignment, model, highlight = null, handle, overlay, dropTarget, onEditCarrier, onOpenNb, onUnassign }: {
  assignment: Assignment; model: Model; highlight?: number | null; handle?: ReactNode; overlay?: boolean; dropTarget?: boolean;
  onEditCarrier?: (id: number) => void; onOpenNb?: (id: number) => void; onUnassign?: (id: number, from: number) => void;
}) {
  const c = model.carrierById.get(assignment.carrierId);
  if (!c) return null;
  const load = model.load(assignment.neighborhoodIds);
  const nbs = assignment.neighborhoodIds.map((id) => model.nbById.get(id)!).filter(Boolean)
    .sort((a, b) => Number(b.districtId === highlight) - Number(a.districtId === highlight) || trCompare(a.name, b.name));
  return (
    <article className={clsx('rounded-xl border bg-white p-2.5 shadow-sm transition-shadow', overlay && 'rotate-1 shadow-xl', dropTarget ? 'border-brand ring-2 ring-brand/30' : 'border-line')}
      style={{ borderLeftWidth: 4, borderLeftColor: c.color }}>
      <div className="flex items-center gap-2">
        {handle}
        <Avatar name={c.fullName} color={c.color} size={30} />
        <button className="min-w-0 flex-1 text-left" onClick={() => onEditCarrier?.(c.id)}>
          <div className="truncate font-semibold leading-tight hover:underline">{c.fullName}</div>
          <div className="whitespace-nowrap text-xs text-mute">{c.plate ?? 'plaka yok'}</div>
        </button>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 text-center">
        {[['Mahalle', load.neighborhoods], ['Sokak', load.streets], ['km', load.km]].map(([k, v]) => (
          <div key={k as string} className="rounded-md bg-canvas py-1"><div className="text-sm font-semibold">{fmt(v as number)}</div><div className="text-[10.5px] text-mute">{k}</div></div>
        ))}
      </div>
      {nbs.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {nbs.slice(0, overlay ? 6 : 40).map((n) => (
            <NbChip key={n.id} n={n} from={assignment.id} dim={highlight != null && n.districtId !== highlight} onOpen={onOpenNb} onRemove={onUnassign} />
          ))}
        </div>
      )}
      {nbs.length === 0 && <div className="mt-2 rounded-md border border-dashed border-line py-1.5 text-center text-[11.5px] text-mute">Mahalle sürükleyin</div>}
    </article>
  );
}

function NbChip({ n, from, dim, onOpen, onRemove }: { n: Neighborhood; from: number; dim: boolean; onOpen?: (id: number) => void; onRemove?: (id: number, from: number) => void }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: `nb:${n.id}:${from}`, data: { type: 'nb', ids: [n.id], from } satisfies DragData });
  return (
    <span ref={setNodeRef} {...listeners} {...attributes}
      className={clsx('chip group cursor-grab select-none border border-line bg-white pr-1 text-[11.5px] [-webkit-touch-callout:none] active:cursor-grabbing', dim && 'opacity-45', isDragging && 'opacity-30')}
      title={`${n.name} · ${n.districtName}`}>
      <button onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onClick={() => onOpen?.(n.id)} className="hover:underline">{n.name}</button>
      <button onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onClick={() => onRemove?.(n.id, from)} aria-label={`${n.name} atamasını kaldır`}
        className="rounded-full p-0.5 text-mute opacity-0 hover:bg-plum-50 hover:text-ink group-hover:opacity-100 max-md:opacity-100"><X size={11} /></button>
    </span>
  );
}
