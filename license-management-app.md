# License Management App

## Goal
Create a single License Management app for the Purchase Team using only the five specified existing Dataverse tables.

## Data source
- Use existing Dataverse tables only: `crce_customer`, `crce_product`, `crce_license`, `crce_licenserenewal`, `crce_notificationhistory`.
- Verify the exact tables, columns, lookups, choice values, and permissions in the target Dataverse environment before binding the UI.
- Do not generate, duplicate, rename, or create draft tables.
- Treat unavailable required schema as a configuration blocker rather than substituting local or newly generated entities.

## App structure
- Build one React 19 and TypeScript app with a persistent left sidebar for the seven destinations.
- Dashboard — purchase-team overview of license counts, renewal exposure, customer/product distribution, and recent notification activity.
- Licenses — searchable live `crce_license` inventory with a detail panel, dynamically calculated expiry status, and an Add License form using existing customer and product lookups.
- Customers — customer directory with related license visibility.
- Products — product catalog with associated licenses and renewal context.
- Renewals — renewal work queue with date, status, customer, product, and license context.
- Reports — operational charts and summaries derived from the five existing tables.
- Notifications — notification-history table with delivery/status filtering and related renewal or license context where supported.

## User experience
- Use a focused, data-dense purchase-operations design with a cohesive blue/teal semantic theme and accessible light/dark contrast.
- Personalize relevant dashboard and work-queue context with the signed-in Microsoft Power Apps user.
- Use tables for operational records, summary cards and charts for analysis, and dialogs or sheets for focused details and forms.
- Provide loading, empty, error, filtering, pagination, and success feedback states.
- Use shadcn date pickers for date filtering and semantic, high-contrast statuses.

## Functional boundaries
- Preserve the requested seven-page scope with no extra routes or account UI.
- Enable license creation through the connected Dataverse metadata and generated hooks; keep update/delete actions out of scope until requested.
- Reports are in-app views over existing records; no separate reporting table is introduced.
- Notifications display existing history; no new notification queue or draft entity is introduced.

## Validation
- Confirm every route has a corresponding page and all actions have working handlers.
- Confirm all data access targets only the five specified logical table names.
- Confirm no generated app-specific data model or duplicate table is present.
- Run full project validation and SDK usage checks after implementation.
