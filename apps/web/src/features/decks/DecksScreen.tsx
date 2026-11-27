import { useState } from "react";

import type {
  ArenaDeckSyncSummary,
  CardSummary,
  Deck,
  DeckCard,
  DeckListItem,
  ValidationResult
} from "../../types";
import { DeckLibraryView } from "./DeckLibraryView";
import { DeckTextImportModal } from "./DeckTextImportModal";
import { DeckWorkbench } from "./DeckWorkbench";

type DecksScreenProps = {
  deckList: DeckListItem[];
  activeDeck: Deck | null;
  deckView: "library" | "workbench";
  onDeckViewChange: (view: "library" | "workbench") => void;
  deckName: string;
  deckFormat: Deck["format"];
  onDeckNameChange: (value: string) => void;
  onDeckFormatChange: (value: Deck["format"]) => void;
  onCreateDeck: () => void;
  onSelectDeck: (deckId: string) => void;
  onSaveDeck: (deck: Deck) => Promise<void>;
  onForkDeck: (deckId: string) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
  onImportedDeck: (deck: Deck) => void;
  validation: ValidationResult | null;
  onRefreshValidation: (deckId: string) => Promise<void>;
  exportText: string;
  deckSort: "added" | "name" | "manaValue" | "typeLine" | "quantity";
  deckGroup: "none" | "section" | "typeLine" | "manaValue";
  onDeckSortChange: (value: "added" | "name" | "manaValue" | "typeLine" | "quantity") => void;
  onDeckGroupChange: (value: "none" | "section" | "typeLine" | "manaValue") => void;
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
  onActiveDeckChange: (deck: Deck) => void;
  onOpenCardDetailById: (cardId: string) => void;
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

export function DecksScreen({
  deckList,
  activeDeck,
  deckView,
  onDeckViewChange,
  deckName,
  deckFormat,
  onDeckNameChange,
  onDeckFormatChange,
  onCreateDeck,
  onSelectDeck,
  onSaveDeck,
  onForkDeck,
  onDeleteDeck,
  onImportedDeck,
  validation,
  onRefreshValidation,
  exportText,
  deckSort,
  deckGroup,
  onDeckSortChange,
  onDeckGroupChange,
  onChangeDeckQuantity,
  onAddCardToActiveDeck,
  onSwapDeckCard,
  onActiveDeckChange,
  onOpenCardDetailById,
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
}: DecksScreenProps) {
  const [pasteModalOpen, setPasteModalOpen] = useState(false);

  const handleOpenDeck = (deckId: string) => {
    onSelectDeck(deckId);
    onDeckViewChange("workbench");
  };

  return (
    <>
      {deckView === "workbench" && activeDeck ? (
        <DeckWorkbench
          activeDeck={activeDeck}
          deckGroup={deckGroup}
          deckList={deckList}
          deckSort={deckSort}
          exportText={exportText}
          onActiveDeckChange={onActiveDeckChange}
          onAddCardToActiveDeck={onAddCardToActiveDeck}
          onBackToLibrary={() => onDeckViewChange("library")}
          onChangeDeckQuantity={onChangeDeckQuantity}
          onDeckGroupChange={onDeckGroupChange}
          onDeckSortChange={onDeckSortChange}
          onDeleteDeck={onDeleteDeck}
          onForkDeck={onForkDeck}
          onOpenCardDetailById={onOpenCardDetailById}
          onRefreshValidation={onRefreshValidation}
          onSaveDeck={onSaveDeck}
          onSelectDeck={onSelectDeck}
          onSwapDeckCard={onSwapDeckCard}
          validation={validation}
        />
      ) : (
        <DeckLibraryView
          activeDeckId={activeDeck?.id ?? null}
          arenaDeckPreview={arenaDeckPreview}
          arenaDeckPreviewLoading={arenaDeckPreviewLoading}
          arenaDeckSyncing={arenaDeckSyncing}
          bulkExportLoading={bulkExportLoading}
          bulkExportStatus={bulkExportStatus}
          deckFormat={deckFormat}
          deckList={deckList}
          deckName={deckName}
          includeStarterDecks={includeStarterDecks}
          onCopyAllDecks={onCopyAllDecks}
          onCreateDeck={() => {
            onCreateDeck();
            onDeckViewChange("workbench");
          }}
          onDeckFormatChange={onDeckFormatChange}
          onDeckNameChange={onDeckNameChange}
          onDeleteDeck={(deckId) => void onDeleteDeck(deckId)}
          onDownloadAllDecks={onDownloadAllDecks}
          onForkDeck={(deckId) => void onForkDeck(deckId)}
          onIncludeStarterDecksChange={onIncludeStarterDecksChange}
          onOpenDeck={handleOpenDeck}
          onOpenPasteImport={() => setPasteModalOpen(true)}
          onPreviewArenaDecks={onPreviewArenaDecks}
          onSyncArenaDecks={onSyncArenaDecks}
        />
      )}

      <DeckTextImportModal
        defaultFormat={deckFormat}
        onClose={() => setPasteModalOpen(false)}
        onImported={(deck) => {
          onImportedDeck(deck);
          onDeckViewChange("workbench");
        }}
        open={pasteModalOpen}
      />
    </>
  );
}
