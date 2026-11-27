import type { DbHandle } from "../lib/database.js";
import { ARENA_FORMATS, type ArenaFormat, type DeckFormat } from "../lib/formats.js";
import type { CardSummary } from "../lib/types.js";
import { searchCards } from "./cardsRepository.js";
import {
  COACH_ROLE_LABELS,
  COACH_THEMES,
  classifyCoachCard
} from "./coachFeatures.js";
import { getMaxCopiesForCard, isBasicLand } from "./deckRules.js";
import { getDeck } from "./decks.js";

const COLOR_ORDER = ["W", "U", "B", "R", "G"] as const;
const PRIMARY_TYPES = [
  "creature",
  "instant",
  "sorcery",
  "artifact",
  "enchantment",
  "planeswalker",
  "land"
] as const;

export type DeckCurveBucket = {
  bucket: "0" | "1" | "2" | "3" | "4" | "5" | "6+";
  count: number;
  creatures: number;
  noncreatures: number;
};

export type DeckManaColorSummary = {
  color: "W" | "U" | "B" | "R" | "G" | "C";
  pipDemand: number;
  manaSources: number;
};

export type DeckRoleCoverageItem = {
  role: string;
  label: string;
  current: number;
  target: number;
  status: "met" | "thin" | "heavy";
  cardIds: string[];
  searchPreset: {
    mechanics?: string[];
    types?: string[];
    q?: string;
  };
};

export type DeckLensAnalysis = {
  deckId: string;
  format: DeckFormat;
  colorIdentity: string[];
  curve: DeckCurveBucket[];
  averageManaValue: number;
  typeBreakdown: {
    creatures: number;
    instants: number;
    sorceries: number;
    artifacts: number;
    enchantments: number;
    planeswalkers: number;
    lands: number;
    other: number;
  };
  manaSummary: DeckManaColorSummary[];
  roleCoverage: DeckRoleCoverageItem[];
  cardRoles: Record<
    string,
    {
      primaryRole: string;
      primaryRoleLabel: string;
      roles: string[];
      themes: string[];
    }
  >;
  topThemes: Array<{ slug: string; label: string; count: number }>;
  topTribes: Array<{ slug: string; label: string; count: number }>;
  craftCost: {
    common: number;
    uncommon: number;
    rare: number;
    mythic: number;
    totalMissing: number;
  };
  ownedSummary: {
    totalCards: number;
    ownedCopies: number;
    missingCopies: number;
  };
};

export type DeckSwapSuggestion = {
  card: CardSummary;
  score: number;
  reasons: string[];
};

export type CardSynergyResponse = {
  cardId: string;
  cardName: string;
  themes: Array<{ slug: string; label: string }>;
  tribes: string[];
  suggestedFilter: {
    colors: string[];
    colorMatch: "subset";
    mechanics: string[];
    subtypes: string;
    label: string;
  };
  partners: Array<{
    card: CardSummary;
    reasons: string[];
  }>;
};

const isArenaFormat = (format: DeckFormat): format is ArenaFormat =>
  ARENA_FORMATS.includes(format as ArenaFormat);

const parseManaPips = (manaCost: string | null | undefined): Record<string, number> => {
  const counts: Record<string, number> = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  if (!manaCost) {
    return counts;
  }
  for (const match of manaCost.matchAll(/\{([^}]+)\}/g)) {
    const token = (match[1] ?? "").toUpperCase().trim();
    if (token in counts) {
      counts[token] = (counts[token] ?? 0) + 1;
      continue;
    }
    if (token.includes("/")) {
      const parts = token.split("/").filter((part) => part in counts);
      for (const part of parts) {
        counts[part] = (counts[part] ?? 0) + (parts.length > 1 ? 0.5 : 1);
      }
    }
  }
  return counts;
};

const extractSubtypes = (typeLine: string): string[] => {
  const parts = typeLine.split(/\s+[—-]\s+/u, 2);
  const raw = parts[1] ?? "";
  return [
    ...new Set(
      raw
        .split(/\s+/)
        .map((token) => token.trim().replace(/[^a-zA-Z0-9'-]/g, ""))
        .filter(Boolean)
    )
  ];
};

const getPrimaryType = (typeLine: string): string => {
  const lower = typeLine.toLowerCase();
  for (const type of PRIMARY_TYPES) {
    if (lower.includes(type)) {
      return type;
    }
  }
  return "other";
};

const getPrimaryRole = (roles: Map<string, unknown[]>, typeLine: string): string => {
  if (typeLine.toLowerCase().includes("land") || roles.has("land")) {
    return "land";
  }
  const priority = ["interaction", "ramp", "advantage", "protection", "finisher", "threat"];
  for (const role of priority) {
    if (roles.has(role)) {
      return role;
    }
  }
  return "threat";
};

const ROLE_TARGETS_BY_FORMAT: Record<
  "brawl" | "standardbrawl" | "limited" | "constructed",
  Array<{
    role: string;
    target: number;
    searchPreset: DeckRoleCoverageItem["searchPreset"];
  }>
> = {
  brawl: [
    { role: "land", target: 38, searchPreset: { types: ["Land"] } },
    { role: "threat", target: 26, searchPreset: { types: ["Creature"] } },
    {
      role: "interaction",
      target: 10,
      searchPreset: { mechanics: ["spot-removal", "board-wipe", "counterspell"] }
    },
    { role: "advantage", target: 8, searchPreset: { mechanics: ["card-draw"] } },
    { role: "ramp", target: 10, searchPreset: { mechanics: ["ramp"] } },
    { role: "protection", target: 3, searchPreset: { mechanics: ["graveyard-recursion"] } }
  ],
  standardbrawl: [
    { role: "land", target: 24, searchPreset: { types: ["Land"] } },
    { role: "threat", target: 18, searchPreset: { types: ["Creature"] } },
    {
      role: "interaction",
      target: 7,
      searchPreset: { mechanics: ["spot-removal", "board-wipe", "counterspell"] }
    },
    { role: "advantage", target: 5, searchPreset: { mechanics: ["card-draw"] } },
    { role: "ramp", target: 6, searchPreset: { mechanics: ["ramp"] } },
    { role: "protection", target: 2, searchPreset: { mechanics: ["graveyard-recursion"] } }
  ],
  limited: [
    { role: "land", target: 17, searchPreset: { types: ["Land"] } },
    { role: "threat", target: 15, searchPreset: { types: ["Creature"] } },
    {
      role: "interaction",
      target: 5,
      searchPreset: { mechanics: ["spot-removal", "burn", "counterspell"] }
    },
    { role: "advantage", target: 2, searchPreset: { mechanics: ["card-draw"] } }
  ],
  constructed: [
    { role: "land", target: 24, searchPreset: { types: ["Land"] } },
    { role: "threat", target: 20, searchPreset: { types: ["Creature"] } },
    {
      role: "interaction",
      target: 8,
      searchPreset: { mechanics: ["spot-removal", "board-wipe", "counterspell", "burn"] }
    },
    { role: "advantage", target: 5, searchPreset: { mechanics: ["card-draw"] } },
    { role: "ramp", target: 2, searchPreset: { mechanics: ["ramp"] } }
  ]
};

const getRoleTargets = (format: DeckFormat) => {
  if (format === "brawl") return ROLE_TARGETS_BY_FORMAT.brawl;
  if (format === "standardbrawl") return ROLE_TARGETS_BY_FORMAT.standardbrawl;
  if (format === "limited") return ROLE_TARGETS_BY_FORMAT.limited;
  return ROLE_TARGETS_BY_FORMAT.constructed;
};

const computeDeckColorIdentity = (
  cards: NonNullable<ReturnType<typeof getDeck>>["cards"],
  format: DeckFormat
): string[] => {
  if (format === "brawl" || format === "standardbrawl") {
    const commander = cards.find((card) => card.section === "commander");
    if (commander?.colorIdentity?.length) {
      return COLOR_ORDER.filter((color) => commander.colorIdentity?.includes(color));
    }
  }
  const colorSet = new Set<string>();
  for (const card of cards) {
    if (card.section === "sideboard") continue;
    for (const color of card.colorIdentity ?? card.colors ?? []) {
      colorSet.add(color.toUpperCase());
    }
  }
  return COLOR_ORDER.filter((color) => colorSet.has(color));
};

const getLandProducedColors = (card: NonNullable<ReturnType<typeof getDeck>>["cards"][number]): string[] => {
  if (card.producedMana?.length) {
    return card.producedMana.map((color) => color.toUpperCase());
  }
  const typeLine = (card.typeLine ?? "").toLowerCase();
  const inferred: string[] = [];
  if (typeLine.includes("plains")) inferred.push("W");
  if (typeLine.includes("island")) inferred.push("U");
  if (typeLine.includes("swamp")) inferred.push("B");
  if (typeLine.includes("mountain")) inferred.push("R");
  if (typeLine.includes("forest")) inferred.push("G");
  if (inferred.length) return inferred;
  if (card.colorIdentity?.length) {
    return card.colorIdentity.map((color) => color.toUpperCase());
  }
  return ["C"];
};

export const analyzeDeck = (db: DbHandle, deckId: string): DeckLensAnalysis | null => {
  const deck = getDeck(db, deckId);
  if (!deck) {
    return null;
  }

  const activeCards = deck.cards.filter((card) => card.section !== "sideboard");
  const colorIdentity = computeDeckColorIdentity(deck.cards, deck.format);

  const curveMap = new Map<DeckCurveBucket["bucket"], DeckCurveBucket>([
    ["0", { bucket: "0", count: 0, creatures: 0, noncreatures: 0 }],
    ["1", { bucket: "1", count: 0, creatures: 0, noncreatures: 0 }],
    ["2", { bucket: "2", count: 0, creatures: 0, noncreatures: 0 }],
    ["3", { bucket: "3", count: 0, creatures: 0, noncreatures: 0 }],
    ["4", { bucket: "4", count: 0, creatures: 0, noncreatures: 0 }],
    ["5", { bucket: "5", count: 0, creatures: 0, noncreatures: 0 }],
    ["6+", { bucket: "6+", count: 0, creatures: 0, noncreatures: 0 }]
  ]);

  const typeBreakdown = {
    creatures: 0,
    instants: 0,
    sorceries: 0,
    artifacts: 0,
    enchantments: 0,
    planeswalkers: 0,
    lands: 0,
    other: 0
  };

  const pipDemand: Record<string, number> = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  const manaSources: Record<string, number> = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  const roleCounts = new Map<string, { count: number; cardIds: Set<string> }>();
  const themeCounts = new Map<string, number>();
  const tribeCounts = new Map<string, number>();
  const cardRoles: DeckLensAnalysis["cardRoles"] = {};

  let nonlandCount = 0;
  let nonlandManaSum = 0;

  for (const entry of activeCards) {
    const typeLine = entry.typeLine ?? "";
    const lowerType = typeLine.toLowerCase();
    const isLand = lowerType.includes("land");
    const isCreature = lowerType.includes("creature");

    if (isLand) {
      typeBreakdown.lands += entry.quantity;
      for (const color of getLandProducedColors(entry)) {
        if (color in manaSources) {
          manaSources[color] = (manaSources[color] ?? 0) + entry.quantity;
        }
      }
    } else {
      nonlandCount += entry.quantity;
      nonlandManaSum += (entry.manaValue ?? 0) * entry.quantity;
      const mv = Math.floor(entry.manaValue ?? 0);
      const bucketKey: DeckCurveBucket["bucket"] =
        mv >= 6 ? "6+" : mv <= 0 ? "0" : (String(mv) as DeckCurveBucket["bucket"]);
      const bucket = curveMap.get(bucketKey)!;
      bucket.count += entry.quantity;
      if (isCreature) {
        bucket.creatures += entry.quantity;
      } else {
        bucket.noncreatures += entry.quantity;
      }

      const pips = parseManaPips(entry.manaCost);
      for (const color of ["W", "U", "B", "R", "G", "C"] as const) {
        pipDemand[color] = (pipDemand[color] ?? 0) + (pips[color] ?? 0) * entry.quantity;
      }

      if (isCreature) typeBreakdown.creatures += entry.quantity;
      else if (lowerType.includes("instant")) typeBreakdown.instants += entry.quantity;
      else if (lowerType.includes("sorcery")) typeBreakdown.sorceries += entry.quantity;
      else if (lowerType.includes("planeswalker")) typeBreakdown.planeswalkers += entry.quantity;
      else if (lowerType.includes("artifact")) typeBreakdown.artifacts += entry.quantity;
      else if (lowerType.includes("enchantment")) typeBreakdown.enchantments += entry.quantity;
      else typeBreakdown.other += entry.quantity;

      // Also count nonland mana producers (mana dorks / rocks) as sources if they have producedMana
      for (const color of entry.producedMana ?? []) {
        const key = color.toUpperCase();
        if (key in manaSources) {
          manaSources[key] = (manaSources[key] ?? 0) + entry.quantity;
        }
      }
    }

    const features = classifyCoachCard({
      oracleText: entry.oracleText ?? "",
      typeLine,
      manaValue: entry.manaValue ?? 0,
      keywords: (entry.mechanics ?? [])
        .filter((mechanic) => mechanic.type === "keyword")
        .map((mechanic) => mechanic.label),
      mechanics: (entry.mechanics ?? []).map((mechanic) => mechanic.slug)
    });

    const roles = [...features.roles.keys()];
    const themes = [...features.themes.keys()];
    const primaryRole = getPrimaryRole(features.roles, typeLine);

    cardRoles[entry.cardId] = {
      primaryRole,
      primaryRoleLabel: COACH_ROLE_LABELS[primaryRole] ?? primaryRole,
      roles,
      themes
    };

    for (const role of roles) {
      const bucket = roleCounts.get(role) ?? { count: 0, cardIds: new Set<string>() };
      bucket.count += entry.quantity;
      bucket.cardIds.add(entry.cardId);
      roleCounts.set(role, bucket);
    }

    for (const theme of themes) {
      if (theme === "typal") continue;
      themeCounts.set(theme, (themeCounts.get(theme) ?? 0) + entry.quantity);
    }

    if (isCreature) {
      for (const subtype of extractSubtypes(typeLine)) {
        tribeCounts.set(subtype, (tribeCounts.get(subtype) ?? 0) + entry.quantity);
      }
    }
  }

  // Ownership & wildcard breakdown across the full deck (all sections combined by cardId)
  const combinedByCard = new Map<
    string,
    { quantity: number; ownedCount: number | null; rarity: string; isBasic: boolean }
  >();
  for (const entry of deck.cards) {
    const existing = combinedByCard.get(entry.cardId);
    const basic = isBasicLand(entry.typeLine ?? "");
    if (existing) {
      existing.quantity += entry.quantity;
    } else {
      combinedByCard.set(entry.cardId, {
        quantity: entry.quantity,
        ownedCount: entry.ownedCount ?? 0,
        rarity: (entry.rarity ?? "").toLowerCase(),
        isBasic: basic
      });
    }
  }

  const craftCost = { common: 0, uncommon: 0, rare: 0, mythic: 0, totalMissing: 0 };
  let totalCards = 0;
  let ownedCopies = 0;
  let missingCopies = 0;

  for (const item of combinedByCard.values()) {
    totalCards += item.quantity;
    if (item.isBasic || item.ownedCount === null) {
      ownedCopies += item.quantity;
      continue;
    }
    const owned = Math.min(item.quantity, Math.max(0, item.ownedCount));
    const missing = Math.max(0, item.quantity - owned);
    ownedCopies += owned;
    missingCopies += missing;
    if (missing > 0) {
      craftCost.totalMissing += missing;
      if (item.rarity === "mythic") craftCost.mythic += missing;
      else if (item.rarity === "rare") craftCost.rare += missing;
      else if (item.rarity === "uncommon") craftCost.uncommon += missing;
      else craftCost.common += missing;
    }
  }

  const activeColors: Array<"W" | "U" | "B" | "R" | "G" | "C"> = [
    ...COLOR_ORDER.filter(
      (color) => colorIdentity.includes(color) || (pipDemand[color] ?? 0) > 0
    )
  ];
  if ((pipDemand.C ?? 0) > 0 || activeColors.length === 0) {
    activeColors.push("C");
  }

  const manaSummary: DeckManaColorSummary[] = activeColors.map((color) => ({
    color,
    pipDemand: Math.round((pipDemand[color] ?? 0) * 10) / 10,
    manaSources: manaSources[color] ?? 0
  }));

  const roleCoverage: DeckRoleCoverageItem[] = getRoleTargets(deck.format).map(
    ({ role, target, searchPreset }) => {
      const bucket = roleCounts.get(role);
      const current = bucket?.count ?? 0;
      const status: DeckRoleCoverageItem["status"] =
        current < Math.ceil(target * 0.72)
          ? "thin"
          : role !== "threat" && current > Math.ceil(target * 1.45)
            ? "heavy"
            : "met";
      return {
        role,
        label: COACH_ROLE_LABELS[role] ?? role,
        current,
        target,
        status,
        cardIds: [...(bucket?.cardIds ?? [])],
        searchPreset
      };
    }
  );

  const themeLabels = new Map(COACH_THEMES.map((theme) => [theme.slug, theme.label]));
  const topThemes = [...themeCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 5)
    .map(([slug, count]) => ({
      slug,
      label: themeLabels.get(slug as (typeof COACH_THEMES)[number]["slug"]) ?? slug,
      count
    }));

  const topTribes = [...tribeCounts.entries()]
    .filter(([, count]) => count >= 3)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([label, count]) => ({
      slug: label.toLowerCase(),
      label,
      count
    }));

  return {
    deckId: deck.id,
    format: deck.format,
    colorIdentity,
    curve: [...curveMap.values()],
    averageManaValue:
      nonlandCount > 0 ? Math.round((nonlandManaSum / nonlandCount) * 100) / 100 : 0,
    typeBreakdown,
    manaSummary,
    roleCoverage,
    cardRoles,
    topThemes,
    topTribes,
    craftCost,
    ownedSummary: {
      totalCards,
      ownedCopies,
      missingCopies
    }
  };
};

export const findOwnedSwapsForDeckCard = (
  db: DbHandle,
  deckId: string,
  targetCardId: string,
  options: { ownedOnly?: boolean; limit?: number } = {}
): { targetName: string; suggestions: DeckSwapSuggestion[] } | null => {
  const deck = getDeck(db, deckId);
  if (!deck) {
    return null;
  }

  const targetEntry = deck.cards.find((card) => card.cardId === targetCardId);
  const cardRow = db
    .prepare(
      `
      SELECT
        cards.id, cards.name, cards.oracle_text, cards.type_line, cards.mana_value,
        cards.keywords_json, cards.color_identity_json
      FROM cards
      WHERE cards.id = ?
    `
    )
    .get(targetCardId) as
    | {
        id: string;
        name: string;
        oracle_text: string;
        type_line: string;
        mana_value: number;
        keywords_json: string;
        color_identity_json: string;
      }
    | undefined;

  if (!cardRow && !targetEntry) {
    return null;
  }

  const targetName = cardRow?.name ?? targetEntry?.cardName ?? targetCardId;
  const targetTypeLine = cardRow?.type_line ?? targetEntry?.typeLine ?? "";
  const targetOracle = cardRow?.oracle_text ?? targetEntry?.oracleText ?? "";
  const targetManaValue = Number(cardRow?.mana_value ?? targetEntry?.manaValue ?? 0);
  const targetKeywords = cardRow
    ? (JSON.parse(cardRow.keywords_json || "[]") as string[])
    : [];
  const targetMechanicRows = db
    .prepare("SELECT tag_slug, tag_label, tag_type FROM card_mechanics WHERE card_id = ?")
    .all(targetCardId) as Array<{ tag_slug: string; tag_label: string; tag_type: string }>;
  const targetMechanics = new Set(targetMechanicRows.map((row) => row.tag_slug));
  const targetDerivedMechanics = new Map(
    targetMechanicRows
      .filter((row) => row.tag_type === "derived")
      .map((row) => [row.tag_slug, row.tag_label])
  );

  const targetFeatures = classifyCoachCard({
    oracleText: targetOracle,
    typeLine: targetTypeLine,
    manaValue: targetManaValue,
    keywords: targetKeywords,
    mechanics: [...targetMechanics]
  });
  const targetPrimaryRole = getPrimaryRole(targetFeatures.roles, targetTypeLine);
  const targetPrimaryType = getPrimaryType(targetTypeLine);
  const targetSubtypes = new Set(extractSubtypes(targetTypeLine).map((s) => s.toLowerCase()));

  const deckColorIdentity = computeDeckColorIdentity(deck.cards, deck.format);
  const colors = deckColorIdentity.length ? deckColorIdentity : ["C"];

  // Exclude cards already at format copy limit in the deck
  const quantitiesByCardId = new Map<string, number>();
  for (const entry of deck.cards) {
    quantitiesByCardId.set(entry.cardId, (quantitiesByCardId.get(entry.cardId) ?? 0) + entry.quantity);
  }
  const excludeCardIds = [targetCardId];
  for (const entry of deck.cards) {
    const qty = quantitiesByCardId.get(entry.cardId) ?? 0;
    const limit = getMaxCopiesForCard(deck.format, {
      oracleText: entry.oracleText,
      typeLine: entry.typeLine
    });
    if (limit !== null && qty >= limit) {
      excludeCardIds.push(entry.cardId);
    }
  }

  const candidateResponse = searchCards(db, {
    format: isArenaFormat(deck.format) ? deck.format : undefined,
    colors,
    colorMatch: "subset",
    ownedOnly: options.ownedOnly ?? true,
    excludeCardIds,
    types: targetPrimaryType === "land" ? ["Land"] : undefined,
    page: 1,
    pageSize: 800
  });

  const scored: DeckSwapSuggestion[] = [];
  for (const candidate of candidateResponse.items) {
    const candidateIsLand = candidate.typeLine.toLowerCase().includes("land");
    if ((targetPrimaryType === "land") !== candidateIsLand) {
      continue;
    }

    const candidateFeatures = classifyCoachCard({
      oracleText: candidate.oracleText,
      typeLine: candidate.typeLine,
      manaValue: candidate.manaValue,
      keywords: candidate.keywords,
      mechanics: candidate.mechanics.map((mechanic) => mechanic.slug)
    });
    const candidatePrimaryRole = getPrimaryRole(candidateFeatures.roles, candidate.typeLine);

    let score = 0;
    const reasons: string[] = [];

    if (candidatePrimaryRole === targetPrimaryRole) {
      score += 42;
      reasons.push(`Same role: ${COACH_ROLE_LABELS[candidatePrimaryRole] ?? candidatePrimaryRole}`);
    } else if (candidateFeatures.roles.has(targetPrimaryRole)) {
      score += 24;
      reasons.push(`Also covers ${COACH_ROLE_LABELS[targetPrimaryRole] ?? targetPrimaryRole}`);
    }

    for (const themeSlug of targetFeatures.themes.keys()) {
      if (themeSlug === "typal") continue;
      if (candidateFeatures.themes.has(themeSlug)) {
        score += 26;
        const themeLabel = COACH_THEMES.find((t) => t.slug === themeSlug)?.label ?? themeSlug;
        reasons.push(`Shares ${themeLabel} theme`);
      }
    }

    let sharedDerivedCount = 0;
    for (const mechanic of candidate.mechanics) {
      if (mechanic.type === "derived" && targetDerivedMechanics.has(mechanic.slug)) {
        score += 18;
        sharedDerivedCount += 1;
        if (sharedDerivedCount <= 2) {
          reasons.push(`Shares ${mechanic.label}`);
        }
      } else if (mechanic.type === "keyword" && targetMechanics.has(mechanic.slug)) {
        score += 6;
      }
    }

    if (getPrimaryType(candidate.typeLine) === targetPrimaryType) {
      score += 14;
    }

    const candidateSubtypes = extractSubtypes(candidate.typeLine).map((s) => s.toLowerCase());
    if (candidateSubtypes.some((subtype) => targetSubtypes.has(subtype))) {
      score += 14;
      reasons.push("Matching subtype");
    }

    const mvDiff = Math.abs(candidate.manaValue - targetManaValue);
    if (!candidateIsLand) {
      if (mvDiff === 0) {
        score += 15;
        reasons.push(`Same mana value (${candidate.manaValue})`);
      } else if (mvDiff === 1) {
        score += 10;
      } else if (mvDiff === 2) {
        score += 3;
      } else {
        score -= Math.min(12, mvDiff * 2);
      }
    }

    score += Math.min(candidate.ownedCount, 4) * 3;
    if (score >= 28) {
      scored.push({
        card: candidate,
        score,
        reasons: reasons.slice(0, 3)
      });
    }
  }

  scored.sort(
    (left, right) =>
      right.score - left.score ||
      right.card.ownedCount - left.card.ownedCount ||
      left.card.name.localeCompare(right.card.name)
  );

  return {
    targetName,
    suggestions: scored.slice(0, options.limit ?? 12)
  };
};

export const getCardSynergies = (
  db: DbHandle,
  cardId: string,
  options: {
    format?: ArenaFormat | undefined;
    ownedOnly?: boolean | undefined;
    colors?: string[] | undefined;
    limit?: number | undefined;
  } = {}
): CardSynergyResponse | null => {
  const cardRow = db
    .prepare(
      `
      SELECT
        cards.id, cards.name, cards.oracle_text, cards.type_line, cards.mana_value,
        cards.keywords_json, cards.color_identity_json
      FROM cards
      WHERE cards.id = ?
    `
    )
    .get(cardId) as
    | {
        id: string;
        name: string;
        oracle_text: string;
        type_line: string;
        mana_value: number;
        keywords_json: string;
        color_identity_json: string;
      }
    | undefined;

  if (!cardRow) {
    return null;
  }

  const mechanicRows = db
    .prepare("SELECT tag_slug, tag_label, tag_type FROM card_mechanics WHERE card_id = ?")
    .all(cardId) as Array<{ tag_slug: string; tag_label: string; tag_type: string }>;
  const cardIdentity = JSON.parse(cardRow.color_identity_json || "[]") as string[];
  const cardKeywords = JSON.parse(cardRow.keywords_json || "[]") as string[];
  const derivedSlugs = mechanicRows
    .filter((row) => row.tag_type === "derived")
    .map((row) => row.tag_slug);

  const features = classifyCoachCard({
    oracleText: cardRow.oracle_text,
    typeLine: cardRow.type_line,
    manaValue: cardRow.mana_value,
    keywords: cardKeywords,
    mechanics: mechanicRows.map((row) => row.tag_slug)
  });

  const themes = [...features.themes.keys()]
    .filter((slug) => slug !== "typal")
    .map((slug) => ({
      slug,
      label: COACH_THEMES.find((theme) => theme.slug === slug)?.label ?? slug
    }));
  const isCreature = cardRow.type_line.toLowerCase().includes("creature");
  const tribes = isCreature ? extractSubtypes(cardRow.type_line) : [];
  const filterColors = options.colors?.length
    ? options.colors
    : cardIdentity.length
      ? COLOR_ORDER.filter((color) => cardIdentity.includes(color))
      : [];

  const candidateResponse = searchCards(db, {
    format: options.format,
    colors: filterColors.length ? filterColors : undefined,
    colorMatch: filterColors.length ? "subset" : undefined,
    ownedOnly: options.ownedOnly ?? true,
    excludeCardIds: [cardId],
    page: 1,
    pageSize: 900
  });

  const targetDerivedSet = new Set(derivedSlugs);
  const tribeSet = new Set(tribes.map((tribe) => tribe.toLowerCase()));
  const ranked: Array<{ card: CardSummary; score: number; reasons: string[] }> = [];

  for (const candidate of candidateResponse.items) {
    if (candidate.typeLine.toLowerCase().includes("basic") && candidate.typeLine.toLowerCase().includes("land")) {
      continue;
    }
    const candidateFeatures = classifyCoachCard({
      oracleText: candidate.oracleText,
      typeLine: candidate.typeLine,
      manaValue: candidate.manaValue,
      keywords: candidate.keywords,
      mechanics: candidate.mechanics.map((mechanic) => mechanic.slug)
    });

    let score = 0;
    const reasons: string[] = [];

    for (const [themeSlug, targetEvidence] of features.themes.entries()) {
      if (themeSlug === "typal") continue;
      const candidateEvidence = candidateFeatures.themes.get(themeSlug);
      if (!candidateEvidence) continue;
      const targetRelations = new Set(targetEvidence.map((item) => item.relation));
      const candidateRelations = new Set(candidateEvidence.map((item) => item.relation));
      const themeLabel = COACH_THEMES.find((theme) => theme.slug === themeSlug)?.label ?? themeSlug;
      if (
        (targetRelations.has("enabler") && candidateRelations.has("payoff")) ||
        (targetRelations.has("payoff") && candidateRelations.has("enabler"))
      ) {
        score += 45;
        reasons.push(`Enabler ↔ Payoff for ${themeLabel}`);
      } else {
        score += 24;
        reasons.push(`Shares ${themeLabel} plan`);
      }
    }

    for (const mechanic of candidate.mechanics) {
      if (mechanic.type === "derived" && targetDerivedSet.has(mechanic.slug)) {
        score += 18;
        if (reasons.length < 3) {
          reasons.push(`Shares ${mechanic.label}`);
        }
      }
    }

    if (tribeSet.size > 0) {
      const candidateTribes = extractSubtypes(candidate.typeLine).map((t) => t.toLowerCase());
      const oracleLower = candidate.oracleText.toLowerCase();
      const mentionsTribe = [...tribeSet].some((tribe) => oracleLower.includes(tribe));
      if (mentionsTribe) {
        score += 36;
        reasons.push(`Cares about ${tribes[0]}`);
      } else if (candidateTribes.some((tribe) => tribeSet.has(tribe))) {
        score += 16;
        reasons.push(`Matching tribe (${tribes[0]})`);
      }
    }

    if (score >= 22) {
      ranked.push({
        card: candidate,
        score: score + Math.min(candidate.ownedCount, 4) * 2,
        reasons: reasons.slice(0, 3)
      });
    }
  }

  ranked.sort(
    (left, right) =>
      right.score - left.score ||
      right.card.ownedCount - left.card.ownedCount ||
      left.card.name.localeCompare(right.card.name)
  );

  const topMechanics = derivedSlugs.slice(0, 2);
  const labelParts = [
    ...themes.slice(0, 2).map((theme) => theme.label),
    ...(themes.length === 0 ? mechanicRows.filter((r) => r.tag_type === "derived").slice(0, 2).map((r) => r.tag_label) : []),
    ...(tribes.length > 0 && themes.length === 0 ? [tribes[0]!] : [])
  ];

  return {
    cardId: cardRow.id,
    cardName: cardRow.name,
    themes,
    tribes,
    suggestedFilter: {
      colors: filterColors,
      colorMatch: "subset",
      mechanics: topMechanics,
      subtypes: topMechanics.length === 0 && tribes[0] ? tribes[0] : "",
      label: labelParts.length ? labelParts.join(" · ") : cardRow.name
    },
    partners: ranked.slice(0, options.limit ?? 16).map(({ card, reasons }) => ({
      card,
      reasons
    }))
  };
};
