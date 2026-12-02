import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import {
  getTechnicianDirectory,
  getTechnicianPage,
  type DirectoryQuery,
} from "../api/technician-directory-api";

export function useDebounced<T>(value: T, delay = 300): T {
  const [settled, setSettled] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);

  return settled;
}

// Keys start with "dispatch", so assignments and live updates refresh them.
export function useTechnicianDirectory(query: DirectoryQuery, enabled: boolean) {
  return useQuery({
    queryKey: ["dispatch", "directory", query],
    queryFn: () => getTechnicianDirectory(query),
    enabled,
    // Keeps the table steady while the next page loads.
    placeholderData: query.technicianId ? undefined : keepPreviousData,
    staleTime: 15_000,
  });
}

export function useTechnicianPage(page: number, pageSize: number, search: string) {
  return useQuery({
    queryKey: ["dispatch", "technician-page", page, pageSize, search],
    queryFn: () => getTechnicianPage(page, pageSize, search),
    placeholderData: keepPreviousData,
  });
}
