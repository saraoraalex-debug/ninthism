# Ninthism reminders — how they work, what they cost, what is still missing

## The honest shape of it

A web app cannot ring by itself while it is closed. Something outside the phone has to send the
notification at the right minute. That "something" here is a scheduled job on GitHub, which costs
nothing, plus Firebase Cloud Messaging, which also costs nothing.

The chain, end to end:

1. She sets a reminder in Ninthism: a line, a time, and whether it repeats.
2. The app stores it on the phone and, once she is signed in, writes it to her own Firestore
   document with `dueAt` already worked out in her timezone.
3. Every 10 minutes GitHub runs `send-reminders.mjs`. It reads the reminders whose `dueAt` has
   passed, sends each one to Firebase Cloud Messaging, and moves it to its next time.
4. FCM hands it to the phone. The service worker (`firebase-messaging-sw.js`) shows it, and the
   app opens when she taps it.

## What it costs

Nothing. Firebase Spark (free) covers Firestore (50,000 reads and 20,000 writes a day — this uses
a handful), Auth and FCM. GitHub Actions is free for standard runners in a public repository, which
this one is. No Cloud Functions, no Blaze plan, no card.

## What has to be true before a single reminder can ring

Firebase is not set up yet. These are the taps, in order, all inside her own account:

1. console.firebase.google.com → Add project. Skip Analytics.
2. Build → Authentication → Get started → Email/Password → Enable.
3. Build → Firestore Database → Create database → production mode → pick a region (europe-west1 is
   closest to Egypt).
4. Firestore → Rules → paste the contents of `firestore.rules` → Publish.
5. Project settings → Your apps → Web (</>) → register the app → copy the `firebaseConfig` block.
6. Project settings → Cloud Messaging → Web Push certificates → Generate key pair → copy it.
   That is the `vapidKey`.
7. Project settings → Service accounts → Generate new private key → a JSON file downloads.
8. GitHub repo → Settings → Secrets and variables → Actions → New repository secret →
   name `FCM_SA_JSON` → paste the whole JSON file contents.

Steps 5 and 6 fill in `firebase-config.js` in this repo. Steps 7 and 8 are what lets the scheduled
job send. Until 5 and 6 are done the app says, on its own Reminders screen, that reminders are saved
but cannot ring.

## Limits worth saying out loud

- A reminder can arrive up to about 15 minutes after the time set. GitHub's scheduler runs late
  under load and cannot be told to be exact. It is a nudge, not an alarm.
- iPhone: only after Ninthism is added to the Home Screen, on iOS 16.4 or newer, and she taps
  "Turn on notifications" inside the app. Android Chrome works without installing.
- GitHub disables scheduled workflows after 60 days with no repository activity. If reminders ever
  stop, that is the first thing to check; one commit or a manual run turns it back on.
- The app has to be opened now and then. Browsers expire push subscriptions that go unused.
- Daylight-saving changes shift a daily reminder by an hour until she next opens the app, which
  recalculates the next time.
- Reminders are personal: they go to her own devices only, never to anyone else.

## Testing it without waiting

GitHub → Actions → "Ninthism reminders" → Run workflow. It prints how many it checked, sent,
skipped and failed. A reminder due in the past by less than 7 days will fire on that run.
