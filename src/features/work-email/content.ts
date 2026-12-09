import type { Lang } from "@/features/student-verification/content";

/**
 * Wording for the work-email step, English and French. Every line says what the step proves (a person can
 * read mail at an address an organization uses) and what it does not (employment, a job, a title). Nothing
 * here calls the result verified, trusted, a badge or proof of where someone works.
 */
type Pair = { en: string; fr: string };
export const pick = (p: Pair, lang: Lang) => p[lang];

export const t = {
  title: { en: "Confirm a work email", fr: "Confirmer un courriel de travail" },
  intro: {
    en: "If you have an email address from your organization, separate from the personal address you signed up with, you can confirm you control it. We send a code to that address and you type it here.",
    fr: "Si vous avez une adresse courriel de votre organisation, distincte de l'adresse personnelle avec laquelle vous vous êtes inscrit, vous pouvez confirmer que vous la contrôlez. Nous envoyons un code à cette adresse et vous le saisissez ici.",
  },
  proves: {
    en: "This shows you can read mail at that address. It does not verify that you work there, your job or your title. People who have left, contractors and others can still have a mailbox. Your address is not shown to anyone, and we do not store it.",
    fr: "Cela montre que vous pouvez lire le courrier de cette adresse. Cela ne vérifie pas que vous y travaillez, ni votre poste ou votre titre. Des personnes parties, des contractuels et d'autres peuvent encore avoir une boîte courriel. Votre adresse n'est montrée à personne et nous ne la conservons pas.",
  },
  yourConfirmed: { en: "Your confirmed work emails", fr: "Vos courriels de travail confirmés" },
  none: { en: "You have not confirmed a work email.", fr: "Vous n'avez pas confirmé de courriel de travail." },
  statusCurrent: { en: "Confirmed", fr: "Confirmé" },
  statusExpired: { en: "Expired", fr: "Expiré" },
  statusStale: { en: "Needs a new check", fr: "À revérifier" },
  statusRemoved: { en: "Removed", fr: "Retiré" },
  staleHelp: {
    en: "We no longer list this email domain as confirmed for the organization. Confirm again once it is.",
    fr: "Nous ne listons plus ce domaine courriel comme confirmé pour l'organisation. Confirmez de nouveau lorsqu'il le sera.",
  },
  confirmedOn: { en: "Confirmed", fr: "Confirmé le" },
  until: { en: "Valid until", fr: "Valide jusqu'au" },
  domain: { en: "Email domain", fr: "Domaine courriel" },
  scopeNetwork: {
    en: "This domain is shared across a network. It names the network, not a hospital or site.",
    fr: "Ce domaine est partagé dans un réseau. Il désigne le réseau, pas un hôpital ou un site.",
  },
  scopeOrganization: { en: "Organization", fr: "Organisation" },
  remove: { en: "Remove", fr: "Retirer" },
  removeConfirm: { en: "Remove this confirmation?", fr: "Retirer cette confirmation?" },
  renew: { en: "Confirm again", fr: "Confirmer de nouveau" },
  startTitle: { en: "Send a code", fr: "Envoyer un code" },
  organizationLabel: { en: "Organization", fr: "Organisation" },
  organizationPlaceholder: { en: "Choose your organization", fr: "Choisissez votre organisation" },
  emailLabel: { en: "Your work email address", fr: "Votre adresse courriel de travail" },
  emailHelp: {
    en: "Use the address your organization gave you, not a personal one such as Gmail or Yahoo. Shared mailboxes (hr@, info@) and addresses with a + do not work.",
    fr: "Utilisez l'adresse que votre organisation vous a donnée, pas une adresse personnelle comme Gmail ou Yahoo. Les boîtes partagées (rh@, info@) et les adresses avec un + ne fonctionnent pas.",
  },
  send: { en: "Send the code", fr: "Envoyer le code" },
  codeTitle: { en: "Enter the code", fr: "Saisissez le code" },
  codeLabel: { en: "8-digit code", fr: "Code à 8 chiffres" },
  codeHelp: {
    en: "It works for 15 minutes and once. Check your junk folder if it does not arrive.",
    fr: "Il est valide 15 minutes et une seule fois. Vérifiez vos courriels indésirables s'il n'arrive pas.",
  },
  confirm: { en: "Confirm the code", fr: "Confirmer le code" },
  noOrganizations: {
    en: "No organization is set up for work-email confirmation yet. Organizations are added after a person checks an official source for their email domain.",
    fr: "Aucune organisation n'est encore prête pour la confirmation par courriel de travail. Les organisations sont ajoutées après qu'une personne a vérifié une source officielle pour leur domaine courriel.",
  },
  notListed: { en: "My organization is not listed", fr: "Mon organisation n'est pas listée" },
  next: {
    en: "Confirming an email does not create a job or role badge. Verifying employment or a role is a separate step that is not available yet.",
    fr: "Confirmer un courriel ne crée pas de badge d'emploi ou de rôle. La vérification d'un emploi ou d'un rôle est une étape distincte qui n'est pas encore offerte.",
  },
  back: { en: "Back to verification", fr: "Retour à la vérification" },
  unavailable: {
    en: "This step is not available right now.",
    fr: "Cette étape n'est pas disponible pour le moment.",
  },
} satisfies Record<string, Pair>;

export const text = (p: Pair, lang: Lang) => pick(p, lang);

/** Messages for each refusal token the database or the app raises. */
export const REFUSAL: Record<string, Pair> = {
  malformed: { en: "That does not look like a valid email address.", fr: "Cette adresse courriel ne semble pas valide." },
  consumer: {
    en: "That is a personal email provider. Use the address your organization gave you.",
    fr: "C'est un fournisseur de courriel personnel. Utilisez l'adresse que votre organisation vous a donnée.",
  },
  plus: {
    en: "Please use your plain work address, without a + part.",
    fr: "Veuillez utiliser votre adresse de travail simple, sans partie avec +.",
  },
  role: {
    en: "That looks like a shared mailbox. Use an address that belongs to you alone.",
    fr: "Cela ressemble à une boîte partagée. Utilisez une adresse qui n'appartient qu'à vous.",
  },
  no_domain: {
    en: "We cannot use that address for this organization. Its email domain is not confirmed with us yet, or it does not match. You can tell us your organization is missing.",
    fr: "Nous ne pouvons pas utiliser cette adresse pour cette organisation. Son domaine courriel n'est pas encore confirmé chez nous, ou il ne correspond pas. Vous pouvez nous dire que votre organisation est absente.",
  },
  cooldown: { en: "Please wait a minute before asking for another code.", fr: "Veuillez patienter une minute avant de demander un autre code." },
  too_many: { en: "Too many codes requested. Please try again later.", fr: "Trop de codes demandés. Réessayez plus tard." },
  unavailable: {
    en: "That address cannot be used for this account.",
    fr: "Cette adresse ne peut pas être utilisée pour ce compte.",
  },
  already: {
    en: "You already have a current confirmation for this organization. You can renew it in its last 30 days.",
    fr: "Vous avez déjà une confirmation à jour pour cette organisation. Vous pouvez la renouveler pendant ses 30 derniers jours.",
  },
  invalid: { en: "There is no code waiting. Ask for a new one.", fr: "Aucun code en attente. Demandez-en un nouveau." },
  wrong: { en: "That code didn't match.", fr: "Ce code ne correspond pas." },
  expired: { en: "That code has expired. Ask for a new one.", fr: "Ce code a expiré. Demandez-en un nouveau." },
  locked: { en: "Too many wrong tries. Ask for a new code.", fr: "Trop d'essais. Demandez un nouveau code." },
  in_use: { en: "That address already confirmed another account.", fr: "Cette adresse a déjà confirmé un autre compte." },
  domain_changed: {
    en: "That organization's email domain is no longer confirmed with us. Nothing was saved.",
    fr: "Le domaine courriel de cette organisation n'est plus confirmé chez nous. Rien n'a été enregistré.",
  },
  send_failed: {
    en: "The email could not be sent. Try again later.",
    fr: "Le courriel n'a pas pu être envoyé. Réessayez plus tard.",
  },
  off: t.unavailable,
  generic: { en: "Something went wrong. Please try again.", fr: "Un problème est survenu. Veuillez réessayer." },
};

export const NOTICE = {
  sent: { en: "Code sent. It works for 15 minutes.", fr: "Code envoyé. Il est valide 15 minutes." },
  confirmed: {
    en: "Work email confirmed. This shows you can read mail at that address; it does not verify your employment.",
    fr: "Courriel de travail confirmé. Cela montre que vous pouvez lire le courrier de cette adresse; cela ne vérifie pas votre emploi.",
  },
  removed: { en: "Confirmation removed.", fr: "Confirmation retirée." },
} satisfies Record<string, Pair>;
