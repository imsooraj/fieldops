import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { toastStore } from "./toast";
import "./ui.css";

export function PageHeader(props: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="ui-page-header">
      <div>
        <span className="ui-eyebrow">{props.eyebrow}</span>
        <h1>{props.title}</h1>
        {props.description && <p>{props.description}</p>}
      </div>
      {props.actions && <div className="ui-actions">{props.actions}</div>}
    </header>
  );
}

export function Panel(props: { title?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="ui-panel">
      {(props.title || props.actions) && (
        <div className="ui-panel-header">
          {props.title && <h2>{props.title}</h2>}
          {props.actions && <div className="ui-actions">{props.actions}</div>}
        </div>
      )}
      {props.children}
    </section>
  );
}

export function Badge({ value, tone }: { value: string; tone?: string }) {
  const text = value.replaceAll("_", " ").toLowerCase();

  return <span className={`ui-badge ui-badge-${(tone ?? value).toLowerCase()}`}>{text}</span>;
}

// Loading, error and retry states shared by every data screen.
export function QueryState(props: {
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  children: ReactNode;
}) {
  const { query } = props;

  if (query.isPending) {
    return (
      <p className="ui-state" role="status">
        Loading…
      </p>
    );
  }

  if (query.isError) {
    return (
      <div className="ui-state ui-state-error" role="alert">
        <p>{query.error instanceof Error ? query.error.message : "Something went wrong."}</p>
        <button type="button" className="ui-button" onClick={() => query.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  return <>{props.children}</>;
}

export type Column<T> = { header: string; cell: (row: T) => ReactNode };

export function DataTable<T extends { id: string }>(props: {
  rows: T[];
  columns: Column<T>[];
  empty: string;
  caption: string;
}) {
  if (props.rows.length === 0) {
    return <p className="ui-state">{props.empty}</p>;
  }

  return (
    <div className="ui-table-wrap">
      <table className="ui-table">
        <caption className="ui-sr-only">{props.caption}</caption>
        <thead>
          <tr>
            {props.columns.map((column) => (
              <th key={column.header} scope="col">
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.rows.map((row) => (
            <tr key={row.id}>
              {props.columns.map((column) => (
                <td key={column.header} data-label={column.header}>
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination(props: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  if (props.totalPages <= 1) return null;

  return (
    <nav className="ui-pagination" aria-label="Pagination">
      <button
        type="button"
        className="ui-button"
        disabled={props.page <= 1}
        onClick={() => props.onChange(props.page - 1)}
      >
        Previous
      </button>
      <span>
        Page {props.page} of {props.totalPages}
      </span>
      <button
        type="button"
        className="ui-button"
        disabled={props.page >= props.totalPages}
        onClick={() => props.onChange(props.page + 1)}
      >
        Next
      </button>
    </nav>
  );
}

// Native <dialog> provides focus trapping and Escape to close.
export function Modal(props: {
  title: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal?.();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`ui-modal ${props.className ?? ""}`}
      onClose={props.onClose}
      aria-label={props.title}
    >
      <div className="ui-panel-header">
        <h2>{props.title}</h2>
        <button type="button" className="ui-button" onClick={props.onClose} aria-label="Close">
          ✕
        </button>
      </div>
      {props.children}
    </dialog>
  );
}

export function Toaster() {
  const toasts = useSyncExternalStore(toastStore.subscribe, toastStore.getSnapshot);

  return (
    <div className="ui-toasts" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`ui-toast ui-toast-${toast.tone}`}>
          {toast.message}
        </div>
      ))}
    </div>
  );
}
