# FP Register Mobile App

React Native (Expo) mobile application for the HMIS MCH 007 Integrated Family Planning Register system.

## Tech Stack

- **React Native** 0.88 with Expo SDK 58 (Hermes, New Architecture)
- **TypeScript** for type safety
- **React Navigation** (native stack + bottom tabs)
- **Zustand** for state management
- **Axios** with token interceptor for API communication
- **React Hook Form** + **Zod** for form validation
- **expo-secure-store** for secure JWT token persistence

## Project Structure

```
mobile/
├── App.tsx                    # Entry point
├── src/
│   ├── api/                   # API service layer
│   │   ├── client.ts          # Axios instance with auth interceptor
│   │   ├── auth.ts            # Auth endpoints
│   │   ├── registrations.ts   # Registration CRUD
│   │   ├── optionSets.ts      # Option set lookup
│   │   ├── facilities.ts      # Facility endpoints
│   │   └── reminders.ts       # Report reminders (district biostatisticians)
│   ├── components/            # Reusable UI components
│   │   ├── AppButton.tsx
│   │   ├── AppInput.tsx
│   │   ├── AppSelect.tsx
│   │   ├── AppCheckbox.tsx      # checkbox row, or a pill chip with `compact`
│   │   ├── AppSegmented.tsx     # one-tap choice (sex, visit type, yes/no)
│   │   ├── AppCard.tsx
│   │   ├── FormSection.tsx      # form section card + FieldGroup
│   │   ├── StatusBadge.tsx
│   │   ├── EmptyState.tsx
│   │   ├── LoadingState.tsx
│   │   ├── ErrorState.tsx
│   │   ├── SubmissionListItem.tsx
│   │   └── PermissionGuard.tsx
│   ├── navigation/
│   │   ├── AppNavigator.tsx   # Root navigator (auth check)
│   │   ├── AuthNavigator.tsx  # Login stack
│   │   └── MainNavigator.tsx  # Tabs + detail stacks
│   ├── screens/
│   │   ├── SplashScreen.tsx
│   │   ├── LoginScreen.tsx
│   │   ├── DashboardScreen.tsx
│   │   ├── SubmissionsScreen.tsx
│   │   ├── SubmissionDetailScreen.tsx
│   │   ├── NewRegistrationScreen.tsx
│   │   ├── EditRegistrationScreen.tsx
│   │   ├── ProfileScreen.tsx
│   │   └── GuideScreen.tsx
│   ├── store/
│   │   ├── authStore.ts       # Auth state + secure storage
│   │   └── optionSetStore.ts  # Option set cache
│   ├── theme/index.ts         # Colors, fonts, spacing, typography, shadows
│   ├── types/index.ts         # TypeScript interfaces
│   ├── constants/index.ts     # API URL, storage keys, roles
│   └── utils/
│       ├── permissions.ts     # Role-based permission helpers
│       ├── logger.ts          # Structured logging
│       └── format.ts          # Date/text formatters
```

## Theme

The app uses the web app's "Bright" theme (`web/static/css/theme.css`): Public Sans
throughout, blue `#0866FF` for actions and the current place, a grey canvas, white cards
with one soft shadow, and no colour on the header or tab bar. Every colour, font and size
comes from `src/theme/index.ts`.

- Public Sans is bundled in `assets/fonts` (SIL Open Font License, `OFL.txt`) and loaded in
  `App.tsx`. Each weight is its own font family (`fonts.regular`, `fonts.medium`,
  `fonts.semibold`, `fonts.bold`): set `fontFamily`, never `fontWeight`.
- The sign-in photograph (`assets/branding/login-bg.jpg`) is CC BY-NC 4.0 (Jonathan
  Torgovnik/Getty Images/Images of Empowerment). The licence requires attribution; the credit
  line was removed from the sign-in screen at the owner's request on 2026-11-30. It is cropped
  to the table of methods so no faces show (there are no rights to use them).

## Quick Start

### Prerequisites

- Node.js 18+
- Expo CLI (`npm install -g expo-cli`)
- Backend API running (see main project README)

### Setup

```bash
cd mobile
npm install
```

### Configure API URL

Edit `src/constants/index.ts` and set the API base URL to point to your backend:

- **Android emulator**: `http://10.0.2.2:8080/api/v1`
- **iOS simulator**: `http://localhost:8080/api/v1`
- **Physical device**: `http://<your-machine-ip>:8080/api/v1`

### Run

```bash
npx expo start
```

Then press `a` for Android or `i` for iOS.

## Building Android APKs

```bash
eas build --platform android --profile preview         # ARM64 phones, ~14 MB APK
eas build --platform android --profile preview-32bit   # also installs on 32-bit ARM phones
eas build --platform android --profile production      # Play Store app bundle (all CPU types)
```

The preview profiles set `ANDROID_APK_ABIS`, which `app.config.js` turns into an APK-only
build: just those CPU types, with native libraries and the JS bundle compressed. Every release
build uses R8 and resource shrinking (`expo-build-properties` in `app.json`).

Import icons per family (`import Ionicons from '@expo/vector-icons/Ionicons'`), never from
`'@expo/vector-icons'`: the package index bundles all 19 icon fonts (~4 MB).

## Screens

| Screen | Description |
|--------|-------------|
| Splash | Session restoration with branded loading |
| Login | Email + password with JWT auth |
| Dashboard | Today's stats, recent entries, quick actions |
| New Registration | Full 27-column data entry form with skip logic |
| Submissions | Searchable, paginated list with pull-to-refresh |
| Submission Detail | Read-only sectioned view with edit/delete |
| Edit Registration | Pre-filled form for updating records |
| Profile | User info, facility, role, sign out |
| Guide | Accordion-style user manual |
| Reminders | District biostatisticians only: facilities whose monthly report is still to be sent to DHIS2, month by month. Opened from the bell on Home, the Home reminder card or Profile |
| Reminder Settings | The person's own schedule: on/off, due day, days of notice, repeat interval |

## Role-Based Access

| Feature | superadmin | facility_admin | facility_user | reviewer |
|---------|:----------:|:--------------:|:-------------:|:--------:|
| Dashboard | Yes | Yes | Yes | Yes |
| Create Registration | Yes | Yes | Yes | No |
| Edit Registration | Yes | Yes | Yes | No |
| Delete Registration | Yes | Yes | No | No |
| View Submissions | All | Facility | Facility | Facility |
| Manage Users | Yes | Yes | No | No |

## Authentication Flow

1. User enters email + password on Login screen
2. App calls `POST /api/v1/auth/login`
3. Access token + refresh token stored in `expo-secure-store`
4. Axios interceptor attaches bearer token to all requests
5. On 401, interceptor automatically attempts token refresh
6. Failed refresh clears session and redirects to Login

## Skip Logic (Form)

- **Previous Method**: shown only when Revisit is checked
- **Switching Reason**: shown only when Switching is checked
- **Tubal Ligation**: hidden for male clients
- **Vasectomy**: hidden for female clients
- **Cervical/Breast Screening**: shown only for female clients
- **Cervical Treatment**: shown only when cervical status is positive
- **LARC Removal Timing**: shown only when a removal reason is selected

## Report reminders

District biostatisticians see which facilities' monthly reports have not been sent to DHIS2.
The server works this out (`GET /reminders`) from each person's own schedule; the app only
shows the answer, in the app (there are no push notifications). `src/store/reminderStore.ts`
holds it for the Home bell and card (`src/components/ReminderCard.tsx`) and the two reminder
screens. Reports are sent from the web app's FP monthly report page: the mobile app has no
DHIS2 sync.

## Offline mode

Facility staff can keep recording, viewing and editing entries with no connection. Code is in
`src/offline/`; the screens call the same `registrationsApi` functions as before.

**Online means "the server answers".** A phone with mobile data but no bundle, or a server that
is down, counts as offline. `offline/network.ts` combines NetInfo (the phone's connection) with
the result of the app's own requests (reported by `api/client.ts`), and pings `GET /health`
every 20 s while connected but unanswered. Once the server is known to be out of reach, reads
answer from the phone at once instead of waiting out a timeout.

**Saving: phone first, then the server.** New entries and edits go into the outbox
(`offline/outbox.ts`, AsyncStorage `fpreg_outbox:<user id>`) before anything is sent, so nothing
is lost if the app is closed mid-request. `offline/sync.ts` sends what is waiting, oldest first,
straight away when online, when the connection comes back, when the app returns to the
foreground, and every minute while anything is waiting; the Sync screen also has Send now.

- A new entry gets its serial and client numbers when it reaches the server. Its outbox id is
  sent as `client_ref`, so a repeat (say the first answer was lost) returns the entry already
  stored instead of recording the visit twice.
- An edit sends `base_version`, the version it started from. If the entry changed elsewhere
  meanwhile (409), fields only one side changed are merged without asking; a field both sides
  changed differently is put to the person on the Sync screen (Keep mine / Keep the server's).
- Refused items (422, 403) and edits to entries deleted on the server wait on the Sync screen
  to be fixed or discarded. Server errors (5xx) are retried with a growing wait.
- Deleting an entry needs a connection. An entry not sent yet can be discarded by whoever
  recorded it.

**Viewing offline.** `offline/cache.ts` keeps copies of entries the server sent (lists, opened
entries, and the last 30 days, fetched after sign-in), capped at 400, plus a few other answers
(counts, the facility list). Offline, lists and counts apply the same filters to those copies
(`offline/localQuery.ts`) and say they come from this phone. Entries waiting to be sent show in
every list with a "Not sent yet" or "Needs attention" tag.

**Accounts and sign-out.** Everything is stored per user. Signing out deletes the copies (they
hold client details) but keeps the outbox for that account's next sign-in; the Profile sign-out
warns when anything is waiting. A token refresh that fails for lack of signal no longer signs
the person out; if the session really has ended, the app asks them to sign in again to send.

**Where it shows.** `components/SyncBanner.tsx` on Home, Submissions and the forms;
`screens/SyncScreen.tsx` ("Waiting to send", also from Profile → Tools); a "Saved on this phone"
state in `SavedSheet`; a notice on the entry details screen.

**Server.** Needs the API changes that add `client_ref`, `version`, `base_version` and
`GET /health` (`internal/service/registration_service.go`). Against an older server the app
still works, but repeats are not deduplicated and edits are last-writer-wins.

## Security

- Tokens stored in `expo-secure-store` (encrypted at rest)
- No secrets hardcoded in source
- API client handles token refresh transparently
- Protected screens require authentication
- Role-based UI filtering via `PermissionGuard` component
- Backend remains the source of truth for all authorization
