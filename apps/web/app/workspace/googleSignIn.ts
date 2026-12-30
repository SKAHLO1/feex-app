import { getApps, initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  signInWithPopup,
  signOut,
} from "firebase/auth";

export type GoogleSignInConfig = {
  apiKey: string;
  projectId: string;
  authDomain: string;
};

export async function googleSignIn(config: GoogleSignInConfig) {
  const name = "feex-google-" + config.projectId;
  const app = getApps().find((candidate) => candidate.name === name);
  const auth = app
    ? getAuth(app)
    : initializeAuth(initializeApp(config, name), {
        persistence: inMemoryPersistence,
        popupRedirectResolver: browserPopupRedirectResolver,
      });
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    const result = await signInWithPopup(auth, provider);
    return await result.user.getIdToken();
  } catch (error) {
    const code = (error as { code?: string })?.code;
    switch (code) {
      case "auth/popup-closed-by-user":
      case "auth/cancelled-popup-request":
        throw Error("Google sign-in was cancelled.");
      case "auth/popup-blocked":
        throw Error("Allow pop-ups for Feex and try Google sign-in again.");
      case "auth/unauthorized-domain":
      case "auth/operation-not-allowed":
        throw Error("Google sign-in is unavailable for this Feex address.");
      case "auth/account-exists-with-different-credential":
        throw Error("This email already has a Feex account. Sign in with your existing method.");
      default:
        throw Error("Google sign-in did not finish. Try again.");
    }
  } finally {
    if (auth.currentUser) await signOut(auth);
  }
}
