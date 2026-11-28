"use client";
// Body-part dropdown: the standard list plus custom names saved earlier.

import { useMemo } from "react";
import { BODY_PARTS } from "@/lib/constants";
import { canonicalBodyPart } from "@/lib/body-part";
import { CreatableCombobox } from "./CreatableCombobox";
import * as API from "./assessments-api";

export function BodyPartCombobox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const customQ = API.useCustomBodyParts();
  const options = useMemo(() => [...BODY_PARTS, ...(customQ.data || [])], [customQ.data]);
  return (
    <CreatableCombobox
      value={value} onChange={onChange} options={options} format={canonicalBodyPart}
      placeholder="Select body part…" emptyText="No body parts found"
    />
  );
}
