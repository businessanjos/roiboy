# AGENTS.md — src/components/reminders

- Repeated birthdays are decided only by `src/lib/cxMomentDuplicates.ts`: the CX queue drops a pending birthday with no message when the same client has one scheduled with a message on the same day/month, and the client record (`ClientLifeEvents`) asks before creating a second birthday instead of blocking it. Why: one record can hold several people, and blank leftovers made the queue point at an entry with no message or photo.
