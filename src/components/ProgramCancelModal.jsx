import { useEffect, useState } from 'react';
import { Users, X } from 'lucide-react';
import { storage } from '../services/storage';
import { cancelTeam } from '../services/teamSync';
import { toast } from '../utils/toast';
import { overlayCloseProps } from '../utils/overlayClose';
import './assign/WorkoutAssignmentModal.css';
import './ProgramCancel.css';

/* Cancelar o desasignar un programa (fase 9b). Enseña a quién afecta, con las
   sesiones que aún no se han hecho de cada cliente, y deja elegir:
   - quitar solo las sesiones aún no hechas (las hechas se conservan siempre), o
   - dejar las sesiones como están y solo dar el programa por cancelado.
   `assignments`: asignaciones de programa activas (pueden ser de varios clientes).
   `teams`: [{ id, name }] equipos que lo tienen; se les cancela a todos a la vez. */
const fullName = (c) => `${c?.firstName || ''} ${c?.lastName || ''}`.trim();

const NO_TEAMS = [];

export default function ProgramCancelModal({ assignments, teams = NO_TEAMS, programName, clients, onClose, onDone }) {
  const [counts, setCounts] = useState({}); // id → { pending, done }
  const [mode, setMode] = useState('remove'); // remove | keep
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let alive = true;
    const lists = [
      ...assignments.map(pa => [pa.id, () => storage.getProgramAssignmentSessions(pa)]),
      ...teams.map(t => [t.id, () => storage.getTeamCopies(t.id)]),
    ];
    Promise.all(lists.map(async ([id, read]) => {
      const list = await read();
      return [id, {
        pending: list.filter(x => x.status === 'pending').length,
        done: list.filter(x => x.status === 'completed').length
      }];
    })).then(rows => { if (alive) setCounts(Object.fromEntries(rows)); })
      .catch(() => { if (alive) setErrorMsg('No se pudieron contar las sesiones.'); });
    return () => { alive = false; };
  }, [assignments, teams]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const nameOf = (id) => fullName(clients.find(c => String(c.id) === String(id))) || 'Cliente';
  const loaded = Object.keys(counts).length === assignments.length + teams.length;
  const totalPending = Object.values(counts).reduce((n, c) => n + c.pending, 0);

  const confirm = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      let removed = 0;
      for (const t of teams) removed += (await cancelTeam(t.id, { keepSessions: mode !== 'remove' })).removed;
      const res = await storage.cancelProgramAssignments(assignments, { removePending: mode === 'remove' });
      removed += res.removed;
      toast.success(mode === 'remove'
        ? `Programa cancelado · ${removed} ${removed === 1 ? 'sesión quitada' : 'sesiones quitadas'}`
        : 'Programa cancelado · las sesiones se quedan como estaban');
      onDone?.();
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'No se pudo cancelar el programa.');
      setSaving(false);
    }
  };

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="pcm-title" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal pcm" onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <h2 id="pcm-title" className="wa__title">Cancelar programa</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar">
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        <div className="pcm__body">
          <p className="pcm__lead">
            «{programName}» dejará de estar activo para {teams.length > 0 ? (assignments.length + teams.length === 1 ? 'todo el equipo' : 'estos equipos y clientes') : assignments.length === 1 ? 'este cliente' : `estos ${assignments.length} clientes`}:
          </p>
          <ul className="pcm__list" aria-label="Clientes afectados">
            {teams.map(t => (
              <li key={t.id} className="pcm__row">
                <span className="pcm__who"><Users size={14} strokeWidth={2} aria-hidden="true" /> {t.name}</span>
                <span className="pcm__muted">{counts[t.id] ? `${counts[t.id].pending} por hacer · ${counts[t.id].done} hechas` : '…'}</span>
              </li>
            ))}
            {assignments.map(pa => (
              <li key={pa.id} className="pcm__row">
                <span className="pcm__who">{nameOf(pa.clientId)}</span>
                <span className="pcm__muted">
                  {counts[pa.id] ? `${counts[pa.id].pending} por hacer · ${counts[pa.id].done} hechas` : '…'}
                </span>
              </li>
            ))}
          </ul>
          <div className="pcm__opts" role="radiogroup" aria-label="Qué hacer con las sesiones">
            <label className={`pcm__opt ${mode === 'remove' ? 'pcm__opt--on' : ''}`}>
              <input type="radio" name="pcm-mode" checked={mode === 'remove'} onChange={() => setMode('remove')} />
              <span>
                <strong>Quitar las sesiones aún no hechas</strong>
                <em>{loaded ? `${totalPending} ${totalPending === 1 ? 'sesión pendiente' : 'sesiones pendientes'}` : ''} · las hechas se conservan siempre</em>
              </span>
            </label>
            <label className={`pcm__opt ${mode === 'keep' ? 'pcm__opt--on' : ''}`}>
              <input type="radio" name="pcm-mode" checked={mode === 'keep'} onChange={() => setMode('keep')} />
              <span>
                <strong>Dejar las sesiones como están</strong>
                <em>Solo se marca el programa como cancelado</em>
              </span>
            </label>
          </div>
        </div>
        <div className="wa__foot">
          {errorMsg && <p className="wa__error" role="alert">{errorMsg}</p>}
          <button type="button" className="el__btn el__btn--ghost" onClick={onClose}>Volver</button>
          <button type="button" className="el__btn el__btn--primary" onClick={confirm} disabled={saving || !loaded}>
            {saving ? 'Cancelando…' : 'Cancelar programa'}
          </button>
        </div>
      </div>
    </div>
  );
}
