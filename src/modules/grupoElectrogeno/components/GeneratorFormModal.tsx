import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { DEFAULT_REFERENCE_PARAMETERS } from '../../../data/grupoElectrogenoDefaults';
import type {
  CombustibleRecord,
  TarjetaCombustibleRecord,
  VehiculoRecord,
} from '../../../types/generales';
import type { GeneratorParameters, GeneratorRecord } from '../../../types/grupoElectrogeno';

interface GeneratorFormModalProps {
  open: boolean;
  editingGenerator: GeneratorRecord | null;
  existingGenerators: GeneratorRecord[];
  tarjetas: TarjetaCombustibleRecord[];
  combustibles: CombustibleRecord[];
  vehiculos: VehiculoRecord[];
  currentUserLabel: string;
  onClose: () => void;
  onSave: (generator: GeneratorRecord, isEdit: boolean, parameterChangeNote?: string) => void;
}

export function GeneratorFormModal({
  open,
  editingGenerator,
  existingGenerators,
  tarjetas,
  combustibles,
  vehiculos,
  currentUserLabel,
  onClose,
  onSave,
}: GeneratorFormModalProps) {
  const isEdit = Boolean(editingGenerator);

  const [provincia, setProvincia] = useState('Artemisa');
  const [municipio, setMunicipio] = useState('Mariel');
  const [organismo, setOrganismo] = useState('INRH');
  const [empresa, setEmpresa] = useState('Aguas Mariel');
  const [entidadObjetivo, setEntidadObjetivo] = useState('');
  const [marca, setMarca] = useState('');
  const [capacidadKva, setCapacidadKva] = useState('625');
  const [idgee, setIdgee] = useState('');
  const [estado, setEstado] = useState<GeneratorRecord['estado']>('Activo');
  const [tarjetaId, setTarjetaId] = useState<string>('');

  const [indiceSinCargaLh, setIndiceSinCargaLh] = useState('20');
  const [indiceConCargaLh, setIndiceConCargaLh] = useState('55');
  const [coeficienteEnergia, setCoeficienteEnergia] = useState('4.257');
  const [parametroCoberturaReserva1, setParametroCoberturaReserva1] = useState('230');
  const [parametroCoberturaReserva2, setParametroCoberturaReserva2] = useState('100');
  const [recordatorioOperativo, setRecordatorioOperativo] = useState(
    DEFAULT_REFERENCE_PARAMETERS.recordatorioOperativo
  );
  const [motivoCambio, setMotivoCambio] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setMotivoCambio('');

    if (editingGenerator) {
      setProvincia(editingGenerator.provincia);
      setMunicipio(editingGenerator.municipio);
      setOrganismo(editingGenerator.organismo);
      setEmpresa(editingGenerator.empresa);
      setEntidadObjetivo(editingGenerator.entidadObjetivo);
      setMarca(editingGenerator.marca);
      setCapacidadKva(String(editingGenerator.capacidadKva));
      setIdgee(editingGenerator.idgee);
      setEstado(editingGenerator.estado);
      setTarjetaId(editingGenerator.tarjetaId ?? '');

      setIndiceSinCargaLh(String(editingGenerator.parameters.indiceSinCargaLh));
      setIndiceConCargaLh(String(editingGenerator.parameters.indiceConCargaLh));
      setCoeficienteEnergia(String(editingGenerator.parameters.coeficienteEnergia));
      setParametroCoberturaReserva1(
        String(editingGenerator.parameters.parametroCoberturaReserva1)
      );
      setParametroCoberturaReserva2(
        String(editingGenerator.parameters.parametroCoberturaReserva2)
      );
      setRecordatorioOperativo(editingGenerator.parameters.recordatorioOperativo);
    } else {
      setProvincia('Artemisa');
      setMunicipio('Mariel');
      setOrganismo('INRH');
      setEmpresa('Aguas Mariel');
      setEntidadObjetivo('');
      setMarca('');
      setCapacidadKva('');
      setIdgee('');
      setEstado('Activo');
      setTarjetaId('');

      setIndiceSinCargaLh(String(DEFAULT_REFERENCE_PARAMETERS.indiceSinCargaLh));
      setIndiceConCargaLh(String(DEFAULT_REFERENCE_PARAMETERS.indiceConCargaLh));
      setCoeficienteEnergia(String(DEFAULT_REFERENCE_PARAMETERS.coeficienteEnergia));
      setParametroCoberturaReserva1(
        String(DEFAULT_REFERENCE_PARAMETERS.parametroCoberturaReserva1)
      );
      setParametroCoberturaReserva2(
        String(DEFAULT_REFERENCE_PARAMETERS.parametroCoberturaReserva2)
      );
      setRecordatorioOperativo(DEFAULT_REFERENCE_PARAMETERS.recordatorioOperativo);
    }
  }, [open, editingGenerator]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cap = Number(capacidadKva);
    const sinCarga = Number(indiceSinCargaLh);
    const conCarga = Number(indiceConCargaLh);
    const coef = Number(coeficienteEnergia);
    const res1 = Number(parametroCoberturaReserva1);
    const res2 = Number(parametroCoberturaReserva2);

    if (!idgee.trim() || !marca.trim() || !entidadObjetivo.trim()) {
      setError('IDGEE, Marca y Entidad u objetivo son campos obligatorios.');
      return;
    }

    const duplicateIdgee = existingGenerators.some(
      (g) =>
        g.idgee.trim().toLowerCase() === idgee.trim().toLowerCase() &&
        g.id !== editingGenerator?.id
    );
    if (duplicateIdgee) {
      setError(`Ya existe otro grupo electrógeno registrado con el identificador IDGEE "${idgee.trim()}".`);
      return;
    }

    if (!Number.isFinite(cap) || cap <= 0) {
      setError('La capacidad (kVA) debe ser mayor que 0.');
      return;
    }
    if (
      !Number.isFinite(sinCarga) ||
      sinCarga < 0 ||
      !Number.isFinite(conCarga) ||
      conCarga <= 0 ||
      !Number.isFinite(coef) ||
      coef <= 0 ||
      !Number.isFinite(res1) ||
      res1 < 0 ||
      !Number.isFinite(res2) ||
      res2 < 0
    ) {
      setError('Verifica los parámetros técnicos: el índice con carga y coeficiente deben ser mayores que 0.');
      return;
    }

    const nextParams: GeneratorParameters = {
      indiceSinCargaLh: sinCarga,
      indiceConCargaLh: conCarga,
      coeficienteEnergia: coef,
      parametroCoberturaReserva1: res1,
      parametroCoberturaReserva2: res2,
      recordatorioOperativo: recordatorioOperativo.trim(),
    };

    const nowIso = new Date().toISOString();
    const record: GeneratorRecord = {
      id: editingGenerator?.id ?? `gen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      provincia: provincia.trim(),
      municipio: municipio.trim(),
      organismo: organismo.trim(),
      empresa: empresa.trim(),
      entidadObjetivo: entidadObjetivo.trim(),
      marca: marca.trim(),
      capacidadKva: cap,
      idgee: idgee.trim(),
      estado,
      tarjetaId: tarjetaId.trim() || null,
      parameters: nextParams,
      parameterHistory: editingGenerator?.parameterHistory ?? [],
      createdAt: editingGenerator?.createdAt ?? nowIso,
      createdBy: editingGenerator?.createdBy ?? currentUserLabel,
      updatedAt: nowIso,
      updatedBy: currentUserLabel,
    };

    onSave(record, isEdit, motivoCambio.trim() || undefined);
  };

  return (
    <Modal
      open={open}
      title={isEdit ? `Editar grupo electrógeno · IDGEE ${editingGenerator?.idgee}` : 'Nuevo grupo electrógeno'}
      subtitle="Ficha técnica institucional y parámetros de cálculo configurables"
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="gee-generator-form"
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
          >
            {isEdit ? 'Guardar ficha técnica' : 'Crear grupo electrógeno'}
          </button>
        </>
      }
    >
      <form id="gee-generator-form" onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {error}
          </div>
        )}

        <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
          <h3 className="text-xs font-semibold text-slate-900">
            1. Identificación y ubicación del equipo
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600">IDGEE *</label>
              <input
                type="text"
                required
                value={idgee}
                onChange={(e) => setIdgee(e.target.value)}
                placeholder="Ej. 564"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">Marca *</label>
              <input
                type="text"
                required
                value={marca}
                onChange={(e) => setMarca(e.target.value)}
                placeholder="Ej. GREYMO"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Capacidad (kVA) *
              </label>
              <input
                type="number"
                step="0.1"
                min="1"
                required
                value={capacidadKva}
                onChange={(e) => setCapacidadKva(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Entidad u objetivo *
              </label>
              <input
                type="text"
                required
                value={entidadObjetivo}
                onChange={(e) => setEntidadObjetivo(e.target.value)}
                placeholder="Ej. Pozos Matienzo"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">Empresa</label>
              <input
                type="text"
                value={empresa}
                onChange={(e) => setEmpresa(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">Organismo</label>
              <input
                type="text"
                value={organismo}
                onChange={(e) => setOrganismo(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600">Provincia</label>
              <input
                type="text"
                value={provincia}
                onChange={(e) => setProvincia(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">Municipio</label>
              <input
                type="text"
                value={municipio}
                onChange={(e) => setMunicipio(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">Estado</label>
              <select
                value={estado}
                onChange={(e) => setEstado(e.target.value as GeneratorRecord['estado'])}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                <option value="Activo">Activo</option>
                <option value="En mantenimiento">En mantenimiento</option>
                <option value="Inactivo">Inactivo</option>
              </select>
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="gee-tarjeta-asociada"
                className="block text-[11px] font-medium text-slate-600"
              >
                Tarjeta magnética asociada
              </label>
              <select
                id="gee-tarjeta-asociada"
                value={tarjetaId}
                onChange={(e) => setTarjetaId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                <option value="">Sin tarjeta asociada (Tiro directo)</option>
                {tarjetas.map((t) => {
                  const fuelName =
                    combustibles.find((c) => c.id === t.combustibleId)?.nombre ?? 'Sin combustible';
                  const veh = t.vehiculoId
                    ? vehiculos.find((v) => v.id === t.vehiculoId)?.matricula
                    : null;
                  const details = [fuelName, veh ? `Veh. ${veh}` : 'Sin vehículo', t.estado].join(
                    ' · '
                  );
                  return (
                    <option key={t.id} value={t.id}>
                      {t.numeroTarjeta} — {details}
                    </option>
                  );
                })}
              </select>
              <p className="mt-1 text-[10.5px] text-slate-500">
                Si seleccionas una tarjeta, su consumo mensual se reflejará en el Modelo 5073-09 (Col. 9, Fila 970) y se restará de la Col. 3, Fila 140.
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-xs font-semibold text-slate-900">
            2. Parámetros técnicos configurables
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Los cambios conservan trazabilidad en el historial del generador y no modifican silenciosamente las operaciones pasadas.
          </p>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Índice sin carga (L/h)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={indiceSinCargaLh}
                onChange={(e) => setIndiceSinCargaLh(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Índice con carga (L/h) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={indiceConCargaLh}
                onChange={(e) => setIndiceConCargaLh(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Coeficiente de energía *
              </label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={coeficienteEnergia}
                onChange={(e) => setCoeficienteEnergia(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Parámetro cobertura 1 (L)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={parametroCoberturaReserva1}
                onChange={(e) => setParametroCoberturaReserva1(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">
                Parámetro cobertura 2 (L)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={parametroCoberturaReserva2}
                onChange={(e) => setParametroCoberturaReserva2(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 tabular-nums focus:border-blue-600 focus:outline-none"
              />
            </div>
            {isEdit && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600">
                  Motivo de ajuste (trazabilidad)
                </label>
                <input
                  type="text"
                  value={motivoCambio}
                  onChange={(e) => setMotivoCambio(e.target.value)}
                  placeholder="Ej. Calibración técnica"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="mt-3">
            <label className="block text-[11px] font-medium text-slate-600">
              Nota / Recordatorio operativo
            </label>
            <input
              type="text"
              value={recordatorioOperativo}
              onChange={(e) => setRecordatorioOperativo(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </section>
      </form>
    </Modal>
  );
}
