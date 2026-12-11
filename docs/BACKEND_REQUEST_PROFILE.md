# Request to the backend owner: a person's own profile

Written 10 December 2026 by the frontend side. Nothing in `backend/` was changed. The line numbers below come from a reading of the backend code on that day. Nothing here was run against a server or a database.

## Why

The app now has a Settings screen (`frontend/src/app/(app)/settings/page.tsx`). It shows the person their name, mobile number, role and co-op. It can change almost none of it, because the server has no route for a person to change their own details.

What works today:

- `GET /v1/auth/me` answers for every role. Settings reads it when the screen opens.
- `PATCH /v1/admin/users/{user_id}` is for `org_admin` only. An admin may use it on their own row, so an admin can change their own name. Settings does this with `{ "full_name": "..." }`.
- Every other role gets 403 from that route. In Settings they read "Ask your admin to change your name."
- Nobody can change a mobile number. `UserUpdateIn` has no `phone_e164`.

We ask for two things. A third is a note for you to weigh.

## 1. Change own name and language, any role

```
PATCH /v1/auth/me
```

Body, both fields optional:

```json
{
  "full_name": "string, 1 to 200 characters",
  "preferred_lang": "string, 2 to 10 characters"
}
```

- Auth: any signed-in staff (`AnyStaff`).
- Response: `MeOut`, the same shape as `GET /v1/auth/me`.
- Audit: an action such as `user.update_self`.
- It must not accept `role`, `is_active` or `phone_e164`.
- We saw no need for a migration. `users` is in the tenant list of the row security migration (`backend/migrations/versions/0001_schema_v2.py`, line 43), and the tenant policy has both USING and WITH CHECK on `org_id` (lines 76 to 81). This was read, not tested.

What the phone will do with it: send the name when the person presses "Save your name", with the network on. It will not queue the change in the outbox. If the save fails, the typed name stays in the field and the phone says why.

## 2. Change a mobile number

The mobile number is the sign-in identity, so a change needs proof of the new number. Two shapes would work for us. Please pick one.

**Shape A: the person does it, with a code sent to the new number.**

```
POST /v1/auth/me/phone/request
```

```json
{ "phone_e164": "+256700000000" }
```

- Sends a one-time code to the new number.
- Response: 202 with `expires_in_seconds`.

```
POST /v1/auth/me/phone/verify
```

```json
{ "phone_e164": "+256700000000", "code": "123456" }
```

- Response: `MeOut`.
- 409 when the number is already enrolled. `phone_e164` is unique across all organisations (`backend/migrations/sql/schema_v2.sql`, line 21).
- The number rule is the one already in `schemas.py`, line 13: `^\+[1-9][0-9]{7,14}$`.

**Shape B: the admin does it. Less work.**

- Add an optional `phone_e164` to `UserUpdateIn`, so `PATCH /v1/admin/users/{user_id}` can change it.
- Same number rule. 409 when the number is already enrolled.

With either shape, please say what happens to a token that is already out for that person. Today a token is good for 30 days and no route ends it.

The frontend has built nothing for this. Settings shows the number and cannot change it.

## 3. For you to know: sign out leaves data on the phone

This is a fact about the frontend, not a request. It touches what the server receives, so you should know it.

- Sign out on the phone removes the session and the unlock time. Nothing else (`frontend/src/lib/session.ts`, `clearSession`).
- Every record, the outbox, the time the phone last reached the server (`lastSyncAt`), the last sync fault (`lastSyncError`) and the place the last pull stopped (`pullCursor`) stay in the phone's database. The database has one fixed name. It is not tied to a person.
- The outbox is not tied to a person either. The phone sends with whatever sign-in is current (`frontend/src/lib/api.ts`).
- So when a second person signs in on the same phone:
  - Records the first person left waiting are sent under the second person's sign-in. The server gets them with the second person's token. Who it then records as the author is yours to say: we did not read that far.
  - The second person's first pull asks only for what changed since the first person's `pullCursor`. If the two people do not see the same rows on the server, the second person may miss older rows.
  - The second person sees the first person's "last reached the server" time.
- This was read from the code. It was not run with two people.
- The sign-out question on the phone now says: "They stay on this phone. They are sent when someone signs in here and this phone reaches the server."

Questions for you:

1. Is it acceptable that a receipt written by one person arrives under another person's sign-in? If not, should the op carry the id of the person who wrote it, or should the phone refuse to send it?
2. Should the phone clear `pullCursor` when a different person signs in, and pull everything again? We think yes. We have not done it, because it is a change to sync and nobody has ruled on it.
3. Sign out is on the phone only. The token stays good on the server until it runs out. Do you want a route that ends a token?

## What we did not check

- No call was made to a server. The routes, field names and line numbers come from reading `backend/app/routers/auth.py`, `backend/app/routers/admin.py` and `backend/app/schemas.py`.
- Row security on a person updating their own row was not tested.
- `security.py`, `models.py` and `sync.py` were not read in full.
