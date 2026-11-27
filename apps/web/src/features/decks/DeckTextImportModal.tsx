import { useState } from "react";

import { importDeckFromText, previewDeckTextImport } from "../../api";
import type { Deck, DeckTextImportPreview } from "../../types";
import { useCardHover } from "../shared/CardHoverPreview";
import { DECK_FORMATS } from "../shared/filterState";

type DeckTextImportModalProps = {
  open: boolean;
  defaultFormat: Deck["format"];
  onClose: () => void;
  onImported: (deck: Deck) => void;
};

export function DeckTextImportModal({
  open,
  defaultFormat,
  onClose,
  onImported
}: DeckTextImportModalProps) {
  const { showPreview, movePreview, hidePreview } = useCardHover();
  const [name, setName] = useState("Imported Brew");
  const [format, setFormat] = useState<Deck["format"]>(defaultFormat);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<DeckTextImportPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  if (!open) {
    return null;
  }

  const handleCheck = async () => {
    if (!text.trim()) {
      return;
    }
    try {
      setLoading(true);
      setError("");
      const result = await previewDeckTextImport(text, format);
      setPreview(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not parse decklist.");
      setPreview(null);
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    if (!text.trim() || !name.trim()) {
      return;
    }
    try {
      setImporting(true);
      setError("");
      const result = await importDeckFromText({
        name: name.trim(),
        format,
        text
      });
      hidePreview();
      onImported(result.deck);
      setText("");
      setPreview(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not import deck.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="modal-shell" onClick={onClose} role="presentation">
      <div
        aria-label="Paste decklist"
        aria-modal="true"
        className="modal-card deck-import-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <div className="panel-header">
          <div>
            <h2>Paste Decklist — Can I Build This?</h2>
            <span>Check any Arena, Moxfield, or MTGGoldfish list against your owned cards.</span>
          </div>
          <button className="ghost-button subtle-button" onClick={onClose} type="button">
            Close
          </button>
        </div>

        <div className="deck-import-controls">
          <label className="field">
            <span>Deck name</span>
            <input
              onChange={(event) => setName(event.target.value)}
              placeholder="Azorius Tempo Brew"
              value={name}
            />
          </label>
          <label className="field">
            <span>Format</span>
            <select
              onChange={(event) => {
                setFormat(event.target.value as Deck["format"]);
                setPreview(null);
              }}
              value={format}
            >
              {DECK_FORMATS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="field">
          <span>Decklist text</span>
          <textarea
            onChange={(event) => {
              setText(event.target.value);
              setPreview(null);
            }}
            placeholder={"Deck\n4 Llanowar Elves\n4 Cut Down (DMU) 89\n..."}
            rows={8}
            value={text}
          />
        </label>

        {error ? (
          <div className="banner error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="deck-import-actions">
          <button
            className="ghost-button"
            disabled={loading || !text.trim()}
            onClick={() => void handleCheck()}
            type="button"
          >
            {loading ? "Checking…" : "Check against collection"}
          </button>
          <button
            className="primary-button"
            disabled={importing || !text.trim() || !name.trim()}
            onClick={() => void handleImport()}
            type="button"
          >
            {importing ? "Saving…" : "Save as Local Brew"}
          </button>
        </div>

        {preview ? (
          <div className="deck-import-preview">
            <div className="deck-import-summary">
              <div className="stat-card dense">
                <span>Total</span>
                <strong>{preview.totalCards}</strong>
              </div>
              <div className="stat-card dense">
                <span>Owned</span>
                <strong>{preview.ownedCopies}</strong>
              </div>
              <div className="stat-card dense">
                <span>Missing</span>
                <strong>{preview.missingCopies}</strong>
              </div>
              <div className="stat-card dense">
                <span>Est. Wildcards</span>
                <strong>
                  {preview.missingCopies === 0
                    ? "0 (Ready!)"
                    : `${preview.craftCost.mythic}M · ${preview.craftCost.rare}R · ${preview.craftCost.uncommon}U · ${preview.craftCost.common}C`}
                </strong>
              </div>
            </div>

            {preview.unmatchedLines.length > 0 ? (
              <div className="coach-callout warning">
                <strong>{preview.unmatchedLines.length} unmatched line(s)</strong>
                <ul>
                  {preview.unmatchedLines.slice(0, 6).map((item, idx) => (
                    <li key={`${idx}-${item.line}`}>
                      <code>{item.line}</code> — {item.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="deck-import-cards">
              {preview.matchedCards.map((card) => (
                <div
                  className={
                    card.missingCount > 0
                      ? "deck-import-card-row missing"
                      : "deck-import-card-row"
                  }
                  key={`${card.cardId}-${card.section}`}
                  onMouseEnter={(event) =>
                    showPreview(
                      {
                        name: card.cardName,
                        imageUrl: card.imageUrl,
                        typeLine: card.typeLine,
                        ownedLabel:
                          card.ownedCount === null
                            ? "Basic land (unlimited)"
                            : `Own ${card.ownedCount} · Need ${card.quantity}`
                      },
                      event
                    )
                  }
                  onMouseLeave={hidePreview}
                  onMouseMove={movePreview}
                >
                  <div>
                    <strong>
                      {card.quantity}× {card.cardName}
                    </strong>
                    <span>
                      {card.section} · {card.rarity}
                    </span>
                  </div>
                  <span className={card.missingCount > 0 ? "pill-missing" : "pill-owned"}>
                    {card.ownedCount === null
                      ? "Unlimited"
                      : card.missingCount > 0
                        ? `Missing ${card.missingCount} (own ${card.ownedCount})`
                        : `Own ${card.ownedCount}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
