import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type FieldValues } from "react-hook-form";
import type { z } from "zod";

import Button from "./Button";
import { Modal } from "./Page";

export type Field = {
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "number" | "date" | "datetime-local" | "textarea" | "select" | "checkbox";
  options?: { value: string; label: string }[];
  hint?: string;
};

type Props = {
  title: string;
  fields: Field[];
  // Validates the form and converts it into the request payload.
  schema: z.ZodType<unknown, FieldValues>;
  defaultValues?: FieldValues;
  submitLabel?: string;
  error?: unknown;
  pending?: boolean;
  onSubmit: (values: never) => unknown;
  onClose: () => void;
};

// One accessible, validated form used by every create/edit screen.
export default function FormDialog(props: Props) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FieldValues>({
    resolver: zodResolver(props.schema) as never,
    defaultValues: props.defaultValues,
  });

  return (
    <Modal title={props.title} onClose={props.onClose}>
      <form
        className="ui-form"
        noValidate
        onSubmit={handleSubmit((values) => props.onSubmit(values as never))}
      >
        {props.fields.map((field) => {
          const id = `field-${field.name}`;
          const message = errors[field.name]?.message;
          const common = {
            id,
            "aria-invalid": Boolean(message),
            ...register(field.name),
          };

          return (
            <div
              key={field.name}
              className={`ui-field ${field.type === "checkbox" ? "ui-field-inline" : ""}`}
            >
              <label htmlFor={id}>{field.label}</label>
              {field.type === "textarea" ? (
                <textarea rows={4} {...common} />
              ) : field.type === "select" ? (
                <select {...common}>
                  {field.options?.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input type={field.type ?? "text"} step="any" {...common} />
              )}
              {field.hint && <small>{field.hint}</small>}
              {message && (
                <span className="ui-field-error" role="alert">
                  {String(message)}
                </span>
              )}
            </div>
          );
        })}

        {props.error ? (
          <p className="ui-field-error" role="alert">
            {props.error instanceof Error ? props.error.message : "Unable to save."}
          </p>
        ) : null}

        <div className="ui-form-actions">
          <Button type="button" variant="secondary" onClick={props.onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={props.pending}>
            {props.pending ? "Saving…" : (props.submitLabel ?? "Save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
