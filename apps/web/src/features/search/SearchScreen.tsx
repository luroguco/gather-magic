import type { ReactNode } from "react";

import {
  CardCornerVisual,
  CardMetaSummary,
  ColorStrip,
  getCardAccentColors,
  getMechanicSummary,
  OwnershipDots,
  RenderOraclePreview,
  VerticalColorStrip
} from "../../cardPresentation";
import type { CardSortKey, CardSummary, Mechanic } from "../../types";
import { useCardHover } from "../shared/CardHoverPreview";
import { SharedFilters } from "../shared/SharedFilters";
import {
  FORMATS,
  defaultSearch,
  type FilterState,
  type FilterStateUpdater,
  type MechanicSection,
  type ResultsViewMode
} from "../shared/filterState";

type TableSortKey =
  | "name"
  | "colors"
  | "manaValue"
  | "manaCost"
  | "typeLine"
  | "ownedCount"
  | "rawOwnedCount"
  | "set"
  | "rarity"
  | "mechanics";

type SearchScreenProps = {
  filtersCollapsed: boolean;
  onCollapseFilters: () => void;
  onExpandFilters: () => void;
  onOpenDeckDrawer: () => void;
  selectedDeckLabel: string;
  activeDeckTotalCards: number;
  activeDeckCardQuantities: Map<string, number>;
  searchState: FilterState;
  updateSearchFilters: FilterStateUpdater;
  selectedSearchMechanics: Mechanic[];
  sidebarFavorites: Mechanic[];
  sidebarDerivedGroups: MechanicSection[];
  sidebarMechanicSelection: string[];
  onToggleMechanic: (slug: string) => void;
  onOpenGlossary: () => void;
  cards: CardSummary[];
  cardsTotal: number;
  searchLoading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  viewMode: ResultsViewMode;
  onViewModeChange: (mode: ResultsViewMode) => void;
  exportLoading: boolean;
  onExportSearch: () => void;
  visibleCards: CardSummary[];
  visibleSortedCards: CardSummary[];
  onClearDrilldown: () => void;
  onToggleTableSort: (key: TableSortKey) => void;
  onOpenCardDetail: (card: CardSummary) => void;
  renderActions: (card: CardSummary) => ReactNode;
};

const getFormatLabel = (value: string) =>
  FORMATS.find(([key]) => key === value)?.[1] ?? value;

export function SearchScreen({
  filtersCollapsed,
  onCollapseFilters,
  onExpandFilters,
  onOpenDeckDrawer,
  selectedDeckLabel,
  activeDeckTotalCards,
  activeDeckCardQuantities,
  searchState,
  updateSearchFilters,
  selectedSearchMechanics,
  sidebarFavorites,
  sidebarDerivedGroups,
  sidebarMechanicSelection,
  onToggleMechanic,
  onOpenGlossary,
  cards,
  cardsTotal,
  searchLoading,
  loadingMore,
  hasMore,
  onLoadMore,
  viewMode,
  onViewModeChange,
  exportLoading,
  onExportSearch,
  visibleCards,
  visibleSortedCards,
  onClearDrilldown,
  onToggleTableSort,
  onOpenCardDetail,
  renderActions
}: SearchScreenProps) {
  const { showPreview, movePreview, hidePreview } = useCardHover();

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (searchState.q.trim()) {
    activeChips.push({
      key: "q",
      label: `Text: "${searchState.q.trim()}"`,
      onRemove: () => updateSearchFilters((current) => ({ ...current, q: "" }))
    });
  }
  if (searchState.format) {
    activeChips.push({
      key: "format",
      label: getFormatLabel(searchState.format),
      onRemove: () => updateSearchFilters((current) => ({ ...current, format: "" }))
    });
  }
  if (searchState.colors.length) {
    const modeLabel =
      searchState.colorMatch === "subset"
        ? "Fits"
        : searchState.colorMatch === "exact"
          ? "Exact"
          : "Any";
    activeChips.push({
      key: "colors",
      label: `Colors (${modeLabel}): ${searchState.colors.join("")}`,
      onRemove: () => updateSearchFilters((current) => ({ ...current, colors: [] }))
    });
  }
  for (const type of searchState.types) {
    activeChips.push({
      key: `type-${type}`,
      label: type,
      onRemove: () =>
        updateSearchFilters((current) => ({
          ...current,
          types: current.types.filter((entry) => entry !== type)
        }))
    });
  }
  if (searchState.subtypes.trim()) {
    activeChips.push({
      key: "subtypes",
      label: `Subtype: ${searchState.subtypes.trim()}`,
      onRemove: () => updateSearchFilters((current) => ({ ...current, subtypes: "" }))
    });
  }
  for (const rarity of searchState.rarity) {
    activeChips.push({
      key: `rarity-${rarity}`,
      label: `Rarity: ${rarity}`,
      onRemove: () =>
        updateSearchFilters((current) => ({
          ...current,
          rarity: current.rarity.filter((entry) => entry !== rarity)
        }))
    });
  }
  for (const mechanic of selectedSearchMechanics) {
    activeChips.push({
      key: `mech-${mechanic.slug}`,
      label: mechanic.label,
      onRemove: () => onToggleMechanic(mechanic.slug)
    });
  }
  if (searchState.manaValueMin || searchState.manaValueMax) {
    activeChips.push({
      key: "mv",
      label: `MV ${searchState.manaValueMin || "0"}–${searchState.manaValueMax || "∞"}`,
      onRemove: () =>
        updateSearchFilters((current) => ({
          ...current,
          manaValueMin: "",
          manaValueMax: ""
        }))
    });
  }

  return (
    <div className={filtersCollapsed ? "search-layout filters-collapsed" : "search-layout"}>
      {!filtersCollapsed ? (
        <aside className="search-sidebar">
          <section className="panel filters-panel">
            <div className="panel-header filters-panel-header">
              <button
                className="ghost-button subtle-button cart-button header-cart-button"
                onClick={onOpenDeckDrawer}
                type="button"
              >
                <span className="deck-cart-icon" aria-hidden="true">
                  <span />
                  <span />
                </span>
                <span className="cart-button-label">{selectedDeckLabel}</span>
                <span className="cart-badge">{activeDeckTotalCards}</span>
              </button>
              <div className="panel-actions">
                <button
                  aria-label="Collapse filters"
                  className="ghost-button subtle-button icon-button"
                  onClick={onCollapseFilters}
                  type="button"
                >
                  ←
                </button>
              </div>
            </div>
            <SharedFilters
              state={searchState}
              updateState={updateSearchFilters}
              ownedLabel="Owned cards only"
              ownedHintOn="Showing only your imported collection"
              ownedHintOff="Showing the full Arena catalog"
              onClear={() =>
                updateSearchFilters((current) => ({
                  ...defaultSearch,
                  ownedOnly: current.ownedOnly
                }))
              }
              selectedMechanics={selectedSearchMechanics}
              sidebarFavorites={sidebarFavorites}
              sidebarDerivedGroups={sidebarDerivedGroups}
              sidebarMechanicSelection={sidebarMechanicSelection}
              onToggleMechanic={onToggleMechanic}
              onOpenGlossary={onOpenGlossary}
            />
          </section>
        </aside>
      ) : (
        <button
          aria-label="Expand filters"
          className="ghost-button subtle-button search-expand-fab"
          onClick={onExpandFilters}
          type="button"
        >
          →
        </button>
      )}

      <section className="panel results-panel">
        <div className="panel-header">
          <div className="results-header-main">
            <h2>{searchState.ownedOnly ? "My Collection" : "Arena Catalog"}</h2>
            <span>
              {searchLoading
                ? "Searching..."
                : `Showing ${cards.length.toLocaleString()} of ${cardsTotal.toLocaleString()} matches`}
            </span>
          </div>
          <div className="search-header-actions">
            <label className="search-sort-select">
              <span>Sort</span>
              <select
                aria-label="Sort search results"
                onChange={(event) => {
                  const nextSort = event.target.value as CardSortKey;
                  updateSearchFilters((current) => ({
                    ...current,
                    sortBy: nextSort,
                    sortDir: nextSort === "name" || nextSort === "manaValue" ? "asc" : "desc"
                  }));
                }}
                value={searchState.sortBy}
              >
                <option value="owned">Most owned</option>
                <option value="manaValue">Mana value</option>
                <option value="rarity">Rarity</option>
                <option value="name">Name (A–Z)</option>
                <option value="releasedAt">Newest set</option>
              </select>
            </label>
            <div className="view-toggle">
              {(["grid", "list", "table"] as ResultsViewMode[]).map((mode) => (
                <button
                  className={viewMode === mode ? "view-button active" : "view-button"}
                  key={mode}
                  onClick={() => onViewModeChange(mode)}
                  type="button"
                >
                  {mode === "grid" ? "Art Grid" : mode.charAt(0).toUpperCase() + mode.slice(1)}
                </button>
              ))}
            </div>
            <button
              className="ghost-button subtle-button"
              disabled={searchLoading || exportLoading || cards.length === 0}
              onClick={onExportSearch}
              type="button"
            >
              {exportLoading ? "Exporting..." : "Export CSV"}
            </button>
          </div>
        </div>

        {activeChips.length > 0 ? (
          <div className="active-filter-bar" aria-label="Active filters">
            {activeChips.map((chip) => (
              <button
                className="active-filter-chip"
                key={chip.key}
                onClick={chip.onRemove}
                title="Remove filter"
                type="button"
              >
                <span>{chip.label}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        ) : null}

        {searchState.drilldownKind && searchState.drilldownLabel ? (
          <div className="stats-drilldown-banner">
            <div>
              <strong>Metric filter active</strong>
              <span>
                Showing cards from the current filter set plus {searchState.drilldownLabel}.
              </span>
            </div>
            <button
              className="ghost-button subtle-button"
              onClick={onClearDrilldown}
              type="button"
            >
              Clear metric filter
            </button>
          </div>
        ) : null}

        {viewMode === "grid" ? (
          <div className="visual-card-grid">
            {visibleCards.map((card) => {
              const inDeckQty = activeDeckCardQuantities.get(card.id) ?? 0;
              return (
                <article className="visual-card-tile" key={card.id}>
                  <button
                    aria-label={`Inspect ${card.name}`}
                    className="visual-card-art-trigger"
                    onClick={() => onOpenCardDetail(card)}
                    type="button"
                  >
                    {card.imageUrl ? (
                      <img
                        alt={card.name}
                        className="visual-card-img"
                        loading="lazy"
                        src={card.imageUrl}
                      />
                    ) : (
                      <div className="visual-card-fallback">
                        <ColorStrip colors={getCardAccentColors(card)} />
                        <div className="visual-card-fallback-body">
                          <div className="card-tile-header">
                            <div>
                              <h3>{card.name}</h3>
                              <p>{card.typeLine}</p>
                            </div>
                            <CardCornerVisual card={card} />
                          </div>
                          <p className="rules-text">
                            <RenderOraclePreview text={card.oracleText} />
                          </p>
                        </div>
                      </div>
                    )}
                    {inDeckQty > 0 ? (
                      <span className="visual-card-in-deck">{inDeckQty} in deck</span>
                    ) : null}
                  </button>

                  <div className="visual-card-footer">
                    <div className="visual-card-meta-row">
                      <OwnershipDots card={card} />
                      <span className="visual-card-set">
                        {card.preferredSetCode ?? "SET"} · {card.rarity.slice(0, 1).toUpperCase()}
                      </span>
                    </div>
                    <div className="card-actions visual-card-actions">{renderActions(card)}</div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}

        {viewMode === "list" ? (
          <div className="results-list">
            {visibleCards.map((card) => {
              const inDeckQty = activeDeckCardQuantities.get(card.id) ?? 0;
              return (
                <article
                  className="result-row"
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
                  <ColorStrip colors={getCardAccentColors(card)} />
                  <div className="result-row-body">
                    {card.imageUrl ? (
                      <button
                        aria-label={`Inspect ${card.name}`}
                        className="list-thumb-btn"
                        onClick={() => onOpenCardDetail(card)}
                        type="button"
                      >
                        <img
                          alt=""
                          aria-hidden="true"
                          className="list-card-thumb"
                          loading="lazy"
                          src={card.imageUrl}
                        />
                      </button>
                    ) : null}
                    <div className="result-row-main">
                      <div className="result-row-title">
                        <button
                          className="wb-card-link"
                          onClick={() => onOpenCardDetail(card)}
                          type="button"
                        >
                          <strong>{card.name}</strong>
                        </button>
                        <span>{card.typeLine}</span>
                        {inDeckQty > 0 ? (
                          <span className="in-deck-pill">{inDeckQty} in deck</span>
                        ) : null}
                      </div>
                      <div className="result-row-oracle">
                        <RenderOraclePreview className="oracle-preview" text={card.oracleText} />
                      </div>
                      <div className="result-row-footer">
                        <div className="card-meta">
                          <CardMetaSummary card={card} />
                        </div>
                        <div className="list-mechanics">
                          {getMechanicSummary(card, 4) || "No indexed mechanics"}
                        </div>
                      </div>
                    </div>
                    <div className="result-row-side">
                      <CardCornerVisual card={card} compactLand />
                      <OwnershipDots card={card} />
                      <div className="card-actions compact-actions">{renderActions(card)}</div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}

        {viewMode === "table" ? (
          <div className="results-table-wrap">
            <table className="results-table">
              <thead>
                <tr>
                  <th>
                    <button
                      className="table-sort"
                      onClick={() => onToggleTableSort("name")}
                      type="button"
                    >
                      Name
                    </button>
                  </th>
                  <th>
                    <button
                      className="table-sort table-sort-center"
                      onClick={() => onToggleTableSort("manaCost")}
                      type="button"
                    >
                      Cost
                    </button>
                  </th>
                  <th>
                    <button
                      className="table-sort table-sort-center"
                      onClick={() => onToggleTableSort("manaValue")}
                      type="button"
                    >
                      MV
                    </button>
                  </th>
                  <th>
                    <button
                      className="table-sort"
                      onClick={() => onToggleTableSort("typeLine")}
                      type="button"
                    >
                      Type
                    </button>
                  </th>
                  <th>
                    <button
                      className="table-sort table-sort-center"
                      onClick={() => onToggleTableSort("ownedCount")}
                      type="button"
                    >
                      Playable
                    </button>
                  </th>
                  <th>
                    <button
                      className="table-sort table-sort-center"
                      onClick={() => onToggleTableSort("rawOwnedCount")}
                      type="button"
                    >
                      Raw
                    </button>
                  </th>
                  <th>
                    <button
                      className="table-sort"
                      onClick={() => onToggleTableSort("set")}
                      type="button"
                    >
                      Set
                    </button>
                  </th>
                  <th>
                    <button
                      className="table-sort"
                      onClick={() => onToggleTableSort("rarity")}
                      type="button"
                    >
                      Rarity
                    </button>
                  </th>
                  <th>
                    <button
                      className="table-sort"
                      onClick={() => onToggleTableSort("mechanics")}
                      type="button"
                    >
                      Mechanics
                    </button>
                  </th>
                  <th className="table-head-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleSortedCards.map((card) => (
                  <tr
                    key={`table-${card.id}`}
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
                    <td>
                      <button
                        className="table-card-trigger table-name table-name-accent"
                        onClick={() => onOpenCardDetail(card)}
                        type="button"
                      >
                        <VerticalColorStrip colors={getCardAccentColors(card)} />
                        <strong>{card.name}</strong>
                        <span>{card.typeLine}</span>
                      </button>
                    </td>
                    <td className="table-cell-center table-cell-graphic">
                      <CardCornerVisual card={card} compactLand />
                    </td>
                    <td className="table-cell-center">{card.manaValue}</td>
                    <td>{card.typeLine}</td>
                    <td className="table-cell-center">
                      {card.deckBuildingLimit === null ? "∞" : card.ownedCount}
                    </td>
                    <td className="table-cell-center">{card.rawOwnedCount}</td>
                    <td>{card.preferredSetCode ?? "SET"}</td>
                    <td>{card.rarity}</td>
                    <td>{getMechanicSummary(card, 3) || "None"}</td>
                    <td className="table-cell-center table-cell-actions">
                      <div className="card-actions table-actions">{renderActions(card)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {!searchLoading && cards.length > 0 ? (
          <div className="results-footer">
            <span className="results-summary">
              Loaded {cards.length.toLocaleString()} of {cardsTotal.toLocaleString()} match
              {cardsTotal === 1 ? "" : "es"}
            </span>
            <div className="results-actions">
              {hasMore ? (
                <button
                  className="ghost-button subtle-button"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                  type="button"
                >
                  {loadingMore
                    ? "Loading more…"
                    : `Load next ${Math.min(80, cardsTotal - cards.length)}`}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
