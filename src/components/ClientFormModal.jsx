import { X } from 'lucide-react';
import FilterSelect from './ui/FilterSelect';
import { CLIENT_STATES } from '../utils/clientState';
import GroupTreeSelect from './ui/GroupTreeSelect';
import { overlayCloseProps } from '../utils/overlayClose';
import './assign/WorkoutAssignmentModal.css';
import './ClientFormModal.css';

/* Añadir / editar cliente. Mismo estilo que las ventanas de asignar sesión y
   programa: dos columnas, controles de 40 px, Cancelar y "Crear cliente".
   Solo lo básico: lo deportivo, la altura y el peso se rellenan en la
   valoración (una sola fuente). */
const GENDERS = [{ value: 'male', label: 'Masculino' }, { value: 'female', label: 'Femenino' }, { value: 'other', label: 'Otro' }];

export default function ClientFormModal({ form, setForm, formError, setFormError, editing, groups, subgroups, onSubmit, onClose, onImage }) {
  const set = (key) => (e) => { setForm(f => ({ ...f, [key]: e.target.value })); setFormError(''); };
  const groupIdSet = new Set(groups.map(g => String(g.id)));
  const picked = [...form.groupIds, ...form.subgroupIds];
  const onGroups = (ids) => setForm(f => ({ ...f, groupIds: ids.filter(i => groupIdSet.has(String(i))), subgroupIds: ids.filter(i => !groupIdSet.has(String(i))) }));

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="cf-title" {...overlayCloseProps(onClose)}>
      <div className="el__modal modal--wide cf" onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <h2 id="cf-title" className="wa__title">{editing ? 'Editar perfil' : 'Añadir cliente'}</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <form className="wa__form" onSubmit={onSubmit} noValidate>
          <div className="wa__body cf__body">
            <section className="wa__col">
              <label className="cf__field" htmlFor="form-firstname"><span className="cf__label">Nombre *</span>
                <input id="form-firstname" className={`cf__input ${formError ? 'cf__input--error' : ''}`} value={form.firstName} onChange={set('firstName')} placeholder="Aitor" autoFocus required />
              </label>
              <label className="cf__field" htmlFor="form-lastname"><span className="cf__label">Apellidos *</span>
                <input id="form-lastname" className={`cf__input ${formError ? 'cf__input--error' : ''}`} value={form.lastName} onChange={set('lastName')} placeholder="García" required />
              </label>
              <label className="cf__field" htmlFor="form-email"><span className="cf__label">Email</span>
                <input id="form-email" type="email" className="cf__input" value={form.email} onChange={set('email')} placeholder="nombre@correo.com" />
              </label>
              <label className="cf__field" htmlFor="form-phone"><span className="cf__label">Teléfono</span>
                <input id="form-phone" type="tel" className="cf__input" value={form.phone} onChange={set('phone')} placeholder="600 11 22 33" />
              </label>
            </section>
            <section className="wa__col">
              <label className="cf__field" htmlFor="form-birth"><span className="cf__label">Fecha de nacimiento</span>
                <input id="form-birth" type="date" className="cf__input" value={form.birthDate} onChange={set('birthDate')} />
              </label>
              <div className="cf__field"><span className="cf__label">Sexo</span>
                <FilterSelect field className="fsel--field" ariaLabel="Sexo" placeholder="Sin indicar" options={GENDERS} value={form.gender || null} onChange={v => setForm(f => ({ ...f, gender: v || '' }))} searchPlaceholder="Buscar…" />
              </div>
              <div className="cf__field"><span className="cf__label">Estado</span>
                <FilterSelect field className="fsel--field" ariaLabel="Estado del cliente" clearable={false} options={CLIENT_STATES}
                  value={form.clientState || 'active'} onChange={v => setForm(f => ({ ...f, clientState: v || 'active' }))} searchPlaceholder="Buscar…" />
              </div>
              <div className="cf__field"><span className="cf__label">Grupos</span>
                <GroupTreeSelect field multiple ariaLabel="Grupos" placeholder="Sin grupo" groups={groups} subgroups={subgroups} value={picked} onChange={onGroups} />
              </div>
              <div className="cf__field"><span className="cf__label">Foto</span>
                <div className="cf__photo">
                  {form.image && <img src={form.image} className="cf__photo-img" alt="Vista previa" />}
                  <input id="form-photo" type="file" accept="image/*" aria-label="Foto de perfil" className="cf__file" onChange={onImage} />
                  {form.image && <button type="button" className="cf__link" onClick={() => setForm(f => ({ ...f, image: '' }))}>Quitar</button>}
                </div>
              </div>
            </section>
          </div>
          {formError && <p className="cf__error" role="alert">{formError}</p>}
          <div className="wa__foot">
            <button type="button" className="el__btn el__btn--ghost" onClick={onClose}>Cancelar</button>
            <button type="submit" className="el__btn el__btn--primary">{editing ? 'Guardar cambios' : 'Crear cliente'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
