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
npx expo start --web
```

Open http://localhost:8081 — pick **Tenant** or **Owner** (login bypassed for preview).

## Phase 2
Supabase, MSG91 OTP, Razorpay (same as web).
