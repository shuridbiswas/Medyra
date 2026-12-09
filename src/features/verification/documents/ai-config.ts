/**
 * Whether the optional AI document check may run, and whose documents it may read. There is no
 * consent step or privacy assessment yet, so it is for test documents only: it is off on the live
 * site, and a file is sent only when its owner's username is listed in DOCUMENT_AI_TEST_USERNAMES.
 * Everything is off unless configured. Server-only values: none of them is NEXT_PUBLIC_.
 */
export type DocumentAiEnv = {
  appEnv?: string;
  apiKey?: string;
  writerKey?: string;
  testUsernames?: string;
};

export const documentAiEnv = (): DocumentAiEnv => ({
  appEnv: process.env.NEXT_PUBLIC_APP_ENV,
  apiKey: process.env.DOCUMENT_AI_API_KEY,
  writerKey: process.env.VERIFICATION_WRITER_KEY,
  testUsernames: process.env.DOCUMENT_AI_TEST_USERNAMES,
});

const testNames = (env: DocumentAiEnv) =>
  (env.testUsernames ?? "").split(",").map((n) => n.trim().toLowerCase()).filter(Boolean);

export function documentAiState(env: DocumentAiEnv = documentAiEnv()): { ready: true } | { ready: false; reason: string } {
  const off = (reason: string) => ({ ready: false as const, reason });
  if (env.appEnv === "production") return off("The AI check is switched off on the live site: there is no consent step or privacy assessment yet.");
  if (!env.apiKey) return off("The AI check is off: DOCUMENT_AI_API_KEY is not set.");
  if ((env.writerKey?.length ?? 0) < 32) return off("The AI check is off: VERIFICATION_WRITER_KEY is not set, so a result could not be saved.");
  if (testNames(env).length === 0) return off("The AI check is off: no test members are listed in DOCUMENT_AI_TEST_USERNAMES.");
  return { ready: true };
}

export const isTestMember = (username: string | null | undefined, env: DocumentAiEnv = documentAiEnv()) =>
  Boolean(username) && testNames(env).includes(String(username).toLowerCase());
