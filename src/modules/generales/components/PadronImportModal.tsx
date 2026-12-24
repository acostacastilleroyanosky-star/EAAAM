import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, CreditCard, Link2, Truck, Users } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  GENERALES_PADRON_ROWS,
  PENDIENTE_OBSERVACION,
  computePadronPreview,
  normalizePersonName,
  suggestCombustibleId,
} from '../../../data/generalesPadronImport';
import {
  createUuid,
  formatReadableFirebaseError,
} from '../../../services/firebaseClient';
import { syncGeneralesPadronBatchDb } from '../../../services/generalesRepository';
import type {
  ChoferRecord,
  GeneralesCatalogState,
  TarjetaCombustibleRecord,
  VehiculoRecord,
} from '../../../types/generales';

interface PadronImportModalProps {
  open: boolean;
  catalogs: GeneralesCatalogState;
  onClose: () => void;
  onImported: (
    nextCatalogs: GeneralesCatalogState,
    summary: {
      choferesCreados: number;
      vehiculosCreados: number;
      vehiculosVinculados: number;
      tarjetasCreadas: number;
      tarjetasVinculadas: number;
    }
  ) => void;
  onNotify: (
    title: string,
    message: string,
    variant: 'info' | 'warning' | 'error' | 'success'
  ) => void;
}

export function PadronImportModal({
  open,
  catalogs,
  onClose,
  onImported,
  onNotify,
}: PadronImportModalProps) {
  const [fuelByPlate, setFuelByPlate] = useState<Record<string, string>>({});
  const [linkExisting, setLinkExisting] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const preview = useMemo(() => computePadronPreview(catalogs), [catalogs]);

  useEffect(() => {
    if (!open) return;
    const defaults: Record<string, string> = {};
    for (const row of GENERALES_PADRON_ROWS) {
      defaults[row.matricula] = suggestCombustibleId(
        row.suggestedFuelKind,
        catalogs.combustible
      );
    }
    setFuelByPlate(defaults);
    setLinkExisting(true);
  }, [open, catalogs.combustible]);

  const hasFuels = catalogs.combustible.length > 0;

  const missingFuelNewCardsCount = useMemo(() => {
    return preview.rows.filter(
      (r) => !r.existingTarjeta && !fuelByPlate[r.source.matricula]
    ).length;
  }, [preview.rows, fuelByPlate]);

  const applyFuelToGroup = (kind: 'diesel' | 'gasolina', fuelId: string) => {
    if (!fuelId) return;
    setFuelByPlate((prev) => {
      const next = { ...prev };
      for (const row of preview.rows) {
        if (!row.existingTarjeta && row.source.suggestedFuelKind === kind) {
          next[row.source.matricula] = fuelId;
        }
      }
      return next;
    });
  };

  const pendingActions = useMemo(() => {
    const choferesCreateCount = preview.stats.choferesNuevos;
    const vehiculosCreateCount = preview.stats.vehiculosNuevos;
    const vehiculosLinkCount = linkExisting
      ? preview.rows.filter((r) => r.existingVehiculo && !r.existingVehiculo.choferId).length
      : 0;
    const tarjetasCreateCount = preview.rows.filter(
      (r) => !r.existingTarjeta && Boolean(fuelByPlate[r.source.matricula])
    ).length;
    const tarjetasLinkCount = linkExisting
      ? preview.rows.filter((r) => r.existingTarjeta && !r.existingTarjeta.vehiculoId).length
      : 0;
    return {
      choferesCreateCount,
      vehiculosCreateCount,
      vehiculosLinkCount,
      tarjetasCreateCount,
      tarjetasLinkCount,
      totalOps:
        choferesCreateCount +
        vehiculosCreateCount +
        vehiculosLinkCount +
        tarjetasCreateCount +
        tarjetasLinkCount,
    };
  }, [preview, fuelByPlate, linkExisting]);

  const handleConfirm = async () => {
    if (submitting || pendingActions.totalOps === 0) return;

    setSubmitting(true);
    try {
      const choferIdByKey = new Map<string, string>();
      const choferesCreate: ChoferRecord[] = [];

      for (const item of preview.uniqueChoferes) {
        const key = normalizePersonName(item.nombre);
        if (item.existing) {
          choferIdByKey.set(key, item.existing.id);
        } else {
          const newId = createUuid();
          choferIdByKey.set(key, newId);
          choferesCreate.push({
            id: newId,
            nombreApellidos: item.nombre,
            carneIdentidad: '',
            numeroLicencia: '',
            telefono: '',
            observaciones: PENDIENTE_OBSERVACION,
          });
        }
      }

      const vehiculosCreate: VehiculoRecord[] = [];
      const vehiculosLinkUpdates: { id: string; choferId: string | null }[] = [];
      const tarjetasCreate: TarjetaCombustibleRecord[] = [];
      const tarjetasLinkUpdates: { id: string; vehiculoId: string | null }[] = [];

      const vehiculoIdByPlate = new Map<string, string>();

      for (const row of preview.rows) {
        const choferId = choferIdByKey.get(normalizePersonName(row.source.choferNombre)) ?? null;
        let vehiculoId: string;

        if (row.existingVehiculo) {
          vehiculoId = row.existingVehiculo.id;
          if (linkExisting && !row.existingVehiculo.choferId && choferId) {
            vehiculosLinkUpdates.push({ id: vehiculoId, choferId });
          }
        } else {
          vehiculoId = createUuid();
          vehiculosCreate.push({
            id: vehiculoId,
            matricula: row.source.matricula,
            marca: row.source.marca,
            modelo: row.source.modelo,
            tipoVehiculo: row.source.tipoVehiculo,
            area: '',
            choferId,
            capacidadTanque: 0,
            indiceConsumoKm: 0,
            indiceConsumoHoras: 0,
            estado: 'Activo',
          });
        }
        vehiculoIdByPlate.set(row.source.matricula, vehiculoId);

        if (row.existingTarjeta) {
          if (linkExisting && !row.existingTarjeta.vehiculoId && vehiculoId) {
            tarjetasLinkUpdates.push({ id: row.existingTarjeta.id, vehiculoId });
          }
        } else {
          const combustibleId = fuelByPlate[row.source.matricula];
          if (combustibleId) {
            tarjetasCreate.push({
              id: createUuid(),
              numeroTarjeta: row.source.numeroTarjeta,
              combustibleId,
              vehiculoId,
              estado: 'Activa',
              fechaVencimiento: '',
              saldoInicial: 0,
              observaciones: PENDIENTE_OBSERVACION,
            });
          }
        }
      }

      await syncGeneralesPadronBatchDb({
        choferesCreate,
        vehiculosCreate,
        vehiculosLinkUpdates,
        tarjetasCreate,
        tarjetasLinkUpdates,
      });

      const vehLinkMap = new Map(vehiculosLinkUpdates.map((u) => [u.id, u.choferId]));
      const tarLinkMap = new Map(tarjetasLinkUpdates.map((u) => [u.id, u.vehiculoId]));

      const nextCatalogs: GeneralesCatalogState = {
        ...catalogs,
        choferes: [...catalogs.choferes, ...choferesCreate].sort((a, b) =>
          a.nombreApellidos.localeCompare(b.nombreApellidos, 'es')
        ),
        vehiculos: [
          ...catalogs.vehiculos.map((v) =>
            vehLinkMap.has(v.id) ? { ...v, choferId: vehLinkMap.get(v.id) ?? null } : v
          ),
          ...vehiculosCreate,
        ].sort((a, b) => a.matricula.localeCompare(b.matricula, 'es')),
        tarjetas: [
          ...catalogs.tarjetas.map((t) =>
            tarLinkMap.has(t.id) ? { ...t, vehiculoId: tarLinkMap.get(t.id) ?? null } : t
          ),
          ...tarjetasCreate,
        ].sort((a, b) => a.numeroTarjeta.localeCompare(b.numeroTarjeta, 'es')),
      };

      onImported(nextCatalogs, {
        choferesCreados: choferesCreate.length,
        vehiculosCreados: vehiculosCreate.length,
        vehiculosVinculados: vehiculosLinkUpdates.length,
        tarjetasCreadas: tarjetasCreate.length,
        tarjetasVinculadas: tarjetasLinkUpdates.length,
      });
      onClose();
    } catch (err) {
      onNotify(
        'Error al cargar el padrón',
        formatReadableFirebaseError(err, 'No se pudieron guardar los registros en Firebase.'),
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Cargar padrón de Choferes, Vehículos y Tarjetas"
      subtitle="Revisa la vista previa antes de guardar en Firebase Firestore. Los registros existentes no se sobrescriben."
      onClose={onClose}
      maxWidthClass="max-w-5xl"
      footer={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] text-slate-500">
            {pendingActions.totalOps > 0
              ? `Se aplicarán ${pendingActions.choferesCreateCount} chofer(es), ${pendingActions.vehiculosCreateCount} vehículo(s) y ${pendingActions.tarjetasCreateCount} tarjeta(s) nueva(s)` +
                (pendingActions.vehiculosLinkCount + pendingActions.tarjetasLinkCount > 0
                  ? `, más ${pendingActions.vehiculosLinkCount + pendingActions.tarjetasLinkCount} vínculo(s).`
                  : '.')
              : 'Todos los registros y vínculos de la lista ya están cargados.'}
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={submitting || pendingActions.totalOps === 0}
              onClick={() => void handleConfirm()}
              className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685] disabled:opacity-50"
            >
              {submitting
                ? 'Guardando en Firebase...'
                : pendingActions.totalOps === 0
                  ? 'Sin cambios pendientes'
                  : 'Confirmar y guardar'}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Resumen cuantitativo */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
              <span>Choferes únicos</span>
              <Users className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-lg font-bold text-slate-900">
                {preview.stats.uniqueChoferesTotal}
              </span>
              <span className="text-[11px] text-slate-500">
                {preview.stats.choferesNuevos} nuevos · {preview.stats.choferesExistentes} existentes
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
              <span>Vehículos / Equipos</span>
              <Truck className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-lg font-bold text-slate-900">
                {preview.stats.vehiculosTotal}
              </span>
              <span className="text-[11px] text-slate-500">
                {preview.stats.vehiculosNuevos} nuevos · {preview.stats.vehiculosExistentes} existentes
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
              <span>Tarjetas de combustible</span>
              <CreditCard className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-lg font-bold text-slate-900">
                {preview.stats.tarjetasTotal}
              </span>
              <span className="text-[11px] text-slate-500">
                {preview.stats.tarjetasNuevas} nuevas · {preview.stats.tarjetasExistentes} existentes
              </span>
            </div>
          </div>
        </div>

        {/* Aviso de combustibles requeridos para las tarjetas */}
        {!hasFuels ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <div>
              <p className="font-semibold">No hay combustibles registrados en el catálogo</p>
              <p className="mt-0.5 text-[11px] text-amber-800">
                Cada tarjeta exige un tipo de combustible. Puedes guardar ahora los choferes y
                vehículos, y luego registrar Diésel/Gasolina en <strong>Combustibles</strong> para
                volver aquí y completar las 17 tarjetas.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-[11px] text-slate-600">
              <p className="font-semibold text-slate-800">Tipo de combustible por tarjeta</p>
              <p className="mt-0.5">
                Como la tabla no lo especificó, verifica o ajusta la asignación antes de guardar.
                {missingFuelNewCardsCount > 0 && (
                  <span className="ml-1 font-medium text-amber-700">
                    ({missingFuelNewCardsCount} tarjeta(s) sin combustible se omitirán)
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-slate-600">
                <span>Pesados:</span>
                <select
                  defaultValue=""
                  onChange={(e) => applyFuelToGroup('diesel', e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Asignar a grupo...</option>
                  {catalogs.combustible.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-600">
                <span>Ligeros/motos:</span>
                <select
                  defaultValue=""
                  onChange={(e) => applyFuelToGroup('gasolina', e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Asignar a grupo...</option>
                  {catalogs.combustible.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}

        {/* Opción de vincular registros existentes + nota sobre datos faltantes */}
        <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[11px] text-slate-600 sm:flex-row sm:items-center sm:justify-between">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={linkExisting}
              onChange={(e) => setLinkExisting(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-[#0B5CAD] focus:ring-blue-600"
            />
            <Link2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Vincular chofer o vehículo en registros existentes que estén sin asignar</span>
          </label>
          <span className="text-slate-500">
            Quedan vacíos para completar luego: CI, licencia, teléfono, área, tanque, índices,
            vencimiento y saldo.
          </span>
        </div>

        {/* Vista previa tabular */}
        <div className="workspace-scroll max-h-[380px] overflow-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="px-3 py-2">Chofer</th>
                <th className="px-3 py-2">Matrícula</th>
                <th className="px-3 py-2">Vehículo / Equipo</th>
                <th className="px-3 py-2">Tarjeta</th>
                <th className="px-3 py-2">Combustible</th>
                <th className="px-3 py-2">Estado en Firebase</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {preview.rows.map((row) => {
                const { source, existingChofer, existingVehiculo, existingTarjeta } = row;
                const allExist = Boolean(existingChofer && existingVehiculo && existingTarjeta);
                return (
                  <tr key={source.matricula} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2 font-medium text-slate-800 whitespace-nowrap">
                      <span>{source.choferNombre}</span>
                      <span
                        className={`ml-1.5 text-[10px] font-medium ${
                          existingChofer ? 'text-slate-400' : 'text-emerald-700'
                        }`}
                      >
                        {existingChofer ? '(existe)' : '(nuevo)'}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {source.matricula}
                    </td>
                    <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                      <span>{source.vehiculoEquipo}</span>
                      <span className="ml-1.5 text-[10px] text-slate-400">
                        · {source.tipoVehiculo}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-800 whitespace-nowrap">
                      {existingTarjeta ? existingTarjeta.numeroTarjeta : source.numeroTarjeta}
                      {existingTarjeta &&
                        existingTarjeta.numeroTarjeta !== source.numeroTarjeta && (
                          <span className="ml-1 text-[10px] text-slate-400">
                            (coincide {source.numeroTarjeta})
                          </span>
                        )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {existingTarjeta ? (
                        <span className="text-[11px] text-slate-500">
                          {catalogs.combustible.find((c) => c.id === existingTarjeta.combustibleId)
                            ?.nombre ?? 'Ya asignado'}
                        </span>
                      ) : hasFuels ? (
                        <select
                          aria-label={`Combustible para tarjeta ${source.numeroTarjeta}`}
                          value={fuelByPlate[source.matricula] ?? ''}
                          onChange={(e) =>
                            setFuelByPlate((prev) => ({
                              ...prev,
                              [source.matricula]: e.target.value,
                            }))
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800 focus:border-blue-600 focus:outline-none"
                        >
                          <option value="">Omitir tarjeta...</option>
                          {catalogs.combustible.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[11px] text-amber-700">Requiere combustible</span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {allExist ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          Ya cargado
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-emerald-700">
                          {[
                            !existingChofer ? 'Chofer' : null,
                            !existingVehiculo ? 'Vehículo' : null,
                            !existingTarjeta && fuelByPlate[source.matricula] ? 'Tarjeta' : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Solo vínculo / pendiente'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
