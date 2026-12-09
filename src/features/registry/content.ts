import type { Lang } from "@/features/student-verification/content";

/**
 * Wording for the missing-organization route and the registry, English and French. The language
 * comes from `?lang=fr|en`, as in student verification. Nothing here describes a registry entry as
 * verified, trusted or badged: an entry is a record that a person has looked at (or has not yet
 * looked at), not a claim about anyone who works or studies there.
 */
type Pair = { en: string; fr: string };
export const pick = (p: Pair, lang: Lang) => p[lang];

export const ORGANIZATION_KINDS = [
  "university",
  "cegep",
  "college",
  "vocational_centre",
  "healthcare_network",
  "healthcare_establishment",
  "clinic_or_pharmacy",
  "research_organization",
  "community_organization",
  "staffing_agency",
  "employer",
  "professional_authority",
] as const;
export type OrganizationKind = (typeof ORGANIZATION_KINDS)[number];

export const KIND_LABEL: Record<OrganizationKind, Pair> = {
  university: { en: "University", fr: "Université" },
  cegep: { en: "CEGEP", fr: "Cégep" },
  college: { en: "College or specialised school", fr: "Collège ou école spécialisée" },
  vocational_centre: { en: "Vocational training centre", fr: "Centre de formation professionnelle" },
  healthcare_network: { en: "Health and social services network", fr: "Réseau de santé et de services sociaux" },
  healthcare_establishment: { en: "Hospital or health establishment", fr: "Hôpital ou établissement de santé" },
  clinic_or_pharmacy: { en: "Clinic, pharmacy or laboratory", fr: "Clinique, pharmacie ou laboratoire" },
  research_organization: { en: "Research organization", fr: "Organisme de recherche" },
  community_organization: { en: "Community or social-service organization", fr: "Organisme communautaire ou de services sociaux" },
  staffing_agency: { en: "Staffing agency", fr: "Agence de placement" },
  employer: { en: "Other employer", fr: "Autre employeur" },
  professional_authority: { en: "Professional order or authority", fr: "Ordre professionnel ou autorité" },
};

export const REQUEST_STATUSES = ["submitted", "created", "merged", "declined", "withdrawn"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const REQUEST_STATUS_LABEL: Record<RequestStatus, Pair> = {
  submitted: { en: "Waiting for review", fr: "En attente d'examen" },
  created: { en: "Added to our list for review", fr: "Ajoutée à notre liste pour examen" },
  merged: { en: "Matched with an organization we already list", fr: "Associée à un organisme déjà répertorié" },
  declined: { en: "Not added", fr: "Non ajoutée" },
  withdrawn: { en: "Withdrawn", fr: "Retirée" },
};

export const REQUEST_STATUS_HELP: Record<RequestStatus, Pair> = {
  submitted: {
    en: "A person on the Medyra team will look at it. We do not give a date.",
    fr: "Une personne de l'équipe Medyra l'examinera. Nous ne donnons pas de date.",
  },
  created: {
    en: "It is on our list, still to be checked against an official source. That does not verify anything about you yet. You can still ask for a review by an evaluator through the manual route.",
    fr: "Elle figure sur notre liste, et doit encore être confrontée à une source officielle. Cela ne vérifie encore rien à votre sujet. Vous pouvez toujours demander un examen par un évaluateur par la voie manuelle.",
  },
  merged: {
    en: "It is the same organization as an entry we already have. That does not verify anything about you.",
    fr: "Il s'agit du même organisme qu'une entrée existante. Cela ne vérifie rien à votre sujet.",
  },
  declined: {
    en: "We did not add it. The reason is shown below. You can send a corrected suggestion.",
    fr: "Nous ne l'avons pas ajoutée. La raison est indiquée ci-dessous. Vous pouvez envoyer une suggestion corrigée.",
  },
  withdrawn: { en: "You withdrew this suggestion.", fr: "Vous avez retiré cette suggestion." },
};

export const DECLINE_REASONS = ["cannot_identify", "out_of_scope", "duplicate_request", "unsuitable_content", "other"] as const;
export type DeclineReason = (typeof DECLINE_REASONS)[number];

export const DECLINE_REASON_LABEL: Record<DeclineReason, Pair> = {
  cannot_identify: {
    en: "We could not identify the organization from what was sent.",
    fr: "Nous n'avons pas pu repérer l'organisme à partir de ce qui a été envoyé.",
  },
  out_of_scope: {
    en: "It is outside the health and social services community Medyra serves.",
    fr: "Il se situe hors de la communauté de la santé et des services sociaux que Medyra dessert.",
  },
  duplicate_request: { en: "It repeats another suggestion.", fr: "Elle répète une autre suggestion." },
  unsuitable_content: {
    en: "The suggestion contained something we cannot accept in this form.",
    fr: "La suggestion contenait un élément que nous ne pouvons pas accepter dans ce formulaire.",
  },
  other: { en: "Another reason. Please contact us if you need more.", fr: "Autre raison. Écrivez-nous si vous avez besoin de précisions." },
};

export const t = {
  title: { en: "My organization is not listed", fr: "Mon organisme n'est pas répertorié" },
  intro: {
    en: "If your school, employer or professional order is not in our list, tell us its name. A person will look at it. This route is open to everyone who is signed in and has finished joining Medyra, and you can still use a manual route in the meantime.",
    fr: "Si votre établissement, votre employeur ou votre ordre professionnel ne figure pas dans notre liste, dites-nous son nom. Une personne l'examinera. Cette voie est ouverte à tous les membres connectés qui ont terminé leur inscription à Medyra, et vous pouvez entre-temps utiliser une voie manuelle.",
  },
  notVerification: {
    en: "Suggesting an organization is not a verification and gives you nothing on your profile. Medyra does not have an agreement with every organization. Do not send documents, ID numbers, addresses or personal details here: the form only takes a name, a type and a public website.",
    fr: "Suggérer un organisme n'est pas une vérification et ne vous donne rien sur votre profil. Medyra n'a pas d'entente avec chaque organisme. N'envoyez ici ni documents, ni numéros d'identification, ni adresses, ni renseignements personnels : le formulaire ne prend qu'un nom, un type et un site Web public.",
  },
  name: { en: "Organization name", fr: "Nom de l'organisme" },
  nameHelp: { en: "As it is written officially, 3 to 200 characters.", fr: "Tel qu'il est écrit officiellement, de 3 à 200 caractères." },
  kind: { en: "Type of organization", fr: "Type d'organisme" },
  kindPlaceholder: { en: "Choose a type", fr: "Choisissez un type" },
  website: { en: "Public website (optional)", fr: "Site Web public (facultatif)" },
  websiteHelp: { en: "Must start with https://. We read it, we do not trust it.", fr: "Doit commencer par https://. Nous le lisons, mais nous ne lui faisons pas confiance." },
  submit: { en: "Send suggestion", fr: "Envoyer la suggestion" },
  mine: { en: "My suggestions", fr: "Mes suggestions" },
  none: { en: "You have not suggested an organization.", fr: "Vous n'avez suggéré aucun organisme." },
  withdraw: { en: "Withdraw", fr: "Retirer" },
  sent: { en: "Thank you. Your suggestion is waiting for review.", fr: "Merci. Votre suggestion est en attente d'examen." },
  withdrawn: { en: "Suggestion withdrawn.", fr: "Suggestion retirée." },
  back: { en: "Back to verification", fr: "Retour à la vérification" },
  link: { en: "My school or organization is not listed", fr: "Mon établissement ou organisme n'est pas répertorié" },
  fieldsError: { en: "Please check the form fields.", fr: "Vérifiez les champs du formulaire." },
  sentOn: { en: "Sent", fr: "Envoyée" },
  reason: { en: "Reason", fr: "Raison" },
  // Shown when a status or type has no label yet (a later version may add some), so the page never fails.
  unknownKind: { en: "Organization", fr: "Organisme" },
  unknownStatus: { en: "Being reviewed", fr: "En cours d'examen" },
} satisfies Record<string, Pair>;

/** Every string a member can see on these pages, for the language-parity and wording tests. */
export const MEMBER_STRINGS: Pair[] = [
  ...Object.values(KIND_LABEL),
  ...Object.values(REQUEST_STATUS_LABEL),
  ...Object.values(REQUEST_STATUS_HELP),
  ...Object.values(DECLINE_REASON_LABEL),
  ...Object.values(t),
];
