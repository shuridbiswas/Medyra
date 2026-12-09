/**
 * Text for the Montreal dataset: posts, comments, forum questions and answers, messages,
 * community descriptions, mentorship goals.
 *
 * Two rules every line here obeys, because the product's safety copy promises them:
 *
 *  1. NO IDENTIFIABLE PATIENT OR CLIENT INFORMATION. Nothing describes a specific person being
 *     cared for. Where a clinical situation is needed, it is written the way the forums require:
 *     a general, de-identified teaching scenario with no age, no date, no site and no detail that
 *     could single anyone out. Several entries are deliberately about the difficulty of asking a
 *     question without crossing that line, which is the real experience.
 *  2. NO ADVICE PRESENTED AS CLINICAL GUIDANCE. Peer perspective is written as peer perspective.
 *
 * The voices are Montreal-specific on purpose: CLSC home-care caseloads, the 2 a.m. gap on an
 * understaffed floor, francisation, OIIQ exam season, placement anxiety, the walk from the metro.
 */

export type Pair = { fr: string; en: string };

/** Loose themes, so a post can be matched to a plausible author. */
export type Theme =
  | "clsc_firstline" | "hospital_floor" | "placement" | "exam" | "newgrad" | "burnout"
  | "interdisciplinary" | "research" | "teaching" | "career" | "milestone" | "language";

/**
 * `needs` narrows who may have written a line. Several of these claim experience ("ten years in a
 * CLSC", "after twenty years of teaching"), and without the tag the generator handed one of them
 * to a new graduate.
 */
export type Needs = "experienced" | "senior" | "student" | "graduating";

export const POSTS: { theme: Theme; category: string; needs?: Needs; body: Pair }[] = [
  {
    theme: "clsc_firstline",
    category: "professional_advice",
    needs: "experienced", body: {
      fr: "Dix ans en CLSC et je trouve encore que le soutien à domicile est le secret le mieux gardé du réseau. On entre chez les gens. On voit le frigo, l'escalier trop raide, la voisine qui passe tous les jours. Rien de ça n'apparaît dans un dossier d'hôpital, et c'est souvent ce qui décide si ça tient ou non.\n\nAux étudiants qui hésitent : la première ligne, ce n'est pas un plan B.",
      en: "Ten years in a CLSC and I still think home support is the best-kept secret in the network. You walk into people's homes. You see the fridge, the stairs that are too steep, the neighbour who drops in daily. None of that shows up in a hospital chart, and it is usually what decides whether things hold together.\n\nTo students who are unsure: first-line work is not a fallback.",
    },
  },
  {
    theme: "clsc_firstline",
    category: "general_discussion",
    body: {
      fr: "Journée de visites à domicile dans le quartier. Six arrêts, quatre étages sans ascenseur, et une bonne heure perdue à chercher du stationnement. On parle beaucoup de charge de travail en nombre d'usagers, jamais en kilomètres ni en escaliers.",
      en: "A day of home visits around the neighbourhood. Six stops, four walk-up floors, and a solid hour lost looking for parking. We talk about caseload in numbers of clients, never in kilometres or flights of stairs.",
    },
  },
  {
    theme: "hospital_floor",
    category: "general_discussion",
    body: {
      fr: "Il est 2 h 40 et c'est enfin calme. Je ne poste pas pour me plaindre : je poste parce que personne ne dit assez souvent que le quart de nuit a son propre rythme, et qu'il y a une solidarité là-dedans qu'on ne retrouve pas de jour.",
      en: "It is 2:40 a.m. and finally quiet. I am not posting to complain: I am posting because nobody says often enough that nights have their own rhythm, and there is a kind of solidarity in it you do not get on days.",
    },
  },
  {
    theme: "hospital_floor",
    category: "professional_advice",
    needs: "experienced", body: {
      fr: "Petit rappel pour les nouvelles et nouveaux sur le plancher : demander de l'aide n'est pas un aveu d'incompétence, c'est une compétence. Les gens qui m'inquiètent ne sont pas ceux qui posent trop de questions.",
      en: "A small reminder for anyone new on the floor: asking for help is not an admission of incompetence, it is a competence. The people who worry me are not the ones asking too many questions.",
    },
  },
  {
    theme: "placement",
    category: "academic_life",
    body: {
      fr: "Premier stage terminé. J'ai passé les deux premières semaines convaincue que tout le monde voyait que je ne savais rien, et les deux dernières à réaliser que personne n'avait le temps de me juger. Si vous commencez la semaine prochaine : respirez.",
      en: "First placement done. I spent the first two weeks certain everyone could see I knew nothing, and the last two realising nobody had time to judge me. If you start next week: breathe.",
    },
  },
  {
    theme: "placement",
    category: "questions",
    body: {
      fr: "Question logistique, rien de clinique : comment vous organisez-vous pour un stage à l'autre bout de l'île avec un quart qui commence à 7 h 30 ? Le premier métro n'arrive pas assez tôt et je ne conduis pas. Je cherche des solutions concrètes.",
      en: "A logistics question, nothing clinical: how do you manage a placement at the other end of the island with a shift starting at 7:30? The first metro does not get there early enough and I do not drive. Looking for practical solutions.",
    },
  },
  {
    theme: "exam",
    category: "academic_life",
    body: {
      fr: "Saison d'examen de l'OIIQ. Ce qui m'a le plus aidée, ce n'est pas un résumé de plus : c'est d'expliquer une notion à voix haute à quelqu'un qui n'y connaît rien. Si vous bloquez, trouvez un colocataire patient.",
      en: "OIIQ exam season. What helped me most was not another summary sheet: it was explaining a concept out loud to someone who knows nothing about it. If you are stuck, find a patient roommate.",
    },
  },
  {
    theme: "newgrad",
    category: "career_journey",
    body: {
      fr: "Six mois comme CEPI. Personne ne m'avait dit que le plus dur ne serait pas la technique, mais d'apprendre à qui demander quoi, et à quel moment de la journée. Ça ne s'enseigne pas en classe.",
      en: "Six months as a nursing candidate. Nobody told me the hardest part would not be the technical side, but learning who to ask what, and at which point in the day. That is not taught in class.",
    },
  },
  {
    theme: "newgrad",
    category: "personal_achievement",
    body: {
      fr: "Permis reçu. Trois ans de cégep, un déménagement, deux emplois en même temps, et un examen que j'ai failli reporter. Je le mets ici parce que je n'ai personne dans ma famille à qui ça veut dire quelque chose.",
      en: "Licence received. Three years of college, one move, two jobs at the same time, and an exam I nearly postponed. I am putting it here because I have nobody in my family to whom this means anything.",
    },
  },
  {
    theme: "burnout",
    category: "general_discussion",
    needs: "experienced", body: {
      fr: "On nous parle beaucoup de résilience. J'aimerais qu'on parle autant de ratios. La résilience individuelle ne remplace pas une équipe complète, et le dire tout haut n'est pas du défaitisme.",
      en: "We hear a lot about resilience. I would like to hear as much about ratios. Individual resilience does not replace a full team, and saying so out loud is not defeatism.",
    },
  },
  {
    theme: "interdisciplinary",
    category: "professional_advice",
    needs: "experienced", body: {
      fr: "Le meilleur plan d'intervention que j'ai vu cette année est sorti d'une rencontre de quinze minutes avec l'ergo, la travailleuse sociale et la famille dans la même pièce. Quinze minutes. On devrait en faire la norme et non l'exception.",
      en: "The best care plan I saw this year came out of a fifteen-minute meeting with the OT, the social worker and the family in one room. Fifteen minutes. That should be the norm, not the exception.",
    },
  },
  {
    theme: "research",
    category: "research_knowledge",
    body: {
      fr: "Je lis beaucoup d'études sur l'adhésion aux traitements qui ne mesurent jamais le temps de déplacement en transport en commun. À Montréal, pour une personne sans voiture, c'est pourtant une variable majeure. On mesure ce qui est facile à mesurer.",
      en: "I read a lot of adherence studies that never measure travel time by public transit. In Montreal, for someone without a car, that is a major variable. We measure what is easy to measure.",
    },
  },
  {
    theme: "teaching",
    category: "professional_advice",
    needs: "senior", body: {
      fr: "Après vingt ans d'enseignement : les étudiants n'ont pas changé. Ce qui a changé, c'est le nombre d'heures qu'ils travaillent à côté. Quand quelqu'un s'endort en classe à 8 h, ce n'est presque jamais un problème de motivation.",
      en: "After twenty years of teaching: students have not changed. What changed is how many hours they work on the side. When someone falls asleep in an 8 a.m. class, it is almost never a motivation problem.",
    },
  },
  {
    theme: "career",
    category: "career_journey",
    needs: "experienced", body: {
      fr: "J'ai quitté l'hôpital pour le CLSC après huit ans et on m'a demandé trois fois si je « ralentissais ». Non. Je fais un travail différent, avec plus d'autonomie et moins de filet. Les deux sont difficiles, pas de la même manière.",
      en: "I left the hospital for a CLSC after eight years and was asked three times whether I was \"slowing down\". No. I do different work, with more autonomy and less of a safety net. Both are hard, in different ways.",
    },
  },
  {
    theme: "language",
    category: "general_discussion",
    needs: "experienced", body: {
      fr: "Je travaille en français toute la journée et ce n'est pas ma langue première. Après huit ans, je rêve encore mes notes en arabe avant de les écrire en français. Les collègues qui prennent deux secondes de plus pour me laisser finir ma phrase : vous changez ma journée.",
      en: "I work in French all day and it is not my first language. After eight years I still draft my notes in Arabic in my head before writing them in French. To the colleagues who take two extra seconds to let me finish a sentence: you change my day.",
    },
  },
  {
    theme: "milestone",
    category: "personal_achievement",
    needs: "graduating", body: {
      fr: "Dernier jour de ma maîtrise. Soutenue un vendredi, de retour au travail le lundi, et honnêtement je n'ai pas encore réalisé. Merci aux deux personnes de cette communauté qui m'ont relu sans me connaître.",
      en: "Last day of my master's. Defended on a Friday, back at work on the Monday, and honestly it has not sunk in. Thank you to the two people in this community who read my drafts without knowing me.",
    },
  },
  {
    theme: "clsc_firstline",
    category: "questions",
    body: {
      fr: "Pour celles et ceux en soutien à domicile : comment documentez-vous ce que vous observez dans l'environnement sans que ça devienne un jugement sur la façon dont les gens vivent ? Je cherche des formulations, pas un protocole.",
      en: "For anyone in home support: how do you document what you observe in the environment without it turning into a judgement about how people live? I am looking for wording, not a protocol.",
    },
  },
  {
    theme: "interdisciplinary",
    category: "questions",
    body: {
      fr: "Question générale d'organisation : quand un dossier implique quatre professionnels et deux établissements, qui tient le fil ? Chez nous la réponse est « la personne qui s'en souvient », et ça ne tient pas.",
      en: "A general organisational question: when a case involves four professionals and two institutions, who holds the thread? Where I work the answer is \"whoever remembers\", and that does not hold up.",
    },
  },
];

export const COMMENTS: Pair[] = [
  { fr: "Merci d'écrire ça. Je pensais être la seule.", en: "Thank you for writing this. I thought I was the only one." },
  { fr: "Exactement mon expérience, en CLSC comme à l'hôpital.", en: "Exactly my experience, in a CLSC and in hospital." },
  { fr: "J'ai gardé ton message pour le relire avant mon prochain stage.", en: "I saved your post to reread before my next placement." },
  { fr: "Est-ce que tu accepterais d'en parler en privé ? Je commence là en janvier.", en: "Would you be open to talking about this privately? I start there in January." },
  { fr: "Ça devrait être dit en classe la première semaine.", en: "This should be said in class in the first week." },
  { fr: "Dix ans plus tard, je trouve ça encore difficile. Tu n'as rien manqué.", en: "Ten years in, I still find this hard. You are not missing something." },
  { fr: "Le bout sur le stationnement m'a fait rire jaune.", en: "The part about parking got a bitter laugh out of me." },
  { fr: "Je suis étudiante et je ne savais même pas que ce poste existait. Merci.", en: "I am a student and I did not even know this role existed. Thank you." },
  { fr: "Au contraire, je trouve que tu le dis avec beaucoup de retenue.", en: "If anything I think you are putting it mildly." },
  { fr: "On a essayé une rencontre hebdomadaire de quinze minutes. Ça a changé beaucoup de choses.", en: "We tried a fifteen-minute weekly meeting. It changed a lot." },
  { fr: "Est-ce qu'il y a une communauté ici pour le soutien à domicile ?", en: "Is there a community here for home support?" },
  { fr: "Bravo. Tu as le droit d'être fière.", en: "Congratulations. You are allowed to be proud of this." },
];

/** Forum questions. Every one is general or de-identified; none describes a real person. */
export const FORUM_QUESTIONS: {
  topic: string;
  kind: string;
  anonymous: boolean;
  title: Pair;
  body: Pair;
}[] = [
  {
    topic: "clinical-education", kind: "academic", anonymous: false,
    title: { fr: "Comment demander de la rétroaction à une préceptrice débordée ?", en: "How do you ask a very busy preceptor for feedback?" },
    body: {
      fr: "En stage, ma préceptrice est compétente et aidante mais court toute la journée. Je ne veux pas ajouter à sa charge, et je termine mes semaines sans savoir si je progresse. Est-ce qu'il y a une façon de demander ça qui fonctionne mieux qu'un « as-tu deux minutes ? » en fin de quart ?",
      en: "On placement my preceptor is skilled and helpful but running all day. I do not want to add to her load, and I finish my weeks with no idea whether I am improving. Is there a way of asking that works better than \"do you have two minutes?\" at the end of a shift?",
    },
  },
  {
    topic: "ethics-and-boundaries", kind: "scenario", anonymous: true,
    title: { fr: "Où s'arrête l'aide quand on travaille au domicile des gens ?", en: "Where does helping stop when you work in people's homes?" },
    body: {
      fr: "Question générale, sans détail identifiant. En soutien à domicile, on est invité dans un espace privé et la frontière professionnelle est plus floue qu'à l'hôpital : on se fait offrir un café, on voit des choses qui ne concernent pas notre mandat. Comment avez-vous appris à tracer cette ligne sans devenir froid ?",
      en: "A general question with no identifying detail. In home support you are a guest in a private space and the professional boundary is blurrier than in hospital: you are offered coffee, you see things outside your mandate. How did you learn to draw that line without becoming cold?",
    },
  },
  {
    topic: "study-and-exams", kind: "academic", anonymous: false,
    title: { fr: "Étudier pour l'examen professionnel en travaillant à temps plein", en: "Studying for the licensing exam while working full-time" },
    body: {
      fr: "Je travaille à temps plein et l'examen approche. Je n'ai pas de longues plages d'étude, seulement des bouts de trente minutes. Est-ce que quelqu'un a réussi avec ce genre d'horaire, et qu'est-ce que vous avez laissé tomber pour y arriver ?",
      en: "I work full-time and the exam is coming. I have no long study blocks, only thirty-minute pieces. Has anyone passed on that kind of schedule, and what did you drop to make it work?",
    },
  },
  {
    topic: "wellbeing-and-burnout", kind: "other", anonymous: true,
    title: { fr: "Comment savoir si c'est le milieu ou si c'est moi ?", en: "How do you tell whether it is the workplace or you?" },
    body: {
      fr: "Je suis épuisé depuis plusieurs mois. Je ne cherche pas de thérapie ici, je sais que ce n'est pas la place. Je me demande seulement comment les gens arrivent à distinguer « ce milieu ne me convient pas » de « je ne suis pas fait pour ce métier ». Les deux se ressemblent beaucoup de l'intérieur.",
      en: "I have been exhausted for months. I am not looking for therapy here, I know this is not the place for it. I only wonder how people tell \"this workplace does not suit me\" apart from \"I am not cut out for this job\". From the inside the two feel very similar.",
    },
  },
  {
    topic: "professional-practice", kind: "scenario", anonymous: false,
    title: { fr: "Documenter un refus de soin sans porter de jugement", en: "Documenting a refusal of care without editorialising" },
    body: {
      fr: "Scénario général, aucune information identifiante. Quand une personne refuse une intervention proposée, comment documentez-vous le refus de façon neutre, complète et utile pour la suite ? J'ai vu des notes qui glissaient vers le reproche, et d'autres si prudentes qu'elles ne disaient plus rien.",
      en: "A general scenario with no identifying information. When someone declines a proposed intervention, how do you document the refusal in a way that is neutral, complete and useful later? I have seen notes that slid into blame, and others so careful they said nothing at all.",
    },
  },
  {
    topic: "career-and-transitions", kind: "career", anonymous: false,
    title: { fr: "Passer de l'hôpital au CLSC : ce que personne ne dit", en: "Moving from hospital to CLSC: what nobody mentions" },
    body: {
      fr: "J'envisage de passer en première ligne après quelques années à l'hôpital. Au-delà de l'horaire, qu'est-ce qui vous a surpris dans ce changement ? Ce que je crains surtout, c'est de perdre l'accès immédiat à une équipe quand une situation se complique.",
      en: "I am considering moving to first-line work after a few years in hospital. Beyond the schedule, what surprised you about the change? What I worry about most is losing immediate access to a team when a situation gets complicated.",
    },
  },
  {
    topic: "evidence-and-research", kind: "evidence", anonymous: false,
    title: { fr: "Lire un article quand on n'a pas de formation en statistiques", en: "Reading a paper when you have no statistics training" },
    body: {
      fr: "Je veux appuyer ma pratique sur la littérature mais je bloque dès la section méthodes. Quelles sont les deux ou trois choses à vérifier en premier pour décider si un article mérite une lecture complète ?",
      en: "I want to ground my practice in the literature but I stall at the methods section. What are the two or three things to check first to decide whether a paper is worth reading in full?",
    },
  },
  {
    topic: "teaching-and-mentoring", kind: "other", anonymous: false,
    title: { fr: "Superviser un stagiaire quand on est soi-même débordée", en: "Supervising a student when you are overloaded yourself" },
    body: {
      fr: "On me confie des stagiaires et je veux bien faire, mais certains jours je n'ai pas dix minutes. Comment est-ce que vous structurez l'encadrement pour qu'il tienne même dans une mauvaise semaine ?",
      en: "I am given students and I want to do it well, but some days I do not have ten minutes. How do you structure supervision so that it holds up even in a bad week?",
    },
  },
  {
    topic: "public-health-and-policy", kind: "other", anonymous: false,
    title: { fr: "Rejoindre les quartiers où les services sont les moins utilisés", en: "Reaching the neighbourhoods where services are least used" },
    body: {
      fr: "Les données montrent une sous-utilisation des services dans certains quartiers montréalais où les besoins sont pourtant élevés. Qu'est-ce qui a réellement fonctionné dans vos milieux : les heures élargies, la présence dans les organismes communautaires, l'interprétariat ?",
      en: "The data show services being under-used in some Montreal neighbourhoods where needs are high. What has actually worked where you are: extended hours, a presence inside community organisations, interpreting?",
    },
  },
  {
    topic: "techniques-and-methods", kind: "technique", anonymous: false,
    title: { fr: "Évaluer l'autonomie fonctionnelle dans un logement exigu", en: "Assessing functional autonomy in a cramped apartment" },
    body: {
      fr: "Question de méthode, en termes généraux. Les grilles d'évaluation supposent souvent un espace que beaucoup de logements montréalais n'ont pas : corridors étroits, salle de bain minuscule, escalier extérieur. Comment adaptez-vous votre évaluation sans perdre sa validité ?",
      en: "A question about method, in general terms. Assessment tools often assume space that many Montreal apartments do not have: narrow hallways, a tiny bathroom, an outdoor staircase. How do you adapt the assessment without losing its validity?",
    },
  },
  {
    topic: "tools-and-technology", kind: "other", anonymous: false,
    title: { fr: "Prendre des notes en visite à domicile : papier ou tablette ?", en: "Taking notes on a home visit: paper or tablet?" },
    body: {
      fr: "Sans nommer de produit : est-ce que vous documentez pendant la visite ou après ? J'ai l'impression que la tablette entre moi et la personne, mais documenter six visites en fin de journée mène à des oublis.",
      en: "Without naming a product: do you document during the visit or after? I feel the tablet gets between me and the person, but writing up six visits at the end of the day leads to things being missed.",
    },
  },
  {
    topic: "ethics-and-boundaries", kind: "scenario", anonymous: true,
    title: { fr: "Un collègue parle des usagers dans l'ascenseur", en: "A colleague talks about clients in the lift" },
    body: {
      fr: "En termes généraux : un collègue plus ancien que moi discute de situations en détail dans des lieux publics de l'établissement. Je suis au bas de la hiérarchie. Comment est-ce que vous abordez ça sans que ça devienne un conflit ouvert ?",
      en: "In general terms: a colleague more senior than me discusses situations in detail in public areas of the building. I am at the bottom of the hierarchy. How do you raise that without it becoming an open conflict?",
    },
  },
  {
    topic: "clinical-education", kind: "academic", anonymous: true,
    title: { fr: "J'ai fait une erreur en stage et je n'arrive pas à passer par-dessus", en: "I made a mistake on placement and I cannot get past it" },
    body: {
      fr: "L'erreur a été rattrapée, déclarée, et personne n'a été blessé. Mon encadrante a été correcte. C'est moi qui n'arrive pas à tourner la page, trois semaines plus tard. Est-ce que ça s'estompe ?",
      en: "The mistake was caught, reported, and nobody was harmed. My supervisor handled it well. It is me who cannot move on, three weeks later. Does it fade?",
    },
  },
  {
    topic: "other", kind: "other", anonymous: false,
    title: { fr: "Faire reconnaître un diplôme obtenu à l'étranger", en: "Getting a degree earned abroad recognised" },
    body: {
      fr: "Je suis arrivée avec un diplôme en sciences infirmières obtenu ailleurs et je navigue le processus d'équivalence. Je ne cherche pas d'avis juridique, seulement à savoir à quoi m'attendre et combien de temps ça a pris pour vous.",
      en: "I arrived with a nursing degree earned elsewhere and I am working through the equivalence process. I am not looking for legal advice, only to know what to expect and how long it took for you.",
    },
  },
];

export const FORUM_ANSWERS: Pair[] = [
  {
    fr: "Ce qui a marché pour moi : demander une seule chose précise, à un moment précis. « Avant de partir, est-ce qu'il y a une affaire que je devrais faire autrement demain ? » Une question, une réponse, trente secondes. C'est beaucoup plus facile à donner qu'un bilan.",
    en: "What worked for me: asking one specific thing, at a specific moment. \"Before I go, is there one thing I should do differently tomorrow?\" One question, one answer, thirty seconds. That is far easier to give than a full review.",
  },
  {
    fr: "Je travaille en première ligne depuis douze ans. La ligne se trace en nommant le mandat à voix haute, tôt : pourquoi je suis là, ce que je peux faire, ce qui relève d'ailleurs. Ce n'est pas froid, c'est clair, et les gens préfèrent presque toujours la clarté.",
    en: "I have worked first-line for twelve years. The line gets drawn by naming the mandate out loud, early: why I am here, what I can do, what belongs elsewhere. That is not cold, it is clear, and people nearly always prefer clarity.",
  },
  {
    fr: "Trente minutes à la fois, c'est suffisant si c'est de la pratique active et non de la relecture. J'ai réussi en faisant des questions, pas des résumés. Et j'ai laissé tomber le ménage pendant deux mois, honnêtement.",
    en: "Thirty minutes at a time is enough if it is active practice rather than rereading. I passed by doing questions, not summaries. And I let the housework go for two months, honestly.",
  },
  {
    fr: "Pour distinguer les deux : regardez si l'épuisement vous suit en vacances et dans un autre milieu. S'il disparaît quand le milieu change, vous avez votre réponse. Ceci dit, ce n'est pas une évaluation professionnelle et vous méritez d'en parler à quelqu'un de qualifié.",
    en: "To tell them apart: notice whether the exhaustion follows you on holiday and into a different workplace. If it lifts when the setting changes, you have your answer. That said, this is not a professional assessment and you deserve to talk to someone qualified.",
  },
  {
    fr: "Pour la documentation d'un refus : les faits, l'information donnée, la compréhension exprimée, les solutions de rechange proposées, le suivi prévu. Ce qui est offert et ce qui est compris, pas la raison interprétée par nous.",
    en: "For documenting a refusal: the facts, the information given, the understanding expressed, the alternatives offered, the follow-up planned. What was offered and what was understood, not the reason as we interpret it.",
  },
  {
    fr: "Le filet existe encore en CLSC, il est juste plus lent. Vous n'avez pas une équipe à trois mètres, vous avez un téléphone et des collègues qui rappellent. La vraie différence, c'est que vous décidez seul plus souvent, et que vous vous y habituez.",
    en: "The safety net still exists in a CLSC, it is just slower. You do not have a team three metres away, you have a phone and colleagues who call back. The real difference is that you decide alone more often, and you do get used to it.",
  },
  {
    fr: "Trois choses avant de lire au complet : qui a été inclus et exclu, quelle était la comparaison, et combien de personnes ont abandonné en route. Si l'un des trois est flou, le reste compte moins.",
    en: "Three things before reading in full: who was included and excluded, what the comparison was, and how many people dropped out. If any of the three is vague, the rest matters less.",
  },
  {
    fr: "Je structure l'encadrement en trois moments fixes et courts : deux minutes au début du quart pour nommer un objectif, un point à mi-quart, deux minutes à la fin. Dans une mauvaise semaine, il reste au moins le début et la fin.",
    en: "I structure supervision around three short fixed moments: two minutes at the start of the shift to name one objective, a mid-shift check, two minutes at the end. In a bad week, at least the start and the end survive.",
  },
  {
    fr: "Ce qui a changé quelque chose chez nous, ce n'est pas d'élargir les heures mais d'aller s'installer une demi-journée par semaine dans un organisme que les gens fréquentaient déjà. On ne leur demandait plus de venir à nous.",
    en: "What made a difference where I work was not extending hours but setting up for half a day a week inside an organisation people already used. We stopped asking them to come to us.",
  },
  {
    fr: "Oui, ça s'estompe. Pas parce qu'on oublie, mais parce que ça devient une des choses qu'on sait. Le fait que ça te travaille encore est plutôt bon signe sur le genre de professionnel que tu seras.",
    en: "Yes, it fades. Not because you forget, but because it becomes one of the things you know. That it still bothers you is a good sign about the kind of professional you will be.",
  },
  {
    fr: "Je documente pendant pour les chiffres et après pour le reste. Les données objectives sur place, l'analyse dans l'auto avant de repartir. Attendre la fin de la journée, c'est là que je perdais des choses.",
    en: "I document during for the numbers and after for everything else. Objective data on the spot, the analysis in the car before driving off. Waiting until the end of the day is where I used to lose things.",
  },
  {
    fr: "Pour l'équivalence, prévoyez plus long que ce qu'on vous annonce et gardez une copie de tout, en double. Ce qui m'a le plus aidée, c'est d'avoir trouvé une personne qui avait fait le même parcours deux ans avant moi.",
    en: "For equivalence, plan for longer than you are told and keep a copy of everything, twice. What helped me most was finding someone who had been through the same route two years before me.",
  },
];

export const FORUM_REPLIES: Pair[] = [
  { fr: "Merci, je vais essayer la question unique dès lundi.", en: "Thank you, I will try the single question on Monday." },
  { fr: "Est-ce que ça fonctionne aussi quand la préceptrice change chaque semaine ?", en: "Does that also work when the preceptor changes every week?" },
  { fr: "C'est exactement la nuance que je cherchais.", en: "That is exactly the distinction I was looking for." },
  { fr: "Je garde la formulation pour mes notes, elle est juste.", en: "I am keeping that wording for my notes, it is right." },
  { fr: "Je confirme pour le délai : ça a pris presque deux ans dans mon cas.", en: "I can confirm on the timeline: it took nearly two years in my case." },
  { fr: "Merci d'avoir répondu sans minimiser.", en: "Thank you for answering without minimising it." },
];

export const COMMUNITIES: {
  slug: string; kind: string; visibility: string;
  name: Pair; description: Pair; rules: Pair | null; region: string | null; institution: string | null;
}[] = [
  {
    slug: "soutien-a-domicile-mtl", kind: "profession", visibility: "public",
    name: { fr: "Soutien à domicile – Montréal", en: "Home support – Montreal" },
    description: {
      fr: "Pour les personnes qui travaillent en soutien à domicile dans les CLSC de Montréal : organisation du travail, déplacements, documentation, et le reste.",
      en: "For people working in home support in Montreal CLSCs: how the work is organised, travel, documentation, and everything else.",
    },
    rules: {
      fr: "Aucune information permettant d'identifier une personne. Pas de conseil clinique individuel. On parle de pratique, pas de cas.",
      en: "No information that could identify anyone. No individual clinical advice. We discuss practice, not cases.",
    },
    region: "Montréal", institution: null,
  },
  {
    slug: "cepi-et-nouveaux-diplomes", kind: "profession", visibility: "public",
    name: { fr: "CEPI et nouvelles diplômées", en: "Nursing candidates and new graduates" },
    description: {
      fr: "Les premiers mois après le diplôme : examen, probation, premier quart seule, et toutes les questions qu'on n'ose pas poser sur le plancher.",
      en: "The first months after graduating: the exam, probation, the first shift alone, and all the questions you do not dare ask on the floor.",
    },
    rules: null, region: "Montréal", institution: null,
  },
  {
    slug: "stages-udem-sciences-inf", kind: "institution", visibility: "public",
    name: { fr: "Stages en sciences infirmières – UdeM", en: "Nursing placements – UdeM" },
    description: {
      fr: "Espace étudiant pour les stages en sciences infirmières à l'Université de Montréal : à quoi s'attendre, logistique, et entraide entre cohortes.",
      en: "A student space for nursing placements at Université de Montréal: what to expect, logistics, and help across cohorts.",
    },
    rules: null, region: "Montréal", institution: "Université de Montréal",
  },
  {
    slug: "travail-social-premiere-ligne", kind: "profession", visibility: "public",
    name: { fr: "Travail social de première ligne", en: "First-line social work" },
    description: {
      fr: "ARH, intervenantes psychosociales et travailleuses sociales en CLSC et en milieu communautaire. Charge de cas, frontières, et travail interdisciplinaire.",
      en: "Human relations officers, psychosocial workers and social workers in CLSCs and community settings. Caseloads, boundaries and interdisciplinary work.",
    },
    rules: null, region: "Montréal", institution: null,
  },
  {
    slug: "readaptation-mtl", kind: "profession", visibility: "public",
    name: { fr: "Réadaptation – Montréal", en: "Rehabilitation – Montreal" },
    description: {
      fr: "Physiothérapie, ergothérapie et réadaptation physique dans les établissements montréalais. Méthodes, équipement, et réalité des milieux.",
      en: "Physiotherapy, occupational therapy and physical rehabilitation in Montreal settings. Methods, equipment, and what the settings are actually like.",
    },
    rules: null, region: "Montréal", institution: null,
  },
  {
    slug: "sante-publique-montreal", kind: "research", visibility: "public",
    name: { fr: "Santé publique montréalaise", en: "Montreal public health" },
    description: {
      fr: "Données, programmes et politiques à l'échelle de l'île. Pour les gens qui travaillent en santé publique ou qui veulent y arriver.",
      en: "Data, programmes and policy at the scale of the island. For people working in public health or trying to get there.",
    },
    rules: null, region: "Montréal", institution: null,
  },
  {
    slug: "etudier-en-francais-langue-seconde", kind: "interest", visibility: "public",
    name: { fr: "Étudier et travailler en français langue seconde", en: "Studying and working in French as a second language" },
    description: {
      fr: "Pour celles et ceux qui étudient ou pratiquent en français sans que ce soit leur langue première. Vocabulaire, notes, examens, et la fatigue que ça demande.",
      en: "For people studying or practising in French when it is not their first language. Vocabulary, notes, exams, and the tiredness it takes.",
    },
    rules: null, region: "Montréal", institution: null,
  },
  {
    slug: "cegep-soins-infirmiers-mtl", kind: "regional", visibility: "public",
    name: { fr: "Soins infirmiers au cégep – Montréal", en: "College nursing – Montreal" },
    description: {
      fr: "Pour les étudiantes et étudiants en techniques de soins infirmiers dans les cégeps de l'île. Examens, stages, et la suite après le DEC.",
      en: "For students in college nursing programmes across the island. Exams, placements, and what comes after the diploma.",
    },
    rules: null, region: "Montréal", institution: null,
  },
  {
    slug: "quart-de-nuit", kind: "interest", visibility: "private",
    name: { fr: "Quart de nuit", en: "Night shift" },
    description: {
      fr: "Groupe privé pour les gens qui travaillent de nuit. Sommeil, vie sociale, sécurité, et le fait que personne d'autre ne comprend vraiment.",
      en: "A private group for people who work nights. Sleep, social life, safety, and the fact that nobody else really understands.",
    },
    rules: {
      fr: "Ce qui est dit ici reste ici. Aucune information identifiante. Ce n'est pas un espace de soutien en situation de crise.",
      en: "What is said here stays here. No identifying information. This is not a space for crisis support.",
    },
    region: "Montréal", institution: null,
  },
  {
    slug: "preceptrices-et-superviseurs", kind: "profession", visibility: "private",
    name: { fr: "Préceptrices et superviseurs de stage", en: "Preceptors and placement supervisors" },
    description: {
      fr: "Groupe privé pour les personnes qui encadrent des stagiaires. On y parle de pédagogie et de charge de travail, jamais d'un stagiaire en particulier.",
      en: "A private group for people supervising students. We discuss teaching and workload here, never a particular student.",
    },
    rules: {
      fr: "On ne nomme ni ne décrit aucun stagiaire. Si une situation doit être traitée, elle passe par votre établissement.",
      en: "No student is named or described. If a situation needs handling, it goes through your institution.",
    },
    region: "Montréal", institution: null,
  },
];

export const ANNOUNCEMENTS: { title: Pair; body: Pair }[] = [
  {
    title: { fr: "Rappel : aucune information identifiante", en: "Reminder: no identifying information" },
    body: {
      fr: "Un rappel amical puisque le groupe grandit. On peut parler de pratique, de méthode et de milieu. On ne décrit pas une personne précise, même sans son nom : un âge, une date et un établissement suffisent souvent à identifier quelqu'un. En cas de doute, écrivez la question de façon générale.",
      en: "A friendly reminder as the group grows. We can discuss practice, method and setting. We do not describe a specific person, even without a name: an age, a date and a site are often enough to identify someone. When in doubt, write the question in general terms.",
    },
  },
  {
    title: { fr: "Fil hebdomadaire des questions de stage", en: "Weekly placement questions thread" },
    body: {
      fr: "Chaque lundi, un fil est ouvert pour les questions de stage de la semaine. Les questions courtes et pratiques y sont bienvenues : horaires, transport, quoi apporter, à qui s'adresser.",
      en: "Every Monday a thread opens for the week's placement questions. Short, practical questions are welcome: schedules, transport, what to bring, who to ask.",
    },
  },
  {
    title: { fr: "Ce groupe n'est pas un service d'urgence", en: "This group is not an emergency service" },
    body: {
      fr: "Le groupe est un espace d'entraide entre pairs. Il ne remplace pas un service professionnel et il n'y a pas de surveillance en continu. Si vous ou quelqu'un d'autre êtes en danger immédiat, contactez les services d'urgence de votre région.",
      en: "This group is peer support. It does not replace a professional service and nobody is monitoring it continuously. If you or someone else is in immediate danger, contact your local emergency services.",
    },
  },
];

export const MENTORSHIP_GOALS: Pair[] = [
  {
    fr: "Je termine mon baccalauréat en avril et j'hésite entre l'hôpital et la première ligne. J'aimerais parler à quelqu'un qui a fait les deux pour comprendre ce que je gagne et ce que je perds dans chaque choix, plutôt que de me décider sur une impression de stage.",
    en: "I finish my bachelor's in April and I am torn between hospital and first-line work. I would like to talk to someone who has done both, to understand what I gain and lose either way instead of deciding on the impression a single placement left.",
  },
  {
    fr: "Mon objectif est concret : réussir l'examen professionnel au printemps tout en travaillant. Je cherche quelqu'un qui a vécu ça pour m'aider à bâtir un horaire réaliste et à ne pas tout abandonner à la troisième semaine.",
    en: "My goal is concrete: pass the licensing exam in the spring while working. I am looking for someone who has done that to help me build a realistic schedule and not abandon it in week three.",
  },
  {
    fr: "Je commence mon premier emploi en janvier et je sais déjà que je vais avoir du mal à demander de l'aide. J'aimerais un contact régulier, même court, avec quelqu'un à qui je peux poser les questions que je trouve gênantes.",
    en: "I start my first job in January and I already know I will struggle to ask for help. I would like regular contact, even brief, with someone I can ask the questions I find embarrassing.",
  },
  {
    fr: "J'ai un diplôme obtenu à l'étranger et je navigue l'équivalence en même temps que la francisation. Je cherche quelqu'un qui connaît ce parcours, surtout pour comprendre ce qui est normal et ce qui mérite qu'on s'inquiète.",
    en: "I have a degree from abroad and I am working through equivalence at the same time as improving my French. I am looking for someone who knows this route, mainly to understand what is normal and what is worth worrying about.",
  },
  {
    fr: "Je suis en deuxième année et je veux surtout arrêter d'avoir peur avant chaque stage. J'aimerais parler à quelqu'un qui se souvient de cette période et qui peut me dire comment il ou elle s'y est pris pour arriver préparé.",
    en: "I am in second year and mostly I want to stop being afraid before every placement. I would like to talk to someone who remembers that period and can tell me how they went about arriving prepared.",
  },
  {
    fr: "J'envisage un retour aux études à la maîtrise après sept ans de pratique et je ne sais pas si c'est réaliste avec deux enfants. Je cherche un point de vue honnête, pas un encouragement.",
    en: "I am considering going back for a master's after seven years of practice and I do not know whether it is realistic with two children. I am looking for an honest view, not encouragement.",
  },
];

export const MESSAGES: Pair[] = [
  { fr: "Bonjour ! J'ai vu votre publication sur le soutien à domicile. Est-ce que je peux vous poser deux questions ?", en: "Hello! I saw your post about home support. May I ask you two questions?" },
  { fr: "Bien sûr, allez-y. Je réponds parfois avec un jour de retard, mais je réponds.", en: "Of course, go ahead. Sometimes I answer a day late, but I do answer." },
  { fr: "Merci. Je commence un stage en CLSC en janvier et j'avoue que je ne sais pas du tout à quoi m'attendre.", en: "Thank you. I start a CLSC placement in January and honestly I have no idea what to expect." },
  { fr: "La première semaine, vous allez surtout observer et vous perdre dans les déplacements. C'est normal. Apportez de bonnes chaussures et un carnet papier.", en: "The first week you will mostly observe and get lost getting around. That is normal. Bring good shoes and a paper notebook." },
  { fr: "Est-ce que vous auriez quinze minutes cette semaine ? Je ne veux pas abuser de votre temps.", en: "Would you have fifteen minutes this week? I do not want to take up too much of your time." },
  { fr: "Oui, jeudi après 16 h ça me convient. Je vous préviens, je suis en voiture, donc ce sera au téléphone.", en: "Yes, Thursday after 4 p.m. works. Fair warning, I will be driving, so it will have to be a call." },
  { fr: "Parfait, merci beaucoup. Je prépare mes questions à l'avance pour ne pas gaspiller le temps.", en: "Perfect, thank you so much. I will prepare my questions in advance so we do not waste the time." },
  { fr: "On se reparle après votre première semaine ? Je suis curieuse de savoir ce qui vous a surpris.", en: "Shall we talk again after your first week? I am curious what surprised you." },
  { fr: "Merci encore pour jeudi. Ça m'a enlevé beaucoup de stress.", en: "Thanks again for Thursday. It took a lot of the stress away." },
  { fr: "Bonjour, est-ce que vous savez si le groupe sur le quart de nuit accepte encore des membres ?", en: "Hello, do you know whether the night shift group is still accepting members?" },
];

export const FEEDBACK: Pair[] = [
  {
    fr: "Trois rencontres courtes, toujours au téléphone, et chaque fois je raccrochais avec une chose concrète à faire. C'est exactement ce dont j'avais besoin.",
    en: "Three short calls, always by phone, and each time I hung up with one concrete thing to do. Exactly what I needed.",
  },
  {
    fr: "Posait de bonnes questions et arrivait préparée. Je n'ai jamais eu l'impression de perdre mon temps.",
    en: "Asked good questions and came prepared. I never felt my time was being wasted.",
  },
  {
    fr: "On a convenu dès le départ de ce que je ne pouvais pas faire, et ça a rendu le reste beaucoup plus simple.",
    en: "We agreed at the start on what I could not help with, and that made the rest much simpler.",
  },
];

/**
 * Short posts. A real feed is mostly brief: a line about a shift, a question, a small win. These
 * are kept separate from POSTS so the generator can mix long and short without one template being
 * reused dozens of times.
 */
export const SHORT_POSTS: { theme: Theme; category: string; needs?: Needs; body: Pair }[] = [
  { theme: "clsc_firstline", category: "general_discussion", body: { fr: "Cinq visites, deux annulations, un café renversé dans l'auto. Journée ordinaire en soutien à domicile.", en: "Five visits, two cancellations, one coffee spilled in the car. An ordinary day in home support." } },
  { theme: "clsc_firstline", category: "professional_advice", body: { fr: "Conseil tout simple : notez le code de la porte d'entrée dans votre carnet avant de sortir de l'auto, pas devant la porte sous la pluie.", en: "A very simple tip: write the entry code in your notebook before you leave the car, not at the door in the rain." } },
  { theme: "hospital_floor", category: "general_discussion", body: { fr: "Fin d'un quart de douze heures. Je vais dormir avant de penser à autre chose.", en: "End of a twelve-hour shift. I am going to sleep before thinking about anything else." } },
  { theme: "hospital_floor", category: "questions", body: { fr: "Est-ce que quelqu'un a une bonne façon de transmettre un rapport de fin de quart quand l'équipe qui arrive est en retard et pressée ?", en: "Does anyone have a good way to hand over at the end of a shift when the incoming team is late and rushed?" } },
  { theme: "placement", category: "academic_life", body: { fr: "Deuxième jour de stage et j'ai enfin trouvé où sont les draps. Petites victoires.", en: "Second day of placement and I finally found where the linens are kept. Small victories." } },
  { theme: "placement", category: "questions", body: { fr: "Question bête : est-ce qu'on apporte son lunch ou il y a une cafétéria dans la plupart des CLSC ?", en: "Silly question: do you bring your lunch, or is there a cafeteria in most CLSCs?" } },
  { theme: "exam", category: "academic_life", body: { fr: "Trois semaines avant l'examen. Si quelqu'un veut un partenaire d'étude en ligne le soir, écrivez-moi.", en: "Three weeks before the exam. If anyone wants an online study partner in the evenings, write to me." } },
  { theme: "exam", category: "personal_achievement", body: { fr: "Réussi. Je n'y croyais pas en sortant de la salle.", en: "Passed. I did not believe it when I walked out of the room." } },
  { theme: "newgrad", category: "career_journey", body: { fr: "Premier quart sans préceptrice à côté de moi. J'ai survécu et j'ai même aimé ça.", en: "First shift without a preceptor beside me. I survived and I even enjoyed it." } },
  { theme: "burnout", category: "general_discussion", needs: "experienced", body: { fr: "Je prends deux semaines de vacances pour la première fois en trois ans. C'est tout, c'est mon message.", en: "I am taking two weeks off for the first time in three years. That is it, that is my post." } },
  { theme: "interdisciplinary", category: "professional_advice", body: { fr: "Apprenez le nom des gens des autres disciplines dans votre équipe. Ça rend tout le reste plus facile.", en: "Learn the names of the people from other disciplines on your team. It makes everything else easier." } },
  { theme: "research", category: "research_knowledge", body: { fr: "Je cherche de la littérature sur l'accès aux services de première ligne dans les quartiers à forte immigration. Suggestions bienvenues.", en: "I am looking for literature on access to first-line services in neighbourhoods with high immigration. Suggestions welcome." } },
  { theme: "teaching", category: "academic_life", body: { fr: "Correction de 84 travaux terminée. Une pensée pour ceux qui ont écrit leur introduction à 3 h du matin : ça se voit.", en: "Done marking 84 assignments. A thought for those who wrote their introduction at 3 a.m.: it shows." } },
  { theme: "career", category: "career_journey", body: { fr: "J'ai posé ma candidature pour un poste que je ne me sentais pas prête à avoir. On verra.", en: "I applied for a job I did not feel ready to hold. We will see." } },
  { theme: "milestone", category: "personal_achievement", needs: "experienced", body: { fr: "Dix ans dans le même CLSC aujourd'hui. Je n'aurais pas parié là-dessus à la sortie de l'école.", en: "Ten years in the same CLSC today. I would not have bet on that when I left school." } },
  { theme: "language", category: "questions", body: { fr: "Existe-t-il un lexique français-anglais des termes de soins à domicile ? Je passe mes journées à traduire mentalement.", en: "Is there a French-English glossary of home-care terms? I spend my days translating in my head." } },
];

export const MORE_COMMENTS: Pair[] = [
  { fr: "Je vis la même chose dans mon équipe.", en: "The same thing happens in my team." },
  { fr: "Merci, c'est utile et concret.", en: "Thank you, that is useful and concrete." },
  { fr: "Est-ce que ça marche aussi en CHSLD ?", en: "Does that work in long-term care too?" },
  { fr: "Je n'y avais jamais pensé comme ça.", en: "I had never thought about it that way." },
  { fr: "Félicitations, c'est mérité.", en: "Congratulations, this is well earned." },
  { fr: "J'ai eu le même réflexe à mes débuts.", en: "I had the same reflex when I started." },
  { fr: "Bonne chance, tu vas être correcte.", en: "Good luck, you will be fine." },
  { fr: "On en parle rarement et ça fait du bien de le lire.", en: "This is rarely discussed and it is good to read." },
  { fr: "Je vais en parler à mon équipe cette semaine.", en: "I will bring this up with my team this week." },
  { fr: "Oui, et ça empire en fin d'année financière.", en: "Yes, and it gets worse at the end of the fiscal year." },
  { fr: "Est-ce que tu aurais une référence là-dessus ?", en: "Would you have a reference for that?" },
  { fr: "C'est exactement pour ça que je suis ici.", en: "This is exactly why I am here." },
];
