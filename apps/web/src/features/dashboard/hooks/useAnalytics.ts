import { useQuery } from "@tanstack/react-query";

import { api } from "../../../lib/api-client";
import type { Analytics } from "../types/analytics";

// Office roles only; other roles never ask for it.
export function useAnalytics(days: number, enabled: boolean) {
  return useQuery({
    queryKey: ["analytics", days],
    queryFn: () => api.get<Analytics>("/analytics", { days }),
    enabled,
    staleTime: 30_000,
  });
}
