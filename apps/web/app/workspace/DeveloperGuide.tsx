import { useState } from "react";

export function DeveloperGuide() {
  const [shell, setShell] = useState("PowerShell");
  const [message, setMessage] = useState("");
  const url = window.location.origin + "/api/v1/workspace/payments";
  const example = shell === "PowerShell"
    ? `Invoke-RestMethod -Uri "${url}" -Headers @{ Authorization = "Bearer $env:FEEX_READ_KEY" }`
    : `curl --fail-with-body -H "Authorization: Bearer $FEEX_READ_KEY" "${url}"`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(example);
      setMessage("Request copied");
    } catch {
      setMessage("Select the command above and copy it manually.");
    }
  }
  return (
    <div className="panel developer-guide">
      <h3>Read payments</h3>
      <p>Save your read key in the FEEX_READ_KEY environment variable on your computer. Run this request in your terminal.</p>
      <label>
        Terminal
        <select value={shell} onChange={(event) => {
          setShell(event.target.value);
          setMessage("");
        }}>
          <option>PowerShell</option>
          <option>cURL</option>
        </select>
      </label>
      <pre><code>{example}</code></pre>
      <button type="button" onClick={copy}>Copy request</button>
      <p role="status">{message}</p>
      <details>
        <summary>Payments API reference</summary>
        <p><code>GET /api/v1/workspace/payments</code></p>
        <p>Send the key as a Bearer token in the Authorization header. A successful response is a JSON array of your payments, newest first.</p>
        <dl>
          <dt>id, created, status</dt>
          <dd>Payment ID, UTC timestamp and current payment status.</dd>
          <dt>requested</dt>
          <dd>Card top-up in USD cents. 1000 means $10.00.</dd>
          <dt>total, received</dt>
          <dd>Required and received USDC in millionths. 1000000 means 1 USDC.</dd>
          <dt>caseState, creditCheck</dt>
          <dd>When available, the review stage and latest credit verdict with its check time.</dd>
        </dl>
        <p>401 · Check whether the key expired or was revoked. 429 · Wait a minute before retrying.</p>
      </details>
    </div>
  );
}
