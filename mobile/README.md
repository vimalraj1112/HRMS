# SuperLink HRMS mobile app

The Flutter client for the SuperLink HRMS platform. One app serves every
registered company: people sign in with their work email and land in their own
company's workspace. It talks only to the existing HRMS API (`server/`): no
separate backend, no database, no copied business rules.

## What it does

| Area | Who sees it (decided by server permissions) |
| --- | --- |
| Sign in, forgot / reset password, forced and voluntary password change, sign out (this device or all) | Everyone |
| Home: company logo and name, greeting, clock card, leave balances, approvals waiting, company/team numbers, workspace shortcuts, upcoming holidays, latest announcements | Everyone; tiles depend on permissions |
| Attendance: clock in/out with work location, early clock-out warning, month history and totals, day detail, correction requests | `attendance:mark`, `attendance:read:own` |
| Team / company attendance by day and status | `attendance:read:team` / `attendance:read:any` |
| Leave: balances, my requests, apply, cancel; approvals with approve/reject and remarks | `leave:*` |
| Payslips: salary summary, monthly payslips, payslip detail, PDF download/share | `payslip:read:own` |
| Employees: directory with search and status filters, detail, add, edit, change status | `employee:read:*`, `employee:create`, `employee:update`, `employee:status` |
| Announcements with read tracking, notifications with unread badge and deep links | Everyone |
| Profile: own record, edit contact details (the fields the server allows), company details | Everyone with an employee record |
| Platform console: platform stats, companies by status, approve / reject / suspend / reactivate | Platform administrator only |

## Run it

Prerequisites: Flutter 3.50+ (stable) and the HRMS API running (`npm run dev`
at the repo root starts it on port 4000).

```bash
cd mobile
flutter pub get
flutter run                     # Android emulator: reaches the host's API at 10.0.2.2:4000
```

On a physical phone, point it at your computer's LAN address:

```bash
flutter run --dart-define=API_URL=http://192.168.1.10:4000/api/v1
```

Debug builds also have a **Server** link under the sign-in form to change the
API address without rebuilding. Release builds always use the compiled-in URL.

### Build-time settings (`--dart-define`)

| Name | Default | Purpose |
| --- | --- | --- |
| `API_URL` | `http://10.0.2.2:4000/api/v1` | API base URL including `/api/v1`. Must be HTTPS for release. |
| `PRIVACY_POLICY_URL` | (empty, link hidden) | Shown in Profile → Privacy policy. Google Play requires one. |
| `APP_VERSION` | `1.0.0` | Shown in About. Keep in step with `version:` in `pubspec.yaml`. |

No secrets are compiled into the app.

## How sign-in works

The server issues a short-lived access token in the JSON response and the
refresh token as an `httpOnly` cookie (`slhrms_rt`). The app reads that cookie
from the `Set-Cookie` header, keeps it in the Android Keystore / iOS Keychain
(`flutter_secure_storage`) and sends it back as a `Cookie` header to refresh.
The access token lives in memory only. On launch the app resumes the session
from the stored refresh token. On a `401` it refreshes once (concurrent requests
share that refresh) and retries. If the refresh token is rejected, the session
ends and the sign-in screen explains why.

**Tenant isolation is the server's job.** The app never sends a company id;
every request carries only the signed-in user's token. When the account changes,
every repository and cached result is rebuilt, so nothing from one company's
session can appear in another. Pay data and personal data are never written to
disk (only the refresh token and the debug server URL are stored).

**Permissions come from the server.** `/auth/me`, `/auth/login` and
`/auth/refresh` return a `permissions` array taken from the server's role map
(`server/src/config/rbac.ts`). The app only uses it to hide what the server
would refuse; the router also blocks screens opened from a link. The server
checks every request regardless.

## Architecture

```
lib/
  main.dart                 ProviderScope, preferences
  app/                      app.dart, config/, router/ (go_router + role guards), theme/
  core/
    api/                    ApiClient (Dio, tokens, refresh), ApiException, Paged<T>
    storage/                SessionStore (secure storage)
    utils/                  JSON readers, formatting (dates, money, durations)
    widgets/                Cards, badges, skeletons, empty/error states, dialogs, PagedList
    providers.dart          API client, server URL, session key
  features/<feature>/
    data/                   repository + Riverpod providers
    domain/                 models parsed from the real API responses
    presentation/           screens and widgets
```

Features: `auth`, `dashboard`, `attendance`, `leave`, `payroll`, `employees`,
`announcements`, `notifications`, `profile`, `platform`.

State: Riverpod 3 (`FutureProvider.autoDispose` for screen data, `Notifier` for
the session). Navigation: go_router with a `StatefulShellRoute` per workspace
(company: Home, Attendance, Leave, Alerts, Profile; platform: Overview,
Companies, Account).

Dates follow the web app's rules. Calendar dates and attendance clock times are
read in UTC: clock times are the office's wall clock, so they never shift with
the phone's time zone. Real timestamps are shown in local time.

## Tests

```bash
flutter analyze
flutter test                                    # offline: unit + widget tests
HRMS_API_URL=http://localhost:4000/api/v1 flutter test test/live_api_test.dart
```

The live tests run the app's real API client and repositories against the dev
server and seed data. They cover sign-in, session restore, silent token refresh
and rotation, sign-out revocation, isolation between companies, platform vs
company access, attendance clock in/out, the full leave cycle (apply, approve,
cancel), employee add/edit/status, self-service profile edits and payslip
privacy. They use the seeded SuperLink accounts and the "Acme Labs" test company
(`priya@acme.test`, `ravi@acme.test`). The server allows 20 sign-in attempts per
IP every 15 minutes, so avoid running them back to back.

## Release (Google Play)

1. Create an upload key once and keep it safe (never commit it):
   ```bash
   keytool -genkey -v -keystore upload-keystore.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
   ```
   Copy `android/key.properties.example` to `android/key.properties` and fill it in.
2. Set the version in `pubspec.yaml` (`1.0.1+2`: name + build number; the
   build number must go up for every upload).
3. Build the bundle:
   ```bash
   flutter build appbundle --release \
     --dart-define=API_URL=https://YOUR-HRMS-DOMAIN/api/v1 \
     --dart-define=PRIVACY_POLICY_URL=https://YOUR-SITE/privacy \
     --dart-define=APP_VERSION=1.0.1
   ```
   Output: `build/app/outputs/bundle/release/app-release.aab`.

Already configured: application id `com.superlink.hrms`, name "SuperLink HRMS",
adaptive launcher icon and Android 12 splash (regenerate with
`dart run flutter_launcher_icons` and `dart run flutter_native_splash:create`),
R8 shrinking, release signing from `key.properties`, HTTPS-only in release
(cleartext allowed in debug builds only), app backup and device transfer turned
off so the session token never leaves the device, and the `INTERNET` permission
as the only permission.

If `flutter build appbundle` ends with "failed to strip debug symbols", install
the Android SDK **Command-line Tools** (Android Studio → SDK Manager → SDK Tools)
and run `flutter doctor --android-licenses`. The bundle is still produced
without them, just larger.

## Not included, and why

- **Push notifications (FCM):** the backend has no device-token or push support,
  so the app shows the backend's own notifications and checks for new ones every
  minute while open. Adding push needs a server endpoint to register device
  tokens and a sender; the app is ready to add `firebase_messaging` once that
  exists.
- **Profile photo upload:** the API stores a photo URL but has no upload
  endpoint, so the app shows photos but cannot upload them.
- **Admin settings** (company profile editing, invitations, payroll runs, email
  sender, reports) stay in the web app.
