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

## Offline Readiness

The architecture supports future offline capability:

- API calls are isolated in `src/api/` services
- Option sets are cached in `AsyncStorage` for fallback
- State management is separate from API layer
- Form data can be stored locally as drafts (future)

To add offline sync:
1. Queue submissions in local storage when offline
2. Sync queue on connectivity restore
3. Add conflict resolution for concurrent edits

## Security

- Tokens stored in `expo-secure-store` (encrypted at rest)
- No secrets hardcoded in source
- API client handles token refresh transparently
- Protected screens require authentication
- Role-based UI filtering via `PermissionGuard` component
- Backend remains the source of truth for all authorization
