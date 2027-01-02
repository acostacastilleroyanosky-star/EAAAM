export type AuditActionType =
  | 'CREAR'
  | 'EDITAR'
  | 'ELIMINAR'
  | 'IMPORTAR'
  | 'CERRAR'
  | 'REABRIR'
  | 'CONFIG';

export type AuditModuleId =
  | 'electricidad'
  | 'control_combustible'
  | 'distribuciones'
  | 'grupo_electrogeno'
  | 'operaciones'
  | 'generales'
  | 'usuarios';

export interface AuditStampFields {
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AuditEventRecord {
  id: string;
  createdAt: string;
  actorUid: string;
  actorName: string;
  actorFirstName: string;
  module: AuditModuleId;
  entity: string;
  recordId: string;
  action: AuditActionType;
  summary: string;
  sensitive: boolean;
  metadata?: string;
}

export interface LogAuditEventInput {
  module: AuditModuleId;
  entity: string;
  recordId: string;
  action: AuditActionType;
  summary: string;
  sensitive?: boolean;
  actorName?: string | null;
  metadata?: Record<string, unknown> | string;
}
