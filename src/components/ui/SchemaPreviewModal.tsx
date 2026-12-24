import { useState } from 'react';
import { Database } from 'lucide-react';
import { Clock24hInput } from './Clock24hInput';
import { Modal } from './Modal';
import type { FormFieldSchema } from '../../types/domain';

interface SchemaPreviewModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  fields: FormFieldSchema[];
  onClose: () => void;
  onNotifyPending: () => void;
}

export function SchemaPreviewModal({
  open,
  title,
  subtitle,
  fields,
  onClose,
  onNotifyPending,
}: SchemaPreviewModalProps) {
  const [timeValues, setTimeValues] = useState<Record<string, string>>({});

  return (
    <Modal
      open={open}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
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
            onClick={() => {
              onNotifyPending();
              onClose();
            }}
            className="rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white hover:bg-[#084685]"
          >
            Guardar (pendiente de BD)
          </button>
        </>
      }
    >
      <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
        <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        <p className="leading-relaxed">
          Vista previa estructural del formulario. Este módulo aún está en definición funcional antes
          de activar la persistencia en Firebase Firestore.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onNotifyPending();
          onClose();
        }}
        className="grid grid-cols-1 gap-3.5 sm:grid-cols-2"
      >
        {fields.map((field) => (
          <div key={field.key} className={field.fullWidth ? 'sm:col-span-2' : ''}>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              {field.label}
              {field.required && <span className="ml-0.5 text-red-600">*</span>}
            </label>
            {field.type === 'select' ? (
              <select
                defaultValue=""
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              >
                <option value="">Seleccionar...</option>
                {(field.options ?? []).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            ) : field.type === 'textarea' ? (
              <textarea
                rows={3}
                placeholder={field.placeholder ?? 'Escriba aquí...'}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
            ) : field.type === 'time' ? (
              <Clock24hInput
                value={timeValues[field.key] ?? ''}
                onChange={(val) =>
                  setTimeValues((prev) => ({
                    ...prev,
                    [field.key]: val,
                  }))
                }
                readOnly={field.readOnly}
                required={field.required}
                placeholder={field.placeholder ?? '00:00'}
                ariaLabel={`${field.label} (formato 24 horas)`}
              />
            ) : (
              <input
                type={field.type}
                readOnly={field.readOnly}
                step={field.type === 'number' ? '0.01' : undefined}
                placeholder={field.placeholder ?? (field.readOnly ? 'Calculado automáticamente' : '')}
                className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none ${
                  field.readOnly ? 'cursor-not-allowed bg-slate-100 text-slate-500' : 'bg-white'
                }`}
              />
            )}
          </div>
        ))}
      </form>
    </Modal>
  );
}
