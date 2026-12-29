// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The ready-made templates of `FakeApi` (oaf-api#92): three, as the service ships them, cut to what the form draws. */
import type { components } from "./schema";

type Schemas = components["schemas"];

export interface StartersHost {
  may(action: string): boolean;
  json(body: unknown, status?: number): Response;
  error(status: number, code: string, details?: Record<string, unknown>): Response;
  draftWorkflow(name: string): string;
  /** Makes the starter's agent with a free robot: `seed` when free (`UseStarterRequest.avatar_seed`). */
  draftAgent(name: string, seed?: string): { id: string; name: string; state: string; avatar_seed: string };
}

const both = (en: string, es: string) => ({ en, es });

export const FAKE_NEWSLETTER: Schemas["Starter"] = {
  slug: "newsletter",
  kind: "workflow",
  title: both("Newsletter", "Boletín"),
  summary: both("Reads your RSS feeds daily and emails you an issue.", "Lee tus fuentes RSS cada día y te envía un boletín."),
  fields: [
    { name: "name", kind: "text", label: both("Name", "Nombre"), required: true, connection_kinds: [] },
    { name: "feeds", kind: "url_list", label: both("RSS feeds", "Fuentes RSS"), help: both("One per line.", "Una por línea."), required: true, max_items: 10, connection_kinds: [] },
    { name: "send_at", kind: "time", label: both("Time of day", "Hora del día"), required: true, connection_kinds: [] },
    { name: "time_zone", kind: "time_zone", label: both("Time zone", "Zona horaria"), required: true, connection_kinds: [] },
    { name: "to", kind: "email_list", label: both("Send to", "Enviar a"), required: true, max_items: 50, connection_kinds: [] },
    { name: "connection_id", kind: "connection", label: both("Email account", "Cuenta de correo"), required: true, connection_kinds: ["gmail", "imap_smtp"] },
    { name: "auto_send", kind: "switch", label: both("Send without asking me", "Enviar sin preguntarme"), required: false, connection_kinds: [] },
  ],
};

/** One that makes an agent only, and has something to do before publishing it. */
export const FAKE_DOCUMENTS: Schemas["Starter"] = {
  slug: "answers-from-documents",
  kind: "agent",
  title: both("Answers from my documents", "Respuestas de mis documentos"),
  summary: both("Answers questions from the files you give it.", "Responde preguntas con los archivos que le des."),
  before_publish: both("Add your files under Knowledge first.", "Primero agrega tus archivos en Conocimiento."),
  fields: [{ name: "name", kind: "text", label: both("Name", "Nombre"), required: true, connection_kinds: [] }],
};

/** One that needs the person's own key for an outside service (oaf-ui#78), and makes no agent. */
export const FAKE_LEADS: Schemas["Starter"] = {
  slug: "lead-finder",
  kind: "workflow",
  title: both("Lead finder", "Buscador de clientes"),
  summary: both("Finds businesses in the cities you pick.", "Encuentra negocios en las ciudades que elijas."),
  fields: [
    { name: "name", kind: "text", label: both("Name", "Nombre"), required: true, connection_kinds: [] },
    {
      name: "connection_id",
      kind: "connection",
      label: both("Maps key", "Clave de Maps"),
      help: both("Your own key.", "Tu propia clave."),
      required: true,
      connection_kinds: ["http_api_key"],
      key_connection: {
        service: "Maps",
        key_url: "https://maps.example/keys",
        kind: "http_api_key",
        base_url: "https://public.maps.example",
        header_name: "x-api-key",
        limits: [
          { method: "GET", path: "/v1/me", query_keys: [] },
          { method: "GET", path: "/v1/places", query_keys: ["limit", "text"] },
        ],
      },
    },
  ],
};

export class FakeStarters {
  items: Schemas["Starter"][] = [FAKE_NEWSLETTER, FAKE_DOCUMENTS, FAKE_LEADS];
  /** The robot seed the last `useStarter` proposed, or `null` for none. */
  lastSeed: string | null = null;
  /** The next `useStarter` is refused with these details. */
  refuseNext: { field: string; reason: string } | null = null;

  /** The agent the next `useStarter` finds already made, instead of making one. */
  existing: { id: string; name: string; state: string; avatar_seed?: string } | null = null;

  constructor(private readonly host: StartersHost) {}

  route(req: { method: string; body: unknown }, path: string): Response | null {
    const h = this.host;
    if (path === "/v1/starters" && req.method === "GET") return h.json({ items: this.items });
    const use = /^\/v1\/starters\/([^/]+)\/use$/.exec(path);
    if (!use || req.method !== "POST") return null;
    if (!h.may("workflow.edit")) return h.error(403, "auth.forbidden");
    const starter = this.items.find((s) => s.slug === use[1]);
    if (!starter) return h.error(404, "request.not_found");
    if (this.refuseNext) {
      const details = this.refuseNext;
      this.refuseNext = null;
      return h.error(422, "request.validation", details);
    }
    const { values, avatar_seed } = req.body as Schemas["UseStarterRequest"];
    this.lastSeed = avatar_seed ?? null;
    const workflow_id = starter.kind === "workflow" ? h.draftWorkflow(String(values.name)) : null;
    // The proposed robot is for a starter that makes one agent only (ignored otherwise, as the service does).
    const agent = starter.slug === FAKE_LEADS.slug ? null : (this.existing ?? h.draftAgent(`${String(values.name)}: feed reader`, starter.kind === "agent" ? avatar_seed : undefined));
    const agents = agent ? [{ id: agent.id, name: agent.name, state: agent.state, reused: agent === this.existing, avatar_seed: agent.avatar_seed ?? agent.id }] : [];
    return h.json({ workflow_id, agent_ids: agents.map((a) => a.id), agents }, 201);
  }
}
