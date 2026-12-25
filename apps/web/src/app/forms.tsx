"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import { EXPERIENCE, LIQUIDITY, LIQUIDITY_NEEDS, OBJECTIVES, PRODUCT_RISK, RISK_TOLERANCE, type Client, type Flag } from "@/lib/api";
import { box, button, input, quiet } from "@/lib/styles";
import { approve, openNote, saveClient, saveText, type FormState } from "./actions";

const initial: FormState = { error: null };
const wide = `${input} w-full`;
const Field = ({ name, children }: { name: string; children: ReactNode }) => (
  <label className="flex min-w-0 flex-col gap-1 text-sm">
    {name}
    {children}
  </label>
);
const Submit = ({
  pending,
  state,
  look = button,
  children,
}: {
  pending: boolean;
  state: FormState;
  look?: string;
  children: ReactNode;
}) => (
  <div className="flex flex-wrap items-center gap-3">
    <button disabled={pending} className={look}>
      {pending ? "Working…" : children}
    </button>
    <p role="status" className="min-w-0 text-sm break-words">
      {state.done ? <span className="text-emerald-700 dark:text-emerald-400">{state.done}. </span> : null}
      {state.error ? <span className="text-red-700 dark:text-red-400">{state.error}</span> : null}
    </p>
  </div>
);
// React resets a form once its action returns, so what was typed is kept here in case the action was refused.
const useText = (first = "") => {
  const [value, set] = useState(first);
  return { value, onChange: (e: { target: { value: string } }) => set(e.target.value) };
};

/** Reloads the server-rendered page on an interval, so a finished draft shows up by itself. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

const Select = ({ name, options, value }: { name: string; options: readonly string[]; value?: string | undefined }) => (
  <select name={name} className={input} defaultValue={value ?? options[0]}>
    {options.map((o) => (
      <option key={o} value={o}>
        {o}
      </option>
    ))}
  </select>
);

/** Adds a client, or edits one when client is given. */
export function ClientForm({ client }: { client?: Client }) {
  const [state, action, pending] = useActionState(saveClient, initial);
  const n = (v: number | undefined) => (v === undefined ? "" : String(v));
  const t = {
    label: useText(client?.label),
    age: useText(n(client?.age)),
    annualIncome: useText(n(client?.annualIncome)),
    netWorth: useText(n(client?.netWorth)),
    liquidNetWorth: useText(n(client?.liquidNetWorth)),
    timeHorizonYears: useText(n(client?.timeHorizonYears)),
  };
  return (
    <form action={action} className={`${box} grid gap-3 sm:grid-cols-3`}>
      {client ? <input type="hidden" name="id" value={client.id} /> : null}
      <div className="sm:col-span-3">
        <Field name="Client (your own reference, not a legal name)">
          <input name="label" required maxLength={120} className={wide} placeholder="Hale household" {...t.label} />
        </Field>
      </div>
      <Field name="Age">
        <input name="age" inputMode="numeric" required className={wide} {...t.age} />
      </Field>
      <Field name="Annual income ($)">
        <input name="annualIncome" inputMode="decimal" required className={wide} {...t.annualIncome} />
      </Field>
      <Field name="Net worth ($)">
        <input name="netWorth" inputMode="decimal" required className={wide} {...t.netWorth} />
      </Field>
      <Field name="Liquid net worth ($)">
        <input name="liquidNetWorth" inputMode="decimal" required className={wide} {...t.liquidNetWorth} />
      </Field>
      <Field name="Time horizon (years)">
        <input name="timeHorizonYears" inputMode="numeric" required className={wide} {...t.timeHorizonYears} />
      </Field>
      <Field name="Risk tolerance">
        <Select name="riskTolerance" options={RISK_TOLERANCE} value={client?.riskTolerance ?? "moderate"} />
      </Field>
      <Field name="Objective">
        <Select name="objective" options={OBJECTIVES} value={client?.objective ?? "growth"} />
      </Field>
      <Field name="Liquidity needs">
        <Select name="liquidityNeeds" options={LIQUIDITY_NEEDS} value={client?.liquidityNeeds} />
      </Field>
      <Field name="Investment experience">
        <Select name="experience" options={EXPERIENCE} value={client?.experience ?? "good"} />
      </Field>
      <div className="sm:col-span-3">
        <Submit pending={pending} state={state}>
          {client ? "Save profile" : "Add client"}
        </Submit>
      </div>
    </form>
  );
}

export function RecommendationForm({ clientId }: { clientId: number }) {
  const [state, action, pending] = useActionState(openNote, initial);
  const [kind, setKind] = useState("trade");
  const [liquidity, setLiquidity] = useState("daily");
  const rationale = useText();
  return (
    <form action={action} className={`${box} grid gap-3 sm:grid-cols-3`}>
      <input type="hidden" name="clientId" value={clientId} />
      <Field name="Recommendation">
        <select name="kind" className={input} value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="trade">Buy a product</option>
          <option value="rollover">Roll over a 401(k) to an IRA</option>
        </select>
      </Field>
      <Field name="Amount ($)">
        <input name="amount" inputMode="decimal" required className={wide} />
      </Field>
      {kind === "trade" ? (
        <>
          <Field name="Product">
            <input name="product" required maxLength={120} className={wide} />
          </Field>
          <Field name="Product risk">
            <Select name="productRisk" options={PRODUCT_RISK} value="medium" />
          </Field>
          <Field name="Liquidity">
            <select name="liquidity" className={input} value={liquidity} onChange={(e) => setLiquidity(e.target.value)}>
              {LIQUIDITY.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </Field>
          {liquidity === "locked" ? (
            <Field name="Locked for (years)">
              <input name="lockupYears" inputMode="numeric" required className={wide} />
            </Field>
          ) : (
            <span />
          )}
          <label className="flex items-center gap-2 text-sm sm:col-span-3">
            <input type="checkbox" name="complex" /> Complex product (options, leverage, structured or private)
          </label>
        </>
      ) : (
        <>
          <Field name="From plan">
            <input name="fromPlan" required maxLength={120} className={wide} placeholder="Contoso 401(k)" />
          </Field>
          <Field name="Plan cost (% a year)">
            <input name="planCostPct" inputMode="decimal" required className={wide} />
          </Field>
          <Field name="IRA cost (% a year)">
            <input name="iraCostPct" inputMode="decimal" required className={wide} />
          </Field>
        </>
      )}
      <div className="sm:col-span-3">
        <Field name="Why it is in the client's interest">
          <textarea name="rationale" rows={3} maxLength={2000} className={wide} {...rationale} />
        </Field>
      </div>
      <div className="sm:col-span-3">
        <Submit pending={pending} state={state}>
          Check and draft the note
        </Submit>
      </div>
    </form>
  );
}

export function TextForm({ id, text, baseVersion }: { id: number; text: string; baseVersion: number }) {
  const [state, action, pending] = useActionState(saveText, initial);
  const value = useText(text);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="baseVersion" value={baseVersion} />
      <label className="sr-only" htmlFor="note-text">
        Note text
      </label>
      <textarea id="note-text" name="text" rows={22} maxLength={20_000} className={`${wide} font-mono text-xs leading-5`} {...value} />
      <Submit pending={pending} state={state} look={quiet}>
        Save as version {baseVersion + 1}
      </Submit>
    </form>
  );
}

export function ApproveForm({ id, warnings }: { id: number; warnings: Flag[] }) {
  const [state, action, pending] = useActionState(approve, initial);
  const approver = useText();
  return (
    <form action={action} className={box}>
      <input type="hidden" name="id" value={id} />
      {warnings.length ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">I have read each warning, and the note explains it</legend>
          {warnings.map((w) => (
            <label key={w.code} className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="acknowledged" value={w.code} className="mt-1" />
              <span>{w.message}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <Field name="Approved by">
        <input name="approver" required maxLength={80} className={wide} {...approver} />
      </Field>
      <Submit pending={pending} state={state}>
        Approve this version
      </Submit>
    </form>
  );
}
