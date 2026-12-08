import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { accesoBloqueado, apuntarFallo, borrarFallos } from "@/lib/limite-intentos";
import { hasDb } from "./helpers";

describe.skipIf(!hasDb)("límite de intentos de acceso", () => {
  const email = `limite.${crypto.randomUUID()}@example.com`;
  const ip = () => `prueba-${crypto.randomUUID()}`;

  afterAll(() => borrarFallos(email));

  it("se ejecuta con app_user, como en producción", async () => {
    const [fila] = await prisma.$queryRaw<{ u: string }[]>`SELECT current_user::text AS u`;
    expect(fila.u).toBe("app_user");
  });

  it("bloquea el email al quinto fallo y no antes, aunque cambie la IP", async () => {
    for (let n = 0; n < 4; n++) await apuntarFallo(email, ip());
    expect(await accesoBloqueado(email, ip())).toBe(false);
    await apuntarFallo(email, ip());
    expect(await accesoBloqueado(email, ip())).toBe(true);
  });

  it("otro email no queda bloqueado", async () => {
    expect(await accesoBloqueado(`otro.${crypto.randomUUID()}@example.com`, ip())).toBe(false);
  });
});
