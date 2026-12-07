# Spanish strings: style note

Maintainer decision (2026-11-15): every Spanish string in OpenAgenticFramework uses the informal
**tú** and **neutral Latin American Spanish**. Follow this note for every new or changed value in
`src/i18n/es.json`. Keys never change; only values do.

## Rules

- **Tú, never usted.** `Reemplaza la clave`, `tu cuenta`, `Escribe el código`. A third-person
  `su` is fine only when it refers to a thing (`Prueba su clave` = the provider's key).
- **Simple past for something that already happened**, not the present perfect:
  `expiró`, `Se cambió tu contraseña`, `Este servidor creó su clave maestra`.
- **Accents and Spanish punctuation always:** `¿…?`, `¡…!`, `…` (one character, never `...`).
- **Gender-neutral wording for people** when it reads naturally: `otra persona`,
  `quien opera el servidor`, `una persona propietaria`.
- Product names, commands and placeholders stay as they are (`oaf-admin setup-link`, `{name}`).
  Every placeholder in `en.json` must appear in the Spanish value (`i18n.test.ts` checks this).

## Term choices

| English | Use | Not |
|---|---|---|
| add | agregar | añadir |
| expired | expiró | ha caducado, caducó |
| enter / type (a code) | escribir | ingresar, introducir |
| start (a run, an engine) | iniciar, Iniciando | arrancar, Arrancando |
| app | aplicación | app |
| email (field label) | Correo electrónico | Correo |
| not yet (empty states) | Aún no hay … | Todavía no hay … |
| the server operator | quien opera el servidor | el operador |
| another member | otra persona | otro miembro |
| reach (an address) | conectarse a | alcanzar |
| workspace | espacio de trabajo | tenant, inquilino |
| ID | ID | Id |
| pull request | solicitud de cambios | pull request |
| sealed box (where a run executes) | entorno aislado | caja sellada |
