import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { buildApp } from "../app.js";
import { createDatabase, type DbHandle } from "../lib/database.js";
import { syncCardsFromBulkData } from "../services/cardData.js";
import { importCollectionCsv } from "../services/collectionImport.js";

const workbenchFixtureCards = [
  {
    id: "print-white-token",
    oracle_id: "oracle-white-token",
    arena_id: 3001,
    name: "Resolute Reinforcements",
    oracle_text: "Flash. When this creature enters, create a 1/1 white Soldier creature token.",
    mana_cost: "{1}{W}",
    cmc: 2,
    colors: ["W"],
    color_identity: ["W"],
    type_line: "Creature — Human Soldier",
    rarity: "uncommon",
    layout: "normal",
    keywords: ["Flash"],
    legalities: { standard: "legal", brawl: "legal" },
    set: "DMU",
    collector_number: "29",
    released_at: "2024-09-01",
    games: ["arena"],
    image_uris: { normal: "https://example.com/resolute.jpg" }
  },
  {
    id: "print-wb-sac",
    oracle_id: "oracle-wb-sac",
    arena_id: 3002,
    name: "Bartolome del Presidio",
    oracle_text: "Sacrifice another creature or artifact: Put a +1/+1 counter on Bartolome del Presidio.",
    mana_cost: "{W}{B}",
    cmc: 2,
    colors: ["W", "B"],
    color_identity: ["W", "B"],
    type_line: "Legendary Creature — Vampire Knight",
    rarity: "uncommon",
    layout: "normal",
    keywords: [],
    legalities: { standard: "legal", brawl: "legal" },
    set: "LCI",
    collector_number: "224",
    released_at: "2024-11-01",
    games: ["arena"],
    image_uris: { normal: "https://example.com/bartolome.jpg" }
  },
  {
    id: "print-wb-token-sac",
    oracle_id: "oracle-wb-token-sac",
    arena_id: 3003,
    name: "Rite of Oblivion",
    oracle_text: "As an additional cost to cast this spell, sacrifice a nonland permanent. Exile target nonland permanent. Create a 1/1 Spirit token.",
    mana_cost: "{W}{B}",
    cmc: 2,
    colors: ["W", "B"],
    color_identity: ["W", "B"],
    type_line: "Sorcery",
    rarity: "rare",
    layout: "normal",
    keywords: [],
    legalities: { standard: "legal", brawl: "legal" },
    set: "MID",
    collector_number: "237",
    released_at: "2023-09-01",
    games: ["arena"],
    image_uris: { normal: "https://example.com/rite.jpg" }
  },
  {
    id: "print-removal-b",
    oracle_id: "oracle-removal-b",
    arena_id: 3004,
    name: "Go for the Throat",
    oracle_text: "Destroy target nonartifact creature.",
    mana_cost: "{1}{B}",
    cmc: 2,
    colors: ["B"],
    color_identity: ["B"],
    type_line: "Instant",
    rarity: "uncommon",
    layout: "normal",
    keywords: [],
    legalities: { standard: "legal", brawl: "legal" },
    set: "BRO",
    collector_number: "102",
    released_at: "2024-01-01",
    games: ["arena"],
    image_uris: { normal: "https://example.com/go-for-the-throat.jpg" }
  },
  {
    id: "print-removal-w",
    oracle_id: "oracle-removal-w",
    arena_id: 3005,
    name: "Get Lost",
    oracle_text: "Destroy target creature, enchantment, or planeswalker.",
    mana_cost: "{1}{W}",
    cmc: 2,
    colors: ["W"],
    color_identity: ["W"],
    type_line: "Instant",
    rarity: "rare",
    layout: "normal",
    keywords: [],
    legalities: { standard: "legal", brawl: "legal" },
    set: "LCI",
    collector_number: "14",
    released_at: "2024-11-01",
    games: ["arena"],
    image_uris: { normal: "https://example.com/get-lost.jpg" }
  },
  {
    id: "print-red-burn",
    oracle_id: "oracle-red-burn",
    arena_id: 3006,
    name: "Lightning Strike",
    oracle_text: "Lightning Strike deals 3 damage to any target.",
    mana_cost: "{1}{R}",
    cmc: 2,
    colors: ["R"],
    color_identity: ["R"],
    type_line: "Instant",
    rarity: "common",
    layout: "normal",
    keywords: [],
    legalities: { standard: "legal", brawl: "legal" },
    set: "DMU",
    collector_number: "137",
    released_at: "2024-09-01",
    games: ["arena"],
    image_uris: { normal: "https://example.com/strike.jpg" }
  },
  {
    id: "print-colorless-artifact",
    oracle_id: "oracle-colorless-artifact",
    arena_id: 3007,
    name: "Arcane Signet",
    oracle_text: "{T}: Add one mana of any color in your commander's color identity.",
    mana_cost: "{2}",
    cmc: 2,
    colors: [],
    color_identity: [],
    produced_mana: ["W", "U", "B", "R", "G"],
    type_line: "Artifact",
    rarity: "common",
    layout: "normal",
    keywords: [],
    legalities: { standard: "not_legal", brawl: "legal" },
    set: "ELD",
    collector_number: "331",
    released_at: "2023-01-01",
    games: ["arena"],
    image_uris: { normal: "https://example.com/signet.jpg" }
  },
  {
    id: "print-plains",
    oracle_id: "oracle-plains",
    arena_id: 3008,
    name: "Plains",
    oracle_text: "({T}: Add {W}.)",
    mana_cost: null,
    cmc: 0,
    colors: [],
    color_identity: ["W"],
    produced_mana: ["W"],
    type_line: "Basic Land — Plains",
    rarity: "common",
    layout: "normal",
    keywords: [],
    legalities: { standard: "legal", brawl: "legal" },
    set: "DMU",
    collector_number: "262",
    released_at: "2024-09-01",
    games: ["arena"],
    image_uris: { normal: "https://example.com/plains.jpg" }
  }
] as const;

const ownedCsv = `Id,Name,Set,Color,Rarity,Count,PrintCount
3001,"Resolute Reinforcements",DMU,White,Uncommon,4,4
3002,"Bartolome del Presidio",LCI,Multicolor,Uncommon,2,2
3004,"Go for the Throat",BRO,Black,Uncommon,4,4
3005,"Get Lost",LCI,White,Rare,3,3
3007,"Arcane Signet",ELD,Colorless,Common,4,4
3008,"Plains",DMU,Colorless,Common,20,20
`;

describe("Deck workbench & advanced search APIs", () => {
  let db: DbHandle;
  let app: ReturnType<typeof buildApp>;

  beforeEach(() => {
    db = createDatabase(":memory:");
    syncCardsFromBulkData(db, [...workbenchFixtureCards]);
    importCollectionCsv(db, ownedCsv);
    app = buildApp(db);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it("supports colorMatch subset, exact, colorless, mechanicsMode=all, and server sorting", async () => {
    const subsetRes = await app.inject({
      method: "GET",
      url: "/api/cards/search?colors=W,B&colorMatch=subset"
    });
    expect(subsetRes.statusCode).toBe(200);
    const subsetNames = subsetRes.json().items.map((item: { name: string }) => item.name);
    expect(subsetNames).toContain("Resolute Reinforcements");
    expect(subsetNames).toContain("Bartolome del Presidio");
    expect(subsetNames).toContain("Arcane Signet");
    expect(subsetNames).not.toContain("Lightning Strike");

    const exactRes = await app.inject({
      method: "GET",
      url: "/api/cards/search?colors=W,B&colorMatch=exact"
    });
    expect(exactRes.statusCode).toBe(200);
    const exactNames = exactRes.json().items.map((item: { name: string }) => item.name);
    expect(exactNames).toEqual(["Bartolome del Presidio", "Rite of Oblivion"]);

    const colorlessRes = await app.inject({
      method: "GET",
      url: "/api/cards/search?colors=C&colorMatch=subset"
    });
    expect(colorlessRes.json().items.map((item: { name: string }) => item.name)).toEqual([
      "Arcane Signet"
    ]);

    const mechAllRes = await app.inject({
      method: "GET",
      url: "/api/cards/search?mechanics=sacrifice,token-creation&mechanicsMode=all"
    });
    expect(mechAllRes.json().items.map((item: { name: string }) => item.name)).toEqual([
      "Rite of Oblivion"
    ]);

    const sortedByRarity = await app.inject({
      method: "GET",
      url: "/api/cards/search?sortBy=rarity&sortDir=desc&pageSize=2"
    });
    expect(sortedByRarity.json().items).toHaveLength(2);
    expect(sortedByRarity.json().items[0].rarity).toBe("rare");
  });

  it("protects synced Arena decks as read-only snapshots and forks them into editable local brews", async () => {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO decks (id, name, format, notes, created_at, updated_at, source, external_id)
       VALUES ('arena-snap-1', 'Orzhov Arena', 'standard', '', ?, ?, 'arena', 'ext-1')`
    ).run(now, now);
    db.prepare(
      `INSERT INTO deck_cards (deck_id, card_id, quantity, section) VALUES ('arena-snap-1', 'oracle-wb-sac', 2, 'main')`
    ).run();

    const patchRes = await app.inject({
      method: "PATCH",
      url: "/api/decks/arena-snap-1",
      payload: { name: "Tampered" }
    });
    expect(patchRes.statusCode).toBe(409);
    expect(patchRes.json().code).toBe("ARENA_SNAPSHOT_READ_ONLY");

    const deleteArenaRes = await app.inject({
      method: "DELETE",
      url: "/api/decks/arena-snap-1"
    });
    expect(deleteArenaRes.statusCode).toBe(409);

    const forkRes = await app.inject({
      method: "POST",
      url: "/api/decks/arena-snap-1/fork",
      payload: { name: "Orzhov Local Brew" }
    });
    expect(forkRes.statusCode).toBe(200);
    const forked = forkRes.json();
    expect(forked.source).toBe("local");
    expect(forked.forkedFromDeckId).toBe("arena-snap-1");
    expect(forked.cards).toHaveLength(1);
    expect(forked.cards[0].imageUrl).toBe("https://example.com/bartolome.jpg");

    const editForkRes = await app.inject({
      method: "PATCH",
      url: `/api/decks/${forked.id}`,
      payload: { name: "Orzhov Tuned", isFavorite: true }
    });
    expect(editForkRes.statusCode).toBe(200);
    expect(editForkRes.json().isFavorite).toBe(true);

    const deleteForkRes = await app.inject({
      method: "DELETE",
      url: `/api/decks/${forked.id}`
    });
    expect(deleteForkRes.statusCode).toBe(200);
  });

  it("previews and imports pasted Arena decklists with ownership and wildcard counts", async () => {
    const deckText = [
      "Deck",
      "4 Resolute Reinforcements (DMU) 29",
      "2 Rite of Oblivion",
      "4 Plains",
      "1 Nonexistent Card"
    ].join("\n");

    const previewRes = await app.inject({
      method: "POST",
      url: "/api/decks/import-text/preview",
      payload: { format: "standard", text: deckText }
    });
    expect(previewRes.statusCode).toBe(200);
    expect(previewRes.json()).toMatchObject({
      totalCards: 10,
      ownedCopies: 8,
      missingCopies: 2,
      craftCost: { common: 0, uncommon: 0, rare: 2, mythic: 0 }
    });
    expect(previewRes.json().unmatchedLines).toHaveLength(1);

    const importRes = await app.inject({
      method: "POST",
      url: "/api/decks/import-text",
      payload: { name: "Pasted Orzhov", format: "standard", text: deckText }
    });
    expect(importRes.statusCode).toBe(200);
    expect(importRes.json().deck.name).toBe("Pasted Orzhov");
    expect(importRes.json().deck.cards).toHaveLength(3);
  });

  it("analyzes a deck with Deck Lens, suggests owned swaps, and finds card synergies", async () => {
    const createdRes = await app.inject({
      method: "POST",
      url: "/api/decks",
      payload: {
        name: "Orzhov Sac Test",
        format: "standard",
        cards: [
          { cardId: "oracle-wb-sac", quantity: 2, section: "main" },
          { cardId: "oracle-wb-token-sac", quantity: 2, section: "main" },
          { cardId: "oracle-plains", quantity: 12, section: "main" }
        ]
      }
    });
    const deckId = createdRes.json().id as string;

    const analyzeRes = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/analyze`
    });
    expect(analyzeRes.statusCode).toBe(200);
    const analysis = analyzeRes.json();
    expect(analysis.colorIdentity).toEqual(["W", "B"]);
    expect(analysis.typeBreakdown.lands).toBe(12);
    expect(analysis.craftCost.rare).toBe(2);
    expect(analysis.manaSummary.some((c: { color: string; pipDemand: number }) => c.color === "W" && c.pipDemand === 4)).toBe(true);
    expect(analysis.roleCoverage.some((r: { role: string }) => r.role === "interaction")).toBe(true);

    // Find owned swaps for the unowned Rite of Oblivion (2-MV interaction in WB)
    const swapRes = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/swaps/oracle-wb-token-sac?ownedOnly=true`
    });
    expect(swapRes.statusCode).toBe(200);
    const swapNames = swapRes.json().suggestions.map((item: { card: { name: string } }) => item.card.name);
    expect(swapNames).toEqual(expect.arrayContaining(["Go for the Throat", "Get Lost"]));
    expect(swapNames).not.toContain("Lightning Strike");

    // Find synergies for Bartolome del Presidio (tokens + sacrifice)
    const synergyRes = await app.inject({
      method: "GET",
      url: "/api/cards/oracle-wb-sac/synergies?format=standard&ownedOnly=true"
    });
    expect(synergyRes.statusCode).toBe(200);
    expect(synergyRes.json().partners.map((p: { card: { name: string } }) => p.card.name)).toContain(
      "Resolute Reinforcements"
    );
  });
});
