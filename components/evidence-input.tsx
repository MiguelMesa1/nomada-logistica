"use client";

import { evidenceError, evidenceMaxBytes, evidenceUploadTypes } from "@/lib/evidence-limits";

export function EvidenceInput({ replace = false }: { replace?: boolean } = {}) {
  return <label>{replace ? "Reemplazar evidencia" : "Evidencia opcional"} (PDF, PNG o JPG, máximo 5 MB)
    <input name="evidence" type="file" accept={evidenceUploadTypes} onChange={({ currentTarget }) => {
      const file = currentTarget.files?.[0];
      currentTarget.setCustomValidity(file && file.size > evidenceMaxBytes ? evidenceError : "");
      if (!currentTarget.validity.valid) currentTarget.reportValidity();
    }} />
  </label>;
}
