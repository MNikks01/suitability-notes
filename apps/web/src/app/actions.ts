"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { apiPost, apiPut, Id } from "@/lib/api";
import { clientBody, recommendationBody } from "@/lib/format";

export type FormState = { error: string | null; done?: string };

const field = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
};
const fail = (error: string): FormState => ({ error });
const refresh = () => revalidatePath("/", "layout");
const Created = z.object({ id: Id });

export async function saveClient(_prev: FormState, form: FormData): Promise<FormState> {
  const id = field(form, "id");
  const body = clientBody((n) => field(form, n));
  const res = id ? await apiPut(`/v1/clients/${Id.parse(id)}`, body) : await apiPost("/v1/clients", body);
  if (!res.ok) return fail(res.error);
  refresh();
  if (id) return { error: null, done: "Saved. Notes already opened keep the profile they started with" };
  redirect(`/clients/${Created.parse(res.data).id}`);
}

export async function openNote(_prev: FormState, form: FormData): Promise<FormState> {
  const res = await apiPost("/v1/notes", {
    clientId: Id.parse(field(form, "clientId")),
    recommendation: recommendationBody((n) => field(form, n)),
  });
  if (!res.ok) return fail(res.error);
  refresh();
  redirect(`/notes/${Created.parse(res.data).id}`);
}

export async function saveText(_prev: FormState, form: FormData): Promise<FormState> {
  const res = await apiPut(`/v1/notes/${Id.parse(field(form, "id"))}/text`, {
    text: field(form, "text"),
    baseVersion: Number(field(form, "baseVersion")),
  });
  if (!res.ok) return fail(res.error);
  refresh();
  return { error: null, done: "Saved as a new version" };
}

export async function redraft(form: FormData): Promise<void> {
  await apiPost(`/v1/notes/${Id.parse(field(form, "id"))}/redraft`, {});
  refresh();
}

export async function approve(_prev: FormState, form: FormData): Promise<FormState> {
  const acknowledged = form.getAll("acknowledged").filter((v): v is string => typeof v === "string");
  const res = await apiPost(`/v1/notes/${Id.parse(field(form, "id"))}/approve`, { approver: field(form, "approver"), acknowledged });
  if (!res.ok) return fail(res.error);
  refresh();
  return { error: null, done: "Approved" };
}
