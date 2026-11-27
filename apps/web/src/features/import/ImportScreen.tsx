import { useRef, useState } from "react";

import type {
  AppStatus,
  CollectionCsvPreview,
  CollectionImportHistoryItem,
  CollectionImportSummary,
  CollectorCaptureImportSummary,
  CollectorCaptureStatus,
  UntappedCaptureImportSummary,
  UntappedImportSummary,
  UntappedCaptureStatus
} from "../../types";
import { CollectionImportPreview } from "./CollectionImportPreview";

type ImportView = "sync" | "csv" | "manual" | "collector" | "history";

const viewTitles = {
  csv: "Upload an Arena CSV",
  manual: "Manual sync & diagnostics",
  collector: "Native Arena reader",
  history: "Collection history"
};

type ImportScreenProps = {
  status: AppStatus | null;
  importMessage: string;
  errorMessage: string;
  formatDateTime: (value: string | null) => string;
  formatFileSize: (size: number) => string;
  csvFile: File | null;
  csvPreview: CollectionCsvPreview | null;
  csvPreviewLoading: boolean;
  csvImporting: boolean;
  onCsvPreview: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onConfirmCsvImport: (confirmSuspiciousDiff: boolean) => void;
  onClearCsvPreview: () => void;
  untappedCaptureSnippet: string;
  untappedHelperStatus: UntappedCaptureStatus | null;
  untappedGuideActive: boolean;
  untappedHelperLoading: boolean;
  untappedPreviewLoading: boolean;
  untappedPreview: UntappedImportSummary | UntappedCaptureImportSummary | null;
  untappedPreviewSource: "manual-file" | "latest-capture" | null;
  untappedImporting: boolean;
  untappedFile: File | null;
  onStartUntappedGuide: () => void;
  onCaptureUntappedCollection: () => void;
  onRestartUntappedCompanion: () => void;
  onCopyUntappedSnippet: () => void;
  onPreviewLatestUntappedCapture: () => void;
  onStopUntappedGuide: () => void;
  onUntappedPreview: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onConfirmUntappedImport: (confirmSuspiciousDiff: boolean) => void;
  onClearUntappedPreview: () => void;
  collectorHelperStatus: CollectorCaptureStatus | null;
  collectorHelperLoading: boolean;
  collectorStatusRefreshing: boolean;
  collectorSnapshotPreviewLoading: boolean;
  collectorSnapshotImporting: boolean;
  collectorSnapshotPreview: CollectionImportSummary | CollectorCaptureImportSummary | null;
  collectorSnapshotError: string;
  collectorPreviewSource: "manual-file" | "latest-capture" | null;
  collectorSnapshotFile: File | null;
  onRefreshCollectorStatus: () => void;
  onCaptureLatestCollectorSnapshot: () => void;
  onPreviewLatestCollectorSnapshot: () => void;
  onCollectorSnapshotPreview: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onConfirmCollectorSnapshotImport: (confirmSuspiciousDiff: boolean) => void;
  onClearCollectorPreview: () => void;
  importHistory: CollectionImportHistoryItem[];
  importHistoryLoading: boolean;
  restoringImportId: string | null;
  onRestoreImport: (importId: string) => void;
};

const getHistorySourceLabel = (source: string) => {
  if (source === "collection-csv") {
    return "Arena CSV";
  }
  if (source === "untapped-json") {
    return "Arena via Companion";
  }
  if (source === "collector-snapshot") {
    return "MTGA collector";
  }
  if (source === "history-restore") {
    return "Restored version";
  }
  return source;
};

const getCollectorAttentionMessage = (status: CollectorCaptureStatus) => {
  if (!status.enabled) {
    return (
      status.disabledReason ??
      "Direct Arena import is disabled for this server."
    );
  }
  if (!status.scriptAvailable) {
    return "The local Arena reader is not built. Rebuild the app, then check again.";
  }
  if (!status.addonAvailable) {
    return "The local Arena reader is missing. Install or update Untapped Companion, then check again.";
  }
  if (!status.codesignAvailable) {
    return "Install Xcode Command Line Tools so the local Arena reader can be prepared.";
  }
  if (!status.mtgaRunning) {
    return "Launch MTG Arena and leave it open. This page checks again automatically.";
  }
  return "Arena is running and ready to read.";
};

const getSyncInstruction = (status: UntappedCaptureStatus | null) => {
  if (!status) {
    return "Checking for Untapped Companion…";
  }
  if (!status.enabled) {
    return "Automatic sync is unavailable in this build. Use a manual import from More options.";
  }
  if (status.automationState !== "ready") {
    return status.message;
  }
  return "Keep MTG Arena open while syncing through Untapped Companion.";
};

export function ImportScreen({
  status,
  importMessage,
  errorMessage,
  formatDateTime,
  formatFileSize,
  csvFile,
  csvPreview,
  csvPreviewLoading,
  csvImporting,
  onCsvPreview,
  onConfirmCsvImport,
  onClearCsvPreview,
  untappedCaptureSnippet,
  untappedHelperStatus,
  untappedGuideActive,
  untappedHelperLoading,
  untappedPreviewLoading,
  untappedPreview,
  untappedPreviewSource,
  untappedImporting,
  untappedFile,
  onStartUntappedGuide,
  onCaptureUntappedCollection,
  onRestartUntappedCompanion,
  onCopyUntappedSnippet,
  onPreviewLatestUntappedCapture,
  onStopUntappedGuide,
  onUntappedPreview,
  onConfirmUntappedImport,
  onClearUntappedPreview,
  collectorHelperStatus,
  collectorHelperLoading,
  collectorStatusRefreshing,
  collectorSnapshotPreviewLoading,
  collectorSnapshotImporting,
  collectorSnapshotPreview,
  collectorSnapshotError,
  collectorPreviewSource,
  collectorSnapshotFile,
  onRefreshCollectorStatus,
  onCaptureLatestCollectorSnapshot,
  onPreviewLatestCollectorSnapshot,
  onCollectorSnapshotPreview,
  onConfirmCollectorSnapshotImport,
  onClearCollectorPreview,
  importHistory,
  importHistoryLoading,
  restoringImportId,
  onRestoreImport
}: ImportScreenProps) {
  const [view, setView] = useState<ImportView>(() => {
    if (csvPreviewLoading || (csvPreview && !csvPreview.importedAt)) {
      return "csv";
    }
    if (collectorSnapshotPreviewLoading || (collectorSnapshotPreview && !collectorSnapshotPreview.importedAt)) {
      return "collector";
    }
    return untappedGuideActive || untappedPreviewSource === "manual-file" ? "manual" : "sync";
  });
  const [pendingRestore, setPendingRestore] = useState<CollectionImportHistoryItem | null>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const options = useRef<HTMLDetailsElement>(null);
  const restoreDialog = useRef<HTMLDialogElement>(null);
  const collection = status?.collection;
  const lastSynced = collection?.importedAt;
  const lastCapture = untappedHelperStatus?.latestCapture;
  const needsRestart =
    untappedHelperStatus?.restartRequired || untappedHelperStatus?.automationState === "unavailable";
  const collectorReady = Boolean(collectorHelperStatus?.readyToCapture);
  const collectorFailure = collectorHelperStatus?.lastFailure?.message;

  const untappedReview = {
    preview: untappedPreview,
    loading: untappedPreviewLoading,
    importing: untappedImporting,
    onConfirm: onConfirmUntappedImport,
    onCancel: onClearUntappedPreview,
    contextSuffix: untappedPreviewSource === "latest-capture" && untappedPreview && "capture" in untappedPreview
      ? untappedPreview.capture.filename
      : untappedFile?.name
  };
  const review = view === "csv" ? {
    preview: csvPreview,
    loading: csvPreviewLoading,
    importing: csvImporting,
    onConfirm: onConfirmCsvImport,
    onCancel: onClearCsvPreview,
    contextSuffix: csvFile?.name
  } : view === "collector" ? {
    preview: collectorSnapshotPreview,
    loading: collectorSnapshotPreviewLoading,
    importing: collectorSnapshotImporting,
    onConfirm: onConfirmCollectorSnapshotImport,
    onCancel: onClearCollectorPreview,
    contextSuffix: collectorPreviewSource === "latest-capture" && collectorSnapshotPreview && "capture" in collectorSnapshotPreview
      ? collectorSnapshotPreview.capture.filename
      : collectorSnapshotFile?.name
  } : view === "history" ? null : untappedReview;
  const preview = review && !review.loading ? review.preview : null;
  const reviewing = Boolean(preview && !preview.importedAt);
  const completed = Boolean(preview?.importedAt);
  const syncWorking = untappedPreviewLoading || untappedHelperLoading;
  const showOptions = view === "sync" && !reviewing && !syncWorking && !untappedImporting;
  const pageError = view === "collector" ? collectorSnapshotError || errorMessage : errorMessage;

  const showView = (nextView: ImportView) => {
    if (options.current) {
      options.current.open = false;
    }
    setView(nextView);
    pageHeading.current?.focus();
  };

  const requestRestore = (entry: CollectionImportHistoryItem) => {
    setPendingRestore(entry);
    restoreDialog.current?.showModal();
  };

  return (
    <section aria-labelledby="collection-sync-heading" className="panel collection-sync">
      <header className="collection-sync-header">
        <div>
          <h1 id="collection-sync-heading" ref={pageHeading} tabIndex={-1}>Collection sync</h1>
          {lastSynced ? <p>Last updated {formatDateTime(lastSynced)}</p> : null}
        </div>
        {showOptions ? (
          <details
            className="collection-options"
            ref={options}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                event.currentTarget.open = false;
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && event.currentTarget.open) {
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }
            }}
          >
            <summary>More options</summary>
            <div className="collection-options-list">
              {lastCapture ? (
                <button
                  onClick={() => {
                    showView("sync");
                    onPreviewLatestUntappedCapture();
                  }}
                  type="button"
                >
                  Review previous sync
                </button>
              ) : null}
              <button onClick={() => showView("csv")} type="button">Upload Arena CSV</button>
              <button onClick={() => showView("manual")} type="button">{viewTitles.manual}</button>
              <button onClick={() => showView("collector")} type="button">{viewTitles.collector}</button>
              <button onClick={() => showView("history")} type="button">{viewTitles.history}</button>
            </div>
          </details>
        ) : null}
      </header>

      <div className="collection-sync-body">
        {view !== "sync" && !reviewing && !review?.loading && !review?.importing ? (
          <button
            className="collection-back"
            onClick={() => {
              if (completed) {
                review?.onCancel();
              }
              showView("sync");
            }}
            type="button"
          >
            <span aria-hidden="true">←</span> Back to sync
          </button>
        ) : null}

        {pageError ? <div className="banner error import-context-message" role="alert">{pageError}</div> : null}
        {importMessage && !preview && !review?.loading ? (
          <div className="banner success import-context-message" role="status">{importMessage}</div>
        ) : null}

        {review && preview ? (
          <CollectionImportPreview
            contextSuffix={review.contextSuffix}
            currentOwnedCopies={collection?.ownedCopies ?? null}
            formatDateTime={formatDateTime}
            importing={review.importing}
            onCancel={() => {
              review.onCancel();
              pageHeading.current?.focus();
            }}
            onConfirm={review.onConfirm}
            preview={preview}
          />
        ) : null}

        {review?.loading ? (
          <p className="collection-progress" role="status">
            Reading the collection and calculating changes…
          </p>
        ) : null}

        {view === "sync" && !reviewing && !review?.loading && !review?.importing ? (
          <div className="collection-sync-start">
            {!completed || !untappedHelperStatus?.enabled || untappedHelperStatus.automationState !== "ready" ? (
              <p className="collection-sync-note" role="status">{getSyncInstruction(untappedHelperStatus)}</p>
            ) : null}
            <button
              className="primary-button collection-primary"
              disabled={!untappedHelperStatus?.enabled || untappedHelperStatus.automationState === "not-installed" || syncWorking}
              onClick={() => {
                if (completed) {
                  onClearUntappedPreview();
                }
                (needsRestart ? onRestartUntappedCompanion : onCaptureUntappedCollection)();
              }}
              type="button"
            >
              {needsRestart ? "Restart Companion & sync" : "Sync collection"}
            </button>
          </div>
        ) : null}

        {view !== "sync" && !preview && !review?.loading ? (
          <div className="collection-secondary">
            <h2>{viewTitles[view]}</h2>

            {view === "csv" ? (
              <label className="upload-drop compact">
                <input
                  accept=".csv,text/csv"
                  aria-label="Choose an Arena collection CSV"
                  onChange={onCsvPreview}
                  type="file"
                />
                <span>{csvFile?.name ?? "Choose Arena collection CSV"}</span>
              </label>
            ) : null}

            {view === "manual" ? (
              <>
                <label className="upload-drop compact">
                  <input
                    accept=".json,application/json"
                    aria-label="Choose an Untapped collection JSON file"
                    disabled={untappedHelperLoading}
                    onChange={onUntappedPreview}
                    type="file"
                  />
                  <span>{untappedFile?.name ?? "Choose Untapped collection JSON"}</span>
                </label>

                <details className="technical-details capture-details" open={untappedGuideActive || undefined}>
                  <summary>Capture through Companion DevTools</summary>
                  <div className="helper-toolbar">
                    {untappedGuideActive ? (
                      <button className="ghost-button" disabled={untappedHelperLoading} onClick={onStopUntappedGuide} type="button">
                        Stop watching Downloads
                      </button>
                    ) : (
                      <button
                        className="ghost-button"
                        disabled={!untappedHelperStatus?.available || untappedHelperLoading}
                        onClick={onStartUntappedGuide}
                        type="button"
                      >
                        Start manual capture
                      </button>
                    )}
                    <button className="ghost-button" onClick={onCopyUntappedSnippet} type="button">
                      Copy capture snippet
                    </button>
                  </div>
                  {untappedGuideActive ? <p role="status">Watching Downloads for a new capture.</p> : null}
                  <ol className="import-steps">
                    <li>Open Untapped Companion and go to the MTGA view.</li>
                    <li>Run the snippet below in Companion DevTools.</li>
                    <li>Save the JSON in Downloads to preview the changes automatically.</li>
                  </ol>
                  <pre className="capture-snippet"><code>{untappedCaptureSnippet}</code></pre>
                </details>
                {untappedHelperStatus ? (
                  <details className="technical-details">
                    <summary>Companion diagnostics</summary>
                    <dl className="technical-details-grid">
                      <div>
                        <dt>Helper</dt>
                        <dd>{untappedHelperStatus.available ? "Ready" : "Unavailable"}</dd>
                      </div>
                      <div>
                        <dt>DevTools</dt>
                        <dd>{untappedHelperStatus.showDevTools ? "Enabled" : "Disabled"}</dd>
                      </div>
                      {untappedHelperStatus.downloadsPath ? (
                        <div>
                          <dt>Downloads</dt>
                          <dd>{untappedHelperStatus.downloadsPath}</dd>
                        </div>
                      ) : null}
                      {lastCapture ? (
                        <div>
                          <dt>Latest file</dt>
                          <dd>
                            {lastCapture.filename} · {formatFileSize(lastCapture.size)} ·{" "}
                            {formatDateTime(lastCapture.modifiedAt)}
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  </details>
                ) : null}
              </>
            ) : null}

            {view === "collector" ? (
              <>
                {!collectorSnapshotError ? (
                  <p className="collection-sync-note" role={collectorFailure ? "alert" : "status"}>
                    {collectorFailure || (collectorHelperStatus
                      ? getCollectorAttentionMessage(collectorHelperStatus)
                      : "Checking for MTG Arena…")}
                  </p>
                ) : null}
                <div className="helper-toolbar">
                  {collectorReady ? (
                    <button
                      className="primary-button collection-primary"
                      disabled={collectorHelperLoading || collectorStatusRefreshing}
                      onClick={onCaptureLatestCollectorSnapshot}
                      type="button"
                    >
                      Read Arena collection
                    </button>
                  ) : (
                    <button
                      className="ghost-button"
                      disabled={collectorStatusRefreshing || collectorHelperLoading}
                      onClick={onRefreshCollectorStatus}
                      type="button"
                    >
                      {collectorStatusRefreshing ? "Checking…" : "Check again"}
                    </button>
                  )}
                  {collectorHelperStatus?.latestCapture ? (
                    <button
                      className="ghost-button"
                      disabled={collectorHelperLoading || collectorStatusRefreshing}
                      onClick={onPreviewLatestCollectorSnapshot}
                      type="button"
                    >
                      Review latest capture
                    </button>
                  ) : null}
                </div>
                <details className="technical-details capture-details">
                  <summary>Upload a snapshot or troubleshoot</summary>
                  <label className="upload-drop compact">
                    <input
                      accept=".json,application/json"
                      aria-label="Choose a collector snapshot JSON file"
                      onChange={onCollectorSnapshotPreview}
                      type="file"
                    />
                    <span>{collectorSnapshotFile?.name ?? "Choose collector snapshot JSON"}</span>
                  </label>
                  {collectorHelperStatus ? (
                    <dl className="technical-details-grid">
                      <div>
                        <dt>Local reader</dt>
                        <dd>{collectorHelperStatus.available ? "Configured" : "Needs setup"}</dd>
                      </div>
                      <div>
                        <dt>MTG Arena</dt>
                        <dd>{collectorHelperStatus.mtgaRunning ? "Running" : "Not detected"}</dd>
                      </div>
                      <div>
                        <dt>Reader dependency</dt>
                        <dd>{collectorHelperStatus.addonAvailable ? "Found" : "Missing"}</dd>
                      </div>
                      <div>
                        <dt>Codesign</dt>
                        <dd>{collectorHelperStatus.codesignAvailable ? "Ready" : "Missing"}</dd>
                      </div>
                    </dl>
                  ) : null}
                </details>
              </>
            ) : null}

            {view === "history" ? (
              <>
                {collection ? (
                  <p className="collection-sync-note">
                    {collection.uniqueNames.toLocaleString()} cards · {collection.ownedCopies.toLocaleString()} copies
                    {collection.unresolvedEntries > 0 ? ` · ${collection.unresolvedEntries.toLocaleString()} need review` : ""}
                  </p>
                ) : null}
                {importHistoryLoading ? (
                  <p className="collection-progress" role="status">Loading collection history…</p>
                ) : importHistory.length ? (
                  <ul className="import-history-list">
                    {importHistory.slice(0, 6).map((entry, index) => (
                      <li className="import-history-row" key={entry.id}>
                        <div>
                          <strong>{index === 0 ? "Current collection" : getHistorySourceLabel(entry.source)}</strong>
                          <span>
                            {formatDateTime(entry.importedAt)} · {entry.cardEntries.toLocaleString()} cards ·{" "}
                            {entry.ownedCopies.toLocaleString()} copies
                          </span>
                        </div>
                        {index > 0 ? (
                          <button
                            className="ghost-button"
                            disabled={Boolean(restoringImportId)}
                            onClick={() => requestRestore(entry)}
                            type="button"
                          >
                            {restoringImportId === entry.id ? "Restoring…" : index === 1 ? "Undo last update" : "Restore"}
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="collection-sync-note">No saved updates yet.</p>
                )}
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      <dialog
        aria-describedby="restore-description"
        aria-labelledby="restore-heading"
        className="restore-confirmation-card"
        onClose={() => setPendingRestore(null)}
        ref={restoreDialog}
      >
        <h2 id="restore-heading">Restore this collection?</h2>
        {pendingRestore ? (
          <p id="restore-description">
            Restore the {pendingRestore.cardEntries.toLocaleString()}-card collection saved{" "}
            {formatDateTime(pendingRestore.importedAt)}. You can find the current version in history after restoring.
          </p>
        ) : null}
        <form className="review-actions" method="dialog">
          <button className="ghost-button" type="submit">Cancel</button>
          <button
            className="primary-button"
            onClick={() => {
              if (pendingRestore) {
                onRestoreImport(pendingRestore.id);
              }
            }}
            type="submit"
          >
            Restore collection
          </button>
        </form>
      </dialog>
    </section>
  );
}
