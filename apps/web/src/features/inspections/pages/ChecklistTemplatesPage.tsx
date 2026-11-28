import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

import Button from "../../../components/ui/Button";
import FormDialog from "../../../components/ui/FormDialog";
import { Badge, Modal, PageHeader, Panel, QueryState, DataTable } from "../../../components/ui/Page";
import { api } from "../../../lib/api-client";
import { formatLabel } from "../../../lib/format";
import { optional, optionalNumber, required } from "../../../lib/form-schemas";
import { useApiMutation } from "../../../lib/useApiMutation";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";

type Template = {
  id: string;
  templateCode: string;
  name: string;
  version: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  _count?: { items: number };
};

type Item = {
  id: string;
  question: string;
  responseType: string;
  isRequired: boolean;
  isSafetyCritical: boolean;
  minValue: number | null;
  maxValue: number | null;
};

const itemSchema = z.object({
  question: required("Question", 3),
  responseType: z.enum(["YES_NO", "PASS_FAIL", "TEXT", "NUMBER", "PHOTO"]),
  isRequired: z.boolean(),
  isSafetyCritical: z.boolean(),
  minValue: optionalNumber,
  maxValue: optionalNumber,
});

const templateSchema = z.object({
  templateCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,50}$/, "Use letters, numbers, hyphens or underscores"),
  name: required("Name", 3),
  description: optional,
});

function TemplateEditor(props: { templateId: string; canEdit: boolean; onClose: () => void }) {
  const { templateId } = props;
  const [adding, setAdding] = useState(false);
  const query = useQuery({
    queryKey: ["checklist-templates", templateId],
    queryFn: () => api.get<Template & { items: Item[] }>(`/checklist-templates/${templateId}`),
  });
  const options = { invalidate: ["checklist-templates"] };
  const path = `/checklist-templates/${templateId}`;
  const addItem = useApiMutation({
    mutationFn: (values: object) => api.post(`${path}/items`, values),
    ...options,
    onSuccess: () => setAdding(false),
  });
  const reorder = useApiMutation({
    mutationFn: (itemIds: string[]) => api.patch(`${path}/items/reorder`, { itemIds }),
    ...options,
  });
  const publish = useApiMutation({
    mutationFn: () => api.patch(`${path}/publish`),
    ...options,
    success: "Template published",
  });
  const version = useApiMutation({
    mutationFn: () => api.post(`${path}/versions`),
    ...options,
    success: "New draft version created",
    onSuccess: props.onClose,
  });
  const archive = useApiMutation({
    mutationFn: () => api.patch(`${path}/archive`),
    ...options,
    success: "Template archived",
  });
  const template = query.data;
  const editable = props.canEdit && template?.status === "DRAFT";

  const move = (index: number, offset: number) => {
    const ids = template!.items.map((item) => item.id);
    [ids[index], ids[index + offset]] = [ids[index + offset]!, ids[index]!];
    reorder.mutate(ids);
  };

  return (
    <Modal title={template ? `${template.name} v${template.version}` : "Template"} onClose={props.onClose}>
      <QueryState query={query}>
        {template && (
          <div className="ui-form">
            <Badge value={template.status} />
            <ul className="ui-list">
              {template.items.map((item, index) => (
                <li key={item.id}>
                  <span>
                    {item.question}
                    <small className="ui-sub">
                      {formatLabel(item.responseType)}
                      {item.isRequired && " · required"}
                      {item.isSafetyCritical && " · safety critical"}
                      {item.minValue != null && ` · min ${item.minValue}`}
                      {item.maxValue != null && ` · max ${item.maxValue}`}
                    </small>
                  </span>
                  {editable && (
                    <span className="ui-actions">
                      <Button
                        variant="secondary"
                        aria-label={`Move up: ${item.question}`}
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        ↑
                      </Button>
                      <Button
                        variant="secondary"
                        aria-label={`Move down: ${item.question}`}
                        disabled={index === template.items.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        ↓
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="ui-actions">
              {editable && <Button onClick={() => setAdding(true)}>Add question</Button>}
              {editable && (
                <Button disabled={!template.items.length} onClick={() => publish.mutate()}>
                  Publish
                </Button>
              )}
              {props.canEdit && template.status === "PUBLISHED" && (
                <Button onClick={() => version.mutate()}>Create new version</Button>
              )}
              {props.canEdit && template.status !== "ARCHIVED" && (
                <Button variant="secondary" onClick={() => archive.mutate()}>
                  Archive
                </Button>
              )}
            </div>
            {adding && (
              <FormDialog
                title="Add question"
                fields={[
                  { name: "question", label: "Question" },
                  {
                    name: "responseType",
                    label: "Response type",
                    type: "select",
                    options: ["YES_NO", "PASS_FAIL", "TEXT", "NUMBER", "PHOTO"].map((value) => ({
                      value,
                      label: formatLabel(value),
                    })),
                  },
                  { name: "isRequired", label: "Required", type: "checkbox" },
                  { name: "isSafetyCritical", label: "Safety critical", type: "checkbox" },
                  { name: "minValue", label: "Minimum (numbers)", type: "number" },
                  { name: "maxValue", label: "Maximum (numbers)", type: "number" },
                ]}
                schema={itemSchema}
                defaultValues={{ responseType: "YES_NO", isRequired: true, isSafetyCritical: false }}
                pending={addItem.isPending}
                onClose={() => setAdding(false)}
                onSubmit={(values: object) => addItem.mutate(values)}
              />
            )}
          </div>
        )}
      </QueryState>
    </Modal>
  );
}

function ChecklistTemplatesPage() {
  const { data: user } = useCurrentUser();
  const [openId, setOpenId] = useState("");
  const [creating, setCreating] = useState(false);
  const canEdit = user?.role === "ADMIN" || user?.role === "MANAGER";
  const query = useQuery({
    queryKey: ["checklist-templates"],
    queryFn: () => api.get<Template[]>("/checklist-templates", { limit: 100 }),
  });
  const create = useApiMutation({
    mutationFn: (values: object) => api.post<Template>("/checklist-templates", values),
    invalidate: ["checklist-templates"],
    onSuccess: (template) => {
      setCreating(false);
      setOpenId(template.id);
    },
  });

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Quality"
        title="Inspection checklists"
        description="Versioned templates. Published versions never change."
        actions={canEdit && <Button onClick={() => setCreating(true)}>New template</Button>}
      />
      <Panel>
        <QueryState query={query}>
          <DataTable
            caption="Checklist templates"
            rows={query.data ?? []}
            empty="No templates yet."
            columns={[
              {
                header: "Template",
                cell: (t) => (
                  <button type="button" className="ui-link" onClick={() => setOpenId(t.id)}>
                    {t.name}
                  </button>
                ),
              },
              { header: "Code", cell: (t) => t.templateCode },
              { header: "Version", cell: (t) => t.version },
              { header: "Questions", cell: (t) => t._count?.items ?? 0 },
              { header: "Status", cell: (t) => <Badge value={t.status} /> },
            ]}
          />
        </QueryState>
      </Panel>
      {creating && (
        <FormDialog
          title="New template"
          fields={[
            { name: "templateCode", label: "Code" },
            { name: "name", label: "Name" },
            { name: "description", label: "Description", type: "textarea" },
          ]}
          schema={templateSchema}
          pending={create.isPending}
          onClose={() => setCreating(false)}
          onSubmit={(values: object) => create.mutate(values)}
        />
      )}
      {openId && (
        <TemplateEditor templateId={openId} canEdit={canEdit} onClose={() => setOpenId("")} />
      )}
    </div>
  );
}

export default ChecklistTemplatesPage;
