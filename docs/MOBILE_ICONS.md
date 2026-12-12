# Mobile icons

Every icon the app uses, with its SF Symbol (iOS) and Material Icons (Android and web) name.
**89 icons across 9 groups.**

`mobile/src/components/ui/icons.ts` is the source; this file is generated from it. Import from
there rather than writing a name inline, so an icon keeps one meaning across the app.

## Nothing here needs artwork

SF Symbols ship with iOS and Material Icons come with `@expo/vector-icons`. There is no asset to
draw, license, export at three scales, or keep in step with the palette, and both sets already
follow their platform's weight and optical sizing. The only cost is two names per icon.

## Both names are checked by the compiler

`sf` is typed against Apple's catalogue and `md` against the Material glyph map, so a name that
does not exist fails `npm run typecheck` instead of rendering as a blank on a device.

The type is also narrowed to **iOS 15.1**, which is React Native 0.88's deployment target. A
symbol introduced later does not render there -- no error and no fallback, just a hole where the
icon should be, on exactly the older phone nobody is testing on. That check caught one: a blocked
member was `person.slash`, which is iOS 16, and is now `person.crop.circle.badge.xmark`.

When the deployment target rises, widen `AvailableSymbol` in `icons.ts`; never reach past it.

## What is not drawn yet

The tab bar and a post already use their icons. **Menu rows do not**: `SettingsRow` has no
leading-icon slot, so Settings, Privacy, the profile's "Yours" group and the search suggestions
are text only. Adding that slot is what turns this list into something visible.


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

One per notification type, so the inbox is scannable.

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
| `forum_reply` | `arrowshape.turn.up.left` | `reply` |
| `forum_answer_accepted` | `checkmark.seal` | `task-alt` |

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
