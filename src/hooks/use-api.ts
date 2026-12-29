"use client";

import { useState, useEffect, useCallback } from "react";
import { ApiResponse } from "@/utils/response";

interface UseApiOptions {
  autoFetch?: boolean;
}

interface UseApiReturn<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  mutate: (newData: T | ((prev: T | null) => T | null)) => void;
}

/**
 * Reusable client-side data fetching hook for Second Brain.
 * Standardizes loading, error handling, data unwrapping, and refetching across all pages.
 */
export function useApi<T>(endpoint: string, options: UseApiOptions = { autoFetch: true }): UseApiReturn<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(options.autoFetch));
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(endpoint, {
        headers: {
          "Content-Type": "application/json",
        },
      });

      const json: ApiResponse<T> = await response.json();

      if (!response.ok || !json.success) {
        const errorMsg = json.error?.message || `HTTP error ${response.status}: Failed to fetch data`;
        setError(errorMsg);
        setData(null);
      } else {
        setData(json.data ?? null);
        setError(null);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to connect to the server";
      setError(message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    if (options.autoFetch) {
      fetchData();
    }
  }, [fetchData, options.autoFetch]);

  const mutate = useCallback((newData: T | ((prev: T | null) => T | null)) => {
    setData((prev) => (typeof newData === "function" ? (newData as (prev: T | null) => T | null)(prev) : newData));
  }, []);

  return {
    data,
    loading,
    error,
    refetch: fetchData,
    mutate,
  };
}
