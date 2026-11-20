// Contratos preparatorios de dominio para futura integración con Supabase.
// En esta etapa no se realiza persistencia ni conexión activa a base de datos.

export interface TableColumn {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
  mono?: boolean;
  sortable?: boolean;
  sortType?: 'string' | 'number' | 'date';
}

export interface FormFieldSchema {
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'time' | 'select' | 'textarea';
  required?: boolean;
  placeholder?: string;
  options?: string[];
  fullWidth?: boolean;
  readOnly?: boolean;
}

export interface ModuleCatalogSchema {
  title: string;
  subtitle: string;
  entityName: string;
  columns: TableColumn[];
  fields: FormFieldSchema[];
  filterLabel?: string;
  filterOptions?: string[];
  pendingNotes: string[];
}
