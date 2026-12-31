import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { AlertCircle, History, Info, Plus, Settings2, Trash2, X } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import {
  CHOFER_CAJA_ID,
  CHOFER_CAJA_LABEL,
  DEFAULT_VEHICLE_TYPES,
  SERVICIO_ELECTRICO_ACTIVIDADES,
  SERVICIO_ELECTRICO_ESTADOS_METRO,
  getServicioEstadoMetro,
  isChoferDeBaja,
  type ActividadEstado,
  type ActividadRecord,
  type AreaRecord,
  type AnyGeneralesRecord,
  type ChoferRecord,
  type CombustibleEstado,
  type CombustibleRecord,
  type CuentaFincimexEstado,
  type CuentaFincimexRecord,
  type GeneralesCatalogState,
  type GeneralesSectionId,
  type ServicioElectricoEstadoMetro,
  type ServicioElectricoRecord,
  type TarifaElectrica,
  type TarjetaCombustibleRecord,
  type TarjetaEstado,
  type TipoConsumidorElectrico,
  type VehiculoEstado,
  type VehiculoRecord,
} from '../../../types/generales';
import { formatMoney } from '../../../utils/numberFormat';

interface CatalogFormModalProps {
  open: boolean;
  section: GeneralesSectionId;
  mode: 'create' | 'edit';
  initialRecord: AnyGeneralesRecord | null;
  catalogs: GeneralesCatalogState;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => void | Promise<void>;
  onAddTipoVehiculo?: (nombre: string) => Promise<void>;
  onDeleteTipoVehiculo?: (idOrName: string, nombre: string) => Promise<void>;
}

const SECTION_TITLES: Record<GeneralesSectionId, string> = {
  tarjetas: 'Tarjeta de combustible',
  fincimex: 'Cuenta FINCIMEX',
  vehiculos: 'Vehículo',
  choferes: 'Chofer',
  servicios_electricos: 'Servicio eléctrico',
  combustible: 'Combustible',
  actividades: 'Actividad operativa',
  areas: 'Área',
};

function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-3 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-semibold text-[#084685]">{title}</h3>
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">{children}</div>
    </div>
  );
}

function FieldWrapper({
  label,
  required,
  error,
  hint,
  fullWidth,
  htmlFor,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  fullWidth?: boolean;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className={fullWidth ? 'sm:col-span-2' : ''}>
      <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-slate-700">
        {label}
        {required && <span className="ml-1 text-red-600">*</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
      {error && (
        <p role="alert" className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-600">
          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

function inputClass(hasError?: boolean) {
  return `w-full rounded-lg border bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
    hasError
      ? 'border-red-400 focus:border-red-600 focus:ring-red-600/15'
      : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/15'
  }`;
}

export function CatalogFormModal({
  open,
  section,
  mode,
  initialRecord,
  catalogs,
  onClose,
  onSubmit,
  onAddTipoVehiculo,
  onDeleteTipoVehiculo,
}: CatalogFormModalProps) {
  const [form, setForm] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [manageTypesOpen, setManageTypesOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [typeBusy, setTypeBusy] = useState(false);
  const [typeActionError, setTypeActionError] = useState<string | null>(null);

  const vehicleTypeOptions = useMemo(() => {
    if (catalogs.tipos_vehiculo.length > 0) {
      return [...catalogs.tipos_vehiculo].sort((a, b) =>
        a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
      );
    }
    return DEFAULT_VEHICLE_TYPES.map((nombre) => ({ id: nombre, nombre }));
  }, [catalogs.tipos_vehiculo]);

  const handleAddVehicleType = async () => {
    if (!onAddTipoVehiculo) return;
    const trimmed = newTypeName.trim();
    if (!trimmed) {
      setTypeActionError('Escribe el nombre del nuevo tipo de vehículo.');
      return;
    }
    if (vehicleTypeOptions.some((t) => t.nombre.trim().toLowerCase() === trimmed.toLowerCase())) {
      setTypeActionError('Ese tipo de vehículo ya existe en la lista.');
      return;
    }
    setTypeBusy(true);
    setTypeActionError(null);
    try {
      await onAddTipoVehiculo(trimmed);
      setField('tipoVehiculo', trimmed);
      setNewTypeName('');
    } catch {
      setTypeActionError('No se pudo agregar el tipo de vehículo.');
    } finally {
      setTypeBusy(false);
    }
  };

  const handleDeleteVehicleType = async (
    idOrName: string,
    nombre: string,
    _usageCount: number
  ) => {
    if (!onDeleteTipoVehiculo || vehicleTypeOptions.length <= 1) return;
    setTypeBusy(true);
    setTypeActionError(null);
    try {
      await onDeleteTipoVehiculo(idOrName, nombre);
      if ((form.tipoVehiculo ?? '').trim().toLowerCase() === nombre.trim().toLowerCase()) {
        const nextFirst = vehicleTypeOptions.find((t) => t.id !== idOrName)?.nombre ?? '';
        setField('tipoVehiculo', nextFirst);
      }
    } catch {
      setTypeActionError('No se pudo eliminar el tipo de vehículo.');
    } finally {
      setTypeBusy(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setManageTypesOpen(false);
    setNewTypeName('');
    setTypeActionError(null);

    if (mode === 'edit' && initialRecord) {
      switch (section) {
        case 'tarjetas': {
          const r = initialRecord as TarjetaCombustibleRecord;
          setForm({
            numeroTarjeta: r.numeroTarjeta,
            combustibleId: r.combustibleId,
            vehiculoId: r.vehiculoId ?? '',
            estado: r.estado,
            fechaVencimiento: r.fechaVencimiento,
            saldoInicial: String(r.saldoInicial),
            observaciones: r.observaciones,
          });
          break;
        }
        case 'fincimex': {
          const r = initialRecord as CuentaFincimexRecord;
          setForm({
            identificacionCuenta: r.identificacionCuenta,
            combustibleId: r.combustibleId,
            informacionCuenta: r.informacionCuenta,
            saldoCorrespondiente: String(r.saldoCorrespondiente),
            estado: r.estado,
            observaciones: r.observaciones,
          });
          break;
        }
        case 'vehiculos': {
          const r = initialRecord as VehiculoRecord;
          setForm({
            matricula: r.matricula,
            marca: r.marca,
            modelo: r.modelo,
            tipoVehiculo: r.tipoVehiculo,
            area: r.area,
            choferId: r.choferId ?? '',
            capacidadTanque: String(r.capacidadTanque),
            indiceConsumoKm: String(r.indiceConsumoKm),
            indiceConsumoHoras: String(r.indiceConsumoHoras),
            estado: r.estado,
          });
          break;
        }
        case 'choferes': {
          const r = initialRecord as ChoferRecord;
          setForm({
            nombreApellidos: r.nombreApellidos,
            carneIdentidad: r.carneIdentidad,
            numeroLicencia: r.numeroLicencia,
            telefono: r.telefono,
            observaciones: r.observaciones,
            fechaInicio: r.fechaInicio ?? '',
            fechaBaja: r.fechaBaja ?? '',
          });
          break;
        }
        case 'servicios_electricos': {
          const r = initialRecord as ServicioElectricoRecord;
          setForm({
            municipio: r.municipio,
            ruta: r.ruta,
            folio: r.folio,
            codigoCliente: r.codigoCliente ?? '',
            tipoConsumidor: r.tipoConsumidor,
            nombreServicio: r.nombreServicio,
            tarifa: r.tarifa,
            demandaContratada: String(r.demandaContratada),
            numeroMetroActivo: r.numeroMetroActivo,
            estadoMetro: getServicioEstadoMetro(r),
            actividad: r.actividad ?? '',
            observaciones: r.observaciones,
          });
          break;
        }
        case 'combustible': {
          const r = initialRecord as CombustibleRecord;
          setForm({
            nombre: r.nombre,
            precioPorLitro: String(r.precioPorLitro),
            fechaVigencia: r.fechaVigencia,
            estado: r.estado,
            observaciones: r.observaciones,
          });
          break;
        }
        case 'actividades': {
          const r = initialRecord as ActividadRecord;
          setForm({
            codigo: r.codigo,
            nombre: r.nombre,
            descripcion: r.descripcion,
            estado: r.estado,
          });
          break;
        }
        case 'areas': {
          const r = initialRecord as AreaRecord;
          setForm({
            nombre: r.nombre,
          });
          break;
        }
      }
      return;
    }

    // Valores iniciales para creación
    const firstFuelId = catalogs.combustible.find((c) => c.estado === 'Vigente')?.id ?? catalogs.combustible[0]?.id ?? '';
    const todayIso = new Date().toISOString().slice(0, 10);

    switch (section) {
      case 'tarjetas':
        setForm({
          numeroTarjeta: '',
          combustibleId: firstFuelId,
          vehiculoId: '',
          estado: 'Activa' satisfies TarjetaEstado,
          fechaVencimiento: '',
          saldoInicial: '0',
          observaciones: '',
        });
        break;
      case 'fincimex':
        setForm({
          identificacionCuenta: '',
          combustibleId: firstFuelId,
          informacionCuenta: '',
          saldoCorrespondiente: '0',
          estado: 'Activa' satisfies CuentaFincimexEstado,
          observaciones: '',
        });
        break;
      case 'vehiculos':
        setForm({
          matricula: '',
          marca: '',
          modelo: '',
          tipoVehiculo:
            catalogs.tipos_vehiculo[0]?.nombre ?? DEFAULT_VEHICLE_TYPES[0],
          area: '',
          choferId: '',
          capacidadTanque: '',
          indiceConsumoKm: '0',
          indiceConsumoHoras: '0',
          estado: 'Activo' satisfies VehiculoEstado,
        });
        break;
      case 'choferes':
        setForm({
          nombreApellidos: '',
          carneIdentidad: '',
          numeroLicencia: '',
          telefono: '',
          observaciones: '',
          fechaInicio: '',
          fechaBaja: '',
        });
        break;
      case 'servicios_electricos':
        setForm({
          municipio: '',
          ruta: '',
          folio: '',
          codigoCliente: '',
          tipoConsumidor: 'MAYOR' satisfies TipoConsumidorElectrico,
          nombreServicio: '',
          tarifa: 'M1A' satisfies TarifaElectrica,
          demandaContratada: '0',
          numeroMetroActivo: '',
          estadoMetro: 'operativo' satisfies ServicioElectricoEstadoMetro,
          actividad: '',
          observaciones: '',
        });
        break;
      case 'combustible':
        setForm({
          nombre: '',
          precioPorLitro: '',
          fechaVigencia: todayIso,
          estado: 'Vigente' satisfies CombustibleEstado,
          observaciones: '',
        });
        break;
      case 'actividades':
        setForm({
          codigo: '',
          nombre: '',
          descripcion: '',
          estado: 'Activa' satisfies ActividadEstado,
        });
        break;
      case 'areas':
        setForm({
          nombre: '',
        });
        break;
    }
  }, [open, section, mode, initialRecord, catalogs.combustible]);

  const setField = (key: string, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const editingId = mode === 'edit' && initialRecord ? initialRecord.id : null;

  const validateAndBuildPayload = (): Record<string, unknown> | null => {
    const nextErrors: Record<string, string> = {};

    if (section === 'tarjetas') {
      const numero = (form.numeroTarjeta ?? '').trim();
      if (!numero) {
        nextErrors.numeroTarjeta = 'El número de tarjeta es obligatorio.';
      } else if (!/^[0-9A-Za-z-]{4,24}$/.test(numero)) {
        nextErrors.numeroTarjeta = 'Usa entre 4 y 24 caracteres alfanuméricos sin espacios.';
      } else if (
        catalogs.tarjetas.some(
          (t) => t.id !== editingId && t.numeroTarjeta.toLowerCase() === numero.toLowerCase()
        )
      ) {
        nextErrors.numeroTarjeta = 'Ya existe una tarjeta registrada con ese número.';
      }

      if (!form.combustibleId) {
        nextErrors.combustibleId = 'Selecciona el tipo de combustible desde el catálogo.';
      }
      const saldo = form.saldoInicial === '' ? 0 : Number(form.saldoInicial);
      if (form.saldoInicial !== '' && (Number.isNaN(saldo) || saldo < 0)) {
        nextErrors.saldoInicial = 'El saldo inicial debe ser un importe mayor o igual a 0.';
      }

      if (Object.keys(nextErrors).length > 0) {
        setErrors(nextErrors);
        return null;
      }

      return {
        numeroTarjeta: numero,
        combustibleId: form.combustibleId,
        vehiculoId: form.vehiculoId || null,
        estado: form.estado as TarjetaEstado,
        fechaVencimiento: (form.fechaVencimiento ?? '').trim(),
        saldoInicial: Number((Number.isNaN(saldo) ? 0 : saldo).toFixed(2)),
        observaciones: (form.observaciones ?? '').trim(),
      };
    }

    if (section === 'fincimex') {
      const codigo = (form.identificacionCuenta ?? '').trim().toUpperCase();
      const info = (form.informacionCuenta ?? '').trim();
      const saldo = Number(form.saldoCorrespondiente);

      if (!codigo) {
        nextErrors.identificacionCuenta = 'La identificación de la cuenta es obligatoria.';
      } else if (
        catalogs.fincimex.some(
          (c) => c.id !== editingId && c.identificacionCuenta.toUpperCase() === codigo
        )
      ) {
        nextErrors.identificacionCuenta = 'Ya existe una cuenta FINCIMEX con esa identificación.';
      }
      if (!form.combustibleId) {
        nextErrors.combustibleId = 'Selecciona el tipo de combustible asociado.';
      }
      if (!info) {
        nextErrors.informacionCuenta = 'Describe la información o alcance de la cuenta.';
      }
      if (form.saldoCorrespondiente === '' || Number.isNaN(saldo) || saldo < 0) {
        nextErrors.saldoCorrespondiente = 'El saldo debe ser un monto mayor o igual a 0.';
      }

      if (Object.keys(nextErrors).length > 0) {
        setErrors(nextErrors);
        return null;
      }

      return {
        identificacionCuenta: codigo,
        combustibleId: form.combustibleId,
        informacionCuenta: info,
        saldoCorrespondiente: Number(saldo.toFixed(2)),
        estado: form.estado as CuentaFincimexEstado,
        observaciones: (form.observaciones ?? '').trim(),
      };
    }

    if (section === 'vehiculos') {
      const matricula = (form.matricula ?? '').trim().toUpperCase();
      const marca = (form.marca ?? '').trim();
      const modelo = (form.modelo ?? '').trim();
      const tanque = form.capacidadTanque === '' ? 0 : Number(form.capacidadTanque);
      const km = Number(form.indiceConsumoKm || 0);
      const hrs = Number(form.indiceConsumoHoras || 0);

      if (!matricula) {
        nextErrors.matricula = 'La matrícula del vehículo es obligatoria.';
      } else if (
        catalogs.vehiculos.some((v) => v.id !== editingId && v.matricula.toUpperCase() === matricula)
      ) {
        nextErrors.matricula = 'Ya existe un vehículo registrado con esa matrícula.';
      }
      if (!form.tipoVehiculo) nextErrors.tipoVehiculo = 'Selecciona el tipo de vehículo.';
      if (form.capacidadTanque !== '' && (Number.isNaN(tanque) || tanque < 0)) {
        nextErrors.capacidadTanque = 'La capacidad del tanque no puede ser negativa.';
      }
      if (Number.isNaN(km) || km < 0) {
        nextErrors.indiceConsumoKm = 'El índice km/L no puede ser negativo.';
      }
      if (Number.isNaN(hrs) || hrs < 0) {
        nextErrors.indiceConsumoHoras = 'El índice L/h no puede ser negativo.';
      }

      if (Object.keys(nextErrors).length > 0) {
        setErrors(nextErrors);
        return null;
      }

      return {
        matricula,
        marca,
        modelo,
        tipoVehiculo: form.tipoVehiculo,
        area: (form.area ?? '').trim(),
        choferId: form.choferId || null,
        capacidadTanque: Number((Number.isNaN(tanque) ? 0 : tanque).toFixed(1)),
        indiceConsumoKm: Number(km.toFixed(2)),
        indiceConsumoHoras: Number(hrs.toFixed(2)),
        estado: form.estado as VehiculoEstado,
      };
    }

    if (section === 'choferes') {
      const nombre = (form.nombreApellidos ?? '').trim();
      const ci = (form.carneIdentidad ?? '').trim();
      const licencia = (form.numeroLicencia ?? '').trim();
      const telefono = (form.telefono ?? '').trim();

      if (!nombre || nombre.length < 3) {
        nextErrors.nombreApellidos = 'Ingresa el nombre y apellidos completos del chofer.';
      }
      if (ci && catalogs.choferes.some((c) => c.id !== editingId && c.carneIdentidad === ci)) {
        nextErrors.carneIdentidad = 'Ya existe un chofer registrado con ese carné de identidad.';
      }
      if (
        licencia &&
        catalogs.choferes.some(
          (c) => c.id !== editingId && c.numeroLicencia.toLowerCase() === licencia.toLowerCase()
        )
      ) {
        nextErrors.numeroLicencia = 'Ese número de licencia ya está registrado.';
      }

      const fechaInicio = (form.fechaInicio ?? '').trim();
      const fechaBaja = (form.fechaBaja ?? '').trim();
      if (fechaInicio && fechaBaja && fechaBaja < fechaInicio) {
        nextErrors.fechaBaja = 'La fecha de baja no puede ser anterior a la fecha de inicio.';
      }

      if (Object.keys(nextErrors).length > 0) {
        setErrors(nextErrors);
        return null;
      }

      return {
        nombreApellidos: nombre,
        carneIdentidad: ci,
        numeroLicencia: licencia,
        telefono,
        observaciones: (form.observaciones ?? '').trim(),
        fechaInicio,
        fechaBaja,
      };
    }

    if (section === 'servicios_electricos') {
      const municipio = (form.municipio ?? '').trim();
      const ruta = (form.ruta ?? '').trim().toUpperCase();
      const folio = (form.folio ?? '').trim();
      const codigoCliente = (form.codigoCliente ?? '').trim();
      const nombreServicio = (form.nombreServicio ?? '').trim();
      const demanda = Number(form.demandaContratada);
      const metro = (form.numeroMetroActivo ?? '').trim().toUpperCase();

      if (!municipio) nextErrors.municipio = 'El municipio es obligatorio.';
      if (!ruta) nextErrors.ruta = 'La ruta es obligatoria.';
      if (!folio) {
        nextErrors.folio = 'El folio es obligatorio.';
      } else if (
        catalogs.servicios_electricos.some(
          (s) => s.id !== editingId && s.ruta.toUpperCase() === ruta && s.folio === folio
        )
      ) {
        nextErrors.folio = 'Ya existe un servicio con la misma ruta y folio.';
      }
      if (!codigoCliente) nextErrors.codigoCliente = 'El código del cliente es obligatorio.';
      if (!nombreServicio) nextErrors.nombreServicio = 'El nombre del servicio es obligatorio.';
      if (form.demandaContratada === '' || Number.isNaN(demanda) || demanda < 0) {
        nextErrors.demandaContratada = 'La demanda contratada debe ser mayor o igual a 0 kW.';
      }
      if (
        metro &&
        catalogs.servicios_electricos.some(
          (s) => s.id !== editingId && s.numeroMetroActivo.toUpperCase() === metro
        )
      ) {
        nextErrors.numeroMetroActivo = 'Ese número de metro ya está asignado a otro servicio.';
      }

      if (Object.keys(nextErrors).length > 0) {
        setErrors(nextErrors);
        return null;
      }

      return {
        municipio,
        ruta,
        folio,
        codigoCliente,
        tipoConsumidor: form.tipoConsumidor as TipoConsumidorElectrico,
        nombreServicio,
        tarifa: form.tarifa as TarifaElectrica,
        demandaContratada: Number(demanda.toFixed(2)),
        numeroMetroActivo: metro,
        estadoMetro: (form.estadoMetro as ServicioElectricoEstadoMetro) || 'operativo',
        actividad: (form.actividad ?? '').trim(),
        observaciones: (form.observaciones ?? '').trim(),
      };
    }

    if (section === 'combustible') {
      const nombre = (form.nombre ?? '').trim();
      const precio = Number(form.precioPorLitro);
      const fecha = form.fechaVigencia;

      if (!nombre) {
        nextErrors.nombre = 'El nombre del combustible es obligatorio.';
      } else if (
        catalogs.combustible.some(
          (c) => c.id !== editingId && c.nombre.toLowerCase() === nombre.toLowerCase()
        )
      ) {
        nextErrors.nombre = 'Ya existe un combustible registrado con ese nombre.';
      }
      if (!form.precioPorLitro || Number.isNaN(precio) || precio <= 0) {
        nextErrors.precioPorLitro = 'El precio por litro debe ser mayor que 0.';
      }
      if (!fecha) {
        nextErrors.fechaVigencia = 'La fecha de vigencia es obligatoria.';
      }

      if (mode === 'edit' && initialRecord) {
        const prev = initialRecord as CombustibleRecord;
        const priceChanged = Number(precio.toFixed(2)) !== Number(prev.precioPorLitro.toFixed(2));
        if (priceChanged && fecha < prev.fechaVigencia) {
          nextErrors.fechaVigencia = `La nueva fecha de vigencia debe ser igual o posterior a ${prev.fechaVigencia}.`;
        }
      }

      if (Object.keys(nextErrors).length > 0) {
        setErrors(nextErrors);
        return null;
      }

      return {
        nombre,
        precioPorLitro: Number(precio.toFixed(2)),
        fechaVigencia: fecha,
        estado: form.estado as CombustibleEstado,
        observaciones: (form.observaciones ?? '').trim(),
      };
    }

    if (section === 'areas') {
      const nombre = (form.nombre ?? '').trim();
      if (!nombre) {
        nextErrors.nombre = 'El nombre del área es obligatorio.';
      } else if (
        catalogs.areas.some(
          (a) => a.id !== editingId && a.nombre.trim().toLowerCase() === nombre.toLowerCase()
        )
      ) {
        nextErrors.nombre = 'Ya existe un área registrada con ese nombre.';
      }

      if (Object.keys(nextErrors).length > 0) {
        setErrors(nextErrors);
        return null;
      }

      return {
        nombre,
      };
    }

    // Actividades
    const codigo = (form.codigo ?? '').trim().toUpperCase();
    const nombre = (form.nombre ?? '').trim();
    if (!codigo) {
      nextErrors.codigo = 'El código de actividad es obligatorio.';
    } else if (
      catalogs.actividades.some((a) => a.id !== editingId && a.codigo.toUpperCase() === codigo)
    ) {
      nextErrors.codigo = 'Ya existe una actividad con ese código.';
    }
    if (!nombre) {
      nextErrors.nombre = 'El nombre de la actividad es obligatorio.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return null;
    }

    return {
      codigo,
      nombre,
      descripcion: (form.descripcion ?? '').trim(),
      estado: form.estado as ActividadEstado,
    };
  };

  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const payload = validateAndBuildPayload();
    if (!payload) return;
    setSubmitting(true);
    try {
      await onSubmit(payload);
    } finally {
      setSubmitting(false);
    }
  };

  const editingFuel =
    section === 'combustible' && mode === 'edit' ? (initialRecord as CombustibleRecord | null) : null;
  const fuelPriceWillArchive =
    editingFuel !== null &&
    form.precioPorLitro !== '' &&
    !Number.isNaN(Number(form.precioPorLitro)) &&
    Number(Number(form.precioPorLitro).toFixed(2)) !== Number(editingFuel.precioPorLitro.toFixed(2));

  const titlePrefix = mode === 'create' ? 'Registrar' : 'Editar';

  return (
    <Modal
      open={open}
      title={`${titlePrefix} ${SECTION_TITLES[section]}`}
      subtitle={
        mode === 'create'
          ? 'Completa los campos obligatorios para guardar el registro en Firebase Firestore.'
          : 'Actualiza la información del registro. Las relaciones se mantienen sincronizadas por identificador.'
      }
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="generales-catalog-form"
            disabled={submitting}
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685] disabled:opacity-60"
          >
            {submitting
              ? 'Guardando...'
              : mode === 'create'
                ? 'Guardar registro'
                : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <form id="generales-catalog-form" onSubmit={handleSubmit} className="space-y-5" noValidate>
        {section === 'tarjetas' && (
          <>
            <FieldGroup title="Identificación y relaciones">
              <FieldWrapper
                htmlFor="tar-numero"
                label="Número de tarjeta"
                required
                error={errors.numeroTarjeta}
                hint="Código único de la tarjeta magnética FINCIMEX."
              >
                <input
                  id="tar-numero"
                  type="text"
                  value={form.numeroTarjeta ?? ''}
                  onChange={(e) => setField('numeroTarjeta', e.target.value)}
                  placeholder="Ej. 700488120411"
                  className={`${inputClass(!!errors.numeroTarjeta)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="tar-combustible"
                label="Tipo de combustible"
                required
                error={errors.combustibleId}
                hint="Seleccionado desde el catálogo Combustibles."
              >
                <select
                  id="tar-combustible"
                  value={form.combustibleId ?? ''}
                  onChange={(e) => setField('combustibleId', e.target.value)}
                  className={inputClass(!!errors.combustibleId)}
                >
                  <option value="">Selecciona un combustible...</option>
                  {catalogs.combustible.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({formatMoney(c.precioPorLitro)}/L · {c.estado})
                    </option>
                  ))}
                </select>
              </FieldWrapper>

              <FieldWrapper
                htmlFor="tar-vehiculo"
                label="Vehículo asociado"
                hint="Relacionado con el catálogo Vehículos (opcional)."
                fullWidth
              >
                <select
                  id="tar-vehiculo"
                  value={form.vehiculoId ?? ''}
                  onChange={(e) => setField('vehiculoId', e.target.value)}
                  className={inputClass(false)}
                >
                  <option value="">Sin vehículo asociado</option>
                  {catalogs.vehiculos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.matricula} · {v.marca} {v.modelo} ({v.estado})
                    </option>
                  ))}
                </select>
              </FieldWrapper>
            </FieldGroup>

            <FieldGroup title="Vigencia, estado y saldo">
              <FieldWrapper htmlFor="tar-estado" label="Estado de la tarjeta" required>
                <select
                  id="tar-estado"
                  value={form.estado ?? 'Activa'}
                  onChange={(e) => setField('estado', e.target.value)}
                  className={inputClass(false)}
                >
                  <option value="Activa">Activa</option>
                  <option value="Reserva">Reserva</option>
                  <option value="Inactiva">Inactiva</option>
                  <option value="Vencida">Vencida</option>
                  <option value="Bloqueada">Bloqueada</option>
                </select>
              </FieldWrapper>

              <FieldWrapper
                htmlFor="tar-vencimiento"
                label="Fecha de vencimiento"
                error={errors.fechaVencimiento}
                hint="Opcional."
              >
                <input
                  id="tar-vencimiento"
                  type="date"
                  value={form.fechaVencimiento ?? ''}
                  onChange={(e) => setField('fechaVencimiento', e.target.value)}
                  className={`${inputClass(!!errors.fechaVencimiento)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="tar-saldo"
                label="Saldo inicial ($)"
                error={errors.saldoInicial}
                hint="Opcional (por defecto 0.00)."
              >
                <input
                  id="tar-saldo"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.saldoInicial ?? ''}
                  onChange={(e) => setField('saldoInicial', e.target.value)}
                  placeholder="0.00"
                  className={`${inputClass(!!errors.saldoInicial)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper htmlFor="tar-obs" label="Observaciones" fullWidth>
                <textarea
                  id="tar-obs"
                  rows={2}
                  value={form.observaciones ?? ''}
                  onChange={(e) => setField('observaciones', e.target.value)}
                  placeholder="Notas operativas, custodia o destino de uso..."
                  className={inputClass(false)}
                />
              </FieldWrapper>
            </FieldGroup>
          </>
        )}

        {section === 'fincimex' && (
          <>
            <FieldGroup title="Datos de la cuenta">
              <FieldWrapper
                htmlFor="fin-id"
                label="Identificación de la cuenta"
                required
                error={errors.identificacionCuenta}
              >
                <input
                  id="fin-id"
                  type="text"
                  value={form.identificacionCuenta ?? ''}
                  onChange={(e) => setField('identificacionCuenta', e.target.value)}
                  placeholder="Ej. FIN-EAAAM-004"
                  className={`${inputClass(!!errors.identificacionCuenta)} font-mono uppercase`}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="fin-combustible"
                label="Tipo de combustible"
                required
                error={errors.combustibleId}
              >
                <select
                  id="fin-combustible"
                  value={form.combustibleId ?? ''}
                  onChange={(e) => setField('combustibleId', e.target.value)}
                  className={inputClass(!!errors.combustibleId)}
                >
                  <option value="">Selecciona un combustible...</option>
                  {catalogs.combustible.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.estado})
                    </option>
                  ))}
                </select>
              </FieldWrapper>

              <FieldWrapper
                htmlFor="fin-info"
                label="Información de la cuenta"
                required
                error={errors.informacionCuenta}
                fullWidth
              >
                <input
                  id="fin-info"
                  type="text"
                  value={form.informacionCuenta ?? ''}
                  onChange={(e) => setField('informacionCuenta', e.target.value)}
                  placeholder="Ej. Subcuenta Diésel · Estaciones de bombeo y flota pesada"
                  className={inputClass(!!errors.informacionCuenta)}
                />
              </FieldWrapper>
            </FieldGroup>

            <FieldGroup title="Saldo y estado">
              <FieldWrapper
                htmlFor="fin-saldo"
                label="Saldo correspondiente ($)"
                required
                error={errors.saldoCorrespondiente}
              >
                <input
                  id="fin-saldo"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.saldoCorrespondiente ?? ''}
                  onChange={(e) => setField('saldoCorrespondiente', e.target.value)}
                  placeholder="0.00"
                  className={`${inputClass(!!errors.saldoCorrespondiente)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper htmlFor="fin-estado" label="Estado" required>
                <select
                  id="fin-estado"
                  value={form.estado ?? 'Activa'}
                  onChange={(e) => setField('estado', e.target.value)}
                  className={inputClass(false)}
                >
                  <option value="Activa">Activa</option>
                  <option value="Inactiva">Inactiva</option>
                  <option value="Suspendida">Suspendida</option>
                </select>
              </FieldWrapper>

              <FieldWrapper htmlFor="fin-obs" label="Observaciones" fullWidth>
                <textarea
                  id="fin-obs"
                  rows={2}
                  value={form.observaciones ?? ''}
                  onChange={(e) => setField('observaciones', e.target.value)}
                  placeholder="Detalle de conciliación bancaria o restricciones..."
                  className={inputClass(false)}
                />
              </FieldWrapper>
            </FieldGroup>
          </>
        )}

        {section === 'vehiculos' && (
          <>
            <FieldGroup title="Identificación del vehículo">
              <FieldWrapper
                htmlFor="veh-matricula"
                label="Matrícula"
                required
                error={errors.matricula}
              >
                <input
                  id="veh-matricula"
                  type="text"
                  value={form.matricula ?? ''}
                  onChange={(e) => setField('matricula', e.target.value)}
                  placeholder="Ej. B-204118"
                  className={`${inputClass(!!errors.matricula)} font-mono uppercase`}
                />
              </FieldWrapper>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="veh-tipo" className="block text-xs font-medium text-slate-700">
                    Tipo de vehículo <span className="ml-0.5 text-red-600">*</span>
                  </label>
                  {(onAddTipoVehiculo || onDeleteTipoVehiculo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setManageTypesOpen((prev) => !prev);
                        setTypeActionError(null);
                      }}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[#0B5CAD] hover:bg-slate-100"
                    >
                      <Settings2 className="h-3 w-3" aria-hidden="true" />
                      {manageTypesOpen ? 'Cerrar gestión' : 'Gestionar tipos'}
                    </button>
                  )}
                </div>
                <select
                  id="veh-tipo"
                  value={form.tipoVehiculo ?? vehicleTypeOptions[0]?.nombre ?? DEFAULT_VEHICLE_TYPES[0]}
                  onChange={(e) => setField('tipoVehiculo', e.target.value)}
                  className={inputClass(!!errors.tipoVehiculo)}
                >
                  {(() => {
                    const current = (form.tipoVehiculo ?? '').trim();
                    const hasCurrent =
                      !current ||
                      vehicleTypeOptions.some(
                        (t) => t.nombre.toLowerCase() === current.toLowerCase()
                      );
                    return (
                      <>
                        {!hasCurrent && (
                          <option value={current}>{current} (actual)</option>
                        )}
                        {vehicleTypeOptions.map((item) => (
                          <option key={item.id} value={item.nombre}>
                            {item.nombre}
                          </option>
                        ))}
                      </>
                    );
                  })()}
                </select>
                {errors.tipoVehiculo && (
                  <p className="text-[11px] font-medium text-red-600">{errors.tipoVehiculo}</p>
                )}
              </div>

              {manageTypesOpen && (
                <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold text-slate-800">
                      Tipos de vehículo disponibles ({vehicleTypeOptions.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => setManageTypesOpen(false)}
                      className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                      aria-label="Cerrar panel de tipos"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {onAddTipoVehiculo && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newTypeName}
                        onChange={(e) => {
                          setNewTypeName(e.target.value);
                          setTypeActionError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddVehicleType();
                          }
                        }}
                        placeholder="Ej. Camión grúa / Grúa telescópica"
                        maxLength={80}
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={typeBusy || !newTypeName.trim()}
                        onClick={() => void handleAddVehicleType()}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0B5CAD] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#084685] disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Agregar
                      </button>
                    </div>
                  )}

                  {typeActionError && (
                    <p className="text-[11px] font-medium text-red-600">{typeActionError}</p>
                  )}

                  <ul className="max-h-40 overflow-y-auto divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-white">
                    {vehicleTypeOptions.map((item) => {
                      const usageCount = catalogs.vehiculos.filter(
                        (v) => v.tipoVehiculo.trim().toLowerCase() === item.nombre.trim().toLowerCase()
                      ).length;
                      return (
                        <li
                          key={item.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-medium text-slate-800">{item.nombre}</span>
                            {usageCount > 0 && (
                              <span className="ml-2 text-[11px] text-slate-500">
                                ({usageCount} {usageCount === 1 ? 'vehículo' : 'vehículos'})
                              </span>
                            )}
                          </div>
                          {onDeleteTipoVehiculo && (
                            <button
                              type="button"
                              disabled={typeBusy || vehicleTypeOptions.length <= 1}
                              onClick={() => void handleDeleteVehicleType(item.id, item.nombre, usageCount)}
                              title={
                                vehicleTypeOptions.length <= 1
                                  ? 'Debe existir al menos un tipo de vehículo'
                                  : usageCount > 0
                                    ? 'Eliminar tipo (los vehículos existentes conservarán su texto actual)'
                                    : 'Eliminar tipo'
                              }
                              className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <p className="text-[11px] text-slate-500">
                    Si eliminas un tipo ya usado, los vehículos existentes conservarán su etiqueta hasta que los edites.
                  </p>
                </div>
              )}

              <FieldWrapper htmlFor="veh-marca" label="Marca" error={errors.marca}>
                <input
                  id="veh-marca"
                  type="text"
                  value={form.marca ?? ''}
                  onChange={(e) => setField('marca', e.target.value)}
                  placeholder="Ej. MAZ / Hyundai / Geely"
                  className={inputClass(!!errors.marca)}
                />
              </FieldWrapper>

              <FieldWrapper htmlFor="veh-modelo" label="Modelo" error={errors.modelo}>
                <input
                  id="veh-modelo"
                  type="text"
                  value={form.modelo ?? ''}
                  onChange={(e) => setField('modelo', e.target.value)}
                  placeholder="Ej. 5337 Cisterna"
                  className={inputClass(!!errors.modelo)}
                />
              </FieldWrapper>
            </FieldGroup>

            <FieldGroup title="Asignación operativa">
              <FieldWrapper
                htmlFor="veh-area"
                label="Área a la que pertenece"
                error={errors.area}
                hint={
                  catalogs.areas.length > 0
                    ? 'Definidas en el catálogo Generales · Áreas.'
                    : 'Crea tus áreas en Generales · Áreas para seleccionarlas aquí.'
                }
              >
                <select
                  id="veh-area"
                  value={form.area ?? ''}
                  onChange={(e) => setField('area', e.target.value)}
                  className={inputClass(!!errors.area)}
                >
                  <option value="">Sin especificar</option>
                  {(() => {
                    const definedNames = catalogs.areas
                      .map((a) => a.nombre.trim())
                      .filter(Boolean)
                      .sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base', numeric: true }));
                    const current = (form.area ?? '').trim();
                    const options =
                      current && !definedNames.some((n) => n.toLowerCase() === current.toLowerCase())
                        ? [current, ...definedNames]
                        : definedNames;
                    return options.map((areaName) => (
                      <option key={areaName} value={areaName}>
                        {areaName}
                      </option>
                    ));
                  })()}
                </select>
              </FieldWrapper>

              <FieldWrapper
                htmlFor="veh-chofer"
                label="Chofer asociado"
                hint="Selecciona un chofer del catálogo o 'Caja' si queda bajo responsabilidad de la cajera."
              >
                <select
                  id="veh-chofer"
                  value={form.choferId ?? ''}
                  onChange={(e) => setField('choferId', e.target.value)}
                  className={inputClass(false)}
                >
                  <option value="">Sin chofer asignado</option>
                  <option value={CHOFER_CAJA_ID}>{CHOFER_CAJA_LABEL}</option>
                  {catalogs.choferes.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.nombreApellidos}
                      {ch.carneIdentidad ? ` · CI ${ch.carneIdentidad}` : ''}
                      {isChoferDeBaja(ch) ? ` (Baja ${ch.fechaBaja})` : ''}
                    </option>
                  ))}
                </select>
              </FieldWrapper>

              <FieldWrapper htmlFor="veh-estado" label="Estado del vehículo" required fullWidth>
                <select
                  id="veh-estado"
                  value={form.estado ?? 'Activo'}
                  onChange={(e) => setField('estado', e.target.value)}
                  className={inputClass(false)}
                >
                  <option value="Activo">Activo</option>
                  <option value="En mantenimiento">En mantenimiento</option>
                  <option value="Paralizado">Paralizado</option>
                  <option value="En proceso de traslado o baja">En proceso de traslado o baja</option>
                </select>
              </FieldWrapper>
            </FieldGroup>

            <FieldGroup title="Capacidad e índices de consumo">
              <FieldWrapper
                htmlFor="veh-tanque"
                label="Capacidad del tanque (L)"
                error={errors.capacidadTanque}
              >
                <input
                  id="veh-tanque"
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.capacidadTanque ?? ''}
                  onChange={(e) => setField('capacidadTanque', e.target.value)}
                  placeholder="Ej. 210"
                  className={`${inputClass(!!errors.capacidadTanque)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="veh-km"
                label="Índice de consumo (km/L)"
                error={errors.indiceConsumoKm}
              >
                <input
                  id="veh-km"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.indiceConsumoKm ?? '0'}
                  onChange={(e) => setField('indiceConsumoKm', e.target.value)}
                  placeholder="Ej. 3.40"
                  className={`${inputClass(!!errors.indiceConsumoKm)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="veh-hrs"
                label="Índice de consumo estacionario (L/h)"
                error={errors.indiceConsumoHoras}
                hint="Opcional para equipos sin bombeo o toma de fuerza."
              >
                <input
                  id="veh-hrs"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.indiceConsumoHoras ?? '0'}
                  onChange={(e) => setField('indiceConsumoHoras', e.target.value)}
                  placeholder="Ej. 4.20"
                  className={`${inputClass(!!errors.indiceConsumoHoras)} font-mono`}
                />
              </FieldWrapper>
            </FieldGroup>
          </>
        )}

        {section === 'choferes' && (
          <>
            <FieldGroup title="Datos personales e identificación">
              <FieldWrapper
                htmlFor="chof-nombre"
                label="Nombre y apellidos"
                required
                error={errors.nombreApellidos}
                fullWidth
              >
                <input
                  id="chof-nombre"
                  type="text"
                  value={form.nombreApellidos ?? ''}
                  onChange={(e) => setField('nombreApellidos', e.target.value)}
                  placeholder="Nombre completo del conductor"
                  className={inputClass(!!errors.nombreApellidos)}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="chof-ci"
                label="Carné de identidad"
                error={errors.carneIdentidad}
                hint="Opcional (11 dígitos sin guiones)."
              >
                <input
                  id="chof-ci"
                  type="text"
                  maxLength={11}
                  value={form.carneIdentidad ?? ''}
                  onChange={(e) => setField('carneIdentidad', e.target.value.replace(/\D/g, ''))}
                  placeholder="Ej. 82041512345"
                  className={`${inputClass(!!errors.carneIdentidad)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="chof-licencia"
                label="Número de licencia"
                error={errors.numeroLicencia}
                hint="Opcional."
              >
                <input
                  id="chof-licencia"
                  type="text"
                  value={form.numeroLicencia ?? ''}
                  onChange={(e) => setField('numeroLicencia', e.target.value)}
                  placeholder="Ej. LC-408912 (Cat. C/D)"
                  className={`${inputClass(!!errors.numeroLicencia)} font-mono`}
                />
              </FieldWrapper>
            </FieldGroup>

            <FieldGroup title="Fechas laborales e historial">
              <FieldWrapper
                htmlFor="chof-fecha-inicio"
                label="Fecha de inicio"
                error={errors.fechaInicio}
                hint="Opcional. Fecha de alta del chofer."
              >
                <input
                  id="chof-fecha-inicio"
                  type="date"
                  value={form.fechaInicio ?? ''}
                  onChange={(e) => setField('fechaInicio', e.target.value)}
                  className={`${inputClass(!!errors.fechaInicio)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="chof-fecha-baja"
                label="Fecha de baja"
                error={errors.fechaBaja}
                hint="Opcional. Al registrarla, sus vehículos quedarán pendientes de reasignación."
              >
                <input
                  id="chof-fecha-baja"
                  type="date"
                  value={form.fechaBaja ?? ''}
                  onChange={(e) => setField('fechaBaja', e.target.value)}
                  className={`${inputClass(!!errors.fechaBaja)} font-mono`}
                />
              </FieldWrapper>
            </FieldGroup>

            <FieldGroup title="Contacto y observaciones">
              <FieldWrapper
                htmlFor="chof-tel"
                label="Teléfono"
                error={errors.telefono}
                hint="Opcional."
                fullWidth
              >
                <input
                  id="chof-tel"
                  type="text"
                  value={form.telefono ?? ''}
                  onChange={(e) => setField('telefono', e.target.value)}
                  placeholder="Ej. +53 5248-1904"
                  className={`${inputClass(!!errors.telefono)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper htmlFor="chof-obs" label="Observaciones" fullWidth>
                <textarea
                  id="chof-obs"
                  rows={2}
                  value={form.observaciones ?? ''}
                  onChange={(e) => setField('observaciones', e.target.value)}
                  placeholder="Categorías autorizadas, turnos o notas relevantes..."
                  className={inputClass(false)}
                />
              </FieldWrapper>
            </FieldGroup>
          </>
        )}

        {section === 'servicios_electricos' && (
          <>
            <FieldGroup title="Ubicación e identificación del servicio">
              <FieldWrapper
                htmlFor="elec-municipio"
                label="Municipio"
                required
                error={errors.municipio}
              >
                <input
                  id="elec-municipio"
                  type="text"
                  value={form.municipio ?? ''}
                  onChange={(e) => setField('municipio', e.target.value)}
                  placeholder="Escriba el municipio"
                  className={inputClass(!!errors.municipio)}
                />
              </FieldWrapper>

              <FieldWrapper htmlFor="elec-ruta" label="Ruta" required error={errors.ruta}>
                <input
                  id="elec-ruta"
                  type="text"
                  value={form.ruta ?? ''}
                  onChange={(e) => setField('ruta', e.target.value)}
                  placeholder="Ej. R-04"
                  className={`${inputClass(!!errors.ruta)} font-mono uppercase`}
                />
              </FieldWrapper>

              <FieldWrapper htmlFor="elec-folio" label="Folio" required error={errors.folio}>
                <input
                  id="elec-folio"
                  type="text"
                  value={form.folio ?? ''}
                  onChange={(e) => setField('folio', e.target.value)}
                  placeholder="Ej. 40182"
                  className={`${inputClass(!!errors.folio)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="elec-codigo-cliente"
                label="Código del Cliente"
                required
                error={errors.codigoCliente}
              >
                <input
                  id="elec-codigo-cliente"
                  type="text"
                  value={form.codigoCliente ?? ''}
                  onChange={(e) => setField('codigoCliente', e.target.value)}
                  placeholder="Ej. 102485"
                  className={`${inputClass(!!errors.codigoCliente)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="elec-metro"
                label="Número de metro activo"
                error={errors.numeroMetroActivo}
              >
                <input
                  id="elec-metro"
                  type="text"
                  value={form.numeroMetroActivo ?? ''}
                  onChange={(e) => setField('numeroMetroActivo', e.target.value)}
                  placeholder="Ej. MT-884120 (opcional)"
                  className={`${inputClass(!!errors.numeroMetroActivo)} font-mono uppercase`}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="elec-nombre"
                label="Nombre del servicio"
                required
                error={errors.nombreServicio}
                fullWidth
              >
                <input
                  id="elec-nombre"
                  type="text"
                  value={form.nombreServicio ?? ''}
                  onChange={(e) => setField('nombreServicio', e.target.value)}
                  placeholder="Ej. Estación de Bombeo Central La Boca"
                  className={inputClass(!!errors.nombreServicio)}
                />
              </FieldWrapper>
            </FieldGroup>

            <FieldGroup title="Parámetros tarifarios y demanda">
              <FieldWrapper htmlFor="elec-consumidor" label="Tipo de consumidor" required>
                <select
                  id="elec-consumidor"
                  value={form.tipoConsumidor ?? 'MAYOR'}
                  onChange={(e) => setField('tipoConsumidor', e.target.value)}
                  className={inputClass(false)}
                >
                  <option value="MAYOR">MAYOR</option>
                  <option value="MENOR">MENOR</option>
                </select>
              </FieldWrapper>

              <FieldWrapper htmlFor="elec-tarifa" label="Tarifa" required>
                <select
                  id="elec-tarifa"
                  value={form.tarifa ?? 'M1A'}
                  onChange={(e) => setField('tarifa', e.target.value)}
                  className={inputClass(false)}
                >
                  <option value="M1A">M1A</option>
                  <option value="M1C">M1C</option>
                  <option value="B1">B1</option>
                  <option value="B2">B2</option>
                </select>
              </FieldWrapper>

              <FieldWrapper
                htmlFor="elec-demanda"
                label="Demanda contratada (kW)"
                required
                error={errors.demandaContratada}
              >
                <input
                  id="elec-demanda"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.demandaContratada ?? ''}
                  onChange={(e) => setField('demandaContratada', e.target.value)}
                  placeholder="Ej. 240.00"
                  className={`${inputClass(!!errors.demandaContratada)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper htmlFor="elec-estado-metro" label="Estado del metro" required>
                <select
                  id="elec-estado-metro"
                  value={form.estadoMetro ?? 'operativo'}
                  onChange={(e) => setField('estadoMetro', e.target.value)}
                  className={inputClass(false)}
                >
                  {SERVICIO_ELECTRICO_ESTADOS_METRO.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </FieldWrapper>

              <FieldWrapper htmlFor="elec-actividad" label="Actividad" fullWidth>
                <select
                  id="elec-actividad"
                  value={form.actividad ?? ''}
                  onChange={(e) => setField('actividad', e.target.value)}
                  className={inputClass(false)}
                >
                  <option value="">Seleccione la actividad correspondiente</option>
                  {SERVICIO_ELECTRICO_ACTIVIDADES.map((actividad) => (
                    <option key={actividad} value={actividad}>
                      {actividad}
                    </option>
                  ))}
                </select>
              </FieldWrapper>

              <FieldWrapper htmlFor="elec-obs" label="Observaciones" fullWidth>
                <textarea
                  id="elec-obs"
                  rows={2}
                  value={form.observaciones ?? ''}
                  onChange={(e) => setField('observaciones', e.target.value)}
                  placeholder="Horario crítico, particularidades de acometida..."
                  className={inputClass(false)}
                />
              </FieldWrapper>
            </FieldGroup>
          </>
        )}

        {section === 'combustible' && (
          <>
            <FieldGroup title="Definición del combustible">
              <FieldWrapper
                htmlFor="comb-nombre"
                label="Nombre del combustible"
                required
                error={errors.nombre}
              >
                <input
                  id="comb-nombre"
                  type="text"
                  value={form.nombre ?? ''}
                  onChange={(e) => setField('nombre', e.target.value)}
                  placeholder="Ej. Diésel / Gasolina Regular (B-90)"
                  className={inputClass(!!errors.nombre)}
                />
              </FieldWrapper>

              <FieldWrapper htmlFor="comb-estado" label="Estado" required>
                <select
                  id="comb-estado"
                  value={form.estado ?? 'Vigente'}
                  onChange={(e) => setField('estado', e.target.value)}
                  className={inputClass(false)}
                >
                  <option value="Vigente">Vigente</option>
                  <option value="Inactivo">Inactivo</option>
                </select>
              </FieldWrapper>
            </FieldGroup>

            <FieldGroup title="Tarifa vigente y control histórico">
              <FieldWrapper
                htmlFor="comb-precio"
                label="Precio por litro ($)"
                required
                error={errors.precioPorLitro}
              >
                <input
                  id="comb-precio"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={form.precioPorLitro ?? ''}
                  onChange={(e) => setField('precioPorLitro', e.target.value)}
                  placeholder="Ej. 31.20"
                  className={`${inputClass(!!errors.precioPorLitro)} font-mono`}
                />
              </FieldWrapper>

              <FieldWrapper
                htmlFor="comb-vigencia"
                label="Fecha de vigencia del precio"
                required
                error={errors.fechaVigencia}
              >
                <input
                  id="comb-vigencia"
                  type="date"
                  value={form.fechaVigencia ?? ''}
                  onChange={(e) => setField('fechaVigencia', e.target.value)}
                  className={`${inputClass(!!errors.fechaVigencia)} font-mono`}
                />
              </FieldWrapper>

              {fuelPriceWillArchive && editingFuel && (
                <div className="sm:col-span-2 flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-900">
                  <History className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
                  <p className="leading-relaxed">
                    El precio anterior de{' '}
                    <span className="font-mono font-semibold">
                      {formatMoney(editingFuel.precioPorLitro)}/L
                    </span>{' '}
                    (vigente desde{' '}
                    <span className="font-mono">{editingFuel.fechaVigencia}</span>) se conservará
                    automáticamente en el historial de precios.
                  </p>
                </div>
              )}

              <FieldWrapper htmlFor="comb-obs" label="Observaciones" fullWidth>
                <textarea
                  id="comb-obs"
                  rows={2}
                  value={form.observaciones ?? ''}
                  onChange={(e) => setField('observaciones', e.target.value)}
                  placeholder="Motivo de actualización tarifaria o alcance operativo..."
                  className={inputClass(false)}
                />
              </FieldWrapper>
            </FieldGroup>
          </>
        )}

        {section === 'areas' && (
          <FieldGroup title="Datos del área">
            <FieldWrapper
              htmlFor="area-nombre"
              label="Nombre del área"
              required
              error={errors.nombre}
              fullWidth
            >
              <input
                id="area-nombre"
                type="text"
                value={form.nombre ?? ''}
                onChange={(e) => setField('nombre', e.target.value)}
                placeholder="Ej. Taller / Transporte / Dirección..."
                className={inputClass(!!errors.nombre)}
              />
            </FieldWrapper>
          </FieldGroup>
        )}

        {section === 'actividades' && (
          <>
            <FieldGroup title="Identificación de la actividad">
              <FieldWrapper
                htmlFor="act-codigo"
                label="Código de actividad"
                required
                error={errors.codigo}
              >
                <input
                  id="act-codigo"
                  type="text"
                  value={form.codigo ?? ''}
                  onChange={(e) => setField('codigo', e.target.value)}
                  placeholder="Ej. ACT-05"
                  className={`${inputClass(!!errors.codigo)} font-mono uppercase`}
                />
              </FieldWrapper>

              <FieldWrapper htmlFor="act-estado" label="Estado" required>
                <select
                  id="act-estado"
                  value={form.estado ?? 'Activa'}
                  onChange={(e) => setField('estado', e.target.value)}
                  className={inputClass(false)}
                >
                  <option value="Activa">Activa</option>
                  <option value="Inactiva">Inactiva</option>
                </select>
              </FieldWrapper>

              <FieldWrapper
                htmlFor="act-nombre"
                label="Nombre de la actividad"
                required
                error={errors.nombre}
                fullWidth
              >
                <input
                  id="act-nombre"
                  type="text"
                  value={form.nombre ?? ''}
                  onChange={(e) => setField('nombre', e.target.value)}
                  placeholder="Ej. Inspección técnica de estaciones de bombeo"
                  className={inputClass(!!errors.nombre)}
                />
              </FieldWrapper>

              <FieldWrapper htmlFor="act-desc" label="Descripción" fullWidth>
                <textarea
                  id="act-desc"
                  rows={3}
                  value={form.descripcion ?? ''}
                  onChange={(e) => setField('descripcion', e.target.value)}
                  placeholder="Detalle operativo de cuándo se utiliza esta actividad en Transporte..."
                  className={inputClass(false)}
                />
              </FieldWrapper>
            </FieldGroup>
          </>
        )}

        <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <span>
            Persistencia activa: el registro se validará y guardará directamente en Firebase Firestore.
          </span>
        </div>
      </form>
    </Modal>
  );
}
