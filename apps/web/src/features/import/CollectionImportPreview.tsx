import { useEffect, useRef, useState } from "react";
import { isCollectorCatalogMatchSafe } from "@mtga/contracts";

import type {
  CollectionCsvPreview,
  CollectionDiff,
  CollectionImportSummary
} from "../../types";

export type CollectionReviewPreview = CollectionImportSummary | CollectionCsvPreview;

type CollectionImportPreviewProps = {
  preview: CollectionReviewPreview;
  currentOwnedCopies: number | null;
  importing: boolean;
  onConfirm: (confirmSuspiciousDiff: boolean) => void;
  onCancel: () => void;
  formatDateTime: (value: string | null) => string;
  contextSuffix?: string | undefined;
};

const isCsvPreview = (preview: CollectionReviewPreview): preview is CollectionCsvPreview =>
  preview.source === "collection-csv";

const isSuspiciousDiff = (diff: CollectionDiff) => {
  const currentTitles = diff.changedTitles + diff.unchangedTitles + diff.removedTitles;
  const materiallyChangedTitles = diff.changedTitles + diff.removedTitles;
  return (
    currentTitles >= 20 &&
    (diff.removedTitles >= Math.ceil(currentTitles * 0.25) ||
      materiallyChangedTitles >= Math.ceil(currentTitles * 0.5))
  );
};

const getSourceLabel = (preview: CollectionReviewPreview) => {
  if (preview.source === "collection-csv") {
    return "Arena CSV";
  }
  return preview.source === "collector-snapshot" ? "MTG Arena" : "Untapped Companion";
};

export function CollectionImportPreview({
  preview,
  currentOwnedCopies,
  importing,
  onConfirm,
  onCancel,
  formatDateTime,
  contextSuffix
}: CollectionImportPreviewProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [riskAcknowledged, setRiskAcknowledged] = useState(false);
  const completed = Boolean(preview.importedAt);
  const suspicious = isSuspiciousDiff(preview.diff);
  const previousTitles =
    preview.diff.changedTitles + preview.diff.unchangedTitles + preview.diff.removedTitles;
  const collectorCatalogMismatch =
    !isCsvPreview(preview) &&
    preview.source === "collector-snapshot" &&
    !isCollectorCatalogMatchSafe(preview);

  useEffect(() => {
    setRiskAcknowledged(false);
    headingRef.current?.focus();
  }, [preview]);

  if (completed) {
    return (
      <section className="collection-complete" role="status">
        <h2 ref={headingRef} tabIndex={-1}>Collection updated</h2>
        <p>{preview.ownedTitles.toLocaleString()} cards · {preview.ownedCopies.toLocaleString()} copies</p>
      </section>
    );
  }

  const csv = isCsvPreview(preview);
  const unresolved = csv ? preview.unresolvedRows.length : preview.unresolvedCards.length;
  const unmatched = csv ? 0 : preview.unmatchedEntries.length;
  const unresolvedNames = csv
    ? preview.unresolvedRows.slice(0, 6).map((entry) => `${entry.Name} · ${entry.Set}`)
    : preview.unresolvedCards.slice(0, 6).map((entry) => `${entry.name} · ${entry.titleCount.toLocaleString()} copies`);

  return (
    <section aria-labelledby="collection-review-heading" className="collection-review">
      <header>
        <h2 id="collection-review-heading" ref={headingRef} tabIndex={-1}>Review changes</h2>
        <p className="collection-sync-note">{getSourceLabel(preview)}</p>
      </header>

      <dl className="import-diff-summary">
        <div>
          <dt>Added</dt>
          <dd className={preview.diff.addedTitles > 0 ? "diff-added" : undefined}>
            {preview.diff.addedTitles.toLocaleString()}
          </dd>
        </div>
        <div>
          <dt>Removed</dt>
          <dd className={preview.diff.removedTitles > 0 ? "diff-removed" : undefined}>
            {preview.diff.removedTitles.toLocaleString()}
          </dd>
        </div>
        <div>
          <dt>Changed</dt>
          <dd>{preview.diff.changedTitles.toLocaleString()}</dd>
        </div>
      </dl>

      <p className="collection-sync-note">
        After update · <strong>{preview.ownedTitles.toLocaleString()} cards</strong> ·{" "}
        <strong>{preview.ownedCopies.toLocaleString()} copies</strong>
      </p>

      {unresolved + unmatched > 0 ? (
        <div className="collection-review-warning">
          {unresolved > 0 ? (
            <p>{unresolved.toLocaleString()} unmatched cards will be kept as local entries.</p>
          ) : null}
          {unmatched > 0 ? (
            <p>{unmatched.toLocaleString()} unknown source entries will be skipped.</p>
          ) : null}
        </div>
      ) : null}

      {collectorCatalogMismatch ? (
        <div className="collection-review-warning" role="alert">
          <strong>Card catalog needs updating</strong>
          <p>Too few Arena entries matched the catalog. Sync card data, then read the collection again.</p>
        </div>
      ) : null}

      <details className="technical-details">
        <summary>Review details</summary>
        {unresolvedNames.length ? (
          <ul className="collection-unmatched-list">
            {unresolvedNames.map((name, index) => <li key={`${name}-${index}`}>{name}</li>)}
            {unresolved > unresolvedNames.length ? <li>Plus {unresolved - unresolvedNames.length} more.</li> : null}
          </ul>
        ) : null}
        <dl className="technical-details-grid">
          {contextSuffix ? (
            <div>
              <dt>Source file</dt>
              <dd>{contextSuffix}</dd>
            </div>
          ) : null}
          <div>
            <dt>Current collection</dt>
            <dd>
              {previousTitles.toLocaleString()} cards
              {currentOwnedCopies === null ? "" : ` · ${currentOwnedCopies.toLocaleString()} copies`}
            </dd>
          </div>
          {csv ? (
            <>
              <div>
                <dt>Rows read</dt>
                <dd>{preview.rowsRead.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Stored cards</dt>
                <dd>{preview.cardsMatched.toLocaleString()}</dd>
              </div>
            </>
          ) : (
            <>
              <div>
                <dt>Source entries</dt>
                <dd>{preview.rawEntryCount.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Catalog matches</dt>
                <dd>{preview.matchedGrpIds.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Catalog misses</dt>
                <dd>{preview.unmatchedGrpIds.toLocaleString()}</dd>
              </div>
              <div>
                <dt>Extracted from</dt>
                <dd>{preview.extractedPath}</dd>
              </div>
              {preview.snapshotMetadata?.capturedAt ? (
                <div>
                  <dt>Captured</dt>
                  <dd>{formatDateTime(preview.snapshotMetadata.capturedAt)}</dd>
                </div>
              ) : null}
            </>
          )}
          <div>
            <dt>Unchanged cards</dt>
            <dd>{preview.diff.unchangedTitles.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Variant copies</dt>
            <dd>{preview.rawOwnedCopies.toLocaleString()}</dd>
          </div>
        </dl>
      </details>

      {suspicious ? (
        <label className="risk-acknowledgement">
          <input
            checked={riskAcknowledged}
            onChange={(event) => setRiskAcknowledged(event.target.checked)}
            type="checkbox"
          />
          <span>
            <strong>Large change detected.</strong> I understand this will remove{" "}
            {preview.diff.removedTitles.toLocaleString()} cards and materially change{" "}
            {preview.diff.changedTitles.toLocaleString()} more.
          </span>
        </label>
      ) : null}

      <div className="review-actions">
        <button className="ghost-button" disabled={importing} onClick={onCancel} type="button">
          Discard preview
        </button>
        <button
          className="primary-button collection-primary"
          disabled={importing || collectorCatalogMismatch || (suspicious && !riskAcknowledged)}
          onClick={() => onConfirm(suspicious && riskAcknowledged)}
          type="button"
        >
          {importing ? "Updating collection…" : "Accept changes"}
        </button>
      </div>
    </section>
  );
}
