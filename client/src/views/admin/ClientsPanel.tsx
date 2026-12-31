import { Phone, Search, UserCheck, UserRound, UserX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AdminClientDetailDto,
  AdminClientSummaryDto,
  AppointmentStatusDto,
  ClientSegmentTag,
  UserStatusDto,
} from "../../../../shared/contracts";
import { api } from "../../api";
import { barberInitials } from "../../booking";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Skeleton,
  type BadgeVariant,
} from "../../components/ui";
import { noticeFromError, type Notice } from "../../errors";
import { formatDate, formatDateTime, formatMoney } from "../../format";

const TAG_META: Record<ClientSegmentTag, { label: string; variant: BadgeVariant }> = {
  VIP: { label: "VIP", variant: "dark" },
  FREQUENT: { label: "Frecuente", variant: "blue" },
  NEW: { label: "Nuevo", variant: "blue" },
  AT_RISK: { label: "En riesgo", variant: "red" },
  INACTIVE: { label: "Inactivo", variant: "neutral" },
  REGULAR: { label: "Regular", variant: "neutral" },
};

const USER_STATUS_LABELS: Record<UserStatusDto, string> = {
  ACTIVE: "Activo",
  INACTIVE: "Inactivo",
};

const SEGMENT_FILTER_CHIPS: ReadonlyArray<{
  id: ClientSegmentTag | "ALL";
  label: string;
}> = [
  { id: "ALL", label: "Todos" },
  { id: "AT_RISK", label: "En riesgo" },
  { id: "VIP", label: "VIP" },
  { id: "FREQUENT", label: "Frecuentes" },
  { id: "NEW", label: "Nuevos" },
  { id: "REGULAR", label: "Regulares" },
];

const STATUS_LABELS: Record<AppointmentStatusDto, string> = {
  CONFIRMED: "Confirmada",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
  NO_SHOW: "No-show",
};

export interface ClientsPanelProps {
  /** Filtro de segmento inicial (p. ej. `"AT_RISK"` al navegar desde el dashboard). */
  initialTag?: ClientSegmentTag | "ALL";
  /** ID de cliente cuya ficha debe abrirse automáticamente al entrar desde otra vista. */
  initialClientId?: string | null;
  /** Callback opcional invocado una vez que `initialClientId` fue atendido. */
  onInitialClientHandled?: () => void;
}

export function ClientsPanel({
  initialTag = "ALL",
  initialClientId = null,
  onInitialClientHandled,
}: ClientsPanelProps) {
  const [clients, setClients] = useState<AdminClientSummaryDto[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<UserStatusDto | "ALL">("ALL");
  const [tagFilter, setTagFilter] = useState<ClientSegmentTag | "ALL">(initialTag);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminClientDetailDto | null>(null);
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);
  const [confirmToggle, setConfirmToggle] = useState<AdminClientSummaryDto | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const handledClientIdRef = useRef<string | null>(null);
  const onInitialClientHandledRef = useRef(onInitialClientHandled);

  useEffect(() => {
    onInitialClientHandledRef.current = onInitialClientHandled;
  }, [onInitialClientHandled]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.adminClients({
        q: query || undefined,
        status: statusFilter === "ALL" ? undefined : statusFilter,
      });
      setClients(response.clients);
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);

  useEffect(() => {
    setTagFilter(initialTag);
  }, [initialTag]);

  useEffect(() => {
    reload().catch((error: unknown) => {
      setNotice(noticeFromError(error, "No se pudo cargar el listado de clientes"));
    });
  }, [reload]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (detail && !dialog.open && typeof dialog.showModal === "function") {
      dialog.showModal();
    } else if (!detail && dialog.open && typeof dialog.close === "function") {
      dialog.close();
    }
  }, [detail]);

  const openDetail = useCallback(async (id: string) => {
    setDetailLoadingId(id);
    setNotice(null);
    try {
      const response = await api.adminClientDetail(id);
      setDetail(response.client);
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo cargar la ficha del cliente"));
    } finally {
      setDetailLoadingId((current) => (current === id ? null : current));
    }
  }, []);

  useEffect(() => {
    if (!initialClientId) {
      handledClientIdRef.current = null;
      return;
    }
    if (handledClientIdRef.current === initialClientId) {
      return;
    }
    handledClientIdRef.current = initialClientId;
    void openDetail(initialClientId);
    onInitialClientHandledRef.current?.();
  }, [initialClientId, openDetail]);

  async function executeToggleStatus(client: AdminClientSummaryDto) {
    const next: UserStatusDto = client.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    setBusyId(client.id);
    setNotice(null);
    try {
      await api.updateUserStatus(client.id, next);
      setConfirmToggle(null);
      if (detail?.id === client.id) {
        setDetail({ ...detail, status: next });
      }
      await reload();
      setNotice({
        kind: "success",
        text:
          next === "INACTIVE"
            ? "Cliente desactivado y sesiones revocadas."
            : "Cliente activado correctamente.",
      });
    } catch (error) {
      setConfirmToggle(null);
      setNotice(noticeFromError(error, "No se pudo actualizar el estado del cliente"));
    } finally {
      setBusyId(null);
    }
  }

  const visibleClients =
    tagFilter === "ALL" ? clients : clients.filter((client) => client.tag === tagFilter);

  return (
    <div className="space-y-4">
      <Card padding="none" radius="2xl" elevation="card" className="space-y-3 p-3.5 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <UserRound className="h-5 w-5 text-brand-blue" aria-hidden="true" />
              <h3 className="m-0 text-base font-extrabold tracking-tight text-brand-ink sm:text-xl">
                Clientes
              </h3>
            </div>
            <p className="m-0 mt-1 hidden text-xs text-brand-ink/70 sm:block">
              Cuentas <strong>CLIENT</strong> separadas de Staff. El teléfono solo es visible para
              ADMIN.
            </p>
          </div>
          <Badge variant="blue">
            {`${visibleClients.length} ${visibleClients.length === 1 ? "cliente" : "clientes"}`}
          </Badge>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex flex-1 items-center">
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-brand-ink/60"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Buscar clientes"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nombre, @usuario o teléfono"
              className="min-h-11 w-full rounded-xl border border-brand-control-border bg-brand-surface py-2 pl-9 pr-3 text-sm text-brand-ink placeholder:text-brand-ink/60 focus:border-brand-blue focus:bg-brand-white focus:outline-none focus:ring-2 focus:ring-brand-blue/20 sm:min-h-9"
            />
          </div>

          <div
            role="group"
            aria-label="Filtrar clientes por estado"
            className="grid grid-cols-3 gap-1 rounded-xl border border-brand-border bg-brand-surface p-1"
          >
            {(
              [
                { id: "ALL", label: "Todos" },
                { id: "ACTIVE", label: "Activos" },
                { id: "INACTIVE", label: "Inactivos" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={statusFilter === opt.id}
                onClick={() => setStatusFilter(opt.id)}
                className={`tactile-press min-h-11 cursor-pointer rounded-lg border-0 px-3 py-1.5 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue sm:min-h-9 ${
                  statusFilter === opt.id
                    ? "bg-brand-blue text-brand-white shadow-xs"
                    : "bg-transparent text-brand-ink/70 hover:text-brand-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div
          role="group"
          aria-label="Filtrar clientes por segmento"
          className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0"
        >
          {SEGMENT_FILTER_CHIPS.map((chip) => {
            const active = tagFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTagFilter(chip.id)}
                className={`tactile-press inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-full border px-3 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue sm:min-h-8 ${
                  active
                    ? "border-brand-blue bg-brand-blue text-brand-white shadow-xs"
                    : "border-brand-control-border bg-brand-white text-brand-ink/75 hover:border-brand-ink/40 hover:text-brand-ink"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {tagFilter !== "ALL" && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-border pt-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-medium text-brand-ink/70">Segmento activo:</span>
              <Badge variant={TAG_META[tagFilter].variant}>{TAG_META[tagFilter].label}</Badge>
            </div>
            <button
              type="button"
              onClick={() => setTagFilter("ALL")}
              className="tactile-press inline-flex min-h-11 cursor-pointer items-center rounded-lg border-0 bg-transparent px-2 text-xs font-bold text-brand-blue hover:bg-brand-blue/5 hover:text-brand-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue sm:min-h-8"
            >
              Ver todos los segmentos
            </button>
          </div>
        )}
      </Card>

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{notice.text}</span>
            {notice.kind === "error" && (
              <Button
                variant="secondary"
                size="sm"
                shape="xl"
                onClick={() => {
                  setNotice(null);
                  reload().catch((error: unknown) => {
                    setNotice(noticeFromError(error, "No se pudo cargar el listado de clientes"));
                  });
                }}
                className="min-h-11 sm:min-h-9"
              >
                Reintentar
              </Button>
            )}
          </div>
        </Alert>
      )}

      {loading && clients.length === 0 ? (
        <div className="grid gap-3" role="status" aria-live="polite">
          <span className="sr-only">Cargando clientes...</span>
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : visibleClients.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed border-brand-border bg-brand-white/80 p-8 text-center">
          <p className="m-0 text-sm font-medium text-brand-ink/70">
            No se encontraron clientes para este filtro.
          </p>
          {tagFilter !== "ALL" && (
            <Button
              variant="secondary"
              size="sm"
              shape="xl"
              onClick={() => setTagFilter("ALL")}
              className="min-h-11 sm:min-h-9"
            >
              Ver todos los clientes
            </Button>
          )}
        </div>
      ) : (
        <ul className="stagger-list m-0 grid list-none gap-3 p-0">
          {visibleClients.map((client) => {
            const tag = TAG_META[client.tag];
            const isBusy = busyId === client.id;
            return (
              <li key={client.id}>
                <Card
                  padding="none"
                  className="rounded-2xl p-3.5 shadow-[var(--shadow-card)] transition-transform duration-150 hover:-translate-y-0.5 sm:p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start justify-between gap-3 sm:items-center">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand-border bg-brand-surface text-xs font-black italic text-brand-ink/75 sm:size-11 sm:text-sm"
                        >
                          {barberInitials(client.name)}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <strong className="truncate text-sm font-extrabold text-brand-ink">
                              {client.name}
                            </strong>
                            <Badge variant={tag.variant}>{tag.label}</Badge>
                            {client.status === "INACTIVE" && (
                              <Badge variant="red">{USER_STATUS_LABELS[client.status]}</Badge>
                            )}
                          </div>
                          <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-brand-ink/65">
                            {client.phone ? (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                                {client.phone}
                              </span>
                            ) : (
                              <span>{client.username ? `@${client.username}` : "Sin usuario"}</span>
                            )}
                            {client.phone && client.username && (
                              <span className="hidden sm:inline">{`@${client.username}`}</span>
                            )}
                            <span>
                              {client.lastVisitAt
                                ? `Última: ${formatDate(client.lastVisitAt)}`
                                : "Sin visitas"}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right text-xs tabular-nums sm:hidden">
                        <p className="m-0 text-base font-black italic text-brand-blue">
                          {formatMoney(client.totalSpentCents)}
                        </p>
                        <p className="m-0 text-brand-ink/60">
                          {`${client.completedCount} visitas${client.noShowCount > 0 ? ` · ${client.noShowCount} no-show` : ""}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
                      <div className="hidden text-right text-xs tabular-nums sm:block">
                        <p className="m-0 text-base font-black italic text-brand-blue">
                          {formatMoney(client.totalSpentCents)}
                        </p>
                        <p className="m-0 text-brand-ink/60">
                          {`${client.completedCount} visitas${client.noShowCount > 0 ? ` · ${client.noShowCount} no-show` : ""}`}
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                        <Button
                          variant="secondary"
                          size="sm"
                          shape="xl"
                          loading={detailLoadingId === client.id}
                          onClick={() => void openDetail(client.id)}
                          className="min-h-11 sm:min-h-9"
                        >
                          Ver ficha
                        </Button>
                        <Button
                          variant={client.status === "ACTIVE" ? "danger" : "primary"}
                          size="sm"
                          shape="xl"
                          loading={isBusy}
                          disabled={busyId !== null}
                          onClick={() => setConfirmToggle(client)}
                          className="min-h-11 sm:min-h-9"
                        >
                          {client.status === "ACTIVE" ? (
                            <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{client.status === "ACTIVE" ? "Desactivar" : "Activar"}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {/* Modal nativo <dialog> de ficha del cliente */}
      {detail && (
        <dialog
          ref={dialogRef}
          onClose={() => setDetail(null)}
          onClick={(event) => {
            if (event.target === dialogRef.current) {
              setDetail(null);
            }
          }}
          className="dialog-surface m-auto flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-md flex-col overflow-hidden rounded-3xl border border-brand-border bg-brand-white p-0 text-brand-ink shadow-2xl"
        >
          <div className="h-1 w-full shrink-0 bg-brand-blue" aria-hidden="true" />
          <div className="flex shrink-0 items-start justify-between gap-3 p-5 pb-3">
            <div className="min-w-0">
              <p className="m-0 text-xs font-extrabold uppercase tracking-wider text-brand-blue">
                Ficha de cliente
              </p>
              <h4 className="titular m-0 mt-1 truncate text-2xl text-brand-ink">{detail.name}</h4>
              <p className="m-0 mt-1 text-xs tabular-nums text-brand-ink/65">
                {detail.username ? `@${detail.username}` : "Sin usuario"}
                {detail.phone ? ` · ${detail.phone}` : ""}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              shape="xl"
              onClick={() => setDetail(null)}
              className="min-h-11 shrink-0 sm:min-h-9"
            >
              Cerrar
            </Button>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-5 pt-1">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-brand-border bg-brand-surface p-2.5">
                <p className="m-0 text-xs text-brand-ink/60">Visitas</p>
                <p className="titular m-0 mt-0.5 text-xl tabular-nums text-brand-ink">
                  {detail.completedCount}
                </p>
              </div>
              <div className="rounded-xl border border-brand-border bg-brand-surface p-2.5">
                <p className="m-0 text-xs text-brand-ink/60">No-show</p>
                <p className="titular m-0 mt-0.5 text-xl tabular-nums text-brand-red">
                  {detail.noShowCount}
                </p>
              </div>
              <div className="rounded-xl border border-brand-border bg-brand-surface p-2.5">
                <p className="m-0 text-xs text-brand-ink/60">Gasto</p>
                <p className="titular m-0 mt-0.5 text-lg tabular-nums text-brand-blue">
                  {formatMoney(detail.totalSpentCents)}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="m-0 text-xs font-extrabold uppercase tracking-wider text-brand-ink/65">
                Historial reciente
              </p>
              {detail.appointments.length === 0 ? (
                <p className="m-0 rounded-xl border border-dashed border-brand-border bg-brand-surface p-4 text-center text-xs text-brand-ink/65">
                  Sin citas registradas todavía.
                </p>
              ) : (
                <ul className="m-0 grid max-h-60 list-none gap-1.5 overflow-y-auto p-0 text-xs">
                  {detail.appointments.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-brand-border bg-brand-surface px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="m-0 truncate font-bold text-brand-ink">
                          {`${item.serviceName} · ${item.barberName}`}
                        </p>
                        <p className="m-0 tabular-nums text-brand-ink/60">
                          {`${formatDateTime(item.startsAt)} · ${STATUS_LABELS[item.status]}`}
                        </p>
                      </div>
                      <span className="shrink-0 font-black italic tabular-nums text-brand-blue">
                        {formatMoney(item.priceCents)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </dialog>
      )}

      <ConfirmDialog
        open={confirmToggle !== null}
        title={
          confirmToggle?.status === "ACTIVE"
            ? `¿Desactivar a ${confirmToggle.name}?`
            : `¿Activar a ${confirmToggle?.name ?? ""}?`
        }
        description={
          confirmToggle?.status === "ACTIVE"
            ? "Se revocarán sus sesiones activas y no podrá reservar hasta reactivarse. Sus citas históricas se conservan."
            : "El cliente podrá volver a iniciar sesión y agendar citas."
        }
        confirmLabel={confirmToggle?.status === "ACTIVE" ? "Sí, desactivar" : "Sí, activar"}
        tone={confirmToggle?.status === "ACTIVE" ? "danger" : "primary"}
        busy={confirmToggle !== null && busyId === confirmToggle.id}
        onConfirm={() => {
          if (confirmToggle) {
            void executeToggleStatus(confirmToggle);
          }
        }}
        onCancel={() => setConfirmToggle(null)}
      />
    </div>
  );
}
