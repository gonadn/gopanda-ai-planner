import type { ProjectFields, Standard } from "../api/types";
import type { StringKey } from "../i18n/strings";

export interface NewProjectInput {
  title: string;
  description: string;
  postcode: string;
  budgetFrom: string;
  budgetTo: string;
  desiredStart: string;
  standard: Standard;
}

const digits = (s: string) => s.replace(/[\s .]/g, "");

/** Validates the new-project form; returns the API fields or the field errors (string keys). */
export function validateNewProject(input: NewProjectInput): { ok: true; fields: ProjectFields } | { ok: false; errors: Partial<Record<keyof NewProjectInput, StringKey>> } {
  const errors: Partial<Record<keyof NewProjectInput, StringKey>> = {};
  const title = input.title.trim();
  if (!title) errors.title = "new.titleRequired";
  const postcode = input.postcode.trim();
  if (postcode && !/^\d{4}$/.test(postcode)) errors.postcode = "new.postcodeInvalid";
  const parseNok = (s: string) => (digits(s) ? Number(digits(s)) : null);
  const from = parseNok(input.budgetFrom);
  const to = parseNok(input.budgetTo);
  if ((from !== null && !Number.isFinite(from)) || (to !== null && !Number.isFinite(to)) || (from !== null && to !== null && from > to)) errors.budgetTo = "new.budgetInvalid";
  const start = input.desiredStart.trim();
  if (start && (!/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start)))) errors.desiredStart = "new.dateInvalid";
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    fields: {
      title,
      description: input.description.trim() || null,
      postcode: postcode || null,
      budgetFromNok: from,
      budgetToNok: to,
      desiredStart: start || null,
      standard: input.standard,
    },
  };
}
