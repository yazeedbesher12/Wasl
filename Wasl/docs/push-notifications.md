# Push notifications: device setup

The API, the mobile app and the device registry are already wired. What is left needs your own Expo account and a real phone, so it can't be done from the repository.

## What the code already does

- The mobile app asks for permission after sign-in, creates the Android `default` channel first (Android 13+ needs it before the prompt), gets an Expo push token, and registers it with `POST /devices` for the active school.
- Alerts that arrive while the app is open are shown as a banner. Tapping an alert opens the in-app notifications list.
- Signing out unregisters the token, so the next person on the phone doesn't get the previous person's alerts.
- The API sends through Expo's push service only after the request that created the notification succeeded, and only while `WASL_PUSH_ENABLED=true`.

## One-time setup (about 20 minutes)

Run these from `Wasl/apps/mobile`.

1. Create a free account at expo.dev, then sign in: `npx eas-cli login`
2. Link the project: `npx eas-cli init`. This writes `extra.eas.projectId` into `app.json`; the app reads it to get a push token. Without it, push is skipped and the app keeps working.
3. Android credentials. Expo delivers Android pushes through Firebase Cloud Messaging:
   - Create a Firebase project, add an Android app with the package `com.wasl.school` (from `app.json`; change it in both places if you prefer another id).
   - In Firebase, Project settings → Service accounts → Generate new private key.
   - Upload that JSON key: `npx eas-cli credentials` → Android → production → Google Service Account → Push Notifications (FCM V1).
4. Build an installable APK: `npx eas-cli build -p android --profile preview`. Install the APK from the link EAS gives you. Expo Go can't receive pushes on Android, so use this build.
5. Start the API with push on: set `WASL_PUSH_ENABLED=true` in the API environment.

iOS needs a paid Apple Developer account; EAS creates the push key for you during `eas build -p ios`.

## Checking that it works

1. On the phone, sign in as a student and allow notifications.
2. On the web, sign in as that student's teacher and publish an announcement to the class.
3. The phone should show "إعلان جديد / New announcement" within a few seconds. Tapping it opens the notifications list.

If nothing arrives: check that `extra.eas.projectId` exists in `app.json`, that the device row was created (`devices` table), and the API log for `Push delivery rejected`.
