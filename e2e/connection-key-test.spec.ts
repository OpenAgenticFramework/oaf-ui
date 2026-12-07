// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A generic Web API connection's test, in a real browser against `FakeApi` (OpenAgenticFramework#757):
 * an address that answers without a key never reads "Working"; it says the key was not checked and
 * what to do, and doing it (a GET request that needs the key) makes the next test check the key and
 * refuse a wrong one. In English and in Spanish.
 *
 * The fake answers as the service does: a `public.` host's root needs no key, any other path there
 * does, and a stored secret containing `wrong` is refused (`src/api/fake.connections.ts`).
 */
import { expect, test, type Page } from "@playwright/test";
import { axe } from "./helpers";

const HARNESS = "/ds-gallery.html";
/** A deliberately wrong token, never a real one; it must appear in nothing the page shows. */
const WRONG = "sk-e2e-deliberately-wrong-757";

const WORDS = {
  en: {
    add: "Add a connection",
    service: "Service",
    kind: "Web API (bearer token)",
    name: "Name",
    address: "Address",
    token: "Token",
    save: "Save and continue",
    test: "Test",
    title: "Router answered, but its key was not checked",
    badge: "Key not checked",
    working: "Working",
    body: "Reached the service; the key was not checked. The test asked an address that answers without a key, so it cannot tell a right key from a wrong one. The test asks the first GET request in the list of requests this connection may make: make that one a request that needs the key, then test again.",
    path: "Path",
    addRequest: "Add this request",
    saveRequests: "Save the requests",
    saved: "The requests Router may make are saved.",
    again: "Test again",
    refused: "The service refused the key or password. Check it and try again.",
  },
  es: {
    add: "Añadir una conexión",
    service: "Servicio",
    kind: "API web (token bearer)",
    name: "Nombre",
    address: "Dirección",
    token: "Token",
    save: "Guardar y seguir",
    test: "Probar",
    title: "Router respondió, pero su clave no se comprobó",
    badge: "Clave sin comprobar",
    working: "Funciona",
    body: "Se llegó al servicio; la clave no se comprobó. La prueba pidió una dirección que responde sin clave, así que no distingue una clave correcta de una incorrecta. La prueba hace la primera petición GET de la lista de peticiones que puede hacer esta conexión: haz que esa sea una petición que necesite la clave y vuelve a probar.",
    path: "Ruta",
    addRequest: "Añadir esta petición",
    saveRequests: "Guardar las peticiones",
    saved: "Las peticiones que Router puede hacer están guardadas.",
    again: "Volver a probar",
    refused: "El servicio rechazó la clave o la contraseña. Revísala e inténtalo de nuevo.",
  },
} as const;

async function addBearer(page: Page, w: (typeof WORDS)["en" | "es"], lang: string) {
  await page.goto(`${HARNESS}?screens&connections&at=${encodeURIComponent("/connections/services")}&theme=light${lang === "es" ? "&lang=es" : ""}`);
  await page.getByRole("button", { name: w.add }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: w.service }).click();
  await page.getByRole("option", { name: w.kind }).click();
  await dialog.getByLabel(w.name, { exact: true }).fill("Router");
  await dialog.getByLabel(w.address).fill("https://public.example.test");
  await dialog.getByLabel(w.token).fill(WRONG);
  await dialog.getByRole("button", { name: w.save }).click();
  await dialog.getByRole("button", { name: w.test, exact: true }).click();
  return dialog;
}

for (const lang of ["en", "es"] as const) {
  const w = WORDS[lang];
  test(`a wrong token on a public address says the key was not checked, then is refused on a path that needs it (${lang})`, async ({ page }) => {
    const dialog = await addBearer(page, w, lang);

    await expect(dialog.getByRole("heading", { name: w.title })).toBeVisible();
    await expect(dialog.getByText(w.badge, { exact: true })).toBeVisible();
    await expect(dialog.getByText(w.body)).toBeVisible();
    await expect(dialog.getByText(w.working, { exact: true })).toHaveCount(0);
    expect(await axe(page, '[role="dialog"]')).toEqual([]);

    await dialog.getByLabel(w.path).fill("/api/v1/key");
    await dialog.getByRole("button", { name: w.addRequest }).click();
    await dialog.getByRole("button", { name: w.saveRequests }).click();
    await expect(dialog.getByText(w.saved)).toBeVisible();
    await dialog.getByRole("button", { name: w.again }).click();

    await expect(dialog.getByRole("alert")).toContainText(w.refused);
    expect(await page.content()).not.toContain(WRONG);
  });
}
