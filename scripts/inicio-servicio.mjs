// Añade sites.starts_on (hay que pasarlo ANTES de desplegar el código que la usa),
// pone el nombre legal de Dependalium y el inicio del servicio de Numància.
// Se puede repetir sin problema. Uso: node --env-file=.env.production scripts/inicio-servicio.mjs
import { PrismaClient } from "@prisma/client";

const EMPRESA = "5663b033-90c9-4e95-8db0-442a49be36e7";
const CENTRO = "cmxegq6jc0001js08to2s5k8j";
const NOMBRE = "Dependalium Global Services, S.L.";
const INICIO = "2027-01-01";

const p = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL, log: [] });
try {
  await p.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '5s'`);
    await tx.$executeRawUnsafe(`ALTER TABLE sites ADD COLUMN IF NOT EXISTS starts_on TEXT`);
    await tx.$queryRaw`SELECT set_config('app.current_company', ${EMPRESA}, true)`;
    // Solo si sigue el nombre antiguo y la fecha está vacía: no pisa cambios hechos a mano.
    await tx.$executeRaw`UPDATE companies SET name = ${NOMBRE}, updated_at = now() WHERE id = ${EMPRESA} AND lower(name) = 'dependalium'`;
    await tx.$executeRaw`UPDATE sites SET starts_on = ${INICIO} WHERE id = ${CENTRO} AND company_id = ${EMPRESA} AND starts_on IS NULL`;
    const [c] = await tx.$queryRaw`SELECT name FROM companies WHERE id = ${EMPRESA}`;
    const [s] = await tx.$queryRaw`SELECT name, starts_on FROM sites WHERE id = ${CENTRO}`;
    console.log("Columna de inicio del servicio: lista.");
    console.log("Empresa:", c?.name ?? "(no está en esta base)");
    console.log("Centro:", s ? `${s.name}, empieza el ${s.starts_on}` : "(no está en esta base)");
    const bien = c?.name === NOMBRE && s?.starts_on === INICIO;
    console.log(bien ? "BIEN: todo hecho." : "OJO: revisa los datos de arriba.");
  });
} catch (e) {
  console.log("No se ha cambiado nada:", e.code ?? e.name, e.meta?.message ?? "");
  process.exitCode = 1;
} finally {
  await p.$disconnect();
}
