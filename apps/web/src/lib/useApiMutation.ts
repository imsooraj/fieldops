import { useMutation, useQueryClient } from "@tanstack/react-query";

import { showToast } from "../components/ui/toast";

// Mutation with the app's standard cache invalidation and feedback.
export function useApiMutation<TInput = void, TResult = unknown>(options: {
  mutationFn: (input: TInput) => Promise<TResult>;
  invalidate?: string[];
  success?: string;
  onSuccess?: (result: TResult, input: TInput) => void;
}) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: options.mutationFn,
    onSuccess: async (result, input) => {
      await Promise.all(
        (options.invalidate ?? []).map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] })
        )
      );
      if (options.success) showToast(options.success);
      options.onSuccess?.(result, input);
    },
    onError: (error) => {
      showToast(error instanceof Error ? error.message : "Request failed", "error");
    },
  });
}
