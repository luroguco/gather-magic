import { useMemo, useState } from "react";

import { ColorStrip } from "../../cardPresentation";
import type { ArenaDeckSyncSummary, Deck, DeckListItem } from "../../types";
import { DECK_FORMATS } from "../shared/filterState";

type DeckLibraryViewProps = {
  deckList: DeckListItem[];
  activeDeckId: string | null;
  deckName: string;
  deckFormat: Deck["format"];
  onDeckNameChange: (value: string) => void;
  onDeckFormatChange: (value: Deck["format"]) => void;
  onCreateDeck: () => void;
  onOpenDeck: (deckId: string) => void;
  onForkDeck: (deckId: string) => void;
  onDeleteDeck: (deckId: string) => void;
  onOpenPasteImport: () => void;
  arenaDeckPreview: ArenaDeckSyncSummary | null;
  arenaDeckPreviewLoading: boolean;
  arenaDeckSyncing: boolean;
  includeStarterDecks: boolean;
  onIncludeStarterDecksChange: (value: boolean) => void;
  onPreviewArenaDecks: () => void;
  onSyncArenaDecks: () => void;
  bulkExportLoading: boolean;
  bulkExportStatus: "idle" | "copied" | "downloaded";
  onCopyAllDecks: () => void;
  onDownloadAllDecks: () => void;
};

type SourceTab = "all" | "local" | "arena" | "favorites";

const getFormatLabel = (format: Deck["format"]) =>
  DECK_FORMATS.find(([value]) => value === format)?.[1] ?? format;

export function DeckLibraryView({
  deckList,
  activeDeckId,
  deckName,
  deckFormat,
  onDeckNameChange,
  onDeckFormatChange,
  onCreateDeck,
  onOpenDeck,
  onForkDeck,
  onDeleteDeck,
  onOpenPasteImport,
  arenaDeckPreview,
  arenaDeckPreviewLoading,
  arenaDeckSyncing,
  includeStarterDecks,
  onIncludeStarterDecksChange,
  onPreviewArenaDecks,
  onSyncArenaDecks,
  bulkExportLoading,
  bulkExportStatus,
  onCopyAllDecks,
  onDownloadAllDecks
}: DeckLibraryViewProps) {
  const [query, setQuery] = useState("");
  const [sourceTab, setSourceTab] = useState<SourceTab>("all");
  const [formatFilter, setFormatFilter] = useState<string>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const local = deckList.filter((deck) => deck.source === "local").length;
    const arena = deckList.filter((deck) => deck.source === "arena").length;
    const favorites = deckList.filter((deck) => deck.isFavorite).length;
    const byFormat = new Map<string, number>();
    for (const deck of deckList) {
      byFormat.set(deck.format, (byFormat.get(deck.format) ?? 0) + 1);
    }
    return { local, arena, favorites, byFormat };
  }, [deckList]);

  const formatOptions = useMemo(
    () =>
      DECK_FORMATS.filter(([value]) => (counts.byFormat.get(value) ?? 0) > 0).map(
        ([value, label]) => ({
          value,
          label,
          count: counts.byFormat.get(value) ?? 0
        })
      ),
    [counts.byFormat]
  );

  const filteredDecks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return deckList.filter((deck) => {
      if (sourceTab === "local" && deck.source !== "local") return false;
      if (sourceTab === "arena" && deck.source !== "arena") return false;
      if (sourceTab === "favorites" && !deck.isFavorite) return false;
      if (formatFilter !== "all" && deck.format !== formatFilter) return false;
      if (q) {
        const nameMatch = deck.name.toLowerCase().includes(q);
        const cmdrMatch = (deck.commanderName ?? "").toLowerCase().includes(q);
        const formatMatch = getFormatLabel(deck.format).toLowerCase().includes(q);
        if (!nameMatch && !cmdrMatch && !formatMatch) return false;
      }
      return true;
    });
  }, [deckList, formatFilter, query, sourceTab]);

  return (
    <div className="deck-library-shell">
      <section className="panel deck-library-header-panel">
        <div className="deck-library-hero">
          <div>
            <h2>Deck Library</h2>
            <span>
              {deckList.length} saved decks ({counts.local} local brews · {counts.arena} Arena
              snapshots). Open any deck in the Split-Pane Workbench.
            </span>
          </div>
          <div className="deck-library-hero-actions">
            <button
              className="primary-button"
              onClick={() => setCreateOpen((open) => !open)}
              type="button"
            >
              {createOpen ? "Close new brew" : "+ New Brew"}
            </button>
            <button className="ghost-button" onClick={onOpenPasteImport} type="button">
              Paste Decklist
            </button>
            <button
              className={syncOpen ? "ghost-button active" : "ghost-button"}
              onClick={() => setSyncOpen((open) => !open)}
              type="button"
            >
              Sync Arena Decks
            </button>
            <button
              className="ghost-button subtle-button"
              disabled={bulkExportLoading || deckList.length === 0}
              onClick={onCopyAllDecks}
              type="button"
            >
              {bulkExportStatus === "copied" ? "Copied all" : "Copy all"}
            </button>
            <button
              className="ghost-button subtle-button"
              disabled={bulkExportLoading || deckList.length === 0}
              onClick={onDownloadAllDecks}
              type="button"
            >
              {bulkExportStatus === "downloaded" ? "Downloaded" : "Export bundle"}
            </button>
          </div>
        </div>

        {createOpen ? (
          <div className="deck-library-inline-drawer">
            <div className="deck-inline-creator">
              <label className="field">
                <span>Brew name</span>
                <input
                  onChange={(event) => onDeckNameChange(event.target.value)}
                  placeholder="New Arena Brew"
                  value={deckName}
                />
              </label>
              <label className="field">
                <span>Format</span>
                <select
                  onChange={(event) => onDeckFormatChange(event.target.value as Deck["format"])}
                  value={deckFormat}
                >
                  {DECK_FORMATS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="primary-button"
                onClick={() => {
                  onCreateDeck();
                  setCreateOpen(false);
                }}
                type="button"
              >
                Create & open workbench
              </button>
            </div>
          </div>
        ) : null}

        {syncOpen ? (
          <div className="deck-library-inline-drawer">
            <div className="deck-sync-card compact-sync-card">
              <div className="deck-sync-heading">
                <div>
                  <strong>Arena deck library sync</strong>
                  <p>
                    Reads saved decks directly from Arena&apos;s local log as read-only snapshots.
                    Your local brews are never modified or deleted.
                  </p>
                </div>
                <button
                  className="ghost-button"
                  disabled={arenaDeckPreviewLoading || arenaDeckSyncing}
                  onClick={onPreviewArenaDecks}
                  type="button"
                >
                  {arenaDeckPreviewLoading
                    ? "Checking…"
                    : arenaDeckPreview
                      ? "Check again"
                      : "Find decks"}
                </button>
              </div>
              <label className="deck-sync-option">
                <input
                  checked={includeStarterDecks}
                  disabled={arenaDeckPreviewLoading || arenaDeckSyncing}
                  onChange={(event) => onIncludeStarterDecksChange(event.target.checked)}
                  type="checkbox"
                />
                <span>Include Arena starter decks</span>
              </label>
              {arenaDeckPreview ? (
                <div className="deck-sync-preview" aria-live="polite">
                  <div>
                    <strong>{arenaDeckPreview.decksIncluded}</strong>
                    <span>ready</span>
                  </div>
                  <div>
                    <strong>{arenaDeckPreview.newDecks}</strong>
                    <span>new</span>
                  </div>
                  <div>
                    <strong>{arenaDeckPreview.changedDecks}</strong>
                    <span>changed</span>
                  </div>
                  <div>
                    <strong>{arenaDeckPreview.unchangedDecks}</strong>
                    <span>current</span>
                  </div>
                  <button
                    className="primary-button deck-sync-action"
                    disabled={
                      arenaDeckSyncing ||
                      (arenaDeckPreview.newDecks === 0 && arenaDeckPreview.changedDecks === 0)
                    }
                    onClick={onSyncArenaDecks}
                    type="button"
                  >
                    {arenaDeckSyncing
                      ? "Syncing…"
                      : arenaDeckPreview.newDecks === 0 && arenaDeckPreview.changedDecks === 0
                        ? "Already up to date"
                        : `Sync ${arenaDeckPreview.newDecks + arenaDeckPreview.changedDecks} deck${
                            arenaDeckPreview.newDecks + arenaDeckPreview.changedDecks === 1
                              ? ""
                              : "s"
                          }`}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="deck-library-filters">
          <input
            aria-label="Search decks"
            className="deck-library-search"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search decks or commanders…"
            value={query}
          />
          <div className="inline-segmented" role="tablist" aria-label="Deck source filter">
            {(
              [
                ["all", `All (${deckList.length})`],
                ["local", `Local Brews (${counts.local})`],
                ["arena", `Arena Snapshots (${counts.arena})`],
                ["favorites", `★ Favorites (${counts.favorites})`]
              ] as const
            ).map(([tab, label]) => (
              <button
                aria-selected={sourceTab === tab}
                className={sourceTab === tab ? "seg-chip active" : "seg-chip"}
                key={tab}
                onClick={() => setSourceTab(tab)}
                role="tab"
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {formatOptions.length > 1 ? (
          <div className="deck-library-format-pills">
            <button
              className={formatFilter === "all" ? "chip active" : "chip"}
              onClick={() => setFormatFilter("all")}
              type="button"
            >
              All formats
            </button>
            {formatOptions.map((option) => (
              <button
                className={formatFilter === option.value ? "chip active" : "chip"}
                key={option.value}
                onClick={() => setFormatFilter(option.value)}
                type="button"
              >
                {option.label} ({option.count})
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {filteredDecks.length === 0 ? (
        <section className="panel">
          <p className="empty-state">
            {deckList.length === 0
              ? "No decks yet. Create a new local brew, paste a decklist, or sync from Arena."
              : "No decks match the current search and filters."}
          </p>
        </section>
      ) : (
        <div className="deck-library-grid">
          {filteredDecks.map((deck) => {
            const colors = deck.colorIdentity?.length ? deck.colorIdentity : ["C"];
            const missing = deck.missingCardCount ?? 0;
            const owned = deck.ownedCardCount ?? deck.totalCards;
            return (
              <article
                className={
                  activeDeckId === deck.id ? "deck-library-card active" : "deck-library-card"
                }
                key={deck.id}
              >
                <ColorStrip colors={colors} />
                <div className="deck-library-card-body">
                  <div className="deck-library-card-top">
                    {deck.commanderImageUrl ? (
                      <img
                        alt={deck.commanderName ?? deck.name}
                        className="deck-library-thumb"
                        loading="lazy"
                        src={deck.commanderImageUrl}
                      />
                    ) : null}
                    <div className="deck-library-card-heading">
                      <button
                        className="deck-library-title-btn"
                        onClick={() => onOpenDeck(deck.id)}
                        type="button"
                      >
                        <strong>{deck.name}</strong>
                      </button>
                      <div className="deck-library-badges">
                        <span className="deck-badge">{getFormatLabel(deck.format)}</span>
                        <span
                          className={
                            deck.source === "arena" ? "deck-badge arena" : "deck-badge local"
                          }
                        >
                          {deck.source === "arena" ? "Arena Snapshot" : "Local Brew"}
                        </span>
                        {deck.isFavorite ? <span className="deck-badge fav">★</span> : null}
                      </div>
                      {deck.commanderName ? (
                        <small className="deck-library-commander">
                          Cmdr: {deck.commanderName}
                        </small>
                      ) : null}
                    </div>
                  </div>

                  <div className="deck-library-card-stats">
                    <span>{deck.totalCards} cards</span>
                    <span className={missing > 0 ? "pill-missing" : "pill-owned"}>
                      {deck.totalCards === 0
                        ? "Empty brew"
                        : missing > 0
                          ? `${owned}/${deck.totalCards} owned · ${missing} missing`
                          : "100% owned"}
                    </span>
                  </div>

                  <div className="deck-library-card-actions">
                    <button
                      className="ghost-button subtle-button"
                      onClick={() => onOpenDeck(deck.id)}
                      type="button"
                    >
                      {deck.source === "arena" ? "Inspect" : "Open workbench"}
                    </button>
                    <button
                      className="ghost-button subtle-button"
                      onClick={() => onForkDeck(deck.id)}
                      type="button"
                    >
                      {deck.source === "arena" ? "Fork to Brew" : "Duplicate"}
                    </button>
                    {deck.source === "local" ? (
                      confirmDeleteId === deck.id ? (
                        <button
                          className="ghost-button subtle-button danger-button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteDeck(deck.id);
                          }}
                          type="button"
                        >
                          Confirm delete
                        </button>
                      ) : (
                        <button
                          className="ghost-button subtle-button"
                          onClick={() => setConfirmDeleteId(deck.id)}
                          type="button"
                        >
                          Delete
                        </button>
                      )
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
