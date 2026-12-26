# Goals and study activity · acceptance

The planner lives in the shared course workspace. Activity observations are derived when an exercise changes. Anonymous test fixtures and temporary storage were used throughout. No real goal, attendance or proficiency was inferred for the learner.

Verified with the two pilot lessons and 63-lesson pack on the local site and an Android 15 arm64 emulator. Existing 0.1.0 drafts and notes survived an in-place update. Flight-mode goal creation, importing desktop plans, exporting the result to a disposable desktop database, a second no-op import, device restart, and offline browser reload were exercised. The desktop coverage view filtered to 27 HCI and 36 ML4T lessons and opened HCI reading. A custom repeating task generated seven entries and survived undo and reload. No physical Android device was connected.

Run npm run verify for package and host regression tests and npm run pocket:apk to build the personal Android variant. Roll back via an earlier application build only after a private record export. Earlier builds cannot interpret v2 goal transfers. New desktop tables are separate from the listening library.
