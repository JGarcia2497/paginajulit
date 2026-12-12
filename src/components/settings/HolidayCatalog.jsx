import { useState } from 'react';
import { CalendarPlus, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useHolidays } from '../../hooks/useHolidays';
import { HOLIDAY_TYPES, holidayTypeLabel, saveHoliday, deleteHoliday, addDefaultHolidays } from '../../services/holidays';
import { formatShortDay } from '../today/todayUtils';
import { toast } from '../../utils/toast';
import './HolidayCatalog.css';

const EMPTY = { date: '', name: '', type: 'nacional', tentative: false };

/* Catálogo de festivos: tabla (fecha, nombre, tipo, pendiente de confirmar)
   editable en la propia fila. Los festivos se pintan en Hoy, Agenda y el
   seguimiento de semanas, y avisan al asignar o reprogramar ese día. */
export default function HolidayCatalog() {
  const { holidays, reload } = useHolidays();
  const [editing, setEditing] = useState(null);   // fecha original o 'new'
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  const startEdit = (h) => { setEditing(h ? h.date : 'new'); setForm(h ? { ...EMPTY, ...h } : EMPTY); };
  const stopEdit = () => { setEditing(null); setForm(EMPTY); };

  const save = async (e) => {
    e.preventDefault();
    if (editing === 'new' || form.date !== editing) {
      if (holidays.some(h => h.date === form.date)) {
        toast.error(`Ya hay un festivo el ${formatShortDay(form.date)}.`);
        return;
      }
    }
    setBusy(true);
    try {
      await saveHoliday(form, editing === 'new' ? null : editing);
      await reload();
      toast.success('Festivo guardado');
      stopEdit();
    } catch (err) {
      toast.error('No se pudo guardar: ' + err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (h) => {
    if (!window.confirm(`¿Borrar el festivo "${h.name}" (${formatShortDay(h.date)})?`)) return;
    try {
      await deleteHoliday(h.date);
      await reload();
      toast.success('Festivo borrado');
    } catch (err) {
      toast.error('No se pudo borrar: ' + err.message);
    }
  };

  const addDefaults = async () => {
    setBusy(true);
    try {
      const n = await addDefaultHolidays(holidays);
      await reload();
      toast.success(n ? `Añadidos ${n} festivos` : 'Ya estaban todos los festivos de 2026-2027');
    } catch (err) {
      toast.error('No se pudieron añadir: ' + err.message);
    } finally {
      setBusy(false);
    }
  };

  const formRow = (key) => (
    <form key={key} className="hol__row hol__row--edit" onSubmit={save}>
      <input type="date" className="el__input hol__input" value={form.date} required aria-label="Fecha"
        onChange={e => setForm(f => ({ ...f, date: e.target.value }))} autoFocus />
      <input type="text" className="el__input hol__input" value={form.name} required maxLength={80} aria-label="Nombre"
        placeholder="Nombre del festivo" onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
      <select className="el__input hol__input" value={form.type} aria-label="Tipo"
        onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
        {HOLIDAY_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
      </select>
      <label className="hol__check">
        <input type="checkbox" checked={form.tentative} onChange={e => setForm(f => ({ ...f, tentative: e.target.checked }))} />
        <span className="hol__check-text">Pendiente</span>
      </label>
      <span className="hol__actions">
        <button type="submit" className="hol__icon-btn hol__icon-btn--ok" disabled={busy} aria-label="Guardar festivo" title="Guardar">
          <Check size={16} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button type="button" className="hol__icon-btn" onClick={stopEdit} disabled={busy} aria-label="Cancelar edición" title="Cancelar">
          <X size={16} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </span>
    </form>
  );

  let lastYear = null;
  return (
    <section className="hol" aria-label="Festivos">
      <div className="hol__toolbar">
        <button type="button" className="el__btn el__btn--primary hol__btn" onClick={() => startEdit(null)} disabled={editing !== null}>
          <Plus size={16} strokeWidth={2.25} aria-hidden="true" /> Añadir festivo
        </button>
        <button type="button" className="el__btn el__btn--ghost hol__btn" onClick={addDefaults} disabled={busy}
          title="Añade los festivos de diciembre de 2026 y de 2027 que no estén ya en la lista">
          <CalendarPlus size={16} strokeWidth={2} aria-hidden="true" /> Añadir los de 2026-2027 que falten
        </button>
      </div>

      <div className="hol__table" role="table" aria-label="Festivos">
        <div className="hol__row hol__row--head" role="row">
          <span role="columnheader">Fecha</span>
          <span role="columnheader">Nombre</span>
          <span role="columnheader">Tipo</span>
          <span role="columnheader">Confirmado</span>
          <span role="columnheader"><span className="sr-only">Acciones</span></span>
        </div>
        {editing === 'new' && formRow('new')}
        {holidays.length === 0 && editing !== 'new' && (
          <p className="hol__empty">No hay festivos. Añade uno o carga los de 2026-2027.</p>
        )}
        {holidays.map(h => {
          const year = h.date.slice(0, 4);
          const yearRow = year !== lastYear ? <div key={`y-${year}`} className="hol__year" role="row"><span role="cell">{year}</span></div> : null;
          lastYear = year;
          if (editing === h.date) return [yearRow, formRow(h.date)];
          return [
            yearRow,
            <div key={h.date} className="hol__row" role="row">
              <span role="cell" className="hol__date">{formatShortDay(h.date)}</span>
              <span role="cell" className="hol__name">{h.name}</span>
              <span role="cell" className="hol__type">{holidayTypeLabel(h.type)}</span>
              <span role="cell" className={h.tentative ? 'hol__pending' : 'hol__ok'}>{h.tentative ? 'Pendiente' : 'Sí'}</span>
              <span role="cell" className="hol__actions">
                <button type="button" className="hol__icon-btn" onClick={() => startEdit(h)} disabled={editing !== null} aria-label={`Editar ${h.name}`} title="Editar">
                  <Pencil size={15} strokeWidth={2} aria-hidden="true" />
                </button>
                <button type="button" className="hol__icon-btn hol__icon-btn--danger" onClick={() => remove(h)} disabled={editing !== null} aria-label={`Borrar ${h.name}`} title="Borrar">
                  <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                </button>
              </span>
            </div>
          ];
        })}
      </div>
    </section>
  );
}
