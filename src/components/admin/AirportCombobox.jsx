import React, { useEffect, useId, useRef, useState } from 'react';
import { AeropuertosService } from '../../services/api';

// Una sola consulta por sesión: la lista cambia muy poco.
let cache = null;
const cargarAeropuertos = () => {
  cache ??= AeropuertosService.listar().catch((err) => {
    cache = null;
    throw err;
  });
  return cache;
};

const normalizar = (texto) =>
  (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const coincide = (a, q) =>
  a.codigo.toLowerCase().startsWith(q) ||
  [a.ciudad, a.provincia, a.nombre].some((t) => normalizar(t).includes(q));

const MSG_FUERA_DE_LISTA = 'Elige un aeropuerto de la lista.';

/**
 * Combobox (patrón ARIA 1.2) de los aeropuertos donde opera Ecuatravel. Al abrirse muestra
 * primero los que tienen más atracciones; al escribir filtra por código, ciudad o nombre.
 * Si la lista no se puede cargar, queda como campo de texto libre (el backend valida igual).
 */
const AirportCombobox = ({ id, value, onChange, required, className }) => {
  const listId = useId();
  const ayudaId = useId();
  const inputRef = useRef(null);
  const [aeropuertos, setAeropuertos] = useState(null);
  const [fallo, setFallo] = useState(false);
  const [texto, setTexto] = useState(value ?? '');
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const [tocado, setTocado] = useState(false);

  useEffect(() => {
    let vivo = true;
    cargarAeropuertos()
      .then((r) => vivo && setAeropuertos(r?.data ?? []))
      .catch(() => vivo && setFallo(true));
    return () => {
      vivo = false;
    };
  }, []);

  const lista = aeropuertos ?? [];
  const seleccionado = lista.find((a) => a.codigo === (value ?? '').toUpperCase()) ?? null;
  const q = normalizar(texto.trim());
  // Con el código ya elegido escrito tal cual, se muestran todos para poder cambiarlo.
  const opciones = !q || seleccionado?.codigo.toLowerCase() === q ? lista : lista.filter((a) => coincide(a, q));
  const fueraDeLista = Boolean(aeropuertos) && texto.trim() !== '' && !seleccionado;

  // El formulario nativo no se envía con un código que el backend rechazaría.
  useEffect(() => {
    inputRef.current?.setCustomValidity(fueraDeLista ? MSG_FUERA_DE_LISTA : '');
  }, [fueraDeLista]);

  const elegir = (a) => {
    onChange(a.codigo);
    setTexto(a.codigo);
    setAbierto(false);
  };

  const escribir = (valor) => {
    setTexto(valor);
    setAbierto(true);
    setActivo(0);
    const exacto = lista.find((a) => a.codigo === valor.trim().toUpperCase());
    onChange(exacto ? exacto.codigo : valor.trim().toUpperCase());
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!abierto) setAbierto(true);
      else setActivo((i) => Math.min(i + 1, opciones.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActivo((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && abierto && opciones[activo]) {
      e.preventDefault();
      elegir(opciones[activo]);
    } else if (e.key === 'Escape' && abierto) {
      // Cierra solo la lista, no el modal que la contiene.
      e.stopPropagation();
      setAbierto(false);
    }
  };

  if (fallo) {
    return (
      <>
        <input
          id={id}
          type="text"
          required={required}
          maxLength={3}
          placeholder="UIO"
          className={`${className} uppercase`}
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
        <p className="text-xs text-ec-slate">No se pudo cargar la lista; escribe el código IATA de 3 letras.</p>
      </>
    );
  }

  const opcionId = (codigo) => `${listId}-${codigo}`;

  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={abierto}
        aria-controls={listId}
        aria-activedescendant={abierto && opciones[activo] ? opcionId(opciones[activo].codigo) : undefined}
        aria-describedby={ayudaId}
        aria-invalid={tocado && fueraDeLista}
        autoComplete="off"
        required={required}
        placeholder={aeropuertos ? 'Busca por código o ciudad' : 'Cargando aeropuertos…'}
        className={`${className} pr-10 ${tocado && fueraDeLista ? 'border-red-400' : ''}`}
        value={texto}
        onChange={(e) => escribir(e.target.value)}
        onFocus={() => setAbierto(true)}
        onClick={() => setAbierto(true)}
        onBlur={() => {
          setAbierto(false);
          setTocado(true);
        }}
        onKeyDown={onKeyDown}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className={`pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ec-slate transition-transform duration-150 ${
          abierto ? 'rotate-180' : ''
        }`}
      >
        <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>

      {abierto && aeropuertos && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Aeropuertos"
          className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-ec-mist bg-white py-1 shadow-lg"
        >
          {opciones.length === 0 ? (
            <li className="px-3 py-3 text-sm text-ec-slate" role="presentation">
              Ningún aeropuerto coincide con “{texto.trim()}”.
            </li>
          ) : (
            opciones.map((a, i) => (
              <li
                key={a.codigo}
                id={opcionId(a.codigo)}
                role="option"
                aria-selected={seleccionado?.codigo === a.codigo}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => elegir(a)}
                onMouseEnter={() => setActivo(i)}
                className={`min-h-11 cursor-pointer px-3 py-2 ${i === activo ? 'bg-ec-mist/50' : ''}`}
              >
                <span className="block truncate">
                  <span className="font-bold text-ec-ink">{a.codigo}</span>
                  <span className="text-ec-ink"> · {a.ciudad}</span>
                  {a.provincia && a.provincia !== a.ciudad && <span className="text-ec-slate">, {a.provincia}</span>}
                </span>
                <span className="block truncate text-xs text-ec-slate">
                  {a.atracciones === 1 ? '1 atracción' : `${a.atracciones} atracciones`} · {a.nombre}
                </span>
              </li>
            ))
          )}
        </ul>
      )}

      <p id={ayudaId} className={`mt-1 text-xs ${tocado && fueraDeLista ? 'text-red-700' : 'text-ec-slate'}`} aria-live="polite">
        {tocado && fueraDeLista ? MSG_FUERA_DE_LISTA : seleccionado ? seleccionado.nombre : 'Aeropuertos donde opera Ecuatravel.'}
      </p>
    </div>
  );
};

export default AirportCombobox;
