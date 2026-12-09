/**
 * Everything the Montreal members do: posts, comments, likes, connections, follows, saved items,
 * communities, forums, mentorship, messaging and verification requests.
 *
 * This is expressed as an ORDERED LIST OF OPERATIONS, not as a pile of rows, because the schema
 * does not let a client write most of this directly:
 *
 *   insert  a table that has an RLS insert policy, written as the acting member
 *           (posts, comments, likes, connections, follows, blocks, saved items, communities,
 *            public community joins, join requests, announcements, forum votes and follows,
 *            mentor listings and availability, mentorship requests, feedback, messages)
 *   call    a security definer function, the only way the row can exist at all
 *           (forum content and its anonymity record, conversations and participants, join-request
 *            decisions, role changes, mentorship decisions and status, verification steps)
 *   update  a column the member is allowed to change on a row they own (accepting an answer)
 *
 * Deliberately NOT generated: `notifications`. There is no insert grant on that table; every row
 * comes from a trigger. Generating them would be inventing rows the product cannot produce, and
 * they will appear on their own as these operations run.
 *
 * Each operation names the member who performs it (`as`) and the time it happened (`at`). Entities
 * get a local id (`bind`) that later operations reference as `{ ref: "..." }`; members are
 * referenced as `{ member: "<slug>" }`. Nothing here is a uuid: the applier assigns those.
 */
import {
  ANNOUNCEMENTS, COMMENTS, COMMUNITIES, FEEDBACK, FORUM_ANSWERS, FORUM_QUESTIONS, FORUM_REPLIES,
  MENTORSHIP_GOALS, MESSAGES, MORE_COMMENTS, POSTS, SHORT_POSTS,
  type Needs, type Pair, type Theme,
} from "./content.ts";

export type Actor = {
  slug: string;
  lang: "fr" | "en";
  g: "f" | "m";
  memberType: string;
  stage: string;
  field: string;
  /** clsc, hospital, chsld, ... or null for a member with no workplace in the dataset. */
  settingKind: string | null;
  /** academic_institutions.slug, when the member's school is one the registry knows. */
  institutionSlug: string | null;
  isStudent: boolean;
  mentor: boolean;
  seeking: boolean;
};

export type Ref = { ref: string } | { member: string } | { refs: string[] } | { members: string[] };
export type Arg = string | number | boolean | null | Ref;

export type Operation =
  | { op: "insert"; table: string; as: string; at: string; row: Record<string, Arg | Arg[]>; bind?: string }
  | { op: "call"; fn: string; as: string; at: string; args: Arg[]; bind?: string }
  | { op: "update"; table: string; as: string; at: string; where: Record<string, Arg>; set: Record<string, Arg> };

export type Rng = {
  pick: <T>(xs: readonly T[]) => T;
  some: <T>(xs: readonly T[], n: number) => T[];
  chance: (p: number) => boolean;
  int: (lo: number, hi: number) => number;
  /** An ISO timestamp n days before "now". */
  daysAgoIso: (n: number) => string;
};

const text = (p: Pair, a: Actor) => p[a.lang];

/** Does the member have the career behind them that the line claims? */
const meets = (needs: Needs | undefined, a: Actor): boolean => {
  switch (needs) {
    case undefined: return true;
    case "experienced": return a.stage === "mid_career" || a.stage === "senior";
    case "senior": return a.stage === "senior";
    case "student": return a.isStudent;
    // Finishing a degree: a graduate student or someone who just left one.
    case "graduating": return a.memberType === "graduate_student" || a.memberType === "recent_graduate";
  }
};

/** Who could plausibly have written a post on a given theme. */
const eligible = (theme: Theme, a: Actor): boolean => {
  switch (theme) {
    case "clsc_firstline": return a.settingKind === "clsc";
    case "hospital_floor": return a.settingKind === "hospital" || a.settingKind === "chsld";
    case "placement": return a.isStudent;
    case "exam": return a.isStudent || a.stage === "new_graduate" || a.memberType === "recent_graduate";
    case "newgrad": return a.stage === "new_graduate" || a.memberType === "recent_graduate" || a.stage === "early_career";
    case "burnout": return !a.isStudent;
    case "interdisciplinary": return !a.isStudent;
    case "research": return a.memberType === "researcher" || a.settingKind === "research_centre" || a.field === "public_health";
    case "teaching": return a.memberType === "educator";
    case "career": return !a.isStudent;
    case "milestone": return true;
    case "language": return true;
  }
};

export function buildActivity(actors: Actor[], rng: Rng) {
  const { pick, some, chance, int, daysAgoIso } = rng;
  const ops: Operation[] = [];
  /** Local ids, so the preview can show what exists and the applier can wire foreign keys. */
  let n = 0;
  const id = (prefix: string) => `${prefix}_${String(++n).padStart(4, "0")}`;

  const bySlug = new Map(actors.map((a) => [a.slug, a]));
  const students = actors.filter((a) => a.isStudent);
  const workers = actors.filter((a) => !a.isStudent);
  const clsc = actors.filter((a) => a.settingKind === "clsc");
  const mentorsPool = actors.filter((a) => a.mentor && !a.isStudent && a.stage !== "student");
  const seekers = actors.filter((a) => a.seeking);

  // ===========================================================================================
  // Connections and follows
  // ===========================================================================================
  // Pairs are unique in either direction (the unique index is on least/greatest), so track them.
  const pairKey = (x: string, y: string) => [x, y].sort().join("|");
  const connected = new Set<string>();
  const connectionsOf = new Map<string, string[]>();
  const link = (x: string, y: string) => {
    connectionsOf.set(x, [...(connectionsOf.get(x) ?? []), y]);
    connectionsOf.set(y, [...(connectionsOf.get(y) ?? []), x]);
  };

  /** People most likely to know each other: same school, same workplace, same field. */
  const neighbours = (a: Actor) =>
    actors.filter(
      (b) =>
        b.slug !== a.slug &&
        ((a.institutionSlug && b.institutionSlug === a.institutionSlug) ||
          (a.settingKind && b.settingKind === a.settingKind) ||
          b.field === a.field),
    );

  for (const a of actors) {
    const pool = neighbours(a);
    if (!pool.length) continue;
    for (const b of some(pool, int(1, 5))) {
      const key = pairKey(a.slug, b.slug);
      if (connected.has(key)) continue;
      connected.add(key);
      const at = daysAgoIso(int(5, 380));
      const connId = id("conn");
      // A request is always created pending: `status` is not an insertable column, only an
      // updatable one, and only the addressee may change it. So an accepted connection is two
      // operations, exactly as it is in the product.
      ops.push({
        op: "insert", table: "connections", as: a.slug, at, bind: connId,
        row: { requester_id: { member: a.slug }, addressee_id: { member: b.slug } },
      });
      // Most requests were accepted; a handful are still waiting.
      if (chance(0.82)) {
        ops.push({
          op: "update", table: "connections", as: b.slug, at: daysAgoIso(int(3, 370)),
          where: { id: { ref: connId } },
          set: { status: "accepted" },
        });
        link(a.slug, b.slug);
      }
    }
  }

  // Follows are one-way and need no agreement, so they skew towards the people who post.
  const followed = new Set<string>();
  for (const a of actors) {
    const pool = actors.filter((b) => b.slug !== a.slug && (b.mentor || b.memberType === "educator" || b.memberType === "researcher" || !b.isStudent));
    for (const b of some(pool, int(0, 4))) {
      const key = `${a.slug}>${b.slug}`;
      if (followed.has(key)) continue;
      followed.add(key);
      ops.push({
        op: "insert", table: "follows", as: a.slug, at: daysAgoIso(int(3, 340)),
        row: { follower_id: { member: a.slug }, followee_id: { member: b.slug } },
      });
    }
  }

  // Two blocks, so the dataset exercises the hiding rules. A block is private to the blocker and
  // the product never tells the blocked member, which is the behaviour worth having data for.
  // It also stops writes in BOTH directions, so later operations have to avoid these pairs.
  const blocked = new Set<string>();
  const blockPairs = some(actors, 4);
  for (let i = 0; i + 1 < blockPairs.length; i += 2) {
    ops.push({
      op: "insert", table: "member_blocks", as: blockPairs[i].slug, at: daysAgoIso(int(20, 200)),
      row: { blocker_id: { member: blockPairs[i].slug }, blocked_id: { member: blockPairs[i + 1].slug } },
    });
    blocked.add(pairKey(blockPairs[i].slug, blockPairs[i + 1].slug));
  }
  const isBlocked = (x: string, y: string) => blocked.has(pairKey(x, y));

  // ===========================================================================================
  // Communities
  // ===========================================================================================
  type Com = { localId: string; slug: string; visibility: string; owner: string; moderators: string[]; members: string[] };
  const communities: Com[] = [];

  /** Who fits a community, so its membership is not random. */
  const audienceFor = (slug: string): Actor[] => {
    switch (slug) {
      case "soutien-a-domicile-mtl": return clsc;
      case "cepi-et-nouveaux-diplomes": return actors.filter((a) => a.stage === "new_graduate" || a.memberType === "recent_graduate" || a.isStudent);
      case "stages-udem-sciences-inf": return actors.filter((a) => a.institutionSlug === "udem");
      case "travail-social-premiere-ligne": return actors.filter((a) => a.field === "social_work");
      case "readaptation-mtl": return actors.filter((a) => ["physiotherapy", "occupational_therapy"].includes(a.field) || a.settingKind === "rehab");
      case "sante-publique-montreal": return actors.filter((a) => a.field === "public_health" || a.memberType === "researcher" || a.settingKind === "public_health");
      case "etudier-en-francais-langue-seconde": return actors.filter((a) => a.lang === "en" || chance(0.2));
      case "cegep-soins-infirmiers-mtl": return actors.filter((a) => a.isStudent && a.field === "nursing");
      case "quart-de-nuit": return actors.filter((a) => a.settingKind === "hospital" || a.settingKind === "chsld");
      case "preceptrices-et-superviseurs": return actors.filter((a) => a.mentor || a.memberType === "educator");
      default: return actors;
    }
  };

  for (const c of COMMUNITIES) {
    const audience = audienceFor(c.slug).filter((a) => !a.isStudent || c.slug.includes("stage") || c.slug.includes("cegep") || c.slug.includes("cepi") || c.slug.includes("francais"));
    const pool = audience.length >= 6 ? audience : audienceFor(c.slug);
    if (pool.length < 3) continue;
    // The owner of a private group for supervisors should not be a student, and so on; the
    // audience filter already settles that, so the first pick is good enough.
    const owner = pick(pool.filter((a) => !a.isStudent).length ? pool.filter((a) => !a.isStudent) : pool);
    const localId = id("com");
    const createdAt = daysAgoIso(int(120, 420));
    ops.push({
      op: "insert", table: "communities", as: owner.slug, at: createdAt, bind: localId,
      row: {
        slug: c.slug,
        name: text(c.name, owner),
        description: text(c.description, owner),
        kind: c.kind,
        visibility: c.visibility,
        rules: c.rules ? text(c.rules, owner) : null,
        institution: c.institution,
        region_label: c.region,
        country: "CA",
        created_by: { member: owner.slug },
      },
    });
    // The owner's membership row is written by a trigger on insert, so it is not generated here.

    const com: Com = { localId, slug: c.slug, visibility: c.visibility, owner: owner.slug, moderators: [], members: [owner.slug] };

    const joiners = some(pool.filter((a) => a.slug !== owner.slug), Math.min(pool.length - 1, int(8, 22)));
    for (const j of joiners) {
      const at = daysAgoIso(int(5, 115));
      if (c.visibility === "public") {
        ops.push({
          op: "insert", table: "community_members", as: j.slug, at,
          row: { community_id: { ref: localId }, user_id: { member: j.slug } },
        });
        com.members.push(j.slug);
      } else {
        // A private community cannot be joined directly: the member asks and a moderator decides.
        const reqId = id("creq");
        ops.push({
          op: "insert", table: "community_requests", as: j.slug, at, bind: reqId,
          row: {
            community_id: { ref: localId },
            user_id: { member: j.slug },
            message: j.lang === "fr" ? "Je travaille de nuit depuis deux ans et j'aimerais me joindre au groupe." : "I have worked nights for two years and would like to join the group.",
          },
        });
        if (chance(0.75)) {
          ops.push({ op: "call", fn: "decide_join_request", as: owner.slug, at: daysAgoIso(int(2, 100)), args: [{ ref: reqId }, true] });
          com.members.push(j.slug);
        }
        // The rest stay pending on purpose, so the moderation queue is not empty.
      }
    }
    // Moderators are promoted by the owner, through the function that checks the caller's role and
    // writes the append-only audit log; a direct update is not allowed. They have to be members
    // already, so they are chosen from the people who actually joined -- picking them earlier gave
    // a private community moderators with no membership row.
    const joined = com.members.filter((x) => x !== com.owner && !bySlug.get(x)!.isStudent);
    for (const mod of some(joined, Math.min(joined.length, int(1, 2)))) {
      com.moderators.push(mod);
      ops.push({
        op: "call", fn: "set_community_role", as: owner.slug, at: daysAgoIso(int(10, 110)),
        args: [{ ref: localId }, { member: mod }, "moderator"],
      });
    }
    communities.push(com);
  }

  // Announcements, written by an owner or moderator.
  for (const com of some(communities, 5)) {
    const a = ANNOUNCEMENTS[int(0, ANNOUNCEMENTS.length - 1)];
    const author = bySlug.get(com.owner)!;
    ops.push({
      op: "insert", table: "community_announcements", as: author.slug, at: daysAgoIso(int(4, 90)),
      row: {
        community_id: { ref: com.localId },
        author_id: { member: author.slug },
        title: text(a.title, author),
        body: text(a.body, author),
      },
    });
  }

  // ===========================================================================================
  // Posts, comments, likes, saved items
  // ===========================================================================================
  type PostRef = { localId: string; author: string; community: Com | null };
  const posts: PostRef[] = [];

  /** Emit one post per language for a template, from a member who could plausibly have written it. */
  const emitPost = (theme: Theme, category: string, needs: Needs | undefined, body: Pair, lang: "fr" | "en", community: Com | null) => {
    let pool = actors.filter((a) => a.lang === lang && eligible(theme, a) && meets(needs, a));
    if (community) pool = pool.filter((a) => community.members.includes(a.slug));
    if (!pool.length) return;
    const author = pick(pool);
    const localId = id("post");
    ops.push({
      op: "insert", table: "posts", as: author.slug, at: daysAgoIso(int(1, 210)), bind: localId,
      row: {
        author_id: { member: author.slug },
        category,
        body: body[lang],
        community_id: community ? { ref: community.localId } : null,
      },
    });
    posts.push({ localId, author: author.slug, community });
  };

  const templates = [...POSTS, ...SHORT_POSTS];
  templates.forEach((t, i) => {
    // Roughly a fifth of the posts belong to a community rather than the home feed, which is what
    // the schema allows (posts.community_id) and what the home feed filters out.
    const inCommunity = i % 5 === 2 ? communities.find((c) => c.members.length > 6) ?? null : null;
    emitPost(t.theme, t.category, t.needs, t.body, "fr", inCommunity);
    emitPost(t.theme, t.category, t.needs, t.body, "en", inCommunity);
  });

  const commentBank = [...COMMENTS, ...MORE_COMMENTS];
  const likeKeys = new Set<string>();
  for (const p of posts) {
    // Who can see, comment on and like this post. A community post is readable only by members.
    const audience = p.community ? actors.filter((a) => p.community!.members.includes(a.slug)) : actors;
    if (chance(0.72)) {
      for (const c of some(audience.filter((a) => a.slug !== p.author), int(1, 4))) {
        ops.push({
          op: "insert", table: "post_comments", as: c.slug, at: daysAgoIso(int(1, 180)),
          row: { post_id: { ref: p.localId }, author_id: { member: c.slug }, body: text(pick(commentBank), c) },
        });
      }
    }
    for (const l of some(audience.filter((a) => a.slug !== p.author), int(2, Math.min(audience.length - 1, 14)))) {
      const key = `${p.localId}|${l.slug}`;
      if (likeKeys.has(key)) continue;
      likeKeys.add(key);
      ops.push({
        op: "insert", table: "post_likes", as: l.slug, at: daysAgoIso(int(1, 180)),
        row: { post_id: { ref: p.localId }, user_id: { member: l.slug } },
      });
    }
  }

  // Saved items. Private to the member; only the home feed's posts are saved here, because saving
  // a community post would be saving something only that community can read.
  const savedKeys = new Set<string>();
  for (const a of actors) {
    for (const p of some(posts.filter((x) => !x.community && x.author !== a.slug), int(0, 3))) {
      const key = `${a.slug}|post|${p.localId}`;
      if (savedKeys.has(key)) continue;
      savedKeys.add(key);
      ops.push({
        op: "insert", table: "saved_items", as: a.slug, at: daysAgoIso(int(1, 150)),
        row: { user_id: { member: a.slug }, item_type: "post", item_id: { ref: p.localId } },
      });
    }
  }

  // ===========================================================================================
  // Forums
  // ===========================================================================================
  // Questions, answers and replies exist ONLY through these functions, which write the content row
  // and (for anonymous content) the forum_identity row in one transaction. An anonymous row has
  // author_id = null and the writer is recorded nowhere else.
  type AnswerRef = { localId: string; writer: string; question: string };
  const answers: AnswerRef[] = [];
  const questions: { localId: string; asker: string; anonymous: boolean }[] = [];

  FORUM_QUESTIONS.forEach((q, i) => {
    // Pick an asker whose situation fits the question.
    const wantsStudent = ["clinical-education", "study-and-exams"].includes(q.topic);
    const pool = wantsStudent && students.length ? students : q.topic === "teaching-and-mentoring" ? mentorsPool.concat(actors.filter((a) => a.memberType === "educator")) : workers;
    const asker = pick(pool.length ? pool : actors);
    const localId = id("q");
    ops.push({
      op: "call", fn: "ask_question", as: asker.slug, at: daysAgoIso(int(3, 200)), bind: localId,
      // p_topic, p_kind, p_title, p_body, p_anonymous, p_confirmed
      args: [q.topic, q.kind, text(q.title, asker), text(q.body, asker), q.anonymous, true],
    });
    questions.push({ localId, asker: asker.slug, anonymous: q.anonymous });

    // One to four answers, mostly from people further along.
    const answerPool = actors.filter((a) => a.slug !== asker.slug && !a.isStudent);
    for (const w of some(answerPool, int(1, 4))) {
      const anon = chance(0.2);
      const aid = id("ans");
      ops.push({
        op: "call", fn: "post_answer", as: w.slug, at: daysAgoIso(int(2, 190)), bind: aid,
        args: [{ ref: localId }, text(FORUM_ANSWERS[(i + answers.length) % FORUM_ANSWERS.length], w), anon],
      });
      answers.push({ localId: aid, writer: w.slug, question: localId });

      // Replies under the answer.
      for (const r of some(actors.filter((a) => a.slug !== w.slug), int(0, 2))) {
        ops.push({
          op: "call", fn: "post_reply", as: r.slug, at: daysAgoIso(int(1, 180)),
          args: [{ ref: aid }, text(pick(FORUM_REPLIES), r), chance(0.15)],
        });
      }
    }
  });

  // Helpful votes and question follows: ordinary rows with insert policies.
  const voteKeys = new Set<string>();
  for (const ans of answers) {
    for (const v of some(actors.filter((a) => a.slug !== ans.writer), int(0, 6))) {
      const key = `${ans.localId}|${v.slug}`;
      if (voteKeys.has(key)) continue;
      voteKeys.add(key);
      ops.push({
        op: "insert", table: "forum_votes", as: v.slug, at: daysAgoIso(int(1, 170)),
        row: { answer_id: { ref: ans.localId }, user_id: { member: v.slug } },
      });
    }
  }
  const followKeys = new Set<string>();
  for (const q of questions) {
    for (const f of some(actors, int(1, 5))) {
      const key = `${q.localId}|${f.slug}`;
      if (followKeys.has(key)) continue;
      followKeys.add(key);
      ops.push({
        op: "insert", table: "forum_follows", as: f.slug, at: daysAgoIso(int(1, 180)),
        row: { question_id: { ref: q.localId }, user_id: { member: f.slug } },
      });
    }
  }

  // Accepting an answer is an update the asker is allowed to make. For an anonymous question the
  // policy resolves the asker through forum_identity, so the operation still acts as that member.
  for (const q of questions) {
    const own = answers.filter((a) => a.question === q.localId);
    if (!own.length || !chance(0.5)) continue;
    ops.push({
      op: "update", table: "forum_questions", as: q.asker, at: daysAgoIso(int(1, 160)),
      where: { id: { ref: q.localId } },
      set: { accepted_answer_id: { ref: pick(own).localId } },
    });
  }

  // Saved forum content, the other two saved_items types.
  for (const a of some(actors, 24)) {
    const q = pick(questions);
    ops.push({
      op: "insert", table: "saved_items", as: a.slug, at: daysAgoIso(int(1, 140)),
      row: { user_id: { member: a.slug }, item_type: "forum_question", item_id: { ref: q.localId } },
    });
  }
  for (const a of some(actors, 18)) {
    const ans = pick(answers);
    if (ans.writer === a.slug) continue;
    ops.push({
      op: "insert", table: "saved_items", as: a.slug, at: daysAgoIso(int(1, 140)),
      row: { user_id: { member: a.slug }, item_type: "forum_answer", item_id: { ref: ans.localId } },
    });
  }

  // ===========================================================================================
  // Mentorship
  // ===========================================================================================
  // Expertise, experience and organisation are self-declared. `acknowledged` is the mentor's
  // confirmation that this is not a clinical supervision listing; the schema will not accept false.
  const EXPERTISE: Record<string, Pair> = {
    nursing: { fr: "Soins infirmiers de première ligne et transition études-travail", en: "First-line nursing and the move from school to work" },
    social_work: { fr: "Intervention psychosociale en CLSC et travail interdisciplinaire", en: "Psychosocial work in a CLSC and interdisciplinary practice" },
    psychology: { fr: "Évaluation psychologique et parcours vers la pratique", en: "Psychological assessment and the route into practice" },
    physiotherapy: { fr: "Réadaptation en milieu hospitalier et à domicile", en: "Rehabilitation in hospital and at home" },
    occupational_therapy: { fr: "Évaluation à domicile et adaptation du milieu de vie", en: "Home assessment and adapting the living environment" },
    public_health: { fr: "Santé publique, données et évaluation de programme", en: "Public health, data and programme evaluation" },
    other: { fr: "Parcours professionnel en santé et services sociaux", en: "Career paths in health and social services" },
  };
  const TOPIC_POOL = [
    "Transition études-travail", "Préparation aux stages", "Premier emploi", "Examen professionnel",
    "Choix de spécialité", "Retour aux études", "Équivalences et immigration", "Équilibre travail-études",
    "Travail de nuit", "Documentation clinique",
  ];
  const mentors: { slug: string; capacity: number; taken: number; accepting: boolean }[] = [];
  for (const m of mentorsPool) {
    const years = m.stage === "senior" ? int(12, 25) : m.stage === "mid_career" ? int(6, 14) : int(2, 6);
    const capacity = int(1, 4);
    // A mentor who has paused their listing cannot be asked: the insert policy requires `accepting`.
    const accepting = chance(0.85);
    const bio = m.lang === "fr"
      ? `Je travaille en santé et services sociaux depuis ${years} ans, surtout ${m.settingKind === "clsc" ? "en première ligne" : "en établissement"}. Je ne suis pas superviseur${m.g === "f" ? "e" : ""} clinique : ce que je peux offrir, c'est du temps pour parler du métier, des choix de parcours et de ce que personne ne dit en classe.`
      : `I have worked in health and social services for ${years} years, mostly ${m.settingKind === "clsc" ? "in first-line care" : "in institutions"}. I am not a clinical supervisor: what I can offer is time to talk about the work, about choices along the way, and about what nobody says in class.`;
    ops.push({
      op: "insert", table: "mentor_profiles", as: m.slug, at: daysAgoIso(int(30, 300)),
      row: {
        user_id: { member: m.slug },
        bio: bio.slice(0, 1200),
        expertise: text(EXPERTISE[m.field] ?? EXPERTISE.other, m).slice(0, 200),
        experience_years: years,
        organization: null,
        topics: some(TOPIC_POOL, int(2, 5)),
        languages: m.lang === "fr" ? (chance(0.6) ? ["Français", "Anglais"] : ["Français"]) : ["English", "Français"],
        capacity,
        session_formats: some(["video", "phone", "chat", "in_person"], int(1, 3)),
        accepting,
        acknowledged: true,
      },
    });
    mentors.push({ slug: m.slug, capacity, taken: 0, accepting });
    // Weekly windows, internal to the product: there is no calendar integration.
    for (const weekday of some([0, 1, 2, 3, 4, 5, 6], int(1, 3))) {
      const start = int(8, 19) * 60;
      ops.push({
        op: "insert", table: "mentor_availability", as: m.slug, at: daysAgoIso(int(20, 280)),
        row: { mentor_id: { member: m.slug }, weekday, start_minute: start, end_minute: start + int(1, 3) * 60, timezone: "America/Toronto" },
      });
    }
  }

  // Requests, then the mentor's decision through the function (which also opens the conversation).
  const mentorships: { localId: string; mentor: string; mentee: string; status: string }[] = [];
  const requestedPairs = new Set<string>();
  /** Decided by position rather than by dice, so every status the schema allows is present. */
  const OUTCOMES = ["accept", "accept", "accept", "decline", "pending"] as const;
  const STATUSES = ["active", "active", "completed", "paused", "completed", "ended"] as const;
  let accepted = 0;
  const menteePool = seekers.concat(students.filter((s) => !seekers.some((k) => k.slug === s.slug)));
  for (const [i, mentee] of some(menteePool, Math.min(24, menteePool.length)).entries()) {
    const open = mentors.filter((x) => x.accepting && x.slug !== mentee.slug && !isBlocked(x.slug, mentee.slug));
    if (!open.length) continue;
    const mentor = pick(open);
    const key = `${mentee.slug}>${mentor.slug}`;
    if (requestedPairs.has(key)) continue;
    requestedPairs.add(key);
    const reqId = id("mreq");
    ops.push({
      op: "insert", table: "mentorship_requests", as: mentee.slug, at: daysAgoIso(int(10, 240)), bind: reqId,
      row: {
        mentee_id: { member: mentee.slug },
        mentor_id: { member: mentor.slug },
        goals: text(pick(MENTORSHIP_GOALS), mentee),
        preferred_format: pick(["video", "phone", "chat", "in_person"]),
      },
    });
    // decide_mentorship_request refuses an accept that would exceed the capacity the mentor set,
    // so the dataset has to respect it too rather than generate a call that fails.
    const outcome = OUTCOMES[i % OUTCOMES.length] === "accept" && mentor.taken >= mentor.capacity
      ? "pending"
      : OUTCOMES[i % OUTCOMES.length];
    if (outcome === "accept") {
      mentor.taken += 1;
      const msId = id("ship");
      ops.push({
        op: "call", fn: "decide_mentorship_request", as: mentor.slug, at: daysAgoIso(int(5, 230)), bind: msId,
        args: [{ ref: reqId }, true, null],
      });
      // Only the mentor may pause or resume; either side may finish.
      const status = STATUSES[accepted++ % STATUSES.length];
      if (status !== "active") {
        ops.push({
          op: "call", fn: "set_mentorship_status",
          as: status === "paused" ? mentor.slug : pick([mentor.slug, mentee.slug]),
          at: daysAgoIso(int(2, 60)), args: [{ ref: msId }, status],
        });
      }
      mentorships.push({ localId: msId, mentor: mentor.slug, mentee: mentee.slug, status });
    } else if (outcome === "decline") {
      ops.push({
        op: "call", fn: "decide_mentorship_request", as: mentor.slug, at: daysAgoIso(int(5, 230)),
        args: [
          { ref: reqId }, false,
          bySlug.get(mentor.slug)!.lang === "fr"
            ? "Merci d'avoir écrit. Je suis à pleine capacité en ce moment, mais n'hésitez pas à redemander dans quelques mois."
            : "Thank you for writing. I am at capacity right now, but do ask again in a few months.",
        ],
      });
    }
    // The "pending" share is left undecided, so the mentor's queue is not empty.
  }

  // Feedback exists only on a finished mentorship and is private to the two people.
  for (const ms of mentorships.filter((x) => x.status === "completed")) {
    for (const [k, who] of [ms.mentee, ms.mentor].entries()) {
      // The mentee always leaves a note; the mentor sometimes does. Feedback is private to the two.
      if (k === 1 && !chance(0.6)) continue;
      const a = bySlug.get(who)!;
      ops.push({
        op: "insert", table: "mentorship_feedback", as: who, at: daysAgoIso(int(1, 40)),
        row: { mentorship_id: { ref: ms.localId }, author_id: { member: who }, rating: int(4, 5), comment: text(pick(FEEDBACK), a) },
      });
    }
  }

  // ===========================================================================================
  // Messaging
  // ===========================================================================================
  // A conversation and its participants exist only through these functions. A first message to
  // someone who is not a connection leaves them "pending": a message request.
  const conversations: { localId: string; members: string[] }[] = [];

  // Conversations between people who are already connected.
  const connectedPairs = [...connected].filter((k) => {
    const [x, y] = k.split("|");
    return (connectionsOf.get(x) ?? []).includes(y);
  });
  for (const key of some(connectedPairs, Math.min(20, connectedPairs.length))) {
    const [x, y] = key.split("|");
    const a = bySlug.get(x)!;
    const b = bySlug.get(y)!;
    const convId = id("conv");
    const opened = int(5, 180);
    ops.push({
      op: "call", fn: "start_direct_conversation", as: a.slug, at: daysAgoIso(opened), bind: convId,
      args: [{ member: b.slug }, text(MESSAGES[0], a)],
    });
    conversations.push({ localId: convId, members: [a.slug, b.slug] });
    // The rest of the exchange: ordinary message rows, alternating.
    const turns = int(2, 8);
    for (let t = 1; t <= turns; t++) {
      const sender = t % 2 === 1 ? b : a;
      ops.push({
        op: "insert", table: "messages", as: sender.slug, at: daysAgoIso(Math.max(1, opened - t)),
        row: { conversation_id: { ref: convId }, sender_id: { member: sender.slug }, body: text(MESSAGES[t % MESSAGES.length], sender) },
      });
    }
  }

  // Message requests: a first message to a non-connection. One accepted, one declined, one left
  // pending, which is the state the recipient's inbox should be able to show.
  const strangers = actors.filter((a) => !a.isStudent);
  for (const [i, student] of some(students, 3).entries()) {
    const target = pick(strangers.filter((s) => !(connectionsOf.get(student.slug) ?? []).includes(s.slug)));
    if (!target) continue;
    const convId = id("conv");
    const at = daysAgoIso(int(4, 90));
    ops.push({
      op: "call", fn: "start_direct_conversation", as: student.slug, at, bind: convId,
      args: [{ member: target.slug }, text(MESSAGES[0], student)],
    });
    if (i === 0) {
      ops.push({ op: "call", fn: "respond_to_message_request", as: target.slug, at: daysAgoIso(int(2, 80)), args: [{ ref: convId }, true] });
      conversations.push({ localId: convId, members: [student.slug, target.slug] });
      ops.push({
        op: "insert", table: "messages", as: target.slug, at: daysAgoIso(int(1, 70)),
        row: { conversation_id: { ref: convId }, sender_id: { member: target.slug }, body: text(MESSAGES[1], target) },
      });
    } else if (i === 1) {
      ops.push({ op: "call", fn: "respond_to_message_request", as: target.slug, at: daysAgoIso(int(2, 80)), args: [{ ref: convId }, false] });
    }
    // i === 2 stays pending.
  }

  // Group conversations, made only from the creator's own connections.
  for (const creator of some(actors, 12)) {
    const mine = (connectionsOf.get(creator.slug) ?? []).filter((s) => bySlug.has(s));
    if (mine.length < 2) continue;
    const members = some(mine, Math.min(mine.length, int(2, 5)));
    const convId = id("conv");
    const at = daysAgoIso(int(10, 160));
    ops.push({
      op: "call", fn: "create_group_conversation", as: creator.slug, at, bind: convId,
      args: [creator.lang === "fr" ? "Groupe d'étude — examen du printemps" : "Study group — spring exam", { members }],
    });
    conversations.push({ localId: convId, members: [creator.slug, ...members] });
    for (let t = 0; t < int(2, 6); t++) {
      const sender = bySlug.get(pick([creator.slug, ...members]))!;
      ops.push({
        op: "insert", table: "messages", as: sender.slug, at: daysAgoIso(Math.max(1, 160 - t * 3)),
        row: { conversation_id: { ref: convId }, sender_id: { member: sender.slug }, body: text(MESSAGES[(t + 4) % MESSAGES.length], sender) },
      });
    }
  }

  // ===========================================================================================
  // Student verification
  // ===========================================================================================
  // Every request uses OFFICIAL_ATTESTATION_REVIEW and the general CURRENT_STUDENT claim. The
  // other two methods are offered only where the institution's procedure has been checked, and
  // the program claim needs a reviewed program row, which the registry does not have yet. A
  // request only ever reaches SUBMITTED here: approval is a reviewer's action, in the app, by a
  // person, and nothing in a dataset should fabricate a credential.
  // Must equal public.verification_policy.consent_version, or submission is refused.
  const CONSENT = "student-verification-2026-11-draft";
  const verifiable = students.filter((a) => a.institutionSlug);
  for (const [i, s] of some(verifiable, Math.min(12, verifiable.length)).entries()) {
    const reqId = id("svr");
    const at = daysAgoIso(int(2, 60));
    ops.push({
      op: "call", fn: "start_student_verification", as: s.slug, at, bind: reqId,
      // p_institution (resolved from the slug by the applier), p_program, p_claim, p_method
      args: [{ ref: `institution:${s.institutionSlug}` }, null, "CURRENT_STUDENT", "OFFICIAL_ATTESTATION_REVIEW"],
    });
    if (i % 4 === 0) continue; // left as a draft
    ops.push({ op: "call", fn: "skip_email_step", as: s.slug, at: daysAgoIso(int(2, 55)), args: [{ ref: reqId }] });
    if (i % 4 === 1) continue; // email step done, no evidence yet
    ops.push({
      op: "call", fn: "add_verification_evidence", as: s.slug, at: daysAgoIso(int(1, 50)),
      // p_request, p_type, p_path, p_mime, p_size, p_sha256, p_reference
      args: [
        { ref: reqId }, "official_attestation",
        // The function requires the path to start with "<member id>/<request id>/", so the
        // dataset carries placeholders and the applier substitutes the uuids it assigned.
        "{me}/{request}/attestation.pdf", "application/pdf", int(40_000, 900_000),
        // A placeholder digest: no real file exists, and none is ever fetched.
        "0".repeat(64), null,
      ],
    });
    if (i % 4 === 2) continue; // evidence attached, not submitted
    ops.push({ op: "call", fn: "submit_student_verification", as: s.slug, at: daysAgoIso(int(1, 45)), args: [{ ref: reqId }, CONSENT] });
  }

  // ===========================================================================================
  // Reports
  // ===========================================================================================
  // Created only by submit_report. Nothing here is moderated: a decision is a staff action, and
  // the dataset should leave the queue as a reviewer would actually find it.
  const REASONS = ["spam", "inappropriate_content", "harassment", "patient_privacy", "medical_misinformation", "other"];
  for (const [i, reporter] of some(actors, 6).entries()) {
    const p = posts.filter((x) => !x.community && x.author !== reporter.slug)[i % Math.max(1, posts.length)];
    if (!p) continue;
    ops.push({
      op: "call", fn: "submit_report", as: reporter.slug, at: daysAgoIso(int(1, 70)),
      args: [
        "post", { ref: p.localId }, REASONS[i % REASONS.length],
        reporter.lang === "fr" ? "Signalé pour révision. Je ne suis pas certain que ça contrevienne aux règles." : "Flagged for review. I am not certain this breaks the rules.",
      ],
    });
  }

  // ===========================================================================================
  // Counts, for the preview
  // ===========================================================================================
  const counts: Record<string, number> = {};
  for (const o of ops) {
    const key = o.op === "insert" ? `insert ${o.table}` : o.op === "call" ? `call ${o.fn}()` : `update ${o.table}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return { operations: ops, counts, communities, posts, questions, answers, mentors, mentorships, conversations };
}
