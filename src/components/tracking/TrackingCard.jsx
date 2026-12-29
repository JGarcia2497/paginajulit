import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { storage } from '../../services/storage';
import { toast } from '../../utils/toast';
import { MARK_SOURCES, recordProposals } from '../../utils/marks';
import { WEIGHT_SOURCES, buildTrackingRows, changeText, fmtNum, pointText, rowKeyFor, setText, shortDay } from '../../utils/tracking';
import SegmentedControl from '../ui/SegmentedControl';
import ScrollShadow from '../ui/ScrollShadow';
import { MiniLine, OriginMark, PointsChart } from '../charts/TrackCharts';
import TrackingFormModal from './TrackingFormModal';
import './TrackingCard.css';

/* Tarjeta Seguimiento (fase 14): una línea de 32 px por ejercicio, test o peso.
   Al pulsarla se despliega su gráfico y su historial (solo una a la vez).
   `focus` = { exerciseId | definitionId, at } abre una fila desde fuera. */
const KINDS = [['fuerza', 'Fuerza'], ['test', 'Tests'], ['peso', 'Peso']];
const MAX_ROWS = 10;

const sourceLabel = (row, p) => (row.kind === 'fuerza' ? (MARK_SOURCES[p.source] || MARK_SOURCES.coach)
  : row.kind === 'peso' ? WEIGHT_SOURCES[p.source] : p.source === 'assessment' ? 'Valoración' : '');

export default function TrackingCard({ client, data, onChanged, focus }) {
  const [filter, setFilter] = useState('todo');
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null); // null | { type, item?, refId? }
  const cardRef = useRef(null);

  const rows = useMemo(() => buildTrackingRows({
    marks: data.markData?.marks || [], testResults: data.testResults, definitions: data.definitions,
    assessments: data.assessments, checkins: data.checkins, bodyWeights: data.bodyWeights, profileWeight: client.weight,
    proposals: data.markData ? recordProposals({ results: data.results, saved: data.markData.saved, marks: data.markData.marks }) : undefined,
  }), [data, client.weight]);

  const kinds = KINDS.filter(([k]) => rows.some(r => r.kind === k));
  const active = kinds.some(([k]) => k === filter) ? filter : 'todo';
  const shown = active === 'todo' ? rows : rows.filter(r => r.kind === active);

  // Desde un hito de la línea de tiempo: se abre su fila y se lleva a la vista.
  const [seen, setSeen] = useState(focus);
  if (focus && focus !== seen) {
    setSeen(focus);
    const key = rowKeyFor(rows, focus);
    if (key) { setFilter('todo'); setOpen(key); }
  }
  useEffect(() => {
    if (!focus) return;
    cardRef.current?.querySelector('.st__item--open')?.scrollIntoView({ block: 'nearest' });
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focus]);

  const toggle = (key, el) => {
    const next = open === key ? null : key;
    setOpen(next);
    if (next) requestAnimationFrame(() => el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };

  const remove = async (row, p) => {
    if (!window.confirm(`¿Borrar ${pointText(row, p)} de ${row.name}${p.date ? ` (${shortDay(p.date)})` : ''}? No se puede deshacer.`)) return;
    try {
      // La de un entrenamiento no se borra: se descarta, para que no vuelva a salir.
      if (p.edit.type === 'fuerza' && p.edit.item.resultId) await storage.saveClientMark({ ...p.edit.item, clientId: client.id, dismissed: true });
      else if (p.edit.type === 'fuerza') await storage.deleteClientMark(p.edit.item.id);
      else if (p.edit.type === 'test') await storage.deleteTestResult(p.edit.item.id);
      else await storage.deleteBodyWeight(p.edit.item.id);
      toast.success('Dato borrado');
      await onChanged();
    } catch (err) {
      console.error(err);
      toast.error('No se pudo borrar: ' + (err.message || 'error'));
    }
  };

  // Posible récord: aceptar o descartar guarda un registro ligado a esa sesión.
  const [deciding, setDeciding] = useState(false);
  const decide = async (row, dismissed) => {
    const p = row.proposal;
    setDeciding(true);
    try {
      const saved = await storage.saveClientMark({ clientId: client.id, exerciseId: p.exerciseId, exerciseName: row.name, value: p.value, load: p.load, reps: p.reps, rir: p.rir, date: p.date, source: 'record', resultId: p.resultId, dismissed });
      await onChanged();
      toast.success(dismissed ? 'Récord descartado' : 'Marca guardada', {
        action: { label: 'Deshacer', onClick: async () => { try { await storage.deleteClientMark(saved.id); await onChanged(); } catch (err) { toast.error('No se pudo deshacer: ' + err.message); } } },
      });
    } catch (err) {
      console.error(err);
      toast.error('No se pudo guardar: ' + (err.message || 'error'));
    } finally { setDeciding(false); }
  };

  const list = (
    <ul className="st__list">
      {shown.map(row => {
        const isOpen = open === row.key;
        const nums = row.points.filter(p => p.value !== null);
        return (
          <li key={row.key} className={`st__item ${isOpen ? 'st__item--open' : ''}`}>
            <div className={`st__row ${row.proposal ? 'st__row--prop' : ''}`}>
              <button type="button" className="st__name" aria-expanded={row.points.length ? isOpen : undefined} disabled={!row.points.length} title={row.name} onClick={e => toggle(row.key, e.currentTarget.closest('li'))}>{row.name}</button>
              <strong className="st__value">{pointText(row, row.last)}</strong>
              {!row.last ? <span className="st__change" /> : row.change !== null
                ? <span className={`st__change st__change--${row.tone}`} title="Cambio desde el primer dato">{changeText(row.change)}</span>
                : <span className="st__change st__change--flat">{row.points.length > 1 ? '' : row.kind === 'fuerza' ? '1ª marca' : '1er dato'}</span>}
              <span className="st__detail">
                {row.last && <span className="st__detail-text">{[row.last.detail, row.last.date ? shortDay(row.last.date) : sourceLabel(row, row.last)].filter(Boolean).join(' · ')}</span>}
                {row.proposal && (
                  <span className="st__prop">
                    <span title={`${setText(row.proposal, { withRir: true })} · ${shortDay(row.proposal.date)}`}>{row.proposal.first ? 'Primera marca' : 'Posible récord'}: <strong>{fmtNum(row.proposal.value)} kg</strong></span>
                    <button type="button" className="st__pbtn st__pbtn--yes" disabled={deciding} onClick={() => decide(row, false)} aria-label={`Aceptar ${fmtNum(row.proposal.value)} kg en ${row.name}`}>Aceptar</button>
                    <button type="button" className="st__pbtn" disabled={deciding} onClick={() => decide(row, true)} aria-label={`Descartar ${fmtNum(row.proposal.value)} kg en ${row.name}`}>Descartar</button>
                  </span>
                )}
              </span>
              <span className="st__mini"><MiniLine values={nums.slice(-12).map(p => p.value)} /></span>
              <span className="st__arrow">{!row.points.length ? null : isOpen ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}</span>
            </div>
            {isOpen && row.points.length > 0 && (
              <div className="st__panel">
                {nums.length > 1 && (
                  <PointsChart ariaLabel={`Evolución de ${row.name}`}
                    points={nums.map(p => ({ id: p.id, value: p.value, label: pointText({ ...row, unit: '' }, p), day: shortDay(p.date), source: p.source }))} />
                )}
                <ul className="st__history">
                  {[...row.points].reverse().map(p => {
                    const what = `${pointText(row, p)}${p.date ? ` del ${shortDay(p.date)}` : ''}`;
                    return (
                      <li key={p.id} className="st__h">
                        <svg className="st__h-dot" width="12" height="12" aria-hidden="true"><OriginMark source={p.source} /></svg>
                        <strong className="st__h-val">{pointText(row, p)}</strong>
                        <span className="st__h-day">{shortDay(p.date)}</span>
                        <span className="st__h-text">{[p.detailLong, sourceLabel(row, p)].filter(Boolean).join(' · ')}</span>
                        {p.editable && (
                          <span className="st__h-tools">
                            <button type="button" className="st__icon" onClick={() => setForm(p.edit)} aria-label={`Editar ${what}`} title="Editar"><Pencil size={14} aria-hidden="true" /></button>
                            <button type="button" className="st__icon st__icon--del" onClick={() => remove(row, p)} aria-label={`Borrar ${what}`} title="Borrar"><Trash2 size={14} aria-hidden="true" /></button>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <section ref={cardRef} id="sg-tracking" className="sg__card st" aria-label="Seguimiento">
      <header className="st__head">
        <span className="sg__bar" style={{ background: 'var(--accent)' }} aria-hidden="true" />
        <h3 className="sg__title st__title">Seguimiento</h3>
        {kinds.length > 1 && (
          <SegmentedControl size="sm" ariaLabel="Qué ver" value={active} onChange={setFilter}
            options={[{ value: 'todo', label: 'Todo' }, ...kinds.map(([value, label]) => ({ value, label }))]} />
        )}
        <button type="button" className="st__add" onClick={() => setForm({ type: active === 'todo' ? 'fuerza' : active })}><Plus size={14} strokeWidth={2.25} aria-hidden="true" />Añadir</button>
      </header>
      {rows.length === 0 ? <p className="sg__empty st__empty">Sin marcas, tests ni peso todavía.</p>
        : shown.length > MAX_ROWS
          ? <ScrollShadow className="st__scroll" innerClassName={open ? 'st__inner st__inner--open' : 'st__inner'}>{list}</ScrollShadow>
          : list}
      {form && (
        <TrackingFormModal client={client} type={form.type} item={form.item} definitions={data.definitions}
          onClose={() => setForm(null)} onSaved={async () => { setForm(null); await onChanged(); }} />
      )}
    </section>
  );
}
