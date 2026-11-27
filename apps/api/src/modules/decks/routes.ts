import type { FastifyInstance } from "fastify";
import { z } from "zod";

import type { DbHandle } from "../../lib/database.js";
import { DECK_FORMATS } from "../../lib/formats.js";
import {
  importArenaDecks,
  previewArenaDeckSync,
  type ArenaDeckSyncOptions
} from "../../services/arenaDeckSync.js";
import {
  analyzeDeck,
  findOwnedSwapsForDeckCard
} from "../../services/deckLens.js";
import {
  createDeck,
  deleteDeck,
  exportAllDecksForArena,
  exportDeckForArena,
  forkDeck,
  getDeck,
  importDeckFromText,
  listDecks,
  previewDeckTextImport,
  updateDeck,
  validateDeck
} from "../../services/decks.js";

type DeckRouteOptions = Pick<
  ArenaDeckSyncOptions,
  "playerLogPath" | "catalogSource" | "untappedBuild" | "untappedLocale"
>;

const deckCardSchema = z
  .object({
    cardId: z.string().min(1).max(500),
    quantity: z.number().int().positive().max(10_000),
    section: z.enum(["main", "sideboard", "commander"])
  })
  .strict();

const createDeckSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    format: z.enum(DECK_FORMATS),
    notes: z.string().max(20_000).optional().default(""),
    cards: z.array(deckCardSchema).max(10_000).optional()
  })
  .strict();

const updateDeckSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    format: z.enum(DECK_FORMATS).optional(),
    notes: z.string().max(20_000).optional(),
    isFavorite: z.boolean().optional(),
    cards: z.array(deckCardSchema).max(10_000).optional()
  })
  .strict();

const forkDeckSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional()
  })
  .strict();

const importDeckTextPreviewSchema = z
  .object({
    format: z.enum(DECK_FORMATS).optional().default("standard"),
    text: z.string().min(1).max(100_000)
  })
  .strict();

const importDeckTextSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    format: z.enum(DECK_FORMATS),
    text: z.string().min(1).max(100_000),
    notes: z.string().max(20_000).optional().default("")
  })
  .strict();

const deckParamsSchema = z.object({ id: z.string().min(1).max(500) });
const deckSwapParamsSchema = z.object({
  id: z.string().min(1).max(500),
  cardId: z.string().min(1).max(500)
});
const deckSwapQuerySchema = z.object({
  ownedOnly: z
    .string()
    .optional()
    .transform((value) => (value === undefined ? true : value === "true"))
});
const arenaDeckSyncSchema = z
  .object({
    includeStarterDecks: z.boolean().optional().default(false)
  })
  .strict();

export const registerDeckRoutes = (
  app: FastifyInstance,
  db: DbHandle,
  options: DeckRouteOptions = {}
) => {
  app.get("/api/decks", async () => ({
    items: listDecks(db)
  }));

  app.post("/api/decks/imports/arena-log/preview", async (request) => {
    const input = arenaDeckSyncSchema.parse(request.body ?? {});
    return previewArenaDeckSync(db, {
      ...options,
      includeStarterDecks: input.includeStarterDecks
    });
  });

  app.post("/api/decks/imports/arena-log", async (request) => {
    const input = arenaDeckSyncSchema.parse(request.body ?? {});
    return importArenaDecks(db, {
      ...options,
      includeStarterDecks: input.includeStarterDecks
    });
  });

  app.post("/api/decks/import-text/preview", async (request) => {
    const input = importDeckTextPreviewSchema.parse(request.body);
    return previewDeckTextImport(db, input.text, input.format);
  });

  app.post("/api/decks/import-text", async (request) => {
    const input = importDeckTextSchema.parse(request.body);
    return importDeckFromText(db, input);
  });

  app.get("/api/decks/exports/arena", async () =>
    exportAllDecksForArena(db)
  );

  app.post("/api/decks", async (request) => {
    const input = createDeckSchema.parse(request.body);
    return createDeck(db, input);
  });

  app.get("/api/decks/:id", async (request, reply) => {
    const params = deckParamsSchema.parse(request.params);
    const deck = getDeck(db, params.id);
    if (!deck) {
      return reply.code(404).send({ error: "Deck not found" });
    }
    return deck;
  });

  app.patch("/api/decks/:id", async (request, reply) => {
    const params = deckParamsSchema.parse(request.params);
    const input = updateDeckSchema.parse(request.body);
    const deck = updateDeck(db, params.id, input);
    if (!deck) {
      return reply.code(404).send({ error: "Deck not found" });
    }
    return deck;
  });

  app.post("/api/decks/:id/fork", async (request, reply) => {
    const params = deckParamsSchema.parse(request.params);
    const input = forkDeckSchema.parse(request.body ?? {});
    const forked = forkDeck(db, params.id, input);
    if (!forked) {
      return reply.code(404).send({ error: "Deck not found" });
    }
    return forked;
  });

  app.delete("/api/decks/:id", async (request, reply) => {
    const params = deckParamsSchema.parse(request.params);
    const deleted = deleteDeck(db, params.id);
    if (!deleted) {
      return reply.code(404).send({ error: "Deck not found" });
    }
    return { deleted: true, id: params.id };
  });

  app.get("/api/decks/:id/analyze", async (request, reply) => {
    const params = deckParamsSchema.parse(request.params);
    const analysis = analyzeDeck(db, params.id);
    if (!analysis) {
      return reply.code(404).send({ error: "Deck not found" });
    }
    return analysis;
  });

  app.get("/api/decks/:id/swaps/:cardId", async (request, reply) => {
    const params = deckSwapParamsSchema.parse(request.params);
    const query = deckSwapQuerySchema.parse(request.query);
    const result = findOwnedSwapsForDeckCard(db, params.id, params.cardId, {
      ownedOnly: query.ownedOnly
    });
    if (!result) {
      return reply.code(404).send({ error: "Deck or card not found" });
    }
    return result;
  });

  app.post("/api/decks/:id/validate", async (request, reply) => {
    const params = deckParamsSchema.parse(request.params);
    const validation = validateDeck(db, params.id);
    if (!validation) {
      return reply.code(404).send({ error: "Deck not found" });
    }
    return validation;
  });

  app.get("/api/decks/:id/export/arena", async (request, reply) => {
    const params = deckParamsSchema.parse(request.params);
    const exportPayload = exportDeckForArena(db, params.id);
    if (!exportPayload) {
      return reply.code(404).send({ error: "Deck not found" });
    }
    return exportPayload;
  });
};
