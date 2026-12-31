import { Pencil, Power, Scissors } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { ServiceDto } from "../../../../shared/contracts";
import { api } from "../../api";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  MoneyInput,
  Spinner,
  formatCentsToUsdInput,
  parseUsdToCents,
} from "../../components/ui";
import { noticeFromError, type Notice } from "../../errors";
import { formatMoney } from "../../format";

const INPUT_CLASS =
  "min-h-11 w-full rounded-xl border border-brand-control-border bg-brand-white px-3 py-2 text-sm text-brand-ink focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20 disabled:cursor-not-allowed disabled:opacity-55 sm:min-h-9";

export function ServicesPanel() {
  const [services, setServices] = useState<ServiceDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [durationMin, setDurationMin] = useState("30");
  const [priceRaw, setPriceRaw] = useState("8.00");
  const [priceError, setPriceError] = useState<string | null>(null);
  const [active, setActive] = useState(true);
  const [confirmToggle, setConfirmToggle] = useState<ServiceDto | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setServices((await api.adminServices()).services);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload().catch((error: unknown) => {
      setNotice(noticeFromError(error, "No se pudo cargar los servicios"));
    });
  }, [reload]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setDurationMin("30");
    setPriceRaw("8.00");
    setPriceError(null);
    setActive(true);
  }

  function pick(service: ServiceDto) {
    setEditingId(service.id);
    setName(service.name);
    setDurationMin(String(service.durationMin));
    setPriceRaw(formatCentsToUsdInput(service.priceCents));
    setPriceError(null);
    setActive(service.active);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedCents = parseUsdToCents(priceRaw);
    if (parsedCents === null) {
      setPriceError("Ingresa un precio válido en USD (máximo 2 decimales, sin negativos).");
      return;
    }

    const body = {
      name,
      durationMin: Number(durationMin),
      priceCents: parsedCents,
      active,
    };
    setBusyId(editingId ?? "new");
    setNotice(null);
    setPriceError(null);
    try {
      if (editingId) {
        await api.updateService(editingId, body);
      } else {
        await api.createService(body);
      }
      resetForm();
      await reload();
      setNotice({ kind: "success", text: "Servicio guardado correctamente." });
    } catch (error) {
      setNotice(noticeFromError(error, "No se pudo guardar el servicio"));
    } finally {
      setBusyId(null);
    }
  }

  async function executeToggle(service: ServiceDto) {
    setBusyId(service.id);
    setNotice(null);
    try {
      await api.updateService(service.id, { active: !service.active });
      setConfirmToggle(null);
      await reload();
      setNotice({
        kind: "success",
        text: `Servicio ${service.active ? "desactivado" : "activado"}.`,
      });
    } catch (error) {
      setConfirmToggle(null);
      setNotice(noticeFromError(error, "No se pudo cambiar el servicio"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card
        padding="none"
        className="space-y-4 rounded-2xl p-3.5 shadow-[var(--shadow-card)] sm:p-5"
      >
        <div className="flex items-center gap-2">
          <Scissors className="h-5 w-5 text-brand-blue" aria-hidden="true" />
          <h3 className="m-0 text-base font-extrabold tracking-tight text-brand-ink sm:text-xl">
            Servicios
          </h3>
        </div>

        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void submit(event)}>
          <label className="grid gap-1 text-sm font-medium text-brand-ink">
            <span>Nombre</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="ej. Corte clásico"
              required
              className={INPUT_CLASS}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium text-brand-ink">
            <span>Duración (min)</span>
            <input
              type="number"
              min={15}
              max={30}
              value={durationMin}
              onChange={(event) => setDurationMin(event.target.value)}
              required
              className={INPUT_CLASS}
            />
          </label>
          <MoneyInput
            label="Precio (USD)"
            value={priceRaw}
            onChange={(raw, cents) => {
              setPriceRaw(raw);
              if (cents !== null) {
                setPriceError(null);
              }
            }}
            onBlur={() => {
              const cents = parseUsdToCents(priceRaw);
              if (cents !== null) {
                setPriceRaw(formatCentsToUsdInput(cents));
                setPriceError(null);
              }
            }}
            error={priceError}
            helperText="Se guarda en centavos exactos (ej. 8.50 → 850)."
            required
            disabled={busyId !== null}
          />
          <div className="flex items-center pt-1 sm:pt-6">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-brand-ink sm:min-h-9">
              <input
                type="checkbox"
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
                className="h-4 w-4 rounded border-brand-control-border accent-brand-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
              />
              <span>Activo para nuevas reservas</span>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <Button
              type="submit"
              variant="primary"
              shape="xl"
              loading={busyId === (editingId ?? "new")}
              disabled={busyId !== null}
              className="min-h-11 w-full sm:min-h-10 sm:w-auto"
            >
              {editingId ? "Guardar cambios" : "Crear servicio"}
            </Button>
            {editingId && (
              <Button
                type="button"
                variant="secondary"
                shape="xl"
                onClick={resetForm}
                disabled={busyId !== null}
                className="min-h-11 w-full sm:min-h-10 sm:w-auto"
              >
                Cancelar edición
              </Button>
            )}
          </div>
        </form>
      </Card>

      {notice && (
        <Alert variant={notice.kind === "error" ? "error" : "success"} details={notice.details}>
          {notice.text}
        </Alert>
      )}

      {loading && services.length === 0 ? (
        <Card padding="lg" className="flex items-center justify-center rounded-2xl">
          <Spinner label="Cargando servicios..." />
        </Card>
      ) : (
        <ul className="stagger-list m-0 grid list-none gap-3 p-0">
          {services.map((service) => (
            <li key={service.id}>
              <Card
                padding="sm"
                className="rounded-2xl shadow-[var(--shadow-card)] transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm font-extrabold uppercase tracking-tight text-brand-ink">
                        {service.name}
                      </strong>
                      <Badge variant={service.active ? "blue" : "red"}>
                        {service.active ? "Activo" : "Inactivo"}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-md border border-brand-border bg-brand-surface px-2 py-0.5 font-semibold tabular-nums text-brand-ink/80">
                        {`${service.durationMin} min`}
                      </span>
                      <span className="text-lg font-black italic tabular-nums text-brand-blue">
                        {formatMoney(service.priceCents)}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                    <Button
                      variant="secondary"
                      size="sm"
                      shape="xl"
                      disabled={busyId !== null}
                      onClick={() => pick(service)}
                      className="min-h-11 sm:min-h-9"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Editar
                    </Button>
                    <Button
                      variant={service.active ? "danger" : "primary"}
                      size="sm"
                      shape="xl"
                      loading={busyId === service.id}
                      disabled={busyId !== null}
                      onClick={() => setConfirmToggle(service)}
                      className="min-h-11 sm:min-h-9"
                    >
                      <Power className="h-3.5 w-3.5" aria-hidden="true" />
                      {service.active ? "Desactivar" : "Activar"}
                    </Button>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={confirmToggle !== null}
        title={
          confirmToggle?.active
            ? `¿Desactivar "${confirmToggle.name}"?`
            : `¿Activar "${confirmToggle?.name ?? ""}"?`
        }
        description={
          confirmToggle?.active
            ? "Dejará de ofrecerse para nuevas reservas. Las citas ya agendadas conservan su precio y duración."
            : "Volverá a estar disponible en el catálogo para nuevas reservas."
        }
        confirmLabel={confirmToggle?.active ? "Sí, desactivar" : "Sí, activar"}
        tone={confirmToggle?.active ? "danger" : "primary"}
        busy={confirmToggle !== null && busyId === confirmToggle.id}
        onConfirm={() => {
          if (confirmToggle) {
            void executeToggle(confirmToggle);
          }
        }}
        onCancel={() => setConfirmToggle(null)}
      />
    </div>
  );
}
