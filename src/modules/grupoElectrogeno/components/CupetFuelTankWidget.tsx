import { AlertTriangle, CheckCircle2, Droplets, Fuel } from 'lucide-react';
import { formatNumber } from '../../../utils/numberFormat';

interface CupetFuelTankWidgetProps {
  currentLiters: number | null;
  lastOperationDate: string | null;
  lastOperationType: string | null;
  generatorCode: string;
  generatorLocation: string;
  minReserveLiters: number;
  maxCapacityLiters?: number;
}

export function CupetFuelTankWidget({
  currentLiters,
  lastOperationDate,
  lastOperationType,
  generatorCode,
  generatorLocation,
  minReserveLiters,
  maxCapacityLiters = 10000,
}: CupetFuelTankWidgetProps) {
  const hasData = currentLiters !== null && Number.isFinite(currentLiters);
  const safeLiters = hasData ? Math.max(0, currentLiters) : 0;
  const rawPct = maxCapacityLiters > 0 ? (safeLiters / maxCapacityLiters) * 100 : 0;
  const fillPct = Math.min(100, Math.max(0, rawPct));
  const freeLiters = Math.max(0, maxCapacityLiters - safeLiters);
  const reservePct = Math.min(
    100,
    Math.max(0, maxCapacityLiters > 0 ? (minReserveLiters / maxCapacityLiters) * 100 : 0)
  );

  const isBelowReserve = hasData && safeLiters <= minReserveLiters;
  const isLowLevel = hasData && !isBelowReserve && fillPct < 25;

  const liquidColorTop = !hasData
    ? '#cbd5e1'
    : isBelowReserve
      ? '#ef4444'
      : isLowLevel
        ? '#f59e0b'
        : '#0284c7';

  const liquidColorBottom = !hasData
    ? '#94a3b8'
    : isBelowReserve
      ? '#b91c1c'
      : isLowLevel
        ? '#d97706'
        : '#1e3a5f';

  // Geometría del cuerpo interno del tanque horizontal dentro del SVG (viewBox 0 0 380 190)
  // El tanque interior va de y = 38 (100%) a y = 148 (0%) -> altura = 110
  const tankTopY = 38;
  const tankHeight = 110;
  const fillHeight = (fillPct / 100) * tankHeight;
  const fillTopY = tankTopY + (tankHeight - fillHeight);
  const reserveLineY = tankTopY + (tankHeight - (reservePct / 100) * tankHeight);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#1E3A5F]">
            <Fuel className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Nivel físico del tanque de combustible · CUPET
            </h3>
            <p className="text-[11px] text-slate-500">
              IDGEE {generatorCode} ({generatorLocation}) · Capacidad nominal {formatNumber(maxCapacityLiters, 0)} L
            </p>
          </div>
        </div>

        {!hasData ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
            Sin operaciones registradas
          </span>
        ) : isBelowReserve ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Bajo reserva mínima ({formatNumber(minReserveLiters, 0)} L)
          </span>
        ) : isLowLevel ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Nivel bajo · Considerar reabastecimiento
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Nivel operativo normal
          </span>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
        {/* Ilustración dinámica del tanque CUPET + Porcentaje destacado al lado */}
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-center lg:col-span-7 lg:justify-start">
          <div className="w-full max-w-[380px] shrink-0">
            <svg
              viewBox="0 0 380 190"
              className="h-auto w-full drop-shadow-xs"
              role="img"
              aria-label={`Tanque CUPET al ${rawPct.toFixed(1)}% con ${formatNumber(safeLiters)} litros de ${formatNumber(maxCapacityLiters, 0)} litros`}
            >
              <defs>
                {/* Clip interior del tanque horizontal con tapas redondeadas */}
                <clipPath id="cupet-tank-cavity">
                  <rect x="34" y="38" width="276" height="110" rx="46" ry="55" />
                </clipPath>

                {/* Gradiente metálico del cascarón del tanque */}
                <linearGradient id="cupet-shell-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="30%" stopColor="#f8fafc" />
                  <stop offset="75%" stopColor="#e2e8f0" />
                  <stop offset="100%" stopColor="#cbd5e1" />
                </linearGradient>

                {/* Gradiente dinámico del diésel */}
                <linearGradient id="cupet-fuel-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={liquidColorTop} stopOpacity="0.9" />
                  <stop offset="100%" stopColor={liquidColorBottom} stopOpacity="0.96" />
                </linearGradient>

                {/* Brillo vítreo del tanque */}
                <linearGradient id="cupet-glass-highlight" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
                  <stop offset="35%" stopColor="#ffffff" stopOpacity="0.08" />
                  <stop offset="100%" stopColor="#0f172a" stopOpacity="0.08" />
                </linearGradient>
              </defs>

              {/* Soportes / bases metálicas del tanque */}
              <path d="M 88 145 L 74 172 L 114 172 L 106 147 Z" fill="#475569" />
              <path d="M 256 145 L 244 172 L 284 172 L 270 147 Z" fill="#475569" />
              <rect x="64" y="170" width="232" height="7" rx="3" fill="#334155" />

              {/* Escotilla superior y boca de llenado */}
              <rect x="148" y="22" width="48" height="16" rx="3" fill="#64748b" />
              <rect x="142" y="18" width="60" height="6" rx="2" fill="#334155" />
              <rect x="234" y="27" width="18" height="12" rx="2" fill="#94a3b8" />
              <rect x="231" y="23" width="24" height="5" rx="2" fill="#1e3a5f" />

              {/* Cuerpo exterior del tanque */}
              <rect
                x="30"
                y="34"
                width="284"
                height="118"
                rx="50"
                ry="59"
                fill="url(#cupet-shell-grad)"
                stroke="#64748b"
                strokeWidth="2.5"
              />

              {/* Fondo interior del tanque vacío */}
              <rect
                x="34"
                y="38"
                width="276"
                height="110"
                rx="46"
                ry="55"
                fill="#f1f5f9"
              />

              {/* Nivel dinámico del combustible dentro del tanque */}
              <g clipPath="url(#cupet-tank-cavity)">
                {fillHeight > 0 && (
                  <>
                    <rect
                      x="30"
                      y={fillTopY}
                      width="284"
                      height={fillHeight + 12}
                      fill="url(#cupet-fuel-grad)"
                      className="transition-all duration-700 ease-out"
                    />
                    {/* Línea de superficie / menisco */}
                    <ellipse
                      cx="172"
                      cy={fillTopY}
                      rx="140"
                      ry="3.5"
                      fill="#ffffff"
                      fillOpacity="0.28"
                      className="transition-all duration-700 ease-out"
                    />
                  </>
                )}

                {/* Línea punteada de reserva mínima dentro del tanque */}
                {minReserveLiters > 0 && minReserveLiters < maxCapacityLiters && (
                  <line
                    x1="34"
                    y1={reserveLineY}
                    x2="310"
                    y2={reserveLineY}
                    stroke="#dc2626"
                    strokeWidth="1.25"
                    strokeDasharray="4 3"
                    strokeOpacity="0.7"
                  />
                )}

                {/* Sombra y reflejo cilíndrico */}
                <rect
                  x="34"
                  y="38"
                  width="276"
                  height="110"
                  rx="46"
                  ry="55"
                  fill="url(#cupet-glass-highlight)"
                />
              </g>

              {/* Aros estructurales del tanque */}
              <path
                d="M 88 35 Q 80 93 88 151"
                fill="none"
                stroke="#94a3b8"
                strokeWidth="1.5"
                strokeOpacity="0.75"
              />
              <path
                d="M 256 35 Q 264 93 256 151"
                fill="none"
                stroke="#94a3b8"
                strokeWidth="1.5"
                strokeOpacity="0.75"
              />

              {/* Emblema / Marca CUPET en el centro del tanque */}
              <g transform="translate(119, 71)">
                <rect
                  x="0"
                  y="0"
                  width="106"
                  height="42"
                  rx="6"
                  fill="#ffffff"
                  fillOpacity="0.92"
                  stroke="#1e3a5f"
                  strokeWidth="1.5"
                />
                {/* Franja superior roja y amarilla característica */}
                <rect x="2" y="2" width="102" height="5" rx="2" fill="#dc2626" />
                <rect x="2" y="7" width="102" height="3" fill="#eab308" />
                <text
                  x="53"
                  y="29"
                  textAnchor="middle"
                  fill="#1e3a5f"
                  fontSize="18"
                  fontWeight="800"
                  fontFamily="system-ui, -apple-system, sans-serif"
                  letterSpacing="2"
                >
                  CUPET
                </text>
                <text
                  x="53"
                  y="38"
                  textAnchor="middle"
                  fill="#475569"
                  fontSize="6.5"
                  fontWeight="700"
                  fontFamily="system-ui, -apple-system, sans-serif"
                  letterSpacing="1.2"
                >
                  DIÉSEL · 10,000 L
                </text>
              </g>

              {/* Contorno limpio del tanque */}
              <rect
                x="34"
                y="38"
                width="276"
                height="110"
                rx="46"
                ry="55"
                fill="none"
                stroke="#475569"
                strokeWidth="2"
              />

              {/* Escala graduada vertical a la derecha del tanque */}
              <g fontFamily="ui-monospace, SFMono-Regular, monospace" fontSize="9.5" fill="#475569">
                <line x1="324" y1="38" x2="324" y2="148" stroke="#94a3b8" strokeWidth="1.5" />
                {[
                  { pct: 100, y: 38, label: '100%' },
                  { pct: 75, y: 65.5, label: '75%' },
                  { pct: 50, y: 93, label: '50%' },
                  { pct: 25, y: 120.5, label: '25%' },
                  { pct: 0, y: 148, label: '0%' },
                ].map((tick) => (
                  <g key={tick.pct}>
                    <line
                      x1="319"
                      y1={tick.y}
                      x2="329"
                      y2={tick.y}
                      stroke="#64748b"
                      strokeWidth="1.5"
                    />
                    <text x="334" y={tick.y + 3}>
                      {tick.label}
                    </text>
                  </g>
                ))}
                {/* Marcador móvil del nivel actual */}
                <polygon
                  points={`318,${fillTopY} 311,${fillTopY - 4} 311,${fillTopY + 4}`}
                  fill={liquidColorBottom}
                  className="transition-all duration-700 ease-out"
                />
              </g>
            </svg>
          </div>

          {/* Porcentaje grande ubicado junto al tanque */}
          <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50/80 px-5 py-4 text-center sm:items-start sm:text-left">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <Droplets className="h-3.5 w-3.5 text-[#1E3A5F]" aria-hidden="true" />
              Nivel en tanque
            </span>
            <span
              className={`mt-1 font-mono text-4xl font-bold tracking-tight tabular-nums ${
                !hasData
                  ? 'text-slate-400'
                  : isBelowReserve
                    ? 'text-red-700'
                    : isLowLevel
                      ? 'text-amber-700'
                      : 'text-[#1E3A5F]'
              }`}
            >
              {hasData ? `${rawPct.toFixed(1)}%` : '0.0%'}
            </span>
            <p className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
              {hasData ? `${formatNumber(safeLiters)} L` : 'Sin datos'}
            </p>
            <p className="text-[11px] text-slate-500">
              de {formatNumber(maxCapacityLiters, 0)} L máx.
            </p>
          </div>
        </div>

        {/* Detalle numérico de la última operación registrada */}
        <div className="grid grid-cols-2 gap-3 lg:col-span-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] text-slate-500">Existencia física real</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900">
              {hasData ? `${formatNumber(safeLiters)} L` : 'Sin registros'}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500">
              Última operación registrada
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] text-slate-500">Capacidad disponible</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900">
              {formatNumber(freeLiters)} L
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500">
              Espacio libre hasta 10,000 L
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] text-slate-500">Última operación</p>
            <p className="mt-1 font-mono text-sm font-semibold text-slate-900">
              {lastOperationDate || '—'}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500">
              {lastOperationType ? `Tipo: ${lastOperationType}` : 'Sin movimientos'}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] text-slate-500">Reserva mínima</p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
              {formatNumber(minReserveLiters)} L
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500">
              {reservePct.toFixed(1)}% del tanque (línea roja)
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
