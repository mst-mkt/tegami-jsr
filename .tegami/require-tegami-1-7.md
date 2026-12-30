---
packages:
  'group:tegami-jsr': minor
---

### Require Tegami 1.7.0

`syncChangelog` is now recommended for npm and JSR packages with different names, so the peer dependency on `tegami` is now `^1.7.0`.

With this version, entries that should be separate are no longer written for only one of the packages, so the warning about differing npm and JSR versions is removed.
