import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Clock,
  Droplets,
  Gauge,
  Lock,
  Navigation,
  ShieldAlert,
  Truck,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { KpiCard } from '../../../components/ui/KpiCard';
import { useAppData } from '../../../context/AppDataContext';
import {
  sortUserProfiles,
  subscribeAllUserProfilesAndRoles,
} from '../../../services/authProfileRepository';
import { formatReadableFirebaseError } from '../../../services/firebaseClient';
import {
  ACCOUNT_STATUS_LABELS,
  findRoleDefinition,
  type RoleDefinitionRecord,
  type UserProfileRecord,
} from '../../../types/auth';
import type { ModuleId, SubmoduleId } from '../../../types/navigation';
import { formatNumber } from '../../../utils/numberFormat';

interface ModuleNavProps {
  canOpenModule: boolean;
  onNavigate: (moduleId: ModuleId, submoduleId: SubmoduleId | null) => void;
}

const AGUA_AREAS = [
  {
    title: 'Control de abasto y bombeo',
    description:
      'Espacio previsto para registrar entregas de agua, estaciones de bombeo y volúmenes operados.',
    icon: Droplets,
  },
  {
    title: 'Lecturas hidráulicas y macromedición',
    description:
      'Espacio previsto para mediciones periódicas, presiones de red y seguimiento por zona.',
    icon: Gauge,
  },
  {
    title: 'Incidencias de acueducto y alcantarillado',
    description:
      'Espacio previsto para reportar averías, mantenimientos y tiempos de atención operativa.',
    icon: Wrench,
  },
];

export function DashboardAguaPanel({ canOpenModule, onNavigate }: ModuleNavProps) {
  const { catalogs } = useAppData();

  const pumpingServices = useMemo(
    () =>
      catalogs.servicios_electricos.filter((s) =>
        ['Estaciones de Bombeo', 'Estaciones de Rebombeo', 'Plantas Potabilizadoras', 'Estación de Cloración', 'Desalinizadoras'].includes(
          s.actividad ?? ''
        )
      ).length,
    [catalogs.servicios_electricos]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div>
          <p className="text-xs font-semibold text-slate-900">
            Módulo de Agua · Acueducto y Alcantarillado
          </p>
          <p className="text-[11px] text-slate-500">
            Estructura base pendiente de confirmación de variables hidráulicas y reportes operativos
          </p>
        </div>

        {canOpenModule && (
          <button
            type="button"
            onClick={() => onNavigate('agua', 'agua_control')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B5CAD] hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <span>Ir a Agua</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 sm:grid-cols-3">
        <KpiCard
          compact
          title="Áreas hidráulicas previstas"
          value={String(AGUA_AREAS.length)}
          meta="Abasto, macromedición e incidencias"
          icon={Droplets}
        />
        <KpiCard
          compact
          title="Instalaciones hídricas registradas"
          value={formatNumber(pumpingServices)}
          meta="Bombeo, potabilización y cloración"
          icon={Gauge}
        />
        <KpiCard
          compact
          title="Registros hidráulicos activos"
          value="0"
          meta="Pendiente de definición operativa"
          icon={Wrench}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {AGUA_AREAS.map((area) => {
          const Icon = area.icon;
          return (
            <div
              key={area.title}
              className="rounded-xl border border-slate-200 bg-white p-4"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#0B5CAD]">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-slate-900">{area.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {area.description}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DashboardTransportePanel({ canOpenModule, onNavigate }: ModuleNavProps) {
  const { catalogs } = useAppData();

  const fleetStats = useMemo(() => {
    const total = catalogs.vehiculos.length;
    const activos = catalogs.vehiculos.filter((v) => v.estado === 'Activo').length;
    const mantenimiento = catalogs.vehiculos.filter(
      (v) => v.estado === 'En mantenimiento'
    ).length;
    const paralizados = catalogs.vehiculos.filter(
      (v) =>
        v.estado === 'Paralizado' || v.estado === 'En proceso de traslado o baja'
    ).length;

    const byAreaMap = new Map<string, { area: string; total: number; activos: number }>();
    catalogs.vehiculos.forEach((v) => {
      const key = v.area?.trim() || 'Sin área asignada';
      const entry = byAreaMap.get(key) ?? { area: key, total: 0, activos: 0 };
      entry.total += 1;
      if (v.estado === 'Activo') entry.activos += 1;
      byAreaMap.set(key, entry);
    });

    return {
      total,
      activos,
      mantenimiento,
      paralizados,
      byArea: Array.from(byAreaMap.values()).sort((a, b) => b.total - a.total),
    };
  }, [catalogs.vehiculos]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div>
          <p className="text-xs font-semibold text-slate-900">
            Transporte · Flota, choferes y control de recorridos
          </p>
          <p className="text-[11px] text-slate-500">
            Parque automotor en vivo desde Generales · Bitácora de viajes pendiente de definición en base de datos
          </p>
        </div>

        {canOpenModule && (
          <button
            type="button"
            onClick={() => onNavigate('transporte', 'viajes')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B5CAD] hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <span>Ir a Transporte</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          compact
          title="Parque automotor"
          value={formatNumber(fleetStats.total)}
          meta={`${formatNumber(fleetStats.activos)} activos`}
          icon={Truck}
        />
        <KpiCard
          compact
          title="Equipos no disponibles"
          value={formatNumber(fleetStats.mantenimiento + fleetStats.paralizados)}
          meta={`${fleetStats.mantenimiento} mant. · ${fleetStats.paralizados} paraliz./baja`}
          icon={Wrench}
        />
        <KpiCard
          compact
          title="Choferes registrados"
          value={formatNumber(catalogs.choferes.length)}
          meta={`${formatNumber(catalogs.actividades.length)} actividades operativas`}
          icon={Users}
        />
        <KpiCard
          compact
          title="Viajes registrados"
          value="0"
          meta="Bitácora de viajes pendiente"
          icon={Navigation}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h3 className="text-xs font-semibold text-slate-900">
            Distribución del parque automotor por área
          </h3>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {fleetStats.total} vehículos
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="px-4 py-2.5">Área</th>
                <th className="px-4 py-2.5 text-right">Activos</th>
                <th className="px-4 py-2.5 text-right">Total vehículos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fleetStats.byArea.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-slate-500">
                    No hay vehículos registrados en Generales.
                  </td>
                </tr>
              ) : (
                fleetStats.byArea.map((row) => (
                  <tr key={row.area} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-medium text-slate-900">{row.area}</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-emerald-700">
                      {row.activos}
                    </td>
                    <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {row.total}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function DashboardUsuariosPanel({ canOpenModule, onNavigate }: ModuleNavProps) {
  const [profiles, setProfiles] = useState<UserProfileRecord[]>([]);
  const [roles, setRoles] = useState<RoleDefinitionRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(canOpenModule);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!canOpenModule) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    let profilesReady = false;
    let rolesReady = false;

    const unsub = subscribeAllUserProfilesAndRoles(
      (userList) => {
        setProfiles(userList);
        profilesReady = true;
        if (rolesReady) setLoading(false);
      },
      (roleList) => {
        setRoles(roleList);
        rolesReady = true;
        if (profilesReady) setLoading(false);
      },
      (err) => {
        setErrorMsg(
          formatReadableFirebaseError(
            err,
            'No se pudieron consultar los usuarios y roles desde Firestore.'
          )
        );
        setLoading(false);
      }
    );

    return unsub;
  }, [canOpenModule]);

  const stats = useMemo(() => {
    const pendientes = profiles.filter((p) => {
      const rd = findRoleDefinition(p.rol, roles);
      return p.estado === 'pendiente' || rd.nivelBase === 'pendiente';
    }).length;
    const activos = profiles.filter((p) => {
      const rd = findRoleDefinition(p.rol, roles);
      return p.estado === 'activo' && rd.nivelBase !== 'pendiente';
    }).length;
    const bloqueados = profiles.filter((p) => p.estado === 'bloqueado').length;

    const sorted = [...profiles].sort(sortUserProfiles);
    return {
      total: profiles.length,
      pendientes,
      activos,
      bloqueados,
      rolesCount: roles.length,
      recentList: sorted.slice(0, 8),
    };
  }, [profiles, roles]);

  if (!canOpenModule) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Acceso restringido a administración
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              El panel de Usuarios y Roles solo está disponible para cuentas con perfil de administrador autorizado en el sistema.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2 text-xs text-slate-700">
          <Activity className="h-4 w-4 text-[#0B5CAD]" aria-hidden="true" />
          <span className="font-semibold text-slate-900">
            Usuarios y Roles del Sistema
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-500">
            {loading ? '...' : `${stats.rolesCount} roles configurados`}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('usuarios', 'gestion_usuarios')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0B5CAD] hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <span>Ir a Usuarios y Roles</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          compact
          title="Total usuarios"
          value={loading ? '...' : String(stats.total)}
          meta="Cuentas registradas"
          icon={Users}
        />
        <KpiCard
          compact
          title="En espera de autorización"
          value={loading ? '...' : String(stats.pendientes)}
          meta="Sin permisos hasta aprobar"
          icon={Clock}
        />
        <KpiCard
          compact
          title="Usuarios autorizados"
          value={loading ? '...' : String(stats.activos)}
          meta="Con rol y módulos activos"
          icon={UserCheck}
        />
        <KpiCard
          compact
          title="Accesos bloqueados"
          value={loading ? '...' : String(stats.bloqueados)}
          meta="Sin acceso al sistema"
          icon={ShieldAlert}
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h3 className="text-xs font-semibold text-slate-900">
            Resumen de cuentas registradas
          </h3>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {loading ? 'Sincronizando...' : `Mostrando ${stats.recentList.length} de ${stats.total}`}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="px-4 py-2.5">Usuario</th>
                <th className="px-4 py-2.5">Rol asignado</th>
                <th className="px-4 py-2.5">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-slate-500">
                    Cargando usuarios...
                  </td>
                </tr>
              ) : stats.recentList.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-slate-500">
                    No hay perfiles de usuario registrados.
                  </td>
                </tr>
              ) : (
                stats.recentList.map((u) => {
                  const rd = findRoleDefinition(u.rol, roles);
                  const statusLabel = ACCOUNT_STATUS_LABELS[u.estado] ?? u.estado;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2">
                        <p className="font-medium text-slate-900">
                          {u.nombreCompleto || u.username || u.email}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {u.username ? `@${u.username}` : u.email}
                        </p>
                      </td>
                      <td className="px-4 py-2 text-slate-700">{rd.nombre}</td>
                      <td className="px-4 py-2 font-medium text-slate-700">
                        {statusLabel}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
