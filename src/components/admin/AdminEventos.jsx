import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminService } from '../../services/api';
import AdminPageHeader from './AdminPageHeader';

const INTERVALO_MS = 4000;
const RESALTE_MS = 4000;

const TIPOS = {
  RESERVA_CREADA: { etiqueta: 'Reserva creada', clase: 'bg-amber-50 text-amber-800 ring-amber-200' },
  RESERVA_CONFIRMADA: { etiqueta: 'Reserva confirmada', clase: 'bg-green-50 text-green-800 ring-green-200' },
  RESERVA_CANCELADA: { etiqueta: 'Reserva cancelada', clase: 'bg-red-50 text-red-800 ring-red-200' },
  STOCK_ACTUALIZADO: { etiqueta: 'Stock actualizado', clase: 'bg-sky-50 text-sky-800 ring-sky-200' },
};
const FILTROS = [['TODOS', 'Todos'], ...Object.entries(TIPOS).map(([k, v]) => [k, v.etiqueta])];

const formatHora = (iso) =>
  iso
    ? new Intl.DateTimeFormat('es-EC', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(iso))
    : '—';

// Tiempo entre que ocurrió el cambio y que la auditoría lo registró (recorrido por el bus).
const demora = (e) => {
  const ms = new Date(e.consumido_en) - new Date(e.ocurrido_en);
  if (!Number.isFinite(ms) || ms < 0) return '—';
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
};

const corto = (valor) => (valor && valor.length > 18 ? `${valor.slice(0, 8)}…${valor.slice(-6)}` : valor || '—');

const TipoEvento = ({ tipo }) => {
  const t = TIPOS[tipo] ?? { etiqueta: tipo, clase: 'bg-ec-mist text-ec-slate ring-ec-mist' };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${t.clase}`}>{t.etiqueta}</span>
  );
};

const EstadoBus = ({ bus }) => {
  if (!bus) return <span className="text-ec-slate">—</span>;
  if (!bus.enabled) return <span className="font-semibold text-ec-slate">Apagado</span>;
  return bus.connected ? (
    <span className="inline-flex items-center gap-1.5 font-semibold text-green-800">
      <span className="h-2 w-2 rounded-full bg-green-600" aria-hidden="true" />
      Conectado a RabbitMQ
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
      <span className="h-2 w-2 rounded-full bg-red-600" aria-hidden="true" />
      Sin conexión (los eventos esperan en el outbox)
    </span>
  );
};

const AdminEventos = () => {
  const [eventos, setEventos] = useState([]);
  const [bus, setBus] = useState(null);
  const [actualizado, setActualizado] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [vivo, setVivo] = useState(true);
  const [filtro, setFiltro] = useState('TODOS');
  const [nuevos, setNuevos] = useState(() => new Set());
  const vistos = useRef(null);

  const load = useCallback(async () => {
    try {
      const payload = await AdminService.getEventos(100);
      const data = payload?.data ?? [];
      // Resalta los eventos que llegaron desde la consulta anterior.
      if (vistos.current) {
        const recientes = data.filter((e) => !vistos.current.has(e.event_id)).map((e) => e.event_id);
        if (recientes.length) {
          setNuevos((n) => new Set([...n, ...recientes]));
          setTimeout(() => {
            setNuevos((n) => {
              const resto = new Set(n);
              recientes.forEach((id) => resto.delete(id));
              return resto;
            });
          }, RESALTE_MS);
        }
      }
      vistos.current = new Set(data.map((e) => e.event_id));
      setEventos(data);
      setBus(payload?.bus ?? null);
      setActualizado(new Date().toISOString());
      setError(null);
    } catch (err) {
      setError(err?.userMessage || 'No se pudieron consultar los eventos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!vivo) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, INTERVALO_MS);
    return () => clearInterval(id);
  }, [vivo, load]);

  const filtrados = useMemo(
    () => (filtro === 'TODOS' ? eventos : eventos.filter((e) => e.event_type === filtro)),
    [eventos, filtro],
  );

  return (
    <section>
      <AdminPageHeader
        title="Eventos"
        description="Cada reserva, pago y cancelación publica un evento en el bus (RabbitMQ). El servicio de auditoría lo recibe y lo registra aquí, con el mismo correlation id de la petición original."
        actions={
          <button
            type="button"
            onClick={() => setVivo((v) => !v)}
            aria-pressed={vivo}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 min-h-11 text-sm font-bold ${
              vivo ? 'border-green-300 bg-green-50 text-green-800' : 'border-ec-mist bg-white text-ec-slate'
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${vivo ? 'bg-green-600 motion-safe:animate-pulse' : 'bg-ec-slate/50'}`}
              aria-hidden="true"
            />
            {vivo ? 'En vivo' : 'En pausa'}
          </button>
        }
      />

      <dl className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-ec-mist bg-white px-4 py-3">
          <dt className="text-xs uppercase tracking-wide text-ec-slate">Bus de eventos</dt>
          <dd className="mt-1 text-sm">
            <EstadoBus bus={bus} />
          </dd>
        </div>
        <div className="rounded-2xl border border-ec-mist bg-white px-4 py-3">
          <dt className="text-xs uppercase tracking-wide text-ec-slate">Pendientes de publicar</dt>
          <dd
            className={`mt-1 text-2xl font-bold tabular-nums ${bus?.pending_events ? 'text-amber-700' : 'text-ec-ink'}`}
          >
            {bus?.pending_events ?? '—'}
          </dd>
        </div>
        <div className="rounded-2xl border border-ec-mist bg-white px-4 py-3">
          <dt className="text-xs uppercase tracking-wide text-ec-slate">Actualizado</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums text-ec-ink">{formatHora(actualizado)}</dd>
        </div>
      </dl>

      <div className="mb-4 -mx-1 overflow-x-auto">
        <div className="flex gap-2 px-1" role="group" aria-label="Filtrar por tipo de evento">
          {FILTROS.map(([valor, texto]) => (
            <button
              key={valor}
              type="button"
              onClick={() => setFiltro(valor)}
              aria-pressed={filtro === valor}
              className={`whitespace-nowrap rounded-full border px-3.5 min-h-11 text-sm font-bold transition-colors duration-150 ${
                filtro === valor ? 'border-ec-ink bg-ec-ink text-ec-paper' : 'border-ec-mist bg-white text-ec-slate hover:text-ec-ink'
              }`}
            >
              {texto}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mb-5 p-4 bg-red-50 border-l-4 border-red-500 text-red-800 rounded-r-xl" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-2 animate-pulse" role="status" aria-live="polite">
          <span className="sr-only">Cargando eventos…</span>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 bg-ec-mist rounded-xl" />
          ))}
        </div>
      ) : filtrados.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-ec-mist bg-white px-6 py-12 text-center">
          <p className="font-bold text-ec-ink">
            {bus && !bus.enabled ? 'El bus de eventos está apagado' : 'Todavía no hay eventos'}
          </p>
          <p className="mt-1 text-sm text-ec-slate">
            {bus && !bus.enabled
              ? 'Actívalo con EVENT_BUS_ENABLED=true y RABBITMQ_URL en el servidor.'
              : 'Haz una reserva desde la web o la app y aparecerá aquí en unos segundos.'}
          </p>
        </div>
      ) : (
        <>
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-ec-mist bg-white">
            <table className="w-full text-sm">
              <caption className="sr-only">Eventos consumidos por el servicio de auditoría</caption>
              <thead className="bg-ec-mist/40 text-left text-xs uppercase tracking-wide text-ec-slate">
                <tr>
                  <th scope="col" className="px-4 py-3">Evento</th>
                  <th scope="col" className="px-4 py-3">Referencia</th>
                  <th scope="col" className="px-4 py-3">Correlation id</th>
                  <th scope="col" className="px-4 py-3">Ocurrió</th>
                  <th scope="col" className="px-4 py-3 text-right">Recorrido</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((e) => (
                  <tr
                    key={e.event_id}
                    className={`border-t border-ec-mist transition-colors duration-700 ${
                      nuevos.has(e.event_id) ? 'bg-amber-50' : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <TipoEvento tipo={e.event_type} />
                    </td>
                    <td className="px-4 py-3 font-semibold text-ec-ink" title={e.aggregate_id}>
                      {e.entidad === 'reserva' ? e.aggregate_id : corto(e.aggregate_id)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-ec-slate" title={e.correlation_id ?? ''}>
                      {corto(e.correlation_id)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ec-slate">{formatHora(e.ocurrido_en)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-ec-slate">{demora(e)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="md:hidden space-y-2">
            {filtrados.map((e) => (
              <li
                key={e.event_id}
                className={`rounded-2xl border border-ec-mist p-4 transition-colors duration-700 ${
                  nuevos.has(e.event_id) ? 'bg-amber-50' : 'bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <TipoEvento tipo={e.event_type} />
                  <span className="text-xs tabular-nums text-ec-slate">{demora(e)}</span>
                </div>
                <p className="mt-2 font-semibold text-ec-ink break-all">
                  {e.entidad === 'reserva' ? e.aggregate_id : corto(e.aggregate_id)}
                </p>
                <p className="mt-1 font-mono text-xs text-ec-slate break-all">{e.correlation_id ?? '—'}</p>
                <p className="mt-1 text-xs tabular-nums text-ec-slate">{formatHora(e.ocurrido_en)}</p>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="sr-only" aria-live="polite">
        {nuevos.size ? `${nuevos.size} eventos nuevos.` : ''}
      </p>
    </section>
  );
};

export default AdminEventos;
