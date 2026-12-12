# Mobile icons

Every icon the app uses, with its SF Symbol (iOS) and Material Icons (Android and web) name.
**90 icons across 9 groups.**

`mobile/src/components/ui/icons.ts` is the source; this file is generated from it. Import from
there rather than writing a name inline, so an icon keeps one meaning across the app.

## Nothing here needs artwork

SF Symbols ship with iOS and Material Icons come with `@expo/vector-icons`. There is no asset to
draw, license, export at three scales, or keep in step with the palette, and both sets already
follow their platform's weight and optical sizing. The only cost is two names per icon.

## Three checks, because a wrong icon still compiles

**The names exist.** `sf` is typed against Apple's catalogue and `md` against the Material glyph
map, so a name that does not exist fails `npm run typecheck` instead of rendering as a blank.

**They exist on the oldest phone we support.** The type is narrowed to **iOS 15.1**, React Native
0.88's deployment target. A symbol introduced later does not render there -- no error and no
fallback, just a hole, on exactly the older phone nobody is testing on. That caught one: a blocked
member was `person.slash`, which is iOS 16, and is now `person.crop.circle.badge.xmark`. When the
deployment target rises, widen `AvailableSymbol` in `icons.ts`; never reach past it.

**No two entries in a group look the same.** The compiler cannot see this: both names are valid,
so it typechecks and then two rows of one menu render identically. `icons.test.ts` checks it, and
it caught two -- a community and a connection were both `person.2`, side by side on the profile
screen, and a comment reply and a forum reply were the same arrow in the same inbox. Across groups
a repeat is deliberate, so the test only looks inside a group.

## Where they are drawn

The tab bar, a post's actions, every `SettingsRow` that takes a `leading` icon, and the
notification inbox, where the type is badged on the actor's avatar -- which also gives anonymous
forum notifications, which have no actor at all, something to show.


## Tab bar

The five tabs. The only icons with a filled variant for the selected state.

| Use | SF Symbol (iOS) | Material (Android, web) |
| --- | --- | --- |
| `home` | `house / house.fill` | `home` |
| `communities` | `bubble.left.and.bubble.right / bubble.left.and.bubble.right.fill` | `forum` |
| `post` | `square.and.pencil` | `edit` |
| `search` | `magnifyingglass` | `search` |
| `profile` | `person / person.fill` | `person` |

## Navigation and chrome

The same on every screen.

| Use | SF Symbol (iOS) | Material (Android, web) |
| --- | --- | --- |
| `back` | `chevron.left` | `arrow-back` |
| `forward` | `chevron.right` | `chevron-right` |
| `close` | `xmark` | `close` |
| `external` | `arrow.up.right` | `open-in-new` |
| `selected` | `checkmark` | `check` |
| `notifications` | `bell` | `notifications` |
| `notificationsUnread` | `bell.badge` | `notifications-active` |
| `more` | `ellipsis` | `more-horiz` |

## A post

`flag` is reporting and nothing else; `trash` is deleting.

| Use | SF Symbol (iOS) | Material (Android, web) |
| --- | --- | --- |
| `like` | `heart` | `favorite-border` |
| `liked` | `heart.fill` | `favorite` |
| `comment` | `bubble.left` | `chat-bubble-outline` |
| `save` | `bookmark` | `bookmark-border` |
| `saved` | `bookmark.fill` | `bookmark` |
| `edit` | `pencil` | `edit` |
| `delete` | `trash` | `delete` |
| `report` | `flag` | `flag` |
| `compose` | `square.and.pencil` | `edit` |

## Feed categories

One per `POST_CATEGORIES` value.

| Use | SF Symbol (iOS) | Material (Android, web) |
| --- | --- | --- |
| `general_discussion` | `bubble.left.and.bubble.right` | `forum` |
| `academic_life` | `book` | `menu-book` |
| `career_journey` | `briefcase` | `work-outline` |
| `professional_advice` | `lightbulb` | `lightbulb-outline` |
| `research_knowledge` | `books.vertical` | `library-books` |
| `personal_achievement` | `star` | `star-outline` |
| `questions` | `questionmark.circle` | `help-outline` |

## Communities

The five kinds, plus visibility.

| Use | SF Symbol (iOS) | Material (Android, web) |
| --- | --- | --- |
| `profession` | `briefcase` | `work-outline` |
| `institution` | `building.columns` | `account-balance` |
| `research` | `books.vertical` | `library-books` |
| `regional` | `mappin.and.ellipse` | `place` |
| `interest` | `sparkles` | `auto-awesome` |
| `public` | `globe` | `public` |
| `private` | `lock` | `lock` |
| `community` | `bubble.left.and.bubble.right` | `forum` |
| `members` | `person.2` | `people` |
| `announcement` | `megaphone` | `campaign` |

## People

Directory, requests, and self-reported mentoring.

| Use | SF Symbol (iOS) | Material (Android, web) |
| --- | --- | --- |
| `discover` | `magnifyingglass` | `search` |
| `connections` | `person.2` | `people` |
| `request` | `person.badge.plus` | `person-add` |
| `accepted` | `checkmark.circle` | `how-to-reg` |
| `follow` | `plus.circle` | `add-circle-outline` |
| `mentorship` | `lightbulb` | `lightbulb-outline` |
| `messages` | `message` | `chat` |

## Settings and menus

The leading icon on a `SettingsRow`.

| Use | SF Symbol (iOS) | Material (Android, web) |
| --- | --- | --- |
| `email` | `envelope` | `email` |
| `username` | `at` | `alternate-email` |
| `verification` | `graduationcap` | `school` |
| `password` | `key` | `vpn-key` |
| `authenticator` | `lock.shield` | `security` |
| `privacy` | `hand.raised` | `privacy-tip` |
| `blocked` | `person.crop.circle.badge.xmark` | `block` |
| `muted` | `speaker.slash` | `volume-off` |
| `reports` | `flag` | `flag` |
| `download` | `arrow.down.doc` | `download` |
| `deleteAccount` | `trash` | `delete-forever` |
| `guidelines` | `list.bullet.rectangle` | `rule` |
| `policy` | `doc.text` | `description` |
| `contact` | `envelope.open` | `mail-outline` |
| `editProfile` | `pencil` | `edit` |
| `settings` | `gearshape` | `settings` |
| `signOut` | `rectangle.portrait.and.arrow.right` | `logout` |
| `saved` | `bookmark` | `bookmark-border` |

## Notifications

One per type, badged on the actor's avatar in the inbox.

| Use | SF Symbol (iOS) | Material (Android, web) |
| --- | --- | --- |
| `post_comment` | `bubble.left` | `chat-bubble-outline` |
| `comment_reply` | `arrowshape.turn.up.left` | `reply` |
| `connection_request` | `person.badge.plus` | `person-add` |
| `connection_accepted` | `checkmark.circle` | `how-to-reg` |
| `mention` | `at` | `alternate-email` |
| `message_request` | `message` | `chat` |
| `community_join_request` | `person.badge.plus` | `group-add` |
| `community_request_approved` | `checkmark.circle` | `check-circle` |
| `community_post_removed` | `exclamationmark.triangle` | `report-problem` |
| `community_event` | `calendar` | `event` |
| `mentorship_event` | `lightbulb` | `lightbulb-outline` |
| `forum_answer` | `bubble.left.and.bubble.right` | `question-answer` |
| `forum_reply` | `arrow.turn.up.left` | `subdirectory-arrow-left` |
| `forum_answer_accepted` | `checkmark.bubble` | `mark-chat-read` |

## Verification

`approved` is the only seal, and only for a reviewed credential.

| Use | SF Symbol (iOS) | Material (Android, web) |
| --- | --- | --- |
| `institution` | `building.columns` | `account-balance` |
| `program` | `graduationcap` | `school` |
| `evidenceFile` | `doc.text` | `description` |
| `evidenceLink` | `link` | `link` |
| `schoolEmail` | `envelope.badge` | `mark-email-read` |
| `registrar` | `person.text.rectangle` | `contact-page` |
| `attestation` | `doc.text.magnifyingglass` | `find-in-page` |
| `pending` | `clock` | `schedule` |
| `approved` | `checkmark.seal` | `verified` |
| `rejected` | `xmark.circle` | `cancel` |
| `withdrawn` | `arrow.uturn.backward` | `undo` |
| `safety` | `exclamationmark.shield` | `gpp-maybe` |
