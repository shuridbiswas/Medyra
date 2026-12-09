/**
 * Look-alike hosts and addresses, used by the TypeScript tests and by `supabase/tests/registry.test.ts`
 * so that the application and the database are held to the same table. Every name is fictional
 * (`.example` and `.test` are reserved and never resolve).
 *
 * The registered host throughout is `keystone.example`.
 */
export const REGISTERED_HOST = "keystone.example";

/** Spellings that ARE the registered host (DNS ignores case). */
export const SAME_HOST: string[] = ["keystone.example", "KEYSTONE.EXAMPLE", "Keystone.Example"];

/** Spellings that must never match the registered host. */
export const LOOK_ALIKES: { input: string; why: string }[] = [
  { input: "keystone.example.evil.test", why: "registered host used as a prefix of another host" },
  { input: "notkeystone.example", why: "registered host used as a suffix of another label" },
  { input: "keystone.example.com", why: "extra label after the registered host" },
  { input: "keystone-example.test", why: "dot swapped for a hyphen" },
  { input: "mail.keystone.example", why: "subdomain: each host is listed on its own" },
  { input: "a.b.keystone.example", why: "deeper subdomain" },
  { input: "keystone.example.", why: "trailing dot" },
  { input: "keystone.example..", why: "two trailing dots" },
  { input: ".keystone.example", why: "leading dot" },
  { input: "*.keystone.example", why: "wildcard" },
  { input: "keystone.example:443", why: "port" },
  { input: "keystone.example/path", why: "path" },
  { input: "keystone.example?x=1", why: "query" },
  { input: "https://keystone.example", why: "scheme" },
  { input: "user@keystone.example", why: "an address is not a host" },
  { input: "keystone.example@evil.test", why: "registered host used as the local part" },
  { input: " keystone.example", why: "leading space" },
  { input: "keystone.example ", why: "trailing space" },
  { input: "keystone.example\n", why: "trailing newline" },
  { input: "keystone.exam\u0000ple", why: "NUL byte inside the name" },
  { input: "keystone​.example", why: "zero-width space" },
  { input: "keyst0ne.example", why: "digit zero for the letter o" },
  { input: "keystane.example", why: "one letter changed" },
  { input: "keystone.exampel", why: "transposed letters in the final label" },
  { input: "keystonne.example", why: "doubled letter" },
  { input: "kеystone.example", why: "Cyrillic e (U+0435)" },
  { input: "keystоne.example", why: "Cyrillic o (U+043E)" },
  { input: "keystone.exаmple", why: "Cyrillic a (U+0430) in the final label" },
  { input: "Keystone.example", why: "Kelvin sign (U+212A), which lower-cases to ASCII k" },
  { input: "keystöne.example", why: "o with a diaeresis" },
  { input: "keystone。example", why: "ideographic full stop instead of a dot" },
  { input: "keystone．example", why: "fullwidth full stop instead of a dot" },
  { input: "ｋeystone.example", why: "fullwidth k" },
  { input: "keyſtone.example", why: "long s (U+017F)" },
  { input: "xn--keystne-9ya.example", why: "an xn-- host: well formed, but not the registered host" },
  { input: "192.0.2.1", why: "IP address" },
  { input: "keystone", why: "no dot" },
  { input: "", why: "empty" },
];

/** Addresses that ARE at the registered host. */
export const SAME_HOST_ADDRESSES: string[] = ["student@keystone.example", "student@KEYSTONE.EXAMPLE", "Student.Name+tag@Keystone.Example"];

/** Addresses that must never count as being at the registered host. */
export const LOOK_ALIKE_ADDRESSES: { input: string; why: string }[] = [
  { input: "student@keystone.example.", why: "trailing dot on the host" },
  { input: "student@mail.keystone.example", why: "subdomain" },
  { input: "student@evil.test", why: "another host" },
  { input: "student@keystone.example@evil.test", why: "two @ signs" },
  { input: "student@evil.test@keystone.example", why: "two @ signs, registered host last" },
  { input: '"student@keystone.example"@evil.test', why: "quoted local part that looks like an address" },
  { input: "student%keystone.example@evil.test", why: "percent routing" },
  { input: "student@keystone.example\n", why: "trailing newline" },
  { input: "student@keystone.example\u0000", why: "trailing NUL" },
  { input: "stu dent@keystone.example", why: "space in the local part" },
  { input: "@keystone.example", why: "empty local part" },
  { input: "student@", why: "empty host" },
  { input: "student", why: "no host" },
  { input: "student@kеystone.example", why: "Cyrillic e in the host" },
  { input: "student@Keystone.example", why: "Kelvin sign in the host" },
  { input: `${"a".repeat(65)}@keystone.example`, why: "local part longer than 64" },
];
