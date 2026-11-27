import { useCallback, useEffect, useRef, useState } from "react";

import { searchCards } from "../../api";
import type { CardSummary } from "../../types";
import { SEARCH_PAGE_SIZE, buildSearchParams, type FilterState } from "../shared/filterState";

export const useCardSearch = (
  filters: FilterState,
  onError: (message: string) => void,
  enabled = true
) => {
  const [cards, setCards] = useState<CardSummary[]>([]);
  const [cardsTotal, setCardsTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [searchLoading, setSearchLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const onErrorRef = useRef(onError);
  const filtersRef = useRef(filters);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let active = true;

    const runSearch = async () => {
      try {
        setSearchLoading(true);
        const response = await searchCards(
          buildSearchParams(filters, { page: 1, pageSize: SEARCH_PAGE_SIZE })
        );
        if (active) {
          setCards(response.items);
          setCardsTotal(response.total);
          setPage(1);
        }
      } catch (error) {
        if (active) {
          onErrorRef.current(error instanceof Error ? error.message : "Card search failed.");
        }
      } finally {
        if (active) {
          setSearchLoading(false);
        }
      }
    };

    void runSearch();
    return () => {
      active = false;
    };
  }, [enabled, filters]);

  const loadMore = useCallback(async () => {
    if (loadingMore || searchLoading || cards.length >= cardsTotal) {
      return;
    }
    const nextPage = page + 1;
    try {
      setLoadingMore(true);
      const response = await searchCards(
        buildSearchParams(filtersRef.current, { page: nextPage, pageSize: SEARCH_PAGE_SIZE })
      );
      setCards((current) => {
        const seen = new Set(current.map((card) => card.id));
        const appended = response.items.filter((card) => !seen.has(card.id));
        return [...current, ...appended];
      });
      setCardsTotal(response.total);
      setPage(nextPage);
    } catch (error) {
      onErrorRef.current(error instanceof Error ? error.message : "Failed to load more cards.");
    } finally {
      setLoadingMore(false);
    }
  }, [cards.length, cardsTotal, loadingMore, page, searchLoading]);

  return {
    cards,
    cardsTotal,
    searchLoading,
    loadingMore,
    hasMore: cards.length < cardsTotal,
    loadMore
  };
};
