import { cert, applicationDefault, getApps, initializeApp, type App } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";

function app(): App | null {
  if (getApps().length) return getApps()[0];
  const credentialsJson = process.env.FIREBASE_CREDENTIALS_JSON;
  const credentialsPath = process.env.FIREBASE_CRED_PATH;
  try {
    if (credentialsJson) {
      return initializeApp({ credential: cert(JSON.parse(credentialsJson)) });
    }
    if (credentialsPath) {
      return initializeApp({ credential: cert(credentialsPath) });
    }
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      return initializeApp({ credential: applicationDefault() });
    }
    return null;
  } catch (error) {
    console.error("Firebase initialization failed", error);
    return null;
  }
}

export async function sendPushNotification(tokens: string[], title: string, body: string, data: Record<string, string> = {}): Promise<{ success: number; failedTokens: string[] }> {
  if (!tokens.length) return { success: 0, failedTokens: [] };
  if (!app()) throw new Error("Firebase is not configured.");

  const response = await getMessaging().sendEachForMulticast({
    tokens,
    notification: { title, body },
    data,
  });
  const failedTokens: string[] = [];
  response.responses.forEach((result, index) => {
    if (!result.success) failedTokens.push(tokens[index]);
  });
  return { success: response.successCount, failedTokens };
}
