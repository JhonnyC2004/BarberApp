import { useCallback, useEffect, useState } from "react";
import type { AdminUserDto, UserStatusDto } from "../../../../shared/contracts";
import { api } from "../../api";
import { NoticeLine } from "../../components/Notice";
import { noticeFromError, type Notice } from "../../errors";

/** D1: alta/baja de cuentas por `User.status`, sin plugin `ban` de auth. */
export function StaffPanel({ adminId }: { adminId: string }) {
  const [users, setUsers] = useState<AdminUserDto[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setUsers((await api.adminUsers()).users);
  }, []);

  useEffect(() => {
    reload().catch((error: unknown) => {
      setNotice(noticeFromError(error, "No se pudo cargar el staff"));
    });
  }, [reload]);

  async function changeStatus(user: AdminUserDto, status: UserStatusDto) {
    setBusyId(user.id);
    setNotice(null);
    try {
      await api.updateUserStatus(user.id, status);
      await reload();
      setNotice({ kind: "success", text: `${user.name} ahora está ${status}` });
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo cambiar el estado de la cuenta"));
      await reload().catch(() => undefined);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-section">
      <h3>Usuarios y staff</h3>
      {users.length === 0 ? (
        <p>No hay usuarios para mostrar.</p>
      ) : (
        <ul className="appointments">
          {users.map((user) => {
            const isSelf = user.id === adminId;
            return (
              <li key={user.id}>
                <strong>{user.name}</strong>
                <span>{user.username ?? user.id.slice(0, 8)}</span>
                <span>{user.role}</span>
                <span className={`status ${user.status.toLowerCase()}`}>{user.status}</span>
                {!isSelf && (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() =>
                      void changeStatus(user, user.status === "ACTIVE" ? "INACTIVE" : "ACTIVE")
                    }
                  >
                    {user.status === "ACTIVE" ? "Desactivar" : "Activar"}
                  </button>
                )}
                {isSelf && <span className="client-ref">Tu cuenta</span>}
              </li>
            );
          })}
        </ul>
      )}
      <NoticeLine notice={notice} />
    </div>
  );
}
