import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import Button from "../../../components/ui/Button";
import { Badge, Panel, QueryState } from "../../../components/ui/Page";
import { showToast } from "../../../components/ui/toast";
import { api } from "../../../lib/api-client";
import { idb, offlineSupported } from "../../../lib/offline/db";
import { sendOrQueue } from "../../../lib/offline/queue";
import { useApiMutation } from "../../../lib/useApiMutation";
import {
  getAttachments,
  getInspections,
  startInspection,
  submitInspection,
  type AttachmentDTO,
  type ChecklistItemDTO,
  type InspectionDTO,
} from "../api/work-order-records-api";

type Template = { id: string; name: string; status: string };
type Answer = { response?: unknown; notes?: string };

function formatAnswer(value: unknown): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  if (value === "PASS") return "Pass";
  if (value === "FAIL") return "Fail";
  return String(value ?? "—");
}

function ItemInput(props: {
  item: ChecklistItemDTO;
  value: unknown;
  photos: AttachmentDTO[];
  onChange: (value: unknown) => void;
}) {
  const { item, value, onChange } = props;
  const id = `item-${item.id}`;

  if (item.responseType === "YES_NO" || item.responseType === "PASS_FAIL") {
    const options: [string, unknown][] =
      item.responseType === "YES_NO"
        ? [["Yes", true], ["No", false]]
        : [["Pass", "PASS"], ["Fail", "FAIL"]];

    return (
      <div className="ui-actions" role="group" aria-label={item.question}>
        {options.map(([label, option]) => (
          <Button
            key={label}
            variant={value === option ? "primary" : "secondary"}
            aria-pressed={value === option}
            onClick={() => onChange(option)}
          >
            {label}
          </Button>
        ))}
      </div>
    );
  }

  if (item.responseType === "PHOTO") {
    const selected = (value as { attachmentId?: string } | undefined)?.attachmentId ?? "";

    return (
      <select
        id={id}
        aria-label={item.question}
        value={selected}
        onChange={(event) =>
          event.target.value && onChange({ attachmentId: event.target.value })
        }
      >
        <option value="">Choose an uploaded photo</option>
        {props.photos.map((photo) => (
          <option key={photo.id} value={photo.id}>
            {photo.fileName}
          </option>
        ))}
      </select>
    );
  }

  const isNumber = item.responseType === "NUMBER";

  // Saved when focus leaves the field, not on every keystroke.
  return (
    <input
      id={id}
      aria-label={item.question}
      type={isNumber ? "number" : "text"}
      min={item.minValue ?? undefined}
      max={item.maxValue ?? undefined}
      step="any"
      defaultValue={String(value ?? "")}
      onBlur={(event) => {
        const text = event.target.value.trim();
        if (text && text !== String(value ?? "")) onChange(isNumber ? Number(text) : text);
      }}
    />
  );
}

function InspectionForm({
  workOrderId,
  inspection,
}: {
  workOrderId: string;
  inspection: InspectionDTO;
}) {
  const draftKey = `inspection:${inspection.id}`;
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(
      inspection.results.map((r) => [
        r.checklistItemId,
        { response: r.response ?? undefined, notes: r.notes ?? "" },
      ])
    )
  );
  const [escalation, setEscalation] = useState("");
  const [saveState, setSaveState] = useState("");
  const photos = useQuery({
    queryKey: ["attachments", workOrderId],
    queryFn: () => getAttachments(workOrderId),
  });

  // Restore answers typed while offline.
  useEffect(() => {
    if (!offlineSupported()) return;
    void idb.get<Record<string, Answer>>("drafts", draftKey).then((draft) => {
      if (draft) setAnswers((current) => ({ ...current, ...draft }));
    });
  }, [draftKey]);

  async function save(itemId: string, change: Answer) {
    const next = { ...answers, [itemId]: { ...answers[itemId], ...change } };
    setAnswers(next);
    setSaveState("Saved on this device");

    try {
      if (offlineSupported()) await idb.put("drafts", next, draftKey);

      const { queued } = await sendOrQueue({
        method: "PUT",
        path: `/work-orders/${workOrderId}/inspections/${inspection.id}/items/${itemId}`,
        body: change,
        label: "Checklist answer",
      });
      setSaveState(queued ? "Pending sync" : "Synced");
    } catch (error) {
      setSaveState("Failed to save");
      showToast(error instanceof Error ? error.message : "Unable to save answer", "error");
    }
  }

  const submit = useApiMutation({
    mutationFn: () => submitInspection(workOrderId, inspection.id, escalation.trim() || undefined),
    invalidate: ["inspections", "audit"],
    success: "Inspection submitted",
    onSuccess: () => {
      if (offlineSupported()) void idb.delete("drafts", draftKey);
    },
  });

  const safetyFailed = inspection.template.items.some(
    (item) =>
      item.isSafetyCritical &&
      (answers[item.id]?.response === false || answers[item.id]?.response === "FAIL")
  );

  return (
    <div className="ui-form">
      {inspection.template.items.map((item) => (
        <div key={item.id} className="ui-field">
          <label>
            {item.question}
            {item.isRequired && " *"}
            {item.isSafetyCritical && (
              <>
                {" "}
                <Badge value="Safety critical" tone="danger" />
              </>
            )}
          </label>
          <ItemInput
            item={item}
            value={answers[item.id]?.response}
            photos={photos.data?.filter((p) => p.mimeType.startsWith("image/")) ?? []}
            onChange={(response) => void save(item.id, { response })}
          />
          <input
            aria-label={`Notes for ${item.question}`}
            placeholder="Notes (optional)"
            defaultValue={answers[item.id]?.notes ?? ""}
            onBlur={(event) => {
              if (event.target.value !== (answers[item.id]?.notes ?? "")) {
                void save(item.id, { notes: event.target.value });
              }
            }}
          />
        </div>
      ))}

      {safetyFailed && (
        <div className="ui-field">
          <p className="ui-notice" role="alert">
            A safety-critical check failed. Resolve it, or escalate with an explanation.
          </p>
          <label htmlFor="escalation">Escalation note</label>
          <textarea
            id="escalation"
            rows={3}
            value={escalation}
            onChange={(event) => setEscalation(event.target.value)}
          />
        </div>
      )}

      <div className="ui-form-actions">
        <span className="ui-sub" role="status">
          {saveState}
        </span>
        <Button disabled={submit.isPending} onClick={() => submit.mutate()}>
          Submit inspection
        </Button>
      </div>
    </div>
  );
}

function InspectionPanel({ workOrderId, canInspect }: { workOrderId: string; canInspect: boolean }) {
  const [templateId, setTemplateId] = useState("");
  const inspections = useQuery({
    queryKey: ["inspections", workOrderId],
    queryFn: () => getInspections(workOrderId),
  });
  const templates = useQuery({
    queryKey: ["checklist-templates", "published"],
    queryFn: () =>
      api.get<Template[]>("/checklist-templates", { status: "PUBLISHED", limit: 100 }),
    enabled: canInspect,
  });
  const start = useApiMutation({
    mutationFn: () => startInspection(workOrderId, templateId),
    invalidate: ["inspections"],
  });

  return (
    <Panel title="Inspection checklist">
      <QueryState query={inspections}>
        {inspections.data?.map((inspection) => (
          <div key={inspection.id} className="ui-stack">
            <p>
              <strong>{inspection.template.name}</strong> v{inspection.templateVersion}{" "}
              <Badge value={inspection.status} tone={inspection.status === "DRAFT" ? "pending" : "approved"} />
              {inspection.hasSafetyFailure && <Badge value="Escalated" tone="danger" />}
            </p>

            {inspection.status === "DRAFT" && canInspect ? (
              <InspectionForm workOrderId={workOrderId} inspection={inspection} />
            ) : (
              <ul className="ui-list">
                {inspection.template.items.map((item) => {
                  const result = inspection.results.find((r) => r.checklistItemId === item.id);
                  const value =
                    item.responseType === "PHOTO" && result?.response
                      ? "Photo attached"
                      : formatAnswer(result?.response);

                  return (
                    <li key={item.id}>
                      <span>
                        {item.question}
                        <small className="ui-sub">{result?.notes}</small>
                      </span>
                      <strong>{value}</strong>
                    </li>
                  );
                })}
                {inspection.escalationNote && (
                  <li>
                    <span>Escalation: {inspection.escalationNote}</span>
                  </li>
                )}
              </ul>
            )}
          </div>
        ))}

        {inspections.data?.length === 0 && !canInspect && (
          <p className="ui-state">No inspection recorded yet.</p>
        )}

        {canInspect && !inspections.data?.some((i) => i.status === "DRAFT") && (
          <div className="ui-toolbar">
            <div className="ui-field">
              <label htmlFor="template">Checklist template</label>
              <select
                id="template"
                value={templateId}
                onChange={(event) => setTemplateId(event.target.value)}
              >
                <option value="">Select a checklist</option>
                {templates.data?.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
            </div>
            <Button disabled={!templateId || start.isPending} onClick={() => start.mutate()}>
              Start inspection
            </Button>
          </div>
        )}
      </QueryState>
    </Panel>
  );
}

export default InspectionPanel;
