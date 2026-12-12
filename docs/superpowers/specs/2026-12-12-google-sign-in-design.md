# Sign-in codes through Google, receipts through Africa's Talking

Date: 2026-12-12. Status: waiting for the owner's approval.

## Why

The owner wants sign-in codes to cost nothing during the pilot. Google's Firebase
Authentication does not bill the first ten code SMS sent each day, and charges
$0.20 for each further message to Uganda (Google Cloud Identity Platform price
list, checked 2026-12-12). Google sends sign-in codes only. The owner decided on
2026-12-12 to keep farmer receipts on Africa's Talking's paid service.

## Goals

- A staff member signs in with a phone number and a code that Google sends.
- Everything after the code stays as it is: staff accounts, 30-day sessions, the
  PIN, roles and logout.
- Farmer receipts keep being sent by Africa's Talking.

## Non-goals

- Moving receipts or any other message to Google.
- Changing who may sign in: only active staff accounts with a phone number on file.
- Supporting phone numbers from outside Uganda in the first version.

## Constraints

- The web app runs on Cloudflare Workers at
  https://mwanyi-ai.noahdevsug.workers.dev under a strict Content Security Policy.
- The public API runs on Cloud Run from the `main` branch. Staging runs on the
  private server.
- The Google project is `mwanyi-ai`, with billing enabled.
- The owner's Mac does not run the backend. Backend tests run on the staging server
  or in CI.

## How it works

### Sign-in

1. The staff member enters a phone number on the sign-in page.
2. The page asks Google to send a code. Google runs an invisible bot check first.
3. Google sends the code by SMS, in Google's own wording.
4. The staff member types the code into the page. Google checks it and gives the
   page a signed proof that the phone number was verified.
5. The page sends that proof to the API at `POST /v1/auth/google`.
6. The API checks the proof: signature, issuer, audience, expiry, and that it came
   from a phone sign-in. It then finds the active staff account with that phone
   number and answers with the same session token that the code flow gives today.
7. The page continues as today: fetch the profile, choose a PIN, open the home screen.

### The app's own code flow

- Staging keeps the app's own code flow with the log provider.
- When Google sign-in is configured (`GOOGLE_AUTH_PROJECT_ID` is set), the app's
  own two code endpoints answer 404. That closes a second channel that would send
  paid SMS through Africa's Talking.

### Receipts

- Unchanged. The API uses `SMS_PROVIDER=africastalking` with the live app's
  username and API key.

## Decisions made by the builder

- Only Uganda phone numbers (+256) may receive Google's code SMS, using Google's
  SMS regions setting. This limits the cost if the sign-in page is misused.
- Google's abuse protection for code SMS is switched on.
- Sign-in is allowed only from the web app's address. Google does not allow localhost for phone sign-in, so local checks use Google's test phone numbers, which send no SMS.
- An invalid, expired or wrong proof, and a phone number without an active staff
  account, all get the same 401 answer, as today.
- The API limits sign-in attempts per network address, as today.
- The web app receives its Firebase settings at build time
  (`NEXT_PUBLIC_FIREBASE_*`).
- The Content Security Policy allows only what Google's sign-in needs: the script
  for its bot check and its sign-in services.
- Up to ten test phone numbers with fixed codes are registered in Google, so tests
  do not use the free daily messages.
- The web app falls back to its demo sign-in only when no API answers, as today.

## What the owner still has to provide or decide

- Africa's Talking live credentials (the live app's username and API key) and a
  wallet top-up for receipts.
- A staff member with a phone number from outside Uganda cannot sign in until the
  region list is widened.
- After the ten free codes a day, each code costs $0.20 on the project's billing
  account. A budget alert is set if the billing account allows it.

## Checks

- API: tests for proof verification (valid, wrong signature, wrong project, expired,
  not a phone sign-in), for the new endpoint (unknown number, inactive account,
  success) and for the old endpoints being refused when Google is configured.
- Web app: tests for the sign-in steps with a stand-in for Google's SDK.
- End to end: sign in on a phone browser with a real code, and confirm that a
  receipt SMS arrives through Africa's Talking.

## Deployment after merge

1. Google project: initialise Authentication, enable phone sign-in, and set the
   allowed domain, the SMS region, abuse protection, test numbers and the web app
   settings.
2. API on Cloud Run: add `GOOGLE_AUTH_PROJECT_ID=mwanyi-ai` and the Africa's
   Talking secrets.
3. Web app: set the Firebase settings and the API address in Cloudflare Workers
   Builds on Noah's account, then deploy.
