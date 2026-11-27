import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../utils/api';

const SEARCH_DELAY_MS = 300;

/**
 * Shared list-fetching hook for every paginated resource screen
 * (incidents, documents, users, ...). Handles page state, query params,
 * loading, and re-fetch-on-demand so it isn't rewritten per page.
 */
const usePaginatedFetch = (endpoint, initialParams = {}) => {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [params, setParams] = useState({ page: 1, limit: 10, ...initialParams });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  // Only the newest request may update the list: on a slow connection an earlier search
  // (e.g. "D") can answer after a later one ("DOC-2026-000012") and would replace its results.
  const latestRequest = useRef(0);
  const lastSearch = useRef(params.search);

  const fetchData = useCallback(async () => {
    const requestId = ++latestRequest.current;
    setIsLoading(true);
    setError(null);
    try {
      const { data } = await api.get(endpoint, { params });
      if (requestId !== latestRequest.current) return;
      setRows(data.data);
      setMeta(data.meta || {});
    } catch (err) {
      if (requestId !== latestRequest.current) return;
      setError(err.response?.data?.message || 'Failed to load data');
    } finally {
      if (requestId === latestRequest.current) setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endpoint, JSON.stringify(params)]);

  useEffect(() => {
    // Wait for a pause in typing before searching; other changes (page, filters) load right away.
    const typing = params.search !== lastSearch.current;
    lastSearch.current = params.search;
    if (!typing) {
      fetchData();
      return undefined;
    }
    const timer = setTimeout(fetchData, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchData]);

  const setPage = (page) => setParams((prev) => ({ ...prev, page }));
  const updateFilters = (filters) => setParams((prev) => ({ ...prev, ...filters, page: 1 }));

  return { rows, setRows, meta, params, setPage, updateFilters, isLoading, error, refetch: fetchData };
};

export default usePaginatedFetch;
