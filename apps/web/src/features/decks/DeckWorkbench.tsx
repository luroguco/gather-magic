import { useCallback, useEffect, useMemo, useState } from "react";

import {
  analyzeDeck,
  getCardSynergies,
  getDeckSwaps,
  searchCards
} from "../../api";
import {
  CardCornerVisual,
  ColorStrip,
  OwnershipDots,
  getCardAccentColors
} from "../../cardPresentation";
import type {
  CardSummary,
  Deck,
  DeckCard,
  DeckLensAnalysis,
  DeckListItem,
  DeckSwapsResponse,
  ValidationResult
} from "../../types";
import { useCardHover } from "../shared/CardHoverPreview";
import {
  CARD_TYPES,
  DECK_FORMATS,
  FORMATS
} from "../shared/filterState";
import { DeckDisplayControls } from "./DeckDisplayControls";

type WorkbenchViewMode = "rows" | "curve" | "lens" | "export";
type DeckGroupMode = "none" | "section" | "typeLine" | "manaValue" | "role";

type DeckWorkbenchProps = {
  deckList: DeckListItem[];
  activeDeck: Deck;
  validation: ValidationResult | null;
  exportText: string;
  deckSort: "added" | "name" | "manaValue" | "typeLine" | "quantity";
  deckGroup: "none" | "section" | "typeLine" | "manaValue";
  onDeckSortChange: (value: "added" | "name" | "manaValue" | "typeLine" | "quantity") => void;
  onDeckGroupChange: (value: "none" | "section" | "typeLine" | "manaValue") => void;
  onBackToLibrary: () => void;
  onSelectDeck: (deckId: string) => void;
  onSaveDeck: (deck: Deck) => Promise<void>;
  onForkDeck: (deckId: string) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
  onActiveDeckChange: (deck: Deck) => void;
  onChangeDeckQuantity: (
    cardId: string,
    section: DeckCard["section"],
    delta: number
  ) => Promise<void>;
  onAddCardToActiveDeck: (
    card: CardSummary,
    section: DeckCard["section"]
  ) => Promise<void>;
  onSwapDeckCard: (
    fromCardId: string,
    fromSection: DeckCard["section"],
    replacementCard: CardSummary
  ) => Promise<void>;
  onRefreshValidation: (deckId: string) => Promise<void>;
  onOpenCardDetailById: (cardId: string) => void;
};

type SearchFacetPreset = {
  label: string;
  mechanics?: string[] | undefined;
  types?: string[] | undefined;
  subtypes?: string | undefined;
  q?: string | undefined;
  manaValueBucket?: string | undefined;
};

const COLOR_DOT_CLASSES: Record<string, string> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
  C: "colorless"
};

const getFormatLabel = (format: Deck["format"]) =>
  DECK_FORMATS.find(([value]) => value === format)?.[1] ?? format;

const isArenaFormat = (format: Deck["format"]) =>
  FORMATS.some(([value]) => value === format);

const getTypeBucket = (typeLine: string) =>
  CARD_TYPES.find((type) => typeLine.toLowerCase().includes(type.toLowerCase())) ?? "Other";

const getCurvePileKey = (card: DeckCard) => {
  if (card.section === "commander") return "commander";
  if (card.section === "sideboard") return "sideboard";
  if ((card.typeLine ?? "").toLowerCase().includes("land")) return "lands";
  const mv = Math.floor(card.manaValue ?? 0);
  if (mv <= 1) return "0-1";
  if (mv >= 6) return "6+";
  return String(mv);
};

const CURVE_PILE_ORDER: Array<{ key: string; label: string }> = [
  { key: "commander", label: "Commander" },
  { key: "0-1", label: "MV 0–1" },
  { key: "2", label: "MV 2" },
  { key: "3", label: "MV 3" },
  { key: "4", label: "MV 4" },
  { key: "5", label: "MV 5" },
  { key: "6+", label: "MV 6+" },
  { key: "lands", label: "Lands" },
  { key: "sideboard", label: "Sideboard" }
];

export function DeckWorkbench({
  deckList,
  activeDeck,
  validation,
  exportText,
  deckSort,
  deckGroup,
  onDeckSortChange,
  onDeckGroupChange,
  onBackToLibrary,
  onSelectDeck,
  onSaveDeck,
  onForkDeck,
  onDeleteDeck,
  onActiveDeckChange,
  onChangeDeckQuantity,
  onAddCardToActiveDeck,
  onSwapDeckCard,
  onRefreshValidation,
  onOpenCardDetailById
}: DeckWorkbenchProps) {
  const { showPreview, movePreview, hidePreview } = useCardHover();
  const isReadOnly = activeDeck.source === "arena";
  const showCommander =
    activeDeck.format === "brawl" || activeDeck.format === "standardbrawl";

  const [viewMode, setViewMode] = useState<WorkbenchViewMode>("rows");
  const [groupByRole, setGroupByRole] = useState(false);
  const [searchOpen, setSearchOpen] = useState(true);
  const [exportCopyStatus, setExportCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [forking, setForking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Deck Lens analysis state
  const [analysis, setAnalysis] = useState<DeckLensAnalysis | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);

  // Owned Swaps state
  const [swapTarget, setSwapTarget] = useState<{
    cardId: string;
    cardName: string;
    section: DeckCard["section"];
  } | null>(null);
  const [swapOwnedOnly, setSwapOwnedOnly] = useState(true);
  const [swapData, setSwapData] = useState<DeckSwapsResponse | null>(null);
  const [swapLoading, setSwapLoading] = useState(false);

  // Workbench Left Search Pane state (Owned-only ON by default, deck-color-scoped by default)
  const [wbQuery, setWbQuery] = useState("");
  const [wbOwnedOnly, setWbOwnedOnly] = useState(true);
  const [wbScopeColors, setWbScopeColors] = useState(true);
  const [wbHideInDeck, setWbHideInDeck] = useState(false);
  const [wbType, setWbType] = useState<string>("");
  const [wbMvBucket, setWbMvBucket] = useState<string>("");
  const [wbPreset, setWbPreset] = useState<SearchFacetPreset | null>(null);
  const [wbResults, setWbResults] = useState<CardSummary[]>([]);
  const [wbTotal, setWbTotal] = useState(0);
  const [wbPage, setWbPage] = useState(1);
  const [wbLoading, setWbLoading] = useState(false);
  const [wbLoadingMore, setWbLoadingMore] = useState(false);
  const [synergyNotice, setSynergyNotice] = useState("");

  useEffect(() => {
    setExportCopyStatus("idle");
  }, [exportText]);

  // Reset transient panels when switching deck
  useEffect(() => {
    setSwapTarget(null);
    setSwapData(null);
    setConfirmDelete(false);
    setWbPreset(null);
    setSynergyNotice("");
  }, [activeDeck.id]);

  // Live Deck Lens analysis whenever deck composition changes
  const deckCardSignature = useMemo(
    () =>
      activeDeck.cards
        .map((card) => `${card.cardId}:${card.section}:${card.quantity}`)
        .join("|"),
    [activeDeck.cards]
  );

  useEffect(() => {
    let active = true;
    setAnalysisLoading(true);
    void analyzeDeck(activeDeck.id)
      .then((result) => {
        if (active && result && Array.isArray(result.curve)) {
          setAnalysis(result);
        }
      })
      .catch(() => {
        if (active) {
          setAnalysis(null);
        }
      })
      .finally(() => {
        if (active) {
          setAnalysisLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [activeDeck.id, deckCardSignature]);

  // Load swaps when swapTarget changes
  useEffect(() => {
    if (!swapTarget) {
      setSwapData(null);
      return;
    }
    let active = true;
    setSwapLoading(true);
    void getDeckSwaps(activeDeck.id, swapTarget.cardId, swapOwnedOnly)
      .then((result) => {
        if (active) {
          setSwapData(result);
        }
      })
      .catch(() => {
        if (active) {
          setSwapData(null);
        }
      })
      .finally(() => {
        if (active) {
          setSwapLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [activeDeck.id, swapOwnedOnly, swapTarget]);

  const deckColors = useMemo(() => {
    if (analysis?.colorIdentity.length) {
      return analysis.colorIdentity;
    }
    const colors = new Set<string>();
    for (const card of activeDeck.cards) {
      for (const c of card.colorIdentity ?? card.colors ?? []) {
        colors.add(c);
      }
    }
    return ["W", "U", "B", "R", "G"].filter((c) => colors.has(c));
  }, [activeDeck.cards, analysis?.colorIdentity]);

  const deckQuantityByCardId = useMemo(() => {
    const map = new Map<string, number>();
    for (const card of activeDeck.cards) {
      map.set(card.cardId, (map.get(card.cardId) ?? 0) + card.quantity);
    }
    return map;
  }, [activeDeck.cards]);

  const buildWorkbenchSearchParams = useCallback(
    (page: number) => {
      const params = new URLSearchParams();
      const effectiveQuery = wbQuery.trim() || wbPreset?.q || "";
      if (effectiveQuery) params.set("q", effectiveQuery);
      if (isArenaFormat(activeDeck.format)) {
        params.set("format", activeDeck.format);
      }
      if (wbOwnedOnly) {
        params.set("ownedOnly", "true");
      }
      if (wbScopeColors && deckColors.length > 0) {
        params.set("colors", deckColors.join(","));
        params.set("colorMatch", "subset");
      }
      const types = wbType ? [wbType] : wbPreset?.types ?? [];
      if (types.length) {
        params.set("types", types.join(","));
      }
      if (wbPreset?.mechanics?.length) {
        params.set("mechanics", wbPreset.mechanics.join(","));
        params.set("mechanicsMode", "any");
      }
      if (wbPreset?.subtypes) {
        params.set("subtypes", wbPreset.subtypes);
      }
      const mv = wbMvBucket || wbPreset?.manaValueBucket || "";
      if (mv === "0-1") {
        params.set("manaValueMin", "0");
        params.set("manaValueMax", "1");
      } else if (mv === "6+") {
        params.set("manaValueMin", "6");
      } else if (mv === "5+") {
        params.set("manaValueMin", "5");
      } else if (mv && /^\d+$/.test(mv)) {
        params.set("manaValueMin", mv);
        params.set("manaValueMax", mv);
      }
      if (wbHideInDeck && activeDeck.cards.length > 0) {
        params.set(
          "excludeCardIds",
          [...new Set(activeDeck.cards.map((c) => c.cardId))].slice(0, 300).join(",")
        );
      }
      params.set("sortBy", "owned");
      params.set("sortDir", "desc");
      params.set("page", String(page));
      params.set("pageSize", "40");
      return params;
    },
    [
      activeDeck.cards,
      activeDeck.format,
      deckColors,
      wbHideInDeck,
      wbMvBucket,
      wbOwnedOnly,
      wbPreset,
      wbQuery,
      wbScopeColors,
      wbType
    ]
  );

  // Run workbench search pane query
  useEffect(() => {
    if (!searchOpen) {
      return;
    }
    let active = true;
    const timeoutId = window.setTimeout(() => {
      setWbLoading(true);
      void searchCards(buildWorkbenchSearchParams(1))
        .then((response) => {
          if (active) {
            setWbResults(response.items);
            setWbTotal(response.total);
            setWbPage(1);
          }
        })
        .catch(() => {
          if (active) {
            setWbResults([]);
            setWbTotal(0);
          }
        })
        .finally(() => {
          if (active) {
            setWbLoading(false);
          }
        });
    }, 150);

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [buildWorkbenchSearchParams, searchOpen]);

  const handleLoadMoreWb = async () => {
    if (wbLoadingMore || wbResults.length >= wbTotal) return;
    const nextPage = wbPage + 1;
    try {
      setWbLoadingMore(true);
      const response = await searchCards(buildWorkbenchSearchParams(nextPage));
      setWbResults((current) => {
        const seen = new Set(current.map((card) => card.id));
        return [...current, ...response.items.filter((card) => !seen.has(card.id))];
      });
      setWbTotal(response.total);
      setWbPage(nextPage);
    } finally {
      setWbLoadingMore(false);
    }
  };

  const handleFindSynergyForCard = async (cardId: string, cardName: string) => {
    setSearchOpen(true);
    setSynergyNotice(`Finding owned synergies for ${cardName}…`);
    try {
      const response = await getCardSynergies(cardId, {
        format: isArenaFormat(activeDeck.format) ? activeDeck.format : undefined,
        ownedOnly: wbOwnedOnly,
        colors: wbScopeColors && deckColors.length ? deckColors : undefined
      });
      if (response.partners.length > 0) {
        setWbResults(response.partners.map((partner) => partner.card));
        setWbTotal(response.partners.length);
        setWbPreset({
          label: `Synergy with ${cardName}: ${response.suggestedFilter.label}`,
          mechanics: response.suggestedFilter.mechanics,
          subtypes: response.suggestedFilter.subtypes
        });
        setSynergyNotice(
          `Showing ${response.partners.length} synergy partner${response.partners.length === 1 ? "" : "s"} for ${cardName}.`
        );
      } else {
        setWbPreset({
          label: `Synergy with ${cardName}: ${response.suggestedFilter.label}`,
          mechanics: response.suggestedFilter.mechanics,
          subtypes: response.suggestedFilter.subtypes
        });
        setSynergyNotice(`Filtered by ${cardName}'s themes (${response.suggestedFilter.label}).`);
      }
    } catch {
      setSynergyNotice("");
    }
  };

  const handleCopyExport = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      setExportCopyStatus("copied");
    } catch {
      setExportCopyStatus("failed");
    }
  };

  const handleFork = async () => {
    try {
      setForking(true);
      await onForkDeck(activeDeck.id);
    } finally {
      setForking(false);
    }
  };

  // Group & sort deck cards for Rows view
  const effectiveGroup: DeckGroupMode = groupByRole ? "role" : deckGroup;

  const groupedDeckCards = useMemo(() => {
    const withIndex = activeDeck.cards.map((card, index) => ({
      ...card,
      addedIndex: index,
      displayName: card.cardName ?? card.cardId,
      displayTypeLine: card.typeLine ?? "",
      displayManaValue: card.manaValue ?? 0,
      roleInfo: analysis?.cardRoles[card.cardId]
    }));

    withIndex.sort((left, right) => {
      switch (deckSort) {
        case "added":
          return left.addedIndex - right.addedIndex;
        case "name":
          return left.displayName.localeCompare(right.displayName);
        case "manaValue":
          return (
            left.displayManaValue - right.displayManaValue ||
            left.displayName.localeCompare(right.displayName)
          );
        case "typeLine":
          return (
            left.displayTypeLine.localeCompare(right.displayTypeLine) ||
            left.displayName.localeCompare(right.displayName)
          );
        case "quantity":
          return right.quantity - left.quantity || left.displayName.localeCompare(right.displayName);
      }
    });

    const groups = new Map<
      string,
      { label: string; order: number | string; items: typeof withIndex }
    >();
    const sectionOrder = { commander: 0, main: 1, sideboard: 2 };
    const roleOrder: Record<string, number> = {
      commander: 0,
      threat: 1,
      finisher: 2,
      interaction: 3,
      advantage: 4,
      ramp: 5,
      protection: 6,
      land: 7
    };

    for (const item of withIndex) {
      let key = "all";
      let label = "All cards";
      let order: number | string = 0;

      if (effectiveGroup === "section") {
        key = item.section;
        label =
          item.section === "commander"
            ? "Commander"
            : item.section === "sideboard"
              ? "Sideboard"
              : "Main deck";
        order = sectionOrder[item.section];
      } else if (effectiveGroup === "typeLine") {
        key = getTypeBucket(item.displayTypeLine);
        label = key;
        order = key;
      } else if (effectiveGroup === "manaValue") {
        key = String(item.displayManaValue);
        label = `MV ${item.displayManaValue}`;
        order = item.displayManaValue;
      } else if (effectiveGroup === "role") {
        if (item.section === "commander") {
          key = "commander";
          label = "Commander";
          order = 0;
        } else if (item.section === "sideboard") {
          key = "sideboard";
          label = "Sideboard";
          order = 99;
        } else {
          key = item.roleInfo?.primaryRole ?? "threat";
          label = item.roleInfo?.primaryRoleLabel ?? "Threats";
          order = roleOrder[key] ?? 50;
        }
      }

      const existing = groups.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(key, { label, order, items: [item] });
      }
    }

    return [...groups.entries()]
      .map(([key, value]) => ({ key, ...value }))
      .sort((left, right) => {
        if (typeof left.order === "number" && typeof right.order === "number") {
          return left.order - right.order;
        }
        return String(left.order).localeCompare(String(right.order));
      });
  }, [activeDeck.cards, analysis?.cardRoles, deckSort, effectiveGroup]);

  // Group deck cards for Visual Curve Piles view
  const curvePiles = useMemo(() => {
    const map = new Map<string, DeckCard[]>();
    for (const card of activeDeck.cards) {
      const key = getCurvePileKey(card);
      const list = map.get(key) ?? [];
      list.push(card);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.cardName ?? a.cardId).localeCompare(b.cardName ?? b.cardId));
    }
    return CURVE_PILE_ORDER.map((pile) => ({
      ...pile,
      cards: map.get(pile.key) ?? []
    })).filter((pile) => pile.cards.length > 0);
  }, [activeDeck.cards]);

  const totalCards = activeDeck.cards.reduce((sum, card) => sum + card.quantity, 0);
  const maxCurveCount = Math.max(
    ...(analysis?.curve?.map((bucket) => bucket.count) ?? [1]),
    1
  );

  return (
    <div className="workbench-shell">
      {/* Top Workbench Header */}
      <section className="panel workbench-topbar">
        <div className="workbench-topbar-left">
          <button
            className="ghost-button subtle-button"
            onClick={onBackToLibrary}
            type="button"
          >
            ← Deck Library
          </button>

          <select
            aria-label="Switch active deck"
            className="workbench-deck-switcher"
            onChange={(event) => onSelectDeck(event.target.value)}
            value={activeDeck.id}
          >
            {deckList.map((deck) => (
              <option key={deck.id} value={deck.id}>
                {deck.name} ({getFormatLabel(deck.format)} · {deck.totalCards})
              </option>
            ))}
          </select>

          <span className={isReadOnly ? "deck-badge arena" : "deck-badge local"}>
            {isReadOnly ? "Arena Snapshot · Read-Only" : "Local Brew"}
          </span>
        </div>

        <div className="workbench-topbar-actions">
          <button
            className={searchOpen ? "ghost-button subtle-button active" : "ghost-button subtle-button"}
            onClick={() => setSearchOpen((open) => !open)}
            type="button"
          >
            {searchOpen ? "Hide Card Search" : "Show Card Search"}
          </button>

          {isReadOnly ? (
            <button
              className="primary-button"
              disabled={forking}
              onClick={() => void handleFork()}
              type="button"
            >
              {forking ? "Forking…" : "Fork to Local Brew"}
            </button>
          ) : (
            <>
              <button
                aria-label={activeDeck.isFavorite ? "Unfavorite deck" : "Favorite deck"}
                className={activeDeck.isFavorite ? "ghost-button subtle-button active" : "ghost-button subtle-button"}
                onClick={() => {
                  const next = { ...activeDeck, isFavorite: !activeDeck.isFavorite };
                  onActiveDeckChange(next);
                  void onSaveDeck(next);
                }}
                type="button"
              >
                {activeDeck.isFavorite ? "★ Favorite" : "☆ Favorite"}
              </button>
              <button
                className="ghost-button"
                onClick={() => void onSaveDeck(activeDeck)}
                type="button"
              >
                Save brew
              </button>
              {confirmDelete ? (
                <button
                  className="ghost-button danger-button"
                  onClick={() => void onDeleteDeck(activeDeck.id)}
                  type="button"
                >
                  Confirm delete
                </button>
              ) : (
                <button
                  className="ghost-button subtle-button"
                  onClick={() => setConfirmDelete(true)}
                  type="button"
                >
                  Delete
                </button>
              )}
            </>
          )}

          <button
            className="ghost-button"
            disabled={!exportText}
            onClick={() => void handleCopyExport()}
            type="button"
          >
            {exportCopyStatus === "copied" ? "Copied!" : "Copy Arena Text"}
          </button>
        </div>
      </section>

      {isReadOnly ? (
        <div className="workbench-readonly-banner" role="status">
          <div>
            <strong>Synced Arena Snapshot (Read-Only)</strong>
            <span>
              Inspect curve, Deck Lens diagnostics, and owned swaps freely. Fork to a local brew to
              make edits safely without affecting future Arena deck syncs.
            </span>
          </div>
          <button
            className="primary-button"
            disabled={forking}
            onClick={() => void handleFork()}
            type="button"
          >
            {forking ? "Forking…" : "Fork to Local Brew"}
          </button>
        </div>
      ) : null}

      {/* Live Deck Pulse Strip */}
      <section className="panel workbench-pulse-panel" aria-label="Deck analytics">
        <div className="workbench-pulse-curve">
          <div className="pulse-section-label">
            <span>Mana Curve</span>
            <small>{wbMvBucket ? `Filtered MV ${wbMvBucket} (click to clear)` : "Click a bar to filter search"}</small>
          </div>
          <div className="curve-bars">
            {(
              analysis?.curve ?? [
                { bucket: "0", count: 0, creatures: 0, noncreatures: 0 },
                { bucket: "1", count: 0, creatures: 0, noncreatures: 0 },
                { bucket: "2", count: 0, creatures: 0, noncreatures: 0 },
                { bucket: "3", count: 0, creatures: 0, noncreatures: 0 },
                { bucket: "4", count: 0, creatures: 0, noncreatures: 0 },
                { bucket: "5", count: 0, creatures: 0, noncreatures: 0 },
                { bucket: "6+", count: 0, creatures: 0, noncreatures: 0 }
              ]
            ).map((bucket) => {
              const heightPct = bucket.count > 0 ? Math.max(12, Math.round((bucket.count / maxCurveCount) * 100)) : 4;
              const isSelected = wbMvBucket === bucket.bucket;
              return (
                <button
                  className={isSelected ? "curve-bar-col active" : "curve-bar-col"}
                  key={bucket.bucket}
                  onClick={() => {
                    setSearchOpen(true);
                    setWbMvBucket((current) => (current === bucket.bucket ? "" : bucket.bucket));
                  }}
                  title={`MV ${bucket.bucket}: ${bucket.count} spells (${bucket.creatures} creatures, ${bucket.noncreatures} noncreatures)`}
                  type="button"
                >
                  <span className="curve-bar-count">{bucket.count || ""}</span>
                  <div className="curve-bar-track">
                    <div className="curve-bar-fill" style={{ height: `${heightPct}%` }} />
                  </div>
                  <span className="curve-bar-label">{bucket.bucket}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="workbench-pulse-mana">
          <div className="pulse-section-label">
            <span>Pips vs. Mana Sources</span>
            <small>{analysisLoading ? "Analyzing…" : `Avg MV ${analysis?.averageManaValue ?? 0}`}</small>
          </div>
          <div className="pulse-mana-rows">
            {(analysis?.manaSummary ?? []).map((entry) => (
              <div className="pulse-mana-pill" key={entry.color}>
                <span className={`mana-dot ${COLOR_DOT_CLASSES[entry.color] ?? "colorless"}`} />
                <strong>{entry.color}</strong>
                <span>{entry.pipDemand} pips</span>
                <small>{entry.manaSources} src</small>
              </div>
            ))}
          </div>
        </div>

        <div className="workbench-pulse-kpis">
          <div className="pulse-kpi">
            <span>Cards</span>
            <strong>{totalCards}</strong>
            <small>
              {analysis
                ? `${analysis.typeBreakdown.creatures}C · ${
                    analysis.typeBreakdown.instants +
                    analysis.typeBreakdown.sorceries +
                    analysis.typeBreakdown.artifacts +
                    analysis.typeBreakdown.enchantments +
                    analysis.typeBreakdown.planeswalkers
                  }S · ${analysis.typeBreakdown.lands}L`
                : getFormatLabel(activeDeck.format)}
            </small>
          </div>

          <button
            className={
              validation && validation.issues.length > 0 ? "pulse-kpi warning clickable" : "pulse-kpi clickable"
            }
            onClick={() => setViewMode("lens")}
            type="button"
          >
            <span>Legality</span>
            <strong>
              {validation === null
                ? "Check"
                : validation.issues.length === 0
                  ? "Legal"
                  : `${validation.issues.length} issue${validation.issues.length === 1 ? "" : "s"}`}
            </strong>
            <small>{getFormatLabel(activeDeck.format)}</small>
          </button>

          <button
            className={
              (analysis?.craftCost.totalMissing ?? 0) > 0
                ? "pulse-kpi missing clickable"
                : "pulse-kpi owned clickable"
            }
            onClick={() => setViewMode("lens")}
            type="button"
          >
            <span>Collection</span>
            <strong>
              {analysis
                ? analysis.craftCost.totalMissing === 0
                  ? "100% owned"
                  : `${analysis.ownedSummary.ownedCopies}/${analysis.ownedSummary.totalCards} owned`
                : "—"}
            </strong>
            <small>
              {analysis && analysis.craftCost.totalMissing > 0
                ? `Need ${analysis.craftCost.mythic}M ${analysis.craftCost.rare}R ${analysis.craftCost.uncommon}U ${analysis.craftCost.common}C`
                : "Ready to play"}
            </small>
          </button>
        </div>
      </section>

      {/* Main Split-Pane Workspace */}
      <div className={searchOpen ? "workbench-split" : "workbench-split search-hidden"}>
        {searchOpen ? (
          <aside className="panel workbench-search-pane" aria-label="Deck card search">
            <div className="panel-header">
              <div>
                <h3>Add Cards</h3>
                <span>
                  {wbLoading
                    ? "Searching…"
                    : `${wbTotal.toLocaleString()} ${wbOwnedOnly ? "owned" : "Arena"} matches`}
                </span>
              </div>
              <div className="wb-scope-toggles">
                <button
                  className={wbOwnedOnly ? "seg-chip active" : "seg-chip"}
                  onClick={() => setWbOwnedOnly((v) => !v)}
                  title="Default ON: show cards you own"
                  type="button"
                >
                  {wbOwnedOnly ? "Owned only" : "All Arena"}
                </button>
                {deckColors.length > 0 ? (
                  <button
                    className={wbScopeColors ? "seg-chip active" : "seg-chip"}
                    onClick={() => setWbScopeColors((v) => !v)}
                    title="Filter to deck color identity"
                    type="button"
                  >
                    {wbScopeColors ? `Fits ${deckColors.join("")}` : "Any color"}
                  </button>
                ) : null}
              </div>
            </div>

            <div className="wb-search-controls">
              <input
                aria-label="Search cards for deck"
                onChange={(event) => {
                  setWbQuery(event.target.value);
                  if (wbPreset && event.target.value.trim()) {
                    setSynergyNotice("");
                  }
                }}
                placeholder="Search name or oracle text…"
                value={wbQuery}
              />

              <div className="wb-quick-pills">
                {["", "0-1", "2", "3", "4", "5+"].map((mv) => (
                  <button
                    className={wbMvBucket === mv ? "chip active" : "chip"}
                    key={mv || "any-mv"}
                    onClick={() => setWbMvBucket(mv)}
                    type="button"
                  >
                    {mv ? `MV ${mv}` : "Any MV"}
                  </button>
                ))}
              </div>

              <div className="wb-quick-pills">
                {["", "Creature", "Instant", "Sorcery", "Enchantment", "Artifact", "Land"].map(
                  (type) => (
                    <button
                      className={wbType === type ? "chip active" : "chip"}
                      key={type || "any-type"}
                      onClick={() => setWbType(type)}
                      type="button"
                    >
                      {type || "All types"}
                    </button>
                  )
                )}
              </div>

              <label className="wb-checkbox-row">
                <input
                  checked={wbHideInDeck}
                  onChange={(event) => setWbHideInDeck(event.target.checked)}
                  type="checkbox"
                />
                <span>Hide cards already in deck</span>
              </label>

              {wbPreset || synergyNotice ? (
                <div className="wb-preset-banner">
                  <span>{synergyNotice || wbPreset?.label}</span>
                  <button
                    className="ghost-button subtle-button"
                    onClick={() => {
                      setWbPreset(null);
                      setSynergyNotice("");
                    }}
                    type="button"
                  >
                    Clear
                  </button>
                </div>
              ) : null}
            </div>

            <div className="wb-search-results">
              {wbResults.length === 0 && !wbLoading ? (
                <p className="empty-state">
                  No matching cards. Try toggling &ldquo;All Arena&rdquo; or clearing a filter.
                </p>
              ) : (
                wbResults.map((card) => {
                  const inDeckQty = deckQuantityByCardId.get(card.id) ?? 0;
                  return (
                    <div
                      className="wb-result-row"
                      key={card.id}
                      onMouseEnter={(event) =>
                        showPreview(
                          {
                            name: card.name,
                            imageUrl: card.imageUrl,
                            typeLine: card.typeLine,
                            oracleText: card.oracleText,
                            ownedLabel:
                              card.deckBuildingLimit === null
                                ? "Unlimited copies"
                                : `${card.ownedCount} playable · ${card.rawOwnedCount} owned`
                          },
                          event
                        )
                      }
                      onMouseLeave={hidePreview}
                      onMouseMove={movePreview}
                    >
                      {card.imageUrl ? (
                        <img
                          alt=""
                          aria-hidden="true"
                          className="wb-result-thumb"
                          loading="lazy"
                          src={card.imageUrl}
                        />
                      ) : null}
                      <div className="wb-result-main">
                        <button
                          className="wb-card-link"
                          onClick={() => onOpenCardDetailById(card.id)}
                          type="button"
                        >
                          <strong>{card.name}</strong>
                        </button>
                        <div className="wb-result-meta">
                          <span>{card.typeLine}</span>
                          {inDeckQty > 0 ? (
                            <span className="in-deck-pill">{inDeckQty} in deck</span>
                          ) : null}
                        </div>
                      </div>
                      <div className="wb-result-side">
                        <div className="wb-result-visuals">
                          <CardCornerVisual card={card} compactLand />
                          <OwnershipDots card={card} />
                        </div>
                        <div className="wb-result-actions">
                          <button
                            className="subtle-add"
                            disabled={isReadOnly}
                            onClick={() => void onAddCardToActiveDeck(card, "main")}
                            title={
                              isReadOnly
                                ? "Fork to Local Brew to add cards"
                                : "Add 1 to Main deck"
                            }
                            type="button"
                          >
                            +Main
                          </button>
                          {!showCommander ? (
                            <button
                              className="subtle-add"
                              disabled={isReadOnly}
                              onClick={() => void onAddCardToActiveDeck(card, "sideboard")}
                              type="button"
                            >
                              +Side
                            </button>
                          ) : (
                            <button
                              className="subtle-add"
                              disabled={isReadOnly}
                              onClick={() => void onAddCardToActiveDeck(card, "commander")}
                              type="button"
                            >
                              +Cmdr
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              {wbResults.length < wbTotal ? (
                <button
                  className="ghost-button subtle-button wb-load-more"
                  disabled={wbLoadingMore}
                  onClick={() => void handleLoadMoreWb()}
                  type="button"
                >
                  {wbLoadingMore
                    ? "Loading…"
                    : `Load more (${wbResults.length} of ${wbTotal.toLocaleString()})`}
                </button>
              ) : null}
            </div>
          </aside>
        ) : null}

        {/* Right / Main Deck Pane */}
        <section className="panel workbench-deck-pane">
          <div className="workbench-deck-header">
            <div className="workbench-deck-title-area">
              {isReadOnly ? (
                <h2>{activeDeck.name}</h2>
              ) : (
                <input
                  aria-label="Deck name"
                  className="workbench-name-input"
                  onChange={(event) =>
                    onActiveDeckChange({ ...activeDeck, name: event.target.value })
                  }
                  value={activeDeck.name}
                />
              )}
              <div className="workbench-view-tabs" role="tablist">
                {(
                  [
                    ["rows", "Grouped Rows"],
                    ["curve", "Visual Curve"],
                    ["lens", "Deck Lens"],
                    ["export", "Export & Notes"]
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    aria-selected={viewMode === mode}
                    className={viewMode === mode ? "view-button active" : "view-button"}
                    key={mode}
                    onClick={() => setViewMode(mode)}
                    role="tab"
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Inline Owned Swaps Drawer */}
          {swapTarget ? (
            <div className="workbench-swaps-panel">
              <div className="panel-header">
                <div>
                  <h3>Owned Swaps for {swapTarget.cardName}</h3>
                  <span>
                    Ranked by shared Coach role, synergy themes, derived mechanics, and mana value.
                  </span>
                </div>
                <div className="workbench-swaps-header-actions">
                  <button
                    className={swapOwnedOnly ? "seg-chip active" : "seg-chip"}
                    onClick={() => setSwapOwnedOnly((v) => !v)}
                    type="button"
                  >
                    {swapOwnedOnly ? "Owned only" : "Include unowned"}
                  </button>
                  <button
                    className="ghost-button subtle-button"
                    onClick={() => setSwapTarget(null)}
                    type="button"
                  >
                    Close
                  </button>
                </div>
              </div>
              {swapLoading ? (
                <p className="empty-state">Finding owned replacements…</p>
              ) : !swapData || swapData.suggestions.length === 0 ? (
                <p className="empty-state">
                  No close {swapOwnedOnly ? "owned " : ""}replacements found in your deck&apos;s
                  colors and format.
                </p>
              ) : (
                <div className="workbench-swaps-grid">
                  {swapData.suggestions.slice(0, 8).map((suggestion) => (
                    <div
                      className="swap-candidate-card"
                      key={suggestion.card.id}
                      onMouseEnter={(event) =>
                        showPreview(
                          {
                            name: suggestion.card.name,
                            imageUrl: suggestion.card.imageUrl,
                            typeLine: suggestion.card.typeLine,
                            oracleText: suggestion.card.oracleText,
                            ownedLabel: `${suggestion.card.ownedCount} playable owned`
                          },
                          event
                        )
                      }
                      onMouseLeave={hidePreview}
                      onMouseMove={movePreview}
                    >
                      {suggestion.card.imageUrl ? (
                        <img
                          alt=""
                          aria-hidden="true"
                          className="wb-result-thumb"
                          loading="lazy"
                          src={suggestion.card.imageUrl}
                        />
                      ) : null}
                      <div className="swap-candidate-copy">
                        <button
                          className="wb-card-link"
                          onClick={() => onOpenCardDetailById(suggestion.card.id)}
                          type="button"
                        >
                          <strong>{suggestion.card.name}</strong>
                        </button>
                        <span>{suggestion.reasons.join(" · ") || suggestion.card.typeLine}</span>
                        <small>
                          MV {suggestion.card.manaValue} · Own {suggestion.card.ownedCount}
                        </small>
                      </div>
                      <button
                        className="primary-button swap-apply-btn"
                        disabled={isReadOnly}
                        onClick={() => {
                          void onSwapDeckCard(
                            swapTarget.cardId,
                            swapTarget.section,
                            suggestion.card
                          );
                          setSwapTarget(null);
                        }}
                        title={isReadOnly ? "Fork to Local Brew to apply swaps" : "Swap in"}
                        type="button"
                      >
                        Swap in
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* VIEW 1: GROUPED ROWS */}
          {viewMode === "rows" ? (
            <>
              <div className="workbench-rows-toolbar">
                <DeckDisplayControls
                  compact
                  deckGroup={deckGroup}
                  deckSort={deckSort}
                  onDeckGroupChange={(val) => {
                    setGroupByRole(false);
                    onDeckGroupChange(val);
                  }}
                  onDeckSortChange={onDeckSortChange}
                />
                <button
                  className={groupByRole ? "seg-chip active" : "seg-chip"}
                  onClick={() => setGroupByRole((v) => !v)}
                  type="button"
                >
                  Group by Coach Role
                </button>
              </div>

              <div className="deck-card-list workbench-card-list">
                {activeDeck.cards.length === 0 ? (
                  <p className="empty-state">
                    Use the card search on the left to start pulling owned cards into this brew.
                  </p>
                ) : (
                  groupedDeckCards.map((group) => (
                    <section className="deck-group" key={`wb-group-${group.key}`}>
                      {effectiveGroup !== "none" ? (
                        <div className="deck-group-header">
                          <strong>{group.label}</strong>
                          <span>
                            {group.items.reduce((sum, item) => sum + item.quantity, 0)} cards
                          </span>
                        </div>
                      ) : null}
                      {group.items.map((deckCard) => {
                        const missing =
                          deckCard.ownedCount === null || deckCard.ownedCount === undefined
                            ? 0
                            : Math.max(0, deckCard.quantity - deckCard.ownedCount);
                        return (
                          <div
                            className={
                              missing > 0
                                ? "deck-card-row workbench-deck-row missing-row"
                                : "deck-card-row workbench-deck-row"
                            }
                            key={`${deckCard.cardId}-${deckCard.section}`}
                            onMouseEnter={(event) =>
                              showPreview(
                                {
                                  name: deckCard.displayName,
                                  imageUrl: deckCard.imageUrl,
                                  typeLine: deckCard.displayTypeLine,
                                  oracleText: deckCard.oracleText,
                                  ownedLabel:
                                    deckCard.ownedCount === null
                                      ? "Unlimited basic land"
                                      : `In deck: ${deckCard.quantity} · Own ${deckCard.ownedCount ?? 0}`
                                },
                                event
                              )
                            }
                            onMouseLeave={hidePreview}
                            onMouseMove={movePreview}
                          >
                            <div className="workbench-row-main">
                              <button
                                className="wb-card-link"
                                onClick={() => onOpenCardDetailById(deckCard.cardId)}
                                type="button"
                              >
                                <strong>{deckCard.displayName}</strong>
                              </button>
                              <p>
                                {deckCard.section !== "main" ? `${deckCard.section} · ` : ""}
                                {deckCard.displayTypeLine}
                                {deckCard.roleInfo ? ` · ${deckCard.roleInfo.primaryRoleLabel}` : ""}
                                {deckCard.ownedCount === null
                                  ? " · unlimited"
                                  : typeof deckCard.ownedCount === "number"
                                    ? missing > 0
                                      ? ` · own ${deckCard.ownedCount} (need ${missing} more)`
                                      : ` · own ${deckCard.ownedCount}`
                                    : ""}
                              </p>
                            </div>

                            <div className="workbench-row-actions">
                              <span className="wb-mv-tag">MV {deckCard.displayManaValue}</span>
                              <button
                                className="subtle-add"
                                onClick={() =>
                                  void handleFindSynergyForCard(
                                    deckCard.cardId,
                                    deckCard.displayName
                                  )
                                }
                                title="Find owned cards that synergize with this card"
                                type="button"
                              >
                                Synergy
                              </button>
                              <button
                                className="subtle-add"
                                onClick={() =>
                                  setSwapTarget({
                                    cardId: deckCard.cardId,
                                    cardName: deckCard.displayName,
                                    section: deckCard.section
                                  })
                                }
                                title="Find owned swaps for this slot"
                                type="button"
                              >
                                Swap
                              </button>
                              {isReadOnly ? (
                                <span className="readonly-qty-pill">×{deckCard.quantity}</span>
                              ) : (
                                <div className="quantity-controls">
                                  <button
                                    onClick={() =>
                                      void onChangeDeckQuantity(
                                        deckCard.cardId,
                                        deckCard.section,
                                        -1
                                      )
                                    }
                                    type="button"
                                  >
                                    -
                                  </button>
                                  <span>{deckCard.quantity}</span>
                                  <button
                                    onClick={() =>
                                      void onChangeDeckQuantity(
                                        deckCard.cardId,
                                        deckCard.section,
                                        1
                                      )
                                    }
                                    type="button"
                                  >
                                    +
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </section>
                  ))
                )}
              </div>
            </>
          ) : null}

          {/* VIEW 2: VISUAL MANA CURVE PILES */}
          {viewMode === "curve" ? (
            <div className="visual-curve-board">
              {curvePiles.length === 0 ? (
                <p className="empty-state">Add cards to see your visual mana curve piles.</p>
              ) : (
                curvePiles.map((pile) => (
                  <div className="curve-pile-column" key={pile.key}>
                    <div className="curve-pile-header">
                      <strong>{pile.label}</strong>
                      <span>{pile.cards.reduce((sum, c) => sum + c.quantity, 0)}</span>
                    </div>
                    <div className="curve-pile-stack">
                      {pile.cards.map((card, index) => {
                        const missing =
                          card.ownedCount === null || card.ownedCount === undefined
                            ? 0
                            : Math.max(0, card.quantity - card.ownedCount);
                        return (
                          <div
                            className={
                              missing > 0 ? "curve-pile-card missing" : "curve-pile-card"
                            }
                            key={`${card.cardId}-${card.section}`}
                            onMouseEnter={(event) =>
                              showPreview(
                                {
                                  name: card.cardName ?? card.cardId,
                                  imageUrl: card.imageUrl,
                                  typeLine: card.typeLine,
                                  oracleText: card.oracleText,
                                  ownedLabel:
                                    card.ownedCount === null
                                      ? "Unlimited basic land"
                                      : `In deck: ${card.quantity} · Own ${card.ownedCount ?? 0}`
                                },
                                event
                              )
                            }
                            onMouseLeave={hidePreview}
                            onMouseMove={movePreview}
                            style={{ marginTop: index === 0 ? 0 : -168 }}
                          >
                            <button
                              className="curve-pile-card-btn"
                              onClick={() => onOpenCardDetailById(card.cardId)}
                              type="button"
                            >
                              {card.imageUrl ? (
                                <img
                                  alt={card.cardName ?? card.cardId}
                                  loading="lazy"
                                  src={card.imageUrl}
                                />
                              ) : (
                                <div className="curve-pile-fallback">
                                  <ColorStrip
                                    colors={getCardAccentColors({
                                      id: card.cardId,
                                      name: card.cardName ?? card.cardId,
                                      oracleText: card.oracleText ?? "",
                                      manaCost: card.manaCost ?? null,
                                      manaValue: card.manaValue ?? 0,
                                      colors: card.colors ?? [],
                                      colorIdentity: card.colorIdentity ?? [],
                                      typeLine: card.typeLine ?? "",
                                      rarity: card.rarity ?? "",
                                      preferredSetCode: null,
                                      preferredCollectorNumber: null,
                                      imageUrl: null,
                                      keywords: [],
                                      legalities: {},
                                      ownedCount: card.ownedCount ?? 0,
                                      rawOwnedCount: card.ownedCount ?? 0,
                                      deckBuildingLimit: 4,
                                      mechanics: []
                                    })}
                                  />
                                  <strong>{card.cardName ?? card.cardId}</strong>
                                  <span>{card.typeLine}</span>
                                </div>
                              )}
                            </button>
                            <span className="curve-pile-qty">×{card.quantity}</span>
                            {missing > 0 ? (
                              <span
                                className="curve-pile-missing-badge"
                                title={`Missing ${missing} copies`}
                              >
                                -{missing}
                              </span>
                            ) : null}
                            {!isReadOnly ? (
                              <div className="curve-pile-hover-controls">
                                <button
                                  aria-label={`Remove one ${card.cardName ?? card.cardId}`}
                                  onClick={() =>
                                    void onChangeDeckQuantity(card.cardId, card.section, -1)
                                  }
                                  type="button"
                                >
                                  −
                                </button>
                                <button
                                  aria-label={`Add one ${card.cardName ?? card.cardId}`}
                                  onClick={() =>
                                    void onChangeDeckQuantity(card.cardId, card.section, 1)
                                  }
                                  type="button"
                                >
                                  +
                                </button>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : null}

          {/* VIEW 3: DECK LENS DIAGNOSTICS */}
          {viewMode === "lens" ? (
            <div className="deck-lens-grid">
              <div className="subpanel">
                <div className="panel-header">
                  <div>
                    <h3>Role Coverage (Coach Lens)</h3>
                    <span>Click any role to search your owned cards that fill that slot.</span>
                  </div>
                </div>
                <div className="lens-role-list">
                  {(analysis?.roleCoverage ?? []).map((role) => {
                    const pct = Math.min(100, Math.round((role.current / Math.max(role.target, 1)) * 100));
                    return (
                      <div className="lens-role-row" key={role.role}>
                        <div className="lens-role-copy">
                          <strong>{role.label}</strong>
                          <span className={`lens-status ${role.status}`}>
                            {role.current} / {role.target} ·{" "}
                            {role.status === "thin"
                              ? "Thin"
                              : role.status === "heavy"
                                ? "Heavy"
                                : "Covered"}
                          </span>
                        </div>
                        <div className="stats-breakdown-bar-shell" aria-hidden="true">
                          <div className="stats-breakdown-bar" style={{ width: `${pct}%` }} />
                        </div>
                        <button
                          className="ghost-button subtle-button"
                          onClick={() => {
                            setSearchOpen(true);
                            setWbType("");
                            setWbMvBucket("");
                            setWbPreset({
                              label: `Fill role: ${role.label}`,
                              mechanics: role.searchPreset.mechanics,
                              types: role.searchPreset.types,
                              q: role.searchPreset.q
                            });
                            setSynergyNotice("");
                          }}
                          type="button"
                        >
                          Find owned →
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {(analysis?.topThemes.length || analysis?.topTribes.length) ? (
                <div className="subpanel">
                  <div className="panel-header">
                    <h3>Detected Themes &amp; Tribes</h3>
                  </div>
                  <div className="chip-grid">
                    {analysis.topThemes.map((theme) => (
                      <span className="deck-badge" key={theme.slug}>
                        {theme.label} · {theme.count} cards
                      </span>
                    ))}
                    {analysis.topTribes.map((tribe) => (
                      <button
                        className="chip"
                        key={tribe.slug}
                        onClick={() => {
                          setSearchOpen(true);
                          setWbPreset({
                            label: `Tribe: ${tribe.label}`,
                            subtypes: tribe.label
                          });
                        }}
                        type="button"
                      >
                        {tribe.label} ({tribe.count}) →
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="validation-grid">
                <div className="subpanel">
                  <div className="panel-header">
                    <h3>Format Validation</h3>
                    <button
                      className="ghost-button subtle-button"
                      onClick={() => void onRefreshValidation(activeDeck.id)}
                      type="button"
                    >
                      Refresh
                    </button>
                  </div>
                  {validation === null ? (
                    <p className="empty-state">Run validation to check this deck.</p>
                  ) : validation.issues.length ? (
                    <ul className="issue-list">
                      {validation.issues.map((issue) => (
                        <li key={issue}>{issue}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty-state">No legality or deck-size issues.</p>
                  )}
                </div>

                <div className="subpanel">
                  <div className="panel-header">
                    <h3>Ownership Gaps</h3>
                  </div>
                  {validation === null ? (
                    <p className="empty-state">Checking against your latest collection…</p>
                  ) : validation.ownershipGaps.length ? (
                    <ul className="issue-list gap-action-list">
                      {validation.ownershipGaps.map((gap) => (
                        <li className="gap-action-row" key={gap.cardId}>
                          <span>
                            <strong>{gap.name}</strong>: need {gap.needed}, own {gap.owned} (missing{" "}
                            {gap.missing})
                          </span>
                          <button
                            className="subtle-add"
                            onClick={() => {
                              const found = activeDeck.cards.find((c) => c.cardId === gap.cardId);
                              setSwapTarget({
                                cardId: gap.cardId,
                                cardName: gap.name,
                                section: found?.section ?? "main"
                              });
                            }}
                            type="button"
                          >
                            Find Owned Swap
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty-state">You own every card needed for this deck.</p>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* VIEW 4: EXPORT & NOTES */}
          {viewMode === "export" ? (
            <div className="workbench-export-tab">
              {!isReadOnly ? (
                <div className="deck-export-meta-fields">
                  <label className="field">
                    <span>Format</span>
                    <select
                      onChange={(event) =>
                        onActiveDeckChange({
                          ...activeDeck,
                          format: event.target.value as Deck["format"]
                        })
                      }
                      value={activeDeck.format}
                    >
                      {DECK_FORMATS.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Brew notes</span>
                    <textarea
                      onChange={(event) =>
                        onActiveDeckChange({
                          ...activeDeck,
                          notes: event.target.value
                        })
                      }
                      placeholder="Matchup notes, cards to test, curve thoughts…"
                      rows={4}
                      value={activeDeck.notes}
                    />
                  </label>
                  <button
                    className="primary-button"
                    onClick={() => void onSaveDeck(activeDeck)}
                    type="button"
                  >
                    Save notes &amp; format
                  </button>
                </div>
              ) : activeDeck.notes ? (
                <div className="subpanel">
                  <h3>Notes</h3>
                  <p>{activeDeck.notes}</p>
                </div>
              ) : null}

              <div className="subpanel export-panel">
                <div className="panel-header">
                  <h3>Arena Export</h3>
                  <div className="export-actions">
                    {exportCopyStatus === "failed" ? (
                      <span className="export-copy-error" role="alert">
                        Copy failed
                      </span>
                    ) : null}
                    <button
                      className="ghost-button"
                      disabled={!exportText}
                      onClick={() => void handleCopyExport()}
                      type="button"
                    >
                      {exportCopyStatus === "copied" ? "Copied" : "Export deck"}
                    </button>
                  </div>
                </div>
                <textarea
                  aria-label="Arena export code"
                  readOnly
                  rows={14}
                  value={exportText}
                />
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
