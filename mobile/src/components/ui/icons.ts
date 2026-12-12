import type {
  SFSymbols1_0,
  SFSymbols1_1,
  SFSymbols2_0,
  SFSymbols2_1,
  SFSymbols2_2,
  SFSymbols3_0,
  SFSymbols3_1,
  SFSymbols3_2,
  SFSymbols3_3,
} from "sf-symbols-typescript";
import { type IconProps } from "./icon";

/**
 * Every icon the app uses, in one place.
 *
 * Two reasons this is a file and not a list in a document. The first is that `sf` is typed
 * against the SF Symbols catalogue and `md` against the Material glyph map, so a name that does
 * not exist on either platform fails `tsc` rather than rendering as a blank square on a device
 * nobody has built for yet. The second is that an icon means something: once "flag" is reporting
 * and "trash" is deleting, nothing else may borrow them, and a shared table is how that holds.
 *
 * Nothing here needs an asset. SF Symbols ship with iOS and Material Icons come with
 * `@expo/vector-icons`, so there is no artwork to draw, license, export at three scales or keep
 * in step with a palette -- and both sets already follow their platform's weight and optical
 * sizing.
 *
 * An icon is never the only thing carrying meaning. `Icon` is decorative by default and the
 * control around it holds the label; see `icon.tsx`.
 */
export type IconName = { sf: AvailableSymbol; md: IconProps["md"] };

/**
 * An SF Symbol this app is allowed to use.
 *
 * `IconProps["sf"]` accepts the whole SF Symbols 7 catalogue, which is wider than what this app
 * can actually draw: React Native 0.88 sets the deployment target to **iOS 15.1**, and a symbol
 * introduced later simply does not render there -- no error, no fallback, a hole where the icon
 * should be, on exactly the older phone nobody is testing on. The per-release unions are
 * additive, so iOS 15.1 is 1.0 through 3.3.
 *
 * This caught `person.slash` (iOS 16), which was replaced with the iOS 14 symbol below. When the
 * deployment target rises, add the next unions here rather than reaching past this type.
 */
type AvailableSymbol =
  | SFSymbols1_0
  | SFSymbols1_1
  | SFSymbols2_0
  | SFSymbols2_1
  | SFSymbols2_2
  | SFSymbols3_0
  | SFSymbols3_1
  | SFSymbols3_2
  | SFSymbols3_3;

/** The tab bar. These five are the only icons with a filled variant for the selected state. */
export const TAB_ICONS = {
  home: { sf: { default: "house", selected: "house.fill" }, md: "home" },
  communities: {
    sf: {
      default: "bubble.left.and.bubble.right",
      selected: "bubble.left.and.bubble.right.fill",
    },
    md: "forum",
  },
  post: { sf: { default: "square.and.pencil", selected: "square.and.pencil" }, md: "edit" },
  search: { sf: { default: "magnifyingglass", selected: "magnifyingglass" }, md: "search" },
  profile: { sf: { default: "person", selected: "person.fill" }, md: "person" },
} as const satisfies Record<
  string,
  { sf: { default: AvailableSymbol; selected: AvailableSymbol }; md: IconProps["md"] }
>;

/** Moving around: the chrome that is the same on every screen. */
export const NAV_ICONS = {
  back: { sf: "chevron.left", md: "arrow-back" },
  forward: { sf: "chevron.right", md: "chevron-right" },
  close: { sf: "xmark", md: "close" },
  external: { sf: "arrow.up.right", md: "open-in-new" },
  selected: { sf: "checkmark", md: "check" },
  notifications: { sf: "bell", md: "notifications" },
  notificationsUnread: { sf: "bell.badge", md: "notifications-active" },
  more: { sf: "ellipsis", md: "more-horiz" },
} satisfies Record<string, IconName>;

/** What a member can do to a post. `flag` is reporting and nothing else; `trash` is deleting. */
export const POST_ICONS = {
  like: { sf: "heart", md: "favorite-border" },
  liked: { sf: "heart.fill", md: "favorite" },
  comment: { sf: "bubble.left", md: "chat-bubble-outline" },
  save: { sf: "bookmark", md: "bookmark-border" },
  saved: { sf: "bookmark.fill", md: "bookmark" },
  edit: { sf: "pencil", md: "edit" },
  delete: { sf: "trash", md: "delete" },
  report: { sf: "flag", md: "flag" },
  compose: { sf: "square.and.pencil", md: "edit" },
} satisfies Record<string, IconName>;

/** The seven feed categories, in the order `POST_CATEGORIES` declares them. */
export const CATEGORY_ICONS = {
  general_discussion: { sf: "bubble.left.and.bubble.right", md: "forum" },
  academic_life: { sf: "book", md: "menu-book" },
  career_journey: { sf: "briefcase", md: "work-outline" },
  professional_advice: { sf: "lightbulb", md: "lightbulb-outline" },
  research_knowledge: { sf: "books.vertical", md: "library-books" },
  personal_achievement: { sf: "star", md: "star-outline" },
  questions: { sf: "questionmark.circle", md: "help-outline" },
} satisfies Record<string, IconName>;

/** The five community kinds, plus how a community's visibility is drawn. */
export const COMMUNITY_ICONS = {
  profession: { sf: "briefcase", md: "work-outline" },
  institution: { sf: "building.columns", md: "account-balance" },
  research: { sf: "books.vertical", md: "library-books" },
  regional: { sf: "mappin.and.ellipse", md: "place" },
  interest: { sf: "sparkles", md: "auto-awesome" },
  public: { sf: "globe", md: "public" },
  private: { sf: "lock", md: "lock" },
  /** A community itself, as the tab bar draws it. `members` is a count of people inside one. */
  community: { sf: "bubble.left.and.bubble.right", md: "forum" },
  members: { sf: "person.2", md: "people" },
  announcement: { sf: "megaphone", md: "campaign" },
} satisfies Record<string, IconName>;

/** People: the directory, requests and what a member has chosen to say about mentoring. */
export const NETWORK_ICONS = {
  discover: { sf: "magnifyingglass", md: "search" },
  connections: { sf: "person.2", md: "people" },
  request: { sf: "person.badge.plus", md: "person-add" },
  accepted: { sf: "checkmark.circle", md: "how-to-reg" },
  follow: { sf: "plus.circle", md: "add-circle-outline" },
  mentorship: { sf: "lightbulb", md: "lightbulb-outline" },
  messages: { sf: "message", md: "chat" },
} satisfies Record<string, IconName>;

/**
 * Settings and the menus that look like settings.
 *
 * `verification` is a mortarboard, not a seal or a tick: this app's one credential is student
 * status, and an icon that reads as "approved" or "trusted" would say something the product
 * explicitly does not.
 */
export const SETTINGS_ICONS = {
  email: { sf: "envelope", md: "email" },
  username: { sf: "at", md: "alternate-email" },
  verification: { sf: "graduationcap", md: "school" },
  password: { sf: "key", md: "vpn-key" },
  authenticator: { sf: "lock.shield", md: "security" },
  privacy: { sf: "hand.raised", md: "privacy-tip" },
  blocked: { sf: "person.crop.circle.badge.xmark", md: "block" },
  muted: { sf: "speaker.slash", md: "volume-off" },
  reports: { sf: "flag", md: "flag" },
  download: { sf: "arrow.down.doc", md: "download" },
  deleteAccount: { sf: "trash", md: "delete-forever" },
  guidelines: { sf: "list.bullet.rectangle", md: "rule" },
  policy: { sf: "doc.text", md: "description" },
  contact: { sf: "envelope.open", md: "mail-outline" },
  editProfile: { sf: "pencil", md: "edit" },
  settings: { sf: "gearshape", md: "settings" },
  signOut: { sf: "rectangle.portrait.and.arrow.right", md: "logout" },
  saved: { sf: "bookmark", md: "bookmark-border" },
} satisfies Record<string, IconName>;

/** One per notification type. The inbox is a list of sentences; these make it scannable. */
export const NOTIFICATION_ICONS = {
  post_comment: { sf: "bubble.left", md: "chat-bubble-outline" },
  comment_reply: { sf: "arrowshape.turn.up.left", md: "reply" },
  connection_request: { sf: "person.badge.plus", md: "person-add" },
  connection_accepted: { sf: "checkmark.circle", md: "how-to-reg" },
  mention: { sf: "at", md: "alternate-email" },
  message_request: { sf: "message", md: "chat" },
  community_join_request: { sf: "person.badge.plus", md: "group-add" },
  community_request_approved: { sf: "checkmark.circle", md: "check-circle" },
  community_post_removed: { sf: "exclamationmark.triangle", md: "report-problem" },
  community_event: { sf: "calendar", md: "event" },
  mentorship_event: { sf: "lightbulb", md: "lightbulb-outline" },
  forum_answer: { sf: "bubble.left.and.bubble.right", md: "question-answer" },
  // A plain arrow, not the filled one the feed uses: a reply in the inbox should say which
  // place it came from, and the sentence is the only other thing that does.
  forum_reply: { sf: "arrow.turn.up.left", md: "subdirectory-arrow-left" },
  // A check in a bubble, not the seal: an answer the asker found useful is not a credential, and
  // drawing it with verification's glyph would quietly say it was reviewed by someone.
  forum_answer_accepted: { sf: "checkmark.bubble", md: "mark-chat-read" },
} satisfies Record<string, IconName>;

/**
 * The verification flow.
 *
 * `approved` is the one place a seal is allowed, and only for a credential that a person actually
 * reviewed. It must never be reused for a request that is merely submitted or under review.
 */
export const VERIFICATION_ICONS = {
  institution: { sf: "building.columns", md: "account-balance" },
  program: { sf: "graduationcap", md: "school" },
  evidenceFile: { sf: "doc.text", md: "description" },
  evidenceLink: { sf: "link", md: "link" },
  schoolEmail: { sf: "envelope.badge", md: "mark-email-read" },
  registrar: { sf: "person.text.rectangle", md: "contact-page" },
  attestation: { sf: "doc.text.magnifyingglass", md: "find-in-page" },
  pending: { sf: "clock", md: "schedule" },
  approved: { sf: "checkmark.seal", md: "verified" },
  rejected: { sf: "xmark.circle", md: "cancel" },
  withdrawn: { sf: "arrow.uturn.backward", md: "undo" },
  safety: { sf: "exclamationmark.shield", md: "gpp-maybe" },
} satisfies Record<string, IconName>;
