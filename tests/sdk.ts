import { Feex } from "../packages/sdk";
const list = await new Feex(
  process.env.FEEX_READ_KEY!,
  process.env.FEEX_URL,
).payments.list();
console.log(list.map(({ status, requested }) => ({ status, requested })));
