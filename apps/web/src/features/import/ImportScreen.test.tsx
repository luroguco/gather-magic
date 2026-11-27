import type { ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type {
  CollectionImportSummary,
  UntappedCaptureStatus
} from "../../types";
import { ImportScreen } from "./ImportScreen";

type Props = ComponentProps<typeof ImportScreen>;

const untappedStatus = (
  overrides: Partial<UntappedCaptureStatus> = {}
): UntappedCaptureStatus => ({
  enabled: true,
  available: true,
  configPath: "/tmp/untapped/config.json",
  downloadsPath: "/tmp/Downloads",
  showDevTools: true,
  latestCapture: null,
  companionInstalled: true,
  companionRunning: true,
  companionPid: 4567,
  automationState: "ready",
  readyToCapture: true,
  restartRequired: false,
  message: "Arena is ready to sync through Companion.",
  snippet: "",
  ...overrides
});

const buildProps = (overrides: Partial<Props> = {}): Props => ({
  status: null,
  importMessage: "",
  errorMessage: "",
  formatDateTime: (value) => value ?? "Never",
  formatFileSize: (size) => `${size} B`,
  csvFile: null,
  csvPreview: null,
  csvPreviewLoading: false,
  csvImporting: false,
  onCsvPreview: vi.fn(),
  onConfirmCsvImport: vi.fn(),
  onClearCsvPreview: vi.fn(),
  untappedCaptureSnippet: "",
  untappedHelperStatus: null,
  untappedGuideActive: false,
  untappedHelperLoading: false,
  untappedPreviewLoading: false,
  untappedPreview: null,
  untappedPreviewSource: null,
  untappedImporting: false,
  untappedFile: null,
  onStartUntappedGuide: vi.fn(),
  onCaptureUntappedCollection: vi.fn(),
  onRestartUntappedCompanion: vi.fn(),
  onCopyUntappedSnippet: vi.fn(),
  onPreviewLatestUntappedCapture: vi.fn(),
  onStopUntappedGuide: vi.fn(),
  onUntappedPreview: vi.fn(),
  onConfirmUntappedImport: vi.fn(),
  onClearUntappedPreview: vi.fn(),
  collectorHelperStatus: null,
  collectorHelperLoading: false,
  collectorStatusRefreshing: false,
  collectorSnapshotPreviewLoading: false,
  collectorSnapshotImporting: false,
  collectorSnapshotPreview: null,
  collectorSnapshotError: "",
  collectorPreviewSource: null,
  collectorSnapshotFile: null,
  onRefreshCollectorStatus: vi.fn(),
  onCaptureLatestCollectorSnapshot: vi.fn(),
  onPreviewLatestCollectorSnapshot: vi.fn(),
  onCollectorSnapshotPreview: vi.fn(),
  onConfirmCollectorSnapshotImport: vi.fn(),
  onClearCollectorPreview: vi.fn(),
  importHistory: [],
  importHistoryLoading: false,
  restoringImportId: null,
  onRestoreImport: vi.fn(),
  ...overrides
});

const syncPreview: CollectionImportSummary = {
  source: "untapped-json",
  extractedPath: "/tmp/capture.json",
  catalogSource: "database",
  rawEntryCount: 10,
  matchedGrpIds: 10,
  unmatchedGrpIds: 0,
  unmatchedEntries: [],
  cardsMatched: 10,
  ownedTitles: 10,
  ownedCopies: 18,
  rawOwnedCopies: 18,
  unresolvedCards: [],
  diff: { addedTitles: 2, removedTitles: 1, changedTitles: 1, unchangedTitles: 7 }
};

describe("ImportScreen", () => {
  it("keeps the default screen focused on sync while Companion is loading", () => {
    render(<ImportScreen {...buildProps()} />);

    expect(screen.getByRole("heading", { name: "Collection sync" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sync collection" })).toBeDisabled();
    expect(screen.getByText("Checking for Untapped Companion…")).toBeInTheDocument();
    expect(screen.getByText("More options").closest("details")).not.toHaveAttribute("open");
    expect(screen.queryByRole("heading", { name: "Collection history" })).not.toBeInTheDocument();
  });

  it("offers the required one-time Companion restart", () => {
    const onRestartUntappedCompanion = vi.fn();
    render(
      <ImportScreen
        {...buildProps({
          untappedHelperStatus: untappedStatus({
            readyToCapture: false,
            restartRequired: true,
            automationState: "restart-required",
            message: "Restart Companion once to enable automatic local sync."
          }),
          onRestartUntappedCompanion
        })}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Restart Companion & sync" })
    );
    expect(onRestartUntappedCompanion).toHaveBeenCalledTimes(1);
  });

  it("replaces the sync action with the diff, then returns to sync after acceptance", () => {
    const onCaptureUntappedCollection = vi.fn();
    const onConfirmUntappedImport = vi.fn();
    const props = buildProps({
      untappedHelperStatus: untappedStatus(),
      onCaptureUntappedCollection,
      onConfirmUntappedImport
    });
    const { rerender } = render(<ImportScreen {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Sync collection" }));
    expect(onCaptureUntappedCollection).toHaveBeenCalledTimes(1);

    rerender(<ImportScreen {...props} untappedPreviewLoading />);
    expect(screen.getByRole("status")).toHaveTextContent("calculating changes");
    expect(screen.queryByRole("button", { name: "Accept changes" })).not.toBeInTheDocument();

    rerender(<ImportScreen {...props} untappedPreview={syncPreview} />);
    expect(screen.getByRole("heading", { name: "Review changes" })).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Sync collection" })).not.toBeInTheDocument();
    expect(screen.queryByText("More options")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Accept changes" }));
    expect(onConfirmUntappedImport).toHaveBeenCalledWith(false);

    rerender(<ImportScreen {...props} untappedPreview={{ ...syncPreview, importedAt: "2026-07-24" }} />);
    expect(screen.getByRole("heading", { name: "Collection updated" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sync collection" })).toBeEnabled();
  });

  it("opens CSV import and history from More options", () => {
    render(<ImportScreen {...buildProps({ untappedHelperStatus: untappedStatus() })} />);

    fireEvent.click(screen.getByText("More options"));
    fireEvent.click(screen.getByRole("button", { name: "Upload Arena CSV" }));
    expect(screen.getByLabelText("Choose an Arena collection CSV")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sync collection" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back to sync" }));
    fireEvent.click(screen.getByText("More options"));
    fireEvent.click(screen.getByRole("button", { name: "Collection history" }));
    expect(screen.getByRole("heading", { name: "Collection history" })).toBeInTheDocument();
  });
});
