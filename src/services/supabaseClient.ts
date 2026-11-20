// Capa de servicio preparatoria para la integración con Supabase (PostgreSQL + Auth + RLS).
// En la Etapa 1 no existe conexión activa ni simulación de persistencia.

export interface BackendConnectionStatus {
  configured: boolean;
  provider: 'Supabase';
  authReady: boolean;
  databaseReady: boolean;
  note: string;
}

export const BACKEND_STATUS: BackendConnectionStatus = {
  configured: false,
  provider: 'Supabase',
  authReady: false,
  databaseReady: false,
  note: 'Conexión a Supabase pendiente de configuración en etapas posteriores.',
};
