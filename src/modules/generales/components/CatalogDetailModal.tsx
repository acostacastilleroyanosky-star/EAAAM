import { History, Link2, Pencil } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  formatChoferLabel,
  getServicioEstadoMetro,
  getServicioEstadoMetroLabel,
  isCajaChoferId,
  isChoferDeBaja,
  type ActividadRecord,
  type AreaRecord,
  type AnyGeneralesRecord,
  type ChoferRecord,
  type CombustibleRecord,
  type CuentaFincimexRecord,
  type GeneralesCatalogState,
  type GeneralesSectionId,
  type ServicioElectricoRecord,
  type TarjetaCombustibleRecord,
  type VehiculoRecord,
} from '../../../types/generales';
import { formatMoney, formatNumber } from '../../../utils/numberFormat';

interface CatalogDetailModalProps {
  open: boolean;
  section: GeneralesSectionId;
  record: AnyGeneralesRecord | null;
  catalogs: GeneralesCatalogState;
  onClose: () => void;
  onEdit: (record: AnyGeneralesRecord) => void;
}

function DetailItem({
  label,
  value,
  mono = false,
  fullWidth = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  fullWidth?: boolean;
}) {
  return (
    <div className={fullWidth ? 'sm:col-span-2' : ''}>
      <dt className="text-[11px] font-medium text-slate-500">{label}</dt>
      <dd
        className={`mt-1 text-xs font-medium text-slate-900 ${
          mono ? 'font-mono tabular-nums' : ''
        }`}
      >
        {value || '—'}
      </dd>
    </div>
  );
}

export function CatalogDetailModal({
  open,
  section,
  record,
  catalogs,
  onClose,
  onEdit,
}: CatalogDetailModalProps) {
  if (!open || !record) return null;

  const getFuel = (id: string) => catalogs.combustible.find((c) => c.id === id);
  const getVehicle = (id: string | null) =>
    id ? catalogs.vehiculos.find((v) => v.id === id) : undefined;
  const driverById = new Map(catalogs.choferes.map((c) => [c.id, c]));
  const getDriver = (id: string | null) =>
    id && !isCajaChoferId(id) ? driverById.get(id) : undefined;

  let title = 'Detalle del registro';
  let subtitle = '';

  if (section === 'tarjetas') {
    const r = record as TarjetaCombustibleRecord;
    title = `Tarjeta ${r.numeroTarjeta}`;
    subtitle = 'Ficha maestra de tarjeta magnética y vínculos operativos';
  } else if (section === 'fincimex') {
    const r = record as CuentaFincimexRecord;
    title = `Cuenta ${r.identificacionCuenta}`;
    subtitle = 'Detalle de cuenta FINCIMEX y portador asignado';
  } else if (section === 'vehiculos') {
    const r = record as VehiculoRecord;
    title = `${r.matricula} · ${r.marca} ${r.modelo}`;
    subtitle = 'Ficha técnica del vehículo, chofer y tarjetas vinculadas';
  } else if (section === 'choferes') {
    const r = record as ChoferRecord;
    title = r.nombreApellidos;
    subtitle = 'Ficha del chofer y asignaciones de flota';
  } else if (section === 'servicios_electricos') {
    const r = record as ServicioElectricoRecord;
    title = r.nombreServicio;
    subtitle = `Servicio eléctrico · Folio ${r.folio}`;
  } else if (section === 'combustible') {
    const r = record as CombustibleRecord;
    title = r.nombre;
    subtitle = 'Tarifa vigente e historial de precios por litro';
  } else if (section === 'actividades') {
    const r = record as ActividadRecord;
    title = `${r.codigo} · ${r.nombre}`;
    subtitle = 'Actividad operativa para catálogo y módulo Transporte';
  } else if (section === 'areas') {
    const r = record as AreaRecord;
    title = r.nombre;
    subtitle = 'Área organizativa disponible para la asignación de vehículos';
  }

  return (
    <Modal
      open={open}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={() => onEdit(record)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Editar registro
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {section === 'tarjetas' &&
          (() => {
            const r = record as TarjetaCombustibleRecord;
            const fuel = getFuel(r.combustibleId);
            const vehicle = getVehicle(r.vehiculoId);
            const driver = vehicle ? getDriver(vehicle.choferId) : undefined;

            return (
              <>
                <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                  <DetailItem label="Número de tarjeta" value={r.numeroTarjeta} mono />
                  <DetailItem label="Estado" value={r.estado} />
                  <DetailItem
                    label="Tipo de combustible"
                    value={fuel ? `${fuel.nombre} (${formatMoney(fuel.precioPorLitro)}/L)` : 'No encontrado'}
                  />
                  <DetailItem label="Fecha de vencimiento" value={r.fechaVencimiento} mono />
                  <DetailItem label="Saldo inicial" value={formatMoney(r.saldoInicial)} mono />
                  <DetailItem
                    label="Vehículo asociado"
                    value={
                      vehicle
                        ? `${vehicle.matricula} · ${vehicle.marca} ${vehicle.modelo}`
                        : 'Sin vehículo asociado'
                    }
                  />
                  <DetailItem label="Observaciones" value={r.observaciones} fullWidth />
                </dl>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Link2 className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                    Relaciones operativas
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    {vehicle
                      ? `Vehículo en área ${vehicle.area || 'sin especificar'} · ${
                          isCajaChoferId(vehicle.choferId)
                            ? 'Responsable: Caja'
                            : driver
                              ? `Chofer habitual: ${driver.nombreApellidos}${isChoferDeBaja(driver) ? ` (Baja ${driver.fechaBaja})` : ''}`
                              : 'Sin chofer asignado'
                        }.`
                      : 'Tarjeta disponible sin vehículo fijo.'}
                  </p>
                </div>
              </>
            );
          })()}

        {section === 'fincimex' &&
          (() => {
            const r = record as CuentaFincimexRecord;
            const fuel = getFuel(r.combustibleId);
            const linkedCards = catalogs.tarjetas.filter((t) => t.combustibleId === r.combustibleId);

            return (
              <>
                <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                  <DetailItem label="Identificación de cuenta" value={r.identificacionCuenta} mono />
                  <DetailItem label="Estado" value={r.estado} />
                  <DetailItem
                    label="Tipo de combustible"
                    value={fuel ? fuel.nombre : 'No encontrado'}
                  />
                  <DetailItem
                    label="Saldo correspondiente"
                    value={formatMoney(r.saldoCorrespondiente)}
                    mono
                  />
                  <DetailItem
                    label="Información de la cuenta"
                    value={r.informacionCuenta}
                    fullWidth
                  />
                  <DetailItem label="Observaciones" value={r.observaciones} fullWidth />
                </dl>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Link2 className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                    Tarjetas vinculadas al mismo portador ({linkedCards.length})
                  </h3>
                  {linkedCards.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      No hay tarjetas registradas para este combustible todavía.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1 text-xs text-slate-700">
                      {linkedCards.map((card) => (
                        <li key={card.id} className="font-mono tabular-nums">
                          {card.numeroTarjeta} · {card.estado} · {formatMoney(card.saldoInicial)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            );
          })()}

        {section === 'vehiculos' &&
          (() => {
            const r = record as VehiculoRecord;
            const driver = getDriver(r.choferId);
            const choferText = isCajaChoferId(r.choferId)
              ? 'Caja'
              : driver
                ? `${driver.nombreApellidos}${driver.telefono ? ` (${driver.telefono})` : ''}${
                    isChoferDeBaja(driver) ? ` · BAJA ${driver.fechaBaja}` : ''
                  }`
                : 'Sin asignar';
            const linkedCards = catalogs.tarjetas.filter((t) => t.vehiculoId === r.id);
            const history = catalogs.historial_chofer_vehiculo.filter(
              (h) => h.vehiculoId === r.id
            );

            return (
              <>
                <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                  <DetailItem label="Matrícula" value={r.matricula} mono />
                  <DetailItem label="Estado" value={r.estado} />
                  <DetailItem label="Marca y modelo" value={[r.marca, r.modelo].filter(Boolean).join(' ') || '—'} />
                  <DetailItem label="Tipo de vehículo" value={r.tipoVehiculo} />
                  <DetailItem label="Área asignada" value={r.area || '—'} />
                  <DetailItem label="Chofer asociado" value={choferText} />
                  <DetailItem label="Capacidad del tanque" value={`${formatNumber(r.capacidadTanque)} L`} mono />
                  <DetailItem
                    label="Índices de consumo"
                    value={`${formatNumber(r.indiceConsumoKm)} km/L · ${formatNumber(r.indiceConsumoHoras)} L/h`}
                    mono
                  />
                </dl>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Link2 className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                    Tarjetas de combustible vinculadas ({linkedCards.length})
                  </h3>
                  {linkedCards.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      Este vehículo no tiene tarjetas magnéticas asociadas actualmente.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                      {linkedCards.map((card) => {
                        const fuel = getFuel(card.combustibleId);
                        return (
                          <li key={card.id}>
                            <span className="font-mono font-semibold">{card.numeroTarjeta}</span> ·{' '}
                            {fuel?.nombre ?? 'Combustible'} · {card.estado} · Saldo inicial{' '}
                            <span className="font-mono">{formatMoney(card.saldoInicial)}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <History className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                    Historial de choferes / responsables ({history.length})
                  </h3>
                  {history.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      Aún no se han registrado cambios históricos de chofer para este vehículo.
                    </p>
                  ) : (
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                            <th className="py-1.5 pr-3">Chofer / Responsable</th>
                            <th className="py-1.5 pr-3">Inicio</th>
                            <th className="py-1.5 pr-3">Baja</th>
                            <th className="py-1.5">Motivo</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-slate-700">
                          {history.map((h) => (
                            <tr key={h.id}>
                              <td className="py-1.5 pr-3 font-medium">
                                {isCajaChoferId(h.choferId)
                                  ? 'Caja'
                                  : h.choferNombreSnapshot ||
                                    formatChoferLabel(h.choferId, driverById, '—')}
                              </td>
                              <td className="py-1.5 pr-3 font-mono tabular-nums">{h.fechaInicio || '—'}</td>
                              <td className="py-1.5 pr-3 font-mono tabular-nums">
                                {h.fechaBaja ? (
                                  h.fechaBaja
                                ) : (
                                  <span className="font-sans font-medium text-emerald-700">Vigente</span>
                                )}
                              </td>
                              <td className="py-1.5 text-slate-500">{h.motivo || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            );
          })()}

        {section === 'choferes' &&
          (() => {
            const r = record as ChoferRecord;
            const assignedVehicles = catalogs.vehiculos.filter((v) => v.choferId === r.id);
            const history = catalogs.historial_chofer_vehiculo.filter(
              (h) => h.choferId === r.id
            );
            const isBaja = isChoferDeBaja(r);

            return (
              <>
                <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                  <DetailItem label="Nombre y apellidos" value={r.nombreApellidos} fullWidth />
                  <DetailItem label="Estado laboral" value={isBaja ? 'Baja' : 'Activo'} />
                  <DetailItem label="Teléfono" value={r.telefono} mono />
                  <DetailItem label="Fecha de inicio" value={r.fechaInicio ?? ''} mono />
                  <DetailItem label="Fecha de baja" value={r.fechaBaja ?? ''} mono />
                  <DetailItem label="Carné de identidad" value={r.carneIdentidad} mono />
                  <DetailItem label="Número de licencia" value={r.numeroLicencia} mono />
                  <DetailItem label="Observaciones" value={r.observaciones} fullWidth />
                </dl>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Link2 className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                    Vehículos asignados actualmente ({assignedVehicles.length})
                  </h3>
                  {assignedVehicles.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      {isBaja
                        ? 'Sin vehículos pendientes de reasignación.'
                        : 'Chofer disponible sin vehículo asignado actualmente.'}
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1 text-xs text-slate-700">
                      {assignedVehicles.map((v) => (
                        <li key={v.id}>
                          <span className="font-mono font-semibold">{v.matricula}</span> ·{' '}
                          {[v.marca, v.modelo].filter(Boolean).join(' ') || '—'} ({v.area || 'Sin área'} · {v.estado})
                          {isBaja && (
                            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              Pendiente por reasignar
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <History className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                    Historial de vehículos asignados ({history.length})
                  </h3>
                  {history.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      No hay registros históricos todavía para este chofer.
                    </p>
                  ) : (
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                            <th className="py-1.5 pr-3">Vehículo</th>
                            <th className="py-1.5 pr-3">Inicio</th>
                            <th className="py-1.5 pr-3">Baja</th>
                            <th className="py-1.5">Motivo</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-slate-700">
                          {history.map((h) => (
                            <tr key={h.id}>
                              <td className="py-1.5 pr-3 font-mono font-semibold">
                                {h.vehiculoMatriculaSnapshot || getVehicle(h.vehiculoId)?.matricula || '—'}
                              </td>
                              <td className="py-1.5 pr-3 font-mono tabular-nums">{h.fechaInicio || '—'}</td>
                              <td className="py-1.5 pr-3 font-mono tabular-nums">
                                {h.fechaBaja ? (
                                  h.fechaBaja
                                ) : (
                                  <span className="font-sans font-medium text-emerald-700">Vigente</span>
                                )}
                              </td>
                              <td className="py-1.5 text-slate-500">{h.motivo || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            );
          })()}

        {section === 'servicios_electricos' &&
          (() => {
            const r = record as ServicioElectricoRecord;
            return (
              <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                <DetailItem label="Nombre del servicio" value={r.nombreServicio} fullWidth />
                <DetailItem label="Municipio" value={r.municipio} />
                <DetailItem label="Ruta / Folio" value={`${r.ruta} / ${r.folio}`} mono />
                <DetailItem label="Código del Cliente" value={r.codigoCliente} mono />
                <DetailItem label="Tipo de consumidor" value={r.tipoConsumidor} />
                <DetailItem label="Tarifa" value={r.tarifa} mono />
                <DetailItem
                  label="Demanda contratada"
                  value={`${formatNumber(r.demandaContratada)} kW`}
                  mono
                />
                <DetailItem label="Número de metro activo" value={r.numeroMetroActivo} mono />
                <DetailItem
                  label="Estado del metro"
                  value={getServicioEstadoMetroLabel(getServicioEstadoMetro(r))}
                />
                <DetailItem label="Actividad" value={r.actividad ?? ''} fullWidth />
                <DetailItem label="Observaciones" value={r.observaciones} fullWidth />
              </dl>
            );
          })()}

        {section === 'combustible' &&
          (() => {
            const r = record as CombustibleRecord;
            const linkedCardsCount = catalogs.tarjetas.filter(
              (t) => t.combustibleId === r.id
            ).length;
            const linkedAccountsCount = catalogs.fincimex.filter(
              (c) => c.combustibleId === r.id
            ).length;

            return (
              <>
                <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                  <DetailItem label="Combustible" value={r.nombre} />
                  <DetailItem label="Estado" value={r.estado} />
                  <DetailItem
                    label="Precio actual por litro"
                    value={`${formatMoney(r.precioPorLitro)} / L`}
                    mono
                  />
                  <DetailItem label="Vigente desde" value={r.fechaVigencia} mono />
                  <DetailItem
                    label="Uso en catálogos"
                    value={`${linkedCardsCount} tarjetas · ${linkedAccountsCount} cuentas FINCIMEX`}
                    fullWidth
                  />
                  <DetailItem label="Observaciones" value={r.observaciones} fullWidth />
                </dl>

                {/* Historial de precios */}
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                    <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      <History className="h-3.5 w-3.5 text-[#0B5CAD]" aria-hidden="true" />
                      Historial de precios por litro
                    </h3>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      {r.historialPrecios.length} registros
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                          <th className="px-4 py-2 text-right">Precio / L</th>
                          <th className="px-4 py-2">Desde</th>
                          <th className="px-4 py-2">Hasta</th>
                          <th className="px-4 py-2">Observaciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {[...r.historialPrecios]
                          .sort((a, b) => b.fechaDesde.localeCompare(a.fechaDesde))
                          .map((entry) => (
                            <tr key={entry.id} className="hover:bg-slate-50">
                              <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                                {formatMoney(entry.precio)}
                              </td>
                              <td className="px-4 py-2 font-mono tabular-nums text-slate-700">
                                {entry.fechaDesde}
                              </td>
                              <td className="px-4 py-2 font-mono tabular-nums text-slate-600">
                                {entry.fechaHasta ?? 'Vigente actual'}
                              </td>
                              <td className="px-4 py-2 text-slate-600">
                                {entry.observaciones || '—'}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            );
          })()}

        {section === 'areas' &&
          (() => {
            const r = record as AreaRecord;
            const linkedVehicles = catalogs.vehiculos.filter(
              (v) => v.area.trim().toLowerCase() === r.nombre.trim().toLowerCase()
            );
            return (
              <>
                <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                  <DetailItem label="Nombre del área" value={r.nombre} fullWidth />
                </dl>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#084685]">
                    <Link2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    Vehículos asignados ({linkedVehicles.length})
                  </div>
                  {linkedVehicles.length === 0 ? (
                    <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
                      No hay vehículos asignados a esta área todavía.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-xs">
                      {linkedVehicles.map((v) => (
                        <li key={v.id} className="flex items-center justify-between px-4 py-2.5">
                          <span className="font-mono font-semibold text-slate-800">{v.matricula}</span>
                          <span className="text-slate-600">
                            {[v.marca, v.modelo].filter(Boolean).join(' ') || v.tipoVehiculo}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            );
          })()}

        {section === 'actividades' &&
          (() => {
            const r = record as ActividadRecord;
            return (
              <dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                <DetailItem label="Código de actividad" value={r.codigo} mono />
                <DetailItem label="Estado" value={r.estado} />
                <DetailItem label="Nombre de la actividad" value={r.nombre} fullWidth />
                <DetailItem label="Descripción operativa" value={r.descripcion} fullWidth />
              </dl>
            );
          })()}
      </div>
    </Modal>
  );
}
