import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Inbox,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { TableColumn } from '../../types/domain';
import type { SortConfig } from '../../types/generales';
import { formatNumber } from '../../utils/numberFormat';

export type TableRowValue = string | number | null | undefined;
export type TableRowData = Record<string, TableRowValue>;

interface DataTableProps<T extends TableRowData = TableRowData> {
  columns: TableColumn[];
  rows?: T[];
  rowKey?: (row: T, index: number) => string;
  searchPlaceholder?: string;
  searchKeys?: string[];
  showSearch?: boolean;
  filterLabel?: string;
  filterOptions?: string[];
  filterKey?: string;
  secondaryFilterSlot?: ReactNode;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  onExportAction?: () => void;
  onViewRow?: (row: T) => void;
  onEditRow?: (row: T) => void;
  onDeleteRow?: (row: T) => void;
  renderCell?: (columnKey: string, value: TableRowValue, row: T) => ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  extraToolbarSlot?: ReactNode;
  isLoading?: boolean;
  sortable?: boolean;
  defaultSort?: SortConfig | null;
  pageSize?: number;
  hasExternalFilterActive?: boolean;
  onResetExternalFilters?: () => void;
  compact?: boolean;
}

export function DataTable<T extends TableRowData = TableRowData>({
  columns,
  rows = [],
  rowKey,
  searchPlaceholder = 'Buscar en la tabla...',
  searchKeys,
  showSearch = true,
  filterLabel,
  filterOptions,
  filterKey,
  secondaryFilterSlot,
  primaryActionLabel = 'Nuevo registro',
  onPrimaryAction,
  onExportAction,
  onViewRow,
  onEditRow,
  onDeleteRow,
  renderCell,
  emptyTitle = 'Sin registros cargados',
  emptyDescription = 'Esta vista ya cuenta con su estructura tabular y controles de búsqueda. Los registros se mostrarán aquí en cuanto se registren en Firebase Firestore.',
  emptyActionLabel = 'Ver formulario estructural',
  extraToolbarSlot,
  isLoading = false,
  sortable = false,
  defaultSort = null,
  pageSize = 30,
  hasExternalFilterActive = false,
  onResetExternalFilters,
  compact = false,
}: DataTableProps<T>) {
  const [search, setSearch] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('todos');
  const [sortConfig, setSortConfig] = useState<SortConfig | null>(defaultSort);
  const [currentPage, setCurrentPage] = useState(1);

  const hasRowActions = Boolean(onViewRow || onEditRow || onDeleteRow);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();

    return rows.filter((row) => {
      const valuesToSearch =
        searchKeys && searchKeys.length > 0
          ? searchKeys.map((k) => row[k])
          : Object.values(row);

      const matchesSearch =
        !query ||
        valuesToSearch.some((val) =>
          String(val ?? '')
            .toLowerCase()
            .includes(query)
        );

      const matchesFilter =
        selectedFilter === 'todos' ||
        (filterKey
          ? String(row[filterKey] ?? '') === selectedFilter
          : Object.values(row).some((val) => String(val ?? '') === selectedFilter));

      return matchesSearch && matchesFilter;
    });
  }, [rows, search, searchKeys, selectedFilter, filterKey]);

  const sortedRows = useMemo(() => {
    if (!sortConfig) return filteredRows;

    const matchedCol = columns.find((c) => c.key === sortConfig.key);
    const sortType = matchedCol?.sortType ?? 'string';
    const multiplier = sortConfig.direction === 'asc' ? 1 : -1;

    return [...filteredRows].sort((a, b) => {
      const valA = a[sortConfig.key];
      const valB = b[sortConfig.key];

      if (valA == null && valB == null) return 0;
      if (valA == null) return 1;
      if (valB == null) return -1;

      if (sortType === 'number') {
        const numA = Number(valA);
        const numB = Number(valB);
        if (!Number.isNaN(numA) && !Number.isNaN(numB)) {
          return (numA - numB) * multiplier;
        }
      }

      if (sortType === 'date') {
        const timeA = Date.parse(String(valA));
        const timeB = Date.parse(String(valB));
        if (!Number.isNaN(timeA) && !Number.isNaN(timeB)) {
          return (timeA - timeB) * multiplier;
        }
      }

      return String(valA).localeCompare(String(valB), 'es', { numeric: true }) * multiplier;
    });
  }, [filteredRows, sortConfig, columns]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedFilter, rows.length, pageSize]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, currentPage, pageSize]);

  const handleToggleSort = (col: TableColumn) => {
    const isColSortable = col.sortable ?? sortable;
    if (!isColSortable) return;

    setSortConfig((prev) => {
      if (!prev || prev.key !== col.key) {
        return { key: col.key, direction: 'asc' };
      }
      if (prev.direction === 'asc') {
        return { key: col.key, direction: 'desc' };
      }
      return null;
    });
  };

  const hasActiveLocalFilters = search.trim() !== '' || selectedFilter !== 'todos';
  const showResetButton = hasActiveLocalFilters || hasExternalFilterActive;

  const handleResetAll = () => {
    setSearch('');
    setSelectedFilter('todos');
    onResetExternalFilters?.();
  };

  const hasFilterToolbarContent =
    showSearch ||
    Boolean(filterLabel && filterOptions && filterOptions.length > 0) ||
    Boolean(secondaryFilterSlot) ||
    Boolean(extraToolbarSlot) ||
    showResetButton;
  const hasToolbarActions = Boolean(onExportAction || onPrimaryAction);
  const showToolbar = hasFilterToolbarContent || hasToolbarActions;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      {/* Barra de herramientas */}
      {showToolbar && (
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            {showSearch && (
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
                />
              </div>
            )}

            {filterLabel && filterOptions && filterOptions.length > 0 && (
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-600 whitespace-nowrap">
                  {filterLabel}:
                </label>
                <select
                  value={selectedFilter}
                  onChange={(e) => setSelectedFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 focus:outline-none"
                >
                  <option value="todos">Todos</option>
                  {filterOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {secondaryFilterSlot}
            {extraToolbarSlot}

            {showResetButton && (
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Limpiar
              </button>
            )}
          </div>

          {hasToolbarActions && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onExportAction && (
                <button
                  type="button"
                  onClick={onExportAction}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#0B5CAD]"
                >
                  <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  Exportar
                </button>
              )}
              {onPrimaryAction && (
                <button
                  type="button"
                  onClick={onPrimaryAction}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B5CAD] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#084685] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#0B5CAD]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {primaryActionLabel}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tabla */}
      <div className="workspace-scroll overflow-x-auto">
        <table className={`w-full border-collapse text-left ${compact ? 'text-[11px]' : 'text-xs'}`}>
          <thead>
            <tr
              className={`border-b border-slate-200 bg-slate-50/80 font-semibold text-slate-600 ${
                compact ? 'text-[10px]' : 'text-[11px]'
              }`}
            >
              {columns.map((col) => {
                const isColSortable = col.sortable ?? sortable;
                const isSorted = sortConfig?.key === col.key;

                return (
                  <th
                    key={col.key}
                    scope="col"
                    className={`${compact ? 'px-1.5 py-2' : 'px-4 py-3'} whitespace-nowrap ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                    }`}
                  >
                    {isColSortable ? (
                      <button
                        type="button"
                        onClick={() => handleToggleSort(col)}
                        className={`inline-flex items-center gap-1 rounded px-1 py-0.5 transition-colors hover:bg-slate-200/70 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-[#0B5CAD] ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        {isSorted ? (
                          sortConfig.direction === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-[#0B5CAD]" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3 w-3 text-[#0B5CAD]" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 text-slate-400" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                );
              })}
              <th
                scope="col"
                className={`${compact ? 'w-[72px] px-1 py-2' : 'w-28 px-4 py-3'} text-center whitespace-nowrap`}
              >
                Acciones
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {isLoading ? (
              Array.from({ length: 4 }).map((_, idx) => (
                <tr key={idx}>
                  {columns.map((col) => (
                    <td key={col.key} className={compact ? 'px-1.5 py-2' : 'px-4 py-3'}>
                      <div className="h-3.5 w-24 animate-pulse rounded bg-slate-200" />
                    </td>
                  ))}
                  <td className={compact ? 'px-1 py-2' : 'px-4 py-3'}>
                    <div className="mx-auto h-3.5 w-16 animate-pulse rounded bg-slate-200" />
                  </td>
                </tr>
              ))
            ) : paginatedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 1} className="px-6 py-12 text-center">
                  <div className="mx-auto flex max-w-md flex-col items-center">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-400">
                      <Inbox className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="mt-3 text-sm font-semibold text-slate-800">
                      {rows.length > 0 ? 'Sin coincidencias con los filtros' : emptyTitle}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">
                      {rows.length > 0
                        ? 'Ajusta el término de búsqueda o limpia los filtros aplicados para ver los registros.'
                        : emptyDescription}
                    </p>
                    {rows.length > 0 && showResetButton ? (
                      <button
                        type="button"
                        onClick={handleResetAll}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#0B5CAD]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Limpiar filtros
                      </button>
                    ) : (
                      onPrimaryAction && (
                        <button
                          type="button"
                          onClick={onPrimaryAction}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#0B5CAD]"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          {emptyActionLabel}
                        </button>
                      )
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              paginatedRows.map((row, idx) => {
                const key = rowKey ? rowKey(row, idx) : String(row.id ?? idx);
                return (
                  <tr key={key} className={`${compact ? 'h-8' : 'h-10'} transition-colors hover:bg-slate-50`}>
                    {columns.map((col) => {
                      const rawValue = row[col.key];
                      const rendered = renderCell
                        ? renderCell(col.key, rawValue, row)
                        : typeof rawValue === 'number'
                          ? formatNumber(rawValue)
                          : (rawValue ?? '—');

                      return (
                        <td
                          key={col.key}
                          className={`${compact ? 'px-1.5 py-1.5' : 'px-4 py-2.5'} whitespace-nowrap text-slate-700 ${
                            col.align === 'right'
                              ? 'text-right'
                              : col.align === 'center'
                                ? 'text-center'
                                : 'text-left'
                          } ${col.mono ? 'font-mono tabular-nums' : ''}`}
                        >
                          {rendered}
                        </td>
                      );
                    })}
                    <td className={`${compact ? 'px-1 py-1' : 'px-4 py-2'} text-center whitespace-nowrap`}>
                      {hasRowActions ? (
                        <div className={`inline-flex items-center justify-center ${compact ? 'gap-0.5' : 'gap-1'}`}>
                          {onViewRow && (
                            <button
                              type="button"
                              onClick={() => onViewRow(row)}
                              title="Ver detalles"
                              aria-label="Ver detalles"
                              className={`inline-flex ${compact ? 'h-6 w-6' : 'h-8 w-8'} items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0B5CAD] focus-visible:outline-2 focus-visible:outline-[#0B5CAD]`}
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                          {onEditRow && (
                            <button
                              type="button"
                              onClick={() => onEditRow(row)}
                              title="Editar registro"
                              aria-label="Editar registro"
                              className={`inline-flex ${compact ? 'h-6 w-6' : 'h-8 w-8'} items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-[#0B5CAD]`}
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                          {onDeleteRow && (
                            <button
                              type="button"
                              onClick={() => onDeleteRow(row)}
                              title="Eliminar registro"
                              aria-label="Eliminar registro"
                              className={`inline-flex ${compact ? 'h-6 w-6' : 'h-8 w-8'} items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-600`}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pie de paginación */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-500">
        <span className="tabular-nums">
          Mostrando {paginatedRows.length} de {sortedRows.length} registros
          {sortedRows.length !== rows.length ? ` (total en catálogo: ${rows.length})` : ''}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-white"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Anterior
          </button>
          <span className="px-2 font-mono text-xs tabular-nums text-slate-600">
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-white"
          >
            Siguiente
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
