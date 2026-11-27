import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type MouseEvent,
  type ReactNode
} from "react";

export type HoverCardPayload = {
  name: string;
  imageUrl?: string | null | undefined;
  typeLine?: string | undefined;
  manaCost?: string | null | undefined;
  oracleText?: string | undefined;
  ownedLabel?: string | undefined;
};

type HoverState = {
  card: HoverCardPayload;
  x: number;
  y: number;
};

type CardHoverContextValue = {
  showPreview: (card: HoverCardPayload, event: MouseEvent<HTMLElement>) => void;
  movePreview: (event: MouseEvent<HTMLElement>) => void;
  hidePreview: () => void;
};

const noop = () => undefined;

const CardHoverContext = createContext<CardHoverContextValue>({
  showPreview: noop,
  movePreview: noop,
  hidePreview: noop
});

const PREVIEW_WIDTH = 252;
const PREVIEW_HEIGHT = 352;
const VIEWPORT_PADDING = 16;
const CURSOR_OFFSET = 18;

const computePosition = (clientX: number, clientY: number) => {
  if (typeof window === "undefined") {
    return { x: clientX + CURSOR_OFFSET, y: clientY };
  }
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  let x = clientX + CURSOR_OFFSET;
  if (x + PREVIEW_WIDTH + VIEWPORT_PADDING > viewportW) {
    x = Math.max(VIEWPORT_PADDING, clientX - PREVIEW_WIDTH - CURSOR_OFFSET);
  }
  let y = clientY - PREVIEW_HEIGHT / 3;
  if (y + PREVIEW_HEIGHT + VIEWPORT_PADDING > viewportH) {
    y = viewportH - PREVIEW_HEIGHT - VIEWPORT_PADDING;
  }
  if (y < VIEWPORT_PADDING) {
    y = VIEWPORT_PADDING;
  }
  return { x, y };
};

export function CardHoverProvider({ children }: { children: ReactNode }) {
  const [hover, setHover] = useState<HoverState | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const showPreview = useCallback((card: HoverCardPayload, event: MouseEvent<HTMLElement>) => {
    setImgFailed(false);
    const pos = computePosition(event.clientX, event.clientY);
    setHover({ card, ...pos });
  }, []);

  const movePreview = useCallback((event: MouseEvent<HTMLElement>) => {
    const pos = computePosition(event.clientX, event.clientY);
    setHover((current) => (current ? { ...current, ...pos } : null));
  }, []);

  const hidePreview = useCallback(() => {
    setHover(null);
  }, []);

  useEffect(() => {
    const handleDismiss = () => setHover(null);
    window.addEventListener("scroll", handleDismiss, true);
    window.addEventListener("blur", handleDismiss);
    return () => {
      window.removeEventListener("scroll", handleDismiss, true);
      window.removeEventListener("blur", handleDismiss);
    };
  }, []);

  return (
    <CardHoverContext.Provider value={{ showPreview, movePreview, hidePreview }}>
      {children}
      {hover ? (
        <div
          aria-hidden="true"
          className="card-hover-preview"
          style={{
            transform: `translate3d(${Math.round(hover.x)}px, ${Math.round(hover.y)}px, 0)`
          }}
        >
          {hover.card.imageUrl && !imgFailed ? (
            <img
              alt={hover.card.name}
              className="card-hover-preview-img"
              decoding="async"
              onError={() => setImgFailed(true)}
              src={hover.card.imageUrl}
            />
          ) : (
            <div className="card-hover-preview-fallback">
              <strong>{hover.card.name}</strong>
              {hover.card.typeLine ? <span>{hover.card.typeLine}</span> : null}
              {hover.card.oracleText ? <p>{hover.card.oracleText}</p> : null}
            </div>
          )}
          {hover.card.ownedLabel ? (
            <div className="card-hover-preview-caption">{hover.card.ownedLabel}</div>
          ) : null}
        </div>
      ) : null}
    </CardHoverContext.Provider>
  );
}

export const useCardHover = () => useContext(CardHoverContext);
