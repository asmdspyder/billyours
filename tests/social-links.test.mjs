import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeExternalUrl,
  resolveSocialLink,
  resolveWebsiteLink,
} from "../src/lib/social-links.ts";

test("Social links resolve handles, bare domains, and full URLs without exposing https on bills", () => {
  // Instagram @handle
  assert.deepEqual(resolveSocialLink("instagram", "@chaipoint"), {
    display: "@chaipoint",
    href: "https://www.instagram.com/chaipoint/",
  });

  // Instagram bare handle without @
  assert.deepEqual(resolveSocialLink("instagram", "chaipoint"), {
    display: "@chaipoint",
    href: "https://www.instagram.com/chaipoint/",
  });

  // Instagram domain without scheme
  assert.deepEqual(resolveSocialLink("instagram", "instagram.com/chaipoint/"), {
    display: "@chaipoint",
    href: "https://instagram.com/chaipoint/",
  });

  // Full Instagram share URL with tracking query params -> strips https:// in display
  assert.deepEqual(
    resolveSocialLink("instagram", "https://www.instagram.com/chaipoint/?igsh=MTIzNA=="),
    {
      display: "@chaipoint",
      href: "https://www.instagram.com/chaipoint/?igsh=MTIzNA==",
    }
  );

  // Full Instagram /@handle URL -> strips @ in href path so Instagram opens cleanly
  assert.deepEqual(resolveSocialLink("instagram", "https://www.instagram.com/@chaipoint"), {
    display: "@chaipoint",
    href: "https://www.instagram.com/chaipoint",
  });

  // Instagram reel/post link -> keeps direct URL, hides https in display
  assert.deepEqual(resolveSocialLink("instagram", "https://www.instagram.com/reel/Cx12345/"), {
    display: "Instagram",
    href: "https://www.instagram.com/reel/Cx12345/",
  });

  // Facebook @handle and bare handle
  assert.deepEqual(resolveSocialLink("facebook", "@chaipoint"), {
    display: "@chaipoint",
    href: "https://www.facebook.com/chaipoint",
  });
  assert.deepEqual(resolveSocialLink("facebook", "fb.com/chaipoint"), {
    display: "@chaipoint",
    href: "https://fb.com/chaipoint",
  });

  // Facebook profile.php?id=... preserves ID URL while hiding raw URL on bill
  assert.deepEqual(
    resolveSocialLink("facebook", "https://www.facebook.com/profile.php?id=1000123456789"),
    {
      display: "Facebook",
      href: "https://www.facebook.com/profile.php?id=1000123456789",
    }
  );

  // Facebook page name with spaces falls back to Facebook search link and clean name
  assert.deepEqual(resolveSocialLink("facebook", "Chai & Bites Cafe"), {
    display: "Chai & Bites Cafe",
    href: "https://www.facebook.com/search/top?q=Chai%20%26%20Bites%20Cafe",
  });

  // Reject unsafe schemes
  assert.equal(resolveSocialLink("instagram", "javascript:alert(1)"), null);
});

test("Website and external review URLs normalize cleanly without showing https on receipts", () => {
  assert.deepEqual(resolveWebsiteLink("www.chaibites.in"), {
    display: "www.chaibites.in",
    href: "https://www.chaibites.in/",
  });
  assert.deepEqual(resolveWebsiteLink("https://chaibites.in/"), {
    display: "chaibites.in",
    href: "https://chaibites.in/",
  });

  assert.equal(
    normalizeExternalUrl("g.page/r/chaibites/review"),
    "https://g.page/r/chaibites/review"
  );
  assert.equal(
    normalizeExternalUrl("https://www.google.com/maps/search/?api=1&query=Chai+Point"),
    "https://www.google.com/maps/search/?api=1&query=Chai+Point"
  );
  assert.equal(normalizeExternalUrl("javascript:alert(1)"), null);
});
