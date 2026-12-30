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
      !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) ||
      !/^fx_[a-f0-9]{64}$/.test(key)
    )
      throw Error("Invalid local SDK configuration");
  }
  payments = {
    list: async (): Promise<Summary[]> => {
      const r = await fetch(this.origin + "/api/v1/workspace/payments", {
        headers: { Authorization: "Bearer " + this.key },
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (!r.ok) throw Error("Feex " + r.status);
      return r.json();
    },
    get: async (id: string) =>
      (await this.payments.list()).find((p) => p.id === id),
  };
}
