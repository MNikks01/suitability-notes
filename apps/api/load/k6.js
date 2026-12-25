// k6 run -e BASE_URL=http://localhost:3000 -e API_KEY=sn_load_test_key apps/api/load/k6.js   (after load/seed.sql, on a scratch database)
// Raise RATE_LIMIT_PER_MINUTE and WRITE_RATE_LIMIT_PER_MINUTE on the API: every request comes from one address and one key.
// Advisors browse the queue, clients and notes and edit notes in review; new recommendations keep arriving.
import http from "k6/http";
import { check, sleep } from "k6";

// A 409 on an edit means another advisor saved first: a proper answer, not a failure.
http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }, 409));

const BASE = __ENV.BASE_URL || "http://localhost:3000";
const tagged = (name) => ({
  headers: { authorization: `Bearer ${__ENV.API_KEY}`, "content-type": "application/json" },
  tags: { name },
});

export const options = {
  scenarios: {
    advisors: {
      executor: "ramping-vus",
      exec: "advisor",
      stages: [
        { duration: "10s", target: 30 },
        { duration: "30s", target: 30 },
        { duration: "5s", target: 0 },
      ],
    },
    recommendations: { executor: "constant-arrival-rate", exec: "recommend", rate: 5, timeUnit: "1s", duration: "40s", preAllocatedVUs: 5 },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{name:queue}": ["p(95)<200"],
    "http_req_duration{name:note}": ["p(95)<200"],
    "http_req_duration{name:summary}": ["p(95)<200"],
    "http_req_duration{name:clients}": ["p(95)<200"],
    "http_req_duration{name:search}": ["p(95)<300"],
    "http_req_duration{name:edit}": ["p(95)<300"],
    "http_req_duration{name:open}": ["p(95)<300"],
    checks: ["rate>0.99"],
  },
};

const ok = (name) => ({ [`${name} 200`]: (r) => r.status === 200 });
const pick = (n) => 1 + Math.floor(Math.random() * n);

export function advisor() {
  check(http.get(`${BASE}/v1/summary`, tagged("summary")), ok("summary"));
  const status = ["review", "approved"][Math.floor(Math.random() * 2)];
  const list = http.get(`${BASE}/v1/notes?status=${status}&limit=25`, tagged("queue"));
  check(list, ok("queue"));
  const next = list.json("next");
  if (next) check(http.get(`${BASE}/v1/notes?status=${status}&limit=25&before=${next - pick(20000)}`, tagged("queue")), ok("queue"));
  check(http.get(`${BASE}/v1/notes/${pick(50000)}`, tagged("note")), ok("note"));
  check(http.get(`${BASE}/v1/clients?limit=50&offset=${Math.floor(Math.random() * 40) * 50}`, tagged("clients")), ok("clients"));
  check(http.get(`${BASE}/v1/clients?q=${pick(2000)}`, tagged("search")), ok("search"));
  // Edit a note in review: ids divisible by 5 are in review in the seed. Another advisor may save first: 409 is a proper answer.
  const id = 5 * pick(10000);
  const note = http.get(`${BASE}/v1/notes/${id}`, tagged("note"));
  if (note.json("status") === "review") {
    const base = note.json("versions").at(-1).version;
    const res = http.put(
      `${BASE}/v1/notes/${id}/text`,
      JSON.stringify({ text: `Edited under load ${Date.now()}`, baseVersion: base }),
      tagged("edit"),
    );
    check(res, { "edit 200 or 409": (r) => r.status === 200 || r.status === 409 });
  }
  sleep(0.2);
}

export function recommend() {
  const body = {
    clientId: pick(2000),
    recommendation: {
      kind: "trade",
      product: "Load fund",
      productRisk: "medium",
      amount: 25000,
      liquidity: "daily",
      rationale: "Load test.",
    },
  };
  check(http.post(`${BASE}/v1/notes`, JSON.stringify(body), tagged("open")), { "open 201": (r) => r.status === 201 });
}
