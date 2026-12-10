import { describe as sentence, targetOf, type NotificationRow } from "./api";

const row = (over: Partial<NotificationRow> = {}): NotificationRow => ({
  id: "n1",
  type: "post_comment",
  entity_type: "post",
  entity_id: "p1",
  created_at: "2026-12-01T00:00:00.000Z",
  read_at: null,
  actor: {
    id: "u1",
    username: "ada",
    first_name: "Ada",
    last_name: "Lovelace",
    avatar_path: null,
  },
  ...over,
});

/**
 * Notification rows carry a type, an actor id and an entity id -- never any text. The sentence is
 * built on the device, which is what makes it safe to show one for a post whose body a member may
 * no longer be allowed to read.
 */
describe("the sentence for a notification", () => {
  it("names the actor when there is one", () => {
    expect(sentence(row({ type: "connection_request" }))).toBe("Ada Lovelace wants to connect with you.");
  });

  it("never implies an author for anonymous forum content", () => {
    // Anonymity rules set actor_id to null for these. The wording must not say "Someone" in a way
    // that reads as a name, and must never reach for one.
    for (const type of ["forum_answer", "forum_reply", "forum_answer_accepted"]) {
      const text = sentence(row({ type, actor: null, entity_type: "forum_question" }));
      expect(text).not.toMatch(/Ada|Lovelace|null|undefined/);
      expect(text.endsWith(".")).toBe(true);
    }
  });

  it("falls back to 'Someone' rather than an empty name", () => {
    expect(sentence(row({ type: "post_comment", actor: null }))).toBe("Someone commented on your post.");
  });

  it("has a sentence for a type the app does not know yet", () => {
    const text = sentence(row({ type: "a_type_added_in_a_later_migration" }));
    expect(text).toBe("You have a new notification.");
    expect(text).not.toMatch(/_|undefined/);
  });

  it("never renders a raw type name to the member", () => {
    const types = [
      "connection_request",
      "connection_accepted",
      "post_comment",
      "comment_reply",
      "mention",
      "community_event",
      "community_join_request",
      "community_request_approved",
      "community_post_removed",
      "mentorship_event",
      "forum_answer",
      "forum_reply",
      "forum_answer_accepted",
    ];
    for (const type of types) {
      expect(sentence(row({ type }))).not.toMatch(/_/);
    }
  });
});

describe("where a notification goes", () => {
  it("opens the post when the row points at one", () => {
    expect(targetOf(row())).toBe("/post/p1");
  });

  it("sends a connection request to the network screen", () => {
    expect(targetOf(row({ type: "connection_request", entity_type: null, entity_id: null }))).toBe(
      "/network",
    );
  });

  it("opens the member who accepted, when their username is known", () => {
    expect(
      targetOf(row({ type: "connection_accepted", entity_type: null, entity_id: null })),
    ).toBe("/member/ada");
  });

  it("goes nowhere for a kind the app has no screen for, instead of a broken link", () => {
    expect(
      targetOf(row({ type: "mentorship_event", entity_type: "mentorship", entity_id: "m1" })),
    ).toBeNull();
    expect(
      targetOf(row({ type: "connection_accepted", entity_type: null, entity_id: null, actor: null })),
    ).toBeNull();
  });
});
