export interface AuditableRecordLike {
  createdAt?: string | null;
  createdBy?: string | null;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export function extractFirstName(userLabel?: string | null): string {
  const raw = (userLabel ?? '').trim();
  if (!raw) return 'Sistema';

  if (raw.includes('@')) {
    const local = raw.split('@')[0]?.trim() ?? '';
    const firstToken = local.split(/[._\-\s]+/).find(Boolean) ?? 'Usuario';
    return firstToken.charAt(0).toUpperCase() + firstToken.slice(1);
  }

  const firstWord = raw.split(/\s+/).find(Boolean) ?? 'Usuario';
  return firstWord;
}

export function formatShortAuditDate(isoOrDate?: string | null): string {
  const raw = (isoOrDate ?? '').trim();
  if (!raw) return '';

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime()) && raw.includes('T')) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const hh = String(parsed.getHours()).padStart(2, '0');
    const min = String(parsed.getMinutes()).padStart(2, '0');
    return `${dd}/${mm} ${hh}:${min}`;
  }

  if (!Number.isNaN(parsed.getTime()) && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [, m, d] = raw.split('-');
    return `${d}/${m}`;
  }

  const isoDateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoDateOnly) {
    return `${isoDateOnly[3]}/${isoDateOnly[2]}`;
  }

  return raw.slice(0, 11);
}

export function formatFullAuditDateTime(isoOrDate?: string | null): string {
  const raw = (isoOrDate ?? '').trim();
  if (!raw) return 'Sin fecha';

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;

  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  const hh = String(parsed.getHours()).padStart(2, '0');
  const min = String(parsed.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export function formatCompactAuditLabel(record: AuditableRecordLike | null | undefined): string {
  if (!record) return '—';
  const actor = record.updatedBy?.trim() || record.createdBy?.trim() || '';
  const ts = record.updatedAt?.trim() || record.createdAt?.trim() || '';

  const firstName = actor ? extractFirstName(actor) : '';
  const shortDate = ts ? formatShortAuditDate(ts) : '';

  if (firstName && shortDate) return `${firstName} · ${shortDate}`;
  if (firstName) return firstName;
  if (shortDate) return shortDate;
  return '—';
}

export function formatAuditTooltip(record: AuditableRecordLike | null | undefined): string {
  if (!record) return 'Sin información de auditoría';
  const parts: string[] = [];

  const cBy = record.createdBy?.trim();
  const cAt = record.createdAt?.trim();
  if (cBy || cAt) {
    const byText = cBy || 'Autor no registrado';
    const atText = cAt ? ` (${formatFullAuditDateTime(cAt)})` : '';
    parts.push(`Creado: ${byText}${atText}`);
  }

  const uBy = record.updatedBy?.trim();
  const uAt = record.updatedAt?.trim();
  if ((uBy || uAt) && (uAt !== cAt || uBy !== cBy)) {
    const byText = uBy || 'Usuario';
    const atText = uAt ? ` (${formatFullAuditDateTime(uAt)})` : '';
    parts.push(`Últ. edición: ${byText}${atText}`);
  }

  return parts.length > 0 ? parts.join(' | ') : 'Registro previo sin trazabilidad de usuario';
}
