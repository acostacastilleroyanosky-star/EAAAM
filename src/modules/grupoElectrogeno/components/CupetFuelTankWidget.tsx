import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, Droplets, Fuel, Timer } from 'lucide-react';
import {
  copyPngToClipboard,
  copyTextToClipboard,
  downloadPngBlob,
} from '../../../utils/clipboard';
import { formatNumber } from '../../../utils/numberFormat';

const CUPET_LOGO_URL = '/assets/aistudio/images_59e6220c.png';
let cachedCupetLogoDataUrl: string | null | undefined;

async function getCupetLogoDataUrl(): Promise<string | null> {
  if (cachedCupetLogoDataUrl !== undefined) {
    return cachedCupetLogoDataUrl;
  }
  try {
    const res = await fetch(CUPET_LOGO_URL);
    if (!res.ok) {
      cachedCupetLogoDataUrl = null;
      return null;
    }
    const blob = await res.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    cachedCupetLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    cachedCupetLogoDataUrl = null;
    return null;
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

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
  const [copying, setCopying] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    void getCupetLogoDataUrl();
  }, []);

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

  const statusMeta = !hasData
    ? {
        label: 'Sin registros',
        bg: '#f8fafc',
        border: '#e2e8f0',
        text: '#475569',
      }
    : isBelowReserve
      ? {
          label: 'Bajo reserva mínima',
          bg: '#fef2f2',
          border: '#fecaca',
          text: '#b91c1c',
        }
      : isLowLevel
        ? {
            label: 'Nivel bajo',
            bg: '#fffbeb',
            border: '#fde68a',
            text: '#92400e',
          }
        : {
            label: 'Nivel operativo normal',
            bg: '#ecfdf5',
            border: '#a7f3d0',
            text: '#065f46',
          };

  const renderTankCardPng = async (): Promise<Blob | null> => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;

    const logoDataUrl = await getCupetLogoDataUrl();
    const clonedSvg = svgEl.cloneNode(true) as SVGSVGElement;
    clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clonedSvg.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    clonedSvg.setAttribute('width', '760');
    clonedSvg.setAttribute('height', '380');
    clonedSvg.removeAttribute('class');

    const imgEl = clonedSvg.querySelector('image');
    if (imgEl && logoDataUrl) {
      imgEl.setAttribute('href', logoDataUrl);
      imgEl.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', logoDataUrl);
    }

    const svgText = new XMLSerializer().serializeToString(clonedSvg);
    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);

    try {
      const tankImage = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = (err) => reject(err);
        img.src = svgUrl;
      });

      const W = 1120;
      const H = 770;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      // Fondo blanco sólido con borde redondeado
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      drawRoundedRectPath(ctx, 1, 1, W - 2, H - 2, 24);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Icono de combustible en encabezado
      drawRoundedRectPath(ctx, 44, 38, 64, 64, 16);
      ctx.fillStyle = '#eff6ff';
      ctx.fill();

      ctx.strokeStyle = '#0B5CAD';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Surtidor simple
      drawRoundedRectPath(ctx, 64, 54, 18, 28, 3);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(62, 82);
      ctx.lineTo(84, 82);
      ctx.moveTo(68, 61);
      ctx.lineTo(78, 61);
      ctx.moveTo(82, 62);
      ctx.lineTo(88, 62);
      ctx.lineTo(88, 76);
      ctx.arc(85, 76, 3, 0, Math.PI, false);
      ctx.stroke();

      // Título y subtítulo
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 28px "Segoe UI", system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillText('Tanque de combustible · CUPET', 124, 42);

      const subtitle = `IDGEE ${generatorCode} (${generatorLocation})${
        periodLabel ? ` · ${periodLabel}` : ''
      }`;
      ctx.fillStyle = '#64748b';
      ctx.font = '500 22px "Segoe UI", system-ui, -apple-system, sans-serif';
      ctx.fillText(subtitle, 124, 77, 610);

      // Pill de estado a la derecha
      ctx.font = '600 21px "Segoe UI", system-ui, -apple-system, sans-serif';
      const badgeTextWidth = ctx.measureText(statusMeta.label).width;
      const badgeW = badgeTextWidth + 56;
      const badgeH = 44;
      const badgeX = W - 44 - badgeW;
      const badgeY = 48;

      drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 14);
      ctx.fillStyle = statusMeta.bg;
      ctx.fill();
      ctx.strokeStyle = statusMeta.border;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Punto / indicador de estado dentro del pill
      ctx.beginPath();
      ctx.arc(badgeX + 22, badgeY + badgeH / 2, 6, 0, Math.PI * 2);
      ctx.fillStyle = statusMeta.text;
      ctx.fill();

      ctx.fillStyle = statusMeta.text;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(statusMeta.label, badgeX + 36, badgeY + badgeH / 2 + 1);

      // Línea divisoria del encabezado
      ctx.beginPath();
      ctx.moveTo(44, 126);
      ctx.lineTo(W - 44, 126);
      ctx.strokeStyle = '#f1f5f9';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Gráfico SVG del tanque centrado
      ctx.drawImage(tankImage, (W - 760) / 2, 146, 760, 380);

      // Caja inferior de resumen (Nivel en tanque + % y Cobertura)
      const boxW = 700;
      const boxH = 166;
      const boxX = (W - boxW) / 2;
      const boxY = 556;

      drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 24);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Divisor central vertical
      ctx.beginPath();
      ctx.moveTo(boxX + boxW / 2, boxY + 18);
      ctx.lineTo(boxX + boxW / 2, boxY + boxH - 18);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Columna izquierda: Nivel en tanque + %
      const leftCenterX = boxX + boxW / 4;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#64748b';
      ctx.font = '600 22px "Segoe UI", system-ui, -apple-system, sans-serif';
      ctx.fillText('Nivel en tanque', leftCenterX, boxY + 42);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 36px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillText(hasData ? `${formatNumber(safeLiters)} L` : 'Sin datos', leftCenterX, boxY + 90);

      if (hasData) {
        ctx.fillStyle = liquidColorBottom;
        ctx.font = '600 22px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillText(`${rawPct.toFixed(1)}% de capacidad`, leftCenterX, boxY + 132);
      }

      // Columna derecha: Cobertura
      const rightCenterX = boxX + (boxW * 3) / 4;
      ctx.fillStyle = '#64748b';
      ctx.font = '600 22px "Segoe UI", system-ui, -apple-system, sans-serif';
      ctx.fillText('Cobertura', rightCenterX, boxY + 42);

      ctx.fillStyle =
        !hasData || coberturaHoras === null
          ? '#94a3b8'
          : isBelowReserve
            ? '#b91c1c'
            : '#0B5CAD';
      ctx.font = 'bold 36px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillText(formattedCoverageHours, rightCenterX, boxY + 90);

      if (hasData && coberturaHoras !== null) {
        const dias = Math.max(0, coberturaHoras) / 24;
        ctx.fillStyle = '#64748b';
        ctx.font = '500 21px "Segoe UI", system-ui, -apple-system, sans-serif';
        ctx.fillText(`(${formatNumber(dias)} días aprox.)`, rightCenterX, boxY + 132);
      }

      return await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((blob) => resolve(blob), 'image/png')
      );
    } finally {
      URL.revokeObjectURL(svgUrl);
    }
  };

  const handleCopyTank = async () => {
    if (copying) return;
    setCopying(true);

    try {
      const pngBlob = await renderTankCardPng();
      if (pngBlob) {
        const copiedImg = await copyPngToClipboard(pngBlob);
        if (copiedImg) {
          setCopied(true);
          onNotify?.(
            'Imagen copiada',
            'Se copió la captura del tanque CUPET al portapapeles. Puedes pegarla directamente en WhatsApp.',
            'success'
          );
          window.setTimeout(() => setCopied(false), 1800);
          return;
        }

        // Respaldo si el navegador o iframe restringe copiar imágenes al portapapeles
        const safeCode = generatorCode.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'equipo';
        downloadPngBlob(pngBlob, `tanque_cupet_${safeCode}.png`);
      }

      const lines = [
        `Tanque de combustible · CUPET — IDGEE ${generatorCode} (${generatorLocation})`,
        ...(periodLabel ? [`Período: ${periodLabel}`] : []),
        `Nivel en tanque: ${
          hasData ? `${formatNumber(safeLiters)} L (${rawPct.toFixed(1)}%)` : 'Sin datos'
        }`,
        `Cobertura: ${formattedCoverageHours}`,
      ];
      await copyTextToClipboard(lines.join('\n'));

      if (pngBlob) {
        setCopied(true);
        onNotify?.(
          'Imagen descargada',
          'Tu navegador bloqueó copiar imágenes al portapapeles; se descargó la imagen PNG del tanque y se copió el texto.',
          'info'
        );
        window.setTimeout(() => setCopied(false), 1800);
      } else {
        onNotify?.(
          'No se pudo generar la imagen',
          'No se pudo capturar la imagen del tanque en este navegador.',
          'error'
        );
      }
    } finally {
      setCopying(false);
    }
  };

  return (
    <div className="relative flex w-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <button
        type="button"
        disabled={copying}
        onClick={() => void handleCopyTank()}
        title={copied ? 'Imagen copiada' : 'Copiar imagen del tanque CUPET'}
        aria-label="Copiar imagen del tanque de combustible CUPET"
        className={`absolute -top-2 -right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border shadow-xs transition-colors disabled:opacity-60 ${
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
            ref={svgRef}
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
            {hasData && (
              <p className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#0B5CAD]">
                {rawPct.toFixed(1)}%
              </p>
            )}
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

