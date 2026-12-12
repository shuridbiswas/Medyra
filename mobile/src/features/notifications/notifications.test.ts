import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as sentence, livesOnWebsite, targetOf, type NotificationRow } from "./api";
import { PUSH_STATUS, registerForPush } from "./push";

const row = (over: Partial<NotificationRow> = {}): NotificationRow => ({
  id: "n1",
  type: "post_comment",
  entity_type: "post",
  entity_id: "p1",
  created_at: "2026-12-01T10:00:00Z",
  read_at: null,
  actor: {
    id: "a1",
    username: "amina",
    first_name: "Amina",
    last_name: "Diallo",
    avatar_path: null,
  },
  ...over,
});

/** Every type the database may insert, taken from the final CHECK constraint. */
const TYPES = [
  "connection_request",
  "connection_accepted",
  "post_comment",
  "comment_reply",
  "mention",
  "community_event",
  "mentorship_event",
  "community_join_request",
  "community_request_approved",
  "community_post_removed",
  "forum_answer",
  "forum_reply",
  "forum_answer_accepted",
  "message_request",
] as const;

describe("notification sentences", () => {
  it("covers every type the database can insert", () => {
    const sql = readFileSync(
      join(
        __dirname, "..", "..", "..", "..",
        "supabase", "migrations", "20261104000001_messaging_and_mentorship.sql",
      ),
      "utf8",
    );
    const start = sql.lastIndexOf("notifications_type_valid check (type in (");
    const window = sql.slice(start, start + 500);
    for (const type of TYPES) expect(window).toContain(`'${type}'`);

    // And each one gets a real sentence, not the fallback.
    for (const type of TYPES) {
      const text = sentence(row({ type }));
      expect(text).not.toBe("You have a new notification.");
      expect(text.endsWith(".")).toBe(true);
    }
  });

  it("still says something for a type added to the database later", () => {
    expect(sentence(row({ type: "something_new" }))).toBe("You have a new notification.");
  });

  it("never quotes content, because a notification row carries none", () => {
    // Rows hold a type, an actor and an entity id and no text at all. A sentence that looked
    // like a quotation would have to be invented.
    for (const type of TYPES) {
      const text = sentence(row({ type }));
      expect(text).not.toContain('"');
      expect(text).not.toContain("\u201c");
    }
  });

  it("says Someone, not a name, when there is no actor", () => {
    // An anonymous forum writer has actor_id null on purpose. The sentence must not imply a
    // person is identified.
    expect(sentence(row({ type: "forum_answer", actor: null }))).toBe(
      "Someone answered your question.",
    );
    expect(sentence(row({ type: "post_comment", actor: null }))).toBe(
      "Someone commented on your post.",
    );
  });

  it("uses the actor's name when there is one", () => {
    expect(sentence(row({ type: "connection_request" }))).toBe(
      "Amina Diallo wants to connect with you.",
    );
  });
});

describe("where a notification goes", () => {
  it("opens a post directly", () => {
    expect(targetOf(row())).toBe("/post/p1");
  });

  it("sends a connection request to the network tab", () => {
    expect(targetOf(row({ type: "connection_request", entity_type: null, entity_id: null }))).toBe(
      "/network",
    );
  });

  it("opens the member who accepted, when they have a username", () => {
    expect(
      targetOf(row({ type: "connection_accepted", entity_type: null, entity_id: null })),
    ).toBe("/member/amina");
    expect(
      targetOf(
        row({
          type: "connection_accepted",
          entity_type: null,
          entity_id: null,
          actor: { id: "a1", username: null, first_name: "A", last_name: null, avatar_path: null },
        }),
      ),
    ).toBeNull();
  });

  it("returns null rather than guessing for anything with no screen here", () => {
    for (const type of ["message_request", "forum_answer", "mentorship_event"] as const) {
      expect(targetOf(row({ type, entity_type: null, entity_id: null }))).toBeNull();
      expect(livesOnWebsite(row({ type }))).toBe(true);
    }
  });

  it("does not claim a community notification lives on the website", () => {
    // Communities do have screens now; the slug is resolved asynchronously instead.
    expect(livesOnWebsite(row({ type: "community_event", entity_type: "community" }))).toBe(false);
    expect(livesOnWebsite(row({ type: "community_join_request" }))).toBe(false);
  });
});

describe("push notifications", () => {
  it("is off, and says so without promising it is coming", () => {
    expect(PUSH_STATUS.available).toBe(false);
    expect(PUSH_STATUS.note).toMatch(/not set up/i);
    expect(PUSH_STATUS.note).toMatch(/will not send you a notification/i);
  });

  it("refuses to register rather than asking for permission it cannot use", () => {
    // Asking iOS for notification permission and then never sending one spends the prompt for
    // nothing: a member who declines is not asked again.
    return registerForPush().then((state) => {
      expect(state.enabled).toBe(false);
      if (!state.enabled) {
        expect(state.reason).toMatch(/no server endpoint|not available/i);
      }
    });
  });
});
