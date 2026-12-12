import {
  CATEGORY_ICONS,
  COMMUNITY_ICONS,
  NAV_ICONS,
  NETWORK_ICONS,
  NOTIFICATION_ICONS,
  POST_ICONS,
  SETTINGS_ICONS,
  VERIFICATION_ICONS,
} from "./icons";

/**
 * Two keys in one group drawn with the same glyph is almost always a mistake, and it is one the
 * compiler cannot see: both names are valid, so it typechecks and then two rows of the same menu
 * render identically. It happened once already -- a community and a connection were both
 * `person.2`, which read as one repeated row on the profile screen.
 *
 * Across groups a repeat is deliberate (a reply is the same arrow in a post and in the inbox),
 * so this only looks inside a group.
 */
const GROUPS = {
  NAV_ICONS,
  POST_ICONS,
  CATEGORY_ICONS,
  COMMUNITY_ICONS,
  NETWORK_ICONS,
  SETTINGS_ICONS,
  NOTIFICATION_ICONS,
  VERIFICATION_ICONS,
};

describe("icon catalogue", () => {
  it.each(Object.entries(GROUPS))("%s draws each entry differently", (_name, group) => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const [key, icon] of Object.entries(group)) {
      const glyph = `${icon.sf}|${icon.md}`;
      const first = seen.get(glyph);
      if (first) clashes.push(`${first} and ${key} are both ${icon.sf}`);
      else seen.set(glyph, key);
    }
    expect(clashes).toEqual([]);
  });
});
