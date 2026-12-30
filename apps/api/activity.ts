// Render can sleep. Keep pending work in PostgreSQL and resume on real traffic.
let activeUntil = Date.now() + 60000;
export function noteActivity() {
  activeUntil = Date.now() + 60000;
}
export function canPoll() {
  return process.env.FEEX_HOSTED !== "true" || Date.now() < activeUntil;
}
