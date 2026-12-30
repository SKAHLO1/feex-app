"use client";
import { useState } from "react";
export default function Home() {
  const [full, setFull] = useState(false);
  return (
    <>
      <div className="sky">
        <header className="bar">
          <a className="" href="/">
            <strong>
              <svg aria-hidden="true" viewBox="0 0 32 32">
                <path
                  fill="currentColor"
                  stroke="none"
                  d="M8 2h24l-4 7H4zm-4 11h21l-4 7H0zm0 11h10l-4 7H0z"
                />
              </svg>
              Feex
            </strong>
          </a>
          <div>
            <a className="" href="/workspace">
              Payments
            </a>
            <a className="" href="/workspace">
              Virtual card
            </a>
            <a className="" href="/workspace#Cases">
              Recovery
            </a>
            <a className="" href="#how">
              How it works
            </a>
          </div>
          <a className="cta" href="/workspace">
            Open Feex{" "}
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M3 12h17l-6-6m6 6-6 6" />
            </svg>
          </a>
        </header>
        <div className="intro">
          <span className="preview-label">Vibed sandbox · Solana Devnet</span>
          <h1>
            Track every dollar
            <br />
            from <i>wallet to card.</i>
          </h1>
          <p>
            Verify transfers on Solana Devnet, manage your sandbox card and
            track funding issues in one place.
          </p>
          <div>
            <a className="cta" href="/check">
              Check a transfer{" "}
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M3 12h17l-6-6m6 6-6 6" />
              </svg>
            </a>
            <a className="more" href="/demo.html#B">
              See an example{" "}
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </a>
          </div>
        </div>
        <div className="ticket">
          <header>
            <div>
              <small>Payment Passport example</small>
              <h2 id="value">{full ? "154.50" : "102.50"} USDC</h2>
            </div>
            <div className="mini">
              <strong>
                <svg aria-hidden="true" viewBox="0 0 32 32">
                  <path
                    fill="currentColor"
                    stroke="none"
                    d="M8 2h24l-4 7H4zm-4 11h21l-4 7H0zm0 11h10l-4 7H0z"
                  />
                </svg>
                Feex
              </strong>
              <b>•••• 4826</b>
            </div>
          </header>
          <div className="track" aria-live="polite">
            {[
              "Wallet confirmed",
              "USDC received",
              full ? "Amount matched" : "0.50 USDC short",
              full ? "Card funded" : "Card on hold",
            ].map((label, j) => (
              <div
                key={j}
                className={full || j < 2 ? "ok" : j === 2 ? "hold" : "wait"}
              >
                <em aria-hidden="true">
                  {full || j < 2 ? "✓" : j === 2 ? "!" : "…"}
                </em>
                {label}
              </div>
            ))}
          </div>
          <div className="bottom">
            <div className="switch">
              <button onClick={() => setFull(false)} aria-pressed={!full}>
                Short payment
              </button>
              <button onClick={() => setFull(true)} aria-pressed={full}>
                Successful
              </button>
            </div>
            <a className="more" href={full ? "/demo.html#T" : "/demo.html#B"}>
              Review example{" "}
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M3 12h17l-6-6m6 6-6 6" />
              </svg>
            </a>
          </div>
        </div>
      </div>
      <div className="learn" id="how">
        <h2>How Feex works</h2>
        <div>
          <details open>
            <summary>Where did my transfer go?</summary>
            <p>
              Use your transaction signature to look up a finalized transfer on
              Solana Devnet. Card funding is a separate step.
            </p>
            <a className="more" href="/check">
              Look up a transfer{" "}
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M3 12h17l-6-6m6 6-6 6" />
              </svg>
            </a>
          </details>
          <details>
            <summary>What if my payment is short?</summary>
            <p>
              Check the amount received against the requested amount before
              sending more. The recovery case shows what is on hold and whether
              a refund was issued.
            </p>
            <a className="more" href="/workspace#Cases">
              View your cases{" "}
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M3 12h17l-6-6m6 6-6 6" />
              </svg>
            </a>
          </details>
          <details>
            <summary>Can I try a card top-up?</summary>
            <p>
              Use the demo to calculate a top-up and see its effect on your
              balance. Demo payments stay in this browser and move no money.
            </p>
            <a className="more" href="/workspace">
              Open virtual card{" "}
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M3 12h17l-6-6m6 6-6 6" />
              </svg>
            </a>
          </details>
        </div>
      </div>
      <div className="coins">
        <div>
          <h2>
            Plan your next
            <br />
            <i>card top-up.</i>
          </h2>
          <a className="cta" href="/workspace">
            Calculate a top-up{" "}
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M3 12h17l-6-6m6 6-6 6" />
            </svg>
          </a>
        </div>
      </div>
      <footer>
        <strong>
          <svg aria-hidden="true" viewBox="0 0 32 32">
            <path
              fill="currentColor"
              stroke="none"
              d="M8 2h24l-4 7H4zm-4 11h21l-4 7H0zm0 11h10l-4 7H0z"
            />
          </svg>
          Feex
        </strong>
        <span>© 2026 Feex</span>
        <a className="" href="/workspace#Renewals">
          Subscriptions
        </a>
        <a className="" href="/check">
          Devnet lookup
        </a>
      </footer>
    </>
  );
}
