# Deploy the Feex sandbox for $0

Use a personal, non-commercial Vercel Hobby project, one Render Free web service, and a Neon Free database. Keep Firebase on Spark, Vibed in sandbox, and Solana on Devnet. Use the provider subdomains. In Render's Billing tab, leave the payment method unset and set the spend limit to $0 if the console offers that control. Skip paid add-ons, resources and trials. [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Render Free](https://render.com/docs/free) · [Neon plans](https://neon.com/docs/introduction/plans)

## 1. Neon Free

1. In the [Neon Console](https://console.neon.tech/), create a project named `feex-sandbox` in a Free organization. Pick a region close to the planned Render service. Keep scale-to-zero enabled and use the smallest compute settings available on the plan.
2. On the project dashboard, click **Connect**. Select the default branch, database and role. For this single API instance, select a **direct** connection. The project role needs to create tables during the first API startup.
3. Copy the URI. Remove the question mark and everything after it. Leave the username, password, host and database in place, including any percent-encoding. Feex configures verified TLS itself. Save the URI for Render's `FEEX_POSTGRES_URL`. [Neon connection guide](https://neon.com/docs/connect/connect-from-any-app)

## 2. Render Free

1. In the [Render Dashboard](https://dashboard.render.com/), choose **New → Blueprint**, connect GitHub and select the Feex repository and branch. Review the proposed resources before applying. The checked-in `render.yaml` specifies one **Free** Node web service with auto-deploy off, using the repository root.
2. Choose the intended Vercel project name under your personal Hobby account. Use its expected canonical URL, such as `https://feex-sandbox.vercel.app`, as `FEEX_PUBLIC_ORIGIN`. Once Vercel assigns the real URL, update Render if it differs.
3. Fill in the Blueprint environment variables below. Enter all values directly in Render. Use the same account label and Devnet recipient configuration as your local sandbox if you intend to keep using that provider account and wallet.

| Render variable | Value |
|---|---|
| `FEEX_PUBLIC_ORIGIN` | Canonical Vercel HTTPS origin without a trailing slash |
| `FEEX_POSTGRES_URL` | Neon URI from step 1 |
| `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY` | Firebase web project configuration |
| `VIBED_API_KEY`, `VIBED_SANDBOX_ACCOUNT` | Test key beginning with `vbd_test_` and stable account label |
| `VIBED_WEBHOOK_SECRET` | Signing secret for the sandbox callback |
| `DEVNET_TEST_RECIPIENT`, `DEVNET_RECIPIENT_OWNER` | Devnet USDC token account and its owning wallet address |

4. If Vibed lets you choose a signing secret, configure the same value in both places. If Vibed requires a running endpoint before issuing the real secret, you can start with a temporary random secret and a provisional frontend origin. This lets Render start with signature verification active. Replace the temporary value with the real signing secret and redeploy before sending any test callbacks or initiating payments.
5. Apply the Blueprint. Open the service and record its actual `https://…onrender.com` URL. Check `/api/v1/health/live` and `/api/v1/health/ready` at that origin. Give the service up to a minute to wake on its first request. [Render Blueprints](https://render.com/docs/infrastructure-as-code)

## 3. Vercel Hobby

1. In the [Vercel Dashboard](https://vercel.com/dashboard), choose **Add New → Project** in your personal Hobby account and import the Feex repository.
2. Set **Root Directory** to `apps/web`, **Framework Preset** to **Next.js**, and **Node.js Version** to **24.x**. Use `npm ci` for the install command and `npm run build` for the build command.
3. Add `FEEX_RENDER_ORIGIN` with the exact Render HTTPS origin and no trailing slash. Scope it to **Production**. The frontend only needs this setting.
4. Deploy. Copy the canonical `.vercel.app` production URL. If it differs from the value in Render's `FEEX_PUBLIC_ORIGIN`, update that setting and redeploy Render. Use the canonical URL for testing so write requests pass the API's origin check. [Vercel build settings](https://vercel.com/docs/builds/configure-a-build)

## 4. Verify the deployment

1. Run the read-only smoke checks from the repository root using your actual origins.

   ```powershell
   python tests/hosted_smoke.py https://your-project.vercel.app https://your-api.onrender.com
   ```

2. In the Vibed sandbox, configure the callback URL as the Render origin followed by `/api/v1/webhooks/vibed/sandbox`. Confirm the signing secret agrees with Render. Send a signed test event and check the delivery status. A successful test ping only verifies delivery. Payment reconciliation also requires the provider to return credit evidence linked to the specific payment.
3. Open `/workspace` on Vercel. Sign in with a dedicated Firebase test user, sign out, and verify the workspace requires authentication again. The hosted Neon database starts empty. Maintain separate test records and check the provider dashboard before creating cards or repeating payments.
4. Verify the Devnet flow with a funded test wallet, then reload the Wallet tab and confirm the receipt persists. The hosted database starts with its own receipt history.

## Enable Google sign-in on Firebase Spark

1. Open your existing Firebase project. Confirm the plan is **Spark**.
2. Under **Authentication → Sign-in method**, select **Add new provider → Google**. Enable it, select the project support email, and save. Keep Email/Password enabled for existing testers.
3. Under **Authentication → Settings → Authorized domains**, click **Add domain**. Enter the canonical Vercel hostname, such as `feex-sandbox.vercel.app`. Use the hostname alone.
4. Deploy the same commit to Vercel and Render. Firebase workspaces offer email signup and Google by default. An explicit `FEEX_GOOGLE_SIGN_IN=false` disables Google. For local testing, authorize `127.0.0.1` in Firebase as well.
5. Open the canonical Vercel `/workspace` in a regular browser and select **Continue with Google**. Sign out, then repeat with a second Google account in a separate browser profile. Verify that each account only sees its own wallet, receipts, renewals and payments. Use only Vibed sandbox and Devnet for test activity.

[Firebase Google sign-in setup](https://firebase.google.com/docs/auth/web/google-signin)

## Administrator access

Deploy the API first. Startup applies the additive SQL changes to the configured database. Deploy the frontend at the same revision and sign out and back in to populate the account scope and session identity. No extra storage service or background process is required.

1. In Firebase Authentication, open Users and confirm the intended administrator's verified email and UID. Use a separate account from a scoped reviewer.
2. In a trusted local Firebase Admin SDK environment authenticated for the correct project, use the [custom claims procedure](https://firebase.google.com/docs/auth/admin/custom-claims). Preserve existing claims. Never send credentials through chat or place an Admin SDK key in the frontend.

   ```js
   // auth is the authenticated Admin SDK Auth instance for the sandbox project.
   const user = await auth.getUser(uid)
   if (!user.emailVerified || user.customClaims?.feexReviewFor) throw Error("Check account")
   await auth.setCustomUserClaims(uid, { ...user.customClaims, feexAdmin: true })
   ```

3. Sign out, sign back in and open **Admin**. Confirm a separate ordinary user cannot see the tab or read the admin endpoint. Test suspension and restoration only with a disposable sandbox account. Restoration requires a fresh sign-in.
4. To remove access, repeat the claim update with `feexAdmin: false`. Existing Feex sessions cache claims for up to one hour. For immediate removal, revoke that user's Feex sessions as well.

Password recovery and verification use [Firebase Auth email actions](https://firebase.google.com/docs/reference/rest/auth). Check the project templates and quotas before testing with disposable users. Deletion revokes sessions and keys before contacting Firebase. An interrupted deletion can leave a locked row with `deleting=true`. Check Firebase and the database before completing cleanup or reopening access. Successful deletion clears workspace data, retains signature replay protection and leaves an empty blocked row until a login after 24 hours. Provider and blockchain records persist.

## Free plan operation

Render sleeps after 15 minutes without inbound traffic. Retries can wait until it wakes. Close signed-in tabs after testing and let Render and Neon sleep. Use **Manual Deploy** on Render after reviewing a new commit. Check usage dashboards for storage, compute, transfer and builds. Hosted webhook delivery and recovery in Neon need a live drill after setup. [Render free limits](https://render.com/docs/free) · [Neon Free limits](https://neon.com/docs/introduction/plans)
