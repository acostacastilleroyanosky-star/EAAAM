interface PrintHeaderProps {
  title: string;
  subtitle?: string;
  periodLabel?: string;
}

export function PrintHeader({ title, subtitle, periodLabel }: PrintHeaderProps) {
  const generatedAt = new Date().toLocaleString('es-CU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <div className="mb-4 hidden border-b-2 border-[#0B4F8A] pb-3 print:block">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/Logo_EAAAM_dceb64f2.jpg"
            alt="Logo Aguas Mariel EAAAM"
            className="h-10 w-10 rounded-md border border-slate-300 object-contain p-0.5"
          />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#0B4F8A]">
              Empresa de Acueducto y Alcantarillado Aguas Mariel · EAAAM
            </p>
            <h1 className="text-base font-bold text-slate-900">{title}</h1>
            {subtitle && <p className="text-[11px] text-slate-600">{subtitle}</p>}
          </div>
        </div>
        <div className="text-right text-[10px] text-slate-600">
          {periodLabel && (
            <p className="font-semibold text-slate-800">Período: {periodLabel}</p>
          )}
          <p>Emitido: {generatedAt}</p>
        </div>
      </div>
    </div>
  );
}
