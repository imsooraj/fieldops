import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";

import Button from "../../../components/ui/Button";
import { api } from "../../../lib/api-client";
import { formatLabel, toLocalInput } from "../../../lib/format";
import { workOrderSchema, type WorkOrderFormValues } from "../schemas/work-order-schema";
import {
  WORK_ORDER_PRIORITIES,
  type CreateWorkOrderDTO,
  type WorkOrderDTO,
} from "../types/work-order";
import "./WorkOrderForm.css";

type Option = { id: string; name: string; customer?: { name: string } };

type Props = {
  // Present when editing; the site cannot be moved afterwards.
  initial?: WorkOrderDTO;
  pending: boolean;
  onSubmit: (payload: CreateWorkOrderDTO) => void;
};

function WorkOrderForm({ initial, pending, onSubmit }: Props) {
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<WorkOrderFormValues>({
    resolver: zodResolver(workOrderSchema),
    defaultValues: {
      siteId: initial?.siteId ?? "",
      assetId: initial?.assetId ?? "",
      title: initial?.title ?? "",
      description: initial?.description ?? "",
      priority: initial?.priority ?? "MEDIUM",
      scheduledStart: toLocalInput(initial?.scheduledStart),
      scheduledEnd: toLocalInput(initial?.scheduledEnd),
      requiredSkills: initial?.requiredSkills?.join(", ") ?? "",
    },
  });

  const siteId = useWatch({ control, name: "siteId" });
  const sites = useQuery({ queryKey: ["sites"], queryFn: () => api.get<Option[]>("/sites") });
  const assets = useQuery({
    queryKey: ["assets", siteId],
    queryFn: () => api.get<Option[]>("/assets", { siteId }),
    enabled: Boolean(siteId),
  });

  const submit = handleSubmit((values) =>
    onSubmit({
      siteId: values.siteId,
      assetId: values.assetId || null,
      title: values.title,
      description: values.description,
      priority: values.priority,
      scheduledStart: values.scheduledStart
        ? new Date(values.scheduledStart).toISOString()
        : null,
      scheduledEnd: values.scheduledEnd ? new Date(values.scheduledEnd).toISOString() : null,
      requiredSkills: values.requiredSkills
        .split(",")
        .map((skill) => skill.trim())
        .filter(Boolean),
    })
  );

  const error = (name: keyof WorkOrderFormValues) =>
    errors[name] && (
      <span className="ui-field-error" role="alert">
        {errors[name]?.message}
      </span>
    );

  return (
    <form className="ui-form work-order-form" onSubmit={submit} noValidate>
      <div className="ui-field">
        <label htmlFor="siteId">Site</label>
        <select id="siteId" disabled={Boolean(initial)} {...register("siteId")}>
          <option value="">Select a site</option>
          {sites.data?.map((site) => (
            <option key={site.id} value={site.id}>
              {site.customer?.name} — {site.name}
            </option>
          ))}
        </select>
        {error("siteId")}
      </div>

      <div className="ui-field">
        <label htmlFor="assetId">Asset (optional)</label>
        <select id="assetId" {...register("assetId")}>
          <option value="">No specific asset</option>
          {assets.data?.map((asset) => (
            <option key={asset.id} value={asset.id}>
              {asset.name}
            </option>
          ))}
        </select>
      </div>

      <div className="ui-field work-order-form-wide">
        <label htmlFor="title">Title</label>
        <input id="title" {...register("title")} />
        {error("title")}
      </div>

      <div className="ui-field work-order-form-wide">
        <label htmlFor="description">Description and instructions</label>
        <textarea id="description" rows={4} {...register("description")} />
        {error("description")}
      </div>

      <div className="ui-field">
        <label htmlFor="priority">Priority</label>
        <select id="priority" {...register("priority")}>
          {WORK_ORDER_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {formatLabel(priority)}
            </option>
          ))}
        </select>
      </div>

      <div className="ui-field">
        <label htmlFor="requiredSkills">Required skills</label>
        <input id="requiredSkills" placeholder="HVAC, Electrical" {...register("requiredSkills")} />
      </div>

      <div className="ui-field">
        <label htmlFor="scheduledStart">Scheduled start</label>
        <input id="scheduledStart" type="datetime-local" {...register("scheduledStart")} />
      </div>

      <div className="ui-field">
        <label htmlFor="scheduledEnd">Scheduled end</label>
        <input id="scheduledEnd" type="datetime-local" {...register("scheduledEnd")} />
        {error("scheduledEnd")}
      </div>

      <div className="ui-form-actions work-order-form-wide">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : initial ? "Save changes" : "Create work order"}
        </Button>
      </div>
    </form>
  );
}

export default WorkOrderForm;
