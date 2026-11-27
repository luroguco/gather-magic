import { useEffect, type Dispatch, type SetStateAction } from "react";

import { getUntappedHelperStatus, previewLatestUntappedCapture } from "../../api";
import type {
  UntappedCaptureFile,
  UntappedCaptureImportSummary,
  UntappedCaptureStatus,
  UntappedImportSummary
} from "../../types";

const getUntappedCaptureIdentity = (capture: UntappedCaptureFile | null) =>
  capture?.id ?? null;

type UseUntappedGuidePollingArgs = {
  activeTab: "search" | "stats" | "decks" | "import";
  untappedGuideActive: boolean;
  untappedImporting: boolean;
  lastAutoPreviewedCaptureId: string | null;
  setUntappedHelperStatus: Dispatch<SetStateAction<UntappedCaptureStatus | null>>;
  setUntappedGuideActive: Dispatch<SetStateAction<boolean>>;
  setLastAutoPreviewedCaptureId: Dispatch<SetStateAction<string | null>>;
  setUntappedPreviewLoading: Dispatch<SetStateAction<boolean>>;
  setUntappedFile: Dispatch<SetStateAction<File | null>>;
  setUntappedPreview: Dispatch<
    SetStateAction<UntappedImportSummary | UntappedCaptureImportSummary | null>
  >;
  setUntappedPreviewSource: Dispatch<SetStateAction<"manual-file" | "latest-capture" | null>>;
  setImportMessage: Dispatch<SetStateAction<string>>;
  onError: (message: string) => void;
};

export const useUntappedGuidePolling = ({
  activeTab,
  untappedGuideActive,
  untappedImporting,
  lastAutoPreviewedCaptureId,
  setUntappedHelperStatus,
  setUntappedGuideActive,
  setLastAutoPreviewedCaptureId,
  setUntappedPreviewLoading,
  setUntappedFile,
  setUntappedPreview,
  setUntappedPreviewSource,
  setImportMessage,
  onError
}: UseUntappedGuidePollingArgs) => {
  useEffect(() => {
    if (activeTab !== "import" || !untappedGuideActive || untappedImporting || typeof window === "undefined") {
      return;
    }

    let cancelled = false;
    let polling = false;
    let readingCapture = false;

    const poll = async () => {
      if (polling) {
        return;
      }
      polling = true;
      try {
        const nextStatus = await getUntappedHelperStatus();
        if (cancelled) {
          return;
        }

        setUntappedHelperStatus(nextStatus);
        if (!nextStatus.showDevTools) {
          setUntappedGuideActive(false);
          return;
        }

        const latestCaptureId = getUntappedCaptureIdentity(nextStatus.latestCapture);
        if (!latestCaptureId || latestCaptureId === lastAutoPreviewedCaptureId) {
          return;
        }

        readingCapture = true;
        setUntappedPreviewLoading(true);
        try {
          const preview = await previewLatestUntappedCapture();
          if (cancelled) {
            return;
          }

          setUntappedFile(null);
          setUntappedPreview(preview);
          setUntappedPreviewSource("latest-capture");
          setImportMessage(`Detected new Untapped capture: ${preview.capture.filename}. Preview updated automatically.`);
        } catch (error) {
          if (!cancelled) {
            onError(error instanceof Error ? error.message : "Failed to preview the latest Untapped capture.");
          }
        } finally {
          readingCapture = false;
          if (!cancelled) {
            setUntappedPreviewLoading(false);
            setLastAutoPreviewedCaptureId(latestCaptureId);
          }
        }
      } catch (error) {
        if (!cancelled) {
          onError(error instanceof Error ? error.message : "Failed to poll Untapped capture status.");
        }
      } finally {
        polling = false;
      }
    };

    void poll();
    const intervalId = window.setInterval(() => {
      void poll();
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      if (readingCapture) {
        setUntappedPreviewLoading(false);
      }
    };
  }, [
    activeTab,
    lastAutoPreviewedCaptureId,
    onError,
    setImportMessage,
    setLastAutoPreviewedCaptureId,
    setUntappedFile,
    setUntappedGuideActive,
    setUntappedHelperStatus,
    setUntappedPreview,
    setUntappedPreviewLoading,
    setUntappedPreviewSource,
    untappedGuideActive,
    untappedImporting
  ]);
};
