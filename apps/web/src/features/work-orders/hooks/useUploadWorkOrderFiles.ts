
import { useMutation, useQueryClient } from '@tanstack/react-query'

import {
  uploadWorkOrderFiles,
} from '../api/work-order-attachments-api'

type UploadFilesPayload = {
  workOrderId: string
  files: File[]
}

export function useUploadWorkOrderFiles() {
  const queryClient = useQueryClient()

  return useMutation({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['attachments'] }),
    mutationFn: ({
      workOrderId,
      files,
    }: UploadFilesPayload) => {
      return uploadWorkOrderFiles(workOrderId, files)
    },
  })
}
