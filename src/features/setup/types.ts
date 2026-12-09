/** A thing the member still has to do, as the menu shows it. Plain data so a client component can take it. */
export type SetupItem = {
  key: "authenticator" | "verification";
  label: string;
  href: string;
};
