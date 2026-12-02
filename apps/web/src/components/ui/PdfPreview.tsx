import { useEffect, useState } from "react";

import { downloadFile, fetchBlob } from "../../lib/api-client";
import { useApiMutation } from "../../lib/useApiMutation";
import Button from "./Button";
import { Modal } from "./Page";

type Props = {
  title: string;
  // API path of the document, for example "/work-orders/{id}/report.pdf".
  path: string;
  fileName: string;
};

// Many phone browsers cannot draw a PDF inside a page.
const canShowInline = () => typeof navigator === "undefined" || navigator.pdfViewerEnabled !== false;

function PreviewDialog({ title, path, fileName, onClose }: Props & { onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const inline = canShowInline();
  const download = useApiMutation({ mutationFn: () => downloadFile(path, fileName) });

  useEffect(() => {
    if (!inline) return;

    let objectUrl = "";
    let closed = false;

    // Fetched with the session cookie, then shown from memory.
    fetchBlob(path)
      .then((blob) => {
        if (closed) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((reason) => {
        if (!closed) setError(reason instanceof Error ? reason.message : "Unable to load the PDF.");
      });

    return () => {
      closed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, inline]);

  return (
    <Modal title={title} className="ui-modal-pdf" onClose={onClose}>
      {!inline ? (
        <p className="ui-state">This browser cannot preview PDFs. Download the file to read it.</p>
      ) : error ? (
        <p className="ui-state ui-state-error" role="alert">
          {error}
        </p>
      ) : url ? (
        <iframe className="pdf-frame" title={title} src={url} />
      ) : (
        <p className="ui-state" role="status">
          Preparing the preview…
        </p>
      )}
      <div className="ui-form-actions pdf-actions">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
        <Button disabled={download.isPending} onClick={() => download.mutate()}>
          Download PDF
        </Button>
      </div>
    </Modal>
  );
}

// A button that shows the document without leaving the current screen.
export default function PdfPreviewButton(props: Props & { className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const { className, label = "View PDF", ...document } = props;

  return (
    <>
      {className ? (
        <button type="button" className={className} onClick={() => setOpen(true)}>
          {label}
        </button>
      ) : (
        <Button variant="secondary" onClick={() => setOpen(true)}>
          {label}
        </Button>
      )}
      {open && <PreviewDialog {...document} onClose={() => setOpen(false)} />}
    </>
  );
}
