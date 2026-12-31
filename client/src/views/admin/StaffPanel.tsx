import { ShieldCheck, UserCheck, Users, UserX } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { AdminUserDto } from "../../../../shared/contracts";
import { api } from "../../api";
import { barberInitials } from "../../booking";
import {
  Alert,
  Badge,
  BarberAvatar,
  Button,
  Card,
  ConfirmDialog,
  Spinner,
  type BadgeVariant,
} from "../../components/ui";
import { noticeFromError, type Notice } from "../../errors";

const ROLE_BADGE: Record<AdminUserDto["role"], BadgeVariant> = {
  ADMIN: "dark",
  BARBER: "blue",
  CLIENT: "neutral",
};

export function StaffPanel({ adminId }: { adminId: string }) {
  const [users, setUsers] = useState<AdminUserDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmToggle, setConfirmToggle] = useState<AdminUserDto | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setUsers((await api.adminUsers("staff")).users);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload().catch((error: unknown) => {
      setNotice(noticeFromError(error, "No se pudo cargar el listado de usuarios"));
    });
  }, [reload]);

  async function executeToggleStatus(user: AdminUserDto) {
    const next = user.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    setBusyId(user.id);
    setNotice(null);
    try {
      await api.updateUserStatus(user.id, next);
      setConfirmToggle(null);
      await reload();
      setNotice({
        kind: "success",
        text:
          next === "INACTIVE"
            ? "Usuario desactivado y sesiones revocadas."
            : "Usuario activado correctamente.",
      });
    } catch (error) {
      setConfirmToggle(null);
      setNotice(noticeFromError(error, "No se pudo actualizar el estado"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card
        padding="none"
        className="space-y-1.5 rounded-2xl p-3.5 shadow-[var(--shadow-card)] sm:p-5"
      >
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-brand-blue" aria-hidden="true" />
          <h3 className="m-0 text-base font-extrabold tracking-tight text-brand-ink sm:text-xl">
            Staff del local
          </h3>
        </div>
        <p className="m-0 hidden text-xs text-brand-ink/70 sm:block">
          Exclusivamente cuentas <strong>ADMIN</strong> y <strong>BARBER</strong>. Los clientes se
          gestionan desde la pestaña <em>Clientes</em>.
        </p>
      </Card>

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          {notice.text}
        </Alert>
      )}

      {loading && users.length === 0 ? (
        <Card padding="lg" className="flex items-center justify-center rounded-2xl">
          <Spinner label="Cargando usuarios..." />
        </Card>
      ) : (
        <ul className="stagger-list m-0 grid list-none gap-3 p-0">
          {users.map((user) => {
            const isSelf = user.id === adminId;
            const isBusy = busyId === user.id;

            return (
              <li key={user.id}>
                <Card
                  padding="sm"
                  className="rounded-2xl shadow-[var(--shadow-card)] transition-transform duration-150 hover:-translate-y-0.5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      {user.role === "BARBER" ? (
                        <BarberAvatar
                          barberId={user.id}
                          name={user.name}
                          className="size-11 rounded-xl border border-brand-border"
                          fallbackClassName="bg-brand-ink text-sm font-black italic text-brand-white"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className={`grid size-11 shrink-0 place-items-center rounded-xl text-sm font-black italic ${
                            user.role === "ADMIN"
                              ? "bg-brand-ink text-brand-white"
                              : "bg-brand-surface text-brand-ink/70 border border-brand-border"
                          }`}
                        >
                          {barberInitials(user.name)}
                        </span>
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-sm font-extrabold text-brand-ink">
                            {user.name}
                          </strong>
                          <Badge variant={ROLE_BADGE[user.role]}>
                            {user.role === "ADMIN" ? "Admin" : "Barbero"}
                          </Badge>
                          {user.status === "INACTIVE" && <Badge variant="red">Inactivo</Badge>}
                          {isSelf && (
                            <Badge variant="dark">
                              <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                              Tu cuenta
                            </Badge>
                          )}
                        </div>
                        <p className="m-0 text-xs text-brand-ink/65">
                          {user.username ? `@${user.username}` : "Sin usuario"}
                        </p>
                      </div>
                    </div>

                    {!isSelf && (
                      <div className="flex items-center gap-2">
                        <Button
                          variant={user.status === "ACTIVE" ? "danger" : "primary"}
                          size="sm"
                          shape="xl"
                          loading={isBusy}
                          disabled={busyId !== null}
                          onClick={() => setConfirmToggle(user)}
                          className="min-h-11 w-full sm:min-h-9 sm:w-auto"
                        >
                          {user.status === "ACTIVE" ? (
                            <>
                              <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                              Desactivar
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Activar
                            </>
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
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
            ? "Se revocarán todas sus sesiones activas y no podrá iniciar sesión ni recibir nuevas reservas. Sus citas existentes se conservan."
            : "El usuario volverá a poder iniciar sesión y operar con normalidad."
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
