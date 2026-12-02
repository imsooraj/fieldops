
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'

import { useUploadWorkOrderFiles } from '../hooks/useUploadWorkOrderFiles'

type PreviewFile = {
  id: string
  file: File
  previewUrl: string
}

type WorkOrderFileUploadProps = {
  workOrderId: string
}

const MAX_FILE_SIZE = 10 * 1024 * 1024

const ALLOWED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]

function WorkOrderFileUpload({
  workOrderId,
}: WorkOrderFileUploadProps) {
  const [files, setFiles] = useState<PreviewFile[]>([])
  const [validationError, setValidationError] = useState('')

  const previewUrls = useRef(new Set<string>())

  const uploadMutation = useUploadWorkOrderFiles()

  useEffect(() => {
    return () => {
      previewUrls.current.forEach((url) => {
        URL.revokeObjectURL(url)
      })

      previewUrls.current.clear()
    }
  }, [])

  const handleFileChange = (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    try {
      setValidationError('')

      const selectedFiles = Array.from(
        event.target.files ?? [],
      )

      const validFiles: File[] = []

      for (const file of selectedFiles) {
        if (!ALLOWED_TYPES.includes(file.type)) {
          setValidationError(
            `${file.name}: Only JPEG, PNG, WebP and PDF files are allowed.`,
          )
          continue
        }

        if (file.size > MAX_FILE_SIZE) {
          setValidationError(
            `${file.name}: File size must not exceed 10 MB.`,
          )
          continue
        }

        validFiles.push(file)
      }

      const newFiles: PreviewFile[] = validFiles.map((file) => {
        const previewUrl = URL.createObjectURL(file)

        previewUrls.current.add(previewUrl)

        return {
          id: crypto.randomUUID(),
          file,
          previewUrl,
        }
      })

      setFiles((previousFiles) => [
        ...previousFiles,
        ...newFiles,
      ])

      // Allows the user to select the same file again.
      event.target.value = ''
    } catch (error) {
      console.error('File selection failed:', error)
      setValidationError('Unable to select files.')
    }
  }

  const removeFile = (id: string) => {
    try {
      const fileToRemove = files.find(
        (item) => item.id === id,
      )

      if (!fileToRemove) return

      URL.revokeObjectURL(fileToRemove.previewUrl)

      previewUrls.current.delete(fileToRemove.previewUrl)

      setFiles((previousFiles) =>
        previousFiles.filter((item) => item.id !== id),
      )
    } catch (error) {
      console.error('File removal failed:', error)
    }
  }

  const handleUpload = async () => {
    try {
      if (files.length === 0) return

      setValidationError('')

      await uploadMutation.mutateAsync({
        workOrderId,
        files: files.map((item) => item.file),
      })

      files.forEach((item) => {
        URL.revokeObjectURL(item.previewUrl)
        previewUrls.current.delete(item.previewUrl)
      })

      setFiles([])
    } catch (error) {
      console.error('Evidence upload failed:', error)
    }
  }

  const formatFileSize = (size: number) => {
    try {
      return `${(size / (1024 * 1024)).toFixed(2)} MB`
    } catch (error) {
      console.error('Unable to format file size:', error)
      return 'Unknown size'
    }
  }

  return (
    <section className="upload">
      <h3>Upload evidence</h3>

      <p>
        Upload photos showing the condition of the equipment
        or completed maintenance work. JPEG, PNG, WebP or PDF, up to 10 MB each.
      </p>

      <input
        className="upload-input"
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        aria-label="Choose photos or documents"
        multiple
        onChange={handleFileChange}
        disabled={uploadMutation.isPending}
      />

      {validationError && (
        <p className="ui-field-error" role="alert">
          {validationError}
        </p>
      )}

      {files.length > 0 && (
        <div>
          <h4>Selected Files ({files.length})</h4>

          <div className="ui-thumbs">
            {files.map((item) => (
              <div className="ui-thumb" key={item.id}>
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                />

                <p>{item.file.name}</p>

                <small>
                  {formatFileSize(item.file.size)}
                </small>

                <button
                  type="button"
                  className="ui-link"
                  onClick={() => removeFile(item.id)}
                  disabled={uploadMutation.isPending}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {uploadMutation.isError && (
        <p className="ui-field-error" role="alert">
          {uploadMutation.error.message}
        </p>
      )}

      {uploadMutation.isSuccess && (
        <p className="ui-success" role="status">
          Evidence uploaded successfully!
        </p>
      )}

      <button
        type="button"
        className="ui-button ui-button-primary"
        onClick={handleUpload}
        disabled={
          files.length === 0 ||
          uploadMutation.isPending
        }
      >
        {uploadMutation.isPending
          ? 'Uploading...'
          : 'Upload Evidence'}
      </button>
    </section>
  )
}

export default WorkOrderFileUpload
