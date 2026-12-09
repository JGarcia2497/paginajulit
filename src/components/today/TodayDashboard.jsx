import { Link } from 'react-router-dom';

// Pantalla "Hoy": provisional hasta que esté el resumen del día.
export default function TodayDashboard() {
  return (
    <section className="cm" aria-labelledby="today-title">
      <h1 id="today-title" className="cm__title">Hoy</h1>
      <p className="cm__subtitle">
        El resumen del día está en preparación. Mientras tanto, tienes todo en <Link to="/coach/clients">Clientes</Link> y <Link to="/coach/schedule">Agenda</Link>.
      </p>
    </section>
  );
}
