# Peyren Mobile (Expo)

Phone-first companion of the Peyren web app. Same **tenant** and **owner** workflows from `src.zip`, claymorphism UI, mock data for Phase 1.

## Web workflows mirrored

### Tenant
1. Search building (name / address / code) → join form + govt ID → awaiting  
2. On approval → welcome + **initial** meter reading baseline  
3. Home: current bill, mark paid, move-out request (`move-out:` prefix)  
4. Monthly reading (previous baseline → units × rate)  
5. Bills, messages, settings  

### Owner
1. Onboarding wizard: Building info → Floors → Flats → Review  
2. Dashboard KPIs + Properties / Tenants / Messages / Requests  
3. Buildings drill-down, Properties portfolio filter  
4. Requests: join approve **assigns vacant flat**; move-out shows outstanding dues  
5. Tenants, Billing, Messages, Plans (settings)  

## Run

```sh
npm install
cp .env.example .env # add the Supabase credentials
npx expo start
```

Phone verification uses the existing MSG91 flow on `EXPO_PUBLIC_WEB_APP_URL` (default `https://peyren.com`). Complete OTP there, return to Peyren Mobile, and tap **I've verified — continue**. The app confirms `phone_verified` from Supabase; there is no local skip.

## Android release signing

A separate release key is required for `assembleRelease` and `bundleRelease`. The real keystore and passwords are git ignored.

```sh
cp android/keystore.properties.example android/keystore.properties
# Edit android/keystore.properties with strong passwords, then create the key:
keytool -genkeypair -v -storetype JKS \
  -keystore android/app/peyren-release.keystore \
  -alias peyren -keyalg RSA -keysize 2048 -validity 10000
```

CI can instead provide `PEYREN_RELEASE_STORE_FILE`, `PEYREN_RELEASE_STORE_PASSWORD`, `PEYREN_RELEASE_KEY_ALIAS`, and `PEYREN_RELEASE_KEY_PASSWORD`.

## Test

```sh
npx tsc --noEmit --skipLibCheck
npx expo export --platform android
cd android
./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a
./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Verify the release certificate differs from debug with `apksigner verify --print-certs app/build/outputs/apk/release/app-release.apk`.

