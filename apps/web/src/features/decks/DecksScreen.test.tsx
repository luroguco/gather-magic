import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Deck } from "../../types";
import { DecksScreen } from "./DecksScreen";

const deck: Deck = {
  id: "deck-1",
  name: "Arena Deck",
  format: "standard",
  notes: "",
  createdAt: "2026-07-27T00:00:00.000Z",
  updatedAt: "2026-07-27T00:00:00.000Z",
  source: "arena",
  externalId: "arena-deck-1",
  sourceFormat: "Standard",
  sourceUpdatedAt: "2026-07-27T00:00:00.000Z",
  lastPlayedAt: null,
  isFavorite: false,
  cards: []
};

const baseProps = {
  deckList: [
    {
      ...deck,
      cardRows: 0,
      totalCards: 0,
      colorIdentity: ["W", "U"],
      ownedCardCount: 0,
      missingCardCount: 0
    }
  ],
  activeDeck: deck,
  deckName: "New Arena Deck",
  deckFormat: "standard" as const,
  onDeckNameChange: vi.fn(),
  onDeckFormatChange: vi.fn(),
  onCreateDeck: vi.fn(),
  onSelectDeck: vi.fn(),
  onSaveDeck: vi.fn().mockResolvedValue(undefined),
  onForkDeck: vi.fn().mockResolvedValue(undefined),
  onDeleteDeck: vi.fn().mockResolvedValue(undefined),
  onImportedDeck: vi.fn(),
  validation: null,
  onRefreshValidation: vi.fn().mockResolvedValue(undefined),
  deckSort: "added" as const,
  deckGroup: "section" as const,
  onDeckSortChange: vi.fn(),
  onDeckGroupChange: vi.fn(),
  onChangeDeckQuantity: vi.fn().mockResolvedValue(undefined),
  onAddCardToActiveDeck: vi.fn().mockResolvedValue(undefined),
  onSwapDeckCard: vi.fn().mockResolvedValue(undefined),
  onActiveDeckChange: vi.fn(),
  onOpenCardDetailById: vi.fn(),
  arenaDeckPreview: null,
  arenaDeckPreviewLoading: false,
  arenaDeckSyncing: false,
  includeStarterDecks: false,
  onIncludeStarterDecksChange: vi.fn(),
  onPreviewArenaDecks: vi.fn(),
  onSyncArenaDecks: vi.fn(),
  bulkExportLoading: false,
  bulkExportStatus: "idle" as const,
  onCopyAllDecks: vi.fn(),
  onDownloadAllDecks: vi.fn()
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("DecksScreen Workbench and Library", () => {
  it("shows read-only Arena snapshot banner, Export & Notes tab, and copies exact Arena payload", async () => {
    const fetchMock = vi.fn().mockImplementation((input: string) => {
      if (String(input).includes("/analyze")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              deckId: "deck-1",
              format: "standard",
              colorIdentity: ["W", "U"],
              curve: [
                { bucket: "0", count: 0, creatures: 0, noncreatures: 0 },
                { bucket: "1", count: 2, creatures: 2, noncreatures: 0 },
                { bucket: "2", count: 4, creatures: 2, noncreatures: 2 },
                { bucket: "3", count: 0, creatures: 0, noncreatures: 0 },
                { bucket: "4", count: 0, creatures: 0, noncreatures: 0 },
                { bucket: "5", count: 0, creatures: 0, noncreatures: 0 },
                { bucket: "6+", count: 0, creatures: 0, noncreatures: 0 }
              ],
              averageManaValue: 1.67,
              typeBreakdown: {
                creatures: 4,
                instants: 2,
                sorceries: 0,
                artifacts: 0,
                enchantments: 0,
                planeswalkers: 0,
                lands: 0,
                other: 0
              },
              manaSummary: [{ color: "W", pipDemand: 4, manaSources: 0 }],
              roleCoverage: [],
              cardRoles: {},
              topThemes: [],
              topTribes: [],
              craftCost: { common: 0, uncommon: 0, rare: 0, mythic: 0, totalMissing: 0 },
              ownedSummary: { totalCards: 0, ownedCopies: 0, missingCopies: 0 }
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ total: 0, page: 1, pageSize: 40, items: [] }), { status: 200 })
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText }
    });
    const exportText = "Deck\n2 Angelic Blink (TST) 1";

    render(
      <DecksScreen
        {...baseProps}
        deckView="workbench"
        exportText={exportText}
        onDeckViewChange={vi.fn()}
      />
    );

    expect(screen.getByText(/Synced Arena Snapshot \(Read-Only\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Export & Notes" }));
    expect(screen.getByLabelText("Arena export code")).toHaveValue(exportText);
    fireEvent.click(screen.getByRole("button", { name: "Export deck" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(exportText));
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("renders Deck Library with search, source tabs, and Fork to Brew action", () => {
    const onForkDeck = vi.fn().mockResolvedValue(undefined);
    const onDeckViewChange = vi.fn();

    render(
      <DecksScreen
        {...baseProps}
        deckView="library"
        exportText=""
        onDeckViewChange={onDeckViewChange}
        onForkDeck={onForkDeck}
      />
    );

    expect(screen.getByRole("heading", { name: "Deck Library" })).toBeInTheDocument();
    expect(screen.getByText("Arena Deck")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Fork to Brew" }));
    expect(onForkDeck).toHaveBeenCalledWith("deck-1");
  });
});
