# Course study safety profile

Adversarial mode. The existing Prisma database, media library, sync settings, secrets, desktop sandbox and learner history are outside the change. The existing desktop icon deletions predate this work. New workspaces use the existing app at the root. Source courses stay in an explicitly selected external pack. Treat the pack as private and trusted. HTTP callers can request lesson IDs only. No course files go into the public bundle.

Use a temporary data directory and a separate database URL during runtime tests. Exercise an unavailable media volume and stale state. Roll back by disabling the course pack and removing the course entry points. Preserve the course progress directory as private learner data.
