/**
 * Medyra application email templates. Pure functions: they return a subject plus HTML and a
 * plain-text alternative, and never send anything.
 *
 * Every email is bilingual, English first and French below, because members choose no language
 * and a Quebec audience reads both. Subjects carry both too.
 *
 * Authentication emails (sign-up confirmation, password recovery, email change) are NOT built
 * here. Supabase Auth sends them (through Resend SMTP, see docs/SUPABASE_SMTP_SETUP.md) using
 * supabase/templates/*.html, so there is exactly one system sending auth mail.
 */

export type EmailMessage = { subject: string; html: string; text: string };

/** Escape anything dynamic before it goes into HTML. Member names are user-supplied. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const MAROON = "#7a1f35";
const INK = "#2b1a20";

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

type Parts = { heading: string; body: string };

/** The French half, set apart and marked as French for screen readers. */
const frenchBlock = ({ heading, body }: Parts) =>
  `<div lang="fr" style="margin-top:22px;padding-top:18px;border-top:1px solid #f0e4e7;"><p style="margin:0 0 12px;font-size:18px;font-weight:700;">${escapeHtml(heading)}</p>${body}</div>`;

function layout(opts: { preheader: string; en: Parts; fr: Parts; footer?: string; footerFr?: string }): string {
  const { preheader, en, fr, footer, footerFr } = opts;
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(en.heading)}</title></head>
<body style="margin:0;background:#fbf7f7;font-family:Inter,Segoe UI,Arial,sans-serif;color:${INK};">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #ead9dd;border-radius:16px;">
<tr><td style="padding:28px 32px 0;font-size:22px;font-weight:700;color:${MAROON};">Medyra</td></tr>
<tr><td style="padding:20px 32px 0;font-size:20px;font-weight:700;">${escapeHtml(en.heading)}</td></tr>
<tr><td style="padding:12px 32px 28px;font-size:15px;line-height:1.6;">${en.body}${frenchBlock(fr)}</td></tr>
<tr><td style="padding:18px 32px 28px;border-top:1px solid #f0e4e7;font-size:12px;line-height:1.5;color:#6b5a5f;">
${footer ?? ""}Connect. Learn. Grow. Belong.<br>Medyra is a community space. It does not replace professional care, and posts are not verified medical advice.
<div lang="fr" style="margin-top:10px;">${footerFr ?? ""}Medyra est un espace communautaire. Il ne remplace pas les soins professionnels, et les publications ne sont pas des conseils médicaux vérifiés.</div></td></tr>
</table></td></tr></table>
</body></html>`;
}

function button(label: string, href: string): string {
  return `<p style="margin:20px 0 0;"><a href="${escapeHtml(href)}" style="display:inline-block;background:${MAROON};color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">${escapeHtml(label)}</a></p>`;
}

const p = (html: string) => `<p style="margin:0 0 12px;">${html}</p>`;
const bilingual = (en: string, fr: string) => `${en} / ${fr}`;

const name = (firstName: string, fallback: string) => firstName.trim().slice(0, 60) || fallback;
const nameEn = (firstName: string) => name(firstName, "there");
const nameFr = (firstName: string) => name(firstName, "à vous");

export function welcomeEmail(input: { firstName: string; username: string }): EmailMessage {
  const first = nameEn(input.firstName);
  const premier = name(input.firstName, "");
  const profileUrl = `${siteUrl()}/profile/${encodeURIComponent(input.username)}`;
  return {
    subject: bilingual("Welcome to Medyra", "Bienvenue sur Medyra"),
    html: layout({
      preheader: "Your Medyra profile is ready.",
      en: {
        heading: `Welcome, ${first}`,
        body: `${p("Your Medyra profile is ready. You can share a post, explore other members, and say whether you are looking for or open to offering mentorship.")}
<p style="margin:0;">A reminder as you start: never share information that could identify a patient or client. Profiles are self-reported and are not verified.</p>${button("Open your profile", profileUrl)}`,
      },
      fr: {
        heading: premier ? `Bienvenue, ${premier}` : "Bienvenue",
        body: `${p("Votre profil Medyra est prêt. Vous pouvez publier, découvrir d'autres membres et indiquer si vous cherchez ou offrez du mentorat.")}
<p style="margin:0;">Un rappel pour commencer : ne partagez jamais d'information qui pourrait identifier un patient ou un client. Les profils sont autodéclarés et ne sont pas vérifiés.</p>${button("Ouvrir votre profil", profileUrl)}`,
      },
    }),
    text: `Welcome to Medyra, ${first}.

Your profile is ready: ${profileUrl}

You can share a post, explore other members, and say whether you are looking for or open to offering mentorship. Never share information that could identify a patient or client. Profiles are self-reported and are not verified.

Connect. Learn. Grow. Belong.

---

Bienvenue sur Medyra${premier ? `, ${premier}` : ""}.

Votre profil est prêt : ${profileUrl}

Vous pouvez publier, découvrir d'autres membres et indiquer si vous cherchez ou offrez du mentorat. Ne partagez jamais d'information qui pourrait identifier un patient ou un client. Les profils sont autodéclarés et ne sont pas vérifiés.`,
  };
}

export type SecurityEvent = "password_changed";

const SECURITY_COPY: Record<
  SecurityEvent,
  { subject: [string, string]; line: [string, string] }
> = {
  password_changed: {
    subject: ["Your Medyra password was changed", "Votre mot de passe Medyra a été modifié"],
    line: [
      "The password for your Medyra account was just changed, and your other devices were signed out.",
      "Le mot de passe de votre compte Medyra vient d'être modifié, et vos autres appareils ont été déconnectés.",
    ],
  },
};

export function securityNotificationEmail(input: {
  firstName: string;
  event: SecurityEvent;
}): EmailMessage {
  const first = nameEn(input.firstName);
  const prenom = nameFr(input.firstName);
  const copy = SECURITY_COPY[input.event];
  const resetUrl = `${siteUrl()}/forgot-password`;
  return {
    subject: bilingual(...copy.subject),
    html: layout({
      preheader: copy.line[0],
      en: {
        heading: "Account security notice",
        body: `${p(`Hi ${escapeHtml(first)},`)}${p(escapeHtml(copy.line[0]))}
<p style="margin:0;"><strong>If this was you, no action is needed.</strong> If it was not, reset your password right away.</p>${button("Reset my password", resetUrl)}`,
      },
      fr: {
        heading: "Avis de sécurité du compte",
        body: `${p(`Bonjour ${escapeHtml(prenom === "à vous" ? "" : prenom)},`.replace(" ,", ","))}${p(escapeHtml(copy.line[1]))}
<p style="margin:0;"><strong>Si c'était vous, aucune action n'est requise.</strong> Sinon, réinitialisez votre mot de passe immédiatement.</p>${button("Réinitialiser mon mot de passe", resetUrl)}`,
      },
    }),
    text: `Hi ${first},

${copy.line[0]}

If this was you, no action is needed. If it was not, reset your password right away: ${resetUrl}

---

Bonjour,

${copy.line[1]}

Si c'était vous, aucune action n'est requise. Sinon, réinitialisez votre mot de passe immédiatement : ${resetUrl}`,
  };
}

/** Ready for the future comment-notification feature. Not sent by the app yet. */
export function commentNotificationEmail(input: {
  recipientFirstName: string;
  commenterName: string;
  postUrlPath: string;
}): EmailMessage {
  const first = nameEn(input.recipientFirstName);
  const commenter = name(input.commenterName, "Someone");
  const url = `${siteUrl()}${input.postUrlPath.startsWith("/") ? input.postUrlPath : `/${input.postUrlPath}`}`;
  const settings = `${siteUrl()}/settings`;
  const link = (label: string) => `<a href="${escapeHtml(settings)}" style="color:${MAROON};">${label}</a>`;
  return {
    subject: bilingual(`${commenter} commented on your post`, `${commenter} a commenté votre publication`),
    html: layout({
      preheader: `${commenter} commented on your post.`,
      en: {
        heading: "New comment on your post",
        body: `${p(`Hi ${escapeHtml(first)}, ${escapeHtml(commenter)} commented on your post on Medyra.`)}${button("View the conversation", url)}`,
      },
      fr: {
        heading: "Nouveau commentaire sur votre publication",
        body: `${p(`Bonjour, ${escapeHtml(commenter)} a commenté votre publication sur Medyra.`)}${button("Voir la conversation", url)}`,
      },
      footer: `You can turn these emails off in ${link("Settings")}.<br>`,
      footerFr: `Vous pouvez désactiver ces courriels dans les ${link("paramètres")}.<br>`,
    }),
    text: `Hi ${first}, ${commenter} commented on your post on Medyra.

View the conversation: ${url}

Turn these emails off in Settings: ${settings}

---

Bonjour, ${commenter} a commenté votre publication sur Medyra.

Voir la conversation : ${url}

Désactiver ces courriels dans les paramètres : ${settings}`,
  };
}

/** Ready for the future connections feature. Not sent by the app yet. */
export function connectionNotificationEmail(input: {
  recipientFirstName: string;
  requesterName: string;
}): EmailMessage {
  const first = nameEn(input.recipientFirstName);
  const requester = name(input.requesterName, "Someone");
  const url = siteUrl();
  const settings = `${siteUrl()}/settings`;
  const link = (label: string) => `<a href="${escapeHtml(settings)}" style="color:${MAROON};">${label}</a>`;
  return {
    subject: bilingual(`${requester} wants to connect on Medyra`, `${requester} souhaite se connecter sur Medyra`),
    html: layout({
      preheader: `${requester} sent you a connection request.`,
      en: {
        heading: "New connection request",
        body: `${p(`Hi ${escapeHtml(first)}, ${escapeHtml(requester)} would like to connect with you on Medyra.`)}${button("Open Medyra", url)}`,
      },
      fr: {
        heading: "Nouvelle demande de connexion",
        body: `${p(`Bonjour, ${escapeHtml(requester)} aimerait se connecter avec vous sur Medyra.`)}${button("Ouvrir Medyra", url)}`,
      },
      footer: `You can turn these emails off in ${link("Settings")}.<br>`,
      footerFr: `Vous pouvez désactiver ces courriels dans les ${link("paramètres")}.<br>`,
    }),
    text: `Hi ${first}, ${requester} would like to connect with you on Medyra.

Open Medyra: ${url}

Turn these emails off in Settings: ${settings}

---

Bonjour, ${requester} aimerait se connecter avec vous sur Medyra.

Ouvrir Medyra : ${url}

Désactiver ces courriels dans les paramètres : ${settings}`,
  };
}

/** The 6-digit sign-in code. Short-lived, single purpose, and says what to do if it was not you. */
export function twoFactorCodeEmail(input: { firstName: string; code: string; minutes: number }): EmailMessage {
  const first = nameEn(input.firstName);
  const code = input.code.replace(/[^0-9]/g, "");
  const codeBlock = `<p style="margin:0 0 16px;font-size:32px;font-weight:700;letter-spacing:6px;color:${MAROON};">${escapeHtml(code)}</p>`;
  const resetUrl = `${siteUrl()}/forgot-password`;
  return {
    subject: `Your Medyra sign-in code: ${code} / Code de connexion Medyra : ${code}`,
    html: layout({
      preheader: `Your Medyra sign-in code is ${code}.`,
      en: {
        heading: "Confirm it's you",
        body: `${p(`Hi ${escapeHtml(first)},`)}${p("Enter this code to finish signing in to Medyra:")}${codeBlock}${p(`It works for ${input.minutes} minutes and only once. Medyra will never ask you for this code by phone, chat or email.`)}
<p style="margin:0;"><strong>Didn't try to sign in?</strong> Someone may know your password. Reset it right away and ignore this code.</p>${button("Reset my password", resetUrl)}`,
      },
      fr: {
        heading: "Confirmez que c'est vous",
        body: `${p("Saisissez ce code pour terminer votre connexion à Medyra :")}${codeBlock}${p(`Il est valide ${input.minutes} minutes et une seule fois. Medyra ne vous demandera jamais ce code par téléphone, clavardage ou courriel.`)}
<p style="margin:0;"><strong>Vous n'avez pas essayé de vous connecter?</strong> Quelqu'un connaît peut-être votre mot de passe. Réinitialisez-le immédiatement et ignorez ce code.</p>`,
      },
    }),
    text: `Hi ${first},

Your Medyra sign-in code is ${code}. It works for ${input.minutes} minutes and only once. Medyra will never ask you for this code by phone, chat or email.

Didn't try to sign in? Someone may know your password. Reset it right away: ${resetUrl}

---

Votre code de connexion Medyra est ${code}. Il est valide ${input.minutes} minutes et une seule fois. Medyra ne vous demandera jamais ce code par téléphone, clavardage ou courriel.

Vous n'avez pas essayé de vous connecter? Quelqu'un connaît peut-être votre mot de passe. Réinitialisez-le immédiatement : ${resetUrl}`,
  };
}

/** The code that proves control of a school address. It confirms the address only, never enrolment. */
export function institutionalCodeEmail(input: { code: string; minutes: number; institution: string }): EmailMessage {
  const code = input.code.replace(/[^0-9]/g, "");
  const school = escapeHtml(input.institution);
  const codeBlock = `<p style="margin:0 0 16px;font-size:32px;font-weight:700;letter-spacing:6px;color:${MAROON};">${escapeHtml(code)}</p>`;
  return {
    subject: `Medyra school email code: ${code} / Code de courriel scolaire : ${code}`,
    html: layout({
      preheader: `Your Medyra school email code is ${code}.`,
      en: {
        heading: "Confirm your school email",
        body: `${p(`Enter this code in Medyra to show you control this ${school} address:`)}${codeBlock}${p(`It works for ${input.minutes} minutes and only once. Confirming an address does not verify your enrolment; that needs official evidence.`)}
<p style="margin:0;">Not you? Ignore this email.</p>`,
      },
      fr: {
        heading: "Confirmez votre courriel scolaire",
        body: `${p(`Saisissez ce code dans Medyra pour montrer que vous contrôlez cette adresse (${school}) :`)}${codeBlock}${p(`Il est valide ${input.minutes} minutes et une seule fois. Confirmer une adresse ne vérifie pas votre inscription; il faut une preuve officielle.`)}
<p style="margin:0;">Ce n'est pas vous? Ignorez ce courriel.</p>`,
      },
    }),
    text: `Your Medyra school email code is ${code}. It works for ${input.minutes} minutes and only once. Confirming an address does not verify your enrolment.

Not you? Ignore this email.

---

Votre code Medyra est ${code}. Il est valide ${input.minutes} minutes et une seule fois. Confirmer une adresse ne vérifie pas votre inscription.

Ce n'est pas vous? Ignorez ce courriel.`,
  };
}

/**
 * The one-time code for confirming a work email. The organization's name comes from the registry (a person
 * checked it), never from the member. It states what the code does and does not prove.
 */
export function workEmailCodeEmail(input: { code: string; minutes: number; organization: string }): EmailMessage {
  const code = input.code.replace(/[^0-9]/g, "");
  const org = escapeHtml(input.organization);
  const codeBlock = `<p style="margin:0 0 16px;font-size:32px;font-weight:700;letter-spacing:6px;color:${MAROON};">${escapeHtml(code)}</p>`;
  return {
    subject: `Medyra work email code: ${code} / Code de courriel de travail : ${code}`,
    html: layout({
      preheader: `Your Medyra work email code is ${code}.`,
      en: {
        heading: "Confirm your work email",
        body: `${p(`Enter this code in Medyra to show you can read mail at this ${org} address:`)}${codeBlock}${p(`It works for ${input.minutes} minutes and only once. Confirming an address does not verify your employment, job or title.`)}
<p style="margin:0;">Not you? Ignore this email. Nothing happens unless the code is entered.</p>`,
      },
      fr: {
        heading: "Confirmez votre courriel de travail",
        body: `${p(`Saisissez ce code dans Medyra pour montrer que vous pouvez lire le courrier de cette adresse (${org}) :`)}${codeBlock}${p(`Il est valide ${input.minutes} minutes et une seule fois. Confirmer une adresse ne vérifie pas votre emploi, votre poste ni votre titre.`)}
<p style="margin:0;">Ce n'est pas vous? Ignorez ce courriel. Il ne se passe rien tant que le code n'est pas saisi.</p>`,
      },
    }),
    text: `Your Medyra work email code is ${code}. It works for ${input.minutes} minutes and only once. Confirming an address does not verify your employment, job or title.

Not you? Ignore this email. Nothing happens unless the code is entered.

---

Votre code Medyra est ${code}. Il est valide ${input.minutes} minutes et une seule fois. Confirmer une adresse ne vérifie pas votre emploi, votre poste ni votre titre.

Ce n'est pas vous? Ignorez ce courriel. Il ne se passe rien tant que le code n'est pas saisi.`,
  };
}

export type VerificationNotice =
  | "received"
  | "email_confirmed"
  | "more_information"
  | "approved"
  | "rejected"
  | "revoked";

const NOTICE_TEXT: Record<VerificationNotice, { en: [string, string]; fr: [string, string] }> = {
  received: {
    en: ["We received your student verification request", "A reviewer will look at it. You can follow it on your dashboard."],
    fr: ["Nous avons reçu votre demande de vérification étudiante", "Un évaluateur l'examinera. Vous pouvez la suivre dans votre tableau de bord."],
  },
  email_confirmed: {
    en: ["Your school email is confirmed", "This confirms the address only. Official evidence is still needed to verify your enrolment."],
    fr: ["Votre courriel scolaire est confirmé", "Cela confirme l'adresse seulement. Une preuve officielle reste nécessaire pour vérifier votre inscription."],
  },
  more_information: {
    en: ["More information is needed", "A reviewer left a note for you on your dashboard."],
    fr: ["Des renseignements supplémentaires sont requis", "Un évaluateur vous a laissé une note dans votre tableau de bord."],
  },
  approved: {
    en: ["Your student verification was approved", "Your Verified badge now shows on your profile and posts until the credential expires. You can see its scope on your dashboard."],
    fr: ["Votre vérification étudiante a été approuvée", "Votre badge Vérifié apparaît sur votre profil et vos publications jusqu'à l'expiration. Consultez sa portée dans votre tableau de bord."],
  },
  rejected: {
    en: ["Your student verification was not approved", "Details are on your dashboard, where you can start a new request."],
    fr: ["Votre vérification étudiante n'a pas été approuvée", "Les détails sont dans votre tableau de bord, où vous pouvez faire une nouvelle demande."],
  },
  revoked: {
    en: ["A student credential was removed", "Details are on your dashboard."],
    fr: ["Un titre étudiant a été retiré", "Les détails sont dans votre tableau de bord."],
  },
};

/** Short, bilingual, and always a pointer to the dashboard. Never contains evidence or reviewer notes. */
export function verificationNoticeEmail(input: { firstName: string; notice: VerificationNotice }): EmailMessage {
  const first = nameEn(input.firstName);
  const t = NOTICE_TEXT[input.notice];
  const url = `${siteUrl()}/verification/student/status`;
  return {
    subject: bilingual(t.en[0], t.fr[0]),
    html: layout({
      preheader: t.en[0],
      en: {
        heading: t.en[0],
        body: `${p(`Hi ${escapeHtml(first)}, ${escapeHtml(t.en[1])}`)}${button("Open my dashboard", url)}`,
      },
      fr: {
        heading: t.fr[0],
        body: `${p(`Bonjour, ${escapeHtml(t.fr[1])}`)}${button("Ouvrir mon tableau de bord", url)}`,
      },
    }),
    text: `Hi ${first}, ${t.en[1]}

${url}

---

Bonjour, ${t.fr[1]}

${url}`,
  };
}
