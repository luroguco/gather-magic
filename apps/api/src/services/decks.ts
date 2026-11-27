import { randomUUID } from "node:crypto";
import type { DbHandle } from "../lib/database.js";
import {
  DECK_FORMATS,
  type DeckFormat
} from "../lib/formats.js";
import type { DeckCardInput, DeckRecord } from "../lib/types.js";
import {
  isBasicLand,
  validateDeckCandidate,
  type DeckRuleCardEntry
} from "./deckRules.js";

const validSections = new Set<DeckCardInput["section"]>(["main", "sideboard", "commander"]);
const COLOR_ORDER = ["W", "U", "B", "R", "G"] as const;

class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const parseStringArray = (value: unknown): string[] => {
  if (typeof value !== "string" || !value) {
    return [];
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
};

const parseStringRecord = (value: unknown): Record<string, string> => {
  if (typeof value !== "string" || !value) {
    return {};
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string"
      )
    );
  } catch {
    return {};
  }
};

const parseMechanicsArray = (
  value: unknown
): Array<{ slug: string; label: string; type: "keyword" | "derived" }> => {
  if (typeof value !== "string" || !value) {
    return [];
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter(
        (item): item is { slug: string; label: string; type: "keyword" | "derived" } =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as { slug?: unknown }).slug === "string" &&
          typeof (item as { label?: unknown }).label === "string"
      )
      .map((item) => ({
        slug: item.slug,
        label: item.label,
        type: item.type === "derived" ? "derived" : "keyword"
      }));
  } catch {
    return [];
  }
};

export const listDecks = (db: DbHandle) => {
  const deckRows = db
    .prepare(
      `
      SELECT
        decks.*,
        COUNT(deck_cards.card_id) AS cardRows,
        coalesce(SUM(deck_cards.quantity), 0) AS totalCards
      FROM decks
      LEFT JOIN deck_cards ON deck_cards.deck_id = decks.id
      GROUP BY decks.id
      ORDER BY decks.updated_at DESC
    `
    )
    .all() as Array<Record<string, unknown>>;

  const cardMetaRows = db
    .prepare(
      `
      SELECT
        deck_cards.deck_id,
        deck_cards.card_id,
        deck_cards.quantity,
        deck_cards.section,
        cards.name AS card_name,
        cards.type_line,
        cards.color_identity_json,
        cards.image_url,
        coalesce(collection_cards.count, 0) AS owned_count
      FROM deck_cards
      LEFT JOIN cards ON cards.id = deck_cards.card_id
      LEFT JOIN collection_cards ON collection_cards.card_id = deck_cards.card_id
    `
    )
    .all() as Array<{
    deck_id: string;
    card_id: string;
    quantity: number;
    section: string;
    card_name: string | null;
    type_line: string | null;
    color_identity_json: string | null;
    image_url: string | null;
    owned_count: number;
  }>;

  const metaByDeck = new Map<
    string,
    {
      colors: Set<string>;
      commanderColors: Set<string>;
      commanderName: string | null;
      commanderImageUrl: string | null;
      cardsByCardId: Map<string, { qty: number; owned: number; isBasic: boolean }>;
    }
  >();

  for (const row of cardMetaRows) {
    let bucket = metaByDeck.get(row.deck_id);
    if (!bucket) {
      bucket = {
        colors: new Set<string>(),
        commanderColors: new Set<string>(),
        commanderName: null,
        commanderImageUrl: null,
        cardsByCardId: new Map()
      };
      metaByDeck.set(row.deck_id, bucket);
    }

    const cardColors = parseStringArray(row.color_identity_json);
    if (row.section === "commander") {
      if (!bucket.commanderName && row.card_name) {
        bucket.commanderName = row.card_name;
        bucket.commanderImageUrl = row.image_url;
      }
      for (const color of cardColors) {
        bucket.commanderColors.add(color.toUpperCase());
      }
    }
    if (row.section !== "sideboard") {
      for (const color of cardColors) {
        bucket.colors.add(color.toUpperCase());
      }
    }

    const existing = bucket.cardsByCardId.get(row.card_id);
    const basic = isBasicLand(row.type_line ?? "");
    if (existing) {
      existing.qty += Number(row.quantity ?? 0);
    } else {
      bucket.cardsByCardId.set(row.card_id, {
        qty: Number(row.quantity ?? 0),
        owned: Number(row.owned_count ?? 0),
        isBasic: basic
      });
    }
  }

  return deckRows.map((row) => {
    const id = String(row.id);
    const format = String(row.format);
    const meta = metaByDeck.get(id);
    const colorSource =
      (format === "brawl" || format === "standardbrawl") &&
      meta &&
      meta.commanderColors.size > 0
        ? meta.commanderColors
        : meta?.colors ?? new Set<string>();
    const colorIdentity = COLOR_ORDER.filter((color) => colorSource.has(color));

    let ownedCardCount = 0;
    let missingCardCount = 0;
    if (meta) {
      for (const item of meta.cardsByCardId.values()) {
        if (item.isBasic) {
          ownedCardCount += item.qty;
        } else {
          const owned = Math.min(item.qty, Math.max(0, item.owned));
          ownedCardCount += owned;
          missingCardCount += Math.max(0, item.qty - owned);
        }
      }
    }

    return {
      id,
      name: String(row.name),
      format,
      notes: String(row.notes),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      source: String(row.source) as DeckRecord["source"],
      forkedFromDeckId: row.forked_from_deck_id ? String(row.forked_from_deck_id) : null,
      externalId: row.external_id ? String(row.external_id) : null,
      sourceFormat: row.source_format ? String(row.source_format) : null,
      sourceUpdatedAt: row.source_updated_at ? String(row.source_updated_at) : null,
      lastPlayedAt: row.last_played_at ? String(row.last_played_at) : null,
      isFavorite: Number(row.is_favorite ?? 0) === 1,
      cardRows: Number(row.cardRows ?? 0),
      totalCards: Number(row.totalCards ?? 0),
      colorIdentity,
      ownedCardCount,
      missingCardCount,
      commanderName: meta?.commanderName ?? null,
      commanderImageUrl: meta?.commanderImageUrl ?? null
    };
  });
};

export const getDeck = (db: DbHandle, deckId: string): DeckRecord | null => {
  const deck = db.prepare("SELECT * FROM decks WHERE id = ?").get(deckId) as
    | Record<string, unknown>
    | undefined;

  if (!deck) {
    return null;
  }

  const cards = db
    .prepare(`
      SELECT
        deck_cards.card_id,
        deck_cards.quantity,
        deck_cards.section,
        cards.name AS card_name,
        cards.type_line,
        cards.mana_cost,
        cards.mana_value,
        cards.rarity,
        cards.image_url,
        cards.colors_json,
        cards.color_identity_json,
        cards.produced_mana_json,
        cards.oracle_text,
        coalesce(collection_cards.count, 0) AS owned_count,
        (
          SELECT json_group_array(
            json_object(
              'slug', card_mechanics.tag_slug,
              'label', card_mechanics.tag_label,
              'type', card_mechanics.tag_type
            )
          )
          FROM card_mechanics
          WHERE card_mechanics.card_id = deck_cards.card_id
        ) AS mechanics_json
      FROM deck_cards
      LEFT JOIN cards ON cards.id = deck_cards.card_id
      LEFT JOIN collection_cards ON collection_cards.card_id = deck_cards.card_id
      WHERE deck_cards.deck_id = ?
      ORDER BY deck_cards.section, deck_cards.rowid
    `)
    .all(deckId) as Array<Record<string, unknown>>;

  const normalizedCards: DeckCardInput[] = cards.map((row) => ({
    cardId: String(row.card_id),
    quantity: Number(row.quantity),
    section: String(row.section) as DeckCardInput["section"],
    cardName: row.card_name ? String(row.card_name) : undefined,
    typeLine: row.type_line ? String(row.type_line) : undefined,
    manaCost: row.mana_cost ? String(row.mana_cost) : null,
    manaValue: Number(row.mana_value ?? 0),
    rarity: row.rarity ? String(row.rarity) : undefined,
    imageUrl: row.image_url ? String(row.image_url) : null,
    colors: parseStringArray(row.colors_json),
    colorIdentity: parseStringArray(row.color_identity_json),
    producedMana: parseStringArray(row.produced_mana_json),
    oracleText: row.oracle_text ? String(row.oracle_text) : "",
    mechanics: parseMechanicsArray(row.mechanics_json),
    ownedCount: isBasicLand(String(row.type_line ?? ""))
      ? null
      : Number(row.owned_count ?? 0)
  }));

  return {
    id: String(deck.id),
    name: String(deck.name),
    format: String(deck.format) as DeckFormat,
    notes: String(deck.notes),
    createdAt: String(deck.created_at),
    updatedAt: String(deck.updated_at),
    source: String(deck.source) as DeckRecord["source"],
    forkedFromDeckId: deck.forked_from_deck_id ? String(deck.forked_from_deck_id) : null,
    externalId: deck.external_id ? String(deck.external_id) : null,
    sourceFormat: deck.source_format ? String(deck.source_format) : null,
    sourceUpdatedAt: deck.source_updated_at ? String(deck.source_updated_at) : null,
    lastPlayedAt: deck.last_played_at ? String(deck.last_played_at) : null,
    isFavorite: Number(deck.is_favorite ?? 0) === 1,
    cards: normalizedCards
  };
};

const assertFormat = (format: string): DeckFormat => {
  if (!DECK_FORMATS.includes(format as DeckFormat)) {
    throw new Error(`Unsupported format "${format}"`);
  }
  return format as DeckFormat;
};

const sanitizeCards = (cards: DeckCardInput[]) =>
  cards.map((card) => {
    if (!validSections.has(card.section)) {
      throw new Error(`Invalid deck section "${card.section}"`);
    }
    if (!Number.isInteger(card.quantity) || card.quantity <= 0) {
      throw new Error(`Invalid quantity for card "${card.cardId}"`);
    }
    return {
      cardId: card.cardId,
      quantity: card.quantity,
      section: card.section
    };
  });

const writeCards = (db: DbHandle, deckId: string, cards: Array<{ cardId: string; quantity: number; section: DeckCardInput["section"] }>) => {
  db.prepare("DELETE FROM deck_cards WHERE deck_id = ?").run(deckId);
  const insertCard = db.prepare(`
    INSERT INTO deck_cards (deck_id, card_id, quantity, section)
    VALUES (@deckId, @cardId, @quantity, @section)
  `);
  for (const card of cards) {
    insertCard.run({
      deckId,
      ...card
    });
  }
};

export const createDeck = (
  db: DbHandle,
  input: Pick<DeckRecord, "name" | "format" | "notes"> & {
    cards?: DeckCardInput[] | undefined;
    forkedFromDeckId?: string | null | undefined;
  }
) => {
  const now = new Date().toISOString();
  const deckId = randomUUID();
  const cards = sanitizeCards(input.cards ?? []);
  const format = assertFormat(input.format);

  const transaction = db.transaction(() => {
    db.prepare(`
      INSERT INTO decks (id, name, format, notes, created_at, updated_at, source, forked_from_deck_id)
      VALUES (?, ?, ?, ?, ?, ?, 'local', ?)
    `).run(
      deckId,
      input.name.trim(),
      format,
      input.notes.trim(),
      now,
      now,
      input.forkedFromDeckId ?? null
    );
    writeCards(db, deckId, cards);
  });

  transaction();
  return getDeck(db, deckId);
};

export const updateDeck = (
  db: DbHandle,
  deckId: string,
  input: {
    name?: string | undefined;
    format?: DeckFormat | undefined;
    notes?: string | undefined;
    isFavorite?: boolean | undefined;
    cards?: DeckCardInput[] | undefined;
  }
) => {
  const existing = getDeck(db, deckId);
  if (!existing) {
    return null;
  }

  if (existing.source === "arena") {
    throw new HttpError(
      "Synced Arena decks are read-only snapshots. Fork to a local brew to edit.",
      409,
      "ARENA_SNAPSHOT_READ_ONLY"
    );
  }

  const nextName = input.name?.trim() ?? existing.name;
  const nextFormat = input.format ? assertFormat(input.format) : existing.format;
  const nextNotes = input.notes?.trim() ?? existing.notes;
  const nextFavorite =
    typeof input.isFavorite === "boolean" ? (input.isFavorite ? 1 : 0) : existing.isFavorite ? 1 : 0;
  const nextCards = sanitizeCards(input.cards ?? existing.cards);
  const updatedAt = new Date().toISOString();

  const transaction = db.transaction(() => {
    db.prepare(`
      UPDATE decks
      SET name = ?, format = ?, notes = ?, is_favorite = ?, updated_at = ?
      WHERE id = ?
    `).run(nextName, nextFormat, nextNotes, nextFavorite, updatedAt, deckId);
    writeCards(db, deckId, nextCards);
  });

  transaction();
  return getDeck(db, deckId);
};

export const forkDeck = (
  db: DbHandle,
  deckId: string,
  options: { name?: string | undefined } = {}
): DeckRecord | null => {
  const existing = getDeck(db, deckId);
  if (!existing) {
    return null;
  }

  const forkName = options.name?.trim() || `${existing.name} (Brew)`;
  const notesPrefix =
    existing.source === "arena"
      ? `Forked from Arena snapshot "${existing.name}".`
      : `Forked from "${existing.name}".`;
  const nextNotes = existing.notes.trim()
    ? `${existing.notes.trim()}\n\n${notesPrefix}`
    : notesPrefix;

  return createDeck(db, {
    name: forkName,
    format: existing.format,
    notes: nextNotes,
    forkedFromDeckId: existing.id,
    cards: existing.cards.map(({ cardId, quantity, section }) => ({
      cardId,
      quantity,
      section
    }))
  });
};

export const deleteDeck = (db: DbHandle, deckId: string): boolean => {
  const existing = db
    .prepare("SELECT id, source FROM decks WHERE id = ?")
    .get(deckId) as { id: string; source: string } | undefined;
  if (!existing) {
    return false;
  }
  if (existing.source === "arena") {
    throw new HttpError(
      "Synced Arena snapshots cannot be deleted directly. Re-sync from Arena or fork to a local brew.",
      409,
      "ARENA_SNAPSHOT_READ_ONLY"
    );
  }
  db.prepare("DELETE FROM decks WHERE id = ?").run(deckId);
  return true;
};

type ParsedDeckTextLine = {
  raw: string;
  section: DeckCardInput["section"];
  quantity: number;
  name: string;
  setCode?: string;
  collectorNumber?: string;
};

export type DeckTextImportPreview = {
  format: DeckFormat;
  matchedCards: Array<{
    cardId: string;
    cardName: string;
    quantity: number;
    section: DeckCardInput["section"];
    rarity: string;
    ownedCount: number | null;
    missingCount: number;
    imageUrl: string | null;
    typeLine: string;
    manaCost: string | null;
  }>;
  unmatchedLines: Array<{ line: string; reason: string }>;
  totalCards: number;
  ownedCopies: number;
  missingCopies: number;
  craftCost: {
    common: number;
    uncommon: number;
    rare: number;
    mythic: number;
  };
};

const parseDeckListText = (text: string): { entries: ParsedDeckTextLine[]; skipped: Array<{ line: string; reason: string }> } => {
  const entries: ParsedDeckTextLine[] = [];
  const skipped: Array<{ line: string; reason: string }> = [];
  let currentSection: DeckCardInput["section"] = "main";
  let sawCardInMain = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (sawCardInMain && currentSection === "main") {
        // Blank line after main deck often precedes sideboard in MTGO/Arena lists if no header
        continue;
      }
      continue;
    }

    const lower = trimmed.toLowerCase();
    if (lower === "commander" || lower === "commander:") {
      currentSection = "commander";
      continue;
    }
    if (lower === "deck" || lower === "deck:" || lower === "main" || lower === "mainboard") {
      currentSection = "main";
      continue;
    }
    if (lower === "sideboard" || lower === "sideboard:") {
      currentSection = "sideboard";
      continue;
    }
    if (lower === "companion" || lower === "companion:" || lower === "about" || lower.startsWith("name ")) {
      continue;
    }
    if (trimmed.startsWith("//") || trimmed.startsWith("#")) {
      continue;
    }

    const match = trimmed.match(/^(\d+)x?\s+(.+)$/i);
    if (!match?.[1] || !match[2]) {
      skipped.push({ line: trimmed, reason: "Could not parse quantity and card name." });
      continue;
    }

    const quantity = Number.parseInt(match[1], 10);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 250) {
      skipped.push({ line: trimmed, reason: "Invalid card quantity." });
      continue;
    }

    let namePart = match[2].trim();
    let setCode: string | undefined;
    let collectorNumber: string | undefined;

    // Strip optional foil / tag annotations like *F*
    namePart = namePart.replace(/\s+\*[A-Z]+\*$/g, "").trim();

    // Match optional "(SET) 123" or "(SET)" suffix
    const setMatch = namePart.match(/^(.+?)\s+\(([A-Za-z0-9]{2,6})\)(?:\s+([A-Za-z0-9★-]+))?$/);
    if (setMatch?.[1] && setMatch[2]) {
      namePart = setMatch[1].trim();
      setCode = setMatch[2].toUpperCase();
      collectorNumber = setMatch[3]?.trim();
    }

    if (currentSection === "main") {
      sawCardInMain = true;
    }

    entries.push({
      raw: trimmed,
      section: currentSection,
      quantity,
      name: namePart,
      ...(setCode ? { setCode } : {}),
      ...(collectorNumber ? { collectorNumber } : {})
    });
  }

  return { entries, skipped };
};

export const previewDeckTextImport = (
  db: DbHandle,
  text: string,
  format: DeckFormat
): DeckTextImportPreview => {
  assertFormat(format);
  const { entries, skipped } = parseDeckListText(text);

  const byExactName = db.prepare(`
    SELECT cards.id, cards.name, cards.rarity, cards.type_line, cards.mana_cost, cards.image_url,
      coalesce(collection_cards.count, 0) AS owned_count
    FROM cards
    LEFT JOIN collection_cards ON collection_cards.card_id = cards.id
    WHERE cards.normalized_name = ?
    LIMIT 1
  `);
  const byFrontFace = db.prepare(`
    SELECT cards.id, cards.name, cards.rarity, cards.type_line, cards.mana_cost, cards.image_url,
      coalesce(collection_cards.count, 0) AS owned_count
    FROM cards
    LEFT JOIN collection_cards ON collection_cards.card_id = cards.id
    WHERE cards.normalized_name LIKE ?
    LIMIT 1
  `);
  const bySetCollector = db.prepare(`
    SELECT cards.id, cards.name, cards.rarity, cards.type_line, cards.mana_cost, cards.image_url,
      coalesce(collection_cards.count, 0) AS owned_count
    FROM card_prints
    INNER JOIN cards ON cards.id = card_prints.card_id
    LEFT JOIN collection_cards ON collection_cards.card_id = cards.id
    WHERE upper(card_prints.set_code) = ? AND card_prints.collector_number = ?
    LIMIT 1
  `);

  type MatchedRow = {
    id: string;
    name: string;
    rarity: string;
    type_line: string;
    mana_cost: string | null;
    image_url: string | null;
    owned_count: number;
  };

  const merged = new Map<
    string,
    {
      cardId: string;
      cardName: string;
      quantity: number;
      section: DeckCardInput["section"];
      rarity: string;
      ownedCount: number | null;
      imageUrl: string | null;
      typeLine: string;
      manaCost: string | null;
    }
  >();
  const unmatchedLines = [...skipped];

  for (const entry of entries) {
    const normalized = entry.name.toLowerCase().replace(/\s+/g, " ").trim();
    let row: MatchedRow | undefined;

    if (entry.setCode && entry.collectorNumber) {
      row = bySetCollector.get(entry.setCode, entry.collectorNumber) as MatchedRow | undefined;
    }
    if (!row) {
      row = byExactName.get(normalized) as MatchedRow | undefined;
    }
    if (!row) {
      row = byFrontFace.get(`${normalized} // %`) as MatchedRow | undefined;
    }

    if (!row) {
      unmatchedLines.push({ line: entry.raw, reason: `Card "${entry.name}" was not found in your local Arena catalog.` });
      continue;
    }

    const key = `${row.id}::${entry.section}`;
    const existing = merged.get(key);
    const basic = isBasicLand(row.type_line);
    if (existing) {
      existing.quantity += entry.quantity;
    } else {
      merged.set(key, {
        cardId: row.id,
        cardName: row.name,
        quantity: entry.quantity,
        section: entry.section,
        rarity: row.rarity,
        ownedCount: basic ? null : Number(row.owned_count ?? 0),
        imageUrl: row.image_url,
        typeLine: row.type_line,
        manaCost: row.mana_cost
      });
    }
  }

  // Compute owned vs missing across sections per cardId
  const neededByCardId = new Map<string, number>();
  for (const item of merged.values()) {
    neededByCardId.set(item.cardId, (neededByCardId.get(item.cardId) ?? 0) + item.quantity);
  }

  const craftCost = { common: 0, uncommon: 0, rare: 0, mythic: 0 };
  let totalCards = 0;
  let ownedCopies = 0;
  let missingCopies = 0;
  const accountedCardIds = new Set<string>();

  const matchedCards = [...merged.values()].map((item) => {
    totalCards += item.quantity;
    const totalNeeded = neededByCardId.get(item.cardId) ?? item.quantity;
    const ownedCountValue = item.ownedCount;
    const missingForCard =
      ownedCountValue === null ? 0 : Math.max(0, totalNeeded - ownedCountValue);

    if (!accountedCardIds.has(item.cardId)) {
      accountedCardIds.add(item.cardId);
      if (ownedCountValue === null) {
        ownedCopies += totalNeeded;
      } else {
        const owned = Math.min(totalNeeded, Math.max(0, ownedCountValue));
        ownedCopies += owned;
        missingCopies += missingForCard;
        if (missingForCard > 0) {
          const rarity = item.rarity.toLowerCase();
          if (rarity === "mythic") craftCost.mythic += missingForCard;
          else if (rarity === "rare") craftCost.rare += missingForCard;
          else if (rarity === "uncommon") craftCost.uncommon += missingForCard;
          else craftCost.common += missingForCard;
        }
      }
    }

    return {
      ...item,
      missingCount:
        ownedCountValue === null ? 0 : Math.max(0, item.quantity - ownedCountValue)
    };
  });

  return {
    format,
    matchedCards,
    unmatchedLines,
    totalCards,
    ownedCopies,
    missingCopies,
    craftCost
  };
};

export const importDeckFromText = (
  db: DbHandle,
  input: { name: string; format: DeckFormat; text: string; notes?: string | undefined }
) => {
  const preview = previewDeckTextImport(db, input.text, input.format);
  if (preview.matchedCards.length === 0) {
    throw new HttpError(
      "No valid Arena cards were matched in the pasted decklist.",
      400,
      "EMPTY_DECK_IMPORT"
    );
  }

  const deck = createDeck(db, {
    name: input.name,
    format: input.format,
    notes: input.notes ?? "",
    cards: preview.matchedCards.map(({ cardId, quantity, section }) => ({
      cardId,
      quantity,
      section
    }))
  });

  return {
    deck,
    preview
  };
};

export const validateDeck = (db: DbHandle, deckId: string) => {
  const deck = getDeck(db, deckId);
  if (!deck) {
    return null;
  }

  const uniqueCardIds = [...new Set(deck.cards.map((entry) => entry.cardId))];
  const cardById = new Map<
    string,
    {
      id: string;
      name: string;
      normalized_name: string;
      oracle_text: string;
      type_line: string;
      color_identity_json: string;
      legalities_json: string;
      available_on_arena: number;
      owned_count: number;
    }
  >();

  if (uniqueCardIds.length > 0) {
    const placeholders = uniqueCardIds.map(() => "?").join(", ");
    const rows = db
      .prepare(
        `
        SELECT
          cards.id,
          cards.name,
          cards.normalized_name,
          cards.oracle_text,
          cards.type_line,
          cards.color_identity_json,
          cards.legalities_json,
          EXISTS (
            SELECT 1
            FROM card_prints
            WHERE card_prints.card_id = cards.id
              AND card_prints.games_json LIKE '%"arena"%'
          ) AS available_on_arena,
          coalesce(collection_cards.count, 0) AS owned_count
        FROM cards
        LEFT JOIN collection_cards ON collection_cards.card_id = cards.id
        WHERE cards.id IN (${placeholders})
      `
      )
      .all(...uniqueCardIds) as Array<{
      id: string;
      name: string;
      normalized_name: string;
      oracle_text: string;
      type_line: string;
      color_identity_json: string;
      legalities_json: string;
      available_on_arena: number;
      owned_count: number;
    }>;

    for (const row of rows) {
      cardById.set(row.id, row);
    }
  }

  const ruleEntries: DeckRuleCardEntry[] = deck.cards.map((entry) => {
    const card = cardById.get(entry.cardId);
    return {
      cardId: entry.cardId,
      quantity: entry.quantity,
      section: entry.section,
      name: card?.name ?? null,
      normalizedName: card?.normalized_name,
      oracleText: card?.oracle_text,
      typeLine: card?.type_line,
      colorIdentity: card ? parseStringArray(card.color_identity_json) : [],
      legalities: card ? parseStringRecord(card.legalities_json) : {},
      availableOnArena: card ? card.available_on_arena === 1 : undefined,
      ownedCount: card?.owned_count ?? 0
    };
  });
  const validation = validateDeckCandidate(deck.format, ruleEntries);

  return {
    deckId: deck.id,
    format: deck.format,
    issues: validation.issues.map((issue) => issue.message),
    ownershipGaps: validation.ownershipGaps,
    ruleIssues: validation.issues,
    counts: validation.counts
  };
};

export const exportDeckForArena = (db: DbHandle, deckId: string) => {
  const deck = getDeck(db, deckId);
  if (!deck) {
    return null;
  }

  const uniqueCardIds = [...new Set(deck.cards.map((entry) => entry.cardId))];
  const cardById = new Map<
    string,
    { id: string; name: string; preferred_set_code: string | null; preferred_collector_number: string | null }
  >();
  if (uniqueCardIds.length > 0) {
    const placeholders = uniqueCardIds.map(() => "?").join(", ");
    const rows = db
      .prepare(
        `
        SELECT id, name, preferred_set_code, preferred_collector_number
        FROM cards
        WHERE id IN (${placeholders})
      `
      )
      .all(...uniqueCardIds) as Array<{
      id: string;
      name: string;
      preferred_set_code: string | null;
      preferred_collector_number: string | null;
    }>;
    for (const row of rows) {
      cardById.set(row.id, row);
    }
  }

  const lines: string[] = [];
  const sections: DeckCardInput["section"][] = ["commander", "main", "sideboard"];

  for (const section of sections) {
    const cards = deck.cards.filter((entry) => entry.section === section);
    if (!cards.length) {
      continue;
    }

    if (section === "commander") {
      lines.push("Commander");
    } else if (section === "main") {
      lines.push("Deck");
    } else if (section === "sideboard") {
      lines.push("Sideboard");
    }

    for (const entry of cards) {
      const card = cardById.get(entry.cardId);
      if (!card) {
        continue;
      }

      const suffix =
        card.preferred_set_code && card.preferred_collector_number
          ? ` (${card.preferred_set_code}) ${card.preferred_collector_number}`
          : "";
      lines.push(`${entry.quantity} ${card.name}${suffix}`);
    }

    lines.push("");
  }

  return {
    deckId,
    name: deck.name,
    format: deck.format,
    text: lines.join("\n").trim()
  };
};

export const exportAllDecksForArena = (db: DbHandle) => {
  const decks = listDecks(db).flatMap((deck) => {
    const arenaExport = exportDeckForArena(db, deck.id);
    return arenaExport ? [arenaExport] : [];
  });
  const text = decks
    .map(
      (deck) =>
        `${"=".repeat(64)}\n${deck.name}\n${"=".repeat(64)}\n${deck.text}`
    )
    .join("\n\n");

  return {
    deckCount: decks.length,
    decks,
    text
  };
};
