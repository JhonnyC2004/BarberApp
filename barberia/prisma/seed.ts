import { PrismaClient, Role, UserStatus } from "@prisma/client";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  await prisma.user.upsert({
    where: { id: "admin-1" },
    update: {
      username: "admin",
      fullName: "Administrador",
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
    },
    create: {
      id: "admin-1",
      username: "admin",
      fullName: "Administrador",
      phone: "+593900000001",
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
    },
  });

  const barbers = [
    { id: "barber-1", username: "barbero1", fullName: "Barbero Uno", phone: "+593900000011" },
    { id: "barber-2", username: "barbero2", fullName: "Barbero Dos", phone: "+593900000012" },
    { id: "barber-3", username: "barbero3", fullName: "Barbero Tres", phone: "+593900000013" },
  ];

  for (const barber of barbers) {
    await prisma.user.upsert({
      where: { id: barber.id },
      update: {
        username: barber.username,
        fullName: barber.fullName,
        phone: barber.phone,
        role: Role.BARBER,
        status: UserStatus.ACTIVE,
      },
      create: {
        ...barber,
        role: Role.BARBER,
        status: UserStatus.ACTIVE,
      },
    });
  }

  await prisma.user.upsert({
    where: { id: "client-1" },
    update: {
      username: "cliente1",
      fullName: "Cliente Uno",
      role: Role.CLIENT,
      status: UserStatus.ACTIVE,
    },
    create: {
      id: "client-1",
      username: "cliente1",
      fullName: "Cliente Uno",
      phone: "+593900000021",
      role: Role.CLIENT,
      status: UserStatus.ACTIVE,
    },
  });

  const services = [
    { id: "svc-corte", name: "Corte de cabello", durationMin: 30, priceCents: 800 },
    { id: "svc-barba", name: "Arreglo de barba", durationMin: 15, priceCents: 500 },
  ];

  for (const service of services) {
    await prisma.service.upsert({
      where: { id: service.id },
      update: {
        name: service.name,
        durationMin: service.durationMin,
        priceCents: service.priceCents,
        active: true,
      },
      create: { ...service, active: true },
    });
  }

  console.log("[seed] datos base listos (admin, 3 barberos, 1 cliente, 2 servicios)");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error("[seed] error:", error);
    await prisma.$disconnect();
    process.exit(1);
  });
