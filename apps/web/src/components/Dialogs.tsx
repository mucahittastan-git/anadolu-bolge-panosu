import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Trash2 } from 'lucide-react';
import { SHIFTS, SHIFT_LABEL, type Carrier, type Region, type Shift } from '@tms/shared';
import { useBoardActions, useModel } from '../api/hooks';
import { useCan } from '../api/auth';
import { PALETTE } from '../lib/format';
import { Field, Modal, ShiftIcon } from './ui';

function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {PALETTE.map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)} aria-label={c} aria-pressed={value === c}
          className={clsx('size-7 rounded-full ring-offset-2', value === c && 'ring-2 ring-plum')} style={{ background: c }} />
      ))}
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0" aria-label="Özel renk" />
    </div>
  );
}

export function RegionDialog({ region, open, onClose }: { region?: Region | null; open: boolean; onClose: () => void }) {
  const { saveRegion, deleteRegion } = useBoardActions();
  const [name, setName] = useState('');
  const [color, setColor] = useState(PALETTE[0]!);
  useEffect(() => { if (open) { setName(region?.name ?? ''); setColor(region?.color ?? PALETTE[Math.floor(Math.random() * PALETTE.length)]!); } }, [open, region]);
  const submit = async () => { await saveRegion.mutateAsync({ id: region?.id, data: { name, color } }); onClose(); };
  return (
    <Modal open={open} onClose={onClose} title={region ? 'Bölgeyi düzenle' : 'Yeni bölge'}
      footer={<>
        {region && <button className="btn-ghost text-red-600" onClick={async () => { await deleteRegion.mutateAsync(region.id); onClose(); }}><Trash2 size={16} />Sil</button>}
        <span className="flex-1" />
        <button className="btn-outline" onClick={onClose}>Vazgeç</button>
        <button className="btn-primary" disabled={!name.trim() || saveRegion.isPending} onClick={submit}>Kaydet</button>
      </>}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Bölge adı"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Örn. Kartal Sahil" /></Field>
        <Field label="Renk"><ColorPicker value={color} onChange={setColor} /></Field>
      </form>
    </Modal>
  );
}

export function CarrierDialog({ carrier, open, onClose, defaults }: {
  carrier?: Carrier | null; open: boolean; onClose: () => void; defaults?: { regionId?: number; shift?: Shift };
}) {
  const model = useModel('sabah');
  const { saveCarrier, deleteCarrier, move, addToShift, removeFromShift } = useBoardActions();
  const { edit } = useCan();
  const [f, setF] = useState({ fullName: '', plate: '', phone: '', color: PALETTE[0]!, regionId: 0, shift: 'sabah' as Shift });
  useEffect(() => {
    if (!open) return;
    setF({
      fullName: carrier?.fullName ?? '', plate: carrier?.plate ?? '', phone: carrier?.phone ?? '', color: carrier?.color ?? PALETTE[0]!,
      regionId: defaults?.regionId ?? model?.board.regions[0]?.id ?? 0, shift: defaults?.shift ?? 'sabah',
    });
  }, [open, carrier, defaults, model?.board.regions]);
  if (!model) return null;
  const regions = model.board.regions;
  const places = carrier ? model.carrierPlaces(carrier.id) : [];

  const submit = async () => {
    const data = { fullName: f.fullName, plate: f.plate || null, phone: f.phone || null, color: f.color };
    await saveCarrier.mutateAsync(carrier ? { id: carrier.id, data } : { data: { ...data, regionId: f.regionId || undefined, shift: f.shift } });
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={carrier ? carrier.fullName : 'Yeni taşımacı'}
      footer={<>
        {carrier && edit && <button className="btn-ghost text-red-600" onClick={async () => { if (confirm(`${carrier.fullName} silinsin mi? Tüm vardiya görevleri ve mahalle atamaları kalkar.`)) { await deleteCarrier.mutateAsync(carrier.id); onClose(); } }}><Trash2 size={16} />Sil</button>}
        <span className="flex-1" />
        <button className="btn-outline" onClick={onClose}>Vazgeç</button>
        {edit && <button className="btn-primary" disabled={f.fullName.trim().length < 2 || saveCarrier.isPending} onClick={submit}>Kaydet</button>}
      </>}>
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (edit) void submit(); }}>
        <fieldset disabled={!edit} className="contents">
        <Field label="Ad soyad"><input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} autoFocus /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Plaka"><input className="input uppercase" value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toLocaleUpperCase('tr') })} placeholder="34 ABC 123" /></Field>
          <Field label="Telefon"><input className="input" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="05xx xxx xx xx" /></Field>
        </div>
        <Field label="Kart rengi"><ColorPicker value={f.color} onChange={(color) => setF({ ...f, color })} /></Field>
        {!carrier && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Bölge">
              <select className="input" value={f.regionId} onChange={(e) => setF({ ...f, regionId: Number(e.target.value) })}>
                <option value={0}>Bölgesiz</option>
                {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </Field>
            <Field label="Vardiya">
              <select className="input" value={f.shift} onChange={(e) => setF({ ...f, shift: e.target.value as Shift })}>
                {SHIFTS.map((s) => <option key={s} value={s}>{SHIFT_LABEL[s]}</option>)}
              </select>
            </Field>
          </div>
        )}
        </fieldset>
      </form>
      {carrier && (
        <fieldset disabled={!edit} className="mt-5 grid gap-2">
          <h3 className="text-sm font-semibold">Vardiyalar</h3>
          {SHIFTS.map((s) => {
            const p = places.find((x) => x.assignment.shift === s);
            return (
              <div key={s} className="flex items-center gap-2 rounded-lg border border-line p-2">
                <ShiftIcon shift={s} /><span className="w-14 text-sm font-medium">{SHIFT_LABEL[s]}</span>
                {p ? (
                  <>
                    <select className="input h-8 flex-1" value={p.region.id}
                      onChange={(e) => move.mutate({ id: p.assignment.id, regionId: Number(e.target.value), position: 999 })}>
                      {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                    <span className="text-xs text-mute">{p.assignment.neighborhoodIds.length} mahalle</span>
                    <button className="btn-ghost h-8 text-red-600" onClick={() => removeFromShift.mutate(p.assignment.id)}>Çıkar</button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 text-sm text-mute">Bu vardiyada değil</span>
                    <select className="input h-8" value="" onChange={(e) => e.target.value && addToShift.mutate({ carrierId: carrier.id, regionId: Number(e.target.value), shift: s })}>
                      <option value="">Bölgeye ekle…</option>
                      {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                  </>
                )}
              </div>
            );
          })}
        </fieldset>
      )}
    </Modal>
  );
}
