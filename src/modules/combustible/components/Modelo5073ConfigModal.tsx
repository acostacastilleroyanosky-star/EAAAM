import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, History, Loader2, Save, Trash2 } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  type Modelo5073ConfigVersionRecord,
  type Modelo5073TipoCentro,
} from '../../../services/modelo5073Repository';
import { MODELO_5073_METADATA } from './modelo5073Config';

interface Modelo5073ConfigModalProps {
  open: boolean;
  versions: Modelo5073ConfigVersionRecord[];
  activeVersion: Modelo5073ConfigVersionRecord | null;
  saving: boolean;
  deletingId: string | null;
  onClose: () => void;
  onSave: (input: {
    vigenteDesde: string;
    centroInformante: string;
    codigoCentroInformante: string;
    tipoCentro: Modelo5073TipoCentro;
    directorAreaEnergetica: string;
    directorEconomico: string;
    directorGeneral: string;
  }) => Promise<void>;
  onDeleteVersion: (id: string) => Promise<void>;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function Modelo5073ConfigModal({
  open,
  versions,
  activeVersion,
  saving,
  deletingId,
  onClose,
  onSave,
  onDeleteVersion,
}: Modelo5073ConfigModalProps) {
  const [vigenteDesde, setVigenteDesde] = useState<string>(getTodayIso);
  const [centroInformante, setCentroInformante] = useState<string>('');
  const [codigoCentroInformante, setCodigoCentroInformante] = useState<string>('');
  const [tipoCentro, setTipoCentro] = useState<Modelo5073TipoCentro>('consumidor');
  const [directorAreaEnergetica, setDirectorAreaEnergetica] = useState<string>('');
  const [directorEconomico, setDirectorEconomico] = useState<string>('');
  const [directorGeneral, setDirectorGeneral] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValidationError(null);
    setVigenteDesde(getTodayIso());
    setCentroInformante(
      activeVersion?.centroInformante ?? MODELO_5073_METADATA.centroInformante
    );
    setCodigoCentroInformante(
      activeVersion?.codigoCentroInformante ?? MODELO_5073_METADATA.codigoCentroInformante
    );
    setTipoCentro(activeVersion?.tipoCentro ?? 'consumidor');
    setDirectorAreaEnergetica(activeVersion?.directorAreaEnergetica ?? '');
    setDirectorEconomico(activeVersion?.directorEconomico ?? '');
    setDirectorGeneral(activeVersion?.directorGeneral ?? '');
  }, [open, activeVersion]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(vigenteDesde)) {
      setValidationError('Indica una fecha de vigencia válida (AAAA-MM-DD).');
      return;
    }
    if (!centroInformante.trim()) {
      setValidationError('El campo Centro informante es obligatorio.');
      return;
    }
    if (!codigoCentroInformante.trim()) {
      setValidationError('El campo Código centro informante es obligatorio.');
      return;
    }

    await onSave({
      vigenteDesde,
      centroInformante: centroInformante.trim(),
      codigoCentroInformante: codigoCentroInformante.trim(),
      tipoCentro,
      directorAreaEnergetica: directorAreaEnergetica.trim(),
      directorEconomico: directorEconomico.trim(),
      directorGeneral: directorGeneral.trim(),
    });
  };

  return (
    <Modal
      open={open}
      title="Configurar datos del Modelo 5073-09"
      subtitle="Cambios con fecha de vigencia (no modifican períodos anteriores)"
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="modelo-5073-config-form"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-semibold text-white hover:bg-[#084685] disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {saving ? 'Guardando...' : 'Guardar desde fecha'}
          </button>
        </div>
      }
    >
      <form
        id="modelo-5073-config-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-5"
      >
        {/* Fecha de vigencia */}
        <div className="rounded-xl border border-blue-200 bg-[#EAF3FC]/70 p-3.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#0B5CAD]" aria-hidden="true" />
              <div>
                <label
                  htmlFor="m5073-vigente-desde"
                  className="block text-xs font-semibold text-[#0B4F8A]"
                >
                  Vigente desde (sin efecto retroactivo)
                </label>
                <p className="text-[11px] text-slate-600">
                  Estos datos aplicarán únicamente a los modelos cuya fecha de entrega o cierre
                  sea igual o posterior a la fecha indicada.
                </p>
              </div>
            </div>
            <input
              id="m5073-vigente-desde"
              type="date"
              required
              value={vigenteDesde}
              onChange={(e) => setVigenteDesde(e.target.value)}
              className="rounded-lg border border-blue-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>
          {versions.some((v) => v.vigenteDesde === vigenteDesde) && (
            <p className="mt-2 text-[11px] font-medium text-amber-800">
              Ya existe un registro con fecha {vigenteDesde}; al guardar se actualizará esa
              misma vigencia.
            </p>
          )}
        </div>

        {/* Datos institucionales */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="m5073-centro"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Centro informante <span className="text-red-600">*</span>
            </label>
            <input
              id="m5073-centro"
              type="text"
              required
              maxLength={160}
              value={centroInformante}
              onChange={(e) => setCentroInformante(e.target.value)}
              placeholder="Ej: E.A.A. AGUAS MARIEL"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="m5073-codigo"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Código centro informante <span className="text-red-600">*</span>
            </label>
            <input
              id="m5073-codigo"
              type="text"
              required
              maxLength={64}
              value={codigoCentroInformante}
              onChange={(e) => setCodigoCentroInformante(e.target.value)}
              placeholder="Ej: 113-0-14518"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
            />
          </div>
        </div>

        {/* Tipo de centro */}
        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-700">
            Clasificación del centro (marca la casilla X en el modelo)
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { value: 'consumidor', label: 'Consumidor' },
                { value: 'servicentro', label: 'Servicentro' },
              ] as const
            ).map((opt) => {
              const selected = tipoCentro === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTipoCentro(opt.value)}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    selected
                      ? 'border-[#0B5CAD] bg-[#EAF3FC] text-[#0B4F8A]'
                      : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`inline-flex h-4 w-5 items-center justify-center rounded-sm border text-[10px] font-bold ${
                      selected
                        ? 'border-[#0B5CAD] bg-[#0B5CAD] text-white'
                        : 'border-slate-400 bg-white text-transparent'
                    }`}
                  >
                    X
                  </span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Directores / Firmantes */}
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <h3 className="text-xs font-semibold text-slate-900">
            Firmantes del modelo (Nombre y Apellidos)
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="m5073-dir-energ"
                className="mb-1 block text-[11px] font-medium text-slate-700"
              >
                Director Área Energética
              </label>
              <input
                id="m5073-dir-energ"
                type="text"
                maxLength={160}
                value={directorAreaEnergetica}
                onChange={(e) => setDirectorAreaEnergetica(e.target.value)}
                placeholder="Nombre y apellidos"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="m5073-dir-econ"
                className="mb-1 block text-[11px] font-medium text-slate-700"
              >
                Director Económico
              </label>
              <input
                id="m5073-dir-econ"
                type="text"
                maxLength={160}
                value={directorEconomico}
                onChange={(e) => setDirectorEconomico(e.target.value)}
                placeholder="Nombre y apellidos"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="m5073-dir-gen"
                className="mb-1 block text-[11px] font-medium text-slate-700"
              >
                Director General
              </label>
              <input
                id="m5073-dir-gen"
                type="text"
                maxLength={160}
                value={directorGeneral}
                onChange={(e) => setDirectorGeneral(e.target.value)}
                placeholder="Nombre y apellidos"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {validationError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {validationError}
          </div>
        )}

        {/* Historial de vigencias */}
        <div className="border-t border-slate-200 pt-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <History className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
            <span>Historial de vigencias registradas ({versions.length})</span>
          </div>

          {versions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-center text-[11px] text-slate-500">
              Aún no hay configuraciones guardadas en Firestore. Guarda la primera arriba para
              fijar la fecha de inicio.
            </p>
          ) : (
            <ul className="max-h-44 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/50">
              {versions.map((v) => (
                <li
                  key={v.id}
                  className="flex flex-col gap-1.5 px-3 py-2 text-[11px] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-[#0B4F8A]">
                        Desde {v.vigenteDesde}
                      </span>
                      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium capitalize text-slate-700">
                        {v.tipoCentro}
                      </span>
                      <span className="truncate font-medium text-slate-800">
                        {v.centroInformante} ({v.codigoCentroInformante})
                      </span>
                    </div>
                    <p className="truncate text-slate-500">
                      Energética: {v.directorAreaEnergetica || '—'} · Económico:{' '}
                      {v.directorEconomico || '—'} · General: {v.directorGeneral || '—'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={deletingId === v.id}
                    onClick={() => void onDeleteVersion(v.id)}
                    title="Eliminar vigencia"
                    aria-label={`Eliminar vigencia del ${v.vigenteDesde}`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                  >
                    {deletingId === v.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </form>
    </Modal>
  );
}
