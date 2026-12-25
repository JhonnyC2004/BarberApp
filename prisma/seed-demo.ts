import "dotenv/config";
import { createHash } from "node:crypto";
import { AppointmentStatus, ExpenseCategory, Role, UserStatus } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";
import { auth } from "../server/auth/auth.js";
import {
  addBusinessDays,
  businessDateInTimeZone,
  zonedDateTimeToUtc,
} from "../server/calendar/calendar.js";
import { prisma } from "../server/db/prisma.js";

const TZ = "America/Guayaquil";
const BUFFER_MIN = 5;
const CLIENT_PASSWORD = "cliente1234";

const DEMO_CLIENTS = [
  {
    username: "carlos.m",
    name: "Carlos Mendoza",
    phone: "+593991234561",
    status: UserStatus.ACTIVE,
  },
  { username: "mateo.v", name: "Mateo Vera", phone: "+593991234562", status: UserStatus.ACTIVE },
  { username: "diego.p", name: "Diego Paredes", phone: "+593991234563", status: UserStatus.ACTIVE },
  { username: "luis.s", name: "Luis Salazar", phone: "+593991234564", status: UserStatus.ACTIVE },
  { username: "jorge.t", name: "Jorge Torres", phone: "+593991234565", status: UserStatus.ACTIVE },
  {
    username: "sebastian.r",
    name: "Sebastián Ríos",
    phone: "+593991234566",
    status: UserStatus.ACTIVE,
  },
  {
    username: "andres.r",
    name: "Andrés Romero",
    phone: "+593991234567",
    status: UserStatus.INACTIVE,
  },
];

const DEMO_SERVICES = [
  { id: "svc-corte", name: "Corte de cabello", durationMin: 30, priceCents: 800 },
  { id: "svc-barba", name: "Arreglo de barba", durationMin: 15, priceCents: 500 },
  { id: "svc-combo", name: "Perfilado de cejas", durationMin: 15, priceCents: 400 },
  { id: "svc-afeitado", name: "Fade clásico", durationMin: 25, priceCents: 900 },
];

async function ensureClient(entry: (typeof DEMO_CLIENTS)[number]): Promise<string> {
  const email = `${entry.username}@barberia.local`;
  const existing = await prisma.user.findUnique({ where: { username: entry.username } });
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { name: entry.name, phone: entry.phone, role: Role.CLIENT, status: entry.status },
    });
    return existing.id;
  }

  const created = await auth.api.signUpEmail({
    body: {
      email,
      password: CLIENT_PASSWORD,
      name: entry.name,
      username: entry.username,
      phone: entry.phone,
    },
  });
  await prisma.session.deleteMany({ where: { userId: created.user.id } });
  await prisma.user.update({
    where: { id: created.user.id },
    data: { role: Role.CLIENT, status: entry.status },
  });
  const hasCred = await prisma.account.findFirst({
    where: { userId: created.user.id, providerId: "credential" },
  });
  if (!hasCred) {
    await prisma.account.create({
      data: {
        accountId: created.user.id,
        providerId: "credential",
        userId: created.user.id,
        password: await hashPassword(CLIENT_PASSWORD),
      },
    });
  }
  return created.user.id;
}

function monthDate(baseMonth: string, day: number): Date {
  const [y, m] = baseMonth.split("-").map(Number);
  const maxDay = new Date(Date.UTC(y ?? 2026, m ?? 12, 0)).getUTCDate();
  return new Date(Date.UTC(y ?? 2026, (m ?? 12) - 1, Math.min(day, maxDay)));
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function main(): Promise<void> {
  // 1. Asegurar servicios base y demo
  for (const svc of DEMO_SERVICES) {
    await prisma.service.upsert({
      where: { id: svc.id },
      update: {
        name: svc.name,
        durationMin: svc.durationMin,
        priceCents: svc.priceCents,
        active: true,
      },
      create: { ...svc, active: true },
    });
  }

  // 2. Recuperar admin y barberos del seed base
  const admin = await prisma.user.findUnique({ where: { username: "admin" } });
  const barbers = await prisma.user.findMany({
    where: { role: Role.BARBER, status: UserStatus.ACTIVE },
    orderBy: { name: "asc" },
  });
  if (!admin || barbers.length === 0) {
    throw new Error("Ejecuta primero `npm run db:seed` para crear admin y barberos.");
  }

  // 3. Crear clientes de prueba (incluye VIP, frecuentes, nuevo, en riesgo >30d e inactivo)
  const clientIds: Record<string, string> = {};
  for (const entry of DEMO_CLIENTS) {
    clientIds[entry.username] = await ensureClient(entry);
  }
  const baseClient = await prisma.user.findUnique({ where: { username: "cliente1" } });
  if (baseClient) {
    clientIds["cliente1"] = baseClient.id;
  }

  // 4. Cargar citas demo idempotentes (clave única `clientId + idempotencyKey`)
  const today = businessDateInTimeZone(new Date(), TZ);
  const slotTimes = ["08:30", "09:45", "11:00", "12:15", "14:00", "15:15"];

  interface PlannedAppt {
    key: string;
    dayOffset: number;
    barberIdx: number;
    clientUsername: string;
    serviceIdx: number;
    time: string;
    status: AppointmentStatus;
  }

  const planned: PlannedAppt[] = [];

  // Historial de últimos 45 días para gráficos semanales/mensuales/anuales y retención
  const activePool = ["carlos.m", "mateo.v", "jorge.t", "sebastian.r", "cliente1"];
  for (let d = -45; d <= -1; d += 1) {
    // Usar casi todos los días (saltando solo domingo cada 7 días)
    const dateStr = addBusinessDays(today, d);
    const [y, m, day] = dateStr.split("-").map(Number);
    const dow = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, day ?? 1)).getUTCDay();
    if (dow === 0) {
      continue;
    }

    // 2 a 4 citas repartidas en días pasados sin colisión
    const count = Math.abs(d) % 2 === 0 ? 3 : 2;
    for (let i = 0; i < count; i += 1) {
      const barberIdx = (Math.abs(d) + i) % barbers.length;
      const clientUsername =
        d >= -3 && i === 0
          ? "luis.s" // cliente nuevo esta semana
          : d <= -34 && i === 0
            ? "diego.p" // cliente en riesgo (> 30 días sin visita)
            : d <= -38 && i === 1
              ? "andres.r" // cliente inactivo histórico
              : activePool[(Math.abs(d) + i * 2) % activePool.length]!;
      const serviceIdx = (Math.abs(d) + i) % DEMO_SERVICES.length;
      const status: AppointmentStatus =
        d >= -4 && i === 1 && Math.abs(d) % 5 === 0
          ? AppointmentStatus.NO_SHOW
          : Math.abs(d) % 9 === 0 && i === 0
            ? AppointmentStatus.CANCELLED
            : AppointmentStatus.COMPLETED;

      // No duplicar Diego ni Andrés en días recientes para reflejar segmentos reales
      if ((clientUsername === "diego.p" || clientUsername === "andres.r") && d > -33) {
        continue;
      }

      planned.push({
        key: `demo-hist-${dateStr}-${barberIdx}-${i}`,
        dayOffset: d,
        barberIdx,
        clientUsername,
        serviceIdx,
        time: slotTimes[(barberIdx + i * 2) % slotTimes.length]!,
        status,
      });
    }
  }

  // Citas futuras (hoy y próximos 6 días) para agenda, proyección y `Mis citas`
  for (let d = 0; d <= 5; d += 1) {
    const dateStr = addBusinessDays(today, d);
    const items = d === 0 ? 3 : 2;
    for (let i = 0; i < items; i += 1) {
      const barberIdx = (d + i) % barbers.length;
      const clientUsername = i === 0 ? "cliente1" : activePool[(d + i) % activePool.length]!;
      const time =
        d === 0 ? ["15:00", "16:00", "13:30"][i]! : slotTimes[(d + i) % slotTimes.length]!;
      planned.push({
        key: `demo-fut-${dateStr}-${barberIdx}-${i}`,
        dayOffset: d,
        barberIdx,
        clientUsername,
        serviceIdx: (d + i) % DEMO_SERVICES.length,
        time,
        status: AppointmentStatus.CONFIRMED,
      });
    }
  }

  let createdAppointments = 0;
  for (const item of planned) {
    const barber = barbers[item.barberIdx]!;
    const clientId = clientIds[item.clientUsername];
    const svc = DEMO_SERVICES[item.serviceIdx]!;
    if (!clientId) {
      continue;
    }

    const exists = await prisma.appointment.findUnique({
      where: { clientId_idempotencyKey: { clientId, idempotencyKey: item.key } },
      select: { id: true },
    });
    if (exists) {
      continue;
    }

    const dateStr = addBusinessDays(today, item.dayOffset);
    const startsAt = zonedDateTimeToUtc(dateStr, item.time, TZ);
    const endsAt = new Date(startsAt.getTime() + svc.durationMin * 60_000);
    const blockedUntil = new Date(endsAt.getTime() + BUFFER_MIN * 60_000);

    try {
      await prisma.appointment.create({
        data: {
          clientId,
          barberId: barber.id,
          serviceId: svc.id,
          startsAt,
          endsAt,
          blockedUntil,
          durationMin: svc.durationMin,
          priceCents: svc.priceCents,
          status: item.status,
          cancelledAt: item.status === AppointmentStatus.CANCELLED ? startsAt : null,
          cancellationReason:
            item.status === AppointmentStatus.CANCELLED ? "Reprogramación demo" : null,
          idempotencyKey: item.key,
          idempotencyHash: createHash("sha256").update(item.key).digest("hex"),
        },
      });
      createdAppointments += 1;
    } catch (error) {
      // Solo se omite si choca contra una cita real existente (`btree_gist` 23P01).
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes("23P01") && !message.includes("appointments_no_overlap")) {
        throw error;
      }
    }
  }

  // 5. Cargar gastos del mes actual y del mes anterior (idempotentes por clave determinista)
  const currentMonth = today.slice(0, 7);
  const prevMonth = shiftMonth(currentMonth, -1);

  const demoExpenses: Array<{
    id: string;
    category: ExpenseCategory;
    description: string;
    amountCents: number;
    month: string;
    day: number;
    note: string;
  }> = [
    // Mes anterior
    {
      id: "demo-exp-prev-rent",
      category: ExpenseCategory.RENT,
      description: "Alquiler mensual del local",
      amountCents: 35000,
      month: prevMonth,
      day: 1,
      note: "Local planta baja",
    },
    {
      id: "demo-exp-prev-util",
      category: ExpenseCategory.UTILITIES,
      description: "Energía eléctrica y agua",
      amountCents: 6400,
      month: prevMonth,
      day: 5,
      note: "Planilla mes anterior",
    },
    {
      id: "demo-exp-prev-net",
      category: ExpenseCategory.INTERNET,
      description: "Internet fibra óptica 300 Mbps",
      amountCents: 3500,
      month: prevMonth,
      day: 6,
      note: "Pago mensual",
    },
    {
      id: "demo-exp-prev-payroll",
      category: ExpenseCategory.PAYROLL,
      description: "Comisiones barberos (mes anterior)",
      amountCents: 28000,
      month: prevMonth,
      day: 25,
      note: "Pago quincenal consolidado",
    },
    // Mes actual
    {
      id: "demo-exp-curr-rent",
      category: ExpenseCategory.RENT,
      description: "Alquiler mensual del local",
      amountCents: 35000,
      month: currentMonth,
      day: 1,
      note: "Local planta baja",
    },
    {
      id: "demo-exp-curr-util",
      category: ExpenseCategory.UTILITIES,
      description: "Energía eléctrica y agua",
      amountCents: 6850,
      month: currentMonth,
      day: 4,
      note: "Planilla mes actual",
    },
    {
      id: "demo-exp-curr-net",
      category: ExpenseCategory.INTERNET,
      description: "Internet fibra óptica 300 Mbps",
      amountCents: 3500,
      month: currentMonth,
      day: 5,
      note: "Pago mensual",
    },
    {
      id: "demo-exp-curr-tools",
      category: ExpenseCategory.TOOLS,
      description: "Máquina Wahl Magic Clip",
      amountCents: 11500,
      month: currentMonth,
      day: 10,
      note: "Reposición estación 2",
    },
    {
      id: "demo-exp-curr-supplies",
      category: ExpenseCategory.SUPPLIES,
      description: "Cuchillas, gel y toallas",
      amountCents: 4200,
      month: currentMonth,
      day: 14,
      note: "Stock mensual",
    },
    {
      id: "demo-exp-curr-mkt",
      category: ExpenseCategory.MARKETING,
      description: "Pauta local en Instagram",
      amountCents: 3000,
      month: currentMonth,
      day: 18,
      note: "Campaña de fin de año",
    },
    {
      id: "demo-exp-curr-payroll",
      category: ExpenseCategory.PAYROLL,
      description: "Comisiones barberos (quincena 1)",
      amountCents: 18500,
      month: currentMonth,
      day: 15,
      note: "3 barberos",
    },
  ];

  for (const exp of demoExpenses) {
    await prisma.expense.upsert({
      where: { id: exp.id },
      update: {
        category: exp.category,
        description: exp.description,
        amountCents: exp.amountCents,
        expenseDate: monthDate(exp.month, exp.day),
        note: exp.note,
      },
      create: {
        id: exp.id,
        category: exp.category,
        description: exp.description,
        amountCents: exp.amountCents,
        expenseDate: monthDate(exp.month, exp.day),
        note: exp.note,
        createdById: admin.id,
      },
    });
  }

  console.log(
    `Seed demo listo: ${DEMO_CLIENTS.length} clientes extra, ${createdAppointments} citas nuevas, ${demoExpenses.length} gastos.`,
  );
}

main()
  .catch((error) => {
    console.error("Error en seed-demo:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
