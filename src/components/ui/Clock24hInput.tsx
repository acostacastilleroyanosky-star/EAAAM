import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Clock, Minus, Plus, X } from 'lucide-react';

interface Clock24hInputProps {
  value: string;
  onChange?: (nextValue: string) => void;
  readOnly?: boolean;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  title?: string;
  id?: string;
  ariaLabel?: string;
  className?: string;
}

const DIAL_SIZE = 224;
const DIAL_CENTER = DIAL_SIZE / 2;
const OUTER_RING_RADIUS = 86;
const INNER_RING_RADIUS = 53;
const RING_SPLIT_RADIUS = 69.5;
const MINUTE_RING_RADIUS = 84;

// Anillo interior: 1 a 12 (12 en las 12 en punto, luego 1..11)
const INNER_HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
// Anillo exterior: 13 a 00 (00 en las 12 en punto, luego 13..23)
const OUTER_HOURS = [0, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
const MINUTE_MARKS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

function parse24hTime(raw: string): { hour: number; minute: number } | null {
  const trimmed = raw.trim();
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(trimmed);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return { hour: h, minute: m };
}

function normalizeTypedTime(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.length <= 2) {
    const h = Number(digits);
    if (h >= 0 && h <= 23) return `${pad2(h)}:00`;
    return null;
  }
  if (digits.length === 3) {
    const h = Number(digits.slice(0, 1));
    const m = Number(digits.slice(1, 3));
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return `${pad2(h)}:${pad2(m)}`;
    return null;
  }
  const h = Number(digits.slice(0, 2));
  const m = Number(digits.slice(2, 4));
  if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return `${pad2(h)}:${pad2(m)}`;
  return null;
}

export function Clock24hInput({
  value,
  onChange,
  readOnly = false,
  disabled = false,
  required = false,
  placeholder = '00:00',
  title,
  id,
  ariaLabel,
  className = '',
}: Clock24hInputProps) {
  const isLocked = readOnly || disabled;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const dialBoxRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'hour' | 'minute'>('hour');
  const [draftText, setDraftText] = useState(value);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [handAngle, setHandAngle] = useState(0);

  useEffect(() => {
    setDraftText(value);
  }, [value]);

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearAutoAdvance(), [clearAutoAdvance]);

  const parsed = useMemo(() => parse24hTime(value), [value]);
  const selectedHour = parsed?.hour ?? 0;
  const selectedMinute = parsed?.minute ?? 0;

  // Mantener ángulo continuo de la manecilla para rotación suave por el arco más corto
  const targetDeg = useMemo(() => {
    if (mode === 'hour') {
      return (selectedHour % 12) * 30;
    }
    return selectedMinute * 6;
  }, [mode, selectedHour, selectedMinute]);

  useEffect(() => {
    setHandAngle((prev) => {
      const normalizedPrev = ((prev % 360) + 360) % 360;
      const delta = ((targetDeg - normalizedPrev + 540) % 360) - 180;
      return prev + delta;
    });
  }, [targetDeg]);

  const handRadius = useMemo(() => {
    if (mode === 'minute') return MINUTE_RING_RADIUS;
    const isInner = selectedHour >= 1 && selectedHour <= 12;
    return isInner ? INNER_RING_RADIUS : OUTER_RING_RADIUS;
  }, [mode, selectedHour]);

  const handTipRadius = mode === 'hour' && selectedHour >= 1 && selectedHour <= 12 ? 13 : 15;

  const updatePopoverPosition = useCallback(() => {
    const anchor = containerRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const popWidth = 264;
    const popHeight = 348;
    const margin = 8;

    let top = rect.bottom + 6;
    if (top + popHeight > window.innerHeight - margin) {
      const aboveTop = rect.top - popHeight - 6;
      top =
        aboveTop >= margin
          ? aboveTop
          : Math.max(margin, window.innerHeight - popHeight - margin);
    }

    let left = rect.left;
    if (left + popWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popWidth - margin);
    }
    if (left < margin) left = margin;

    setCoords({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();

    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };

    const handleScrollOrResize = () => updatePopoverPosition();

    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, updatePopoverPosition]);

  const commitTime = useCallback(
    (hour: number, minute: number) => {
      const next = `${pad2(hour)}:${pad2(minute)}`;
      setDraftText(next);
      onChange?.(next);
    },
    [onChange]
  );

  const scheduleMinuteAdvance = useCallback(() => {
    clearAutoAdvance();
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      setMode('minute');
      autoAdvanceTimerRef.current = null;
    }, 380);
  }, [clearAutoAdvance]);

  const handleSelectHour = useCallback(
    (hour: number, advanceToMinute: boolean) => {
      clearAutoAdvance();
      commitTime(hour, selectedMinute);
      if (advanceToMinute) {
        scheduleMinuteAdvance();
      }
    },
    [clearAutoAdvance, commitTime, scheduleMinuteAdvance, selectedMinute]
  );

  const handleSelectMinute = useCallback(
    (minute: number) => {
      clearAutoAdvance();
      commitTime(selectedHour, minute);
    },
    [clearAutoAdvance, commitTime, selectedHour]
  );

  const handleOpenDial = () => {
    if (isLocked) return;
    clearAutoAdvance();
    setMode('hour');
    updatePopoverPosition();
    setOpen(true);
  };

  const handleToggleDial = () => {
    if (isLocked) return;
    if (open) {
      setOpen(false);
    } else {
      handleOpenDial();
    }
  };

  const applyDialCoordinates = useCallback(
    (clientX: number, clientY: number, isRelease: boolean) => {
      const box = dialBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const x = ((clientX - rect.left) / rect.width) * DIAL_SIZE;
      const y = ((clientY - rect.top) / rect.height) * DIAL_SIZE;
      const dx = x - DIAL_CENTER;
      const dy = y - DIAL_CENTER;
      const dist = Math.hypot(dx, dy);

      // Ángulo horario desde las 12 en punto (0..360)
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      if (deg < 0) deg += 360;

      if (mode === 'hour') {
        const slot = Math.round(deg / 30) % 12;
        const isInner = dist < RING_SPLIT_RADIUS;
        const nextHour = isInner ? INNER_HOURS[slot] : OUTER_HOURS[slot];
        handleSelectHour(nextHour, isRelease);
      } else {
        const nextMin = Math.round(deg / 6) % 60;
        handleSelectMinute(nextMin);
      }
    },
    [handleSelectHour, handleSelectMinute, mode]
  );

  useEffect(() => {
    if (!open) return;

    const handleWindowPointerMove = (e: PointerEvent) => {
      if (!isDraggingRef.current) return;
      applyDialCoordinates(e.clientX, e.clientY, false);
    };

    const handleWindowPointerUp = (e: PointerEvent) => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      applyDialCoordinates(e.clientX, e.clientY, mode === 'hour');
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
    };
  }, [applyDialCoordinates, mode, open]);

  const handleDialPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Si el toque cae directamente en un botón de número, el botón maneja su propio evento con precisión
    if ((e.target as HTMLElement).closest('button[data-dial-btn="true"]')) {
      return;
    }
    e.preventDefault();
    isDraggingRef.current = true;
    applyDialCoordinates(e.clientX, e.clientY, false);
  };

  const handleTextChange = (raw: string) => {
    const sanitized = raw.replace(/[^\d:]/g, '').slice(0, 5);
    setDraftText(sanitized);

    if (sanitized === '') {
      onChange?.('');
      return;
    }

    const valid = parse24hTime(sanitized);
    if (valid && sanitized.includes(':') && sanitized.split(':')[1].length === 2) {
      onChange?.(`${pad2(valid.hour)}:${pad2(valid.minute)}`);
    }
  };

  const handleTextBlur = () => {
    if (draftText.trim() === '') {
      onChange?.('');
      return;
    }
    const normalized = normalizeTypedTime(draftText);
    if (normalized !== null) {
      setDraftText(normalized);
      onChange?.(normalized);
    } else {
      setDraftText(value);
    }
  };

  const stepMinute = (delta: number) => {
    clearAutoAdvance();
    const total = (selectedHour * 60 + selectedMinute + delta + 1440) % 1440;
    commitTime(Math.floor(total / 60), total % 60);
  };

  return (
    <div ref={containerRef} className={`relative flex items-center ${className}`}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        readOnly={readOnly}
        disabled={disabled}
        required={required}
        value={isLocked ? value : draftText}
        onChange={(e) => handleTextChange(e.target.value)}
        onBlur={handleTextBlur}
        placeholder={placeholder}
        title={title}
        aria-label={ariaLabel}
        maxLength={5}
        className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs tabular-nums focus:outline-none ${
          isLocked
            ? 'cursor-not-allowed select-none border-slate-200 bg-slate-100 text-slate-600'
            : 'border-slate-300 bg-white pr-8 text-slate-800 focus:border-blue-600'
        }`}
      />
      {!isLocked && (
        <button
          type="button"
          onClick={handleToggleDial}
          aria-label="Abrir reloj 24 horas"
          title="Seleccionar hora en reloj 24h"
          className="absolute right-1 inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#1E3A5F]"
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}

      {open &&
        !isLocked &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Selector de hora en formato 24 horas"
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[120] w-[264px] rounded-xl border border-slate-200 bg-white p-3 shadow-2xl"
          >
            {/* Cabecera digital 24h */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    clearAutoAdvance();
                    setMode('hour');
                  }}
                  className={`rounded-md px-2 py-1 font-mono text-base font-bold tabular-nums transition-colors ${
                    mode === 'hour'
                      ? 'bg-[#1E3A5F] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {pad2(selectedHour)}
                </button>
                <span className="font-mono text-base font-bold text-slate-400">:</span>
                <button
                  type="button"
                  onClick={() => {
                    clearAutoAdvance();
                    setMode('minute');
                  }}
                  className={`rounded-md px-2 py-1 font-mono text-base font-bold tabular-nums transition-colors ${
                    mode === 'minute'
                      ? 'bg-[#1E3A5F] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {pad2(selectedMinute)}
                </button>
                <span className="ml-1 text-[10px] font-semibold tracking-wide text-slate-500">
                  24H
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar reloj"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="mt-1.5 text-center text-[10px] font-medium text-slate-500">
              {mode === 'hour'
                ? 'Interior: 1–12 · Exterior: 13–00'
                : 'Toca o arrastra los minutos (00–59)'}
            </p>

            {/* Esfera interactiva de reloj 24h */}
            <div className="mt-1.5 flex justify-center">
              <div
                ref={dialBoxRef}
                onPointerDown={handleDialPointerDown}
                style={{ width: DIAL_SIZE, height: DIAL_SIZE }}
                className="relative touch-none select-none cursor-pointer"
              >
                {/* Capa SVG de esfera, marcas y manecilla animada */}
                <svg
                  viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
                  className="pointer-events-none h-full w-full"
                  aria-hidden="true"
                >
                  <circle
                    cx={DIAL_CENTER}
                    cy={DIAL_CENTER}
                    r={106}
                    fill="#F8FAFC"
                    stroke="#E2E8F0"
                    strokeWidth={1.5}
                  />

                  {mode === 'hour' && (
                    <circle
                      cx={DIAL_CENTER}
                      cy={DIAL_CENTER}
                      r={RING_SPLIT_RADIUS}
                      fill="none"
                      stroke="#E2E8F0"
                      strokeWidth={0.75}
                      strokeDasharray="2 3"
                    />
                  )}

                  {mode === 'minute' &&
                    Array.from({ length: 60 }, (_, m) => {
                      const ang = ((m * 6 - 90) * Math.PI) / 180;
                      const r1 = m % 5 === 0 ? 99 : 101;
                      const r2 = 104;
                      return (
                        <line
                          key={m}
                          x1={DIAL_CENTER + r1 * Math.cos(ang)}
                          y1={DIAL_CENTER + r1 * Math.sin(ang)}
                          x2={DIAL_CENTER + r2 * Math.cos(ang)}
                          y2={DIAL_CENTER + r2 * Math.sin(ang)}
                          stroke={m % 5 === 0 ? '#94A3B8' : '#CBD5E1'}
                          strokeWidth={m % 5 === 0 ? 1.5 : 0.8}
                        />
                      );
                    })}

                  {/* Manecilla (horario o minutero) con rotación suave hacia la posición tocada */}
                  <g
                    style={{
                      transform: `rotate(${handAngle}deg)`,
                      transformOrigin: `${DIAL_CENTER}px ${DIAL_CENTER}px`,
                      transition: isDraggingRef.current
                        ? 'none'
                        : 'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)',
                    }}
                  >
                    <line
                      x1={DIAL_CENTER}
                      y1={DIAL_CENTER}
                      x2={DIAL_CENTER}
                      y2={DIAL_CENTER - handRadius}
                      stroke="#1E3A5F"
                      strokeWidth={2}
                      strokeLinecap="round"
                    />
                    <circle
                      cx={DIAL_CENTER}
                      cy={DIAL_CENTER - handRadius}
                      r={handTipRadius}
                      fill="#1E3A5F"
                    />
                  </g>
                  <circle cx={DIAL_CENTER} cy={DIAL_CENTER} r={4} fill="#1E3A5F" />
                </svg>

                {/* Botones táctiles directos para cada número */}
                {mode === 'hour' ? (
                  <>
                    {/* Anillo exterior: 00, 13..23 */}
                    {OUTER_HOURS.map((hr, slot) => {
                      const ang = ((slot * 30 - 90) * Math.PI) / 180;
                      const x = DIAL_CENTER + OUTER_RING_RADIUS * Math.cos(ang);
                      const y = DIAL_CENTER + OUTER_RING_RADIUS * Math.sin(ang);
                      const active = selectedHour === hr;
                      return (
                        <button
                          key={hr}
                          type="button"
                          data-dial-btn="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectHour(hr, true);
                          }}
                          style={{
                            left: x,
                            top: y,
                            transform: 'translate(-50%, -50%)',
                          }}
                          className={`absolute flex h-7 w-7 items-center justify-center rounded-full font-mono text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-[#1E3A5F] text-white'
                              : 'text-slate-800 hover:bg-[#1E3A5F]/15'
                          }`}
                        >
                          {pad2(hr)}
                        </button>
                      );
                    })}

                    {/* Anillo interior: 12, 1..11 */}
                    {INNER_HOURS.map((hr, slot) => {
                      const ang = ((slot * 30 - 90) * Math.PI) / 180;
                      const x = DIAL_CENTER + INNER_RING_RADIUS * Math.cos(ang);
                      const y = DIAL_CENTER + INNER_RING_RADIUS * Math.sin(ang);
                      const active = selectedHour === hr;
                      return (
                        <button
                          key={hr}
                          type="button"
                          data-dial-btn="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectHour(hr, true);
                          }}
                          style={{
                            left: x,
                            top: y,
                            transform: 'translate(-50%, -50%)',
                          }}
                          className={`absolute flex h-6 w-6 items-center justify-center rounded-full font-mono text-[10px] font-semibold transition-colors ${
                            active
                              ? 'bg-[#1E3A5F] text-white'
                              : 'text-slate-600 hover:bg-[#1E3A5F]/15'
                          }`}
                        >
                          {hr}
                        </button>
                      );
                    })}
                  </>
                ) : (
                  <>
                    {MINUTE_MARKS.map((min) => {
                      const ang = ((min * 6 - 90) * Math.PI) / 180;
                      const x = DIAL_CENTER + MINUTE_RING_RADIUS * Math.cos(ang);
                      const y = DIAL_CENTER + MINUTE_RING_RADIUS * Math.sin(ang);
                      const active = selectedMinute === min;
                      return (
                        <button
                          key={min}
                          type="button"
                          data-dial-btn="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectMinute(min);
                          }}
                          style={{
                            left: x,
                            top: y,
                            transform: 'translate(-50%, -50%)',
                          }}
                          className={`absolute flex h-7 w-7 items-center justify-center rounded-full font-mono text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-[#1E3A5F] text-white'
                              : 'text-slate-800 hover:bg-[#1E3A5F]/15'
                          }`}
                        >
                          {pad2(min)}
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            </div>

            {/* Ajuste fino y confirmación */}
            <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-slate-100 pt-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => stepMinute(-1)}
                  title="Restar 1 minuto"
                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => stepMinute(1)}
                  title="Sumar 1 minuto"
                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                {value && (
                  <button
                    type="button"
                    onClick={() => {
                      clearAutoAdvance();
                      setDraftText('');
                      onChange?.('');
                      setOpen(false);
                    }}
                    className="rounded px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                  >
                    Limpiar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    clearAutoAdvance();
                    commitTime(selectedHour, selectedMinute);
                    setOpen(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-[#1E3A5F] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#162B49]"
                >
                  <Check className="h-3 w-3" />
                  Listo
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
