import { z } from "zod";

import type { Field } from "../../components/ui/FormDialog";
import { optionalDecimal, required } from "../../lib/form-schemas";
import { formatLabel } from "../../lib/format";

const RESPONSE_TYPES = ["YES_NO", "PASS_FAIL", "TEXT", "NUMBER", "PHOTO"] as const;

export const itemSchema = z
  .object({
    question: required("Question", 3),
    responseType: z.enum(RESPONSE_TYPES),
    isRequired: z.boolean(),
    isSafetyCritical: z.boolean(),
    // Either limit may be left empty.
    minValue: optionalDecimal,
    maxValue: optionalDecimal,
  })
  .superRefine((item, context) => {
    if (
      item.responseType === "NUMBER" &&
      item.minValue !== null &&
      item.maxValue !== null &&
      item.minValue > item.maxValue
    ) {
      context.addIssue({
        code: "custom",
        path: ["maxValue"],
        message: "Maximum cannot be less than minimum",
      });
    }
  })
  // The API accepts limits only for number questions.
  .transform((item) =>
    item.responseType === "NUMBER" ? item : { ...item, minValue: null, maxValue: null }
  );

const isNumber = (values: { responseType?: string }) => values.responseType === "NUMBER";

export const itemFields: Field[] = [
  { name: "question", label: "Question" },
  {
    name: "responseType",
    label: "Response type",
    type: "select",
    options: RESPONSE_TYPES.map((value) => ({ value, label: formatLabel(value) })),
  },
  // Text inputs, so that invalid entries can be reported.
  { name: "minValue", label: "Minimum", hint: "Optional", half: true, visibleWhen: isNumber },
  { name: "maxValue", label: "Maximum", hint: "Optional", half: true, visibleWhen: isNumber },
  { name: "isRequired", label: "Required", type: "checkbox" },
  { name: "isSafetyCritical", label: "Safety critical", type: "checkbox" },
];
