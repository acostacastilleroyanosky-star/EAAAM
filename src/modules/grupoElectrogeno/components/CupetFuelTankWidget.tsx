import { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, Droplets, Fuel, Timer } from 'lucide-react';
import { copyTextToClipboard } from '../../../utils/clipboard';
import { formatNumber } from '../../../utils/numberFormat';

interface CupetFuelTankWidgetProps {
  currentLiters: number | null;
  coberturaHoras?: number | null;
  generatorCode: string;
  generatorLocation: string;
  minReserveLiters: number;
  maxCapacityLiters?: number;
  periodLabel?: string;
  onNotify?: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function CupetFuelTankWidget({
  currentLiters,
  coberturaHoras = null,
  generatorCode,
  generatorLocation,
  minReserveLiters,
  maxCapacityLiters = 10000,
  periodLabel,
  onNotify,
}: CupetFuelTankWidgetProps) {
  const [copied, setCopied] = useState(false);
  const hasData = currentLiters !== null && Number.isFinite(currentLiters);
  const safeLiters = hasData ? Math.max(0, currentLiters) : 0;
  const rawPct = maxCapacityLiters > 0 ? (safeLiters / maxCapacityLiters) * 100 : 0;
  const fillPct = Math.min(100, Math.max(0, rawPct));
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
        : '#0B5CAD';

  // Geometría del cuerpo interno del tanque horizontal dentro del SVG (viewBox 0 0 380 190)
  const tankTopY = 38;
  const tankHeight = 110;
  const fillHeight = (fillPct / 100) * tankHeight;
  const fillTopY = tankTopY + (tankHeight - fillHeight);
  const reserveLineY = tankTopY + (tankHeight - (reservePct / 100) * tankHeight);

  const formattedCoverageHours =
    coberturaHoras !== null && Number.isFinite(coberturaHoras)
      ? `${formatNumber(Math.max(0, coberturaHoras))} h`
      : 'No disponible';

  const handleCopyTank = async () => {
    const lines = [
      `Tanque de combustible · CUPET — IDGEE ${generatorCode} (${generatorLocation})`,
      ...(periodLabel ? [`Período: ${periodLabel}`] : []),
      `Nivel en tanque: ${hasData ? `${formatNumber(safeLiters)} L` : 'Sin datos'}`,
      `Cobertura: ${formattedCoverageHours}`,
    ];
    const ok = await copyTextToClipboard(lines.join('\n'));
    if (ok) {
      setCopied(true);
      onNotify?.(
        'Datos copiados',
        'Se copió la información del tanque CUPET al portapapeles.',
        'success'
      );
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      onNotify?.(
        'No se pudo copiar',
        'El navegador bloqueó el acceso al portapapeles.',
        'error'
      );
    }
  };

  return (
    <div className="relative flex w-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <button
        type="button"
        onClick={() => void handleCopyTank()}
        title={copied ? 'Copiado' : 'Copiar datos del tanque CUPET'}
        aria-label="Copiar datos del tanque de combustible CUPET"
        className={`absolute -top-2 -right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border shadow-xs transition-colors ${
          copied
            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
            : 'border-slate-200 bg-white text-slate-500 hover:border-[#0B5CAD] hover:text-[#0B5CAD]'
        }`}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Copy className="h-3 w-3" aria-hidden="true" />
        )}
      </button>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#0B5CAD]">
            <Fuel className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Tanque de combustible · CUPET
            </h3>
            <p className="text-[11px] text-slate-500">
              IDGEE {generatorCode} ({generatorLocation})
              {periodLabel ? ` · ${periodLabel}` : ''}
            </p>
          </div>
        </div>

        {!hasData ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
            Sin registros
          </span>
        ) : isBelowReserve ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Bajo reserva mínima
          </span>
        ) : isLowLevel ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Nivel bajo
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Nivel operativo normal
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-4 pt-4">
        <div className="w-full max-w-[360px]">
          <svg
            viewBox="0 0 380 190"
            className="h-auto w-full drop-shadow-xs"
            role="img"
            aria-label={`Tanque CUPET al ${rawPct.toFixed(1)}% con ${formatNumber(safeLiters)} litros`}
          >
            <defs>
              <clipPath id="cupet-tank-cavity">
                <rect x="34" y="38" width="276" height="110" rx="46" ry="55" />
              </clipPath>

              <clipPath id="cupet-logo-rounded">
                <rect x="127" y="62" width="90" height="62" rx="20" ry="20" />
              </clipPath>

              <linearGradient id="cupet-shell-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="30%" stopColor="#f8fafc" />
                <stop offset="75%" stopColor="#e2e8f0" />
                <stop offset="100%" stopColor="#cbd5e1" />
              </linearGradient>

              <linearGradient id="cupet-fuel-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={liquidColorTop} stopOpacity="0.9" />
                <stop offset="100%" stopColor={liquidColorBottom} stopOpacity="0.96" />
              </linearGradient>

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
            <rect x="231" y="23" width="24" height="5" rx="2" fill="#0B5CAD" />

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

              {/* Línea punteada de reserva mínima */}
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

            {/* Logo oficial CUPET centrado sobre el tanque con esquinas redondeadas */}
            <image
              href="/assets/aistudio/images_59e6220c.png"
              x="127"
              y="62"
              width="90"
              height="62"
              opacity="0.85"
              clipPath="url(#cupet-logo-rounded)"
              preserveAspectRatio="xMidYMid slice"
            />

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
              <polygon
                points={`318,${fillTopY} 311,${fillTopY - 4} 311,${fillTopY + 4}`}
                fill={liquidColorBottom}
                className="transition-all duration-700 ease-out"
              />
            </g>
          </svg>
        </div>

        {/* Parte inferior del tanque: litros en existencia y cobertura estimada en horas */}
        <div className="grid w-full max-w-[320px] grid-cols-2 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/80 text-center">
          <div className="flex flex-col items-center justify-center px-4 py-3">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Droplets className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
              Nivel en tanque
            </span>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
              {hasData ? `${formatNumber(safeLiters)} L` : 'Sin datos'}
            </p>
          </div>

          <div className="flex flex-col items-center justify-center px-4 py-3">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Timer className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
              Cobertura
            </span>
            <p
              className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                !hasData || coberturaHoras === null
                  ? 'text-slate-400'
                  : isBelowReserve
                    ? 'text-red-700'
                    : 'text-[#0B5CAD]'
              }`}
            >
              {formattedCoverageHours}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

