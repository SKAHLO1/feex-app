export type Summary = {
  id: string;
  requested: number;
  total: number;
  received: number;
  status: string;
  caseState?: string;
  creditCheck?: { checkedAt: string; verdict: string };
  returnProposal?: { amountAtomic: number; proposedAt: string };
  demoClosure?: { amountAtomic: number; closedAt: string };
  created: string;
};
export class Feex {
  constructor(
    private key: string,
    private origin = "http://127.0.0.1:3000",
  ) {
    if (
      !/^(?:http:\/\/127\.0\.0\.1:\d+|https:\/\/[a-z0-9-]+\.vercel\.app)$/.test(origin) ||
      !/^fx_[a-f0-9]{64}$/.test(key)
    )
      throw Error("Expected a Feex read key and a loopback or Vercel origin");
  }
  payments = {
    list: async (): Promise<Summary[]> => {
      const r = await fetch(this.origin + "/api/v1/workspace/payments", {
        headers: { Authorization: "Bearer " + this.key },
        redirect: "error",
        signal: AbortSignal.timeout(90000),
      });
      if (!r.ok) throw Error("Feex " + r.status);
      if (!r.headers.get("content-type")?.includes("application/json"))
        throw Error("Feex is starting. Retry in a minute.");
      return r.json();
    },
    get: async (id: string) =>
      (await this.payments.list()).find((p) => p.id === id),
  };
}
