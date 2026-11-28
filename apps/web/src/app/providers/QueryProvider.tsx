import {
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'

const queryClient = new QueryClient({
  defaultOptions: {
    // Run even when offline: reads fall back to saved copies and writes are
    // queued by the app, so the library must not pause them.
    mutations: { networkMode: 'always' },
    queries: {
      networkMode: 'always',
      staleTime: 30 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

type QueryProviderProps = {
  children: React.ReactNode
}

function QueryProvider({ children }: QueryProviderProps) {
  return (
    <QueryClientProvider client={queryClient}>
      {children}
    </QueryClientProvider>
  )
}

export default QueryProvider